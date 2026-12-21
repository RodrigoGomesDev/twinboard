import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { fold, stateHash } from '../src/fold.ts';
import { createReplica } from '../src/replica.ts';
import type { Edit, Replica } from '../src/replica.ts';
import type { Op } from '../src/op.ts';

/**
 * Convergence: three replicas edit the same cards while syncing at random moments. Afterwards, any delivery
 * order of the full op set, with any duplicates, must fold to the same state hash on every replica.
 */
const REPLICAS = ['ra', 'rb', 'rc'] as const;
const CARDS = ['c1', 'c2', 'c3'] as const;
const COLUMNS = ['todo', 'doing', 'done'] as const;
const LABELS = ['bug', 'blocked'] as const;

type Step =
  | { t: 'edit'; who: number; edit: Edit }
  | { t: 'sync'; from: number; to: number }
  | { t: 'tick'; ms: number };

const card = fc.constantFrom(...CARDS);
const edit = (e: Edit): Edit => e;
const editArb: fc.Arbitrary<Edit> = fc.oneof(
  fc.record({ target: card, value: fc.string({ maxLength: 6 }) }).map(({ target, value }) => edit({ kind: 'set', entity: 'card', target, field: 'title', value })),
  fc.record({ target: card, value: fc.integer({ min: 0, max: 13 }) }).map(({ target, value }) => edit({ kind: 'set', entity: 'card', target, field: 'points', value })),
  fc.record({ target: card, column: fc.constantFrom(...COLUMNS), key: fc.constantFrom('a', 'b', 'c') }).map(({ target, column, key }) => edit({ kind: 'move', entity: 'card', target, value: { column, key } })),
  fc.record({ target: card, label: fc.constantFrom(...LABELS) }).map(({ target, label }) => edit({ kind: 'tag+', entity: 'card', target, value: { label } })),
  fc.record({ target: card, label: fc.constantFrom(...LABELS) }).map(({ target, label }) => edit({ kind: 'tag-', entity: 'card', target, value: { label } })),
  fc.record({ target: card, text: fc.string({ maxLength: 4 }) }).map(({ target, text }) => edit({ kind: 'append', entity: 'card', target, field: 'comments', value: text })),
  card.map((target) => edit({ kind: 'delete', entity: 'card', target })),
  card.map((target) => edit({ kind: 'restore', entity: 'card', target })),
);

const stepArb: fc.Arbitrary<Step> = fc.oneof(
  { weight: 6, arbitrary: fc.record({ t: fc.constant('edit' as const), who: fc.integer({ min: 0, max: 2 }), edit: editArb }) },
  { weight: 2, arbitrary: fc.record({ t: fc.constant('sync' as const), from: fc.integer({ min: 0, max: 2 }), to: fc.integer({ min: 0, max: 2 }) }) },
  // The wall clock may stand still or jump back: the HLC must still order everything.
  { weight: 1, arbitrary: fc.record({ t: fc.constant('tick' as const), ms: fc.integer({ min: -50, max: 50 }) }) },
);

function run(steps: Step[]): { replicas: Replica[]; all: Op[] } {
  let wall = 1_700_000_000_000;
  const now = () => wall;
  const replicas = REPLICAS.map((id) => createReplica({ id, now }));
  // Common starting point: every card exists on every replica.
  for (const target of CARDS) replicas[0]!.apply({ kind: 'create', entity: 'card', target, value: { title: target, position: { column: 'todo', key: 'a' } } });
  for (const r of replicas.slice(1)) r.receive(replicas[0]!.ops());

  for (const step of steps) {
    if (step.t === 'tick') wall += step.ms;
    else if (step.t === 'edit') replicas[step.who]!.apply(step.edit);
    else replicas[step.to]!.receive(replicas[step.from]!.missingFor(replicas[step.to]!.versionVector()));
  }
  const all = new Map<string, Op>();
  for (const r of replicas) for (const op of r.ops()) all.set(op.id, op);
  return { replicas, all: [...all.values()] };
}

describe('convergence (property)', () => {
  it('any delivery order, with duplicates, folds to the same state hash', async () => {
    await fc.assert(
      fc.property(
        fc.array(stepArb, { maxLength: 40 }),
        fc.array(fc.nat(), { minLength: 1, maxLength: 3 }),
        fc.func(fc.integer()),
        (steps, dupes, order) => {
          const { all } = run(steps);
          const expected = stateHash(fold(all));
          const withDupes = [...all, ...dupes.map((d) => all[d % all.length]!)];
          const shuffled = [...withDupes].sort((x, y) => order(x.id) - order(y.id) || (x.id < y.id ? -1 : 1));
          expect(stateHash(fold(shuffled))).toBe(expected);
          expect(stateHash(fold([...withDupes].reverse()))).toBe(expected);
        },
      ),
      { numRuns: 1_000 },
    );
  });

  it('replicas that exchange missing ops in both directions end equal', async () => {
    await fc.assert(
      fc.property(fc.array(stepArb, { maxLength: 40 }), (steps) => {
        const { replicas } = run(steps);
        for (const from of replicas) for (const to of replicas) to.receive(from.missingFor(to.versionVector()));
        const hashes = replicas.map((r) => stateHash(r.state()));
        expect(new Set(hashes).size).toBe(1);
      }),
      { numRuns: 1_000 },
    );
  });

  it('a card is never in two columns', async () => {
    await fc.assert(
      fc.property(fc.array(stepArb, { maxLength: 40 }), (steps) => {
        const { all } = run(steps);
        const state = fold(all);
        for (const id of CARDS) {
          const position = state.entities[id]!.fields.position as { column: string } | undefined;
          expect(typeof position?.column).toBe('string');
        }
      }),
      { numRuns: 300 },
    );
  });
});

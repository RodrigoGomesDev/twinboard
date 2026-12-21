import { describe, expect, it } from 'vitest';
import { boardView } from '../src/board.ts';
import { stateHash } from '../src/fold.ts';
import { planReconnect, statesAt } from '../src/merge.ts';
import { seededScenario } from '../src/scenario.ts';

describe('seeded divergence scenario', () => {
  const s = seededScenario();
  const plan = planReconnect(s.a, s.b, s.names);

  it('starts diverged', () => {
    const start = statesAt(s.a, s.b, plan, 0);
    expect(stateHash(start.a)).not.toBe(stateHash(start.b));
  });

  it('sends 10 ops across, in clock order', () => {
    expect(plan).toHaveLength(10);
    expect(plan.map((t) => t.from).join('')).toBe('ABBABBAAAB');
  });

  it('explain() finds the four expected rules', () => {
    const rules = new Set(plan.flatMap((t) => t.reasons.map((r) => r.rule)));
    expect([...rules].sort()).toEqual(['add-wins', 'delete-wins', 'field-lww', 'position-lww']);
  });

  it('prints the position rule the way the home page shows it', () => {
    const move = plan.find((t) => t.op.kind === 'move' && t.from === 'B')!;
    expect(move.outcome).toBe('won');
    expect(move.reasons[0]!.text).toBe('position register, last writer wins: B 14:02:11.004 > A 14:02:09.871, the losing move is discarded, never duplicated');
  });

  it('marks winners and losers', () => {
    const outcome = (kind: string, from: string) => plan.find((t) => t.op.kind === kind && t.from === from)!.outcome;
    expect(outcome('tag+', 'A')).toBe('won');
    expect(outcome('tag-', 'B')).toBe('lost');
    expect(outcome('append', 'A')).toBe('lost');
    expect(outcome('delete', 'B')).toBe('won');
    expect(plan.find((t) => t.op.target === 'tb17')!.outcome).toBe('clean');
  });

  it('ends with both copies equal, and the merged board is what the rules say', () => {
    const end = statesAt(s.a, s.b, plan, plan.length);
    expect(stateHash(end.a)).toBe(stateHash(end.b));
    const view = boardView(end.a);
    const columns = Object.fromEntries(view.columns.map((c) => [c.title, c.cards.map((x) => x.ref)]));
    expect(columns).toEqual({
      'To do': ['TB-7', 'TB-14', 'TB-16', 'TB-17'],
      Doing: ['TB-15'],
      Review: ['TB-12', 'TB-11'],
      Done: ['TB-3'],
    });
    const card = (ref: string) => view.columns.flatMap((c) => c.cards).find((x) => x.ref === ref)!;
    expect(card('TB-14').title).toBe('Export board as CSV and JSON');
    expect(card('TB-15').labels).toEqual(['blocked']);
    expect(card('TB-11').points).toBe(3);
    expect(view.deleted.map((c) => [c.ref, c.comments.length])).toEqual([['TB-9', 1]]);
  });

  it('is deterministic', () => {
    const again = seededScenario();
    expect(stateHash(statesAt(again.a, again.b, plan, 0).a)).toBe(stateHash(statesAt(s.a, s.b, plan, 0).a));
  });
});

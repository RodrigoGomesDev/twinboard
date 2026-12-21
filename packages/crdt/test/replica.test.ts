import { describe, expect, it } from 'vitest';
import { stateHash } from '../src/fold.ts';
import { MAX_DRIFT_MS } from '../src/hlc.ts';
import { createReplica, randomReplicaId } from '../src/replica.ts';

function pair() {
  let t = 1_000;
  const now = () => (t += 1);
  return { a: createReplica({ id: 'aa', now }), b: createReplica({ id: 'bb', now }) };
}

describe('replica', () => {
  it('stamps local edits with id, seq and a growing clock', () => {
    const { a } = pair();
    const first = a.apply({ kind: 'create', entity: 'card', target: 'c1', value: { title: 'x' } });
    const second = a.apply({ kind: 'set', entity: 'card', target: 'c1', field: 'title', value: 'y' });
    expect([first.id, second.id]).toEqual(['aa:1', 'aa:2']);
    expect(second.hlc.ms).toBeGreaterThan(first.hlc.ms);
    expect(a.state().entities.c1!.fields.title).toBe('y');
  });

  it('exchanges only the missing ops using version vectors', () => {
    const { a, b } = pair();
    a.apply({ kind: 'create', entity: 'card', target: 'c1', value: { title: 'x' } });
    a.apply({ kind: 'set', entity: 'card', target: 'c1', field: 'points', value: 3 });
    b.receive(a.missingFor(b.versionVector()));
    expect(b.versionVector()).toEqual({ aa: 2 });
    b.apply({ kind: 'set', entity: 'card', target: 'c1', field: 'title', value: 'from b' });
    const toA = b.missingFor(a.versionVector());
    expect(toA.map((op) => op.id)).toEqual(['bb:1']);
    a.receive(toA);
    expect(stateHash(a.state())).toBe(stateHash(b.state()));
  });

  it('receiving the same ops twice changes nothing', () => {
    const { a, b } = pair();
    const op = a.apply({ kind: 'create', entity: 'card', target: 'c1', value: { title: 'x' } });
    expect(b.receive([op]).added).toHaveLength(1);
    expect(b.receive([op]).added).toHaveLength(0);
  });

  it('version vector counts only contiguous seqs', () => {
    const { a, b } = pair();
    const ops = [1, 2, 3].map((n) => a.apply({ kind: 'set', entity: 'card', target: 'c1', field: 'n', value: n }));
    b.receive([ops[0]!, ops[2]!]);
    expect(b.versionVector()).toEqual({ aa: 1 });
    expect(a.missingFor(b.versionVector()).map((op) => op.id)).toEqual(['aa:2', 'aa:3']);
    b.receive([ops[1]!]);
    expect(b.versionVector()).toEqual({ aa: 3 });
  });

  it('a label remove lists only the adds this replica has seen', () => {
    const { a, b } = pair();
    a.apply({ kind: 'create', entity: 'card', target: 'c1', value: {} });
    a.apply({ kind: 'tag+', entity: 'card', target: 'c1', value: { label: 'blocked' } });
    b.receive(a.ops());
    const again = a.apply({ kind: 'tag+', entity: 'card', target: 'c1', value: { label: 'blocked' } });
    const remove = b.apply({ kind: 'tag-', entity: 'card', target: 'c1', value: { label: 'blocked' } });
    expect(remove.value).toEqual({ label: 'blocked', tags: ['aa:2'] });
    a.receive([remove]);
    b.receive([again]);
    expect(a.state().entities.c1!.labels).toEqual(['blocked']);
    expect(stateHash(a.state())).toBe(stateHash(b.state()));
  });

  it('flags ops stamped too far in the future but keeps them', () => {
    const { b } = pair();
    const result = b.receive([{ id: 'zz:1', replica: 'zz', seq: 1, hlc: { ms: 1_000 + MAX_DRIFT_MS * 2, c: 0, r: 'zz' }, kind: 'create', entity: 'card', target: 'c9', value: {} }]);
    expect(result.future).toHaveLength(1);
    expect(b.has('zz:1')).toBe(true);
  });

  it('continues its own seq after loading ops from storage', () => {
    const { a } = pair();
    a.apply({ kind: 'create', entity: 'card', target: 'c1', value: {} });
    const reloaded = createReplica({ id: 'aa', ops: a.ops() });
    expect(reloaded.apply({ kind: 'set', entity: 'card', target: 'c1', field: 'x', value: 1 }).seq).toBe(2);
  });

  it('rejects replica ids that could break order keys', () => {
    expect(() => createReplica({ id: 'a0' })).toThrow(/replica id/);
    expect(randomReplicaId()).toMatch(/^[1-9a-z]{4}$/);
  });
});

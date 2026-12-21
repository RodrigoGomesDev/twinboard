import { describe, expect, it } from 'vitest';
import { conflictsWith, explain } from '../src/explain.ts';
import type { Op } from '../src/op.ts';

const T0 = Date.UTC(2026, 11, 21, 14, 2, 0);
function op(replica: string, seq: number, ms: number, rest: Omit<Op, 'id' | 'replica' | 'seq' | 'hlc' | 'entity' | 'target'> & { target?: string }): Op {
  return { id: `${replica}:${seq}`, replica, seq, hlc: { ms: T0 + ms, c: 0, r: replica }, entity: 'card', target: 'c1', ...rest };
}
const name = (r: string) => (r === 'a' ? 'A' : 'B');

describe('explain', () => {
  it('field register: the later write wins and the line says why', () => {
    const a = op('a', 1, 9_871, { kind: 'set', field: 'title', value: 'x' });
    const b = op('b', 1, 11_004, { kind: 'set', field: 'title', value: 'y' });
    const reason = explain(a, b, name)!;
    expect(reason.rule).toBe('field-lww');
    expect(reason.winner).toBe(b);
    expect(reason.text).toBe('last writer wins: B 14:02:11.004 > A 14:02:09.871');
    expect(explain(b, a, name)!.winner).toBe(b);
  });

  it('different fields do not conflict', () => {
    expect(explain(op('a', 1, 1, { kind: 'set', field: 'title', value: 'x' }), op('b', 1, 2, { kind: 'set', field: 'points', value: 3 }))).toBeNull();
  });

  it('concurrent moves use the position register', () => {
    const reason = explain(op('a', 1, 1, { kind: 'move', value: { column: 'doing', key: 'V' } }), op('b', 1, 2, { kind: 'move', value: { column: 'review', key: 'V' } }), name)!;
    expect(reason.rule).toBe('position-lww');
    expect(reason.text).toContain('never duplicated');
  });

  it('add wins over a remove that had not seen it', () => {
    const add = op('a', 2, 5, { kind: 'tag+', value: { label: 'blocked' } });
    const remove = op('b', 1, 9, { kind: 'tag-', value: { label: 'blocked', tags: ['a:1'] } });
    const reason = explain(remove, add, name)!;
    expect(reason).toMatchObject({ rule: 'add-wins', winner: add, loser: remove });
    const seen = op('b', 2, 9, { kind: 'tag-', value: { label: 'blocked', tags: ['a:2'] } });
    expect(explain(add, seen)).toBeNull();
  });

  it('delete wins over a concurrent comment or edit', () => {
    const del = op('b', 1, 3, { kind: 'delete', value: true });
    const note = op('a', 1, 9, { kind: 'append', field: 'comments', value: 'repro on Android' });
    expect(explain(note, del, name)).toMatchObject({ rule: 'delete-wins', winner: del, loser: note });
    expect(explain(note, del, name)!.text).toContain("A's comment");
  });

  it('delete against restore is last writer wins on the tombstone', () => {
    expect(explain(op('a', 1, 3, { kind: 'delete', value: true }), op('b', 1, 4, { kind: 'restore', value: false }))!.rule).toBe('tombstone-lww');
  });

  it('two comments and ops on different cards never conflict', () => {
    expect(explain(op('a', 1, 1, { kind: 'append', value: 'x' }), op('b', 1, 1, { kind: 'append', value: 'y' }))).toBeNull();
    expect(explain(op('a', 1, 1, { kind: 'set', field: 'title', value: 'x' }), op('b', 1, 1, { kind: 'set', field: 'title', value: 'y', target: 'c2' }))).toBeNull();
  });

  it('conflictsWith skips the arriving replica own ops', () => {
    const arriving = op('a', 2, 4, { kind: 'set', field: 'title', value: 'x' });
    const local = [op('a', 1, 1, { kind: 'set', field: 'title', value: 'old' }), op('b', 1, 2, { kind: 'set', field: 'title', value: 'y' })];
    expect(conflictsWith(arriving, local).map((r) => r.loser.id)).toEqual(['b:1']);
  });
});

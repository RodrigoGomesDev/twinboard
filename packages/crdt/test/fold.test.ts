import { describe, expect, it } from 'vitest';
import { canonicalJson, fold, stateHash } from '../src/fold.ts';
import type { Hlc } from '../src/hlc.ts';
import type { Op } from '../src/op.ts';

const at = (ms: number, r: string, c = 0): Hlc => ({ ms, c, r });

function op(replica: string, seq: number, hlc: Hlc, rest: Omit<Op, 'id' | 'replica' | 'seq' | 'hlc'>): Op {
  return { id: `${replica}:${seq}`, replica, seq, hlc, ...rest };
}

const create = op('a', 1, at(100, 'a'), { kind: 'create', entity: 'card', target: 'c1', value: { title: 'Fix login', points: 3 } });

describe('fold: field registers', () => {
  it('builds entities from create ops', () => {
    expect(fold([create]).entities).toEqual({ c1: { id: 'c1', kind: 'card', fields: { points: 3, title: 'Fix login' }, labels: [], comments: [] } });
  });

  it('the highest HLC wins a field, whatever the delivery order', () => {
    const fromA = op('a', 2, at(200, 'a'), { kind: 'set', entity: 'card', target: 'c1', field: 'title', value: 'A title' });
    const fromB = op('b', 1, at(201, 'b'), { kind: 'set', entity: 'card', target: 'c1', field: 'title', value: 'B title' });
    expect(fold([create, fromA, fromB]).entities.c1!.fields.title).toBe('B title');
    expect(fold([fromB, fromA, create]).entities.c1!.fields.title).toBe('B title');
  });

  it('edits to different fields never conflict', () => {
    const title = op('a', 2, at(200, 'a'), { kind: 'set', entity: 'card', target: 'c1', field: 'title', value: 'New' });
    const points = op('b', 1, at(150, 'b'), { kind: 'set', entity: 'card', target: 'c1', field: 'points', value: 8 });
    expect(fold([create, title, points]).entities.c1!.fields).toEqual({ title: 'New', points: 8 });
  });

  it('breaks equal ms and counter by replica id', () => {
    const fromA = op('a', 2, at(200, 'a'), { kind: 'set', entity: 'card', target: 'c1', field: 'title', value: 'from a' });
    const fromB = op('b', 1, at(200, 'b'), { kind: 'set', entity: 'card', target: 'c1', field: 'title', value: 'from b' });
    expect(fold([fromB, create, fromA]).entities.c1!.fields.title).toBe('from b');
  });

  it('ignores duplicate deliveries', () => {
    const set = op('a', 2, at(200, 'a'), { kind: 'set', entity: 'card', target: 'c1', field: 'title', value: 'x' });
    expect(stateHash(fold([create, set, set, create]))).toBe(stateHash(fold([create, set])));
  });

  it('does not show an entity whose create has not arrived yet', () => {
    const set = op('a', 2, at(200, 'a'), { kind: 'set', entity: 'card', target: 'c1', field: 'title', value: 'x' });
    expect(fold([set]).entities).toEqual({});
  });
});

describe('stateHash', () => {
  it('is the same for the same state and changes with any field', () => {
    const a = stateHash(fold([create]));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(stateHash(fold([create]))).toBe(a);
    const edit = op('a', 2, at(200, 'a'), { kind: 'set', entity: 'card', target: 'c1', field: 'points', value: 5 });
    expect(stateHash(fold([create, edit]))).not.toBe(a);
  });

  it('canonical JSON sorts keys and drops undefined values', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: undefined } })).toBe('{"a":{"d":[1,{"y":2,"z":1}]},"b":1}');
  });
});

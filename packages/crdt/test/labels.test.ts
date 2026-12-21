import { describe, expect, it } from 'vitest';
import { fold, liveTags } from '../src/fold.ts';
import type { Hlc } from '../src/hlc.ts';
import type { Op } from '../src/op.ts';

const at = (ms: number, r: string): Hlc => ({ ms, c: 0, r });
const create: Op = { id: 'a:1', replica: 'a', seq: 1, hlc: at(1, 'a'), kind: 'create', entity: 'card', target: 'c1', value: { title: 't' } };
const add = (replica: string, seq: number, ms: number, label: string): Op => ({
  id: `${replica}:${seq}`, replica, seq, hlc: at(ms, replica), kind: 'tag+', entity: 'card', target: 'c1', value: { label },
});
const remove = (replica: string, seq: number, ms: number, label: string, tags: string[]): Op => ({
  id: `${replica}:${seq}`, replica, seq, hlc: at(ms, replica), kind: 'tag-', entity: 'card', target: 'c1', value: { label, tags },
});

describe('labels: observed-remove set', () => {
  it('adds and removes a label', () => {
    const a = add('a', 2, 10, 'blocked');
    expect(fold([create, a]).entities.c1!.labels).toEqual(['blocked']);
    expect(fold([create, a, remove('a', 3, 20, 'blocked', ['a:2'])]).entities.c1!.labels).toEqual([]);
  });

  it('add wins over a concurrent remove, even when the remove has the later clock', () => {
    const first = add('a', 2, 10, 'blocked');
    // B saw only the first add and removed it; A concurrently added the label again (a new tag).
    const again = add('a', 3, 30, 'blocked');
    const removeOnB = remove('b', 1, 40, 'blocked', ['a:2']);
    expect(fold([create, first, again, removeOnB]).entities.c1!.labels).toEqual(['blocked']);
    expect(fold([removeOnB, again, create, first]).entities.c1!.labels).toEqual(['blocked']);
  });

  it('a remove that arrives before its add still removes it', () => {
    const a = add('a', 2, 10, 'ux');
    expect(fold([remove('b', 1, 20, 'ux', ['a:2']), create, a]).entities.c1!.labels).toEqual([]);
  });

  it('keeps labels sorted and unique', () => {
    expect(fold([create, add('a', 2, 1, 'z'), add('b', 1, 2, 'm'), add('b', 2, 3, 'z')]).entities.c1!.labels).toEqual(['m', 'z']);
  });

  it('liveTags lists the adds a remove must observe', () => {
    const ops = [create, add('a', 2, 10, 'ux'), add('b', 1, 11, 'ux'), remove('a', 3, 12, 'ux', ['a:2'])];
    expect(liveTags(ops, 'c1', 'ux')).toEqual(['b:1']);
  });
});

describe('comments: grow-only list', () => {
  it('keeps every comment from every replica, in HLC order', () => {
    const c = (replica: string, seq: number, ms: number, text: string): Op => ({
      id: `${replica}:${seq}`, replica, seq, hlc: at(ms, replica), kind: 'append', entity: 'card', target: 'c1', field: 'comments', value: text,
    });
    const state = fold([c('b', 1, 30, 'third'), create, c('a', 2, 10, 'first'), c('b', 2, 20, 'second'), c('b', 1, 30, 'third')]);
    expect(state.entities.c1!.comments.map((x) => x.text)).toEqual(['first', 'second', 'third']);
  });
});

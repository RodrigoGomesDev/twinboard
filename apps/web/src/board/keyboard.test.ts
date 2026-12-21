import { boardView, createBoard, createCard, createColumn, createReplica } from '@twinboard/crdt';
import { describe, expect, it } from 'vitest';
import { applyAction, nextRef } from './actions.ts';
import { describeTarget, nudge, pickUp } from './keyboard.ts';

function setup() {
  let t = 1;
  const r = createReplica({ id: 'kb', now: () => (t += 1) });
  createBoard(r, 'board', 'Test');
  createColumn(r, 'todo', 'To do');
  createColumn(r, 'doing', 'Doing');
  createCard(r, { id: 'a', column: 'todo', title: 'A', ref: 'TB-1' });
  createCard(r, { id: 'b', column: 'todo', title: 'B', ref: 'TB-2' });
  createCard(r, { id: 'c', column: 'doing', title: 'C', ref: 'TB-7' });
  return r;
}

describe('keyboard moves', () => {
  it('picks up, moves across columns and clamps', () => {
    const view = boardView(setup().state());
    let target = pickUp(view, 'b')!;
    expect(target).toEqual({ card: 'b', column: 'todo', index: 1 });
    target = nudge(view, target, 'down');
    expect(target.index).toBe(1);
    target = nudge(view, target, 'up');
    expect(target.index).toBe(0);
    target = nudge(view, target, 'right');
    expect(target).toEqual({ card: 'b', column: 'doing', index: 0 });
    target = nudge(view, target, 'right');
    expect(target.column).toBe('doing');
    target = nudge(view, target, 'down');
    expect(describeTarget(view, target)).toBe('Doing, position 2 of 2');
  });

  it('dropping applies one move op', () => {
    const r = setup();
    const view = boardView(r.state());
    const op = applyAction(r, view, { type: 'move', card: 'a', column: 'doing', index: 1 });
    expect(op.kind).toBe('move');
    const after = boardView(r.state());
    expect(after.columns[1]!.cards.map((c) => c.ref)).toEqual(['TB-7', 'TB-1']);
  });

  it('numbers new cards after the highest ref', () => {
    const r = setup();
    expect(nextRef(boardView(r.state()))).toBe('TB-8');
    applyAction(r, boardView(r.state()), { type: 'create', column: 'todo', title: 'New' }, () => 'n1');
    expect(boardView(r.state()).columns[0]!.cards.at(-1)).toMatchObject({ ref: 'TB-8', title: 'New' });
  });
});

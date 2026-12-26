import { addLabel, boardView, createBoard, createCard, createColumn, createReplica } from '@twinboard/crdt';
import { describe, expect, it } from 'vitest';
import { applyAction, nextRef } from './actions.ts';
import { filterView, fullIndex, NO_FILTER } from './filter.ts';
import { describeTarget, focusesSearch, nudge, pickUp } from './keyboard.ts';
import type { KeyPress } from './keyboard.ts';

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

  it('moves among filtered cards and drops in the right place in the whole list', () => {
    const r = setup();
    createCard(r, { id: 'd', column: 'todo', title: 'D', ref: 'TB-8' });
    addLabel(r, 'a', 'ux');
    addLabel(r, 'd', 'ux');
    addLabel(r, 'c', 'ux');
    const view = boardView(r.state());
    const shown = filterView(view, { ...NO_FILTER, labels: ['ux'] });
    // On screen To do shows A and D (B is hidden); pick C up in Doing and drop it between them.
    let target = pickUp(shown, 'c')!;
    target = nudge(shown, target, 'left');
    target = nudge(shown, target, 'down');
    expect(describeTarget(shown, target)).toBe('To do, position 2 of 3');
    const index = fullIndex(view.columns[0]!.cards, shown.columns[0]!.cards, 'c', target.index);
    applyAction(r, view, { type: 'move', card: 'c', column: target.column, index });
    expect(boardView(r.state()).columns[0]!.cards.map((c) => c.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('the / shortcut', () => {
  const press = (over: Partial<KeyPress>): KeyPress => ({ key: '/', ctrlKey: false, metaKey: false, altKey: false, target: { tagName: 'BODY' }, ...over });

  it('focuses the search from the board', () => {
    expect(focusesSearch(press({}), false)).toBe(true);
    expect(focusesSearch(press({ target: { tagName: 'BUTTON' } }), false)).toBe(true);
    expect(focusesSearch(press({ target: null }), false)).toBe(true);
  });

  it('leaves the slash to a field being typed in', () => {
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) expect(focusesSearch(press({ target: { tagName } }), false)).toBe(false);
    expect(focusesSearch(press({ target: { tagName: 'DIV', isContentEditable: true } }), false)).toBe(false);
  });

  it('ignores other keys, modifiers and an open dialog', () => {
    expect(focusesSearch(press({ key: '?' }), false)).toBe(false);
    expect(focusesSearch(press({ ctrlKey: true }), false)).toBe(false);
    expect(focusesSearch(press({ metaKey: true }), false)).toBe(false);
    expect(focusesSearch(press({ altKey: true }), false)).toBe(false);
    expect(focusesSearch(press({}), true)).toBe(false);
  });
});

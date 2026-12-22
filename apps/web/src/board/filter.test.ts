import { addLabel, boardView, createBoard, createCard, createColumn, createReplica } from '@twinboard/crdt';
import { describe, expect, it } from 'vitest';
import { filterView, formatFilter, fullIndex, isActive, labelsInUse, matches, NO_FILTER, NOBODY, parseFilter, toggle } from './filter.ts';

function board() {
  let t = 1;
  const r = createReplica({ id: 'fl', now: () => (t += 1) });
  createBoard(r, 'board', 'Test');
  createColumn(r, 'todo', 'To do');
  createColumn(r, 'doing', 'Doing');
  const cards = [
    ['a', 'todo', 'AN', ['bug']],
    ['b', 'todo', 'CA', ['ux']],
    ['c', 'todo', null, ['bug', 'ux']],
    ['d', 'todo', 'AN', []],
    ['e', 'doing', 'CA', ['api']],
  ] as const;
  for (const [id, column, assignee, labels] of cards) {
    createCard(r, { id, column, title: id.toUpperCase(), ref: `TB-${id}`, ...(assignee ? { assignee } : {}) });
    for (const l of labels) addLabel(r, id, l);
  }
  return boardView(r.state());
}

const ids = (view: ReturnType<typeof board>) => view.columns.map((c) => c.cards.map((card) => card.id).join(''));

describe('card filter', () => {
  it('shows every card when nothing is picked', () => {
    const view = board();
    expect(isActive(NO_FILTER)).toBe(false);
    expect(filterView(view, NO_FILTER)).toBe(view);
  });

  it('matches any member inside the group, cards with no member included', () => {
    const view = board();
    expect(ids(filterView(view, { members: ['AN'], labels: [] }))).toEqual(['ad', '']);
    expect(ids(filterView(view, { members: ['AN', 'CA'], labels: [] }))).toEqual(['abd', 'e']);
    expect(ids(filterView(view, { members: [NOBODY], labels: [] }))).toEqual(['c', '']);
  });

  it('needs every group to match', () => {
    const view = board();
    expect(ids(filterView(view, { members: [], labels: ['bug'] }))).toEqual(['ac', '']);
    expect(ids(filterView(view, { members: ['AN'], labels: ['bug', 'ux'] }))).toEqual(['a', '']);
    expect(ids(filterView(view, { members: ['CA'], labels: ['bug'] }))).toEqual(['', '']);
    const c = view.columns[0]!.cards[2]!;
    expect(matches(c, { members: [NOBODY], labels: ['ux'] })).toBe(true);
  });

  it('offers only labels on live cards, sorted', () => {
    expect(labelsInUse(board())).toEqual(['api', 'bug', 'ux']);
  });

  it('toggles a value on and off', () => {
    const on = toggle(NO_FILTER, 'labels', 'bug');
    expect(on).toEqual({ members: [], labels: ['bug'] });
    expect(toggle(on, 'labels', 'bug')).toEqual(NO_FILTER);
    expect(toggle(on, 'members', 'AN')).toEqual({ members: ['AN'], labels: ['bug'] });
  });

  it('round-trips through the link', () => {
    const filter = { members: ['AN', NOBODY], labels: ['needs review', 'a&b'] };
    expect(parseFilter(formatFilter(filter))).toEqual(filter);
    expect(formatFilter(NO_FILTER)).toBe('');
    expect(parseFilter('member=AN&member=AN&label=&x=1')).toEqual({ members: ['AN'], labels: [] });
  });
});

describe('drop position under a filter', () => {
  const view = board();
  const all = view.columns[0]!.cards; // a b c d
  const shown = filterView(view, { members: [], labels: ['bug'] }).columns[0]!.cards; // a c

  it('lands right before the visible card it was dropped on', () => {
    expect(fullIndex(all, shown, 'e', 0)).toBe(0);
    expect(fullIndex(all, shown, 'e', 1)).toBe(2);
  });

  it('lands right after the last visible card, not at the end of the list', () => {
    expect(fullIndex(all, shown, 'e', 2)).toBe(3);
  });

  it('leaves the moving card out of both counts', () => {
    // Moving c down past nothing: after a, the only other visible card.
    expect(fullIndex(all, shown, 'c', 1)).toBe(1);
    expect(fullIndex(all, shown, 'a', 0)).toBe(1);
  });

  it('appends when no card in the list is visible', () => {
    expect(fullIndex(all, [], 'e', 0)).toBe(4);
  });

  it('is the identity with no filter', () => {
    for (let i = 0; i <= 3; i++) expect(fullIndex(all, all, 'b', i)).toBe(i);
  });
});

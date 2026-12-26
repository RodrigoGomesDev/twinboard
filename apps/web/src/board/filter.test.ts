import { addLabel, boardView, createBoard, createCard, createColumn, createReplica, setCardField } from '@twinboard/crdt';
import { describe, expect, it } from 'vitest';
import { filterView, formatFilter, fullIndex, highlight, isActive, labelsInUse, matches, matchesText, NO_FILTER, NOBODY, parseFilter, plain, toggle } from './filter.ts';
import type { CardFilter } from './filter.ts';

function board() {
  let t = 1;
  const r = createReplica({ id: 'fl', now: () => (t += 1) });
  createBoard(r, 'board', 'Test');
  createColumn(r, 'todo', 'To do');
  createColumn(r, 'doing', 'Doing');
  const cards = [
    ['a', 'todo', 'AN', ['bug'], 'bug'],
    ['b', 'todo', 'CA', ['ux'], 'story'],
    ['c', 'todo', null, ['bug', 'ux'], 'task'],
    ['d', 'todo', 'AN', [], 'spike'],
    ['e', 'doing', 'CA', ['api'], 'story'],
  ] as const;
  for (const [id, column, assignee, labels, type] of cards) {
    createCard(r, { id, column, type, title: id.toUpperCase(), ref: `TB-${id}`, ...(assignee ? { assignee } : {}) });
    for (const l of labels) addLabel(r, id, l);
  }
  setCardField(r, 'b', 'title', 'Ação de exportar CSV');
  setCardField(r, 'e', 'description', 'Login fails on Safari after the redirect.');
  return boardView(r.state());
}

/** A filter with only the groups a test cares about. */
const only = (groups: Partial<CardFilter>): CardFilter => ({ ...NO_FILTER, ...groups });

const ids = (view: ReturnType<typeof board>) => view.columns.map((c) => c.cards.map((card) => card.id).join(''));

describe('card filter', () => {
  it('shows every card when nothing is picked', () => {
    const view = board();
    expect(isActive(NO_FILTER)).toBe(false);
    expect(filterView(view, NO_FILTER)).toBe(view);
  });

  it('matches any member inside the group, cards with no member included', () => {
    const view = board();
    expect(ids(filterView(view, only({ members: ['AN'], labels: [] })))).toEqual(['ad', '']);
    expect(ids(filterView(view, only({ members: ['AN', 'CA'], labels: [] })))).toEqual(['abd', 'e']);
    expect(ids(filterView(view, only({ members: [NOBODY], labels: [] })))).toEqual(['c', '']);
  });

  it('needs every group to match', () => {
    const view = board();
    expect(ids(filterView(view, only({ members: [], labels: ['bug'] })))).toEqual(['ac', '']);
    expect(ids(filterView(view, only({ members: ['AN'], labels: ['bug', 'ux'] })))).toEqual(['a', '']);
    expect(ids(filterView(view, only({ members: ['CA'], labels: ['bug'] })))).toEqual(['', '']);
    const c = view.columns[0]!.cards[2]!;
    expect(matches(c, only({ members: [NOBODY], labels: ['ux'] }))).toBe(true);
  });

  it('filters by card type, an unknown type counting as a chore', () => {
    const view = board();
    expect(isActive(only({ types: ['bug'] }))).toBe(true);
    expect(ids(filterView(view, only({ types: ['story'] })))).toEqual(['b', 'e']);
    expect(ids(filterView(view, only({ types: ['bug', 'task'] })))).toEqual(['ac', '']);
    expect(ids(filterView(view, only({ types: ['chore'] })))).toEqual(['d', '']);
    expect(ids(filterView(view, only({ members: ['CA'], types: ['story'], labels: ['api'] })))).toEqual(['', 'e']);
  });

  it('searches the number, title and description, every word in any order', () => {
    const view = board();
    expect(ids(filterView(view, only({ text: 'safari login' })))).toEqual(['', 'e']);
    expect(ids(filterView(view, only({ text: 'TB-C' })))).toEqual(['c', '']);
    expect(ids(filterView(view, only({ text: 'csv' })))).toEqual(['b', '']);
    expect(ids(filterView(view, only({ text: 'csv safari' })))).toEqual(['', '']);
    expect(ids(filterView(view, only({ text: 'csv', members: ['AN'] })))).toEqual(['', '']);
  });

  it('ignores case and accents, and a blank search filters nothing', () => {
    const view = board();
    expect(plain('Ação ÉPICA')).toBe('acao epica');
    expect(ids(filterView(view, only({ text: 'ACAO' })))).toEqual(['b', '']);
    expect(ids(filterView(view, only({ text: 'ação' })))).toEqual(['b', '']);
    expect(isActive(only({ text: '   ' }))).toBe(false);
    expect(matchesText(view.columns[0]!.cards[0]!, ' \t ')).toBe(true);
  });

  it('offers only labels on live cards, sorted', () => {
    expect(labelsInUse(board())).toEqual(['api', 'bug', 'ux']);
  });

  it('toggles a value on and off', () => {
    const on = toggle(NO_FILTER, 'labels', 'bug');
    expect(on).toEqual(only({ labels: ['bug'] }));
    expect(toggle(on, 'labels', 'bug')).toEqual(NO_FILTER);
    expect(toggle(on, 'members', 'AN')).toEqual(only({ members: ['AN'], labels: ['bug'] }));
    expect(toggle(on, 'types', 'story')).toEqual(only({ labels: ['bug'], types: ['story'] }));
  });

  it('round-trips through the link', () => {
    const filter = { members: ['AN', NOBODY], labels: ['needs review', 'a&b'], types: ['bug', 'story'], text: 'login & sso ' };
    expect(parseFilter(formatFilter(filter))).toEqual(filter);
    expect(formatFilter(NO_FILTER)).toBe('');
    expect(formatFilter(only({ types: ['chore'] }))).toBe('type=chore');
    expect(formatFilter(only({ text: 'safari 17' }))).toBe('q=safari+17');
    expect(parseFilter('member=AN&member=AN&label=&type=&x=1')).toEqual(only({ members: ['AN'] }));
  });
});

describe('drop position under a filter', () => {
  const view = board();
  const all = view.columns[0]!.cards; // a b c d
  const shown = filterView(view, only({ members: [], labels: ['bug'] })).columns[0]!.cards; // a c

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

describe('highlight', () => {
  const marked = (text: string, search: string) => highlight(text, search).map((p) => (p.hit ? `[${p.text}]` : p.text)).join('');

  it('marks every word of the search, in any order', () => {
    expect(marked('Login fails on Safari', 'safari login')).toBe('[Login] fails on [Safari]');
    expect(marked('CSV export, CSV import', 'csv')).toBe('[CSV] export, [CSV] import');
  });

  it('keeps the text as written while ignoring case and accents', () => {
    expect(marked('Ação de exportar', 'ACAO')).toBe('[Ação] de exportar');
    expect(marked('Revisão', 'revisao')).toBe('[Revisão]');
    // A decomposed "a" + combining tilde stays together with its letter.
    const decomposed = 'Aça\u0303o'.normalize('NFD');
    expect(marked(decomposed, 'acao')).toBe(`[${decomposed}]`);
    expect(marked(decomposed, 'ca')).toBe(`A[${'ça\u0303'.normalize('NFD')}]o`);
  });

  it('merges overlapping and touching hits into one run', () => {
    expect(highlight('banana', 'ana nan')).toEqual([
      { text: 'b', hit: false },
      { text: 'anana', hit: true },
    ]);
    expect(marked('TB-12', 'tb 12')).toBe('[TB]-[12]');
    expect(marked('abcd', 'ab cd')).toBe('[abcd]');
  });

  it('gives one plain piece for a blank search or no match, and nothing for empty text', () => {
    expect(highlight('Fix login', '   ')).toEqual([{ text: 'Fix login', hit: false }]);
    expect(highlight('Fix login', 'safari')).toEqual([{ text: 'Fix login', hit: false }]);
    expect(highlight('', 'login')).toEqual([]);
  });

  it('puts the text back together unchanged', () => {
    for (const [text, search] of [['Ação ÉPICA de exportar', 'epica acao'], ['a😀b login', 'login b'], ['x', 'x']] as const) {
      expect(highlight(text, search).map((p) => p.text).join('')).toBe(text);
    }
  });
});

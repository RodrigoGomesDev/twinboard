import type { BoardView, CardView, ColumnView } from '@twinboard/crdt';
import { typeOf } from './colors.ts';

/**
 * Which cards the board shows. A filter only changes the view: it writes no ops, so it never syncs and never touches
 * the log. Inside a group any match is enough (Ana or Caio); across groups every group must match (Ana and `bug`).
 * An empty group puts no limit on the cards.
 */
export interface CardFilter {
  /** Member initials; `NOBODY` stands for cards with no member. */
  readonly members: readonly string[];
  readonly labels: readonly string[];
  /** Card types (task, story, bug, chore). A type the app does not know counts as a chore, as it is drawn. */
  readonly types: readonly string[];
  /** Words typed in the search box. Every word must appear in the card's number, title or description. */
  readonly text: string;
}

/** The filter groups a click toggles a value in. */
export type FilterGroup = 'members' | 'labels' | 'types';

export const NOBODY = 'none';

export const NO_FILTER: CardFilter = { members: [], labels: [], types: [], text: '' };

export function isActive(filter: CardFilter): boolean {
  return filter.members.length > 0 || filter.labels.length > 0 || filter.types.length > 0 || words(filter.text).length > 0;
}

/** Lower case with the accents taken off, so "acao" finds "Ação" and "SAFARI" finds "Safari". */
export function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function words(text: string): string[] {
  return plain(text).split(/\s+/).filter(Boolean);
}

/** True when every word of the search is in the card's number, title or description, in any order. */
export function matchesText(card: CardView, text: string): boolean {
  const wanted = words(text);
  if (wanted.length === 0) return true;
  const haystack = plain(`${card.ref} ${card.title} ${card.description}`);
  return wanted.every((w) => haystack.includes(w));
}

/** A run of text, and whether it is part of a word from the search. */
export interface Piece {
  readonly text: string;
  readonly hit: boolean;
}

/**
 * Splits `text` into the runs a search word covers and the runs between them, so a card can mark what matched. It
 * uses the same rule as the search (case and accents ignored), but the pieces keep the text as written: "acao" marks
 * "Ação". Overlapping and touching hits merge into one run. A blank search gives the whole text as one plain piece.
 */
export function highlight(text: string, search: string): Piece[] {
  const wanted = words(search);
  if (wanted.length === 0 || text === '') return text === '' ? [] : [{ text, hit: false }];
  // `plain` can change the length ("ã" is one character, its plain form too, but a decomposed "a" + mark is two), so
  // build the plain text one character at a time and remember where each plain character came from.
  const chars = [...text];
  let flat = '';
  const from: number[] = [];
  chars.forEach((ch, i) => {
    for (const p of plain(ch)) {
      flat += p;
      from.push(i);
    }
  });
  const hit = new Array<boolean>(chars.length).fill(false);
  for (const w of wanted) {
    for (let at = flat.indexOf(w); at >= 0; at = flat.indexOf(w, at + 1)) {
      for (let k = at; k < at + w.length; k++) hit[from[k]!] = true;
    }
  }
  // A combining mark has no plain form of its own: it follows the letter before it.
  chars.forEach((ch, i) => {
    if (i > 0 && plain(ch) === '') hit[i] = hit[i - 1]!;
  });
  const pieces: Piece[] = [];
  chars.forEach((ch, i) => {
    const last = pieces.at(-1);
    if (last && last.hit === hit[i]) pieces[pieces.length - 1] = { text: last.text + ch, hit: last.hit };
    else pieces.push({ text: ch, hit: hit[i]! });
  });
  return pieces;
}

export function matches(card: CardView, filter: CardFilter): boolean {
  if (filter.members.length > 0 && !filter.members.includes(card.assignee ?? NOBODY)) return false;
  if (filter.labels.length > 0 && !card.labels.some((l) => filter.labels.includes(l))) return false;
  if (filter.types.length > 0 && !filter.types.includes(typeOf(card.type))) return false;
  return matchesText(card, filter.text);
}

/** The same board with only the matching cards in each list. Lists stay, even when none of their cards match. */
export function filterView(view: BoardView, filter: CardFilter): BoardView {
  if (!isActive(filter)) return view;
  return { ...view, columns: view.columns.map((c): ColumnView => ({ ...c, cards: c.cards.filter((card) => matches(card, filter)) })) };
}

/** Every label on a live card, sorted, so the filter offers only labels that can match something. */
export function labelsInUse(view: BoardView): string[] {
  return [...new Set(view.columns.flatMap((c) => c.cards.flatMap((card) => card.labels)))].sort((a, b) => a.localeCompare(b));
}

export function toggle(filter: CardFilter, group: FilterGroup, value: string): CardFilter {
  const values = filter[group];
  return { ...filter, [group]: values.includes(value) ? values.filter((v) => v !== value) : [...values, value] };
}

/**
 * Turns a drop position among the cards on screen into the position in the whole list. `index` counts the visible
 * cards without the moving one; the answer counts every card without it. A drop before a visible card lands right
 * before it; a drop after the last visible card lands right after it, so hidden cards keep their order around it.
 */
export function fullIndex(all: readonly CardView[], shown: readonly CardView[], moving: string, index: number): number {
  const full = all.filter((c) => c.id !== moving);
  const visible = shown.filter((c) => c.id !== moving);
  const before = visible[index];
  if (before) return full.findIndex((c) => c.id === before.id);
  const last = visible.at(-1);
  return last ? full.findIndex((c) => c.id === last.id) + 1 : full.length;
}

/**
 * `member=AN&member=none&label=bug&type=story&q=login`, so a filtered board can be linked to. Unknown keys are
 * ignored.
 */
export function parseFilter(query: string): CardFilter {
  const params = new URLSearchParams(query);
  const unique = (values: string[]) => [...new Set(values.filter((v) => v !== ''))];
  return { members: unique(params.getAll('member')), labels: unique(params.getAll('label')), types: unique(params.getAll('type')), text: params.get('q') ?? '' };
}

export function formatFilter(filter: CardFilter): string {
  const params = new URLSearchParams();
  for (const m of filter.members) params.append('member', m);
  for (const l of filter.labels) params.append('label', l);
  for (const t of filter.types) params.append('type', t);
  if (filter.text !== '') params.set('q', filter.text);
  return params.toString();
}

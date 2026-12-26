import type { BoardView } from '@twinboard/crdt';
import { DICTS } from '../i18n.ts';
import type { Lang } from '../i18n.ts';

/** Where a card picked up with the keyboard would land. `index` counts the column's cards without the moving one. */
export interface Target {
  readonly card: string;
  readonly column: string;
  readonly index: number;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

function others(view: BoardView, column: string, card: string) {
  return view.columns.find((c) => c.id === column)?.cards.filter((c) => c.id !== card) ?? [];
}

export function pickUp(view: BoardView, card: string): Target | null {
  for (const column of view.columns) {
    const index = column.cards.findIndex((c) => c.id === card);
    if (index >= 0) return { card, column: column.id, index };
  }
  return null;
}

export function nudge(view: BoardView, target: Target, direction: Direction): Target {
  const columns = view.columns.map((c) => c.id);
  const at = columns.indexOf(target.column);
  if (direction === 'up' || direction === 'down') {
    const size = others(view, target.column, target.card).length;
    const index = Math.max(0, Math.min(size, target.index + (direction === 'up' ? -1 : 1)));
    return { ...target, index };
  }
  const next = columns[Math.max(0, Math.min(columns.length - 1, at + (direction === 'left' ? -1 : 1)))]!;
  if (next === target.column) return target;
  const size = others(view, next, target.card).length;
  return { ...target, column: next, index: Math.min(target.index, size) };
}

export function describeTarget(view: BoardView, target: Target, lang: Lang = 'en'): string {
  const column = view.columns.find((c) => c.id === target.column);
  const size = others(view, target.column, target.card).length + 1;
  return DICTS[lang].board.position(column?.title ?? '?', target.index + 1, size);
}

/** The parts of a keydown that decide whether `/` jumps to the search box. */
export interface KeyPress {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  /** Where the key went: a field being typed in keeps its `/`. */
  readonly target: { readonly tagName?: string; readonly isContentEditable?: boolean } | null;
}

const FIELDS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * `/` focuses the search box, as on most sites with a search. Not while typing in a field (a card title can have a
 * slash), not with a modifier (Ctrl+/ and friends belong to the browser), and not behind an open dialog.
 */
export function focusesSearch(press: KeyPress, dialogOpen: boolean): boolean {
  if (press.key !== '/' || press.ctrlKey || press.metaKey || press.altKey || dialogOpen) return false;
  const target = press.target;
  return !(target && (FIELDS.has(target.tagName ?? '') || target.isContentEditable === true));
}

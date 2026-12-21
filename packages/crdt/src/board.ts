import type { BoardState, Comment, Entity } from './fold.ts';
import { keyBetween } from './keys.ts';
import type { Op } from './op.ts';
import type { Replica } from './replica.ts';

/**
 * The board domain on top of the generic fold: columns and cards ordered by their fractional keys, plus the
 * edits the UI makes. A card's place is ONE register, `position = { column, key }`, written by `move`. Two
 * concurrent moves of the same card pick one winner (the later HLC), so a card can never show up in two columns.
 */
export interface Position {
  readonly column: string;
  readonly key: string;
}

export interface CardView {
  readonly id: string;
  readonly ref: string;
  readonly title: string;
  readonly type: string;
  readonly points: number | null;
  /** Member initials, e.g. "AN", or null when nobody is assigned. */
  readonly assignee: string | null;
  readonly description: string;
  readonly labels: readonly string[];
  readonly comments: readonly Comment[];
  readonly position: Position;
}

export interface ColumnView {
  readonly id: string;
  readonly title: string;
  readonly key: string;
  readonly cards: readonly CardView[];
}

export interface BoardView {
  readonly title: string;
  readonly columns: readonly ColumnView[];
  /** Tombstoned cards, newest first by ref. Their ops stay in the log, so they can be restored with every edit. */
  readonly deleted: readonly CardView[];
}

const byKeyThenId = (a: { key: string; id: string }, b: { key: string; id: string }) =>
  a.key < b.key ? -1 : a.key > b.key ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export function cardView(entity: Entity): CardView {
  const f = entity.fields;
  const position = (f.position as Position | undefined) ?? { column: '', key: '' };
  return {
    id: entity.id,
    ref: str(f.ref, entity.id.slice(0, 6)),
    title: str(f.title),
    type: str(f.type, 'task'),
    points: typeof f.points === 'number' ? f.points : null,
    assignee: typeof f.assignee === 'string' && f.assignee !== '' ? f.assignee : null,
    description: str(f.description),
    labels: entity.labels,
    comments: entity.comments,
    position,
  };
}

export function boardView(state: BoardState): BoardView {
  const all = Object.values(state.entities);
  const board = all.find((e) => e.kind === 'board');
  const columns = all
    .filter((e) => e.kind === 'column')
    .map((e) => ({ id: e.id, title: str(e.fields.title), key: str((e.fields.position as Position | undefined)?.key) }))
    .sort(byKeyThenId);
  const isDeleted = (e: Entity) => e.fields.deleted === true;
  const cards = all.filter((e) => e.kind === 'card' && !isDeleted(e)).map(cardView);
  const deleted = all.filter((e) => e.kind === 'card' && isDeleted(e)).map(cardView);
  const firstColumn = columns[0]?.id;
  const known = new Set(columns.map((c) => c.id));
  return {
    title: str(board?.fields.title, 'Board'),
    columns: columns.map((column) => ({
      ...column,
      cards: cards
        // A card whose column does not exist (yet) is shown in the first column instead of disappearing.
        .filter((card) => (known.has(card.position.column) ? card.position.column : firstColumn) === column.id)
        .sort((a, b) => byKeyThenId({ key: a.position.key, id: a.id }, { key: b.position.key, id: b.id })),
    })),
    deleted: deleted.sort((a, b) => (a.ref < b.ref ? 1 : a.ref > b.ref ? -1 : 0)),
  };
}

/** The key for putting a card at `index` in `column`, ignoring the card itself if it is already there. */
export function keyForIndex(view: BoardView, column: string, index: number, replica: string, moving?: string): string {
  const cards = (view.columns.find((c) => c.id === column)?.cards ?? []).filter((c) => c.id !== moving);
  const clamped = Math.max(0, Math.min(index, cards.length));
  const before = cards[clamped - 1]?.position.key ?? null;
  const after = cards[clamped]?.position.key ?? null;
  return keyBetween(before, after, replica);
}

export function createBoard(replica: Replica, id: string, title: string): Op {
  return replica.apply({ kind: 'create', entity: 'board', target: id, value: { title } });
}

export function createColumn(replica: Replica, id: string, title: string): Op {
  const view = boardView(replica.state());
  const last = view.columns.at(-1)?.key ?? null;
  return replica.apply({ kind: 'create', entity: 'column', target: id, value: { title, position: { key: keyBetween(last, null, replica.id) } } });
}

export interface NewCard {
  readonly id: string;
  readonly column: string;
  readonly title: string;
  readonly ref?: string;
  readonly type?: string;
  readonly points?: number;
  readonly assignee?: string;
  /** Position in the column; defaults to the end. */
  readonly index?: number;
}

export function createCard(replica: Replica, card: NewCard): Op {
  const view = boardView(replica.state());
  const size = view.columns.find((c) => c.id === card.column)?.cards.length ?? 0;
  const key = keyForIndex(view, card.column, card.index ?? size, replica.id);
  const value: Record<string, unknown> = { title: card.title, position: { column: card.column, key } };
  if (card.ref !== undefined) value.ref = card.ref;
  if (card.type !== undefined) value.type = card.type;
  if (card.points !== undefined) value.points = card.points;
  if (card.assignee !== undefined) value.assignee = card.assignee;
  return replica.apply({ kind: 'create', entity: 'card', target: card.id, value });
}

export function moveCard(replica: Replica, card: string, column: string, index: number): Op {
  const key = keyForIndex(boardView(replica.state()), column, index, replica.id, card);
  return replica.apply({ kind: 'move', entity: 'card', target: card, value: { column, key } });
}

export function setCardField(replica: Replica, card: string, field: string, value: unknown): Op {
  return replica.apply({ kind: 'set', entity: 'card', target: card, field, value });
}

/**
 * Tombstone. Delete wins over concurrent edits: the edits do not touch the `deleted` register, so the card stays
 * hidden, but they remain in the log and come back with the card on restore.
 */
export function deleteCard(replica: Replica, card: string): Op {
  return replica.apply({ kind: 'delete', entity: 'card', target: card, value: true });
}

export function restoreCard(replica: Replica, card: string): Op {
  return replica.apply({ kind: 'restore', entity: 'card', target: card, value: false });
}

export function addLabel(replica: Replica, card: string, label: string): Op {
  return replica.apply({ kind: 'tag+', entity: 'card', target: card, value: { label } });
}

export function removeLabel(replica: Replica, card: string, label: string): Op {
  return replica.apply({ kind: 'tag-', entity: 'card', target: card, value: { label } });
}

export function comment(replica: Replica, card: string, text: string): Op {
  return replica.apply({ kind: 'append', entity: 'card', target: card, field: 'comments', value: text });
}

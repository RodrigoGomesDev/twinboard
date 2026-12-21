import { addLabel, comment, createCard, createColumn, deleteCard, moveCard, removeLabel, restoreCard, setCardField } from '@twinboard/crdt';
import type { BoardView, Op, Replica } from '@twinboard/crdt';

export type CardField = 'title' | 'points' | 'type' | 'assignee' | 'description';

/** Everything the board UI can ask for. Each action becomes one op on the replica. */
export type BoardAction =
  | { type: 'create'; column: string; title: string }
  | { type: 'create-list'; title: string }
  | { type: 'move'; card: string; column: string; index: number }
  | { type: 'set'; card: string; field: CardField; value: string | number | null }
  | { type: 'label+'; card: string; label: string }
  | { type: 'label-'; card: string; label: string }
  | { type: 'comment'; card: string; text: string }
  | { type: 'delete'; card: string }
  | { type: 'restore'; card: string };

/** Next "TB-n" after the highest ref on the board, deleted cards included. */
export function nextRef(view: BoardView): string {
  let max = 0;
  for (const card of [...view.columns.flatMap((c) => c.cards), ...view.deleted]) {
    const n = /^TB-(\d+)$/.exec(card.ref);
    if (n) max = Math.max(max, Number(n[1]));
  }
  return `TB-${max + 1}`;
}

export function newId(): string {
  return crypto.randomUUID();
}

export function applyAction(replica: Replica, view: BoardView, action: BoardAction, id: () => string = newId): Op {
  switch (action.type) {
    case 'create':
      return createCard(replica, { id: id(), column: action.column, title: action.title, ref: nextRef(view), type: 'task' });
    case 'create-list':
      return createColumn(replica, id(), action.title);
    case 'move':
      return moveCard(replica, action.card, action.column, action.index);
    case 'set':
      return setCardField(replica, action.card, action.field, action.value);
    case 'label+':
      return addLabel(replica, action.card, action.label);
    case 'label-':
      return removeLabel(replica, action.card, action.label);
    case 'comment':
      return comment(replica, action.card, action.text);
    case 'delete':
      return deleteCard(replica, action.card);
    case 'restore':
      return restoreCard(replica, action.card);
  }
}

import type { BoardState, Op, Position, Side, TagAdd, Transfer } from '@twinboard/crdt';
import { member } from '../members.ts';

/** The two copies of the board, as the two-device view names them. */
export const DEVICES: Record<Side, string> = { A: 'Laptop', B: 'Phone' };

/** Plain sentences for the two-device view: "renamed TB-14 to ...", not "set TB-14 title". */
export function humanOp(op: Op, known: BoardState): string {
  const entity = known.entities[op.target];
  const ref = typeof entity?.fields.ref === 'string' ? entity.fields.ref : 'a card';
  const text = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : JSON.stringify(v));
  const list = (id: string) => {
    const title = known.entities[id]?.fields.title;
    return typeof title === 'string' ? title : 'another list';
  };
  switch (op.kind) {
    case 'create': {
      const v = op.value as { title?: string; position?: Position };
      if (op.entity === 'card') return `added ${ref} "${v.title ?? ''}" to ${list(v.position?.column ?? '')}`;
      if (op.entity === 'column') return `added the list "${v.title ?? ''}"`;
      return 'created the board';
    }
    case 'set':
      switch (op.field) {
        case 'title':
          return `renamed ${ref} to "${text(op.value)}"`;
        case 'points':
          return op.value === null ? `cleared the points of ${ref}` : `set ${ref} to ${text(op.value)} points`;
        case 'type':
          return `made ${ref} a ${text(op.value)}`;
        case 'assignee':
          return op.value ? `assigned ${ref} to ${member(text(op.value))!.name}` : `unassigned ${ref}`;
        case 'description':
          return `edited the description of ${ref}`;
        default:
          return `changed ${op.field ?? 'a field'} on ${ref}`;
      }
    case 'move':
      return `moved ${ref} to ${list((op.value as Position).column)}`;
    case 'delete':
      return `deleted ${ref}`;
    case 'restore':
      return `restored ${ref}`;
    case 'tag+':
      return `added the label "${(op.value as TagAdd).label}" to ${ref}`;
    case 'tag-':
      return `removed the label "${(op.value as TagAdd).label}" from ${ref}`;
    case 'append':
      return `commented on ${ref}: "${text(op.value)}"`;
  }
}

/** "1.1 s", "15 s", "2 min": how far apart two edits were. */
export function gap(a: Op, b: Op): string {
  const ms = Math.abs(a.hlc.ms - b.hlc.ms);
  if (ms < 10_000) return `${Math.round(ms / 100) / 10} s`;
  if (ms < 60_000) return `${Math.round(ms / 1000)} s`;
  return `${Math.round(ms / 60_000)} min`;
}

/**
 * Why a change that just arrived was kept or overwritten, in one or two sentences. Null for a change that met no
 * conflict. `device` names a replica id ("Laptop", "Phone").
 */
export function humanWhy(t: Transfer, device: (replica: string) => string): string | null {
  const reason = t.reasons[0];
  if (!reason) return null;
  const { winner, loser } = reason;
  const won = t.outcome === 'won';
  const winnerName = device(winner.replica);
  const loserName = device(loser.replica);
  const when = gap(winner, loser);
  switch (reason.rule) {
    case 'field-lww':
      return won
        ? `${loserName} had changed it ${when} earlier. The newest edit wins, so this one is kept.`
        : `${winnerName} changed it ${when} later. The newest edit wins, so this one is overwritten.`;
    case 'position-lww':
      return won
        ? `${loserName} had moved it ${when} earlier. A card has one place: the later move wins, and the card is never duplicated.`
        : `${winnerName} moved it ${when} later. A card has one place: the later move wins, and the card is never duplicated.`;
    case 'tombstone-lww':
      return won ? 'Deleted and restored at the same time: the later of the two wins, and that is this one.' : `Deleted and restored at the same time: the later one, on ${winnerName}, wins.`;
    case 'add-wins': {
      const label = (winner.value as TagAdd).label;
      return won
        ? `${loserName} removed "${label}" without having seen this add. Adding wins, so the label stays.`
        : `${winnerName} added "${label}" at the same time. Adding wins, so the label stays.`;
    }
    case 'delete-wins': {
      const what = loser.kind === 'append' ? 'comment' : 'edit';
      return won
        ? `${loserName} had made a ${what} on it meanwhile. Deleting wins, and the ${what} is kept in the history: restoring the card brings it back.`
        : `The card was deleted on ${winnerName}. Deleting wins; this ${what} is kept in the history and comes back if the card is restored.`;
    }
  }
}

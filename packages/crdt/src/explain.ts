import type { TagAdd, TagRemove } from './fold.ts';
import { formatHlc, hlcGreater } from './hlc.ts';
import { registerOf } from './op.ts';
import type { Op } from './op.ts';

/** The rule that decided a conflict. The merge desk prints these names. */
export type RuleName = 'field-lww' | 'position-lww' | 'tombstone-lww' | 'add-wins' | 'delete-wins';

export const RULE_TITLES: Readonly<Record<RuleName, string>> = {
  'field-lww': 'last writer wins',
  'position-lww': 'position register, last writer wins',
  'tombstone-lww': 'delete or restore, last writer wins',
  'add-wins': 'add wins over concurrent remove',
  'delete-wins': 'delete wins, edit kept in history',
};

export interface MergeReason {
  readonly rule: RuleName;
  readonly winner: Op;
  readonly loser: Op;
  /** One line, e.g. "last writer wins: B 14:02:11.004 > A 14:02:09.871". */
  readonly text: string;
}

export type ReplicaName = (replica: string) => string;

const sameName: ReplicaName = (r) => r;

function lww(rule: RuleName, a: Op, b: Op, name: ReplicaName): MergeReason {
  const [winner, loser] = hlcGreater(a.hlc, b.hlc) ? [a, b] : [b, a];
  let text = `${RULE_TITLES[rule]}: ${name(winner.replica)} ${formatHlc(winner.hlc)} > ${name(loser.replica)} ${formatHlc(loser.hlc)}`;
  if (rule === 'position-lww') text += ', the losing move is discarded, never duplicated';
  return { rule, winner, loser, text };
}

const EDITS = new Set(['set', 'move', 'tag+', 'tag-', 'append']);

/**
 * Why two concurrent ops on the same entity resolve the way they do, or null when they do not conflict (different
 * fields, two comments, ops on different entities). Pure: depends only on the two ops.
 */
export function explain(a: Op, b: Op, name: ReplicaName = sameName): MergeReason | null {
  if (a.target !== b.target || a.id === b.id) return null;

  const ra = registerOf(a);
  if (ra !== null && ra === registerOf(b)) {
    if (ra === 'position') return lww('position-lww', a, b, name);
    if (ra === 'deleted') return lww('tombstone-lww', a, b, name);
    return lww('field-lww', a, b, name);
  }

  const add = a.kind === 'tag+' ? a : b.kind === 'tag+' ? b : null;
  const remove = a.kind === 'tag-' ? a : b.kind === 'tag-' ? b : null;
  if (add && remove && (add.value as TagAdd).label === (remove.value as TagRemove).label) {
    // A remove that listed this add's tag had seen it: that is a plain removal, not a conflict.
    if ((remove.value as TagRemove).tags.includes(add.id)) return null;
    return {
      rule: 'add-wins',
      winner: add,
      loser: remove,
      text: `${RULE_TITLES['add-wins']}: ${name(remove.replica)} removed only the "${(add.value as TagAdd).label}" it had seen`,
    };
  }

  const del = a.kind === 'delete' ? a : b.kind === 'delete' ? b : null;
  const edit = del === a ? b : a;
  if (del && EDITS.has(edit.kind)) {
    return {
      rule: 'delete-wins',
      winner: del,
      loser: edit,
      text: `${RULE_TITLES['delete-wins']}: the card stays deleted, ${name(edit.replica)}'s ${edit.kind === 'append' ? 'comment' : 'edit'} can come back with restore`,
    };
  }
  return null;
}

/** Every conflict between an arriving op and the ops the receiver made while apart. */
export function conflictsWith(op: Op, local: Iterable<Op>, name: ReplicaName = sameName): MergeReason[] {
  const reasons: MergeReason[] = [];
  for (const other of local) {
    if (other.replica === op.replica) continue;
    const reason = explain(op, other, name);
    if (reason) reasons.push(reason);
  }
  return reasons;
}

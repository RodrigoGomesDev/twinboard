import { formatHlc } from '@twinboard/crdt';
import type { BoardState, Op, Position, TagAdd } from '@twinboard/crdt';

/** "move TB-12 to Review", "set TB-14 title to "Export board as CSV"": how the desk names an op. */
export function describeOp(op: Op, known: BoardState): string {
  const entity = known.entities[op.target];
  const ref = typeof entity?.fields.ref === 'string' ? entity.fields.ref : op.target.slice(0, 6);
  const columnTitle = (id: string) => {
    const title = known.entities[id]?.fields.title;
    return typeof title === 'string' ? title : id;
  };
  switch (op.kind) {
    case 'create':
      if (op.entity === 'card') {
        const v = op.value as { title?: string; position?: Position };
        return `create ${ref} "${v.title ?? ''}" in ${columnTitle(v.position?.column ?? '')}`;
      }
      return `create ${op.entity} "${String((op.value as { title?: string }).title ?? '')}"`;
    case 'set':
      return `set ${ref} ${op.field ?? ''} to ${JSON.stringify(op.value)}`;
    case 'move':
      return `move ${ref} to ${columnTitle((op.value as Position).column)}`;
    case 'delete':
      return `delete ${ref}`;
    case 'restore':
      return `restore ${ref}`;
    case 'tag+':
      return `add label "${(op.value as TagAdd).label}" to ${ref}`;
    case 'tag-':
      return `remove label "${(op.value as TagAdd).label}" from ${ref}`;
    case 'append':
      return `comment on ${ref}: "${String(op.value)}"`;
  }
}

export function clock(op: Op): string {
  return formatHlc(op.hlc);
}

export function shortHash(hash: string): string {
  return hash.slice(0, 8);
}

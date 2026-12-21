import type { Hlc, ReplicaId } from './hlc.ts';

export type EntityKind = 'board' | 'column' | 'card';

export type OpKind = 'create' | 'set' | 'move' | 'delete' | 'restore' | 'tag+' | 'tag-' | 'append';

/**
 * One edit. Ops are immutable, identified by `${replica}:${seq}`, and the whole board state is a pure function of
 * the set of ops a replica holds (see fold). Applying the same op twice, or in any order, gives the same state.
 */
export interface Op {
  readonly id: string;
  readonly replica: ReplicaId;
  /** 1, 2, 3... per replica, used by version vectors. */
  readonly seq: number;
  readonly hlc: Hlc;
  readonly kind: OpKind;
  readonly entity: EntityKind;
  /** The entity id. */
  readonly target: string;
  /** For set: the field written ('title', 'description', 'points'...). */
  readonly field?: string;
  readonly value?: unknown;
}

export function opId(replica: ReplicaId, seq: number): string {
  return `${replica}:${seq}`;
}

/** The register an op writes, or null for ops that do not write a register (labels, comments). */
export function registerOf(op: Op): string | null {
  switch (op.kind) {
    case 'set':
      return op.field ?? null;
    case 'move':
      return 'position';
    case 'delete':
    case 'restore':
      return 'deleted';
    default:
      return null;
  }
}

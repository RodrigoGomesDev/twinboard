import { conflictsWith } from './explain.ts';
import type { MergeReason, ReplicaName } from './explain.ts';
import { fold } from './fold.ts';
import type { BoardState } from './fold.ts';
import { compareHlc } from './hlc.ts';
import type { Op } from './op.ts';

export type Side = 'A' | 'B';

/** One op crossing the link after a reconnect, with what it meant on the receiving side. */
export interface Transfer {
  readonly op: Op;
  readonly from: Side;
  readonly to: Side;
  readonly reasons: readonly MergeReason[];
  /** won: it beat the receiver's concurrent op(s); lost: it was overridden; clean: nothing to decide. */
  readonly outcome: 'won' | 'lost' | 'clean';
}

/**
 * The exchange two diverged copies make when they reconnect: each side sends what the other lacks, and the ops
 * cross one by one in HLC order. The merge desk steps through this list; the states at any step are pure folds.
 */
export function planReconnect(a: readonly Op[], b: readonly Op[], name?: ReplicaName): Transfer[] {
  const aIds = new Set(a.map((op) => op.id));
  const bIds = new Set(b.map((op) => op.id));
  const onlyA = a.filter((op) => !bIds.has(op.id));
  const onlyB = b.filter((op) => !aIds.has(op.id));
  const crossing = [...onlyA.map((op) => ['A', op] as const), ...onlyB.map((op) => ['B', op] as const)].sort(([, x], [, y]) => compareHlc(x.hlc, y.hlc));

  return crossing.map(([from, op]) => {
    const to: Side = from === 'A' ? 'B' : 'A';
    const reasons = conflictsWith(op, from === 'A' ? onlyB : onlyA, name);
    const outcome = reasons.length === 0 ? 'clean' : reasons.every((r) => r.winner.id === op.id) ? 'won' : 'lost';
    return { op, from, to, reasons, outcome };
  });
}

/** Both copies after the first `step` transfers have arrived. */
export function statesAt(a: readonly Op[], b: readonly Op[], plan: readonly Transfer[], step: number): { a: BoardState; b: BoardState } {
  const arrived = plan.slice(0, step);
  return {
    a: fold([...a, ...arrived.filter((t) => t.to === 'A').map((t) => t.op)]),
    b: fold([...b, ...arrived.filter((t) => t.to === 'B').map((t) => t.op)]),
  };
}

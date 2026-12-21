import { boardView, createReplica, fold, planReconnect, seededScenario, stateHash, statesAt } from '@twinboard/crdt';
import type { BoardState, BoardView, Op, ReplicaName, Side, Transfer } from '@twinboard/crdt';
import { applyAction } from '../board/actions.ts';
import type { BoardAction } from '../board/actions.ts';

/**
 * The merge desk: two copies of one board with a fake network between them. While "apart", each copy takes edits on
 * its own. Reconnect computes the exchange (planReconnect) and the desk steps through it; every frame is a pure fold,
 * so stepping back is as cheap as stepping forward.
 */
export interface Desk {
  readonly phase: 'apart' | 'merging';
  readonly a: readonly Op[];
  readonly b: readonly Op[];
  readonly plan: readonly Transfer[];
  readonly step: number;
  readonly names: ReplicaName;
  readonly replicas: { readonly A: string; readonly B: string };
}

export function initialDesk(): Desk {
  const s = seededScenario();
  return { phase: 'apart', a: s.a, b: s.b, plan: [], step: 0, names: s.names, replicas: s.replicas };
}

export function reconnect(desk: Desk): Desk {
  if (desk.phase !== 'apart') return desk;
  return { ...desk, phase: 'merging', plan: planReconnect(desk.a, desk.b, desk.names), step: 0 };
}

export function stepTo(desk: Desk, step: number): Desk {
  if (desk.phase !== 'merging') return desk;
  return { ...desk, step: Math.max(0, Math.min(desk.plan.length, step)) };
}

export function isConverged(desk: Desk): boolean {
  return desk.phase === 'merging' && desk.step === desk.plan.length;
}

/** After a full merge: both copies hold every op, and the link drops again so they can drift apart again. */
export function goOffline(desk: Desk): Desk {
  if (!isConverged(desk)) return desk;
  const all = [...new Map([...desk.a, ...desk.b].map((op) => [op.id, op])).values()];
  return { ...desk, phase: 'apart', a: all, b: all, plan: [], step: 0 };
}

/** A local edit on one copy while the link is down. */
export function edit(desk: Desk, side: Side, view: BoardView, action: BoardAction, now: () => number = Date.now): Desk {
  if (desk.phase !== 'apart') return desk;
  const ops = side === 'A' ? desk.a : desk.b;
  const replica = createReplica({ id: desk.replicas[side], ops, now });
  const op = applyAction(replica, view, action);
  return side === 'A' ? { ...desk, a: [...desk.a, op] } : { ...desk, b: [...desk.b, op] };
}

export interface Frame {
  readonly a: BoardState;
  readonly b: BoardState;
  readonly hashA: string;
  readonly hashB: string;
  /** The transfer that just arrived, if any. */
  readonly current: Transfer | null;
  /** Ops each side still lacks. */
  readonly pendingToA: number;
  readonly pendingToB: number;
}

export function frame(desk: Desk): Frame {
  const states =
    desk.phase === 'merging' ? statesAt(desk.a, desk.b, desk.plan, desk.step) : { a: fold(desk.a), b: fold(desk.b) };
  const ids = (ops: readonly Op[]) => new Set(ops.map((op) => op.id));
  let pendingToA: number;
  let pendingToB: number;
  if (desk.phase === 'merging') {
    const left = desk.plan.slice(desk.step);
    pendingToA = left.filter((t) => t.to === 'A').length;
    pendingToB = left.filter((t) => t.to === 'B').length;
  } else {
    const inA = ids(desk.a);
    const inB = ids(desk.b);
    pendingToA = desk.b.filter((op) => !inA.has(op.id)).length;
    pendingToB = desk.a.filter((op) => !inB.has(op.id)).length;
  }
  return {
    a: states.a,
    b: states.b,
    hashA: stateHash(states.a),
    hashB: stateHash(states.b),
    current: desk.phase === 'merging' && desk.step > 0 ? desk.plan[desk.step - 1]! : null,
    pendingToA,
    pendingToB,
  };
}

/** Everything both copies know, for naming cards and columns in the log. */
export function lookup(desk: Desk): BoardView {
  return boardView(fold([...desk.a, ...desk.b]));
}

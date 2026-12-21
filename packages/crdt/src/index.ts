export { compareHlc, createClock, encodeHlc, formatHlc, hlcGreater, MAX_DRIFT_MS } from './hlc.ts';
export type { Clock, Hlc, ReplicaId } from './hlc.ts';
export { opId, registerOf } from './op.ts';
export type { EntityKind, Op, OpKind } from './op.ts';
export { canonicalJson, fold, stateHash } from './fold.ts';
export type { BoardState, Entity, Register } from './fold.ts';

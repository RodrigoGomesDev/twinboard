import { fold, liveTags } from './fold.ts';
import type { BoardState, TagAdd } from './fold.ts';
import { createClock } from './hlc.ts';
import type { Clock, ReplicaId } from './hlc.ts';
import { opId } from './op.ts';
import type { EntityKind, Op, OpKind } from './op.ts';

/** Highest contiguous seq seen per replica: { a7k2: 12 } means a7k2:1..12 are all here. */
export type VersionVector = Readonly<Record<ReplicaId, number>>;

/** What a caller asks for; the replica adds id, seq and clock. */
export interface Edit {
  readonly kind: OpKind;
  readonly entity: EntityKind;
  readonly target: string;
  readonly field?: string;
  readonly value?: unknown;
}

export interface ReceiveResult {
  /** Ops that were new to this replica. */
  readonly added: readonly Op[];
  /** Ops stamped more than MAX_DRIFT_MS ahead of this replica's wall clock. Kept, but flagged. */
  readonly future: readonly Op[];
}

export interface Replica {
  readonly id: ReplicaId;
  readonly clock: Clock;
  ops(): readonly Op[];
  has(id: string): boolean;
  versionVector(): VersionVector;
  /** Records a local edit as a new op and returns it. */
  apply(edit: Edit): Op;
  /** Takes ops from another replica. Idempotent: already-known ops are ignored. */
  receive(ops: Iterable<Op>): ReceiveResult;
  /** Every op this replica has that a peer with `vv` lacks. */
  missingFor(vv: VersionVector): Op[];
  state(): BoardState;
}

const REPLICA_ID = /^[1-9A-Za-z]{2,16}$/;

/** A random replica id. No zeros, so ids can end fractional order keys (see keys.ts). */
export function randomReplicaId(random: () => number = Math.random, length = 4): ReplicaId {
  const alphabet = '123456789abcdefghijkmnpqrstuvwxyz';
  let id = '';
  for (let i = 0; i < length; i++) id += alphabet[Math.floor(random() * alphabet.length)];
  return id;
}

export interface ReplicaOptions {
  readonly id: ReplicaId;
  readonly clock?: Clock;
  readonly now?: () => number;
  /** Ops loaded from storage. */
  readonly ops?: Iterable<Op>;
}

export function createReplica(options: ReplicaOptions): Replica {
  const { id } = options;
  if (!REPLICA_ID.test(id)) throw new Error(`replica id must be 2-16 chars of [1-9A-Za-z], got "${id}"`);
  const clock = options.clock ?? createClock(id, options.now);
  const log = new Map<string, Op>();
  const seqs = new Map<ReplicaId, Set<number>>();
  const contiguous = new Map<ReplicaId, number>();
  let cached: BoardState | null = null;

  function store(op: Op): boolean {
    if (log.has(op.id)) return false;
    log.set(op.id, op);
    let set = seqs.get(op.replica);
    if (!set) seqs.set(op.replica, (set = new Set()));
    set.add(op.seq);
    let top = contiguous.get(op.replica) ?? 0;
    while (set.has(top + 1)) top += 1;
    contiguous.set(op.replica, top);
    cached = null;
    return true;
  }

  function nextSeq(): number {
    const own = seqs.get(id);
    return own ? Math.max(...own) + 1 : 1;
  }

  for (const op of options.ops ?? []) {
    store(op);
    clock.receive(op.hlc);
  }

  return {
    id,
    clock,
    ops: () => [...log.values()],
    has: (opIdValue) => log.has(opIdValue),
    versionVector: () => Object.fromEntries([...contiguous.entries()].sort(([a], [b]) => (a < b ? -1 : 1))),
    apply(edit) {
      const seq = nextSeq();
      let value = edit.value;
      if (edit.kind === 'tag-') {
        const label = (edit.value as TagAdd).label;
        value = { label, tags: liveTags(log.values(), edit.target, label) };
      }
      const op: Op = { ...edit, value, id: opId(id, seq), replica: id, seq, hlc: clock.tick() };
      store(op);
      return op;
    },
    receive(ops) {
      const added: Op[] = [];
      const future: Op[] = [];
      for (const op of ops) {
        if (!store(op)) continue;
        added.push(op);
        if (!clock.receive(op.hlc)) future.push(op);
      }
      return { added, future };
    },
    missingFor(vv) {
      return [...log.values()].filter((op) => op.seq > (vv[op.replica] ?? 0));
    },
    state() {
      cached ??= fold(log.values());
      return cached;
    },
  };
}

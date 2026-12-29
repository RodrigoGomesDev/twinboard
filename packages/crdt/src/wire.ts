import type { Op } from './op.ts';
import type { VersionVector } from './replica.ts';

/**
 * What two copies of a board say to each other, over any transport. `hello` carries what the sender already has, so
 * the other side answers with only the missing ops. Every message is safe to lose, repeat or reorder.
 */
export type ClientMsg = { readonly t: 'hello'; readonly vv: VersionVector } | { readonly t: 'ops'; readonly ops: readonly Op[] };
export type RelayMsg =
  /** Ends the answer to a hello: from here on both sides know what the other has. */
  | { readonly t: 'hello'; readonly vv: VersionVector }
  | { readonly t: 'ops'; readonly ops: readonly Op[]; readonly vv: VersionVector }
  | { readonly t: 'ack'; readonly vv: VersionVector }
  /** How many screens have the board open right now. */
  | { readonly t: 'screens'; readonly n: number };

/** The most operations one shared board holds. */
export const MAX_SHARED_OPS = 5_000;
export const MAX_OP_CHARS = 16_000;
export const OPS_PER_MSG = 30;
export const MAX_MSG_CHARS = MAX_OP_CHARS * OPS_PER_MSG + 1_000;

/**
 * Close codes the relay ends a socket with. Only `full` is final: a board at its size limit stays there, so the page
 * stops and says so. After any other close (or a plain network drop) the page reconnects with backoff, says hello and
 * sends again whatever the relay did not ack.
 */
export const CLOSE = {
  /** The board reached its size limit. */
  full: 4001,
  /** The device sent more messages than the pace limit allows. */
  tooFast: 4002,
  /** The message was not a valid device message. */
  badMessage: 4003,
  /** The relay could not save the ops just sent; nothing of them was kept, so sending them again is safe. */
  notSaved: 4004,
} as const;

/** Whether the page should connect again after the relay closed its socket with `code`. */
export function reconnects(code: number): boolean {
  return code !== CLOSE.full;
}

/** A board anyone with the link can open: "s-" and 22 random characters (about 130 bits), so it cannot be guessed. */
export const SHARED_BOARD = /^s-[0-9A-Za-z]{22}$/;

const REPLICA = /^[1-9A-Za-z]{2,16}$/;
const ID = /^[0-9A-Za-z][\w-]{0,63}$/;
const KEY = /^[0-9A-Za-z]{0,399}[1-9A-Za-z]$/;
const CARD_FIELDS = new Set(['title', 'points', 'type', 'assignee', 'description', 'ref']);

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const isScalar = (v: unknown) => v === null || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));

function isPosition(v: unknown, needsColumn: boolean): boolean {
  if (!isRec(v) || typeof v.key !== 'string' || !KEY.test(v.key)) return false;
  return needsColumn ? typeof v.column === 'string' && ID.test(v.column) : v.column === undefined;
}

function validValue(op: Rec): boolean {
  const v = op.value;
  switch (op.kind) {
    case 'create':
      if (!isRec(v)) return false;
      return Object.entries(v).every(([field, x]) => (field === 'position' ? isPosition(x, op.entity === 'card') : CARD_FIELDS.has(field) && isScalar(x)));
    case 'set':
      return typeof op.field === 'string' && CARD_FIELDS.has(op.field) && isScalar(v);
    case 'move':
      return isPosition(v, op.entity === 'card');
    case 'delete':
    case 'restore':
      return typeof v === 'boolean';
    case 'tag+':
      return isRec(v) && typeof v.label === 'string';
    case 'tag-':
      return isRec(v) && typeof v.label === 'string' && Array.isArray(v.tags) && v.tags.every((x) => typeof x === 'string');
    case 'append':
      return typeof v === 'string';
    default:
      return false;
  }
}

/** Checks an op that came from outside. A bad one would otherwise stay in every copy's log and break the board. */
export function isOp(value: unknown): value is Op {
  if (!isRec(value)) return false;
  const { id, replica, seq, hlc, entity, target } = value;
  return (
    typeof replica === 'string' &&
    REPLICA.test(replica) &&
    isCount(seq) &&
    seq > 0 &&
    id === `${replica}:${seq}` &&
    isRec(hlc) &&
    isCount(hlc.ms) &&
    hlc.ms < 8.64e15 &&
    isCount(hlc.c) &&
    hlc.r === replica &&
    (entity === 'board' || entity === 'column' || entity === 'card') &&
    typeof target === 'string' &&
    ID.test(target) &&
    validValue(value) &&
    JSON.stringify(value).length <= MAX_OP_CHARS
  );
}

function isVersionVector(v: unknown): v is VersionVector {
  return isRec(v) && Object.entries(v).every(([r, n]) => REPLICA.test(r) && isCount(n));
}

/** Parses a message, dropping ops that do not pass isOp. Null when it is not a message at all. */
export function parseMsg(text: string): ClientMsg | RelayMsg | null {
  let m: unknown;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRec(m)) return null;
  if (m.t === 'screens') return isCount(m.n) ? { t: 'screens', n: m.n } : null;
  if (m.t === 'ops') {
    if (!Array.isArray(m.ops)) return null;
    const ops = m.ops.filter(isOp);
    return isVersionVector(m.vv) ? { t: 'ops', ops, vv: m.vv } : { t: 'ops', ops };
  }
  if ((m.t === 'hello' || m.t === 'ack') && isVersionVector(m.vv)) return { t: m.t, vv: m.vv };
  return null;
}

/** Splits ops into messages of at most OPS_PER_MSG. */
export function batches(ops: readonly Op[]): Op[][] {
  const out: Op[][] = [];
  for (let i = 0; i < ops.length; i += OPS_PER_MSG) out.push(ops.slice(i, i + OPS_PER_MSG));
  return out;
}

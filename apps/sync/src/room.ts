import { batches, CLOSE, createReplica, MAX_MSG_CHARS, parseMsg, SHARED_BOARD } from '@twinboard/crdt';
import type { Op, RelayMsg, Replica } from '@twinboard/crdt';

/**
 * The relay's rules, with no Cloudflare API in them, so they run in plain unit tests.
 * `index.ts` is the thin part: sockets, SQLite and the alarm.
 */

export const MAX_OPS = 5_000;
export const MAX_SCREENS = 20;
export const MSGS_PER_WINDOW = 120;
export const WINDOW_MS = 10_000;
export const DAY = 86_400_000;
export const KEEP_DAYS = 30;

const ORIGINS = /^(https:\/\/rodrigogomesdev\.github\.io|http:\/\/localhost:\d+)$/;

/** What the Worker does with a request before it reaches a board: answer the health check, refuse it, or hand it to `board`. */
export type Route = { readonly health: true } | { readonly board: string } | { readonly status: number; readonly body: string };

export function route(url: string, headers: { get(name: string): string | null }): Route {
  const { pathname } = new URL(url);
  if (pathname === '/health') return { health: true };
  const board = /^\/b\/([\w-]+)$/.exec(pathname)?.[1];
  if (!board || !SHARED_BOARD.test(board)) return { status: 404, body: 'not found' };
  if (headers.get('Upgrade') !== 'websocket') return { status: 426, body: 'expected a WebSocket' };
  if (!ORIGINS.test(headers.get('Origin') ?? '')) return { status: 403, body: 'forbidden' };
  return { board };
}

/**
 * Whether a board with `screens` open connections takes one more. The count comes from the socket layer, which
 * includes sockets still closing, so a cap that is briefly too strict is the worst case, never one too loose.
 */
export function seat(screens: number): { readonly status: number; readonly body: string } | null {
  return screens < MAX_SCREENS ? null : { status: 429, body: 'too many screens' };
}

/** Messages per connection in a fixed window. A device that sends more is cut off. */
export class Pace {
  private since = Number.NEGATIVE_INFINITY;
  private n = 0;

  allows(now: number): boolean {
    if (now - this.since > WINDOW_MS) {
      this.since = now;
      this.n = 0;
    }
    this.n += 1;
    return this.n <= MSGS_PER_WINDOW;
  }
}

/** The new expiry time for a board that was just edited, or null when the current one is recent enough. */
export function nextExpiry(current: number | null, now: number): number | null {
  return current === null || current < now + (KEEP_DAYS - 1) * DAY ? now + KEEP_DAYS * DAY : null;
}

/** What the socket layer must do after a message. */
export interface Outcome {
  /** To the device that sent the message, in order. */
  readonly reply: readonly RelayMsg[];
  /** To every other screen of the board. */
  readonly others: readonly RelayMsg[];
  readonly close?: { readonly code: number; readonly reason: string };
  /** The screen count changed: tell every screen. */
  readonly screens?: true;
  /** New ops were stored: push the expiry forward. */
  readonly edited?: true;
}

/**
 * One board. It is a copy like any other: it stores the ops it receives and answers a hello with the missing ones.
 * It never settles a conflict, because every device folds the same ops into the same board.
 */
export class Room {
  private copy: Replica;

  /**
   * `persist` writes new ops to storage; it runs before the copy takes them, so a failed write changes nothing and the
   * device is told to come back and send them again.
   */
  constructor(
    ops: Iterable<Op>,
    private readonly persist: (ops: readonly Op[]) => void,
  ) {
    this.copy = createReplica({ id: 'relay', ops });
  }

  get size(): number {
    return this.copy.ops().length;
  }

  receive(data: string | ArrayBuffer): Outcome {
    const msg = typeof data === 'string' && data.length <= MAX_MSG_CHARS ? parseMsg(data) : null;
    if (msg?.t === 'hello') {
      const vv = this.copy.versionVector();
      const reply: RelayMsg[] = batches(this.copy.missingFor(msg.vv)).map((ops) => ({ t: 'ops', ops, vv }));
      reply.push({ t: 'hello', vv });
      return { reply, others: [], screens: true };
    }
    if (msg?.t === 'ops') {
      const fresh = msg.ops.filter((op) => !this.copy.has(op.id));
      if (this.size + fresh.length > MAX_OPS) return { reply: [], others: [], close: { code: CLOSE.full, reason: 'board is full' } };
      if (fresh.length === 0) return { reply: [{ t: 'ack', vv: this.copy.versionVector() }], others: [] };
      try {
        this.persist(fresh);
      } catch {
        return { reply: [], others: [], close: { code: CLOSE.notSaved, reason: 'could not save, send again' } };
      }
      this.copy.receive(fresh);
      const vv = this.copy.versionVector();
      return { reply: [{ t: 'ack', vv }], others: [{ t: 'ops', ops: fresh, vv }], edited: true };
    }
    return { reply: [], others: [], close: { code: CLOSE.badMessage, reason: 'not a twinboard message' } };
  }

  /** The board expired: start over empty. */
  forget(): void {
    this.copy = createReplica({ id: 'relay' });
  }
}

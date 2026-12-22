import { DurableObject } from 'cloudflare:workers';
import { batches, createReplica, MAX_MSG_CHARS, parseMsg, SHARED_BOARD } from '@twinboard/crdt';
import type { Op, RelayMsg, Replica } from '@twinboard/crdt';

export interface Env {
  readonly ROOMS: DurableObjectNamespace<BoardRoom>;
  readonly CONNECTS: RateLimit;
}

const ORIGINS = /^(https:\/\/rodrigogomesdev\.github\.io|http:\/\/localhost:\d+)$/;
const MAX_OPS = 5_000;
const MAX_SCREENS = 20;
const MSGS_PER_WINDOW = 120;
const WINDOW_MS = 10_000;
const DAY = 86_400_000;
const KEEP_DAYS = 30;

/** Close codes the page understands. */
const FULL = 4001;
const TOO_FAST = 4002;
const BAD_MESSAGE = 4003;

/**
 * One board. It is a copy like any other: it stores the ops it receives and answers a hello with the missing ones.
 * It never settles a conflict, because every device folds the same ops into the same board.
 */
export class BoardRoom extends DurableObject<Env> {
  private copy: Replica;
  private hasTable: boolean;
  private readonly pace = new WeakMap<WebSocket, { since: number; n: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Idle sockets hibernate; the runtime answers pings without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    const { sql } = ctx.storage;
    // The table is made on the first write, so opening a link that leads nowhere stores nothing.
    this.hasTable = sql.exec(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'ops'`).toArray().length > 0;
    const ops = this.hasTable ? sql.exec<{ body: string }>('SELECT body FROM ops').toArray().map((r) => JSON.parse(r.body) as Op) : [];
    this.copy = createReplica({ id: 'relay', ops });
  }

  override fetch(): Response {
    if (this.ctx.getWebSockets().length >= MAX_SCREENS) return new Response('too many screens', { status: 429 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (!this.keepsPace(ws)) return ws.close(TOO_FAST, 'too many messages');
    const msg = typeof data === 'string' && data.length <= MAX_MSG_CHARS ? parseMsg(data) : null;
    if (msg?.t === 'hello') {
      const vv = this.copy.versionVector();
      for (const ops of batches(this.copy.missingFor(msg.vv))) send(ws, { t: 'ops', ops, vv });
      send(ws, { t: 'hello', vv });
      this.tellScreens();
    } else if (msg?.t === 'ops') {
      const fresh = msg.ops.filter((op) => !this.copy.has(op.id));
      if (this.copy.ops().length + fresh.length > MAX_OPS) return ws.close(FULL, 'board is full');
      if (fresh.length > 0) {
        this.store(fresh);
        this.copy.receive(fresh);
        const vv = this.copy.versionVector();
        for (const peer of this.ctx.getWebSockets()) if (peer !== ws) send(peer, { t: 'ops', ops: fresh, vv });
        await this.keepAlive();
      }
      send(ws, { t: 'ack', vv: this.copy.versionVector() });
    } else {
      ws.close(BAD_MESSAGE, 'not a twinboard message');
    }
  }

  override webSocketClose(ws: WebSocket): void {
    this.tellScreens(ws);
  }

  override webSocketError(ws: WebSocket): void {
    this.tellScreens(ws);
  }

  /** Nobody edited for KEEP_DAYS: forget the board. A device that still has it uploads it again when it opens it. */
  override async alarm(): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) ws.close(1001, 'expired');
    await this.ctx.storage.deleteAll();
    this.hasTable = false;
    this.copy = createReplica({ id: 'relay' });
  }

  private store(ops: readonly Op[]): void {
    const { sql } = this.ctx.storage;
    if (!this.hasTable) {
      sql.exec('CREATE TABLE ops (id TEXT PRIMARY KEY, body TEXT NOT NULL) WITHOUT ROWID');
      this.hasTable = true;
    }
    for (const op of ops) sql.exec('INSERT OR IGNORE INTO ops (id, body) VALUES (?, ?)', op.id, JSON.stringify(op));
  }

  /** Pushes the expiry date forward, at most once a day so it costs no write per edit. */
  private async keepAlive(): Promise<void> {
    const at = await this.ctx.storage.getAlarm();
    const now = Date.now();
    if (at === null || at < now + (KEEP_DAYS - 1) * DAY) await this.ctx.storage.setAlarm(now + KEEP_DAYS * DAY);
  }

  private keepsPace(ws: WebSocket): boolean {
    const now = Date.now();
    let p = this.pace.get(ws);
    if (!p || now - p.since > WINDOW_MS) this.pace.set(ws, (p = { since: now, n: 0 }));
    p.n += 1;
    return p.n <= MSGS_PER_WINDOW;
  }

  private tellScreens(leaving?: WebSocket): void {
    const open = this.ctx.getWebSockets().filter((ws) => ws !== leaving && ws.readyState === WebSocket.OPEN);
    for (const ws of open) send(ws, { t: 'screens', n: open.length });
  }
}

function send(ws: WebSocket, msg: RelayMsg): void {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // The socket closed in the meantime; that device asks again when it reconnects.
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/health') return Response.json({ ok: true });
    const board = /^\/b\/([\w-]+)$/.exec(pathname)?.[1];
    if (!board || !SHARED_BOARD.test(board)) return new Response('not found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected a WebSocket', { status: 426 });
    if (!ORIGINS.test(request.headers.get('Origin') ?? '')) return new Response('forbidden', { status: 403 });
    const { success } = await env.CONNECTS.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'local' });
    if (!success) return new Response('slow down', { status: 429 });
    return env.ROOMS.get(env.ROOMS.idFromName(board)).fetch(request);
  },
} satisfies ExportedHandler<Env>;

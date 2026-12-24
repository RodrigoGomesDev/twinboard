import { DurableObject } from 'cloudflare:workers';
import { CLOSE } from '@twinboard/crdt';
import type { Op, RelayMsg } from '@twinboard/crdt';
import { nextExpiry, Pace, Room, route, seat } from './room.ts';

export interface Env {
  readonly ROOMS: DurableObjectNamespace<BoardRoom>;
  readonly CONNECTS: RateLimit;
}

/** The socket, storage and alarm side of one board. The rules live in `room.ts`. */
export class BoardRoom extends DurableObject<Env> {
  private readonly room: Room;
  private hasTable: boolean;
  private readonly pace = new WeakMap<WebSocket, Pace>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Idle sockets hibernate; the runtime answers pings without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    const { sql } = ctx.storage;
    // The table is made on the first write, so opening a link that leads nowhere stores nothing.
    this.hasTable = sql.exec(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'ops'`).toArray().length > 0;
    const ops = this.hasTable ? sql.exec<{ body: string }>('SELECT body FROM ops').toArray().map((r) => JSON.parse(r.body) as Op) : [];
    this.room = new Room(ops, (fresh) => this.store(fresh));
  }

  override fetch(): Response {
    const full = seat(this.ctx.getWebSockets().length);
    if (full) return new Response(full.body, { status: full.status });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    let pace = this.pace.get(ws);
    if (!pace) this.pace.set(ws, (pace = new Pace()));
    if (!pace.allows(Date.now())) return ws.close(CLOSE.tooFast, 'too many messages');
    const out = this.room.receive(data);
    for (const peer of this.ctx.getWebSockets()) if (peer !== ws) for (const msg of out.others) send(peer, msg);
    if (out.edited) await this.keepAlive();
    for (const msg of out.reply) send(ws, msg);
    if (out.close) return ws.close(out.close.code, out.close.reason);
    if (out.screens) this.tellScreens();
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
    this.room.forget();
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
    const at = nextExpiry(await this.ctx.storage.getAlarm(), Date.now());
    if (at !== null) await this.ctx.storage.setAlarm(at);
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
    const r = route(request.url, request.headers);
    if ('health' in r) return Response.json({ ok: true });
    if ('status' in r) return new Response(r.body, { status: r.status });
    const { success } = await env.CONNECTS.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'local' });
    if (!success) return new Response('slow down', { status: 429 });
    return env.ROOMS.get(env.ROOMS.idFromName(r.board)).fetch(request);
  },
} satisfies ExportedHandler<Env>;

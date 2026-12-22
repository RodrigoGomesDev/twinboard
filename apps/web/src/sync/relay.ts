import { MAX_MSG_CHARS, parseMsg } from '@twinboard/crdt';
import type { ClientMsg, RelayMsg } from '@twinboard/crdt';

export const SYNC_URL: string = (import.meta.env.VITE_SYNC_URL as string | undefined) ?? 'wss://twinboard-sync.twinboard-sync.workers.dev';

const PING_MS = 25_000;
const PONG_MS = 8_000;
const MAX_WAIT_MS = 30_000;
/** Close code of the relay for a board that reached its size limit: retrying cannot help. */
const FULL = 4001;

export interface RelayEvents {
  onOpen(): void;
  onMessage(msg: RelayMsg): void;
  onDown(full: boolean): void;
}

export interface RelayLink {
  send(msg: ClientMsg): void;
  close(): void;
}

/** A WebSocket to the relay that comes back by itself: after a drop, when wifi returns and when the phone wakes up. */
export function connectRelay(board: string, on: RelayEvents): RelayLink {
  let ws: WebSocket | null = null;
  let tries = 0;
  let stopped = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let pong: ReturnType<typeof setTimeout> | undefined;

  function drop(full = false) {
    const old = ws;
    ws = null;
    clearTimeout(pong);
    clearTimeout(retry);
    if (old) {
      old.onopen = old.onmessage = old.onclose = null;
      old.close();
    }
    on.onDown(full);
    if (full) stopped = true;
    if (stopped || !navigator.onLine) return;
    retry = setTimeout(open, Math.min(MAX_WAIT_MS, 1000 * 2 ** tries++) * (0.7 + Math.random() * 0.6));
  }

  function open() {
    clearTimeout(retry);
    if (stopped || ws) return;
    const socket = new WebSocket(`${SYNC_URL}/b/${board}`);
    ws = socket;
    socket.onopen = () => {
      tries = 0;
      on.onOpen();
    };
    socket.onmessage = (e: MessageEvent<unknown>) => {
      clearTimeout(pong);
      if (typeof e.data !== 'string' || e.data === 'pong' || e.data.length > MAX_MSG_CHARS * 2) return;
      const msg = parseMsg(e.data);
      if (msg) on.onMessage(msg as RelayMsg);
    };
    socket.onclose = (e) => drop(e.code === FULL);
  }

  /** A socket can look open long after the network under it is gone, so ask and expect an answer. */
  function ping() {
    if (ws?.readyState !== WebSocket.OPEN) return;
    ws.send('ping');
    clearTimeout(pong);
    pong = setTimeout(() => drop(), PONG_MS);
  }

  const wake = () => {
    if (document.visibilityState !== 'visible') return;
    if (ws) ping();
    else open();
  };
  const offline = () => drop();
  const beat = setInterval(ping, PING_MS);
  window.addEventListener('online', open);
  window.addEventListener('offline', offline);
  document.addEventListener('visibilitychange', wake);
  open();

  return {
    send(msg) {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    },
    close() {
      stopped = true;
      clearInterval(beat);
      clearTimeout(retry);
      clearTimeout(pong);
      window.removeEventListener('online', open);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', wake);
      if (ws) {
        ws.onopen = ws.onmessage = ws.onclose = null;
        ws.close();
        ws = null;
      }
    },
  };
}

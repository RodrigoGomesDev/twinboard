import { randomReplicaId } from '@twinboard/crdt';
import type { Op } from '@twinboard/crdt';

/**
 * The op log in IndexedDB, one row per op, plus the replica ids this browser uses for each board. The board is
 * rebuilt by folding the ops on load, so storage is append-only and never has to be migrated with the state shape.
 */
const DB_NAME = 'twinboard';
const VERSION = 1;

interface OpRow {
  readonly key: string;
  readonly board: string;
  readonly op: Op;
}

interface MetaRow {
  readonly board: string;
  /** The first copy id this browser used for the board. */
  readonly replica: string;
  /** Every copy id it used: one per tab that was open at the same time. */
  readonly mine?: readonly string[];
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      const ops = db.createObjectStore('ops', { keyPath: 'key' });
      ops.createIndex('board', 'board');
      db.createObjectStore('meta', { keyPath: 'board' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('could not open IndexedDB'));
  });
  return opening;
}

export async function loadOps(board: string): Promise<Op[]> {
  const db = await open();
  const tx = db.transaction('ops', 'readonly');
  const rows = await request(tx.objectStore('ops').index('board').getAll(board) as IDBRequest<OpRow[]>);
  return rows.map((r) => r.op);
}

/** Holds a lock until the returned function is called or the tab goes away. Null when another tab has it. */
function hold(name: string): Promise<(() => void) | null> {
  return new Promise((resolve, reject) => {
    navigator.locks
      .request(name, { ifAvailable: true }, (lock) => {
        if (!lock) return resolve(null);
        return new Promise<void>((release) => resolve(release));
      })
      .catch(reject);
  });
}

export interface Claim {
  readonly id: string;
  readonly mine: ReadonlySet<string>;
  readonly release: () => void;
}

/**
 * The copy id for this tab. Ops are numbered per copy, so two open tabs must never share one: each tab locks its id,
 * and a tab that finds them all taken adds another. Call it with the board's open lock held.
 */
export async function claimReplica(board: string): Promise<Claim> {
  const db = await open();
  const row = await request(db.transaction('meta', 'readonly').objectStore('meta').get(board) as IDBRequest<MetaRow | undefined>);
  const mine = row ? [...(row.mine ?? [row.replica])] : [];
  for (const id of mine) {
    const release = await hold(`twinboard:copy:${board}:${id}`);
    if (release) return { id, mine: new Set(mine), release };
  }
  const id = randomReplicaId(Math.random, 8);
  const release = (await hold(`twinboard:copy:${board}:${id}`)) ?? (() => undefined);
  mine.push(id);
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ board, replica: mine[0]!, mine } satisfies MetaRow);
  await done(tx);
  return { id, mine: new Set(mine), release };
}

const SHARED_KEY = 'twinboard:shared';

/** Remembers the last shared board opened here, so the home board can link back to it. */
export function saveShared(board: string): void {
  localStorage.setItem(SHARED_KEY, board);
}

export function lastShared(): string | null {
  return localStorage.getItem(SHARED_KEY);
}

const OPENED_KEY = 'twinboard:opened';

/** The last board opened from a file, for the same kind of link back. */
export function saveOpened(board: string): void {
  localStorage.setItem(OPENED_KEY, board);
}

export function lastOpened(): string | null {
  return localStorage.getItem(OPENED_KEY);
}

export async function appendOps(board: string, ops: readonly Op[]): Promise<void> {
  if (ops.length === 0) return;
  const db = await open();
  const tx = db.transaction('ops', 'readwrite');
  const store = tx.objectStore('ops');
  for (const op of ops) store.put({ key: `${board}/${op.id}`, board, op } satisfies OpRow);
  // Without waiting to go idle: the last write of a page may be made while it is being left.
  tx.commit();
  await done(tx);
}

export async function clearBoard(board: string): Promise<void> {
  const db = await open();
  const tx = db.transaction(['ops', 'meta'], 'readwrite');
  const keys = await request(tx.objectStore('ops').index('board').getAllKeys(board));
  for (const key of keys) tx.objectStore('ops').delete(key);
  tx.objectStore('meta').delete(board);
  await done(tx);
}

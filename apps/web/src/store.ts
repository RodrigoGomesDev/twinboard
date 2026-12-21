import type { Op } from '@twinboard/crdt';

/**
 * The op log in IndexedDB, one row per op, plus the replica id this browser uses for each board. The board is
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
  readonly replica: string;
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

export interface StoredBoard {
  readonly replica: string | null;
  readonly ops: Op[];
}

export async function loadBoard(board: string): Promise<StoredBoard> {
  const db = await open();
  const tx = db.transaction(['ops', 'meta'], 'readonly');
  const rows = await request(tx.objectStore('ops').index('board').getAll(board) as IDBRequest<OpRow[]>);
  const meta = await request(tx.objectStore('meta').get(board) as IDBRequest<MetaRow | undefined>);
  return { replica: meta?.replica ?? null, ops: rows.map((r) => r.op) };
}

export async function saveReplicaId(board: string, replica: string): Promise<void> {
  const db = await open();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ board, replica } satisfies MetaRow);
  await done(tx);
}

export async function appendOps(board: string, ops: readonly Op[]): Promise<void> {
  if (ops.length === 0) return;
  const db = await open();
  const tx = db.transaction('ops', 'readwrite');
  const store = tx.objectStore('ops');
  for (const op of ops) store.put({ key: `${board}/${op.id}`, board, op } satisfies OpRow);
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

import { batches, boardView, createReplica, fileBoardId, isOp, SHARED_BOARD } from '@twinboard/crdt';
import type { BoardView, Op, RelayMsg, VersionVector } from '@twinboard/crdt';
import { applyAction } from '../board/actions.ts';
import type { BoardAction } from '../board/actions.ts';
import type { Mark } from '../board/Board.tsx';
import { seedStarterBoard } from '../starter.ts';
import { appendOps, claimReplica, clearBoard, loadOps, saveOpened, saveShared } from '../store.ts';
import { connectRelay } from './relay.ts';
import type { RelayLink } from './relay.ts';

/** Null for a board that lives only in this browser. */
export interface LinkState {
  readonly status: 'connecting' | 'on' | 'off' | 'full';
  /** Edits the relay does not have yet; null while we have not heard from it since the page opened. */
  readonly waiting: number | null;
  /** Screens with this board open now, this one included. */
  readonly screens: number;
}

export interface Snapshot {
  readonly view: BoardView;
  /** Ops whose IndexedDB write has completed, so the count on screen never runs ahead of the disk. */
  readonly saved: number;
  readonly link: LinkState | null;
  /** Cards another screen has just changed. */
  readonly marks: ReadonlyMap<string, Mark>;
  /** False for a link with nothing behind it: not here, and not on the relay. */
  readonly empty: boolean;
  /** The copy ids of this browser: who "You" is in the comments. */
  readonly mine: ReadonlySet<string>;
}

export interface Session {
  act(action: BoardAction): void;
  /** Every op of the board, for saving it as a file. */
  ops(): readonly Op[];
  /** Takes the ops of a file of this board. Resolves to how many were new, once they are on disk. */
  merge(ops: readonly Op[]): Promise<number>;
  /** Copies the board to a new shared one and returns its id. */
  share(): Promise<string>;
  /** Erases the board from this browser; every open tab starts over. */
  reset(): Promise<void>;
  close(): void;
}

export interface SessionEvents {
  onChange(snapshot: Snapshot): void;
  onError(error: unknown): void;
  /** Another tab erased the board: open it again. */
  onReset(): void;
}

type TabMsg = { t: 'hello'; vv: VersionVector } | { t: 'ops'; ops: Op[] } | { t: 'reset' };

const MARK_MS = 2500;
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

export function newSharedId(): string {
  let id = 's-';
  while (id.length < 24) for (const byte of crypto.getRandomValues(new Uint8Array(32))) if (byte < 248 && id.length < 24) id += ALPHABET[byte % 62];
  return id;
}

/** A board that came from a file: it lives only in this browser and never gets the starter cards. */
export const isFileBoard = (board: string) => board.startsWith('f-');

/**
 * Stores a file as a board of its own, or adds to the one an earlier file of the same board made. Returns its id.
 */
export async function openFileBoard(ops: readonly Op[]): Promise<string> {
  const id = fileBoardId(ops);
  await appendOps(id, ops);
  // A tab that already shows this board picks the new ops up.
  const tabs = new BroadcastChannel(`twinboard:${id}`);
  tabs.postMessage({ t: 'ops', ops: [...ops] } satisfies TabMsg);
  tabs.close();
  return id;
}

/**
 * One open board: the copy in memory, its log on disk, the other tabs of this browser and, for a shared board, the
 * relay. An edit is shown at once, then written, and only then sent: a change others have seen is never lost here,
 * and its number is never used twice.
 */
export async function openSession(board: string, on: SessionEvents): Promise<Session> {
  const shared = SHARED_BOARD.test(board);
  // One tab at a time opens a board, so two tabs on a first visit do not both add the starter cards.
  const { replica, mine, release } = await navigator.locks.request(`twinboard:open:${board}`, async () => {
    const claim = await claimReplica(board);
    const copy = createReplica({ id: claim.id, ops: await loadOps(board) });
    if (!shared && !isFileBoard(board) && copy.ops().length === 0) {
      seedStarterBoard(copy);
      await appendOps(board, copy.ops());
    }
    return { replica: copy, mine: claim.mine, release: claim.release };
  });

  let closed = false;
  let saved = replica.ops().length;
  let status: LinkState['status'] = 'connecting';
  let screens = 1;
  let relayVv: VersionVector | null = null;
  let relay: RelayLink | null = null;
  const unwritten = new Set<string>();
  const inFlight = new Set<string>();
  const marks = new Map<string, Mark>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const tabs = new BroadcastChannel(`twinboard:${board}`);

  function emit() {
    if (closed) return;
    on.onChange({
      view: boardView(replica.state()),
      saved,
      link: shared ? { status, waiting: relayVv && replica.missingFor(relayVv).length, screens } : null,
      marks: new Map(marks),
      empty: (shared || isFileBoard(board)) && replica.ops().length === 0,
      mine,
    });
  }

  async function write(ops: readonly Op[]) {
    for (const op of ops) unwritten.add(op.id);
    try {
      await appendOps(board, ops);
    } catch (e) {
      if (!closed) on.onError(e);
      return false;
    }
    for (const op of ops) unwritten.delete(op.id);
    saved += ops.length;
    push();
    emit();
    return true;
  }

  function push() {
    if (!relay || status !== 'on' || !relayVv) return;
    const ops = replica.missingFor(relayVv).filter((op) => !unwritten.has(op.id) && !inFlight.has(op.id));
    for (const batch of batches(ops)) {
      for (const op of batch) inFlight.add(op.id);
      relay.send({ t: 'ops', ops: batch });
    }
  }

  function receive(ops: readonly Op[], quiet = false) {
    const { added } = replica.receive(ops);
    const written = added.length === 0 ? Promise.resolve(true) : write(added);
    if (added.length === 0) return { added, written };
    if (!quiet) {
      const changed = new Map<string, Mark>();
      for (const op of added) if (op.entity === 'card') changed.set(op.target, op.kind === 'create' || changed.get(op.target) === 'new' ? 'new' : 'arrived');
      for (const [card, mark] of changed) marks.set(card, mark);
      const timer = setTimeout(() => {
        timers.delete(timer);
        for (const [card, mark] of changed) if (marks.get(card) === mark) marks.delete(card);
        emit();
      }, MARK_MS);
      timers.add(timer);
    }
    emit();
    return { added, written };
  }

  function fromRelay(msg: RelayMsg) {
    switch (msg.t) {
      case 'ops':
        // The first load of a shared board is not news about every card.
        receive(msg.ops, replica.ops().length === 0 || status !== 'on');
        if (status === 'on') relayVv = msg.vv;
        return emit();
      case 'hello':
        relayVv = msg.vv;
        status = 'on';
        inFlight.clear();
        push();
        return emit();
      case 'ack':
        relayVv = msg.vv;
        return emit();
      case 'screens':
        screens = msg.n;
        return emit();
    }
  }

  function close() {
    if (closed) return;
    closed = true;
    relay?.close();
    tabs.close();
    for (const timer of timers) clearTimeout(timer);
    release();
  }

  tabs.onmessage = (e: MessageEvent<TabMsg>) => {
    const msg = e.data;
    if (msg.t === 'reset') {
      close();
      on.onReset();
    } else if (msg.t === 'ops') receive(msg.ops.filter(isOp));
    else {
      const ops = replica.missingFor(msg.vv).filter((op) => !unwritten.has(op.id));
      if (ops.length > 0) tabs.postMessage({ t: 'ops', ops } satisfies TabMsg);
    }
  };
  // Catches an edit another tab made between our read of the disk and the line above.
  tabs.postMessage({ t: 'hello', vv: replica.versionVector() } satisfies TabMsg);

  if (shared) {
    relay = connectRelay(board, {
      onOpen: () => relay?.send({ t: 'hello', vv: replica.versionVector() }),
      onMessage: fromRelay,
      onDown(full) {
        status = full ? 'full' : 'off';
        screens = 1;
        inFlight.clear();
        emit();
      },
    });
    if (!navigator.onLine) status = 'off';
    saveShared(board);
  }
  if (isFileBoard(board) && replica.ops().length > 0) saveOpened(board);
  emit();

  return {
    act(action) {
      const op = applyAction(replica, boardView(replica.state()), action);
      const wrote = write([op]);
      emit();
      void wrote.then((ok) => {
        if (ok && !closed) tabs.postMessage({ t: 'ops', ops: [op] } satisfies TabMsg);
      });
    },
    ops: () => replica.ops(),
    async merge(ops) {
      const { added, written } = receive(ops);
      if ((await written) && added.length > 0 && !closed) tabs.postMessage({ t: 'ops', ops: [...added] } satisfies TabMsg);
      return added.length;
    },
    async share() {
      const id = newSharedId();
      await appendOps(id, replica.ops());
      saveShared(id);
      return id;
    },
    async reset() {
      await clearBoard(board);
      tabs.postMessage({ t: 'reset' } satisfies TabMsg);
      close();
    },
    close,
  };
}

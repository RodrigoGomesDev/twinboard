import { boardView, createReplica, randomReplicaId } from '@twinboard/crdt';
import type { BoardView, Replica } from '@twinboard/crdt';
import { useEffect, useState } from 'react';
import { applyAction } from './board/actions.ts';
import type { BoardAction } from './board/actions.ts';
import { Board, KeyboardHelp } from './board/Board.tsx';
import { seedStarterBoard } from './starter.ts';
import { appendOps, clearBoard, loadBoard, saveReplicaId } from './store.ts';

type Loaded = { replica: Replica; view: BoardView };

/** Loads the board's op log from IndexedDB, or seeds the starter board the first time. */
async function openLocalBoard(board: string): Promise<Replica> {
  const stored = await loadBoard(board);
  const id = stored.replica ?? randomReplicaId();
  const replica = createReplica({ id, ops: stored.ops });
  if (stored.replica === null) await saveReplicaId(board, id);
  if (stored.ops.length === 0) {
    seedStarterBoard(replica);
    await appendOps(board, replica.ops());
  }
  return replica;
}

export function BoardPage({ board }: { board: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    let live = true;
    openLocalBoard(board).then(
      (replica) => live && setLoaded({ replica, view: boardView(replica.state()) }),
      (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      live = false;
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, [board]);

  if (error) return <main className="page">Could not open the local database: {error}</main>;
  if (!loaded) return <main className="page muted">Loading the op log...</main>;
  const { replica, view } = loaded;

  function onAction(action: BoardAction) {
    const op = applyAction(replica, view, action);
    setLoaded({ replica, view: boardView(replica.state()) });
    appendOps(board, [op]).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }

  async function reset() {
    await clearBoard(board);
    const fresh = await openLocalBoard(board);
    setLoaded({ replica: fresh, view: boardView(fresh.state()) });
  }

  return (
    <main className="page board-page">
      <div className="board-head">
        <h1>{view.title}</h1>
        <span className="muted mono">
          replica {replica.id} · {replica.ops().length} ops saved in this browser · {online ? 'online' : 'offline'}
        </span>
        <span className="spacer" />
        <button className="btn small" onClick={() => void reset()}>
          Start over
        </button>
      </div>
      <KeyboardHelp />
      <Board view={view} label={view.title} onAction={onAction} />
    </main>
  );
}

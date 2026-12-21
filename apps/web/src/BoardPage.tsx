import { boardView, createReplica, randomReplicaId } from '@twinboard/crdt';
import type { BoardView, Replica } from '@twinboard/crdt';
import { useEffect, useState } from 'react';
import { applyAction } from './board/actions.ts';
import type { BoardAction } from './board/actions.ts';
import { Board } from './board/Board.tsx';
import { MEMBERS } from './members.ts';
import { seedStarterBoard } from './starter.ts';
import { appendOps, clearBoard, loadBoard, saveReplicaId } from './store.ts';
import { Avatar } from './ui.tsx';

type Loaded = { replica: Replica; view: BoardView };

const TIP_KEY = 'twinboard:tip-offline';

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
  const [tip, setTip] = useState(() => localStorage.getItem(TIP_KEY) === null);

  useEffect(() => {
    let live = true;
    openLocalBoard(board).then(
      (replica) => live && setLoaded({ replica, view: boardView(replica.state()) }),
      (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [board]);

  if (error) return <main className="board-page center">Could not open the local database: {error}</main>;
  if (!loaded) return <main className="board-page center">Loading your board...</main>;
  const { replica, view } = loaded;

  function onAction(action: BoardAction) {
    const op = applyAction(replica, view, action);
    setLoaded({ replica, view: boardView(replica.state()) });
    appendOps(board, [op]).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }

  async function reset() {
    if (!window.confirm('Start over? Your changes to this board in this browser will be erased.')) return;
    await clearBoard(board);
    const fresh = await openLocalBoard(board);
    setLoaded({ replica: fresh, view: boardView(fresh.state()) });
  }

  return (
    <main className="board-page">
      <div className="board-bar">
        <h1>{view.title}</h1>
        <span className="team" aria-label="Members">
          {MEMBERS.map((m) => (
            <Avatar key={m.id} id={m.id} size={28} />
          ))}
        </span>
        <span className="spacer" />
        <span className="saved">{replica.ops().length} changes saved in this browser</span>
        <button type="button" className="btn glass" onClick={() => void reset()}>
          Start over
        </button>
        <a className="btn white" href="#/two">
          See it on two devices
        </a>
      </div>
      <Board view={view} label={view.title} onAction={onAction} />
      {tip && (
        <aside className="tip" aria-label="Tip">
          <strong>Try it offline</strong>
          <p>Turn your wifi off and keep editing. Every change is saved in this browser, and a reload brings the board back as you left it.</p>
          <button
            type="button"
            className="btn white"
            onClick={() => {
              localStorage.setItem(TIP_KEY, '1');
              setTip(false);
            }}
          >
            Got it
          </button>
        </aside>
      )}
    </main>
  );
}

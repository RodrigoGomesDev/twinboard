import { boardView, createReplica, randomReplicaId } from '@twinboard/crdt';
import type { BoardView, Replica } from '@twinboard/crdt';
import { useEffect, useState } from 'react';
import { applyAction } from './board/actions.ts';
import type { BoardAction } from './board/actions.ts';
import { Board } from './board/Board.tsx';
import { useLang } from './i18n.ts';
import { MEMBERS } from './members.ts';
import { seedStarterBoard } from './starter.ts';
import { appendOps, clearBoard, loadBoard, saveReplicaId } from './store.ts';
import { Avatar } from './ui.tsx';

/** `saved` counts ops whose IndexedDB write has completed, so the count on screen never runs ahead of the disk. */
type Loaded = { replica: Replica; view: BoardView; saved: number };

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
  const { t } = useLang();

  useEffect(() => {
    let live = true;
    openLocalBoard(board).then(
      (replica) => live && setLoaded({ replica, view: boardView(replica.state()), saved: replica.ops().length }),
      (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [board]);

  if (error) return <main className="board-page center">{t.page.dbError} {error}</main>;
  if (!loaded) return <main className="board-page center">{t.page.loading}</main>;
  const { replica, view } = loaded;

  function onAction(action: BoardAction) {
    const op = applyAction(replica, view, action);
    setLoaded((l) => l && { ...l, view: boardView(replica.state()) });
    appendOps(board, [op]).then(
      () => setLoaded((l) => (l?.replica === replica ? { ...l, saved: l.saved + 1 } : l)),
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    );
  }

  async function reset() {
    if (!window.confirm(t.page.confirmReset)) return;
    await clearBoard(board);
    const fresh = await openLocalBoard(board);
    setLoaded({ replica: fresh, view: boardView(fresh.state()), saved: fresh.ops().length });
  }

  return (
    <main className="board-page">
      <div className="board-bar">
        <h1>{view.title}</h1>
        <span className="team" aria-label={t.page.members}>
          {MEMBERS.map((m) => (
            <Avatar key={m.id} id={m.id} size={28} />
          ))}
        </span>
        <span className="spacer" />
        <span className="saved">{t.page.saved(loaded.saved)}</span>
        <button type="button" className="btn glass" onClick={() => void reset()}>
          {t.page.startOver}
        </button>
        <a className="btn white" href="#/two">
          {t.page.seeTwo}
        </a>
      </div>
      <Board view={view} label={view.title} onAction={onAction} />
      {tip && (
        <aside className="tip" aria-label={t.page.tipLabel}>
          <strong>{t.page.tipTitle}</strong>
          <p>{t.page.tipText}</p>
          <button
            type="button"
            className="btn white"
            onClick={() => {
              localStorage.setItem(TIP_KEY, '1');
              setTip(false);
            }}
          >
            {t.page.gotIt}
          </button>
        </aside>
      )}
    </main>
  );
}

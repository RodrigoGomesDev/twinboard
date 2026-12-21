import { boardView, createReplica, randomReplicaId } from '@twinboard/crdt';
import type { Replica } from '@twinboard/crdt';
import { useState } from 'react';
import { applyAction } from './board/actions.ts';
import type { BoardAction } from './board/actions.ts';
import { Board, KeyboardHelp } from './board/Board.tsx';
import { seedStarterBoard } from './starter.ts';

function freshReplica(): Replica {
  const replica = createReplica({ id: randomReplicaId() });
  seedStarterBoard(replica);
  return replica;
}

export function BoardPage() {
  const [replica] = useState(freshReplica);
  const [view, setView] = useState(() => boardView(replica.state()));

  function onAction(action: BoardAction) {
    applyAction(replica, view, action);
    setView(boardView(replica.state()));
  }

  return (
    <main className="page board-page">
      <div className="board-head">
        <h1>{view.title}</h1>
        <span className="muted mono">
          replica {replica.id} · {replica.ops().length} ops
        </span>
      </div>
      <KeyboardHelp />
      <Board view={view} label={view.title} onAction={onAction} />
    </main>
  );
}

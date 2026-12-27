import { SHARED_BOARD } from '@twinboard/crdt';
import { useEffect, useRef, useState } from 'react';
import { Board } from './board/Board.tsx';
import { formatFilter, parseFilter } from './board/filter.ts';
import type { CardFilter } from './board/filter.ts';
import { FilterBar } from './board/FilterMenu.tsx';
import { downloadBoard } from './files.ts';
import { useLang } from './i18n.ts';
import type { Dict } from './i18n.ts';
import { boardHash } from './router.ts';
import { lastShared } from './store.ts';
import { openSession } from './sync/session.ts';
import type { LinkState, Session, Snapshot } from './sync/session.ts';
import { ShareDialog } from './sync/ShareDialog.tsx';

const TIP_KEY = 'twinboard:tip-offline';

/** The board whose link was just created: its page opens with the QR code on screen. */
let justShared: string | null = null;

function linkText(link: LinkState, t: Dict): string {
  switch (link.status) {
    case 'connecting':
      return t.share.connecting;
    case 'full':
      return t.share.full;
    case 'off':
      return link.waiting ? t.share.waiting(link.waiting) : t.share.offline;
    case 'on':
      return link.waiting ? t.share.sending(link.waiting) : t.share.live(link.screens);
  }
}

/** `query` is the hash after `?`; it holds the card filter, so a filtered board is a link. */
export function BoardPage({ board, query }: { board: string; query: string }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const session = useRef<Session | null>(null);
  const shared = SHARED_BOARD.test(board);
  const [sharing, setSharing] = useState(() => justShared === board);
  const [tip, setTip] = useState(() => localStorage.getItem(TIP_KEY) === null);
  const { t } = useLang();
  // The filter lives in the link. A click updates it in place; a link opened or typed arrives as a new `query`.
  const [seen, setSeen] = useState(query);
  const [filter, setFilterState] = useState(() => parseFilter(query));
  if (seen !== query) {
    setSeen(query);
    setFilterState(parseFilter(query));
  }

  useEffect(() => {
    let live = true;
    const fail = (e: unknown) => live && setError(e instanceof Error ? e.message : String(e));
    openSession(board, {
      onChange: (s) => live && setSnap(s),
      onError: fail,
      onReset: () => live && setRound((n) => n + 1),
    }).then((s) => {
      if (live) session.current = s;
      else s.close();
    }, fail);
    return () => {
      live = false;
      session.current?.close();
      session.current = null;
    };
  }, [board, round]);

  if (error) return <main className="board-page center">{t.page.dbError} {error}</main>;
  if (!snap) return <main className="board-page center">{t.page.loading}</main>;
  if (snap.empty) {
    const status = snap.link?.status;
    return (
      <main className="board-page center">
        <p role="status">{status === 'on' ? t.share.gone : status === 'connecting' ? t.share.opening : t.share.unreachable}</p>
        {status !== 'connecting' && (
          <a className="btn white" href="#/">
            {t.share.home}
          </a>
        )}
      </main>
    );
  }
  const { view, link } = snap;
  const back = shared ? null : lastShared();

  function setFilter(next: CardFilter) {
    setFilterState(next);
    // Rewrites the link in place: no navigation, no history entry per click, and the board never reloads.
    window.history.replaceState(window.history.state, '', boardHash(board, formatFilter(next)));
  }

  async function reset() {
    if (!window.confirm(t.page.confirmReset)) return;
    await session.current?.reset();
    setRound((n) => n + 1);
  }

  async function createLink() {
    try {
      const id = await session.current?.share();
      if (!id) return;
      justShared = id;
      window.location.hash = boardHash(id, '');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  function saveFile() {
    const ops = session.current?.ops();
    if (ops) downloadBoard({ board, title: view.title, exportedAt: new Date().toISOString() }, ops);
  }

  function closeShare() {
    justShared = null;
    setSharing(false);
  }

  return (
    <main className="board-page">
      <div className="board-bar">
        <h1>{view.title}</h1>
        <FilterBar view={view} filter={filter} onChange={setFilter} />
        <span className="spacer" />
        {link ? (
          <span className={`live ${link.status}`} role="status">
            <span className="dot" aria-hidden />
            {linkText(link, t)}
          </span>
        ) : (
          <>
            <span className="saved">{t.page.saved(snap.saved)}</span>
            <button type="button" className="btn glass" onClick={() => void reset()}>
              {t.page.startOver}
            </button>
          </>
        )}
        {back && (
          <a className="btn glass" href={boardHash(back, '')}>
            {t.share.back}
          </a>
        )}
        <button type="button" className="btn white" onClick={() => setSharing(true)}>
          {shared ? t.share.show : t.share.open}
        </button>
      </div>
      <Board
        view={view}
        label={view.title}
        marks={snap.marks}
        authorName={(id) => (snap.mine.has(id) ? t.board.you : t.share.other)}
        onAction={(action) => session.current?.act(action)}
        filter={filter}
      />
      {sharing && <ShareDialog url={shared ? `${window.location.origin}${window.location.pathname}${boardHash(board, '')}` : null} onCreate={createLink} onSave={saveFile} onClose={closeShare} />}
      {tip && !shared && (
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

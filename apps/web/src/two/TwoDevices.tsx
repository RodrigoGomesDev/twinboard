import { boardView, compareHlc, fold } from '@twinboard/crdt';
import type { Op, Side, Transfer } from '@twinboard/crdt';
import { useEffect, useMemo, useState } from 'react';
import { Board } from '../board/Board.tsx';
import type { Mark } from '../board/Board.tsx';
import { useLang } from '../i18n.ts';
import { humanOp, humanWhy } from './human.ts';
import { edit, frame, goOffline, initialDesk, isConverged, reconnect, stepTo } from './model.ts';
import type { Desk } from './model.ts';
import './two.css';

const SPEEDS = [0.4, 1, 3] as const;
const BASE_INTERVAL_MS = 1600;

function marksFor(side: Side, current: Transfer | null): Map<string, Mark> {
  const marks = new Map<string, Mark>();
  if (!current || current.to !== side) return marks;
  marks.set(current.op.target, current.outcome === 'won' ? 'won' : current.outcome === 'lost' ? 'lost' : current.op.kind === 'create' ? 'new' : 'arrived');
  return marks;
}

/** Ops one side made while the link was down, oldest first. */
function offlineEdits(desk: Desk): { side: Side; op: Op }[] {
  const inA = new Set(desk.a.map((op) => op.id));
  const inB = new Set(desk.b.map((op) => op.id));
  return [...desk.a.filter((op) => !inB.has(op.id)).map((op) => ({ side: 'A' as const, op })), ...desk.b.filter((op) => !inA.has(op.id)).map((op) => ({ side: 'B' as const, op }))].sort((x, y) =>
    compareHlc(x.op.hlc, y.op.hlc),
  );
}

export function TwoDevices() {
  const { lang, t } = useLang();
  const DEVICES = t.devices;
  const [desk, setDesk] = useState(initialDesk);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const f = useMemo(() => frame(desk), [desk]);
  const viewA = useMemo(() => boardView(f.a), [f.a]);
  const viewB = useMemo(() => boardView(f.b), [f.b]);
  const known = useMemo(() => fold([...desk.a, ...desk.b]), [desk.a, desk.b]);
  const device = (replica: string): string => DEVICES[desk.names(replica) === 'B' ? 'B' : 'A'];
  const converged = isConverged(desk);
  const apart = desk.phase === 'apart';
  const pending = offlineEdits(desk);

  // Playing stops by itself at the last change: `running` is derived, not stored.
  const running = playing && desk.phase === 'merging' && !converged;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setDesk((d) => stepTo(d, d.step + 1)), BASE_INTERVAL_MS / speed);
    return () => clearTimeout(timer);
  }, [running, desk, speed]);

  const pause = () => setPlaying(false);
  const net = (side: Side) => {
    if (apart) {
      const waiting = pending.filter((p) => p.side === side).length;
      return { cls: 'off', text: t.two.netOffline(waiting) };
    }
    if (converged) return { cls: 'on', text: t.two.netUpToDate };
    const left = side === 'A' ? f.pendingToA : f.pendingToB;
    return { cls: 'sync', text: t.two.netSyncing(left) };
  };

  const hint = apart ? t.two.hintApart : converged ? t.two.hintDone : t.two.hintSyncing;

  return (
    <main className="two">
      <div className="two-bar">
        <div className="two-intro">
          <h1>{t.two.title}</h1>
          <p>{hint}</p>
        </div>
        <div className="controls" role="toolbar" aria-label={t.two.controls}>
          {apart ? (
            <button
              type="button"
              className="btn white"
              onClick={() => {
                setDesk(reconnect);
                setPlaying(true);
              }}
              disabled={pending.length === 0}
            >
              {t.two.bringOnline}
            </button>
          ) : converged ? (
            <button type="button" className="btn white" onClick={() => setDesk(goOffline)}>
              {t.two.offlineAgain}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn glass"
                disabled={desk.step === 0}
                onClick={() => {
                  pause();
                  setDesk((d) => stepTo(d, d.step - 1));
                }}
              >
                {t.two.back}
              </button>
              <button type="button" className="btn white" onClick={() => setPlaying(!running)}>
                {running ? t.two.pause : t.two.play}
              </button>
              <button
                type="button"
                className="btn glass"
                onClick={() => {
                  pause();
                  setDesk((d) => stepTo(d, d.step + 1));
                }}
              >
                {t.two.next}
              </button>
              <span className="speeds" role="radiogroup" aria-label={t.two.speed}>
                {SPEEDS.map((factor, i) => (
                  <button key={factor} type="button" role="radio" aria-checked={factor === speed} className={`btn glass small${factor === speed ? ' on' : ''}`} onClick={() => setSpeed(factor)}>
                    {t.two.speeds[i]}
                  </button>
                ))}
              </span>
            </>
          )}
          <button
            type="button"
            className="btn glass"
            onClick={() => {
              pause();
              setDesk(initialDesk());
            }}
          >
            {t.two.startOver}
          </button>
        </div>
      </div>

      <div className="two-grid">
        {(['A', 'B'] as const).map((side) => {
          const n = net(side);
          const view = side === 'A' ? viewA : viewB;
          return (
            <section key={side} className={`device device-${side}`} aria-label={DEVICES[side]}>
              <header className="device-head">
                <span className="device-mark" aria-hidden>
                  {DEVICES[side][0]}
                </span>
                <h2>{DEVICES[side]}</h2>
                <span className="spacer" />
                <span className={`device-net ${n.cls}`}>
                  <span className="dot" aria-hidden />
                  {n.text}
                </span>
              </header>
              <div className="device-screen">
                <Board
                  view={view}
                  label={t.two.boardOn(DEVICES[side])}
                  compact
                  where={DEVICES[side]}
                  authorName={device}
                  marks={marksFor(side, f.current)}
                  onAction={apart ? (a) => setDesk((d) => edit(d, side, view, a)) : undefined}
                />
              </div>
            </section>
          );
        })}

        <aside className="feed" aria-label={t.two.feed}>
          {apart ? (
            <>
              <h2>{t.two.waiting(pending.length)}</h2>
              <ol>
                {pending.map(({ side, op }) => (
                  <li key={op.id} className="event">
                    <span className={`who who-${side}`}>{DEVICES[side][0]}</span>
                    <span>
                      <b>{DEVICES[side]}</b> {humanOp(op, known, lang)}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <>
              <h2>{converged ? t.two.allSynced(desk.plan.length) : t.two.syncing(desk.step, desk.plan.length)}</h2>
              {converged && (
                <p className="match" title={t.two.hashTitle(f.hashA)}>
                  {t.two.same}
                </p>
              )}
              <ol>
                {desk.plan.map((tr, i) => {
                  const state = i + 1 === desk.step ? 'now' : i + 1 > desk.step ? 'waiting' : 'done';
                  const why = state === 'waiting' ? null : humanWhy(tr, device, lang);
                  return (
                    <li key={tr.op.id} className={`event ${state}`}>
                      <button
                        type="button"
                        className="event-hit"
                        onClick={() => {
                          pause();
                          setDesk((d) => stepTo(d, i + 1));
                        }}
                        aria-label={t.two.goTo(i + 1)}
                      />
                      <span className={`who who-${tr.from}`}>{DEVICES[tr.from][0]}</span>
                      <span>
                        <b>{DEVICES[tr.from]}</b> {humanOp(tr.op, known, lang)}
                        {state !== 'waiting' && (
                          <span className={`outcome ${tr.outcome}`}>
                            {tr.outcome === 'clean' ? t.two.clean(DEVICES[tr.to]) : tr.outcome === 'won' ? `${t.two.kept} · ${why}` : `${t.two.overwritten} · ${why}`}
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}

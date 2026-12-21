import { boardView, compareHlc, fold } from '@twinboard/crdt';
import type { Op, Side, Transfer } from '@twinboard/crdt';
import { useEffect, useMemo, useState } from 'react';
import { Board } from '../board/Board.tsx';
import type { Mark } from '../board/Board.tsx';
import { DEVICES, humanOp, humanWhy } from './human.ts';
import { edit, frame, goOffline, initialDesk, isConverged, reconnect, stepTo } from './model.ts';
import type { Desk } from './model.ts';
import './two.css';

const SPEEDS = [
  { label: 'Slow', factor: 0.4 },
  { label: 'Normal', factor: 1 },
  { label: 'Fast', factor: 3 },
] as const;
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
      return { cls: 'off', text: `offline · ${waiting} change${waiting === 1 ? '' : 's'} waiting` };
    }
    if (converged) return { cls: 'on', text: 'online · up to date' };
    const left = side === 'A' ? f.pendingToA : f.pendingToB;
    return { cls: 'sync', text: `syncing · ${left} to receive` };
  };

  const hint = apart
    ? 'Both went offline and kept editing, some of it on the same cards. You can edit either one too. Then bring them back online.'
    : converged
      ? 'Every change has crossed. Both devices now show the exact same board.'
      : 'Changes cross one at a time. When two edits clash, a fixed rule settles it, the same way on both devices.';

  return (
    <main className="two">
      <div className="two-bar">
        <div className="two-intro">
          <h1>Same board, two devices</h1>
          <p>{hint}</p>
        </div>
        <div className="controls" role="toolbar" aria-label="Sync controls">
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
              Bring both online
            </button>
          ) : converged ? (
            <button type="button" className="btn white" onClick={() => setDesk(goOffline)}>
              Go offline again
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
                Back
              </button>
              <button type="button" className="btn white" onClick={() => setPlaying(!running)}>
                {running ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                className="btn glass"
                onClick={() => {
                  pause();
                  setDesk((d) => stepTo(d, d.step + 1));
                }}
              >
                Next
              </button>
              <span className="speeds" role="radiogroup" aria-label="Speed">
                {SPEEDS.map((s) => (
                  <button key={s.label} type="button" role="radio" aria-checked={s.factor === speed} className={`btn glass small${s.factor === speed ? ' on' : ''}`} onClick={() => setSpeed(s.factor)}>
                    {s.label}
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
            Start over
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
                  label={`Board on the ${DEVICES[side]}`}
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

        <aside className="feed" aria-label="What happens to each change">
          {apart ? (
            <>
              <h2>Waiting to sync · {pending.length}</h2>
              <ol>
                {pending.map(({ side, op }) => (
                  <li key={op.id} className="event">
                    <span className={`who who-${side}`}>{DEVICES[side][0]}</span>
                    <span>
                      <b>{DEVICES[side]}</b> {humanOp(op, known)}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <>
              <h2>{converged ? `All ${desk.plan.length} changes synced` : `Syncing · ${desk.step} of ${desk.plan.length}`}</h2>
              {converged && (
                <p className="match" title={`Both boards have the state hash ${f.hashA}`}>
                  Same board on both devices
                </p>
              )}
              <ol>
                {desk.plan.map((t, i) => {
                  const state = i + 1 === desk.step ? 'now' : i + 1 > desk.step ? 'waiting' : 'done';
                  const why = state === 'waiting' ? null : humanWhy(t, device);
                  return (
                    <li key={t.op.id} className={`event ${state}`}>
                      <button
                        type="button"
                        className="event-hit"
                        onClick={() => {
                          pause();
                          setDesk((d) => stepTo(d, i + 1));
                        }}
                        aria-label={`Go to change ${i + 1}`}
                      />
                      <span className={`who who-${t.from}`}>{DEVICES[t.from][0]}</span>
                      <span>
                        <b>{DEVICES[t.from]}</b> {humanOp(t.op, known)}
                        {state !== 'waiting' && (
                          <span className={`outcome ${t.outcome}`}>
                            {t.outcome === 'clean' ? `arrived on the ${DEVICES[t.to]}, nothing to settle` : t.outcome === 'won' ? `kept · ${why}` : `overwritten · ${why}`}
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

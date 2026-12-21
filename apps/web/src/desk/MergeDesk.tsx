import { boardView, fold, RULE_TITLES } from '@twinboard/crdt';
import type { Side, Transfer } from '@twinboard/crdt';
import { useEffect, useMemo, useState } from 'react';
import { Board } from '../board/Board.tsx';
import type { Mark } from '../board/Board.tsx';
import { clock, describeOp, shortHash } from './describe.ts';
import { edit, frame, goOffline, initialDesk, isConverged, reconnect, stepTo } from './model.ts';
import './desk.css';

const SPEEDS = [0.25, 1, 4] as const;
const BASE_INTERVAL_MS = 1400;

function marksFor(side: Side, current: Transfer | null): Map<string, Mark> {
  const marks = new Map<string, Mark>();
  if (!current || current.to !== side) return marks;
  marks.set(current.op.target, current.outcome === 'clean' ? 'arrived' : current.outcome === 'won' ? 'won' : 'lost');
  return marks;
}

export function MergeDesk() {
  const [desk, setDesk] = useState(initialDesk);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);

  const f = useMemo(() => frame(desk), [desk]);
  const viewA = useMemo(() => boardView(f.a), [f.a]);
  const viewB = useMemo(() => boardView(f.b), [f.b]);
  const known = useMemo(() => fold([...desk.a, ...desk.b]), [desk.a, desk.b]);
  const converged = isConverged(desk);
  const apart = desk.phase === 'apart';

  // Playing stops by itself at the last op: `running` is derived, not stored.
  const running = playing && desk.phase === 'merging' && !converged;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setDesk((d) => stepTo(d, d.step + 1)), BASE_INTERVAL_MS / speed);
    return () => clearTimeout(timer);
  }, [running, desk, speed]);

  const status = apart
    ? `offline · A has ${f.pendingToB} op${f.pendingToB === 1 ? '' : 's'} B lacks · B has ${f.pendingToA} A lacks`
    : converged
      ? 'online · converged'
      : `reconnecting · op ${desk.step} of ${desk.plan.length}`;

  return (
    <main className="page desk">
      <div className="desk-intro">
        <h1>Two copies of one board, edited apart</h1>
        <p className="muted">
          Both copies went offline and were edited on their own. Reconnect them and step through every operation that
          crosses the link: each conflict prints the rule that decided it, and both copies end with the same state hash.
          {apart && ' While they are apart you can edit either copy too.'}
        </p>
      </div>

      <div className="toolbar" role="toolbar" aria-label="Merge controls">
        {apart ? (
          <button className="btn primary" onClick={() => { setDesk(reconnect); setPlaying(true); }} disabled={f.pendingToA + f.pendingToB === 0}>
            Reconnect
          </button>
        ) : converged ? (
          <button className="btn primary" onClick={() => setDesk(goOffline)}>
            Go offline again
          </button>
        ) : (
          <button className="btn primary" onClick={() => setPlaying(!running)}>
            {running ? 'Pause' : 'Play'}
          </button>
        )}
        <span className="group">
          <button className="btn" disabled={apart || desk.step === 0} onClick={() => { setPlaying(false); setDesk((d) => stepTo(d, d.step - 1)); }}>
            Step back
          </button>
          <button className="btn" disabled={apart || converged} onClick={() => { setPlaying(false); setDesk((d) => stepTo(d, d.step + 1)); }}>
            Step
          </button>
        </span>
        <span className="group" role="radiogroup" aria-label="Speed">
          {SPEEDS.map((s) => (
            <button key={s} className={`btn${s === speed ? ' on' : ''}`} role="radio" aria-checked={s === speed} onClick={() => setSpeed(s)}>
              {s}x
            </button>
          ))}
        </span>
        <span className="status mono" aria-live="polite">
          link: {status}
        </span>
        <span className="spacer" />
        <button className="btn" onClick={() => { setPlaying(false); setDesk(initialDesk()); }}>
          Reset scenario
        </button>
      </div>

      <div className="panes">
        <Pane side="A" replica={desk.replicas.A} hash={f.hashA} equal={f.hashA === f.hashB}>
          <Board view={viewA} label="Copy A" compact marks={marksFor('A', f.current)} {...(apart ? { onAction: (a) => setDesk((d) => edit(d, 'A', viewA, a)) } : {})} />
        </Pane>
        <div className={`link${apart ? ' cut' : ''}`} aria-hidden>
          <span className="wire" />
          {f.current ? (
            <span key={desk.step} className={`packet to-${f.current.to}`}>
              op {desk.step}
              <small>
                {f.current.from} to {f.current.to}
              </small>
            </span>
          ) : (
            <span className="packet idle">{apart ? 'off' : converged ? 'synced' : 'ready'}</span>
          )}
        </div>
        <Pane side="B" replica={desk.replicas.B} hash={f.hashB} equal={f.hashA === f.hashB}>
          <Board view={viewB} label="Copy B" compact marks={marksFor('B', f.current)} {...(apart ? { onAction: (a) => setDesk((d) => edit(d, 'B', viewB, a)) } : {})} />
        </Pane>
      </div>

      {f.current && f.current.reasons.length > 0 && <Decision step={desk.step} total={desk.plan.length} transfer={f.current} known={known} names={desk.names} />}

      {desk.phase === 'merging' && (
        <section className="log" aria-label="Operations crossing the link">
          <h2>Operations crossing the link</h2>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Direction</th>
                <th>Clock</th>
                <th>Operation</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {desk.plan.map((t, i) => (
                <tr
                  key={t.op.id}
                  className={i + 1 === desk.step ? 'current' : i + 1 > desk.step ? 'waiting' : ''}
                  onClick={() => { setPlaying(false); setDesk((d) => stepTo(d, i + 1)); }}
                >
                  <td className="mono">{i + 1}</td>
                  <td className="mono">
                    {t.from} to {t.to}
                  </td>
                  <td className="mono">{clock(t.op)}</td>
                  <td>{describeOp(t.op, known)}</td>
                  <td className={`result ${t.outcome}`}>
                    {t.outcome === 'clean' ? 'applied, no conflict' : `${t.outcome === 'won' ? 'won' : 'lost'}: ${RULE_TITLES[t.reasons[0]!.rule]}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}

function Pane({ side, replica, hash, equal, children }: { side: Side; replica: string; hash: string; equal: boolean; children: React.ReactNode }) {
  return (
    <section className={`pane pane-${side}`} aria-label={`Copy ${side}`}>
      <header className="pane-head">
        <h2>Copy {side}</h2>
        <span className="mono muted">replica {replica}</span>
        <span className="spacer" />
        <span className={`hash mono${equal ? ' equal' : ''}`} title={hash}>
          state {shortHash(hash)}
          {equal ? ' · same' : ''}
        </span>
      </header>
      {children}
    </section>
  );
}

function Decision({ step, total, transfer, known, names }: { step: number; total: number; transfer: Transfer; known: ReturnType<typeof fold>; names: (r: string) => string }) {
  return (
    <section className="decision" aria-live="polite" aria-label="Conflict decided">
      <span className="step mono">
        {step}/{total}
      </span>
      <div className="reasons">
        {transfer.reasons.map((reason) => (
          <div key={reason.loser.id + reason.winner.id}>
            <h2>{RULE_TITLES[reason.rule]}</h2>
            <p className="won mono">
              {names(reason.winner.replica)} {clock(reason.winner)} {describeOp(reason.winner, known)}
            </p>
            <p className="lost mono">
              <s>
                {names(reason.loser.replica)} {clock(reason.loser)} {describeOp(reason.loser, known)}
              </s>
            </p>
            <p className="why">{reason.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

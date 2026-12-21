import { fold, planReconnect, RULE_TITLES, seededScenario, stateHash, statesAt } from '@twinboard/crdt';
import { clock, describeOp, shortHash } from './two/describe.ts';
import { DEVICES } from './two/human.ts';

// The same seeded scenario the two-device view opens on, replayed here with the technical names.
const scenario = seededScenario();
const plan = planReconnect(scenario.a, scenario.b, scenario.names);
const known = fold([...scenario.a, ...scenario.b]);
const end = statesAt(scenario.a, scenario.b, plan, plan.length);

const RULES = [
  ['Two people rename the same card', 'The newest edit wins. Editing different fields of a card never clashes.', 'Field register, last writer wins (hybrid logical clock)'],
  ['The same card is moved to two lists', 'The later move wins. A card is always in exactly one place, never duplicated.', 'One position register per card'],
  ['Two cards are added to the same spot', 'Both are kept, in the same order on every device.', 'Fractional order keys with the device id appended'],
  ['One adds a label, the other removes it', 'Adding wins, so the label stays.', 'Observed-remove set (add wins)'],
  ['Two people comment at the same time', 'Both comments are kept, in time order.', 'Grow-only list ordered by clock'],
  ['One deletes a card, the other edits it', 'The card stays deleted, but the edit is kept and comes back if the card is restored.', 'Tombstone, delete wins'],
] as const;

export function HowItWorks() {
  return (
    <main className="sheet-page">
      <article className="sheet">
        <h1>How sync works</h1>
        <p className="lead">
          twinboard is a Trello-style board that keeps working with the network off. Every change you make is saved in this browser first, so nothing waits for a server and nothing is lost when the
          connection drops. When two devices meet again, they swap only the changes the other one is missing, and both end up with the same board.
        </p>

        <h2>When two devices disagree</h2>
        <p>While apart, two devices can change the same card. When they reconnect, each kind of change has one fixed rule, applied the same way on both sides:</p>
        <table>
          <thead>
            <tr>
              <th>What happened</th>
              <th>What you see</th>
              <th>Under the hood</th>
            </tr>
          </thead>
          <tbody>
            {RULES.map(([what, result, rule]) => (
              <tr key={what}>
                <td>{what}</td>
                <td>{result}</td>
                <td className="tech">{rule}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2>Under the hood</h2>
        <ul>
          <li>Every edit is an operation stamped with a hybrid logical clock (wall time, a counter and the device id) and appended to a log in IndexedDB.</li>
          <li>The board on screen is a pure function of that log. Two devices holding the same operations show the same board, whatever order the operations arrived in.</li>
          <li>Each device keeps a version vector (the last operation it has from every device), so a reconnect sends only what is missing.</li>
          <li>The merge layer is written from scratch, with no CRDT library. Property tests shuffle and duplicate deliveries between three devices and require the same SHA-256 state hash every time.</li>
        </ul>

        <h2>The two-device example, operation by operation</h2>
        <p>
          The <a href="#/two">two-device page</a> replays this exchange. Laptop and Phone each made five changes offline; here is every one with its clock and the rule that settled it.
        </p>
        <div className="table-scroll">
          <table className="replay">
            <thead>
              <tr>
                <th>#</th>
                <th>From</th>
                <th>Clock</th>
                <th>Operation</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {plan.map((t, i) => (
                <tr key={t.op.id}>
                  <td>{i + 1}</td>
                  <td>{DEVICES[t.from]}</td>
                  <td className="mono">{clock(t.op)}</td>
                  <td className="mono">{describeOp(t.op, known)}</td>
                  <td className={`result ${t.outcome}`}>{t.outcome === 'clean' ? 'applied, no conflict' : `${t.outcome}: ${RULE_TITLES[t.reasons[0]!.rule]}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">
          State hash after the exchange: Laptop <span className="mono">{shortHash(stateHash(end.a))}</span>, Phone <span className="mono">{shortHash(stateHash(end.b))}</span>.
        </p>

        <h2>Keyboard</h2>
        <p>On a board, focus a card with Tab. Space picks it up, the arrow keys move it, space drops it and Escape cancels. Enter opens the card.</p>

        <h2>Source</h2>
        <p>
          <a href="https://github.com/RodrigoGomesDev/twinboard">github.com/RodrigoGomesDev/twinboard</a>
        </p>
      </article>
    </main>
  );
}

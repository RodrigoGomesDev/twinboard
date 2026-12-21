export function About() {
  return (
    <main className="page prose">
      <h1>How twinboard works</h1>
      <p>
        twinboard is a Trello/Jira-style board that works with the network off. Every edit is an operation stamped with
        a hybrid logical clock and kept in a local log. The board you see is a pure function of that log, so two copies
        holding the same operations show the same board, in whatever order the operations arrived.
      </p>
      <p>
        The merge layer is written from scratch (no CRDT library). The home page opens on two copies of one board that
        were edited apart. Press Reconnect and step through the operations as they cross; each conflict prints the rule
        that decided it, and both copies end with the same state hash.
      </p>
      <h2>Rules</h2>
      <table>
        <thead>
          <tr><th>Data</th><th>Rule</th></tr>
        </thead>
        <tbody>
          <tr><td>Title, points, type</td><td>Field register: last writer wins. Different fields never conflict.</td></tr>
          <tr><td>Column and place of a card</td><td>One position register: concurrent moves pick one winner, the card is never duplicated.</td></tr>
          <tr><td>Order inside a column</td><td>Fractional keys with the replica id appended: offline inserts into the same gap are both kept.</td></tr>
          <tr><td>Labels</td><td>Observed-remove set: add wins over a concurrent remove.</td></tr>
          <tr><td>Comments</td><td>Grow-only list ordered by clock: both sides are kept.</td></tr>
          <tr><td>Delete</td><td>Tombstone: delete wins over concurrent edits, which stay in the log and come back on restore.</td></tr>
        </tbody>
      </table>
      <h2>Source</h2>
      <p>
        <a href="https://github.com/RodrigoGomesDev/twinboard">github.com/RodrigoGomesDev/twinboard</a>
      </p>
    </main>
  );
}

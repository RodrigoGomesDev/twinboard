# twinboard

An offline-first Trello/Jira-style board that syncs through a CRDT written from scratch, and lets you watch two
diverged copies of the same board merge one operation at a time, with the rule that decided each conflict printed
next to it.

**Try it:** https://rodrigogomesdev.github.io/twinboard/

- **Merge desk** (home): one board, two copies that went offline and were edited apart. Press Reconnect and step
  through the ten operations as they cross the link. Each conflict prints the rule that decided it, and both copies
  end with the same state hash. While the copies are apart you can edit either one and make your own conflicts.
- **My board** (`#/b/main`): a board that lives in your browser. Every edit is an operation saved in IndexedDB, so it
  works offline and survives a reload. Cards move with the mouse or with the keyboard (focus a card, space, arrow
  keys, space).
- **How it works** (`#/about`): the rules in one table.

Work in progress: this is milestone 1 of 4. Sync between devices (a Cloudflare Worker that stores and relays
operations) comes next; see "What it does not do yet".

## Layout

- `packages/crdt`: the CRDT (hybrid logical clock, registers, add-wins labels, order keys, pure fold). No runtime
  dependencies, checked in CI.
- `apps/web`: React + Vite. The merge desk, the board, and the IndexedDB op log.

## How the merge works

Every edit is an operation stamped with a hybrid logical clock. The board is a pure fold of the operations a copy
holds, so two copies with the same operations show the same state, whatever order they arrived in. Each kind of
data has its own rule, and the merge view prints the one that decided each conflict:

| Data | Rule | What you see |
| --- | --- | --- |
| Title, points, type, any scalar field | Field register, last writer wins | The later edit wins; editing the title on one side and the points on the other never conflicts |
| A card's column and place | One position register `{ column, key }` | Concurrent moves pick one winner, so a card is never duplicated into two columns |
| Order inside a column | Fractional keys with the replica id appended | Two cards inserted into the same gap offline both survive, in the same order everywhere |
| Labels | Observed-remove set | Add wins over a concurrent remove |
| Comments | Grow-only list ordered by clock | Comments from both sides are kept |
| Delete | Tombstone register | Delete wins over concurrent edits; the edits stay in the log and come back on restore |

Convergence is checked with property tests: three replicas make random edits and random partial syncs with a wall
clock that stands still or jumps back, then every shuffled, duplicated delivery of the ops must produce the same
SHA-256 state hash.

## How the merge desk works

The desk keeps the two copies as two op lists. Reconnect calls `planReconnect(a, b)`: each side sends the ops the
other lacks, in clock order, and `explain()` compares every arriving op with the ops the receiver made while apart.
Each frame of the step-through is `fold()` over the ops that have arrived so far, so stepping back costs the same as
stepping forward and nothing is mutated.

## What it does not do yet

- No sync between devices yet: the two copies on the merge desk live in one page with a simulated link.
- A card's position is last writer wins: when two people move the same card at the same time, one move is discarded
  (on purpose, so the card can never be duplicated).
- Card numbers (TB-n) are picked locally, so two offline copies can create two cards with the same number. The cards
  stay distinct (different ids); only the label repeats.
- No accounts. One workspace.

## Run locally

```sh
npm install
npm run dev     # http://localhost:5191/twinboard/
npm test        # unit + property tests
npm run lint && npm run typecheck && npm run build
```

## Prior art and credits

- Martin Kleppmann, "Moving elements in list CRDTs" (2020): why a card's place is one register here.
- Kulkarni et al., "Logical physical clocks" (2014): the hybrid logical clock.
- Figma's write-up on fractional indexing, and Ink & Switch's Trellis, an early Automerge Trello demo.
- epiq (github.com/ljtn/epiq): an issue tracker built on event logs with a replay view. twinboard differs in giving
  each kind of data its own rule and showing two diverged copies converge, rule by rule.

## License

MIT

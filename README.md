# twinboard

An offline-first Trello/Jira-style board that syncs through a CRDT written from scratch, and lets you watch two
diverged copies of the same board merge one operation at a time, with the rule that decided each conflict printed
next to it.

Work in progress. The first milestone is the CRDT package and a public merge view on GitHub Pages.

## Layout

- `packages/crdt`: the CRDT (hybrid logical clock, registers, add-wins labels, order keys, pure fold). No runtime
  dependencies.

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

## Run locally

```sh
npm install
npm test
```

## License

MIT

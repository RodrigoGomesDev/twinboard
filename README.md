# twinboard

An offline-first Trello/Jira-style board that syncs through a CRDT written from scratch, and lets you watch two
diverged copies of the same board merge one operation at a time, with the rule that decided each conflict printed
next to it.

Work in progress. The first milestone is the CRDT package and a public merge view on GitHub Pages.

## Layout

- `packages/crdt`: the CRDT (hybrid logical clock, registers, add-wins labels, order keys, pure fold). No runtime
  dependencies.

## Run locally

```sh
npm install
npm test
```

## License

MIT

# twinboard

A Trello-style board that keeps working with the network off. Every change is saved in the browser first and
synced through a CRDT written from scratch, and you can watch two devices that edited the same board offline come
back together, one change at a time, with every clash explained in a sentence.

**Try it:** https://rodrigogomesdev.github.io/twinboard/ (English and Portuguese)

![Two devices that edited the same board offline sync one change at a time; each clash shows which edit won and why](docs/sync.gif)

- **Board** (home): a team board with lists, cards, labels, members and points. Add cards and lists, drag cards
  between lists or move them with the keyboard, open a card to edit it. Every edit is an operation saved in
  IndexedDB, so it works offline and survives a reload. Filter by member (click the team avatars), by label or card
  type (the Filter menu), or by words (the search box looks in the card number, title and description, every word in
  any order, ignoring case and accents; the words are marked on the cards, and a hit only in the description lights up
  its icon; press `/` anywhere on the board to jump to the box). Any pick inside a group is enough; every group must match. The filter is part
  of the link (`#/?member=AN&label=bug&type=story&q=login`), so a filtered board can be shared, and it only changes
  what you see, never the board.
- **Open on your phone**: puts a copy of the board online and shows a QR code. Scan it, and the laptop and the phone
  show the same board live. Either one can go offline, keep editing and catch up later. Tabs of the same browser
  follow each other too, with no server involved.
- **Carry it as a file** (same dialog): save the whole board as a `.twinboard` file and merge it on another computer,
  with no server and no network. Merging the same file twice changes nothing. Every browser starts with its own first
  board, so a file from another board opens beside yours ("Board from file" leads back to it); from then on, passing
  the file back and forth keeps both copies equal.
- **Two devices** (`#/two`): the same board on a Laptop and a Phone that went offline and were edited apart, some of
  it on the same cards. Bring both online and step through the ten changes as they cross. The feed says what each
  change did and, for every clash, which one won and why. Both end with the same board. While they are apart you can
  edit either one and make your own conflicts.
- **How sync works** (`#/how`): the rules in plain words, and the same exchange with clocks, operations and state
  hashes.

The interface follows the browser language (English or Portuguese) and has an EN/PT switch; board data stays as
typed.

Work in progress: this is milestone 2 of 4; see "What it does not do yet".

## Layout

- `packages/crdt`: the CRDT (hybrid logical clock, registers, add-wins labels, order keys, pure fold). No runtime
  dependencies, checked in CI.
- `apps/sync`: the relay for shared boards, a Cloudflare Worker with one SQLite-backed Durable Object per board.
  Its rules (routing, origins, pace, caps, expiry) live in `room.ts` with no Cloudflare API, so they have unit tests;
  `index.ts` only wires them to sockets, SQLite and the alarm.
- `apps/web`: React + Vite. The board, the two-device view, and the IndexedDB op log.

## How the merge works

Every edit is an operation stamped with a hybrid logical clock. The board is a pure fold of the operations a copy
holds, so two copies with the same operations show the same state, whatever order they arrived in. Each kind of
data has its own rule, and the two-device view explains the one that decided each conflict:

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

The relay's rules have their own unit tests: a hello is answered in batches, an op is stored and forwarded once, a
failed write changes nothing and closes the socket with a code the page reconnects on (the same ops are then taken),
the 5,000-op cap and malformed or relay-only messages close the socket, the 21st screen of a board is turned away,
look-alike origins are turned away, the pace limit cuts the 121st message in 10 seconds, and a board that expired is
uploaded again by a device that kept it.

Playwright runs in CI against the production build and the real Worker code running locally. Two browser profiles
share a board, edit it live and with one of them offline, and end equal; two tabs edit at the same time. Also: a new card, a keyboard move and a rename survive a reload; the
two devices end with identical boards and the moved card in one list only; the replay page shows equal hashes; the
language switch is remembered; a filter (members, labels, types and search) survives a reload through its link, and a card dropped while some cards are
hidden lands next to the cards on screen (a drop position counts the visible cards, then maps to the whole list); the
search marks its words on the cards, and `/` focuses the search box but not inside the card editor. Two browsers with
separate storage converge by passing a file each way, and a file that is not a board is refused.

## How live sync works

A shared board has a random id of about 130 bits, and its link is the only key: whoever has it can read and edit.

1. An edit shows at once, is written to IndexedDB, and only then is sent. A tab that dies mid-write can never leave
   other devices with an operation this one forgot and would number again.
2. On every connection the page says what it has (a version vector); the relay answers with the missing operations and
   its own vector, and the page sends what the relay lacks. Messages can be lost, repeated or reordered.
3. The relay is one more copy of the board. It stores and forwards operations and never settles a conflict: every
   device folds the same set into the same board.
4. Each open tab has its own replica id, held with a Web Lock, because operations are numbered per replica. Tabs of
   one browser talk over a BroadcastChannel.

Everything that arrives is validated (`packages/crdt/src/wire.ts`). The relay caps a board at 5,000 operations and 20
screens, limits the pace per connection, and deletes a board 30 days after its last edit; a device that still has it
uploads it again when it opens it. When it closes a socket it uses a close code from `CLOSE` in `wire.ts`, shared
with the page: only "board is full" (4001) is final; after "too fast" (4002), "bad message" (4003), "not saved" (4004)
or a plain drop the page reconnects with backoff and sends again what was not acked. It runs on the Workers Free plan. To deploy your own: `npm run deploy -w
@twinboard/sync`, then build the web app with `VITE_SYNC_URL`.

## Board files

A file is one JSON header (`format`, `version`, `board`, `title`, `exportedAt`) and then one operation per line, the
same operations the relay carries, so merging is just receiving them. The whole file is checked before anything is
stored: one bad line, an unknown version, more than 20,000 operations or 20 MB and nothing changes. An online
board holds 5,000 operations, so it refuses a file that would take it past that, and a local board that long
is not put online. A file merges
into the open board when they have operations in common; board ids cannot tell, since every browser calls its first
board the same. Otherwise it becomes a local board named after the copy that created it, so later files of that
board land in the same place.

## How the two-device view works

The view keeps the two copies as two op lists. Reconnect calls `planReconnect(a, b)`: each side sends the ops the
other lacks, in clock order, and `explain()` compares every arriving op with the ops the receiver made while apart.
Each frame of the step-through is `fold()` over the ops that have arrived so far, so stepping back costs the same as
stepping forward and nothing is mutated.

## What it does not do yet

- The relay can read the boards it stores: they are not end-to-end encrypted, so shared boards are not for secrets.
- A shared board has no owner: nobody can revoke its link or make it read-only.
- The page itself is not cached for offline use. An open board keeps working without a network, but opening the site
  needs one.
- A device whose clock runs far ahead wins every clash until the others catch up.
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
npm run e2e     # Playwright against the production build (PW_CHANNEL=chrome to use an installed Chrome)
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

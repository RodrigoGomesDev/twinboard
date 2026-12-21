import { addLabel, createBoard, createCard, createColumn, setCardField } from '@twinboard/crdt';
import type { Replica } from '@twinboard/crdt';

/** The board a visitor lands on: a small release board of a made-up team, with real-looking work in every list. */
export function seedStarterBoard(replica: Replica): void {
  createBoard(replica, 'board', 'Release 2.4');
  for (const [id, title] of [['todo', 'To do'], ['doing', 'Doing'], ['review', 'Review'], ['done', 'Done']] as const) createColumn(replica, id, title);
  const cards = [
    ['c7', 'TB-7', 'todo', 'Rate limit the public API', 'task', 3, 'CA', ['api', 'backend']],
    ['c14', 'TB-14', 'todo', 'Export board as CSV and JSON', 'story', 2, 'AN', ['ux']],
    ['c16', 'TB-16', 'todo', 'Upgrade to Node 26', 'chore', 1, 'RG', ['backend']],
    ['c17', 'TB-17', 'todo', 'Card count per list', 'task', 1, 'JL', ['ux']],
    ['c15', 'TB-15', 'doing', 'Keyboard drag and drop', 'story', 5, 'AN', ['ux', 'blocked']],
    ['c12', 'TB-12', 'review', 'Login fails on Safari 17 after SSO redirect', 'bug', 3, 'JL', ['bug']],
    ['c11', 'TB-11', 'review', 'Dark mode tokens', 'task', 3, 'RG', ['ux', 'needs review']],
    ['c3', 'TB-3', 'done', 'Save every edit in IndexedDB', 'story', 5, 'RG', ['backend']],
  ] as const;
  for (const [id, ref, column, title, type, points, assignee, labels] of cards) {
    createCard(replica, { id, ref, column, title, type, points, assignee });
    for (const label of labels) addLabel(replica, id, label);
  }
  setCardField(replica, 'c12', 'description', 'After the SSO redirect, Safari 17 lands on the login page again. Repro: sign in with SSO, then reload.');
  setCardField(replica, 'c15', 'description', 'Space picks a card up, arrow keys move it, space drops it. Blocked on the focus order in long lists.');
}

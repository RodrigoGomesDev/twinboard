import { addLabel, createBoard, createCard, createColumn } from '@twinboard/crdt';
import type { Replica } from '@twinboard/crdt';

/** The board a new visitor starts with on "My board". */
export function seedStarterBoard(replica: Replica): void {
  createBoard(replica, 'board', 'My board');
  for (const [id, title] of [['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done']] as const) createColumn(replica, id, title);
  createCard(replica, { id: 'welcome-1', ref: 'TB-1', column: 'todo', title: 'Move me with the keyboard: focus, space, arrows, space', type: 'task', points: 1 });
  createCard(replica, { id: 'welcome-2', ref: 'TB-2', column: 'todo', title: 'Reload the page: your edits are kept in this browser', type: 'task' });
  createCard(replica, { id: 'welcome-3', ref: 'TB-3', column: 'doing', title: 'Turn the network off and keep editing', type: 'story', points: 3 });
  addLabel(replica, 'welcome-3', 'ux');
  createCard(replica, { id: 'welcome-4', ref: 'TB-4', column: 'done', title: 'Open the merge desk to watch two copies converge', type: 'task' });
}

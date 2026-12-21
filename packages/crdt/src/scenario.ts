import { addLabel, comment, createBoard, createCard, createColumn, deleteCard, moveCard, removeLabel, setCardField } from './board.ts';
import type { ReplicaName } from './explain.ts';
import type { Op } from './op.ts';
import { createReplica } from './replica.ts';

/**
 * The seeded divergence the home page opens on: one board, two copies that went offline and were edited apart.
 * Deterministic (fixed clocks), so the demo, the tests and the README all show the same hashes and the same rules.
 *
 * While apart:
 * - TB-14's title is edited on both sides            -> field register, last writer wins
 * - TB-12 is moved to Doing on A and to Review on B  -> position register, one winner, no duplicate
 * - TB-15's "blocked" is re-added on A, removed on B -> add wins over concurrent remove
 * - TB-9 is deleted on B while A comments on it      -> delete wins, the comment stays in history
 * - plus edits that do not conflict (points on A, a new card on B)
 */
export interface Scenario {
  readonly a: readonly Op[];
  readonly b: readonly Op[];
  readonly names: ReplicaName;
  readonly replicas: { readonly A: string; readonly B: string };
}

export const SCENARIO_REPLICAS = { A: 'a7k2', B: 'q3m9' } as const;

const DAY = Date.UTC(2026, 11, 21);
const at = (h: number, m: number, s: number, ms: number) => DAY + ((h * 60 + m) * 60 + s) * 1000 + ms;

export function seededScenario(): Scenario {
  let wall = at(13, 40, 0, 0);
  const now = () => wall;
  const A = createReplica({ id: SCENARIO_REPLICAS.A, now });
  const B = createReplica({ id: SCENARIO_REPLICAS.B, now });

  // Shared history, made on A and synced to B before the link dropped.
  createBoard(A, 'board', 'Release 2.4');
  for (const [id, title] of [['todo', 'To do'], ['doing', 'Doing'], ['review', 'Review'], ['done', 'Done']] as const) {
    wall += 1000;
    createColumn(A, id, title);
  }
  const cards = [
    ['tb7', 'TB-7', 'todo', 'Rate limit the public API', 'task', 3, 'CA'],
    ['tb12', 'TB-12', 'todo', 'Login fails on Safari 17 after SSO redirect', 'bug', 3, 'JL'],
    ['tb14', 'TB-14', 'todo', 'Export board', 'story', 2, 'AN'],
    ['tb16', 'TB-16', 'todo', 'Upgrade to Node 26', 'chore', 1, 'RG'],
    ['tb15', 'TB-15', 'doing', 'Keyboard drag and drop', 'story', 5, 'AN'],
    ['tb9', 'TB-9', 'review', 'Pagination on the backlog view', 'bug', 2, 'CA'],
    ['tb11', 'TB-11', 'review', 'Dark mode tokens', 'task', 2, 'RG'],
    ['tb3', 'TB-3', 'done', 'IndexedDB op log', 'story', 5, 'RG'],
  ] as const;
  for (const [id, ref, column, title, type, points, assignee] of cards) {
    wall += 1000;
    createCard(A, { id, ref, column, title, type, points, assignee });
  }
  for (const [card, label] of [['tb7', 'api'], ['tb7', 'backend'], ['tb12', 'bug'], ['tb14', 'ux'], ['tb16', 'backend'], ['tb9', 'bug'], ['tb11', 'ux'], ['tb3', 'backend']] as const) {
    wall += 1000;
    addLabel(A, card, label);
  }
  wall += 1000;
  addLabel(A, 'tb15', 'blocked');
  B.receive(A.ops());

  // Offline: each side edits on its own. Ops are listed in wall-clock order.
  wall = at(14, 1, 58, 120);
  setCardField(A, 'tb14', 'title', 'Export board as CSV');
  wall = at(14, 2, 3, 442);
  setCardField(B, 'tb14', 'title', 'Export board as CSV and JSON');
  wall = at(14, 2, 6, 210);
  deleteCard(B, 'tb9');
  wall = at(14, 2, 9, 871);
  moveCard(A, 'tb12', 'doing', 0);
  wall = at(14, 2, 11, 4);
  moveCard(B, 'tb12', 'review', 0);
  wall = at(14, 2, 13, 560);
  removeLabel(B, 'tb15', 'blocked');
  wall = at(14, 2, 14, 310);
  addLabel(A, 'tb15', 'blocked');
  wall = at(14, 2, 20, 500);
  comment(A, 'tb9', 'Repro on Android too, same redirect loop');
  wall = at(14, 2, 25, 90);
  setCardField(A, 'tb11', 'points', 3);
  wall = at(14, 2, 31, 700);
  createCard(B, { id: 'tb17', ref: 'TB-17', column: 'todo', title: 'Card count per column', type: 'task', points: 1, assignee: 'JL' });

  const names: ReplicaName = (r) => (r === SCENARIO_REPLICAS.A ? 'A' : r === SCENARIO_REPLICAS.B ? 'B' : r);
  return { a: A.ops(), b: B.ops(), names, replicas: SCENARIO_REPLICAS };
}

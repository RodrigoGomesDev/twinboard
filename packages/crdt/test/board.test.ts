import { describe, expect, it } from 'vitest';
import { boardView, comment, createBoard, createCard, createColumn, deleteCard, moveCard, restoreCard, setCardField } from '../src/board.ts';
import { stateHash } from '../src/fold.ts';
import { createReplica } from '../src/replica.ts';
import type { Replica } from '../src/replica.ts';

function setup() {
  let t = 1_000;
  const now = () => (t += 1);
  const a = createReplica({ id: 'a7k2', now });
  createBoard(a, 'b1', 'Release 2.4');
  for (const [id, title] of [['todo', 'To do'], ['doing', 'Doing'], ['review', 'Review']] as const) createColumn(a, id, title);
  createCard(a, { id: 'c1', column: 'todo', title: 'Login fails on Safari', ref: 'TB-12' });
  createCard(a, { id: 'c2', column: 'todo', title: 'Export as CSV', ref: 'TB-14' });
  const b = createReplica({ id: 'q3m9', now });
  b.receive(a.ops());
  return { a, b };
}

const titles = (r: Replica) => boardView(r.state()).columns.map((c) => [c.title, c.cards.map((x) => x.ref)]);

function sync(x: Replica, y: Replica) {
  y.receive(x.missingFor(y.versionVector()));
  x.receive(y.missingFor(x.versionVector()));
}

describe('board view', () => {
  it('orders columns and cards by their keys', () => {
    const { a } = setup();
    createCard(a, { id: 'c0', column: 'todo', title: 'First', ref: 'TB-1', index: 0 });
    expect(titles(a)).toEqual([['To do', ['TB-1', 'TB-12', 'TB-14']], ['Doing', []], ['Review', []]]);
    expect(boardView(a.state()).title).toBe('Release 2.4');
  });

  it('moves a card within and across columns', () => {
    const { a } = setup();
    moveCard(a, 'c2', 'todo', 0);
    expect(titles(a)[0]).toEqual(['To do', ['TB-14', 'TB-12']]);
    moveCard(a, 'c2', 'doing', 0);
    expect(titles(a).slice(0, 2)).toEqual([['To do', ['TB-12']], ['Doing', ['TB-14']]]);
  });
});

describe('card fields', () => {
  it('reads assignee and description as registers, with empty defaults', () => {
    const { a } = setup();
    const card = () => boardView(a.state()).columns[0]!.cards.find((c) => c.id === 'c1')!;
    expect(card().assignee).toBeNull();
    expect(card().description).toBe('');
    setCardField(a, 'c1', 'assignee', 'AN');
    setCardField(a, 'c1', 'description', 'Repro: sign in with SSO, then reload.');
    expect(card().assignee).toBe('AN');
    expect(card().description).toBe('Repro: sign in with SSO, then reload.');
    setCardField(a, 'c1', 'assignee', '');
    expect(card().assignee).toBeNull();
  });
});

describe('position register', () => {
  it('concurrent moves of one card pick one winner and never duplicate it', () => {
    const { a, b } = setup();
    moveCard(a, 'c1', 'doing', 0);
    moveCard(b, 'c1', 'review', 0); // later HLC
    sync(a, b);
    expect(titles(a)).toEqual([['To do', ['TB-14']], ['Doing', []], ['Review', ['TB-12']]]);
    expect(stateHash(a.state())).toBe(stateHash(b.state()));
  });

  it('two cards inserted into the same gap while offline are both kept, in the same order everywhere', () => {
    const { a, b } = setup();
    createCard(a, { id: 'x', column: 'todo', title: 'From A', ref: 'TB-20', index: 1 });
    createCard(b, { id: 'y', column: 'todo', title: 'From B', ref: 'TB-21', index: 1 });
    sync(a, b);
    const order = titles(a)[0]![1] as string[];
    expect(order).toHaveLength(4);
    expect(order[0]).toBe('TB-12');
    expect(order[3]).toBe('TB-14');
    expect(titles(b)).toEqual(titles(a));
  });

  it('shows a card whose column is unknown in the first column', () => {
    const { a } = setup();
    a.apply({ kind: 'move', entity: 'card', target: 'c1', value: { column: 'gone', key: 'V' } });
    expect(titles(a)[0]![1]).toContain('TB-12');
  });
});

describe('tombstones', () => {
  it('delete wins over a concurrent edit, and restore brings the edit back', () => {
    const { a, b } = setup();
    comment(a, 'c1', 'repro on Android too');
    setCardField(a, 'c1', 'title', 'Login fails on Safari and Android');
    deleteCard(b, 'c1');
    sync(a, b);
    for (const r of [a, b]) {
      const view = boardView(r.state());
      expect(view.columns[0]!.cards.map((c) => c.ref)).toEqual(['TB-14']);
      expect(view.deleted.map((c) => c.ref)).toEqual(['TB-12']);
    }
    restoreCard(a, 'c1');
    sync(a, b);
    const back = boardView(b.state()).columns[0]!.cards.find((c) => c.id === 'c1')!;
    expect(back.title).toBe('Login fails on Safari and Android');
    expect(back.comments.map((c) => c.text)).toEqual(['repro on Android too']);
    expect(stateHash(a.state())).toBe(stateHash(b.state()));
  });

  it('a later delete beats an earlier restore', () => {
    const { a, b } = setup();
    deleteCard(a, 'c2');
    sync(a, b);
    restoreCard(a, 'c2');
    deleteCard(b, 'c2');
    sync(a, b);
    expect(boardView(a.state()).deleted.map((c) => c.id)).toEqual(['c2']);
  });
});

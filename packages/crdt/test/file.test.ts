import { describe, expect, it } from 'vitest';
import { createReplica, fileBoardId, readBoardFile, seededScenario, sharesHistory, stateHash, writeBoardFile } from '../src/index.ts';

const s = seededScenario();
const header = { board: 'release', title: 'Release 2.4', exportedAt: '2026-01-02T10:00:00.000Z' };

function read(text: string) {
  const result = readBoardFile(text);
  if (!result.ok) throw new Error(result.problem);
  return result.file;
}

describe('board file', () => {
  it('brings the header and every op back', () => {
    const file = read(writeBoardFile(header, s.a));
    expect(file).toMatchObject(header);
    expect(stateHash(createReplica({ id: 'zz', ops: file.ops }).state())).toBe(stateHash(createReplica({ id: 'zz', ops: s.a }).state()));
  });

  it('merges both ways to the same board, and a second merge adds nothing', () => {
    const a = createReplica({ id: 'aa', ops: s.a });
    const b = createReplica({ id: 'bb', ops: s.b });
    const fromA = read(writeBoardFile(header, a.ops())).ops;
    expect(b.receive(fromA).added.length).toBeGreaterThan(0);
    a.receive(read(writeBoardFile(header, b.ops())).ops);
    expect(stateHash(a.state())).toBe(stateHash(b.state()));
    expect(b.receive(fromA).added).toEqual([]);
  });

  it('rejects what it cannot take whole', () => {
    const good = writeBoardFile(header, s.a);
    const [first, ...ops] = good.trimEnd().split('\n');
    const problem = (text: string) => {
      const result = readBoardFile(text);
      return result.ok ? null : result.problem;
    };
    expect(problem('')).toBe('notBoardFile');
    expect(problem('id,title\n1,Card')).toBe('notBoardFile');
    expect(problem(good.replace('"version":1', '"version":2'))).toBe('newerVersion');
    expect(problem(`${first}\n`)).toBe('damaged');
    expect(problem(`${first}\n${ops.join('\n').slice(0, -10)}`)).toBe('damaged');
    expect(problem(`${first}\n{"id":"x:1"}\n${ops.join('\n')}`)).toBe('damaged');
    expect(problem(`${first}\n${'{}\n'.repeat(20_001)}`)).toBe('tooBig');
  });

  it('tells copies of one board from boards made apart', () => {
    const made = createReplica({ id: 'aa' });
    made.apply({ kind: 'create', entity: 'board', target: 'board', value: { title: 'Mine' } });
    const other = createReplica({ id: 'bb' });
    other.apply({ kind: 'create', entity: 'board', target: 'board', value: { title: 'Mine' } });
    expect(sharesHistory(made.ops(), other.ops())).toBe(false);
    other.receive(made.ops());
    expect(sharesHistory(made.ops(), other.ops())).toBe(true);
  });

  it('gives every later file of a board the same local id', () => {
    const made = createReplica({ id: 'aa', now: () => 1000 });
    made.apply({ kind: 'create', entity: 'board', target: 'board', value: { title: 'Mine' } });
    const early = [...made.ops()];
    const other = createReplica({ id: 'bb', now: () => 2000, ops: early });
    other.apply({ kind: 'set', entity: 'board', target: 'board', field: 'title', value: 'Ours' });
    expect(fileBoardId(early)).toBe('f-aa');
    expect(fileBoardId([...other.ops()].reverse())).toBe('f-aa');
  });
});

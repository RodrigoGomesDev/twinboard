import { describe, expect, it } from 'vitest';
import { batches, CLOSE, createReplica, isOp, parseMsg, reconnects, seededScenario, SHARED_BOARD, stateHash } from '../src/index.ts';

const s = seededScenario();
const ops = [...s.a, ...s.b];
const good = ops.find((op) => op.kind === 'move')!;

describe('wire format', () => {
  it('accepts every op the board makes, after a trip through JSON', () => {
    for (const op of ops) expect(isOp(JSON.parse(JSON.stringify(op))), op.id).toBe(true);
  });

  it('rejects ops that would break a board', () => {
    const bad: unknown[] = [
      null,
      { ...good, id: 'zz:1' },
      { ...good, seq: 0 },
      { ...good, target: '__proto__' },
      { ...good, kind: 'explode' },
      { ...good, value: { column: 'todo', key: 'a0' } },
      { ...good, value: { column: 'todo', key: 'a b' } },
      { ...good, hlc: { ...good.hlc, r: 'other' } },
      { ...good, hlc: { ...good.hlc, ms: 1e300 } },
      { ...good, kind: 'set', field: 'position', value: 'x' },
      { ...good, kind: 'tag-', value: { label: 'bug' } },
      { ...good, kind: 'append', value: 'x'.repeat(20_000) },
    ];
    for (const op of bad) expect(isOp(op), JSON.stringify(op)?.slice(0, 120)).toBe(false);
  });

  it('drops the bad ops of a message and keeps the rest', () => {
    expect(parseMsg(JSON.stringify({ t: 'ops', ops: [good, { nope: 1 }] }))).toEqual({ t: 'ops', ops: [good] });
    for (const text of ['', '[]', '{"t":"hello"}', '{"t":"hello","vv":{"a7":-1}}', '{"t":"screens","n":"2"}']) expect(parseMsg(text)).toBeNull();
  });

  it('two copies converge through a relay that is itself just a copy', () => {
    const relay = createReplica({ id: 'relay' });
    const a = createReplica({ id: 'aa', ops: s.a });
    const b = createReplica({ id: 'bb', ops: s.b });
    for (const peer of [a, b, a]) {
      for (const batch of batches(relay.missingFor(peer.versionVector()))) peer.receive(batch);
      for (const batch of batches(peer.missingFor(relay.versionVector()))) relay.receive([...batch, ...batch]);
    }
    expect(stateHash(a.state())).toBe(stateHash(b.state()));
    expect(stateHash(relay.state())).toBe(stateHash(b.state()));
  });

  it('knows a shared board id', () => {
    expect(SHARED_BOARD.test(`s-${'a'.repeat(22)}`)).toBe(true);
    expect(SHARED_BOARD.test('release')).toBe(false);
  });
});

describe('relay close codes', () => {
  it('are distinct and in the range kept for applications', () => {
    const codes = Object.values(CLOSE);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code >= 4000 && code <= 4999, String(code)).toBe(true);
  });

  it('stop the page only for a full board', () => {
    expect(reconnects(CLOSE.full)).toBe(false);
    for (const code of [CLOSE.tooFast, CLOSE.badMessage, CLOSE.notSaved, 1000, 1001, 1006, 1011]) expect(reconnects(code), String(code)).toBe(true);
  });
});

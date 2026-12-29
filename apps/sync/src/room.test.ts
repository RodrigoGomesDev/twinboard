import { describe, expect, it } from 'vitest';
import { CLOSE, createReplica, MAX_MSG_CHARS, MAX_SHARED_OPS, OPS_PER_MSG, reconnects, seededScenario, stateHash } from '@twinboard/crdt';
import type { Op } from '@twinboard/crdt';
import { Room } from './room.ts';

const s = seededScenario();
/** Both copies share the starter board; these are the ops of both, once each, and the ones only copy B made. */
const both = [...new Map([...s.a, ...s.b].map((op) => [op.id, op])).values()];
const onlyB = s.b.filter((op) => !s.a.some((a) => a.id === op.id));
const json = (value: unknown) => JSON.stringify(value);

/** A room with a fake storage that records every write. */
function room(ops: Iterable<Op> = []) {
  const stored: Op[][] = [];
  return { room: new Room(ops, (fresh) => stored.push([...fresh])), stored };
}

/** `n` valid ops from one device. */
function edits(n: number, id = 'aa'): Op[] {
  const r = createReplica({ id, now: () => 1_700_000_000_000 });
  r.apply({ kind: 'create', entity: 'card', target: 'c1', value: { title: 't' } });
  for (let i = 1; i < n; i++) r.apply({ kind: 'set', entity: 'card', target: 'c1', field: 'points', value: i });
  return [...r.ops()];
}

describe('relay room: hello', () => {
  it('answers an empty device with everything it has, in batches, then its version vector', () => {
    const ops = both;
    const { room: r } = room(ops);
    const out = r.receive(json({ t: 'hello', vv: {} }));
    const sent = out.reply.flatMap((m) => (m.t === 'ops' ? m.ops : []));
    expect(sent.map((op) => op.id).sort()).toEqual(ops.map((op) => op.id).sort());
    expect(out.reply.every((m) => m.t !== 'ops' || m.ops.length <= OPS_PER_MSG)).toBe(true);
    expect(out.reply.at(-1)).toEqual({ t: 'hello', vv: createReplica({ id: 'xx', ops }).versionVector() });
    expect(out.screens).toBe(true);
    expect(out.others).toEqual([]);
  });

  it('sends a device that is up to date only the hello', () => {
    const { room: r } = room(s.a);
    const vv = createReplica({ id: 'xx', ops: s.a }).versionVector();
    expect(r.receive(json({ t: 'hello', vv })).reply).toEqual([{ t: 'hello', vv }]);
  });
});

describe('relay room: ops', () => {
  it('stores new ops, acks the sender and forwards them to the other screens', () => {
    const { room: r, stored } = room();
    const out = r.receive(json({ t: 'ops', ops: s.a }));
    expect(stored).toEqual([s.a]);
    expect(out.reply).toEqual([{ t: 'ack', vv: createReplica({ id: 'xx', ops: s.a }).versionVector() }]);
    expect(out.others).toEqual([{ t: 'ops', ops: s.a, vv: createReplica({ id: 'xx', ops: s.a }).versionVector() }]);
    expect(out.edited).toBe(true);
    expect(r.size).toBe(s.a.length);
  });

  it('a repeated message is acked but not stored or forwarded again', () => {
    const { room: r, stored } = room();
    r.receive(json({ t: 'ops', ops: s.a }));
    const again = r.receive(json({ t: 'ops', ops: s.a }));
    expect(stored).toHaveLength(1);
    expect(again.others).toEqual([]);
    expect(again.edited).toBeUndefined();
    expect(again.reply[0]?.t).toBe('ack');
  });

  it('forwards only the ops that are new when a message mixes old and new', () => {
    const { room: r, stored } = room(s.a);
    const out = r.receive(json({ t: 'ops', ops: s.b }));
    expect(onlyB.length).toBeGreaterThan(0);
    expect(stored).toEqual([onlyB]);
    expect(out.others[0]?.t === 'ops' && out.others[0].ops).toEqual(onlyB);
  });

  it('drops the invalid ops of a message and keeps the valid ones', () => {
    const { room: r, stored } = room();
    const [good] = s.a;
    r.receive(json({ t: 'ops', ops: [good, { ...good, id: 'zz:9' }, { nope: true }] }));
    expect(stored).toEqual([[good]]);
  });

  it('a failed write closes the socket with a code the page reconnects on, and leaves the room as it was', () => {
    const r = new Room([], () => {
      throw new Error('disk full');
    });
    const out = r.receive(json({ t: 'ops', ops: s.a }));
    expect(out).toEqual({ reply: [], others: [], close: { code: CLOSE.notSaved, reason: 'could not save, send again' } });
    expect(reconnects(CLOSE.notSaved)).toBe(true);
    expect(r.size).toBe(0);
  });

  it('takes the same ops once the write works again, and forwards them only then', () => {
    let broken = true;
    const stored: Op[][] = [];
    const r = new Room([], (fresh) => {
      if (broken) throw new Error('disk full');
      stored.push([...fresh]);
    });
    expect(r.receive(json({ t: 'ops', ops: s.a })).others).toEqual([]);
    broken = false;
    const hello = r.receive(json({ t: 'hello', vv: createReplica({ id: 'xx', ops: s.a }).versionVector() }));
    expect(hello.reply).toEqual([{ t: 'hello', vv: {} }]);
    const again = r.receive(json({ t: 'ops', ops: s.a }));
    expect(again.close).toBeUndefined();
    expect(again.edited).toBe(true);
    expect(again.others[0]?.t === 'ops' && again.others[0].ops).toEqual(s.a);
    expect(stored).toEqual([s.a]);
  });
});

describe('relay room: limits', () => {
  it(`closes a device that would push the board past ${MAX_SHARED_OPS} ops, and stores nothing of it`, () => {
    const all = edits(MAX_SHARED_OPS + 1);
    const { room: r, stored } = room(all.slice(0, MAX_SHARED_OPS - 1));
    expect(r.receive(json({ t: 'ops', ops: all.slice(MAX_SHARED_OPS - 1, MAX_SHARED_OPS + 1) }))).toEqual({
      reply: [],
      others: [],
      close: { code: CLOSE.full, reason: 'board is full' },
    });
    expect(stored).toEqual([]);
    expect(r.size).toBe(MAX_SHARED_OPS - 1);
  });

  it('still takes the op that fills the board exactly, and ops it already has', () => {
    const all = edits(MAX_SHARED_OPS);
    const { room: r } = room(all.slice(0, MAX_SHARED_OPS - 1));
    expect(r.receive(json({ t: 'ops', ops: all.slice(-1) })).close).toBeUndefined();
    expect(r.size).toBe(MAX_SHARED_OPS);
    expect(r.receive(json({ t: 'ops', ops: all.slice(-5) })).close).toBeUndefined();
  });

  it('closes on anything that is not a device message', () => {
    const { room: r } = room(s.a);
    const vv = createReplica({ id: 'xx', ops: s.a }).versionVector();
    const bad: (string | ArrayBuffer)[] = [
      '',
      'not json',
      '[]',
      json({ t: 'hello' }),
      json({ t: 'ops', ops: 'x' }),
      // Relay-only messages never come from a device.
      json({ t: 'ack', vv }),
      json({ t: 'screens', n: 3 }),
      new TextEncoder().encode(json({ t: 'hello', vv: {} })).buffer,
      json({ t: 'hello', vv: {}, pad: 'x'.repeat(MAX_MSG_CHARS) }),
    ];
    for (const data of bad) {
      expect(r.receive(data).close?.code, typeof data === 'string' ? data.slice(0, 40) : 'binary').toBe(CLOSE.badMessage);
    }
    expect(r.size).toBe(s.a.length);
  });
});

describe('relay room: expiry', () => {
  it('forgets the board, and a device that still has it uploads it again', () => {
    const ops = both;
    const { room: r, stored } = room(ops);
    r.forget();
    expect(r.size).toBe(0);

    const device = createReplica({ id: 'dd', ops });
    const hello = r.receive(json({ t: 'hello', vv: device.versionVector() }));
    expect(hello.reply).toEqual([{ t: 'hello', vv: {} }]);

    const back = r.receive(json({ t: 'ops', ops: device.missingFor({}) }));
    expect(back.edited).toBe(true);
    expect(stored.flat()).toHaveLength(ops.length);

    const late = createReplica({ id: 'll' });
    for (const m of r.receive(json({ t: 'hello', vv: {} })).reply) if (m.t === 'ops') late.receive(m.ops);
    expect(stateHash(late.state())).toBe(stateHash(device.state()));
  });
});

import { describe, expect, it } from 'vitest';
import { compareHlc, createClock, encodeHlc, formatHlc, MAX_DRIFT_MS } from '../src/hlc.ts';
import type { Hlc } from '../src/hlc.ts';

function manualTime(start: number) {
  let t = start;
  return { now: () => t, set: (v: number) => (t = v) };
}

describe('hybrid logical clock', () => {
  it('uses the wall clock when it moves forward', () => {
    const time = manualTime(1_000);
    const clock = createClock('a', time.now);
    expect(clock.tick()).toEqual({ ms: 1_000, c: 0, r: 'a' });
    time.set(1_005);
    expect(clock.tick()).toEqual({ ms: 1_005, c: 0, r: 'a' });
  });

  it('counts up inside the same millisecond and when the wall clock goes backwards', () => {
    const time = manualTime(1_000);
    const clock = createClock('a', time.now);
    clock.tick();
    expect(clock.tick()).toEqual({ ms: 1_000, c: 1, r: 'a' });
    time.set(900);
    const t = clock.tick();
    expect(t).toEqual({ ms: 1_000, c: 2, r: 'a' });
  });

  it('every tick is strictly greater than the previous one', () => {
    const time = manualTime(5_000);
    const clock = createClock('a', time.now);
    let prev = clock.tick();
    for (const wall of [5_000, 4_000, 5_001, 5_001, 3_000, 9_000]) {
      time.set(wall);
      const next = clock.tick();
      expect(compareHlc(next, prev)).toBe(1);
      prev = next;
    }
  });

  it('after receiving a remote timestamp, local ticks sort after it even with a slow wall clock', () => {
    const time = manualTime(1_000);
    const clock = createClock('a', time.now);
    const remote: Hlc = { ms: 50_000, c: 7, r: 'b' };
    expect(clock.receive(remote)).toBe(true);
    expect(compareHlc(clock.tick(), remote)).toBe(1);
  });

  it('merges counters when local, remote and wall clock agree', () => {
    const time = manualTime(1_000);
    const clock = createClock('a', time.now);
    clock.tick();
    clock.tick(); // { 1000, 1 }
    clock.receive({ ms: 1_000, c: 4, r: 'b' });
    expect(clock.last()).toEqual({ ms: 1_000, c: 5, r: 'a' });
  });

  it('flags timestamps too far in the future and does not follow them', () => {
    const time = manualTime(1_000);
    const clock = createClock('a', time.now);
    clock.tick();
    expect(clock.receive({ ms: 1_000 + MAX_DRIFT_MS + 1, c: 0, r: 'b' })).toBe(false);
    expect(clock.last().ms).toBe(1_000);
    expect(clock.receive({ ms: 1_000 + MAX_DRIFT_MS, c: 0, r: 'b' })).toBe(true);
  });

  it('orders by ms, then counter, then replica id', () => {
    const list: Hlc[] = [
      { ms: 2, c: 0, r: 'a' },
      { ms: 1, c: 3, r: 'b' },
      { ms: 1, c: 3, r: 'a' },
      { ms: 1, c: 0, r: 'z' },
    ];
    expect([...list].sort(compareHlc)).toEqual([list[3], list[2], list[1], list[0]]);
  });

  it('encodes to strings that sort like the timestamps', () => {
    const a = { ms: 1_766_325_731_004, c: 0, r: 'q3m9' };
    const b = { ms: 1_766_325_731_004, c: 12, r: 'a7k2' };
    const c = { ms: 1_766_325_729_871, c: 99, r: 'zzzz' };
    const sorted = [a, b, c].map(encodeHlc).sort();
    expect(sorted).toEqual([c, a, b].map(encodeHlc));
  });

  it('formats as UTC time with milliseconds', () => {
    const ms = Date.UTC(2026, 11, 21, 14, 2, 11, 4);
    expect(formatHlc({ ms, c: 0, r: 'a' })).toBe('14:02:11.004');
    expect(formatHlc({ ms, c: 2, r: 'a' })).toBe('14:02:11.004+2');
  });
});

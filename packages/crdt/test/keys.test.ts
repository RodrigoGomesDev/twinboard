import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DIGITS, keyBetween, keysAfter, midpoint } from '../src/keys.ts';

const keyArb = fc
  .array(fc.constantFrom(...DIGITS), { minLength: 1, maxLength: 6 })
  .map((d) => d.join(''))
  .filter((k) => !k.endsWith('0'));
const replicaArb = fc.constantFrom('a7k2', 'q3m9', 'zz', 'B1');

describe('midpoint', () => {
  it('splits the space', () => {
    expect(midpoint('', null)).toBe('V');
    expect(midpoint('V', null)).toBe('l');
    expect(midpoint('', 'V')).toBe('G');
    expect(midpoint('1', '2')).toBe('1V');
    expect(midpoint('1', '11')).toBe('10V');
  });

  it('rejects bad input', () => {
    expect(() => midpoint('b', 'a')).toThrow();
    expect(() => midpoint('10', null)).toThrow();
  });
});

describe('keyBetween', () => {
  it('places keys at the start, the end and in between', () => {
    const first = keyBetween(null, null, 'a7k2');
    const after = keyBetween(first, null, 'a7k2');
    const before = keyBetween(null, first, 'a7k2');
    const middle = keyBetween(first, after, 'a7k2');
    expect([after, middle, first, before].sort()).toEqual([before, first, middle, after]);
  });

  it('always returns a key strictly between its neighbours (property)', async () => {
    await fc.assert(
      fc.property(keyArb, keyArb, replicaArb, (x, y, replica) => {
        fc.pre(x !== y);
        const [a, b] = x < y ? [x, y] : [y, x];
        const k = keyBetween(a, b, replica);
        expect(a < k && k < b).toBe(true);
        expect(k.endsWith('0')).toBe(false);
      }),
      { numRuns: 2_000 },
    );
  });

  it('two replicas inserting into the same gap get distinct keys (property)', async () => {
    await fc.assert(
      fc.property(fc.option(keyArb, { nil: null }), fc.option(keyArb, { nil: null }), (x, y) => {
        let a = x;
        let b = y;
        if (a !== null && b !== null) {
          fc.pre(a !== b);
          if (a > b) [a, b] = [b, a];
        }
        const one = keyBetween(a, b, 'a7k2');
        const two = keyBetween(a, b, 'q3m9');
        expect(one).not.toBe(two);
      }),
      { numRuns: 1_000 },
    );
  });

  it('keeps keys short when appending many items', () => {
    const keys = keysAfter(null, 500, 'a7k2');
    expect([...keys].sort()).toEqual(keys);
    expect(Math.max(...keys.map((k) => k.length))).toBeLessThan(30);
  });

  it('appending steps one digit at a time', () => {
    expect(keysAfter(null, 3, 'a7k2')).toEqual(['Va7k2', 'Wa7k2', 'Xa7k2']);
  });

  it('repeated inserts at the front stay ordered', () => {
    let front = keyBetween(null, null, 'q3m9');
    const all = [front];
    for (let i = 0; i < 100; i++) {
      front = keyBetween(null, front, 'q3m9');
      all.unshift(front);
    }
    expect([...all].sort()).toEqual(all);
  });
});

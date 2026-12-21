/**
 * Fractional order keys. A key is a base-62 fraction written as a string ("V" is about 0.5); keys compare as plain
 * strings, and there is always room for a new key between two others, so moving a card writes one key and never
 * renumbers its neighbours.
 *
 * Each key ends with the id of the replica that made it. Two replicas inserting into the same gap while offline get
 * two different keys, so the order of the two cards is decided by the keys themselves, the same way everywhere.
 */
export const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = DIGITS.length;

function digit(ch: string | undefined): number {
  if (ch === undefined) return 0;
  const value = DIGITS.indexOf(ch);
  if (value < 0) throw new Error(`invalid key digit "${ch}"`);
  return value;
}

/**
 * A string strictly between a and b (a < b; a may be "" for the start, b may be null for the end).
 * Neither may end in "0", and neither does the result.
 */
export function midpoint(a: string, b: string | null): string {
  if (b !== null && a >= b) throw new Error(`midpoint: "${a}" is not before "${b}"`);
  if (a.endsWith('0') || (b !== null && b.endsWith('0'))) throw new Error('midpoint: keys may not end in "0"');

  if (b !== null) {
    // Shared prefix (a padded with zeros): keep it and recurse on the rest.
    let n = 0;
    while (n < b.length && (a[n] ?? '0') === b[n]) n++;
    if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
  }
  const da = digit(a[0]);
  const db = b === null ? BASE : digit(b[0]);
  if (db - da > 1) return DIGITS[Math.round((da + db) / 2)]!;
  // Adjacent first digits.
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return DIGITS[da]! + midpoint(a.slice(1), null);
}

/**
 * The key for an item placed between `before` and `after` (null = start or end of the list), suffixed with the
 * replica id. Replica ids never contain "0" (see replica.ts), so keys never end in "0".
 */
export function keyBetween(before: string | null, after: string | null, replica: string): string {
  // Appending and prepending are the common moves: step one digit instead of halving the gap, so keys grow by one
  // character every ~60 appends instead of every ~6.
  if (before !== null && after === null) return stepUp(before) + replica;
  if (before === null && after !== null) {
    const down = stepDown(after);
    if (down !== null) return down + replica;
  }
  let low = before ?? '';
  for (;;) {
    const mid = midpoint(low, after);
    const key = mid + replica;
    if (after === null || key < after) {
      if (key <= (before ?? '')) throw new Error('keyBetween: internal ordering error');
      return key;
    }
    // mid was a prefix of `after`, so appending the replica overshot it. Search again in (mid, after).
    low = mid;
  }
}

/** The shortest string above `key` that differs from it in one digit. */
function stepUp(key: string): string {
  for (let i = 0; i < key.length; i++) {
    const d = digit(key[i]);
    if (d < BASE - 1) return key.slice(0, i) + DIGITS[d + 1]!;
  }
  return key + DIGITS[Math.floor(BASE / 2)]!;
}

/** The shortest string below `key` that differs from it in one digit and does not end in "0", if any. */
function stepDown(key: string): string | null {
  for (let i = 0; i < key.length; i++) {
    const d = digit(key[i]);
    if (d >= 2) return key.slice(0, i) + DIGITS[d - 1]!;
  }
  return null;
}

/** Keys for n items appended in order after `last`. */
export function keysAfter(last: string | null, n: number, replica: string): string[] {
  const keys: string[] = [];
  let prev = last;
  for (let i = 0; i < n; i++) {
    prev = keyBetween(prev, null, replica);
    keys.push(prev);
  }
  return keys;
}

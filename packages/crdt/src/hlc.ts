/**
 * Hybrid logical clock (Kulkarni et al., 2014).
 *
 * Each timestamp is wall-clock milliseconds plus a counter, plus the replica id as the final tie-breaker, so any two
 * timestamps from any two replicas compare in one total order. The clock never goes backwards, even when the wall
 * clock does, and after receiving a remote timestamp every local timestamp sorts after it.
 */
export type ReplicaId = string;

export interface Hlc {
  readonly ms: number;
  readonly c: number;
  readonly r: ReplicaId;
}

/** Remote timestamps further ahead of the local wall clock than this are flagged (and the clock does not follow them). */
export const MAX_DRIFT_MS = 60_000;

export function compareHlc(a: Hlc, b: Hlc): number {
  if (a.ms !== b.ms) return a.ms < b.ms ? -1 : 1;
  if (a.c !== b.c) return a.c < b.c ? -1 : 1;
  if (a.r === b.r) return 0;
  return a.r < b.r ? -1 : 1;
}

export function hlcGreater(a: Hlc, b: Hlc): boolean {
  return compareHlc(a, b) > 0;
}

/** Fixed-width string that sorts like compareHlc. Useful as a storage key. */
export function encodeHlc(h: Hlc): string {
  return `${h.ms.toString(36).padStart(10, '0')}.${h.c.toString(36).padStart(5, '0')}.${h.r}`;
}

/** "14:02:11.004" (UTC), plus "+c" when the counter is not zero. What the merge desk prints next to a rule. */
export function formatHlc(h: Hlc): string {
  const time = new Date(h.ms).toISOString().slice(11, 23);
  return h.c === 0 ? time : `${time}+${h.c}`;
}

export interface Clock {
  readonly replica: ReplicaId;
  /** The last timestamp issued or observed. */
  last(): Hlc;
  /** A new timestamp for a local event, strictly greater than every timestamp seen so far. */
  tick(): Hlc;
  /**
   * Observe a remote timestamp. Returns false when it is more than MAX_DRIFT_MS ahead of the wall clock: the
   * timestamp is still valid for ordering, but the clock does not jump forward to follow it.
   */
  receive(remote: Hlc): boolean;
}

export function createClock(replica: ReplicaId, now: () => number = Date.now, start?: Hlc): Clock {
  let ms = start?.ms ?? 0;
  let c = start?.c ?? 0;

  return {
    replica,
    last: () => ({ ms, c, r: replica }),
    tick() {
      const wall = now();
      if (wall > ms) {
        ms = wall;
        c = 0;
      } else {
        c += 1;
      }
      return { ms, c, r: replica };
    },
    receive(remote) {
      const wall = now();
      if (remote.ms > wall + MAX_DRIFT_MS) return false;
      const next = Math.max(wall, ms, remote.ms);
      if (next === ms && next === remote.ms) c = Math.max(c, remote.c) + 1;
      else if (next === ms) c += 1;
      else if (next === remote.ms) c = remote.c + 1;
      else c = 0;
      ms = next;
      return true;
    },
  };
}

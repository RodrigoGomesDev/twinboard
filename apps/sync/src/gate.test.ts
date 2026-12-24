import { describe, expect, it } from 'vitest';
import { DAY, KEEP_DAYS, MAX_SCREENS, MSGS_PER_WINDOW, nextExpiry, Pace, route, seat, WINDOW_MS } from './room.ts';

const BOARD = 's-A1b2C3d4E5f6G7h8I9j0kL';
const RELAY = 'https://twinboard-sync.example.workers.dev';

function headers(h: Record<string, string>) {
  return new Headers(h);
}

const socket = (origin: string) => headers({ Upgrade: 'websocket', Origin: origin });

describe('relay gate: route', () => {
  it('answers the health check', () => {
    expect(route(`${RELAY}/health`, headers({}))).toEqual({ health: true });
  });

  it('hands a WebSocket from the site or localhost to its board', () => {
    for (const origin of ['https://rodrigogomesdev.github.io', 'http://localhost:4319']) {
      expect(route(`${RELAY}/b/${BOARD}`, socket(origin))).toEqual({ board: BOARD });
    }
  });

  it('turns away other origins, including look-alikes', () => {
    for (const origin of [
      '',
      'null',
      'https://evil.example',
      'https://rodrigogomesdev.github.io.evil.example',
      'http://rodrigogomesdev.github.io',
      'https://localhost:4319',
      'http://localhost',
    ]) {
      expect(route(`${RELAY}/b/${BOARD}`, socket(origin)), origin).toEqual({ status: 403, body: 'forbidden' });
    }
    expect(route(`${RELAY}/b/${BOARD}`, headers({ Upgrade: 'websocket' }))).toEqual({ status: 403, body: 'forbidden' });
  });

  it('asks for a WebSocket on a board path', () => {
    expect(route(`${RELAY}/b/${BOARD}`, headers({ Origin: 'https://rodrigogomesdev.github.io' }))).toEqual({
      status: 426,
      body: 'expected a WebSocket',
    });
  });

  it('knows no other path, and no board id that is not a shared one', () => {
    const ok = socket('https://rodrigogomesdev.github.io');
    for (const path of ['/', '/b/', '/b/release', `/b/${BOARD}x`, `/b/${BOARD}/ops`, `/x/${BOARD}`, '/health/']) {
      expect(route(`${RELAY}${path}`, ok), path).toEqual({ status: 404, body: 'not found' });
    }
  });
});

describe('relay gate: screens', () => {
  it(`seats screens until the board has ${MAX_SCREENS}`, () => {
    for (let n = 0; n < MAX_SCREENS; n++) expect(seat(n), `screen ${n + 1}`).toBeNull();
  });

  it(`turns away screen ${MAX_SCREENS + 1} and beyond with a 429`, () => {
    for (const n of [MAX_SCREENS, MAX_SCREENS + 1, 1_000]) {
      expect(seat(n), `with ${n} open`).toEqual({ status: 429, body: 'too many screens' });
    }
  });
});

describe('relay gate: pace', () => {
  it(`lets ${MSGS_PER_WINDOW} messages through in a window and cuts the next one`, () => {
    const p = new Pace();
    for (let i = 0; i < MSGS_PER_WINDOW; i++) expect(p.allows(1_000 + i), `message ${i + 1}`).toBe(true);
    expect(p.allows(1_000 + MSGS_PER_WINDOW)).toBe(false);
  });

  it('starts a fresh window once the old one is over', () => {
    const p = new Pace();
    for (let i = 0; i <= MSGS_PER_WINDOW; i++) p.allows(0);
    expect(p.allows(WINDOW_MS)).toBe(false);
    expect(p.allows(WINDOW_MS + 1)).toBe(true);
  });

  it('counts each connection on its own', () => {
    const a = new Pace();
    const b = new Pace();
    for (let i = 0; i < MSGS_PER_WINDOW; i++) a.allows(0);
    expect(a.allows(0)).toBe(false);
    expect(b.allows(0)).toBe(true);
  });
});

describe('relay gate: expiry date', () => {
  const now = 1_800_000_000_000;

  it(`sets it ${KEEP_DAYS} days ahead on the first edit`, () => {
    expect(nextExpiry(null, now)).toBe(now + KEEP_DAYS * DAY);
  });

  it('leaves it alone when it was pushed less than a day ago, so edits cost no extra write', () => {
    expect(nextExpiry(now + KEEP_DAYS * DAY, now)).toBeNull();
    expect(nextExpiry(now - DAY / 2 + KEEP_DAYS * DAY, now)).toBeNull();
  });

  it('pushes it again once it is a day old', () => {
    expect(nextExpiry(now - DAY - 1 + KEEP_DAYS * DAY, now)).toBe(now + KEEP_DAYS * DAY);
    expect(nextExpiry(now - 1, now)).toBe(now + KEEP_DAYS * DAY);
  });
});

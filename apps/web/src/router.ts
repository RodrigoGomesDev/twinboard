import { useSyncExternalStore } from 'react';

/** The board a visitor lands on. Older links to `#/b/<board>` still open that board. */
export const HOME_BOARD = 'release';

/** `query` is what follows `?` in the hash (e.g. a card filter), without the `?`. */
export type Route = { name: 'board'; board: string; query: string } | { name: 'two' } | { name: 'how' };

export function parseRoute(hash: string): Route {
  const raw = hash.replace(/^#/, '') || '/';
  const at = raw.indexOf('?');
  const query = at < 0 ? '' : raw.slice(at + 1);
  const path = (at < 0 ? raw : raw.slice(0, at) || '/').replace(/(.)\/$/, '$1');
  if (path === '/two') return { name: 'two' };
  if (path === '/how' || path === '/about') return { name: 'how' };
  const board = /^\/b\/([\w-]+)$/.exec(path);
  if (board) return { name: 'board', board: board[1]!, query };
  return { name: 'board', board: HOME_BOARD, query };
}

/** The hash for a board with a query, keeping the home board on `#/` so plain links stay short. */
export function boardHash(board: string, query: string): string {
  const path = board === HOME_BOARD ? '/' : `/b/${board}`;
  return `#${path}${query ? `?${query}` : ''}`;
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parseRoute(hash);
}

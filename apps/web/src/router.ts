import { useSyncExternalStore } from 'react';

/** The board a visitor lands on. Older links to `#/b/<board>` still open that board. */
export const HOME_BOARD = 'release';

export type Route = { name: 'board'; board: string } | { name: 'two' } | { name: 'how' };

export function parseRoute(hash: string): Route {
  const path = (hash.replace(/^#/, '') || '/').replace(/(.)\/$/, '$1');
  if (path === '/two') return { name: 'two' };
  if (path === '/how' || path === '/about') return { name: 'how' };
  const board = /^\/b\/([\w-]+)$/.exec(path);
  if (board) return { name: 'board', board: board[1]! };
  return { name: 'board', board: HOME_BOARD };
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parseRoute(hash);
}

import { useSyncExternalStore } from 'react';

export type Route = { name: 'home' } | { name: 'board'; board: string } | { name: 'about' };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  if (path === '/about') return { name: 'about' };
  const board = /^\/b\/([\w-]+)\/?$/.exec(path);
  if (board) return { name: 'board', board: board[1]! };
  return { name: 'home' };
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parseRoute(hash);
}

import { describe, expect, it } from 'vitest';
import { parseRoute } from './router.ts';

describe('parseRoute', () => {
  it('maps hashes to routes', () => {
    expect(parseRoute('')).toEqual({ name: 'home' });
    expect(parseRoute('#/')).toEqual({ name: 'home' });
    expect(parseRoute('#/about')).toEqual({ name: 'about' });
    expect(parseRoute('#/b/main')).toEqual({ name: 'board', board: 'main' });
    expect(parseRoute('#/b/main/')).toEqual({ name: 'board', board: 'main' });
    expect(parseRoute('#/nope')).toEqual({ name: 'home' });
  });
});

import { describe, expect, it } from 'vitest';
import { HOME_BOARD, parseRoute } from './router.ts';

describe('parseRoute', () => {
  it('opens the board by default', () => {
    expect(parseRoute('')).toEqual({ name: 'board', board: HOME_BOARD });
    expect(parseRoute('#/')).toEqual({ name: 'board', board: HOME_BOARD });
    expect(parseRoute('#/nope')).toEqual({ name: 'board', board: HOME_BOARD });
  });

  it('maps the other pages, old links included', () => {
    expect(parseRoute('#/two')).toEqual({ name: 'two' });
    expect(parseRoute('#/two/')).toEqual({ name: 'two' });
    expect(parseRoute('#/how')).toEqual({ name: 'how' });
    expect(parseRoute('#/about')).toEqual({ name: 'how' });
    expect(parseRoute('#/b/main')).toEqual({ name: 'board', board: 'main' });
    expect(parseRoute('#/b/main/')).toEqual({ name: 'board', board: 'main' });
  });
});

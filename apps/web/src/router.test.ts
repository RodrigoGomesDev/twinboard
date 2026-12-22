import { describe, expect, it } from 'vitest';
import { boardHash, HOME_BOARD, parseRoute } from './router.ts';

describe('parseRoute', () => {
  it('opens the board by default', () => {
    expect(parseRoute('')).toEqual({ name: 'board', board: HOME_BOARD, query: '' });
    expect(parseRoute('#/')).toEqual({ name: 'board', board: HOME_BOARD, query: '' });
    expect(parseRoute('#/nope')).toEqual({ name: 'board', board: HOME_BOARD, query: '' });
  });

  it('maps the other pages, old links included', () => {
    expect(parseRoute('#/two')).toEqual({ name: 'two' });
    expect(parseRoute('#/two/')).toEqual({ name: 'two' });
    expect(parseRoute('#/how')).toEqual({ name: 'how' });
    expect(parseRoute('#/about')).toEqual({ name: 'how' });
    expect(parseRoute('#/b/main')).toEqual({ name: 'board', board: 'main', query: '' });
    expect(parseRoute('#/b/main/')).toEqual({ name: 'board', board: 'main', query: '' });
  });

  it('keeps the query after ? for the board, and ignores it elsewhere', () => {
    expect(parseRoute('#/?member=AN&label=bug')).toEqual({ name: 'board', board: HOME_BOARD, query: 'member=AN&label=bug' });
    expect(parseRoute('#/b/main/?label=ux')).toEqual({ name: 'board', board: 'main', query: 'label=ux' });
    expect(parseRoute('#?label=ux')).toEqual({ name: 'board', board: HOME_BOARD, query: 'label=ux' });
    expect(parseRoute('#/two?label=ux')).toEqual({ name: 'two' });
  });

  it('builds the hash back', () => {
    expect(boardHash(HOME_BOARD, '')).toBe('#/');
    expect(boardHash(HOME_BOARD, 'member=AN')).toBe('#/?member=AN');
    expect(boardHash('main', 'label=ux')).toBe('#/b/main?label=ux');
    expect(parseRoute(boardHash('main', 'label=ux'))).toEqual({ name: 'board', board: 'main', query: 'label=ux' });
  });
});

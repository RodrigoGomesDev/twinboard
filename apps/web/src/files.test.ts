import { describe, expect, it } from 'vitest';
import { boardFileName } from './files.ts';

describe('board file name', () => {
  it('is the title without accents or punctuation, and the day', () => {
    expect(boardFileName('Versão 2.4: lançamento!', '2026-01-02T10:00:00.000Z')).toBe('versao-2-4-lancamento-2026-01-02.twinboard');
  });

  it('still has a name when the title has no letters or digits', () => {
    expect(boardFileName('***', '2026-01-02T10:00:00.000Z')).toBe('board-2026-01-02.twinboard');
  });
});

import { describe, expect, it } from 'vitest';
import { DICTS, detectLang } from './i18n.ts';

describe('interface language', () => {
  it('keeps a saved choice, else follows the browser', () => {
    expect(detectLang('en', ['pt-BR'])).toBe('en');
    expect(detectLang(null, ['pt-BR', 'en'])).toBe('pt');
    expect(detectLang(null, ['en-US', 'pt'])).toBe('pt');
    expect(detectLang(null, ['es', 'en'])).toBe('en');
    expect(detectLang('fr', [])).toBe('en');
  });

  it('has every string in both languages', () => {
    const shape = (v: unknown): unknown =>
      typeof v === 'function' ? 'fn' : Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : 'text';
    expect(shape(DICTS.pt)).toEqual(shape(DICTS.en));
  });

  it('counts in Portuguese', () => {
    expect(DICTS.pt.page.saved(1)).toBe('1 mudança salva neste navegador');
    expect(DICTS.pt.page.saved(26)).toBe('26 mudanças salvas neste navegador');
  });
});

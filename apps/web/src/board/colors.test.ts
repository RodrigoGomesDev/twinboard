import { describe, expect, it } from 'vitest';
import { hasCover, labelColor, LABELS } from './colors.ts';

describe('label colors', () => {
  it('keeps fixed, distinct colors for the labels the editor offers', () => {
    expect(labelColor('bug')).toBe('red');
    expect(labelColor('blocked')).toBe('yellow');
    expect(new Set(LABELS.map(labelColor)).size).toBe(LABELS.length);
  });

  it('gives any other label the same color every time', () => {
    expect(labelColor('perf')).toBe(labelColor('perf'));
    expect(['red', 'orange', 'yellow', 'green', 'sky', 'blue', 'purple']).toContain(labelColor('perf'));
  });
});

describe('covers', () => {
  it('gives bugs a cover and nothing else', () => {
    expect(hasCover('bug')).toBe(true);
    expect(hasCover('story')).toBe(false);
  });
});

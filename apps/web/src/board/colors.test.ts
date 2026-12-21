import { describe, expect, it } from 'vitest';
import { labelColor, LABELS, typeOf } from './colors.ts';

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

describe('card types', () => {
  it('keeps the known types and draws anything else as a chore', () => {
    expect(typeOf('bug')).toBe('bug');
    expect(typeOf('story')).toBe('story');
    expect(typeOf('epic')).toBe('chore');
  });
});

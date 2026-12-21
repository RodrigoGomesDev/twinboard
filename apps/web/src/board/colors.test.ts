import { describe, expect, it } from 'vitest';
import { coverOf, labelColor } from './colors.ts';

describe('label colors', () => {
  it('keeps fixed colors for the built-in labels', () => {
    expect(labelColor('bug')).toBe('red');
    expect(labelColor('blocked')).toBe('yellow');
    expect(labelColor('needs review')).toBe('purple');
  });

  it('gives any other label the same color every time', () => {
    expect(labelColor('perf')).toBe(labelColor('perf'));
    expect(['red', 'orange', 'yellow', 'green', 'sky', 'blue', 'purple']).toContain(labelColor('perf'));
  });
});

describe('card covers', () => {
  it('gives bugs a full cover and other types a stripe', () => {
    expect(coverOf('bug')).toEqual({ kind: 'full', type: 'bug' });
    expect(coverOf('story')).toEqual({ kind: 'stripe', type: 'story' });
    expect(coverOf('epic')).toEqual({ kind: 'stripe', type: 'chore' });
  });
});

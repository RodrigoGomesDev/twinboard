/** Trello-like label colors. Known labels keep a fixed color; any other label gets one from its name. */
const KNOWN: Record<string, string> = {
  bug: 'red',
  blocked: 'yellow',
  ux: 'sky',
  backend: 'blue',
  'needs review': 'purple',
};
const PALETTE = ['red', 'orange', 'yellow', 'green', 'sky', 'blue', 'purple'] as const;

export function labelColor(label: string): string {
  const known = KNOWN[label];
  if (known) return known;
  let h = 0;
  for (const ch of label) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length]!;
}

/** Bugs get a full cover, like a Trello card with a cover image; other types a thin stripe. */
export function coverOf(type: string): { kind: 'full' | 'stripe'; type: string } {
  const known = ['bug', 'story', 'task', 'chore'].includes(type) ? type : 'chore';
  return { kind: known === 'bug' ? 'full' : 'stripe', type: known };
}

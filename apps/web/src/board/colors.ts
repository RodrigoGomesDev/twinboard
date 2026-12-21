/** The labels the card editor offers, each with a fixed Trello-like color. Any other label gets one from its name. */
export const LABELS = ['bug', 'blocked', 'api', 'backend', 'ux', 'needs review'] as const;

const KNOWN: Record<string, string> = {
  bug: 'red',
  blocked: 'yellow',
  api: 'green',
  backend: 'blue',
  ux: 'sky',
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

export const TYPES = ['task', 'story', 'bug', 'chore'] as const;
export type CardType = (typeof TYPES)[number];

/** The card type for styling; anything unknown is drawn as a chore. */
export function typeOf(type: string): CardType {
  return (TYPES as readonly string[]).includes(type) ? (type as CardType) : 'chore';
}

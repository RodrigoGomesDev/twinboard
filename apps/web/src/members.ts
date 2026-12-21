/** The sample team on the demo boards. Cards store only the initials, so a member is a plain field register. */
export interface Member {
  readonly id: string;
  readonly name: string;
  readonly color: string;
}

export const MEMBERS: readonly Member[] = [
  { id: 'RG', name: 'Rodrigo', color: '#0c66e4' },
  { id: 'AN', name: 'Ana', color: '#c9264f' },
  { id: 'CA', name: 'Caio', color: '#1f845a' },
  { id: 'JL', name: 'Julia', color: '#a54800' },
];

export function member(id: string | null): Member | null {
  if (!id) return null;
  return MEMBERS.find((m) => m.id === id) ?? { id, name: id, color: '#626f86' };
}

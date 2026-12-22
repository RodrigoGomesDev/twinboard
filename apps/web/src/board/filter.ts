import type { BoardView, CardView, ColumnView } from '@twinboard/crdt';

/**
 * Which cards the board shows. A filter only changes the view: it writes no ops, so it never syncs and never touches
 * the log. Inside a group any match is enough (Ana or Caio); across groups every group must match (Ana and `bug`).
 * An empty group puts no limit on the cards.
 */
export interface CardFilter {
  /** Member initials; `NOBODY` stands for cards with no member. */
  readonly members: readonly string[];
  readonly labels: readonly string[];
}

export const NOBODY = 'none';

export const NO_FILTER: CardFilter = { members: [], labels: [] };

export function isActive(filter: CardFilter): boolean {
  return filter.members.length > 0 || filter.labels.length > 0;
}

export function matches(card: CardView, filter: CardFilter): boolean {
  if (filter.members.length > 0 && !filter.members.includes(card.assignee ?? NOBODY)) return false;
  if (filter.labels.length > 0 && !card.labels.some((l) => filter.labels.includes(l))) return false;
  return true;
}

/** The same board with only the matching cards in each list. Lists stay, even when none of their cards match. */
export function filterView(view: BoardView, filter: CardFilter): BoardView {
  if (!isActive(filter)) return view;
  return { ...view, columns: view.columns.map((c): ColumnView => ({ ...c, cards: c.cards.filter((card) => matches(card, filter)) })) };
}

/** Every label on a live card, sorted, so the filter offers only labels that can match something. */
export function labelsInUse(view: BoardView): string[] {
  return [...new Set(view.columns.flatMap((c) => c.cards.flatMap((card) => card.labels)))].sort((a, b) => a.localeCompare(b));
}

export function toggle(filter: CardFilter, group: keyof CardFilter, value: string): CardFilter {
  const values = filter[group];
  return { ...filter, [group]: values.includes(value) ? values.filter((v) => v !== value) : [...values, value] };
}

/**
 * Turns a drop position among the cards on screen into the position in the whole list. `index` counts the visible
 * cards without the moving one; the answer counts every card without it. A drop before a visible card lands right
 * before it; a drop after the last visible card lands right after it, so hidden cards keep their order around it.
 */
export function fullIndex(all: readonly CardView[], shown: readonly CardView[], moving: string, index: number): number {
  const full = all.filter((c) => c.id !== moving);
  const visible = shown.filter((c) => c.id !== moving);
  const before = visible[index];
  if (before) return full.findIndex((c) => c.id === before.id);
  const last = visible.at(-1);
  return last ? full.findIndex((c) => c.id === last.id) + 1 : full.length;
}

/** `member=AN&member=none&label=bug`, so a filtered board can be linked to. Unknown keys are ignored. */
export function parseFilter(query: string): CardFilter {
  const params = new URLSearchParams(query);
  const unique = (values: string[]) => [...new Set(values.filter((v) => v !== ''))];
  return { members: unique(params.getAll('member')), labels: unique(params.getAll('label')) };
}

export function formatFilter(filter: CardFilter): string {
  const params = new URLSearchParams();
  for (const m of filter.members) params.append('member', m);
  for (const l of filter.labels) params.append('label', l);
  return params.toString();
}

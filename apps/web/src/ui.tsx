import { member } from './members.ts';

export function Avatar({ id, size = 28, title }: { id: string; size?: number; title?: string }) {
  const m = member(id)!;
  return (
    <span className="avatar" style={{ background: m.color, width: size, height: size, fontSize: Math.round(size * 0.38) }} title={title ?? m.name}>
      {m.id}
    </span>
  );
}

export function CommentIcon() {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
      <path d="M2 3.5A1.5 1.5 0 0 1 3.5 2h9A1.5 1.5 0 0 1 14 3.5v6a1.5 1.5 0 0 1-1.5 1.5H7l-3 3v-3h-.5A1.5 1.5 0 0 1 2 9.5z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

export function TextIcon() {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
      <path d="M2.5 4h11M2.5 8h11M2.5 12h7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

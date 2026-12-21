import { typeOf } from './colors.ts';

/** A small colored tile before the card number, one shape per type, like an issue tracker's type icon. */
export function TypeTile({ type }: { type: string }) {
  const t = typeOf(type);
  return (
    <span className={`type type-${t}`} title={t}>
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden>
        {t === 'bug' && <circle cx="6" cy="6" r="2.4" fill="#fff" />}
        {t === 'story' && <path d="M4 3h4v6L6 7.6 4 9z" fill="#fff" />}
        {t === 'task' && <path d="M3.4 6.2l1.8 1.8 3.4-3.6" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
        {t === 'chore' && <path d="M3.5 6h5" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />}
      </svg>
    </span>
  );
}

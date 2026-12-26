import type { BoardView } from '@twinboard/crdt';
import { useEffect, useRef, useState } from 'react';
import { useLang } from '../i18n.ts';
import { MEMBERS } from '../members.ts';
import { Avatar } from '../ui.tsx';
import { labelColor, TYPES } from './colors.ts';
import { filterView, isActive, labelsInUse, NOBODY, NO_FILTER, toggle } from './filter.ts';
import { focusesSearch } from './keyboard.ts';
import type { CardFilter } from './filter.ts';
import { TypeTile } from './TypeTile.tsx';

const count = (view: BoardView) => view.columns.reduce((sum, c) => sum + c.cards.length, 0);

/**
 * The board bar's filter: the team avatars toggle a member on and off, the Filter menu adds "no member", the labels
 * in use and the card types, and the search box narrows by words. Nothing here writes to the board.
 */
export function FilterBar({ view, filter, onChange }: { view: BoardView; filter: CardFilter; onChange: (next: CardFilter) => void }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const active = isActive(filter);
  // The search shows itself in its box, so the badge counts only the picks hidden in the menu.
  const picked = filter.members.length + filter.labels.length + filter.types.length;
  const labels = [...new Set([...labelsInUse(view), ...filter.labels])];

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  useEffect(() => {
    const slash = (e: KeyboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (!focusesSearch({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, target }, document.querySelector('[aria-modal="true"]') !== null)) return;
      e.preventDefault();
      setOpen(false);
      searchBox.current?.focus();
      searchBox.current?.select();
    };
    document.addEventListener('keydown', slash);
    return () => document.removeEventListener('keydown', slash);
  }, []);

  return (
    <>
      <span className={`team${active ? ' filtering' : ''}`} role="group" aria-label={t.page.members}>
        {MEMBERS.map((m) => (
          <button
            key={m.id}
            type="button"
            className="member-toggle"
            aria-pressed={filter.members.includes(m.id)}
            aria-label={t.filter.onlyMember(m.name)}
            title={t.filter.onlyMember(m.name)}
            onClick={() => onChange(toggle(filter, 'members', m.id))}
          >
            <Avatar id={m.id} size={28} title="" />
          </button>
        ))}
      </span>
      <div className="filter" ref={box}>
        <button type="button" className={`btn glass${active ? ' on' : ''}`} aria-expanded={open} aria-controls="filter-menu" onClick={() => setOpen((o) => !o)}>
          {t.filter.button}
          {picked > 0 && <span className="filter-count">{picked}</span>}
        </button>
        {open && (
          <div id="filter-menu" className="filter-menu" role="group" aria-label={t.filter.button}>
            <fieldset>
              <legend>{t.filter.members}</legend>
              <label>
                <input type="checkbox" checked={filter.members.includes(NOBODY)} onChange={() => onChange(toggle(filter, 'members', NOBODY))} />
                <span className="avatar none" aria-hidden />
                {t.filter.noMember}
              </label>
              {MEMBERS.map((m) => (
                <label key={m.id}>
                  <input type="checkbox" checked={filter.members.includes(m.id)} onChange={() => onChange(toggle(filter, 'members', m.id))} />
                  <Avatar id={m.id} size={22} title="" />
                  {m.name}
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>{t.filter.labels}</legend>
              {labels.length === 0 && <p className="muted small">{t.filter.noLabels}</p>}
              {labels.map((l) => (
                <label key={l}>
                  <input type="checkbox" checked={filter.labels.includes(l)} onChange={() => onChange(toggle(filter, 'labels', l))} />
                  <span className={`chip c-${labelColor(l)}`}>{l}</span>
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>{t.filter.types}</legend>
              {TYPES.map((type) => (
                <label key={type}>
                  <input type="checkbox" checked={filter.types.includes(type)} onChange={() => onChange(toggle(filter, 'types', type))} />
                  <TypeTile type={type} />
                  {t.card.types[type]}
                </label>
              ))}
            </fieldset>
            <p className="filter-rule small">{t.filter.rule}</p>
          </div>
        )}
      </div>
      <span className="search-box">
        <input
          ref={searchBox}
          type="search"
          className="search"
          value={filter.text}
          placeholder={t.filter.search}
          aria-label={t.filter.search}
          aria-keyshortcuts="/"
          title={t.filter.searchKey}
          onChange={(e) => onChange({ ...filter, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && filter.text !== '') onChange({ ...filter, text: '' });
          }}
        />
        <kbd aria-hidden>/</kbd>
      </span>
      {active && (
        <>
          <span className="matching" role="status">
            {t.filter.matching(count(filterView(view, filter)), count(view))}
          </span>
          <button type="button" className="btn glass" onClick={() => onChange(NO_FILTER)}>
            {t.filter.clear}
          </button>
        </>
      )}
    </>
  );
}

import type { BoardView, CardView } from '@twinboard/crdt';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, DragEvent, KeyboardEvent } from 'react';
import { useLang } from '../i18n.ts';
import { Avatar, CommentIcon, TextIcon } from '../ui.tsx';
import type { BoardAction } from './actions.ts';
import { CardModal } from './CardModal.tsx';
import { filterView, fullIndex, highlight, isActive, NO_FILTER } from './filter.ts';
import type { CardFilter } from './filter.ts';
import { labelColor } from './colors.ts';
import { describeTarget, nudge, pickUp } from './keyboard.ts';
import { TypeTile } from './TypeTile.tsx';
import type { Direction, Target } from './keyboard.ts';
import './board.css';

/**
 * How a card took part in the sync step on screen, seen from the device that received the change: the change won and
 * the card changed, the change lost and the card kept its value, or the change met no conflict.
 */
export type Mark = 'won' | 'lost' | 'arrived' | 'new';

export interface BoardProps {
  readonly view: BoardView;
  /** Accessible name, e.g. "Laptop". */
  readonly label: string;
  /** Leave out for a read-only board. */
  readonly onAction?: ((action: BoardAction) => void) | undefined;
  readonly marks?: ReadonlyMap<string, Mark>;
  /** Smaller lists for the two-device view; no "add list". */
  readonly compact?: boolean;
  /** Shown in the card editor's title, e.g. "on Laptop". */
  readonly where?: string;
  /** Who made a comment, from its replica id. */
  readonly authorName?: (replica: string) => string;
  /** Show only the matching cards. Moves still land in the right place among the hidden ones. */
  readonly filter?: CardFilter;
}

const KEYS: Record<string, Direction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

export function Board({ view, label, onAction, marks, compact = false, where, authorName, filter = NO_FILTER }: BoardProps) {
  const { lang, t } = useLang();
  const [open, setOpen] = useState<string | null>(null);
  const [grab, setGrab] = useState<Target | null>(null);
  const [announce, setAnnounce] = useState('');
  const [dragging, setDragging] = useState<string | null>(null);
  const cardRefs = useRef(new Map<string, HTMLButtonElement>());
  const editable = onAction !== undefined;

  const allCards = view.columns.flatMap((c) => c.cards);
  // Keyboard targets and drop indices count the cards on screen; `toFull` turns them into positions in the whole list.
  const shown = filterView(view, filter);
  const filtered = isActive(filter);
  const toFull = (column: string, card: string, index: number) =>
    fullIndex(view.columns.find((c) => c.id === column)?.cards ?? [], shown.columns.find((c) => c.id === column)?.cards ?? [], card, index);
  const openCard = allCards.find((c) => c.id === open) ?? view.deleted.find((c) => c.id === open) ?? null;

  function onCardKey(event: KeyboardEvent<HTMLButtonElement>, card: CardView) {
    if (!editable) return;
    if (!grab) {
      if (event.key === ' ') {
        event.preventDefault();
        const target = pickUp(shown, card.id);
        if (target) {
          setGrab(target);
          setAnnounce(t.board.picked(card.ref, describeTarget(shown, target, lang)));
        }
      }
      return;
    }
    const direction = KEYS[event.key];
    if (direction) {
      event.preventDefault();
      const next = nudge(shown, grab, direction);
      setGrab(next);
      setAnnounce(describeTarget(shown, next, lang));
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      onAction({ type: 'move', card: grab.card, column: grab.column, index: toFull(grab.column, grab.card, grab.index) });
      setAnnounce(t.board.dropped(card.ref, describeTarget(shown, grab, lang)));
      setGrab(null);
      requestAnimationFrame(() => cardRefs.current.get(card.id)?.focus());
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setGrab(null);
      setAnnounce(t.board.cancelled);
    }
  }

  /** Where a dragged card lands among the cards on screen. */
  function dropIndex(event: DragEvent<HTMLElement>, column: string): number {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-card]')].filter((el) => el.dataset.card !== dragging);
    const y = event.clientY;
    const index = items.findIndex((el) => {
      const box = el.getBoundingClientRect();
      return y < box.top + box.height / 2;
    });
    return index < 0 ? (shown.columns.find((c) => c.id === column)?.cards.filter((c) => c.id !== dragging).length ?? 0) : index;
  }

  return (
    <section className={`board${compact ? ' compact' : ''}`} aria-label={label}>
      <div className="lists">
        {shown.columns.map((column, index) => {
          const total = view.columns[index]?.cards.length ?? column.cards.length;
          const grabbed = grab ? allCards.find((c) => c.id === grab.card) : undefined;
          const cards: { card: CardView; grabbed: boolean }[] = column.cards.filter((c) => c.id !== grab?.card).map((card) => ({ card, grabbed: false }));
          if (grab && grabbed && grab.column === column.id) cards.splice(grab.index, 0, { card: grabbed, grabbed: true });
          return (
            <div
              key={column.id}
              className={`list${dragging ? ' droppable' : ''}`}
              style={{ '--flow': `var(--flow-${(index % 6) + 1})` } as CSSProperties}
              onDragOver={editable ? (e) => e.preventDefault() : undefined}
              onDrop={
                editable
                  ? (e) => {
                      e.preventDefault();
                      if (dragging) onAction({ type: 'move', card: dragging, column: column.id, index: toFull(column.id, dragging, dropIndex(e, column.id)) });
                      setDragging(null);
                    }
                  : undefined
              }
            >
              <h3 className="list-title">
                {column.title}{' '}
                <span className="count" title={filtered ? t.board.shownOf(column.cards.length, total) : undefined}>
                  {filtered ? `${column.cards.length}/${total}` : column.cards.length}
                </span>
                {points(column.cards) > 0 && <span className="pts">{t.board.pts(points(column.cards))}</span>}
              </h3>
              <ol className="cards">
                {cards.map(({ card, grabbed: isGrabbed }) => (
                  <li key={card.id} data-card={card.id}>
                    <Card
                      card={card}
                      search={filter.text}
                      mark={marks?.get(card.id)}
                      grabbed={isGrabbed}
                      draggable={editable && !grab}
                      onDragStart={() => setDragging(card.id)}
                      onDragEnd={() => setDragging(null)}
                      onClick={() => {
                        if (!grab) setOpen(card.id);
                      }}
                      onKeyDown={(e) => onCardKey(e, card)}
                      buttonRef={(el) => {
                        if (el) {
                          cardRefs.current.set(card.id, el);
                          if (isGrabbed && document.activeElement !== el) el.focus();
                        } else cardRefs.current.delete(card.id);
                      }}
                    />
                  </li>
                ))}
              </ol>
              {editable && <AddCard onAdd={(title) => onAction({ type: 'create', column: column.id, title })} />}
            </div>
          );
        })}
        {editable && !compact && <AddList onAdd={(title) => onAction({ type: 'create-list', title })} />}
      </div>
      {view.deleted.length > 0 && (
        <details className="archived">
          <summary>
            {t.board.deleted} <span className="count">{view.deleted.length}</span>
          </summary>
          <ul>
            {view.deleted.map((card) => (
              <li key={card.id} className={marks?.get(card.id) ? `mark-${marks.get(card.id)}` : undefined}>
                <button type="button" className="linkish" onClick={() => setOpen(card.id)}>
                  <span className="ref">{card.ref}</span> {card.title}
                </button>
                {card.comments.length > 0 && <span className="muted"> · {t.board.commentsKept(card.comments.length)}</span>}
                {editable && (
                  <button type="button" className="btn small" onClick={() => onAction({ type: 'restore', card: card.id })}>
                    {t.board.restore}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {openCard && <CardModal key={openCard.id} card={openCard} view={view} where={where} onAction={onAction} onClose={() => setOpen(null)} authorName={authorName ?? (() => t.board.you)} />}
      <p id="card-keys" className="sr-only">
        {t.board.keys}
      </p>
      <p className="sr-only" aria-live="assertive">
        {announce}
      </p>
    </section>
  );
}

const points = (cards: readonly CardView[]) => cards.reduce((sum, c) => sum + (c.points ?? 0), 0);

interface CardProps {
  readonly card: CardView;
  /** Words from the search box, marked where they appear on the card. */
  readonly search?: string;
  readonly mark?: Mark | undefined;
  readonly grabbed?: boolean;
  readonly draggable?: boolean;
  readonly onClick?: () => void;
  readonly onDragStart?: () => void;
  readonly onDragEnd?: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  readonly buttonRef: (el: HTMLButtonElement | null) => void;
}

function Card({ card, search = '', mark, grabbed, draggable, onClick, onDragStart, onDragEnd, onKeyDown, buttonRef }: CardProps) {
  const { t } = useLang();
  const classes = ['card', mark ? `mark-${mark}` : '', grabbed ? 'grabbed' : ''].filter(Boolean).join(' ');
  // The description is not on the card, so a hit there lights up its icon instead.
  const inDescription = highlight(card.description, search).some((p) => p.hit);
  return (
    <button
      ref={buttonRef}
      type="button"
      className={classes}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onClick}
      onKeyDown={onKeyDown}
      aria-describedby="card-keys"
      aria-label={`${card.ref} ${card.title}`}
    >
      <span className="card-body">
        {card.labels.length > 0 && (
          <span className="chips">
            {card.labels.map((l) => (
              <span key={l} className={`chip c-${labelColor(l)}`}>
                {l}
              </span>
            ))}
          </span>
        )}
        <span className="title">
          <Marked text={card.title} search={search} />
        </span>
        <span className="card-meta">
          <span className="ref">
            <TypeTile type={card.type} />
            <Marked text={card.ref} search={search} />
          </span>
          {mark && <span className={`badge badge-${mark}`}>{t.board.marks[mark]}</span>}
          {card.description !== '' && (
            <span className={`icon${inDescription ? ' hit' : ''}`} title={inDescription ? t.board.descriptionMatches : t.board.hasDescription}>
              <TextIcon />
            </span>
          )}
          {card.comments.length > 0 && (
            <span className="icon" title={t.board.comments(card.comments.length)}>
              <CommentIcon />
              {card.comments.length}
            </span>
          )}
          <span className="spacer" />
          {card.points !== null && (
            <span className="points" title={t.board.points(card.points)}>
              {card.points}
            </span>
          )}
          {card.assignee && <Avatar id={card.assignee} size={24} />}
        </span>
      </span>
    </button>
  );
}

/** Text with the search words wrapped in <mark>. */
function Marked({ text, search }: { text: string; search: string }) {
  return highlight(text, search).map((piece, i) => (piece.hit ? <mark key={i}>{piece.text}</mark> : piece.text));
}

function AddCard({ onAdd }: { onAdd: (title: string) => void }) {
  const { t } = useLang();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (editing) field.current?.focus();
  }, [editing]);

  if (!editing) {
    return (
      <button type="button" className="add-card" onClick={() => setEditing(true)}>
        {t.board.addCard}
      </button>
    );
  }
  const submit = () => {
    if (title.trim()) onAdd(title.trim());
    setTitle('');
    field.current?.focus();
  };
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <textarea
        ref={field}
        value={title}
        maxLength={500}
        rows={2}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submit();
          } else if (e.key === 'Escape') setEditing(false);
        }}
        placeholder={t.board.cardPlaceholder}
        aria-label={t.board.newCard}
      />
      <span className="composer-actions">
        <button className="btn blue">{t.board.addCardButton}</button>
        <button type="button" className="btn plain" onClick={() => setEditing(false)}>
          {t.board.cancel}
        </button>
      </span>
    </form>
  );
}

function AddList({ onAdd }: { onAdd: (title: string) => void }) {
  const { t } = useLang();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  if (!editing) {
    return (
      <button type="button" className="add-list" onClick={() => setEditing(true)}>
        {t.board.addList}
      </button>
    );
  }
  return (
    <form
      className="list composer"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) onAdd(title.trim());
        setTitle('');
        setEditing(false);
      }}
    >
      <input autoFocus maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setEditing(false)} placeholder={t.board.listPlaceholder} aria-label={t.board.newList} />
      <span className="composer-actions">
        <button className="btn blue">{t.board.addListButton}</button>
        <button type="button" className="btn plain" onClick={() => setEditing(false)}>
          {t.board.cancel}
        </button>
      </span>
    </form>
  );
}

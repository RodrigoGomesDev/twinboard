import type { BoardView, CardView } from '@twinboard/crdt';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, DragEvent, KeyboardEvent } from 'react';
import { Avatar, CommentIcon, TextIcon } from '../ui.tsx';
import type { BoardAction } from './actions.ts';
import { CardModal } from './CardModal.tsx';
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
}

const you = () => 'You';

const KEYS: Record<string, Direction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const TAGS: Record<Mark, string> = { won: 'changed', lost: 'kept as is', arrived: 'updated', new: 'new' };

export function Board({ view, label, onAction, marks, compact = false, where, authorName = you }: BoardProps) {
  const [open, setOpen] = useState<string | null>(null);
  const [grab, setGrab] = useState<Target | null>(null);
  const [announce, setAnnounce] = useState('');
  const [dragging, setDragging] = useState<string | null>(null);
  const cardRefs = useRef(new Map<string, HTMLButtonElement>());
  const editable = onAction !== undefined;

  const allCards = view.columns.flatMap((c) => c.cards);
  const openCard = allCards.find((c) => c.id === open) ?? view.deleted.find((c) => c.id === open) ?? null;

  function onCardKey(event: KeyboardEvent<HTMLButtonElement>, card: CardView) {
    if (!editable) return;
    if (!grab) {
      if (event.key === ' ') {
        event.preventDefault();
        const target = pickUp(view, card.id);
        if (target) {
          setGrab(target);
          setAnnounce(`Picked up ${card.ref}. ${describeTarget(view, target)}. Arrow keys to move, space to drop, escape to cancel.`);
        }
      }
      return;
    }
    const direction = KEYS[event.key];
    if (direction) {
      event.preventDefault();
      const next = nudge(view, grab, direction);
      setGrab(next);
      setAnnounce(describeTarget(view, next));
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      onAction({ type: 'move', card: grab.card, column: grab.column, index: grab.index });
      setAnnounce(`Dropped ${card.ref} in ${describeTarget(view, grab)}.`);
      setGrab(null);
      requestAnimationFrame(() => cardRefs.current.get(card.id)?.focus());
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setGrab(null);
      setAnnounce('Move cancelled.');
    }
  }

  function dropIndex(event: DragEvent<HTMLElement>, column: string): number {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-card]')].filter((el) => el.dataset.card !== dragging);
    const y = event.clientY;
    const index = items.findIndex((el) => {
      const box = el.getBoundingClientRect();
      return y < box.top + box.height / 2;
    });
    return index < 0 ? (view.columns.find((c) => c.id === column)?.cards.filter((c) => c.id !== dragging).length ?? 0) : index;
  }

  return (
    <section className={`board${compact ? ' compact' : ''}`} aria-label={label}>
      <div className="lists">
        {view.columns.map((column, index) => {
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
                      if (dragging) onAction({ type: 'move', card: dragging, column: column.id, index: dropIndex(e, column.id) });
                      setDragging(null);
                    }
                  : undefined
              }
            >
              <h3 className="list-title">
                {column.title} <span className="count">{column.cards.length}</span>
                {points(column.cards) > 0 && <span className="pts">{points(column.cards)} pts</span>}
              </h3>
              <ol className="cards">
                {cards.map(({ card, grabbed: isGrabbed }) => (
                  <li key={card.id} data-card={card.id}>
                    <Card
                      card={card}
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
            Deleted cards <span className="count">{view.deleted.length}</span>
          </summary>
          <ul>
            {view.deleted.map((card) => (
              <li key={card.id} className={marks?.get(card.id) ? `mark-${marks.get(card.id)}` : undefined}>
                <button type="button" className="linkish" onClick={() => setOpen(card.id)}>
                  <span className="ref">{card.ref}</span> {card.title}
                </button>
                {card.comments.length > 0 && <span className="muted"> · {card.comments.length} comment kept</span>}
                {editable && (
                  <button type="button" className="btn small" onClick={() => onAction({ type: 'restore', card: card.id })}>
                    Restore
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {openCard && <CardModal key={openCard.id} card={openCard} view={view} where={where} onAction={onAction} onClose={() => setOpen(null)} authorName={authorName} />}
      <p id="card-keys" className="sr-only">
        Space picks a card up, arrow keys move it, space drops it, escape cancels. Enter opens the card.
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
  readonly mark?: Mark | undefined;
  readonly grabbed?: boolean;
  readonly draggable?: boolean;
  readonly onClick?: () => void;
  readonly onDragStart?: () => void;
  readonly onDragEnd?: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  readonly buttonRef: (el: HTMLButtonElement | null) => void;
}

function Card({ card, mark, grabbed, draggable, onClick, onDragStart, onDragEnd, onKeyDown, buttonRef }: CardProps) {
  const classes = ['card', mark ? `mark-${mark}` : '', grabbed ? 'grabbed' : ''].filter(Boolean).join(' ');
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
        <span className="title">{card.title}</span>
        <span className="card-meta">
          <span className="ref">
            <TypeTile type={card.type} />
            {card.ref}
          </span>
          {mark && <span className={`badge badge-${mark}`}>{TAGS[mark]}</span>}
          {card.description !== '' && (
            <span className="icon" title="Has a description">
              <TextIcon />
            </span>
          )}
          {card.comments.length > 0 && (
            <span className="icon" title={`${card.comments.length} comment${card.comments.length > 1 ? 's' : ''}`}>
              <CommentIcon />
              {card.comments.length}
            </span>
          )}
          <span className="spacer" />
          {card.points !== null && (
            <span className="points" title={`${card.points} points`}>
              {card.points}
            </span>
          )}
          {card.assignee && <Avatar id={card.assignee} size={24} />}
        </span>
      </span>
    </button>
  );
}

function AddCard({ onAdd }: { onAdd: (title: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (editing) field.current?.focus();
  }, [editing]);

  if (!editing) {
    return (
      <button type="button" className="add-card" onClick={() => setEditing(true)}>
        + Add a card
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
        rows={2}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submit();
          } else if (e.key === 'Escape') setEditing(false);
        }}
        placeholder="Enter a title for this card"
        aria-label="New card title"
      />
      <span className="composer-actions">
        <button className="btn blue">Add card</button>
        <button type="button" className="btn plain" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </span>
    </form>
  );
}

function AddList({ onAdd }: { onAdd: (title: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  if (!editing) {
    return (
      <button type="button" className="add-list" onClick={() => setEditing(true)}>
        + Add another list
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
      <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setEditing(false)} placeholder="Enter list name" aria-label="New list name" />
      <span className="composer-actions">
        <button className="btn blue">Add list</button>
        <button type="button" className="btn plain" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </span>
    </form>
  );
}

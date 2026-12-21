import type { BoardView, CardView } from '@twinboard/crdt';
import { useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent } from 'react';
import type { BoardAction } from './actions.ts';
import { CardDetail } from './CardDetail.tsx';
import { coverOf, labelColor } from './colors.ts';
import { describeTarget, nudge, pickUp } from './keyboard.ts';
import type { Direction, Target } from './keyboard.ts';
import './board.css';

export type Mark = 'won' | 'lost' | 'arrived';

export interface BoardProps {
  readonly view: BoardView;
  /** Accessible name, e.g. "Copy A". */
  readonly label: string;
  /** Leave out for a read-only board. */
  readonly onAction?: (action: BoardAction) => void;
  readonly marks?: ReadonlyMap<string, Mark>;
  readonly compact?: boolean;
}

const TAGS: Record<Mark, string> = { won: 'wins', lost: 'overridden', arrived: 'arrived' };

const KEYS: Record<string, Direction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

export function Board({ view, label, onAction, marks, compact = false }: BoardProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [grab, setGrab] = useState<Target | null>(null);
  const [announce, setAnnounce] = useState('');
  const [dragging, setDragging] = useState<string | null>(null);
  const cardRefs = useRef(new Map<string, HTMLButtonElement>());
  const editable = onAction !== undefined;

  const allCards = view.columns.flatMap((c) => c.cards);
  const selectedCard = allCards.find((c) => c.id === selected) ?? view.deleted.find((c) => c.id === selected) ?? null;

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
      <div className="columns" style={{ gridTemplateColumns: `repeat(${view.columns.length}, minmax(0, 1fr))` }}>
        {view.columns.map((column) => {
          const grabbed = grab ? allCards.find((c) => c.id === grab.card) : undefined;
          const cards: { card: CardView; grabbed: boolean }[] = column.cards.filter((c) => c.id !== grab?.card).map((card) => ({ card, grabbed: false }));
          if (grab && grabbed && grab.column === column.id) cards.splice(grab.index, 0, { card: grabbed, grabbed: true });
          return (
            <div
              key={column.id}
              className="column"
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
              <h3 className="column-title">
                {column.title} <span className="count">{column.cards.length}</span>
              </h3>
              <ol className="cards">
                {cards.map(({ card, grabbed: isGrabbed }) => (
                  <li key={card.id} data-card={card.id}>
                    <CardButton
                      card={card}
                      mark={marks?.get(card.id)}
                      selected={card.id === selected}
                      grabbed={isGrabbed}
                      draggable={editable && !grab}
                      onDragStart={() => setDragging(card.id)}
                      onClick={() => {
                        if (!grab) setSelected(card.id === selected ? null : card.id);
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
              {editable && !compact && <AddCard onAdd={(title) => onAction({ type: 'create', column: column.id, title })} />}
            </div>
          );
        })}
      </div>
      {view.deleted.length > 0 && (
        <details className="deleted">
          <summary>Deleted ({view.deleted.length})</summary>
          <ul>
            {view.deleted.map((card) => (
              <li key={card.id} className={marks?.get(card.id) ? `mark-${marks.get(card.id)}` : undefined}>
                <span className="ref mono">{card.ref}</span> <s>{card.title}</s>{' '}
                {card.comments.length > 0 && <span className="muted">({card.comments.length} comment kept)</span>}{' '}
                {editable && (
                  <button className="btn small" onClick={() => onAction({ type: 'restore', card: card.id })}>
                    Restore
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {selectedCard && <CardDetail key={selectedCard.id} card={selectedCard} view={view} onAction={onAction} onClose={() => setSelected(null)} />}
      <p className="sr-only" aria-live="assertive">
        {announce}
      </p>
    </section>
  );
}

interface CardButtonProps {
  readonly card: CardView;
  readonly mark?: Mark | undefined;
  readonly selected?: boolean;
  readonly grabbed?: boolean;
  readonly draggable?: boolean;
  readonly onClick?: () => void;
  readonly onDragStart?: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  readonly buttonRef: (el: HTMLButtonElement | null) => void;
}

function CardButton({ card, mark, selected, grabbed, draggable, onClick, onDragStart, onKeyDown, buttonRef }: CardButtonProps) {
  const cover = coverOf(card.type);
  const classes = ['card', mark ? `mark-${mark}` : '', selected ? 'selected' : '', grabbed ? 'grabbed' : ''].filter(Boolean).join(' ');
  return (
    <button
      ref={buttonRef}
      type="button"
      className={classes}
      draggable={draggable}
      onDragStart={onDragStart}
      onClick={onClick}
      onKeyDown={onKeyDown}
      aria-pressed={selected}
      aria-describedby="card-keys"
    >
      {cover.kind === 'full' ? <span className={`cover cover-${cover.type}`} /> : <span className={`stripe cover-${cover.type}`} />}
      <span className="card-body">
        {card.labels.length > 0 && (
          <span className="labels-row">
            {card.labels.map((l) => (
              <span key={l} className={`label label-${labelColor(l)}`}>
                {l}
              </span>
            ))}
          </span>
        )}
        <span className="title">{card.title}</span>
        <span className="card-meta">
          <span className="ref">{card.ref}</span>
          {mark && <span className={`tag tag-${mark}`}>{TAGS[mark]}</span>}
          <span className="type">{card.type}</span>
          {card.comments.length > 0 && (
            <span className="comment-count" title={`${card.comments.length} comment${card.comments.length > 1 ? 's' : ''}`}>
              <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
                <path d="M2 3.5A1.5 1.5 0 0 1 3.5 2h9A1.5 1.5 0 0 1 14 3.5v6a1.5 1.5 0 0 1-1.5 1.5H7l-3 3v-3h-.5A1.5 1.5 0 0 1 2 9.5z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
              </svg>
              {card.comments.length}
              <span className="sr-only"> comment{card.comments.length > 1 ? 's' : ''}</span>
            </span>
          )}
          <span className="spacer" />
          {card.points !== null && <span className="points">{card.points}</span>}
        </span>
      </span>
    </button>
  );
}

function AddCard({ onAdd }: { onAdd: (title: string) => void }) {
  const [title, setTitle] = useState('');
  return (
    <form
      className="add-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) onAdd(title.trim());
        setTitle('');
      }}
    >
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a card" aria-label="New card title" />
    </form>
  );
}

export function KeyboardHelp() {
  return (
    <p id="card-keys" className="keys muted">
      Space picks a card up, arrow keys move it, space drops it, escape cancels. Click a card to edit it.
    </p>
  );
}

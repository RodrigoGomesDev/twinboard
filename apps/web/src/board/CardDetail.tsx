import type { BoardView, CardView } from '@twinboard/crdt';
import { useState } from 'react';
import type { BoardAction } from './actions.ts';

const LABELS = ['bug', 'blocked', 'ux', 'backend', 'needs review'];
const TYPES = ['task', 'story', 'bug', 'chore'];

interface Props {
  readonly card: CardView;
  readonly view: BoardView;
  readonly onAction?: ((action: BoardAction) => void) | undefined;
  readonly onClose: () => void;
}

export function CardDetail({ card, view, onAction, onClose }: Props) {
  const [title, setTitle] = useState(card.title);
  const [note, setNote] = useState('');
  const editable = onAction !== undefined;
  const deleted = view.deleted.some((c) => c.id === card.id);
  const columnIndex = view.columns.findIndex((c) => c.cards.some((x) => x.id === card.id));

  return (
    <div className="detail" role="group" aria-label={`Card ${card.ref}`}>
      <div className="detail-head">
        <span className="ref mono">{card.ref}</span>
        {deleted && <span className="muted">deleted</span>}
        <span className="spacer" />
        <button className="btn small" onClick={onClose}>
          Close
        </button>
      </div>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim() && title !== card.title) onAction?.({ type: 'set', card: card.id, field: 'title', value: title.trim() });
        }}
      >
        <label className="grow">
          <span className="field-label">Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} disabled={!editable} />
        </label>
        <button className="btn" disabled={!editable || title === card.title}>
          Save
        </button>
      </form>
      <div className="row">
        <label>
          <span className="field-label">Type</span>
          <select value={card.type} disabled={!editable} onChange={(e) => onAction?.({ type: 'set', card: card.id, field: 'type', value: e.target.value })}>
            {TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">Points</span>
          <select
            value={card.points ?? ''}
            disabled={!editable}
            onChange={(e) => onAction?.({ type: 'set', card: card.id, field: 'points', value: e.target.value === '' ? null : Number(e.target.value) })}
          >
            <option value="">none</option>
            {[1, 2, 3, 5, 8, 13].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        {!deleted && (
          <label>
            <span className="field-label">Move to</span>
            <select
              value={view.columns[columnIndex]?.id}
              disabled={!editable}
              onChange={(e) => onAction?.({ type: 'move', card: card.id, column: e.target.value, index: Number.MAX_SAFE_INTEGER })}
            >
              {view.columns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <fieldset className="labels" disabled={!editable}>
        <legend className="field-label">Labels</legend>
        {LABELS.map((label) => {
          const on = card.labels.includes(label);
          return (
            <label key={label} className="check">
              <input type="checkbox" checked={on} onChange={() => onAction?.({ type: on ? 'label-' : 'label+', card: card.id, label })} /> {label}
            </label>
          );
        })}
      </fieldset>
      <div>
        <span className="field-label">Comments</span>
        <ol className="comments">
          {card.comments.map((c) => (
            <li key={c.op}>
              <span className="mono muted">{c.replica}</span> {c.text}
            </li>
          ))}
        </ol>
        {editable && (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              if (note.trim()) onAction({ type: 'comment', card: card.id, text: note.trim() });
              setNote('');
            }}
          >
            <input className="grow" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a comment" aria-label="Comment" />
            <button className="btn">Comment</button>
          </form>
        )}
      </div>
      {editable && (
        <div className="row">
          {deleted ? (
            <button className="btn" onClick={() => onAction({ type: 'restore', card: card.id })}>
              Restore card
            </button>
          ) : (
            <button
              className="btn"
              onClick={() => {
                onAction({ type: 'delete', card: card.id });
                onClose();
              }}
            >
              Delete card
            </button>
          )}
        </div>
      )}
    </div>
  );
}

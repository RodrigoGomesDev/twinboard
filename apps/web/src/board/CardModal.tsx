import type { BoardView, CardView } from '@twinboard/crdt';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { useLang } from '../i18n.ts';
import { MEMBERS, member } from '../members.ts';
import { Avatar } from '../ui.tsx';
import type { BoardAction } from './actions.ts';
import { labelColor, LABELS, TYPES, typeOf } from './colors.ts';
import { TypeTile } from './TypeTile.tsx';

const POINTS = [1, 2, 3, 5, 8, 13];

interface Props {
  readonly card: CardView;
  readonly view: BoardView;
  readonly where?: string | undefined;
  readonly onAction?: ((action: BoardAction) => void) | undefined;
  readonly onClose: () => void;
  /** Who wrote a comment, from the replica that made it: "You", "Laptop", "Phone". */
  readonly authorName: (replica: string) => string;
}

/** Text being typed over a value that another screen may change: follows the value until the person edits it. */
function useDraft(value: string) {
  const [base, setBase] = useState(value);
  const [draft, setDraft] = useState(value);
  if (base !== value) {
    setBase(value);
    if (draft === base) setDraft(value);
  }
  return [draft, setDraft] as const;
}

/** The card editor, a dialog over the board like Trello's card back. Every change is one op, applied right away. */
export function CardModal({ card, view, where, onAction, onClose, authorName }: Props) {
  const { t } = useLang();
  const [title, setTitle] = useDraft(card.title);
  const [description, setDescription] = useDraft(card.description);
  const [note, setNote] = useState('');
  const dialog = useRef<HTMLDivElement>(null);
  const editable = onAction !== undefined;
  const deleted = view.deleted.some((c) => c.id === card.id);
  const column = view.columns.find((c) => c.cards.some((x) => x.id === card.id));
  const set = (field: 'title' | 'points' | 'type' | 'assignee' | 'description', value: string | number | null) => onAction?.({ type: 'set', card: card.id, field, value });

  // Once per opened card: a change arriving from another screen must not move the focus while someone types.
  const close = useEffectEvent(onClose);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, []);

  const saveTitle = () => {
    const next = title.trim();
    if (next && title !== card.title && next !== card.title) set('title', next);
  };
  const saveDescription = () => {
    if (description !== card.description) set('description', description);
  };

  // Blur is not enough: a dialog being removed (Escape, a click outside, Back) or a page being left never fires it.
  const flush = useEffectEvent(() => {
    saveTitle();
    saveDescription();
  });
  // A layout effect, so it runs before BoardPage closes the session.
  useLayoutEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush();
    const onLeave = () => flush();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onLeave);
      flush();
    };
  }, []);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} className="modal" role="dialog" aria-modal="true" aria-label={`${card.ref} ${card.title}`} tabIndex={-1}>
        <div className={`modal-band type-${typeOf(card.type)}`} />
        <button type="button" className="modal-close" onClick={onClose} aria-label={t.card.close}>
          ×
        </button>
        <header className="modal-head">
          <input
            className="modal-title"
            maxLength={500}
            value={title}
            disabled={!editable}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              saveTitle();
              if (!title.trim()) setTitle(card.title);
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            aria-label={t.card.title}
          />
          <p className="modal-sub">
            <span className="ref">
              <TypeTile type={card.type} /> {card.ref}
            </span>
            {deleted ? ` · ${t.card.deleted}` : column ? ` · ${t.card.inList(column.title)}` : ''}
            {where ? ` · ${t.card.on(where)}` : ''}
          </p>
        </header>

        <div className="modal-grid">
          <div className="modal-main">
            <section className="field-row">
              <div>
                <h4>{t.card.members}</h4>
                <div className="members">
                  {MEMBERS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`member-pick${card.assignee === m.id ? ' on' : ''}`}
                      disabled={!editable}
                      onClick={() => set('assignee', card.assignee === m.id ? '' : m.id)}
                      aria-pressed={card.assignee === m.id}
                      title={card.assignee === m.id ? t.card.unassign(m.name) : t.card.assign(m.name)}
                    >
                      <Avatar id={m.id} size={30} />
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <h4>{t.card.labels}</h4>
                <div className="label-picks">
                  {[...new Set([...LABELS, ...card.labels])].map((label) => {
                    const on = card.labels.includes(label);
                    return (
                      <button
                        key={label}
                        type="button"
                        className={`chip label-pick c-${labelColor(label)}${on ? ' on' : ''}`}
                        disabled={!editable}
                        aria-pressed={on}
                        onClick={() => onAction?.({ type: on ? 'label-' : 'label+', card: card.id, label })}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            <section>
              <h4>{t.card.description}</h4>
              <textarea
                className="description"
                maxLength={8000}
                value={description}
                disabled={!editable}
                rows={4}
                placeholder={t.card.descriptionPlaceholder}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={saveDescription}
                aria-label={t.card.description}
              />
            </section>

            <section>
              <h4>{t.card.activity}</h4>
              {editable && (
                <form
                  className="comment-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (note.trim()) onAction({ type: 'comment', card: card.id, text: note.trim() });
                    setNote('');
                  }}
                >
                  <input value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder={t.card.commentPlaceholder} aria-label={t.card.comment} />
                  <button className="btn blue" disabled={!note.trim()}>
                    {t.card.save}
                  </button>
                </form>
              )}
              <ol className="comments">
                {[...card.comments].reverse().map((c) => (
                  <li key={c.op}>
                    <span className="comment-who">{authorName(c.replica)}</span>
                    <span className="comment-text">{c.text}</span>
                  </li>
                ))}
                {card.comments.length === 0 && <li className="muted">{t.card.noComments}</li>}
              </ol>
            </section>
          </div>

          <aside className="modal-side">
            <label>
              <h4>{t.card.list}</h4>
              <select
                value={column?.id ?? ''}
                disabled={!editable || deleted}
                onChange={(e) => onAction?.({ type: 'move', card: card.id, column: e.target.value, index: Number.MAX_SAFE_INTEGER })}
              >
                {deleted && <option value="">{t.card.deletedOption}</option>}
                {view.columns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <h4>{t.card.type}</h4>
              <select value={card.type} disabled={!editable} onChange={(e) => set('type', e.target.value)}>
                {TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t.card.types[type] ?? type}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <h4>{t.card.points}</h4>
              <select value={card.points ?? ''} disabled={!editable} onChange={(e) => set('points', e.target.value === '' ? null : Number(e.target.value))}>
                <option value="">{t.card.none}</option>
                {POINTS.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            {card.assignee && <p className="muted small">{t.card.assignedTo(member(card.assignee)!.name)}</p>}
            {editable &&
              (deleted ? (
                <button type="button" className="btn wide" onClick={() => onAction({ type: 'restore', card: card.id })}>
                  {t.card.restore}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn wide danger"
                  onClick={() => {
                    onAction({ type: 'delete', card: card.id });
                    onClose();
                  }}
                >
                  {t.card.delete}
                </button>
              ))}
          </aside>
        </div>
      </div>
    </div>
  );
}

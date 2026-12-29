import type { FileProblem, Op } from '@twinboard/crdt';
import qrcode from 'qrcode-generator';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useLang } from '../i18n.ts';

function Qr({ text }: { text: string }) {
  const { path, size } = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(text);
    code.make();
    const n = code.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { path: d, size: n };
  }, [text]);
  return (
    <div className="qr">
      <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label="QR code">
        <path d={path} fill="#101820" />
      </svg>
    </div>
  );
}

/** What came of a picked file: merged into this board, refused, or a board of its own. */
export type FileOutcome =
  | { readonly kind: 'merged'; readonly added: number }
  | { readonly kind: 'refused'; readonly problem: FileProblem | 'tooBigOnline' }
  | { readonly kind: 'other'; readonly title: string; readonly ops: readonly Op[] };

interface Props {
  /** The board's link, or null while it lives only in this browser. */
  readonly url: string | null;
  readonly onCreate: () => Promise<'tooLong' | void>;
  readonly onSave: () => void;
  readonly onMerge: (file: File) => Promise<FileOutcome>;
  readonly onOpenOther: (ops: readonly Op[]) => Promise<void>;
  readonly onClose: () => void;
}

/** Puts the board online, then shows the link as a QR code for a phone camera. */
export function ShareDialog({ url, onCreate, onSave, onMerge, onOpenOther, onClose }: Props) {
  const { t } = useLang();
  const [busy, setBusy] = useState(false);
  const [tooLong, setTooLong] = useState(false);
  const [copied, setCopied] = useState(false);
  const [outcome, setOutcome] = useState<FileOutcome | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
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

  async function copy() {
    try {
      await navigator.clipboard.writeText(url!);
      setCopied(true);
    } catch {
      field.current?.select();
    }
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setOutcome(null);
    setOutcome(await onMerge(file));
  }

  function outcomeText(o: FileOutcome): string {
    if (o.kind === 'refused') return t.share[o.problem];
    if (o.kind === 'other') return t.share.otherBoard(o.title);
    return o.added ? t.share.merged(o.added) : t.share.nothingNew;
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} className="modal share" role="dialog" aria-modal="true" aria-label={t.share.title} tabIndex={-1}>
        <button type="button" className="modal-close" onClick={onClose} aria-label={t.share.close}>
          ×
        </button>
        <div className="share-body">
          <h2>{url ? t.share.scan : t.share.title}</h2>
          {url ? (
            <>
              <Qr text={url} />
              <p>{t.share.ready}</p>
              <span className="share-link">
                <input ref={field} readOnly value={url} aria-label={t.share.link} onFocus={(e) => e.target.select()} />
                <button type="button" className="btn blue" onClick={() => void copy()}>
                  {copied ? t.share.copied : t.share.copy}
                </button>
              </span>
            </>
          ) : (
            <p>{t.share.intro}</p>
          )}
          <p className="warn">{t.share.warn}</p>
          {!url && (
            <button
              type="button"
              className="btn blue"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void onCreate()
                  .then((problem) => setTooLong(problem === 'tooLong'))
                  .finally(() => setBusy(false));
              }}
            >
              {busy ? t.share.creating : t.share.create}
            </button>
          )}
          {tooLong && <p role="alert">{t.share.tooLong}</p>}
          <section className="share-file" aria-labelledby="share-file-title">
            <h3 id="share-file-title">{t.share.fileTitle}</h3>
            <p>{t.share.fileIntro}</p>
            <span className="share-file-actions">
              <button type="button" className="btn" onClick={onSave}>
                {t.share.save}
              </button>
              <button type="button" className="btn" onClick={() => picker.current?.click()}>
                {t.share.merge}
              </button>
            </span>
            <input
              ref={picker}
              type="file"
              accept=".twinboard"
              hidden
              data-testid="board-file"
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                // Picking the same file again must count as a new pick.
                e.target.value = '';
              }}
            />
            <p role="status">{outcome && outcomeText(outcome)}</p>
            {outcome?.kind === 'other' && (
              <button type="button" className="btn blue" onClick={() => void onOpenOther(outcome.ops)}>
                {t.share.openOther}
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

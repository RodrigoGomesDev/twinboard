import { compareHlc } from './hlc.ts';
import type { Op } from './op.ts';
import { isOp, MAX_SHARED_OPS } from './wire.ts';

/**
 * A board as a file: a header line, then one op per line, all JSON. It is one more transport for the same ops the
 * relay carries, so merging a file is receiving them: in any order, any number of times.
 */
export const FILE_VERSION = 1;
export const MAX_FILE_OPS = 20_000;

export interface FileHeader {
  /** The id the board had where it was saved. */
  readonly board: string;
  readonly title: string;
  /** ISO date and time. */
  readonly exportedAt: string;
}

export interface BoardFile extends FileHeader {
  readonly ops: readonly Op[];
}

export type FileProblem = 'notBoardFile' | 'newerVersion' | 'damaged' | 'tooBig';

export type ReadResult = { readonly ok: true; readonly file: BoardFile } | { readonly ok: false; readonly problem: FileProblem };

export function writeBoardFile({ board, title, exportedAt }: FileHeader, ops: readonly Op[]): string {
  const header = { format: 'twinboard', version: FILE_VERSION, board, title, exportedAt };
  const sorted = [...ops].sort((a, b) => compareHlc(a.hlc, b.hlc));
  return [header, ...sorted].map((line) => `${JSON.stringify(line)}\n`).join('');
}

function json(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

/** Reads a file from outside. One bad line rejects it all: half a board is worse than a clear message. */
export function readBoardFile(text: string): ReadResult {
  const [first = '', ...rest] = text.split('\n').filter((line) => line.trim() !== '');
  const header = json(first) as Partial<Record<string, unknown>> | null | undefined;
  if (header?.format !== 'twinboard') return { ok: false, problem: 'notBoardFile' };
  if (header.version !== FILE_VERSION) return { ok: false, problem: 'newerVersion' };
  const { board, title, exportedAt } = header;
  if (typeof board !== 'string' || typeof title !== 'string' || typeof exportedAt !== 'string') return { ok: false, problem: 'damaged' };
  if (rest.length > MAX_FILE_OPS) return { ok: false, problem: 'tooBig' };
  const ops = rest.map(json);
  if (ops.length === 0 || !ops.every(isOp)) return { ok: false, problem: 'damaged' };
  return { ok: true, file: { board, title, exportedAt, ops } };
}

/**
 * Whether two op sets are copies of one board. Board ids cannot tell: every browser calls its first board the same,
 * and each made its own. Copies of one board have operations in common.
 */
export function sharesHistory(ours: readonly Op[], theirs: readonly Op[]): boolean {
  const ids = new Set(ours.map((op) => op.id));
  return theirs.some((op) => ids.has(op.id));
}

/** Whether a shared board still holds every operation after it takes `theirs` too. */
export function fitsShared(ours: readonly Op[], theirs: readonly Op[]): boolean {
  return new Set([...ours, ...theirs].map((op) => op.id)).size <= MAX_SHARED_OPS;
}

/**
 * The local id for a board opened from a file, named after the copy that created it, so every later file of the
 * same board lands in the same place.
 */
export function fileBoardId(ops: readonly Op[]): string {
  const sorted = [...ops].sort((a, b) => compareHlc(a.hlc, b.hlc));
  const origin = sorted.find((op) => op.entity === 'board' && op.kind === 'create') ?? sorted[0];
  if (!origin) throw new Error('a board file has at least one operation');
  return `f-${origin.replica}`;
}

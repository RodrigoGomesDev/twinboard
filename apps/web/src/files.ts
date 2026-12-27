import { writeBoardFile } from '@twinboard/crdt';
import type { FileHeader, Op } from '@twinboard/crdt';

/** `release-2-4-2026-01-02.twinboard`: the title without accents or punctuation, and the day it was saved. */
export function boardFileName(title: string, exportedAt: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-|-$/g, '');
  return `${slug || 'board'}-${exportedAt.slice(0, 10)}.twinboard`;
}

export function downloadBoard(header: FileHeader, ops: readonly Op[]): void {
  const url = URL.createObjectURL(new Blob([writeBoardFile(header, ops)], { type: 'application/jsonl' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = boardFileName(header.title, header.exportedAt);
  a.click();
  URL.revokeObjectURL(url);
}

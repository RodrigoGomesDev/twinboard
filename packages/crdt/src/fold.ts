import { compareHlc, hlcGreater } from './hlc.ts';
import type { Hlc } from './hlc.ts';
import { registerOf } from './op.ts';
import type { EntityKind, Op } from './op.ts';
import { sha256Hex } from './sha256.ts';

/** A register's current value and the op that wrote it. */
export interface Register {
  readonly value: unknown;
  readonly hlc: Hlc;
  readonly op: string;
}

export interface Comment {
  readonly op: string;
  readonly replica: string;
  readonly hlc: Hlc;
  readonly text: string;
}

export interface Entity {
  readonly id: string;
  readonly kind: EntityKind;
  readonly fields: Readonly<Record<string, unknown>>;
  /** Observed-remove set: a label is present while at least one of its adds has not been observed by a remove. */
  readonly labels: readonly string[];
  /** Grow-only list ordered by HLC. */
  readonly comments: readonly Comment[];
}

/** tag+ value. The op id is the unique tag of this add. */
export interface TagAdd {
  readonly label: string;
}

/** tag- value: removes only the adds (tags) this replica had seen for the label. */
export interface TagRemove {
  readonly label: string;
  readonly tags: readonly string[];
}

export interface BoardState {
  readonly entities: Readonly<Record<string, Entity>>;
}

interface Building {
  kind: EntityKind;
  created: boolean;
  registers: Map<string, Register>;
  /** add tag (op id) -> label */
  adds: Map<string, string>;
  removed: Set<string>;
  comments: Comment[];
}

function write(registers: Map<string, Register>, field: string, value: unknown, op: Op): void {
  const current = registers.get(field);
  // Field register, last writer wins: the highest HLC wins, whatever order the ops arrived in.
  if (!current || hlcGreater(op.hlc, current.hlc)) registers.set(field, { value, hlc: op.hlc, op: op.id });
}

/** The add tags currently visible for a label on an entity: what a remove must list to remove it. */
export function liveTags(ops: Iterable<Op>, target: string, label: string): string[] {
  const adds: string[] = [];
  const removed = new Set<string>();
  for (const op of ops) {
    if (op.target !== target) continue;
    if (op.kind === 'tag+' && (op.value as TagAdd).label === label) adds.push(op.id);
    if (op.kind === 'tag-') for (const tag of (op.value as TagRemove).tags) removed.add(tag);
  }
  return [...new Set(adds)].filter((tag) => !removed.has(tag)).sort();
}

/**
 * The whole state as a pure function of a set of ops. The result does not depend on the order of `ops` or on
 * duplicates in it, which is what makes two replicas holding the same ops end in the same state.
 */
export function fold(ops: Iterable<Op>): BoardState {
  const building = new Map<string, Building>();
  const seen = new Set<string>();

  for (const op of ops) {
    if (seen.has(op.id)) continue;
    seen.add(op.id);
    let entity = building.get(op.target);
    if (!entity) {
      entity = { kind: op.entity, created: false, registers: new Map(), adds: new Map(), removed: new Set(), comments: [] };
      building.set(op.target, entity);
    }
    if (op.kind === 'create') {
      entity.created = true;
      const initial = (op.value ?? {}) as Record<string, unknown>;
      for (const [field, value] of Object.entries(initial)) write(entity.registers, field, value, op);
      continue;
    }
    if (op.kind === 'tag+') {
      entity.adds.set(op.id, (op.value as TagAdd).label);
      continue;
    }
    if (op.kind === 'tag-') {
      for (const tag of (op.value as TagRemove).tags) entity.removed.add(tag);
      continue;
    }
    if (op.kind === 'append') {
      entity.comments.push({ op: op.id, replica: op.replica, hlc: op.hlc, text: String(op.value) });
      continue;
    }
    const register = registerOf(op);
    if (register) write(entity.registers, register, op.value, op);
  }

  const entities: Record<string, Entity> = {};
  for (const id of [...building.keys()].sort()) {
    const b = building.get(id)!;
    if (!b.created) continue;
    const fields: Record<string, unknown> = {};
    for (const name of [...b.registers.keys()].sort()) fields[name] = b.registers.get(name)!.value;
    const labels = new Set<string>();
    for (const [tag, label] of b.adds) if (!b.removed.has(tag)) labels.add(label);
    const comments = [...b.comments].sort((x, y) => compareHlc(x.hlc, y.hlc));
    entities[id] = { id, kind: b.kind, fields, labels: [...labels].sort(), comments };
  }
  return { entities };
}

/** JSON with object keys sorted at every level, so equal states always serialize to equal strings. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => record[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`).join(',')}}`;
}

/** SHA-256 of the canonical JSON of a state. Two replicas show the same hash exactly when their states are equal. */
export function stateHash(state: BoardState): string {
  return sha256Hex(canonicalJson(state));
}

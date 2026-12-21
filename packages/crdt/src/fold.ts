import { hlcGreater } from './hlc.ts';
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

export interface Entity {
  readonly id: string;
  readonly kind: EntityKind;
  readonly fields: Readonly<Record<string, unknown>>;
}

export interface BoardState {
  readonly entities: Readonly<Record<string, Entity>>;
}

interface Building {
  kind: EntityKind;
  created: boolean;
  registers: Map<string, Register>;
}

function write(registers: Map<string, Register>, field: string, value: unknown, op: Op): void {
  const current = registers.get(field);
  // Field register, last writer wins: the highest HLC wins, whatever order the ops arrived in.
  if (!current || hlcGreater(op.hlc, current.hlc)) registers.set(field, { value, hlc: op.hlc, op: op.id });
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
      entity = { kind: op.entity, created: false, registers: new Map() };
      building.set(op.target, entity);
    }
    if (op.kind === 'create') {
      entity.created = true;
      const initial = (op.value ?? {}) as Record<string, unknown>;
      for (const [field, value] of Object.entries(initial)) write(entity.registers, field, value, op);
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
    entities[id] = { id, kind: b.kind, fields };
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

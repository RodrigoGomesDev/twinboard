import { boardView } from '@twinboard/crdt';
import { describe, expect, it } from 'vitest';
import { describeOp } from './describe.ts';
import { edit, frame, goOffline, initialDesk, isConverged, reconnect, stepTo } from './model.ts';

describe('merge desk model', () => {
  it('opens diverged, with ops pending on both sides', () => {
    const f = frame(initialDesk());
    expect(f.hashA).not.toBe(f.hashB);
    expect(f.pendingToA).toBe(5);
    expect(f.pendingToB).toBe(5);
    expect(f.current).toBeNull();
  });

  it('reconnects, steps forward and back, and converges', () => {
    let desk = reconnect(initialDesk());
    expect(desk.plan).toHaveLength(10);
    desk = stepTo(desk, 4);
    expect(frame(desk).current!.op.kind).toBe('move');
    expect(frame(desk).pendingToA + frame(desk).pendingToB).toBe(6);
    desk = stepTo(desk, 99);
    expect(isConverged(desk)).toBe(true);
    const f = frame(desk);
    expect(f.hashA).toBe(f.hashB);
    expect(frame(stepTo(desk, 0)).hashA).toBe(frame(initialDesk()).hashA);
  });

  it('edits only while apart, and can drift apart again after converging', () => {
    let desk = initialDesk();
    const view = boardView(frame(desk).a);
    desk = edit(desk, 'A', view, { type: 'set', card: 'tb7', field: 'points', value: 8 }, () => Date.UTC(2026, 11, 21, 15));
    expect(desk.a).toHaveLength(initialDesk().a.length + 1);
    desk = stepTo(reconnect(desk), 99);
    expect(edit(desk, 'B', view, { type: 'delete', card: 'tb7' })).toBe(desk);
    desk = goOffline(desk);
    expect(desk.phase).toBe('apart');
    expect(frame(desk).hashA).toBe(frame(desk).hashB);
    expect(boardView(frame(desk).b).columns[0]!.cards.find((c) => c.id === 'tb7')!.points).toBe(8);
  });

  it('names ops in words', () => {
    const desk = reconnect(initialDesk());
    const known = frame(stepTo(desk, 99)).a;
    expect(desk.plan.map((t) => describeOp(t.op, known))).toEqual([
      'set TB-14 title to "Export board as CSV"',
      'set TB-14 title to "Export board as CSV and JSON"',
      'delete TB-9',
      'move TB-12 to Doing',
      'move TB-12 to Review',
      'remove label "blocked" from TB-15',
      'add label "blocked" to TB-15',
      'comment on TB-9: "Repro on Android too, same redirect loop"',
      'set TB-11 points to 3',
      'create TB-17 "Card count per column" in To do',
    ]);
  });
});

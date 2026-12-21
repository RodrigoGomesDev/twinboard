import { fold, planReconnect, seededScenario } from '@twinboard/crdt';
import { describe, expect, it } from 'vitest';
import { gap, humanOp, humanWhy } from './human.ts';

const s = seededScenario();
const device = (r: string) => (s.names(r) === 'A' ? 'Laptop' : 'Phone');
const plan = planReconnect(s.a, s.b, s.names);
const known = fold([...s.a, ...s.b]);

describe('plain sentences for the two-device view', () => {
  it('names every change of the scenario without jargon', () => {
    const lines = plan.map((t) => humanOp(t.op, known));
    expect(lines).toContain('renamed TB-14 to "Export board as CSV and JSON"');
    expect(lines).toContain('moved TB-12 to Review');
    expect(lines).toContain('deleted TB-9');
    expect(lines).toContain('added the label "blocked" to TB-15');
    expect(lines).toContain('set TB-11 to 3 points');
    expect(lines).toContain('added TB-17 "Card count per column" to To do');
    for (const line of lines) expect(line).not.toMatch(/register|replica|hlc|lww/i);
  });

  it('explains each conflict from the side of the change that arrived', () => {
    const move = plan.find((t) => t.op.kind === 'move' && t.from === 'B')!;
    expect(humanWhy(move, device)).toBe('Laptop had moved it 1.1\u00a0s earlier. A card has one place: the later move wins, and the card is never duplicated.');
    const title = plan.find((t) => t.op.kind === 'set' && t.op.field === 'title' && t.from === 'A')!;
    expect(humanWhy(title, device)).toBe('Phone changed it 5.3\u00a0s later. The newest edit wins, so this one is overwritten.');
    const remove = plan.find((t) => t.op.kind === 'tag-')!;
    expect(humanWhy(remove, device)).toBe('Laptop added "blocked" at the same time. Adding wins, so the label stays.');
    const comment = plan.find((t) => t.op.kind === 'append')!;
    expect(humanWhy(comment, device)).toMatch(/^The card was deleted on Phone\. Deleting wins; this comment is kept/);
    expect(humanWhy(plan.find((t) => t.outcome === 'clean')!, device)).toBeNull();
  });

  it('formats the time between two edits', () => {
    const [x, y] = [s.a.at(-1)!, s.b.at(-1)!];
    expect(gap(x, y)).toMatch(/^\d+(\.\d)?\u00a0(s|min)$/);
  });

  it('says the same in Portuguese', () => {
    const devicePt = (r: string) => (s.names(r) === 'A' ? 'Notebook' : 'Celular');
    const lines = plan.map((t) => humanOp(t.op, known, 'pt'));
    expect(lines).toContain('renomeou TB-14 para "Export board as CSV and JSON"');
    expect(lines).toContain('moveu TB-12 para Review');
    expect(lines).toContain('excluiu TB-9');
    const move = plan.find((t) => t.op.kind === 'move' && t.from === 'B')!;
    expect(humanWhy(move, devicePt, 'pt')).toBe('O Notebook tinha movido 1,1\u00a0s antes. Um card fica em um lugar só: o movimento mais recente vence, e o card nunca é duplicado.');
  });
});


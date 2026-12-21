import type { BoardState, Op, Position, Side, TagAdd, Transfer } from '@twinboard/crdt';
import { DICTS } from '../i18n.ts';
import type { Lang } from '../i18n.ts';
import { member } from '../members.ts';

/** The two copies of the board, as the two-device view names them. */
export const DEVICES: Record<Side, string> = DICTS.en.devices;

/** Keeps a number and its unit on one line. */
const NBSP = '\u00a0';

const text = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : JSON.stringify(v));

const OPS = {
  en: {
    aCard: 'a card',
    anotherList: 'another list',
    addedCard: (ref: string, title: string, list: string) => `added ${ref} "${title}" to ${list}`,
    addedList: (title: string) => `added the list "${title}"`,
    createdBoard: 'created the board',
    renamed: (ref: string, v: string) => `renamed ${ref} to "${v}"`,
    clearedPoints: (ref: string) => `cleared the points of ${ref}`,
    setPoints: (ref: string, v: string) => `set ${ref} to ${v} points`,
    setType: (ref: string, v: string) => `made ${ref} a ${v}`,
    assigned: (ref: string, name: string) => `assigned ${ref} to ${name}`,
    unassigned: (ref: string) => `unassigned ${ref}`,
    described: (ref: string) => `edited the description of ${ref}`,
    changed: (field: string, ref: string) => `changed ${field} on ${ref}`,
    moved: (ref: string, list: string) => `moved ${ref} to ${list}`,
    deleted: (ref: string) => `deleted ${ref}`,
    restored: (ref: string) => `restored ${ref}`,
    labelAdded: (label: string, ref: string) => `added the label "${label}" to ${ref}`,
    labelRemoved: (label: string, ref: string) => `removed the label "${label}" from ${ref}`,
    commented: (ref: string, v: string) => `commented on ${ref}: "${v}"`,
  },
  pt: {
    aCard: 'um card',
    anotherList: 'outra lista',
    addedCard: (ref: string, title: string, list: string) => `adicionou ${ref} "${title}" em ${list}`,
    addedList: (title: string) => `adicionou a lista "${title}"`,
    createdBoard: 'criou o quadro',
    renamed: (ref: string, v: string) => `renomeou ${ref} para "${v}"`,
    clearedPoints: (ref: string) => `tirou os pontos de ${ref}`,
    setPoints: (ref: string, v: string) => `marcou ${ref} com ${v} pontos`,
    setType: (ref: string, v: string) => `mudou o tipo de ${ref} para ${v}`,
    assigned: (ref: string, name: string) => `atribuiu ${ref} a ${name}`,
    unassigned: (ref: string) => `tirou o responsável de ${ref}`,
    described: (ref: string) => `editou a descrição de ${ref}`,
    changed: (field: string, ref: string) => `alterou ${field} em ${ref}`,
    moved: (ref: string, list: string) => `moveu ${ref} para ${list}`,
    deleted: (ref: string) => `excluiu ${ref}`,
    restored: (ref: string) => `restaurou ${ref}`,
    labelAdded: (label: string, ref: string) => `adicionou a etiqueta "${label}" a ${ref}`,
    labelRemoved: (label: string, ref: string) => `removeu a etiqueta "${label}" de ${ref}`,
    commented: (ref: string, v: string) => `comentou em ${ref}: "${v}"`,
  },
};

/** Plain sentences for the two-device view: "renamed TB-14 to ...", not "set TB-14 title". */
export function humanOp(op: Op, known: BoardState, lang: Lang = 'en'): string {
  const w = OPS[lang];
  const entity = known.entities[op.target];
  const ref = typeof entity?.fields.ref === 'string' ? entity.fields.ref : w.aCard;
  const list = (id: string) => {
    const title = known.entities[id]?.fields.title;
    return typeof title === 'string' ? title : w.anotherList;
  };
  switch (op.kind) {
    case 'create': {
      const v = op.value as { title?: string; position?: Position };
      if (op.entity === 'card') return w.addedCard(ref, v.title ?? '', list(v.position?.column ?? ''));
      if (op.entity === 'column') return w.addedList(v.title ?? '');
      return w.createdBoard;
    }
    case 'set':
      switch (op.field) {
        case 'title':
          return w.renamed(ref, text(op.value));
        case 'points':
          return op.value === null ? w.clearedPoints(ref) : w.setPoints(ref, text(op.value));
        case 'type':
          return w.setType(ref, DICTS[lang].card.types[text(op.value)] ?? text(op.value));
        case 'assignee':
          return op.value ? w.assigned(ref, member(text(op.value))!.name) : w.unassigned(ref);
        case 'description':
          return w.described(ref);
        default:
          return w.changed(op.field ?? '?', ref);
      }
    case 'move':
      return w.moved(ref, list((op.value as Position).column));
    case 'delete':
      return w.deleted(ref);
    case 'restore':
      return w.restored(ref);
    case 'tag+':
      return w.labelAdded((op.value as TagAdd).label, ref);
    case 'tag-':
      return w.labelRemoved((op.value as TagAdd).label, ref);
    case 'append':
      return w.commented(ref, text(op.value));
  }
}

/** "1.1 s", "15 s", "2 min" ("1,1 s" in Portuguese): how far apart two edits were. */
export function gap(a: Op, b: Op, lang: Lang = 'en'): string {
  const ms = Math.abs(a.hlc.ms - b.hlc.ms);
  if (ms < 10_000) {
    const s = String(Math.round(ms / 100) / 10);
    return `${lang === 'pt' ? s.replace('.', ',') : s}${NBSP}s`;
  }
  if (ms < 60_000) return `${Math.round(ms / 1000)}${NBSP}s`;
  return `${Math.round(ms / 60_000)}${NBSP}min`;
}

/**
 * Why a change that just arrived was kept or overwritten, in one or two sentences. Null for a change that met no
 * conflict. `device` names a replica id ("Laptop", "Phone").
 */
export function humanWhy(t: Transfer, device: (replica: string) => string, lang: Lang = 'en'): string | null {
  const reason = t.reasons[0];
  if (!reason) return null;
  const { winner, loser } = reason;
  const won = t.outcome === 'won';
  const winnerName = device(winner.replica);
  const loserName = device(loser.replica);
  const when = gap(winner, loser, lang);
  const pt = lang === 'pt';
  switch (reason.rule) {
    case 'field-lww':
      if (pt)
        return won
          ? `O ${loserName} tinha mudado ${when} antes. A edição mais recente vence, então esta fica.`
          : `O ${winnerName} mudou ${when} depois. A edição mais recente vence, então esta é sobrescrita.`;
      return won
        ? `${loserName} had changed it ${when} earlier. The newest edit wins, so this one is kept.`
        : `${winnerName} changed it ${when} later. The newest edit wins, so this one is overwritten.`;
    case 'position-lww':
      if (pt)
        return won
          ? `O ${loserName} tinha movido ${when} antes. Um card fica em um lugar só: o movimento mais recente vence, e o card nunca é duplicado.`
          : `O ${winnerName} moveu ${when} depois. Um card fica em um lugar só: o movimento mais recente vence, e o card nunca é duplicado.`;
      return won
        ? `${loserName} had moved it ${when} earlier. A card has one place: the later move wins, and the card is never duplicated.`
        : `${winnerName} moved it ${when} later. A card has one place: the later move wins, and the card is never duplicated.`;
    case 'tombstone-lww':
      if (pt) return won ? 'Excluído e restaurado ao mesmo tempo: vale o mais recente dos dois, que é este.' : `Excluído e restaurado ao mesmo tempo: vale o mais recente, no ${winnerName}.`;
      return won ? 'Deleted and restored at the same time: the later of the two wins, and that is this one.' : `Deleted and restored at the same time: the later one, on ${winnerName}, wins.`;
    case 'add-wins': {
      const label = (winner.value as TagAdd).label;
      if (pt)
        return won
          ? `O ${loserName} removeu "${label}" sem ter visto esta adição. Adicionar vence, então a etiqueta fica.`
          : `O ${winnerName} adicionou "${label}" ao mesmo tempo. Adicionar vence, então a etiqueta fica.`;
      return won
        ? `${loserName} removed "${label}" without having seen this add. Adding wins, so the label stays.`
        : `${winnerName} added "${label}" at the same time. Adding wins, so the label stays.`;
    }
    case 'delete-wins': {
      const comment = loser.kind === 'append';
      if (pt) {
        const [a, the, this_] = comment ? ['um comentário', 'o comentário', 'este comentário'] : ['uma edição', 'a edição', 'esta edição'];
        return won
          ? `O ${loserName} tinha feito ${a} no card nesse meio-tempo. Excluir vence, e ${the} fica no histórico: restaurar o card traz de volta.`
          : `O card foi excluído no ${winnerName}. Excluir vence; ${this_} fica no histórico e volta se o card for restaurado.`;
      }
      const what = comment ? 'comment' : 'edit';
      return won
        ? `${loserName} had made a ${what} on it meanwhile. Deleting wins, and the ${what} is kept in the history: restoring the card brings it back.`
        : `The card was deleted on ${winnerName}. Deleting wins; this ${what} is kept in the history and comes back if the card is restored.`;
    }
  }
}

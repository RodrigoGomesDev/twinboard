import { createContext, useContext } from 'react';

/**
 * Interface language. Board data (list names, card titles, labels) is what people typed, so it stays as written;
 * only the app's own words change.
 */
export type Lang = 'en' | 'pt';

export const LANGS: readonly Lang[] = ['en', 'pt'];
const KEY = 'twinboard:lang';

export function detectLang(stored: string | null, browser: readonly string[]): Lang {
  if (stored === 'en' || stored === 'pt') return stored;
  return browser.some((l) => l.toLowerCase().startsWith('pt')) ? 'pt' : 'en';
}

export function initialLang(): Lang {
  return detectLang(localStorage.getItem(KEY), navigator.languages ?? [navigator.language]);
}

export function saveLang(lang: Lang): void {
  localStorage.setItem(KEY, lang);
  document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en';
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const en = {
  devices: { A: 'Laptop', B: 'Phone' },
  nav: {
    home: 'twinboard, home',
    main: 'Main',
    board: 'Board',
    two: 'Two devices',
    how: 'How sync works',
    source: 'Source',
    language: 'Language',
    online: 'Saved on this device · works offline',
    offline: 'Offline · your changes are saved here',
  },
  page: {
    dbError: 'Could not open the local database:',
    loading: 'Loading your board...',
    confirmReset: 'Start over? Your changes to this board in this browser will be erased.',
    members: 'Members',
    saved: (n: number) => `${plural(n, 'change', 'changes')} saved in this browser`,
    startOver: 'Start over',
    seeTwo: 'See it on two devices',
    tipLabel: 'Tip',
    tipTitle: 'Try it offline',
    tipText: 'Turn your wifi off and keep editing. Every change is saved in this browser, and a reload brings the board back as you left it.',
    gotIt: 'Got it',
  },
  filter: {
    button: 'Filter',
    onlyMember: (name: string) => `Show cards for ${name}`,
    members: 'Members',
    noMember: 'No member',
    labels: 'Labels',
    noLabels: 'No labels on this board yet.',
    rule: 'Any pick inside a group, and every group. The filter is only on your screen: it does not change the board.',
    matching: (shown: number, of: number) => `${shown} of ${plural(of, 'card', 'cards')}`,
    clear: 'Clear filter',
  },
  board: {
    you: 'You',
    pts: (n: number) => `${n} pts`,
    picked: (ref: string, at: string) => `Picked up ${ref}. ${at}. Arrow keys to move, space to drop, escape to cancel.`,
    dropped: (ref: string, at: string) => `Dropped ${ref} in ${at}.`,
    cancelled: 'Move cancelled.',
    position: (column: string, at: number, of: number) => `${column}, position ${at} of ${of}`,
    shownOf: (shown: number, of: number) => `${shown} of ${plural(of, 'card', 'cards')} match the filter`,
    deleted: 'Deleted cards',
    commentsKept: (n: number) => `${plural(n, 'comment', 'comments')} kept`,
    restore: 'Restore',
    keys: 'Space picks a card up, arrow keys move it, space drops it, escape cancels. Enter opens the card.',
    marks: { won: 'changed', lost: 'kept as is', arrived: 'updated', new: 'new' },
    hasDescription: 'Has a description',
    comments: (n: number) => plural(n, 'comment', 'comments'),
    points: (n: number) => plural(n, 'point', 'points'),
    addCard: '+ Add a card',
    cardPlaceholder: 'Enter a title for this card',
    newCard: 'New card title',
    addCardButton: 'Add card',
    cancel: 'Cancel',
    addList: '+ Add another list',
    listPlaceholder: 'Enter list name',
    newList: 'New list name',
    addListButton: 'Add list',
  },
  card: {
    close: 'Close',
    title: 'Title',
    deleted: 'deleted',
    inList: (list: string) => `in list ${list}`,
    on: (where: string) => `on ${where}`,
    members: 'Members',
    assign: (name: string) => `Assign to ${name}`,
    unassign: (name: string) => `Unassign ${name}`,
    labels: 'Labels',
    description: 'Description',
    descriptionPlaceholder: 'Add a more detailed description...',
    activity: 'Activity',
    commentPlaceholder: 'Write a comment...',
    comment: 'Comment',
    save: 'Save',
    noComments: 'No comments yet.',
    list: 'List',
    deletedOption: '(deleted)',
    type: 'Type',
    types: { bug: 'bug', story: 'story', task: 'task', chore: 'chore' } as Record<string, string>,
    points: 'Points',
    none: 'none',
    assignedTo: (name: string) => `Assigned to ${name}`,
    restore: 'Restore card',
    delete: 'Delete card',
  },
  two: {
    title: 'Same board, two devices',
    hintApart: 'Both went offline and kept editing, some of it on the same cards. You can edit either one too. Then bring them back online.',
    hintDone: 'Every change has crossed. Both devices now show the exact same board.',
    hintSyncing: 'Changes cross one at a time. When two edits clash, a fixed rule settles it, the same way on both devices.',
    controls: 'Sync controls',
    bringOnline: 'Bring both online',
    offlineAgain: 'Go offline again',
    back: 'Back',
    play: 'Play',
    pause: 'Pause',
    next: 'Next',
    speed: 'Speed',
    speeds: ['Slow', 'Normal', 'Fast'],
    startOver: 'Start over',
    netOffline: (n: number) => `offline · ${plural(n, 'change', 'changes')} waiting`,
    netUpToDate: 'online · up to date',
    netSyncing: (n: number) => `syncing · ${n} to receive`,
    boardOn: (device: string) => `Board on the ${device}`,
    feed: 'What happens to each change',
    waiting: (n: number) => `Waiting to sync · ${n}`,
    allSynced: (n: number) => `All ${n} changes synced`,
    syncing: (at: number, of: number) => `Syncing · ${at} of ${of}`,
    hashTitle: (hash: string) => `Both boards have the state hash ${hash}`,
    same: 'Same board on both devices',
    goTo: (n: number) => `Go to change ${n}`,
    clean: (device: string) => `arrived on the ${device}, nothing to settle`,
    kept: 'kept',
    overwritten: 'overwritten',
  },
};

export type Dict = typeof en;

const pt: Dict = {
  devices: { A: 'Notebook', B: 'Celular' },
  nav: {
    home: 'twinboard, início',
    main: 'Principal',
    board: 'Quadro',
    two: 'Dois aparelhos',
    how: 'Como sincroniza',
    source: 'Código',
    language: 'Idioma',
    online: 'Salvo neste aparelho · funciona offline',
    offline: 'Offline · suas mudanças ficam salvas aqui',
  },
  page: {
    dbError: 'Não foi possível abrir o banco local:',
    loading: 'Carregando seu quadro...',
    confirmReset: 'Recomeçar? As suas mudanças neste quadro, neste navegador, serão apagadas.',
    members: 'Membros',
    saved: (n: number) => `${plural(n, 'mudança salva', 'mudanças salvas')} neste navegador`,
    startOver: 'Recomeçar',
    seeTwo: 'Ver em dois aparelhos',
    tipLabel: 'Dica',
    tipTitle: 'Teste offline',
    tipText: 'Desligue o wifi e continue editando. Cada mudança fica salva neste navegador, e ao recarregar o quadro volta do jeito que você deixou.',
    gotIt: 'Entendi',
  },
  filter: {
    button: 'Filtro',
    onlyMember: (name: string) => `Mostrar cards de ${name}`,
    members: 'Membros',
    noMember: 'Sem membro',
    labels: 'Etiquetas',
    noLabels: 'Ainda não há etiquetas neste quadro.',
    rule: 'Qualquer item dentro de um grupo, e todos os grupos. O filtro fica só na sua tela: não muda o quadro.',
    matching: (shown: number, of: number) => `${shown} de ${plural(of, 'card', 'cards')}`,
    clear: 'Limpar filtro',
  },
  board: {
    you: 'Você',
    pts: (n: number) => `${n} pts`,
    picked: (ref: string, at: string) => `${ref} selecionado. ${at}. Setas movem, espaço solta, Esc cancela.`,
    dropped: (ref: string, at: string) => `${ref} solto em ${at}.`,
    cancelled: 'Movimento cancelado.',
    position: (column: string, at: number, of: number) => `${column}, posição ${at} de ${of}`,
    shownOf: (shown: number, of: number) => `${shown} de ${plural(of, 'card', 'cards')} batem com o filtro`,
    deleted: 'Cards excluídos',
    commentsKept: (n: number) => (n === 1 ? '1 comentário guardado' : `${n} comentários guardados`),
    restore: 'Restaurar',
    keys: 'Espaço pega um card, as setas movem, espaço solta e Esc cancela. Enter abre o card.',
    marks: { won: 'mudou', lost: 'manteve', arrived: 'atualizado', new: 'novo' },
    hasDescription: 'Tem descrição',
    comments: (n: number) => plural(n, 'comentário', 'comentários'),
    points: (n: number) => plural(n, 'ponto', 'pontos'),
    addCard: '+ Adicionar um card',
    cardPlaceholder: 'Digite um título para este card',
    newCard: 'Título do novo card',
    addCardButton: 'Adicionar card',
    cancel: 'Cancelar',
    addList: '+ Adicionar outra lista',
    listPlaceholder: 'Nome da lista',
    newList: 'Nome da nova lista',
    addListButton: 'Adicionar lista',
  },
  card: {
    close: 'Fechar',
    title: 'Título',
    deleted: 'excluído',
    inList: (list: string) => `na lista ${list}`,
    on: (where: string) => `no ${where}`,
    members: 'Membros',
    assign: (name: string) => `Atribuir a ${name}`,
    unassign: (name: string) => `Tirar ${name}`,
    labels: 'Etiquetas',
    description: 'Descrição',
    descriptionPlaceholder: 'Adicione uma descrição mais detalhada...',
    activity: 'Atividade',
    commentPlaceholder: 'Escreva um comentário...',
    comment: 'Comentário',
    save: 'Salvar',
    noComments: 'Nenhum comentário ainda.',
    list: 'Lista',
    deletedOption: '(excluído)',
    type: 'Tipo',
    types: { bug: 'bug', story: 'história', task: 'tarefa', chore: 'manutenção' },
    points: 'Pontos',
    none: 'nenhum',
    assignedTo: (name: string) => `Atribuído a ${name}`,
    restore: 'Restaurar card',
    delete: 'Excluir card',
  },
  two: {
    title: 'O mesmo quadro em dois aparelhos',
    hintApart: 'Os dois ficaram offline e continuaram editando, em parte nos mesmos cards. Você também pode editar qualquer um. Depois coloque os dois online.',
    hintDone: 'Todas as mudanças passaram. Os dois aparelhos mostram exatamente o mesmo quadro.',
    hintSyncing: 'As mudanças passam uma de cada vez. Quando duas edições se chocam, uma regra fixa decide, do mesmo jeito nos dois aparelhos.',
    controls: 'Controles de sincronização',
    bringOnline: 'Colocar os dois online',
    offlineAgain: 'Ficar offline de novo',
    back: 'Voltar',
    play: 'Reproduzir',
    pause: 'Pausar',
    next: 'Avançar',
    speed: 'Velocidade',
    speeds: ['Lento', 'Normal', 'Rápido'],
    startOver: 'Recomeçar',
    netOffline: (n: number) => `offline · ${plural(n, 'mudança', 'mudanças')} esperando`,
    netUpToDate: 'online · em dia',
    netSyncing: (n: number) => `sincronizando · ${n} a receber`,
    boardOn: (device: string) => `Quadro no ${device}`,
    feed: 'O que acontece com cada mudança',
    waiting: (n: number) => `Esperando sincronizar · ${n}`,
    allSynced: (n: number) => `Todas as ${n} mudanças sincronizadas`,
    syncing: (at: number, of: number) => `Sincronizando · ${at} de ${of}`,
    hashTitle: (hash: string) => `Os dois quadros têm o hash de estado ${hash}`,
    same: 'Mesmo quadro nos dois aparelhos',
    goTo: (n: number) => `Ir para a mudança ${n}`,
    clean: (device: string) => `chegou no ${device}, nada a resolver`,
    kept: 'mantida',
    overwritten: 'sobrescrita',
  },
};

export const DICTS: Record<Lang, Dict> = { en, pt };

export interface LangState {
  readonly lang: Lang;
  readonly t: Dict;
  readonly setLang: (lang: Lang) => void;
}

export const LangContext = createContext<LangState>({ lang: 'en', t: en, setLang: () => undefined });

export function useLang(): LangState {
  return useContext(LangContext);
}

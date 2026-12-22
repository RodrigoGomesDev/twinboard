import { fold, planReconnect, RULE_TITLES, seededScenario, stateHash, statesAt } from '@twinboard/crdt';
import { clock, describeOp, shortHash } from './two/describe.ts';
import { useLang } from './i18n.ts';

// The same seeded scenario the two-device view opens on, replayed here with the technical names.
const scenario = seededScenario();
const plan = planReconnect(scenario.a, scenario.b, scenario.names);
const known = fold([...scenario.a, ...scenario.b]);
const end = statesAt(scenario.a, scenario.b, plan, plan.length);

const COPY = {
  en: {
    title: 'How sync works',
    lead: 'twinboard is a Trello-style board that keeps working with the network off. Every change you make is saved in this browser first, so nothing waits for a server and nothing is lost when the connection drops. When two devices meet again, they swap only the changes the other one is missing, and both end up with the same board.',
    disagreeTitle: 'When two devices disagree',
    disagree: 'While apart, two devices can change the same card. When they reconnect, each kind of change has one fixed rule, applied the same way on both sides:',
    heads: ['What happened', 'What you see', 'Under the hood'],
    rules: [
      ['Two people rename the same card', 'The newest edit wins. Editing different fields of a card never clashes.', 'Field register, last writer wins (hybrid logical clock)'],
      ['The same card is moved to two lists', 'The later move wins. A card is always in exactly one place, never duplicated.', 'One position register per card'],
      ['Two cards are added to the same spot', 'Both are kept, in the same order on every device.', 'Fractional order keys with the device id appended'],
      ['One adds a label, the other removes it', 'Adding wins, so the label stays.', 'Observed-remove set (add wins)'],
      ['Two people comment at the same time', 'Both comments are kept, in time order.', 'Grow-only list ordered by clock'],
      ['One deletes a card, the other edits it', 'The card stays deleted, but the edit is kept and comes back if the card is restored.', 'Tombstone, delete wins'],
    ],
    hoodTitle: 'Under the hood',
    hood: [
      'Every edit is an operation stamped with a hybrid logical clock (wall time, a counter and the device id) and appended to a log in IndexedDB.',
      'The board on screen is a pure function of that log. Two devices holding the same operations show the same board, whatever order the operations arrived in.',
      'Each device keeps a version vector (the last operation it has from every device), so a reconnect sends only what is missing.',
      'A shared board goes through a small relay that stores and forwards operations. It never settles a conflict: it is one more copy, and every device reaches the same board by itself.',
      'The merge layer is written from scratch, with no CRDT library. Property tests shuffle and duplicate deliveries between three devices and require the same SHA-256 state hash every time.',
    ],
    replayTitle: 'The two-device example, operation by operation',
    replayBefore: 'The ',
    replayLink: 'two-device page',
    replayAfter: ' replays this exchange. Laptop and Phone each made five changes offline; here is every one with its clock and the rule that settled it.',
    replayHeads: ['#', 'From', 'Clock', 'Operation', 'Result'],
    clean: 'applied, no conflict',
    outcome: { won: 'won', lost: 'lost' } as Record<string, string>,
    ruleTitles: RULE_TITLES as Record<string, string>,
    hash: (a: string, b: string) => (
      <>
        State hash after the exchange: Laptop <span className="mono">{a}</span>, Phone <span className="mono">{b}</span>.
      </>
    ),
    keysTitle: 'Keyboard',
    keys: 'On a board, focus a card with Tab. Space picks it up, the arrow keys move it, space drops it and Escape cancels. Enter opens the card.',
    sourceTitle: 'Source',
  },
  pt: {
    title: 'Como a sincronização funciona',
    lead: 'O twinboard é um quadro no estilo Trello que continua funcionando sem internet. Cada mudança fica salva primeiro neste navegador, então nada espera um servidor e nada se perde quando a conexão cai. Quando dois aparelhos se reencontram, cada um manda só as mudanças que faltam no outro, e os dois terminam com o mesmo quadro.',
    disagreeTitle: 'Quando dois aparelhos discordam',
    disagree: 'Separados, dois aparelhos podem mudar o mesmo card. Quando voltam a se conectar, cada tipo de mudança tem uma regra fixa, aplicada do mesmo jeito dos dois lados:',
    heads: ['O que aconteceu', 'O que você vê', 'Por baixo'],
    rules: [
      ['Duas pessoas renomeiam o mesmo card', 'A edição mais recente vence. Editar campos diferentes de um card nunca dá conflito.', 'Registro por campo, último a escrever vence (relógio lógico híbrido)'],
      ['O mesmo card é movido para duas listas', 'O movimento mais recente vence. Um card fica sempre em um lugar só, nunca duplicado.', 'Um registro de posição por card'],
      ['Dois cards são adicionados no mesmo lugar', 'Os dois ficam, na mesma ordem em todos os aparelhos.', 'Chaves de ordem fracionárias com o id do aparelho no fim'],
      ['Um adiciona uma etiqueta, o outro remove', 'Adicionar vence, então a etiqueta fica.', 'Conjunto observed-remove (adicionar vence)'],
      ['Duas pessoas comentam ao mesmo tempo', 'Os dois comentários ficam, em ordem de tempo.', 'Lista que só cresce, ordenada pelo relógio'],
      ['Um exclui um card, o outro edita', 'O card continua excluído, mas a edição fica guardada e volta se o card for restaurado.', 'Tombstone, excluir vence'],
    ],
    hoodTitle: 'Por baixo',
    hood: [
      'Cada edição é uma operação marcada com um relógio lógico híbrido (hora, um contador e o id do aparelho) e gravada num log no IndexedDB.',
      'O quadro na tela é uma função pura desse log. Dois aparelhos com as mesmas operações mostram o mesmo quadro, seja qual for a ordem em que elas chegaram.',
      'Cada aparelho guarda um vetor de versões (a última operação que tem de cada aparelho), então uma reconexão manda só o que falta.',
      'Um quadro compartilhado passa por um servidor pequeno que guarda e repassa operações. Ele nunca decide um conflito: é só mais uma cópia, e cada aparelho chega sozinho ao mesmo quadro.',
      'A camada de merge foi escrita do zero, sem biblioteca de CRDT. Testes de propriedade embaralham e duplicam entregas entre três aparelhos e exigem o mesmo hash SHA-256 de estado todas as vezes.',
    ],
    replayTitle: 'O exemplo dos dois aparelhos, operação por operação',
    replayBefore: 'A ',
    replayLink: 'página dos dois aparelhos',
    replayAfter: ' reproduz esta troca. Notebook e Celular fizeram cinco mudanças cada um, offline; aqui está cada uma com o relógio e a regra que decidiu.',
    replayHeads: ['#', 'De', 'Relógio', 'Operação', 'Resultado'],
    clean: 'aplicada, sem conflito',
    outcome: { won: 'venceu', lost: 'perdeu' } as Record<string, string>,
    ruleTitles: {
      'field-lww': 'último a escrever vence',
      'position-lww': 'registro de posição, último a escrever vence',
      'tombstone-lww': 'excluir ou restaurar, último a escrever vence',
      'add-wins': 'adicionar vence a remoção simultânea',
      'delete-wins': 'excluir vence, a edição fica no histórico',
    } as Record<string, string>,
    hash: (a: string, b: string) => (
      <>
        Hash de estado depois da troca: Notebook <span className="mono">{a}</span>, Celular <span className="mono">{b}</span>.
      </>
    ),
    keysTitle: 'Teclado',
    keys: 'Num quadro, foque um card com Tab. Espaço pega o card, as setas movem, espaço solta e Esc cancela. Enter abre o card.',
    sourceTitle: 'Código',
  },
};

export function HowItWorks() {
  const { lang, t } = useLang();
  const c = COPY[lang];
  return (
    <main className="sheet-page">
      <article className="sheet">
        <h1>{c.title}</h1>
        <p className="lead">{c.lead}</p>

        <h2>{c.disagreeTitle}</h2>
        <p>{c.disagree}</p>
        <table>
          <thead>
            <tr>
              {c.heads.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {c.rules.map(([what, result, rule]) => (
              <tr key={what}>
                <td>{what}</td>
                <td>{result}</td>
                <td className="tech">{rule}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2>{c.hoodTitle}</h2>
        <ul>
          {c.hood.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>

        <h2>{c.replayTitle}</h2>
        <p>
          {c.replayBefore}
          <a href="#/two">{c.replayLink}</a>
          {c.replayAfter}
        </p>
        <div className="table-scroll">
          <table className="replay">
            <thead>
              <tr>
                {c.replayHeads.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {plan.map((tr, i) => (
                <tr key={tr.op.id}>
                  <td>{i + 1}</td>
                  <td>{t.devices[tr.from]}</td>
                  <td className="mono">{clock(tr.op)}</td>
                  <td className="mono">{describeOp(tr.op, known)}</td>
                  <td className={`result ${tr.outcome}`}>{tr.outcome === 'clean' ? c.clean : `${c.outcome[tr.outcome]}: ${c.ruleTitles[tr.reasons[0]!.rule]}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">{c.hash(shortHash(stateHash(end.a)), shortHash(stateHash(end.b)))}</p>

        <h2>{c.keysTitle}</h2>
        <p>{c.keys}</p>

        <h2>{c.sourceTitle}</h2>
        <p>
          <a href="https://github.com/RodrigoGomesDev/twinboard">github.com/RodrigoGomesDev/twinboard</a>
        </p>
      </article>
    </main>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { BoardPage } from './BoardPage.tsx';
import { HowItWorks } from './HowItWorks.tsx';
import { DICTS, initialLang, LangContext, LANGS, saveLang } from './i18n.ts';
import type { Lang } from './i18n.ts';
import { useRoute } from './router.ts';
import { TwoDevices } from './two/TwoDevices.tsx';

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

export function App() {
  const route = useRoute();
  const online = useOnline();
  const [lang, setLangState] = useState<Lang>(initialLang);
  useEffect(() => saveLang(lang), [lang]);
  const value = useMemo(() => ({ lang, t: DICTS[lang], setLang: setLangState }), [lang]);
  const t = value.t;
  return (
    <LangContext value={value}>
      <header className="topbar">
        <a className="logo" href="#/" aria-label={t.nav.home}>
          <i aria-hidden>
            <b />
            <b />
          </i>
          <span className="logo-word">twinboard</span>
        </a>
        <nav aria-label={t.nav.main}>
          <a href="#/" aria-current={route.name === 'board' ? 'page' : undefined}>
            {t.nav.board}
          </a>
          <a href="#/two" aria-current={route.name === 'two' ? 'page' : undefined}>
            {t.nav.two}
          </a>
          <a href="#/how" aria-current={route.name === 'how' ? 'page' : undefined}>
            {t.nav.how}
          </a>
        </nav>
        <span className="spacer" />
        <span className={`net-pill${online ? '' : ' off'}`} role="status">
          <span className="dot" aria-hidden />
          {online ? t.nav.online : t.nav.offline}
        </span>
        <span className="lang" role="group" aria-label={t.nav.language}>
          {LANGS.map((l) => (
            <button key={l} type="button" lang={l === 'pt' ? 'pt-BR' : 'en'} aria-pressed={l === lang} onClick={() => setLangState(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </span>
        <a className="source" href="https://github.com/RodrigoGomesDev/twinboard">
          {t.nav.source}
        </a>
      </header>
      {route.name === 'how' ? <HowItWorks /> : route.name === 'two' ? <TwoDevices /> : <BoardPage key={route.board} board={route.board} query={route.query} />}
    </LangContext>
  );
}

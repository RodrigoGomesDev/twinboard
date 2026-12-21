import { useEffect, useState } from 'react';
import { BoardPage } from './BoardPage.tsx';
import { HowItWorks } from './HowItWorks.tsx';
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
  return (
    <>
      <header className="topbar">
        <a className="logo" href="#/" aria-label="twinboard, home">
          <i aria-hidden>
            <b />
            <b />
          </i>
          twinboard
        </a>
        <nav aria-label="Main">
          <a href="#/" aria-current={route.name === 'board' ? 'page' : undefined}>
            Board
          </a>
          <a href="#/two" aria-current={route.name === 'two' ? 'page' : undefined}>
            Two devices
          </a>
          <a href="#/how" aria-current={route.name === 'how' ? 'page' : undefined}>
            How sync works
          </a>
        </nav>
        <span className="spacer" />
        <span className={`net-pill${online ? '' : ' off'}`} role="status">
          <span className="dot" aria-hidden />
          {online ? 'Saved on this device · works offline' : 'Offline · your changes are saved here'}
        </span>
        <a className="source" href="https://github.com/RodrigoGomesDev/twinboard">
          Source
        </a>
      </header>
      {route.name === 'how' ? <HowItWorks /> : route.name === 'two' ? <TwoDevices /> : <BoardPage key={route.board} board={route.board} />}
    </>
  );
}

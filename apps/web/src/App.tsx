import { About } from './About.tsx';
import { BoardPage } from './BoardPage.tsx';
import { MergeDesk } from './desk/MergeDesk.tsx';
import { useRoute } from './router.ts';

export function App() {
  const route = useRoute();
  return (
    <>
      <header className="topbar">
        <span className="name">twinboard</span>
        <nav aria-label="Main">
          <a href="#/" aria-current={route.name === 'home' ? 'page' : undefined}>Merge desk</a>
          <a href="#/b/main" aria-current={route.name === 'board' ? 'page' : undefined}>My board</a>
          <a href="#/about" aria-current={route.name === 'about' ? 'page' : undefined}>How it works</a>
        </nav>
        <span className="spacer" />
        <a className="muted" href="https://github.com/RodrigoGomesDev/twinboard">Source</a>
      </header>
      {route.name === 'about' ? <About /> : route.name === 'board' ? <BoardPage key={route.board} board={route.board} /> : <MergeDesk />}
    </>
  );
}

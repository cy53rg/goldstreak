import '@fontsource-variable/besley';
import '@fontsource-variable/hanken-grotesk';
import './style.css';
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { connectFreighter, connectedWallet } from './ui/accounts.ts';
import { Demo } from './ui/Demo.tsx';
import { How } from './ui/How.tsx';
import { JobPage } from './ui/JobPage.tsx';
import { Jobs } from './ui/Jobs.tsx';
import { Post } from './ui/Post.tsx';
import { explain, short } from './ui/words.ts';

const Home = () => (
  <>
    <div class="hero">
      <h1>Pay for code when it passes. Nobody has to say yes.</h1>
      <p>
        Lock the payment and publish the rules. Hidden tests on Stellar decide, and the test that passes last sends the
        money. For teams that hire people to write code that moves money.
      </p>
    </div>
    <Demo />
  </>
);

function screen(path: string) {
  const job = /^#\/job\/(\d+)$/.exec(path);
  if (job) return <JobPage key={job[1]} id={Number(job[1])} />;
  if (path === '#/jobs') return <Jobs />;
  if (path === '#/post') return <Post />;
  if (path === '#/how') return <How />;
  return <Home />;
}

function App() {
  const [path, setPath] = useState(location.hash);
  const [wallet, setWallet] = useState(connectedWallet());
  const [problem, setProblem] = useState('');
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    const move = () => {
      setPath(location.hash);
      scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    };
    addEventListener('hashchange', move);
    return () => removeEventListener('hashchange', move);
  }, []);

  const connect = () => {
    setProblem('');
    connectFreighter().then(setWallet, (p) => setProblem(explain(p)));
  };

  const tab = (to: string, name: string) => (
    <a href={to} aria-current={path === to || (to === '#/' && !path) ? 'page' : undefined}>
      {name}
    </a>
  );

  return (
    <>
      <header class="top">
        <a class="brand" href="#/">
          <img src="./icon.svg" alt="" width="30" height="30" />
          Goldstreak
        </a>
        <nav aria-label="Main">
          {tab('#/', 'Try it')}
          {tab('#/post', 'Post a job')}
          {tab('#/jobs', 'Jobs')}
          {tab('#/how', 'How it works')}
        </nav>
        {wallet ? (
          <span class="wallet">Freighter {short(wallet.address)}</span>
        ) : (
          <button type="button" class="plain wallet" onClick={connect}>
            Connect Freighter
          </button>
        )}
      </header>
      {problem && (
        <p class="problem top-problem" role="alert">
          {problem}
        </p>
      )}
      <main ref={main} tabIndex={-1} key={wallet?.address}>
        {screen(path)}
      </main>
      <footer>
        <p>Runs on Stellar testnet with test money. Not audited. Open source under the MIT licence.</p>
      </footer>
    </>
  );
}

const app = document.getElementById('app')!;
app.replaceChildren(); // the headline in index.html covers the wait for this script
render(<App />, app);

import { useCallback, useEffect, useState } from 'preact/hooks';
import { link } from '../chain/network.ts';
import { PRACTICE_CASES, practiceRun } from '../chain/practice.ts';
import { judge, knownRulebook, readRules } from '../chain/rulebooks.ts';
import {
  type Attempt,
  type Job,
  STAGE,
  draw,
  expire,
  getJob,
  hex,
  refund,
  reveal,
  run,
  submit,
} from '../chain/escrow.ts';
import { mine, practice, ready } from './accounts.ts';
import { Case, FilePick, Hallmark, type Line, Money, Out, Problem, Record, Who } from './parts.tsx';
import { findSecret, remember, saveFile } from './secrets.ts';
import { Stone } from './Stone.tsx';
import { STAGE_WORDS, explain, money, now, span, when } from './words.ts';

export function JobPage({ id }: { id: number }) {
  const [job, setJob] = useState<Job | null>(null);
  const [rules, setRules] = useState<string[]>([]);
  const [root, setRoot] = useState<string | null>(null);
  const [file, setFile] = useState<{ name: string; code: Uint8Array } | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    const next = await getJob(id);
    setJob(next);
    setRoot((await findSecret(next.seal))?.root ?? null);
    return next;
  }, [id]);

  useEffect(() => {
    let live = true;
    setJob(null);
    load().then(
      (j) => {
        const book = knownRulebook(j.terms.rulebook);
        if (book) readRules(book.address).then((r) => live && setRules(r), () => {});
      },
      (p) => live && setProblem(explain(p)),
    );
    const timer = setInterval(() => load().catch(() => {}), 12_000); // the other side may act at any time
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [load]);

  if (!job) {
    return (
      <div class="page">
        <h1>Job {id}</h1>
        {problem ? <Problem>{problem}</Problem> : <p class="quiet">Reading the job from the network…</p>}
      </div>
    );
  }

  const { terms, stage } = job;
  const book = knownRulebook(terms.rulebook);
  const attempt = job.attempts.at(-1);
  const sponsor = mine(terms.sponsor);
  const builder = mine(terms.builder);
  const anyone = sponsor ?? builder ?? practice('builder');
  const triesLeft = terms.tries - job.attempts.length;
  const late = now() > terms.deadline;
  const waitOver = attempt ? (stage === STAGE.sealed ? attempt.sealedAt : attempt.openedAt) + terms.window - now() : 0;

  const act = async (doing: string, done: string, work: () => Promise<{ hash: string }>) => {
    setProblem('');
    setNote('');
    setBusy(doing);
    try {
      const { hash } = await work();
      setLines((all) => [...all, { text: done, hash }]);
    } catch (p) {
      setProblem(explain(p));
    } finally {
      setBusy('');
      await load().catch(() => {});
    }
  };

  const seal = () =>
    act('Checking and sealing the code…', 'Code sealed. It can no longer change.', async () => {
      await ready(builder!);
      return submit(builder!, id, file!.code);
    }).then(() => setFile(null));

  const open = () =>
    act('Opening the secret…', 'Secret opened. The hidden tests exist now.', async () => {
      const found = await findSecret(job.seal);
      if (!found) throw new Error('This browser does not have the secret for this job. Load the file you saved.');
      await ready(anyone);
      return reveal(anyone, id, found.secret);
    });

  const runNext = () =>
    act('Running hidden tests on the network…', 'Test run finished.', async () => {
      await ready(builder!);
      let result = await run(builder!, id);
      for (let next = await load(); next.stage === STAGE.testing; next = await load()) {
        setLines((all) => [...all, { text: `Passed ${next.attempts.at(-1)!.passed} so far.`, hash: result.hash }]);
        result = await run(builder!, id);
      }
      return result;
    });

  const rehearse = async () => {
    setProblem('');
    setNote('');
    setBusy('Putting a practice copy on the public test network…');
    try {
      await ready(builder!);
      const result = await practiceRun(builder!, book!.address, file!.code, (n) =>
        setBusy(`Practice: ${n} of ${PRACTICE_CASES} made-up tests passed…`),
      );
      const broken = result.broke ? (await readRules(book!.address))[result.broke - 1] : '';
      setNote(
        result.firstFail === null
          ? `Passed all ${PRACTICE_CASES} practice tests. The hidden tests will be different ones, made by the same rules.`
          : `Practice test ${result.firstFail + 1} failed. Rule broken: ${broken ?? 'the code gave no answer.'} No try was used.`,
      );
    } catch (p) {
      setProblem(explain(p));
    } finally {
      setBusy('');
    }
  };

  return (
    <div class="page job">
      <header>
        <h1>{terms.title}</h1>
        <p class="stage">
          {STAGE_WORDS[stage]}. Job {id}, {money(terms.amount, terms.token)}.
        </p>
      </header>
      <Money amount={money(terms.amount, terms.token)} stage={stage} />
      {stage === STAGE.paid && attempt && <Hallmark job={job} attempt={attempt} />}

      <section class="next" aria-labelledby="next-title">
        <h2 id="next-title">{stage >= STAGE.paid ? 'Finished' : 'What happens next'}</h2>

        {stage === STAGE.open && !late && triesLeft > 0 && (
          <>
            <p>
              {builder
                ? `It is your turn. Upload the compiled contract. You have ${triesLeft} of ${terms.tries} tries, until ${when(terms.deadline)}.`
                : `The builder can submit code until ${when(terms.deadline)}. ${triesLeft} of ${terms.tries} tries are left.`}
            </p>
            {builder && (
              <div class="go">
                <FilePick onFile={(name, code) => setFile({ name, code })}>{file ? file.name : 'Choose a .wasm file'}</FilePick>
                {book && (
                  <button type="button" class="plain" disabled={!file || !!busy} onClick={rehearse}>
                    Practise first, no try used
                  </button>
                )}
                <button type="button" class="main" disabled={!file || !!busy} onClick={seal}>
                  Seal this code
                </button>
              </div>
            )}
          </>
        )}

        {stage === STAGE.open && (late || triesLeft === 0) && (
          <>
            <p>{late ? 'The deadline has passed' : 'All tries are used up'}, so the money can go back to the sponsor.</p>
            <button
              type="button"
              class="main"
              disabled={!!busy}
              onClick={() =>
                act('Returning the money…', 'Money returned to the sponsor.', async () => {
                  await ready(anyone);
                  return refund(anyone, id);
                })
              }
            >
              Return the money to the sponsor
            </button>
          </>
        )}

        {stage === STAGE.sealed && (
          <>
            <p>
              The code is sealed.{' '}
              {root
                ? 'Open your secret now to create the hidden tests.'
                : waitOver > 0
                  ? `The sponsor has ${span(waitOver)} left to open the hidden tests. After that the network can draw them, so silence cannot stop the payment.`
                  : 'The sponsor stayed silent. Anyone can now have the network draw the tests instead.'}
            </p>
            <div class="go">
              {root && (
                <button type="button" class="main" disabled={!!busy} onClick={open}>
                  Open the hidden tests
                </button>
              )}
              {!root && waitOver <= 0 && (
                <button
                  type="button"
                  class="main"
                  disabled={!!busy}
                  onClick={() =>
                    act('Drawing the tests…', 'The network drew the hidden tests.', async () => {
                      await ready(anyone);
                      return draw(anyone, id);
                    })
                  }
                >
                  Let the network draw the tests
                </button>
              )}
              {!root && <SecretFile onLoad={() => load().catch(() => {})} onProblem={setProblem} />}
            </div>
          </>
        )}

        {stage === STAGE.testing && (
          <>
            <p>
              {builder
                ? 'The hidden tests are out. Run them. The run that passes the last one pays you.'
                : waitOver > 0
                  ? `The builder has ${span(waitOver)} left to run the tests.`
                  : 'The builder did not run the tests in time.'}
            </p>
            {builder && (
              <button type="button" class="main" disabled={!!busy} onClick={runNext}>
                Run the hidden tests
              </button>
            )}
            {!builder && waitOver <= 0 && (
              <button
                type="button"
                class="main"
                disabled={!!busy}
                onClick={() =>
                  act('Ending this try…', 'This try is over.', async () => {
                    await ready(anyone);
                    return expire(anyone, id);
                  })
                }
              >
                End this try
              </button>
            )}
          </>
        )}

        {stage === STAGE.paid && attempt && (
          <p>
            The code that passed is live at <Who id={attempt.work} />. It can only calculate and has no owner, so it
            will give the same answers from now on. Read it before you
            rely on it: tests are samples, and a rare fault can slip past them.
          </p>
        )}
        {stage === STAGE.refunded && <p>No code passed, and the sponsor has the money back.</p>}

        {note && (
          <p class="note" role="status">
            {note}
          </p>
        )}
        <Problem>{problem}</Problem>
        <Record lines={lines} busy={busy} />
        {root && stage < STAGE.paid && (
          <p class="quiet">
            Your secret is kept in this browser.{' '}
            <button type="button" class="text" onClick={() => saveFile(id, root)}>
              Save a copy
            </button>
          </p>
        )}
      </section>

      {job.attempts.map((a, n) => (
        <Try key={n} job={job} attempt={a} n={n} rules={rules} />
      )).reverse()}

      <section aria-labelledby="terms-title">
        <h2 id="terms-title">The terms</h2>
        <p>Locked with the money. Nobody can change them, not even us.</p>
        <dl>
          <dt>Sponsor</dt>
          <dd>
            <Who id={terms.sponsor} /> {sponsor && `(you, ${sponsor.label})`}
          </dd>
          <dt>Builder</dt>
          <dd>
            <Who id={terms.builder} /> {builder && `(you, ${builder.label})`}
          </dd>
          <dt>Hidden tests to pass</dt>
          <dd>{terms.cases}</dd>
          <dt>Deadline</dt>
          <dd>{when(terms.deadline)}</dd>
          <dt>Longest wait for either side</dt>
          <dd>{span(terms.window)}</dd>
          <dt>Rulebook</dt>
          <dd>
            {book ? (
              <>
                {book.name}, <Out href={link.contract(book.address)}>published code</Out>
              </>
            ) : (
              <>Written by the sponsor</>
            )}
            , fingerprint <span class="id">{hex(terms.rulebook).slice(0, 12)}</span>
          </dd>
        </dl>
        {!book && (
          <p class="problem">
            This rulebook is not one of ours. A sponsor can write rules that no code can pass, or rules that change
            after your code is sealed. Read its source and test against it before you work on this job.
          </p>
        )}
        {book && (
          <>
            <h3>What the code must do</h3>
            <p>
              <code>{book.signature}</code>
            </p>
            <ul>
              {rules.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

function SecretFile({ onLoad, onProblem }: { onLoad: () => void; onProblem: (p: string) => void }) {
  return (
    <label class="plain file">
      Load my secret file
      <input
        type="file"
        accept=".txt"
        onChange={async (e) => {
          try {
            remember((await e.currentTarget.files![0]!.text()).trim());
            onLoad();
          } catch (p) {
            onProblem(explain(p));
          }
        }}
      />
    </label>
  );
}

function Try({ job, attempt, n, rules }: { job: Job; attempt: Attempt; n: number; rules: string[] }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [check, setCheck] = useState('');
  const book = knownRulebook(job.terms.rulebook);
  const tested = attempt.passed + (attempt.broke ? 1 : 0);

  const replay = async () => {
    try {
      for (let i = 0; i < tested; i++) {
        setCheck(`Checking test ${i + 1} of ${tested}…`);
        const rule = await judge(book!.address, attempt.work, attempt.seed!, i);
        if (rule !== (i < attempt.passed ? 0 : attempt.broke)) {
          setCheck(`Test ${i + 1} gives a different result now. Please report this.`);
          return;
        }
      }
      setCheck(`Checked. Your browser asked all ${tested} questions again and got the same results.`);
    } catch (p) {
      setCheck(explain(p));
    }
  };

  return (
    <section class="try" aria-label={`Try ${n + 1}`}>
      <h2>Try {n + 1}</h2>
      <p>
        Code <span class="id">{hex(attempt.code).slice(0, 12)}</span> at <Who id={attempt.work} />, sealed{' '}
        {when(attempt.sealedAt)}.{attempt.drawn && ' The sponsor stayed silent, so the network drew these tests.'}
      </p>
      <Stone
        cases={job.terms.cases}
        passed={attempt.passed}
        broke={attempt.broke}
        sealed={!!attempt.seed}
        picked={picked}
        onPick={book ? setPicked : undefined}
      />
      {book && tested > 0 && (
        <div class="go">
          <button type="button" class="plain" onClick={replay} disabled={check.endsWith('…')}>
            Check it yourself
          </button>
          <span class="quiet" role="status">
            {check || 'Your browser asks every question again. Free, no account needed.'}
          </span>
        </div>
      )}
      {picked !== null && book && <Case kind={book.kind} attempt={attempt} i={picked} rules={rules} />}
    </section>
  );
}

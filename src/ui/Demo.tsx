import { useEffect, useRef, useState } from 'preact/hooks';
import { UNITS_PER_XLM, XLM } from '../chain/network.ts';
import { KINDS, type Kind, RULEBOOKS, readRules, rulebookAddress, rulebookHash } from '../chain/rulebooks.ts';
import {
  type Job,
  STAGE,
  getJob,
  openJob,
  reveal,
  run,
  secretFor,
  submit,
  unhex,
} from '../chain/touchstone.ts';
import { Case, FilePick, Hallmark, type Line, Money, Problem, Record } from './parts.tsx';
import { practice, ready } from './accounts.ts';
import { newSecret } from './secrets.ts';
import { Stone } from './Stone.tsx';
import { explain, money, now } from './words.ts';

const PRICE = 100n * UNITS_PER_XLM;
const CASES = 20;

type Choice = { id: string; name: string; about: string; file?: string; code?: Uint8Array };

const CHOICES: Record<Kind, Choice[]> = {
  split: [
    { id: 'cheat', name: 'Memorised answers', about: 'Knows the two public examples by heart. Nothing else.', file: 'split-cheat' },
    { id: 'buggy', name: 'Sloppy rounding', about: 'Passes the public examples. Gives every leftover unit to the first person.', file: 'split-buggy' },
    { id: 'friend', name: 'Asks a friend', about: 'Looks fine now, but fetches its answers from another contract later.', file: 'phones-a-friend' },
    { id: 'honest', name: 'Honest work', about: 'Shares every unit, and never one too many.', file: 'split-honest' },
  ],
  settle: [
    { id: 'cheat', name: 'Memorised answers', about: 'Knows the two public examples by heart. Nothing else.', file: 'settle-cheat' },
    { id: 'buggy', name: 'Forgets who is even', about: 'Makes people who owe nothing pay nothing.', file: 'settle-buggy' },
    { id: 'friend', name: 'Asks a friend', about: 'Looks fine now, but fetches its answers from another contract later.', file: 'phones-a-friend' },
    { id: 'honest', name: 'Honest work', about: 'Pairs people who owe with people who are owed.', file: 'settle-honest' },
  ],
  loan: [
    { id: 'cheat', name: 'Memorised answers', about: 'Knows the two public examples by heart. Nothing else.', file: 'loan-cheat' },
    { id: 'buggy', name: 'Flat interest', about: 'Charges interest on money already paid back.', file: 'loan-buggy' },
    { id: 'friend', name: 'Asks a friend', about: 'Looks fine now, but fetches its answers from another contract later.', file: 'phones-a-friend' },
    { id: 'honest', name: 'Honest work', about: 'Finds the smallest payment that clears the loan.', file: 'loan-honest' },
  ],
};

export async function sample(name: string): Promise<Uint8Array> {
  const reply = await fetch(`./wasm/${name}.wasm`);
  if (!reply.ok) throw new Error('The sample file could not be loaded. Reload the page.');
  return new Uint8Array(await reply.arrayBuffer());
}

export function Demo() {
  const [kind, setKind] = useState<Kind>('split');
  const [rules, setRules] = useState<string[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [root, setRoot] = useState<Uint8Array | null>(null);
  const [choice, setChoice] = useState<Choice>(CHOICES.split[0]!);
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const [picked, setPicked] = useState<number | null>(null);
  const bench = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    readRules(rulebookAddress(kind)).then((r) => live && setRules(r), (p) => live && setProblem(explain(p)));
    return () => {
      live = false;
    };
  }, [kind]);

  const say = (line: Line) => setLines((all) => [...all, line]);
  const attempt = job?.attempts.at(-1) ?? null;
  const settled = job?.stage === STAGE.paid;
  const triesLeft = job ? job.terms.tries - job.attempts.length : 5;

  const reset = (next: Kind) => {
    setKind(next);
    setChoice(CHOICES[next][0]!);
    setJob(null);
    setRoot(null);
    setLines([]);
    setProblem('');
    setPicked(null);
  };

  const guard = async (work: () => Promise<void>) => {
    setProblem('');
    try {
      await work();
    } catch (p) {
      setProblem(explain(p));
    } finally {
      setBusy('');
    }
  };

  const lock = () =>
    guard(async () => {
      const [sponsor, builder] = [practice('sponsor'), practice('builder')];
      setBusy('Getting free test money for two practice accounts…');
      await Promise.all([ready(sponsor), ready(builder)]);
      setBusy('Locking the money and sealing the sponsor’s secret…');
      const secret = newSecret();
      const opened = await openJob(
        sponsor,
        {
          title: RULEBOOKS[kind].name,
          builder: builder.address,
          token: XLM,
          amount: PRICE,
          rulebook: unhex(rulebookHash(kind)),
          cases: CASES,
          tries: 5,
          deadline: now() + 86_400,
          window: 3_600,
        },
        secret,
      );
      setRoot(secret);
      setJob(await getJob(opened.value));
      say({ text: `Job ${opened.value}: ${money(PRICE)} locked.`, hash: opened.hash });
    });

  const test = () =>
    guard(async () => {
      if (!job || !root) return;
      setPicked(null);
      // On a phone the stone is below the choices, so bring it into view.
      if (innerWidth < 960) bench.current?.scrollIntoView({ block: 'start' });
      const [sponsor, builder] = [practice('sponsor'), practice('builder')];
      const code = choice.code ?? (await sample(choice.file!));
      let current = job;
      if (current.stage === STAGE.open) {
        setBusy('Checking and sealing the code…');
        try {
          const sealed = await submit(builder, job.id, code);
          say({ text: `“${choice.name}” sealed. It can no longer change.`, hash: sealed.hash });
        } catch (p) {
          say({ text: `“${choice.name}” was refused before testing.`, bad: true });
          throw p;
        }
        setJob((current = await getJob(job.id)));
      }
      if (current.stage === STAGE.sealed) {
        setBusy('Opening the secret. The hidden tests exist from now on…');
        const opened = await reveal(sponsor, job.id, (await secretFor(root, current.seal))!);
        say({ text: 'Secret opened. The hidden tests are made from it and the sealed code.', hash: opened.hash });
        setJob((current = await getJob(job.id)));
      }
      while (current.stage === STAGE.testing) {
        const from = current.attempts.at(-1)!.passed;
        setBusy(`Running tests ${from + 1} to ${Math.min(from + 10, CASES)} on the network…`);
        const ran = await run(builder, job.id);
        setJob((current = await getJob(job.id)));
        const last = current.attempts.at(-1)!;
        if (last.broke) {
          say({ text: `Failed test ${last.passed + 1}. Nothing was paid.`, hash: ran.hash, bad: true });
          setPicked(last.passed);
        } else if (current.stage === STAGE.paid) {
          say({ text: `Passed all ${CASES}. The same transaction paid the builder.`, hash: ran.hash });
        } else {
          say({ text: `Passed tests ${from + 1} to ${last.passed}.`, hash: ran.hash });
        }
      }
    });

  const failed = job?.stage === STAGE.open && attempt;

  return (
    <section class="demo" aria-labelledby="demo-title">
      <div class="offer">
        <h2 id="demo-title">Try to get paid for bad work</h2>
        <p>
          You play the builder. {money(PRICE)} are on offer. Everything here happens on Stellar’s public test
          network, with practice accounts made for you.
        </p>

        <fieldset class="kinds" disabled={!!busy}>
          <legend>The job</legend>
          {KINDS.map((k) => (
            <label key={k}>
              <input type="radio" name="kind" checked={kind === k} onChange={() => reset(k)} />
              <span>{RULEBOOKS[k].name}</span>
            </label>
          ))}
        </fieldset>
        {job && (
          <fieldset class="choices" disabled={!!busy || settled}>
            <legend>Your submission</legend>
            {[...CHOICES[kind], ...(choice.id === 'own' ? [choice] : [])].map((c) => (
              <label key={c.id}>
                <input type="radio" name="work" checked={choice.id === c.id} onChange={() => setChoice(c)} />
                <span>
                  <strong>{c.name}</strong>
                  {c.about}
                </span>
              </label>
            ))}
            <FilePick
              onFile={(name, code) => setChoice({ id: 'own', name, about: `Your file, ${code.length.toLocaleString('en-US')} bytes.`, code })}
            >
              Use my own .wasm file
            </FilePick>
          </fieldset>
        )}

        <div class="go">
          {!job && (
            <button type="button" class="main" onClick={lock} disabled={!!busy}>
              Lock {money(PRICE)}
            </button>
          )}
          {job && !settled && (
            <button type="button" class="main" onClick={test} disabled={!!busy || (triesLeft === 0 && job.stage === STAGE.open)}>
              {job.stage === STAGE.open ? 'Seal it and run the hidden tests' : 'Continue the tests'}
            </button>
          )}
          {(settled || (job && triesLeft === 0 && !busy)) && (
            <button type="button" class="main" onClick={() => reset(kind)}>
              Start another job
            </button>
          )}
        </div>
        <Problem>{problem}</Problem>
        <div class="rules">
          <h3>The rules, read from the network</h3>
          <ul>
            {rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
            {!rules.length && !problem && <li class="quiet">Reading…</li>}
          </ul>
        </div>
      </div>

      <div class="bench" ref={bench}>
        <Money amount={money(PRICE)} stage={job?.stage ?? null} />
        <Stone
          cases={CASES}
          passed={attempt?.passed ?? 0}
          broke={attempt?.broke ?? 0}
          sealed={!!attempt?.seed}
          running={!!busy && job?.stage === STAGE.testing}
          picked={picked}
          onPick={setPicked}
        />
        <p class="caption">
          {settled
            ? 'Every streak is gold, so the contract paid. Nobody had to agree. Pick a streak to see its test.'
            : failed
              ? `Refused. The money is still locked, and ${triesLeft} ${triesLeft === 1 ? 'try is' : 'tries are'} left. Pick a streak to see its test.`
              : attempt?.seed
                ? 'The hidden tests are running.'
                : `${CASES} hidden tests. They do not exist until the code is sealed, so nobody can write code to fit them.`}
        </p>
        {settled && attempt && job && <Hallmark job={job} attempt={attempt} />}
        {picked !== null && attempt?.seed && !busy && <Case kind={kind} attempt={attempt} i={picked} rules={rules} />}
        <Record lines={lines} busy={busy} />
        {job && (
          <p class="quiet">
            <a href={`#/job/${job.id}`}>Open the public page for job {job.id}</a>
          </p>
        )}
      </div>
    </section>
  );
}

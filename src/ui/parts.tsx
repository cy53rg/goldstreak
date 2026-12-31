import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { link } from '../chain/network.ts';
import { type Kind, type Shown, RULEBOOKS, showCase } from '../chain/rulebooks.ts';
import { type Attempt, type Job, STAGE, hex } from '../chain/touchstone.ts';
import { explain, money, short } from './words.ts';

export function Out({ href, children }: { href: string; children: ComponentChildren }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

export const Who = ({ id }: { id: string }) => (
  <Out href={(id.startsWith('C') ? link.contract : link.account)(id)}>
    <span class="id">{short(id)}</span>
  </Out>
);

export function Problem({ children }: { children: ComponentChildren }) {
  return children ? (
    <p class="problem" role="alert">
      {children}
    </p>
  ) : null;
}

/** Where the money is right now: with the sponsor, locked, or with the builder. */
export function Money({ amount, stage }: { amount: string; stage: number | null }) {
  const place = stage === null || stage === STAGE.refunded ? 0 : stage === STAGE.paid ? 2 : 1;
  return (
    <div class="money" data-place={place}>
      <div class="ingot">{amount}</div>
      <ol>
        {['With the sponsor', 'Locked by the contract', 'With the builder'].map((name, i) => (
          <li key={name} aria-current={i === place ? 'step' : undefined}>
            {name}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Marks struck into the metal once it has passed. Each one is a fact that anybody can check. */
export function Hallmark({ job, attempt }: { job: Job; attempt: Attempt }) {
  const code = hex(attempt.code);
  const marks: [string, string, string, string][] = [
    ['shield', `№${job.id}`, 'Job on Stellar testnet', `#/job/${job.id}`],
    ['oval', `${attempt.passed}/${job.terms.cases}`, 'Hidden tests passed', `#/job/${job.id}`],
    ['cut', code.slice(0, 4), 'Fingerprint of the code', link.contract(attempt.work)],
    ['round', 'Paid', money(job.terms.amount, job.terms.token), link.account(job.terms.builder)],
  ];
  return (
    <ul class="hallmark" aria-label="Proof of payment">
      {marks.map(([shape, mark, meaning, href]) => (
        <li key={meaning}>
          <a href={href} {...(href.startsWith('#') ? {} : { target: '_blank', rel: 'noreferrer' })}>
            <span class={`mark ${shape}`}>{mark}</span>
            <span class="meaning">{meaning}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** One hidden test, rebuilt from its seed and asked again in front of the visitor. */
export function Case({ kind, attempt, i, rules }: { kind: Kind; attempt: Attempt; i: number; rules: string[] }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let live = true;
    setShown(null);
    setProblem('');
    showCase(kind, attempt.work, attempt.seed!, i).then(
      (s) => live && setShown(s),
      (p) => live && setProblem(explain(p)),
    );
    return () => {
      live = false;
    };
  }, [kind, attempt.work, i]);

  const failed = i === attempt.passed && attempt.broke > 0;
  const [who, given, answer] = RULEBOOKS[kind].columns;
  return (
    <section class="case" data-failed={failed ? '' : undefined} aria-live="polite">
      <h3>
        Test {i + 1} {failed ? 'failed' : 'passed'}
      </h3>
      <Problem>{problem}</Problem>
      {!shown && !problem && <p class="quiet">Asking the code this question again…</p>}
      {shown && (
        <>
          <p>{shown.question}</p>
          {shown.answered && (
            <div class="scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{who}</th>
                    <th scope="col">{given}</th>
                    <th scope="col">{answer}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.rows.map((r) => (
                    <tr key={r.who}>
                      <td>{r.who}</td>
                      <td>{r.given}</td>
                      <td>{r.answer}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p class="verdict">{shown.note}</p>
          {failed && rules[attempt.broke - 1] && <p>Rule broken: {rules[attempt.broke - 1]}</p>}
        </>
      )}
    </section>
  );
}

export function FilePick({ onFile, children }: { onFile: (name: string, code: Uint8Array) => void; children: ComponentChildren }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" class="plain" onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept=".wasm"
        hidden
        onChange={async (e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (file) onFile(file.name, new Uint8Array(await file.arrayBuffer()));
        }}
      />
    </>
  );
}

export type Line = { text: string; hash?: string; bad?: boolean };

/** What the network has recorded so far, in order, each with its receipt. */
export function Record({ lines, busy }: { lines: Line[]; busy: string }) {
  if (!lines.length && !busy) return null;
  return (
    <ol class="record" aria-live="polite">
      {lines.map((l, i) => (
        <li key={i} data-bad={l.bad ? '' : undefined}>
          {l.text} {l.hash && <Out href={link.tx(l.hash)}>receipt</Out>}
        </li>
      ))}
      {busy && <li class="busy">{busy}</li>}
    </ol>
  );
}

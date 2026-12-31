// Plays every kind of job and attack against the live contract, and writes down what happened.
import { readFileSync, writeFileSync } from 'node:fs';
import {
  Refused,
  type Signer,
  UNITS_PER_XLM,
  XLM,
  balance,
  fund,
  keySigner,
  link,
} from '../src/chain/network.ts';
import { KINDS, type Kind, judge, rulebookAddress, rulebookHash } from '../src/chain/rulebooks.ts';
import {
  ESCROW,
  REFUSALS,
  STAGE,
  draw,
  getJob,
  openJob,
  refund,
  reveal,
  run,
  secretFor,
  submit,
  unhex,
} from '../src/chain/escrow.ts';

type Entry = { what: string; result: string; expected: boolean; tx?: string };
const entries: Entry[] = [];
const note = (what: string, result: string, expected: boolean, hash?: string) => {
  entries.push({ what, result, expected, ...(hash ? { tx: link.tx(hash) } : {}) });
  console.log(expected ? 'ok  ' : 'BAD ', what, '|', result);
};
const file = (name: string) => new Uint8Array(readFileSync(`public/wasm/${name}.wasm`));
const random = () => crypto.getRandomValues(new Uint8Array(32));
const PRICE = 50n * UNITS_PER_XLM;
const CASES = 20;

async function mustRefuse(what: string, code: number, attempt: () => Promise<{ hash: string }>) {
  try {
    const { hash } = await attempt();
    note(what, 'It was allowed', false, hash);
  } catch (problem) {
    const right = problem instanceof Refused && problem.code === code;
    note(what, right ? `Refused: ${REFUSALS[code]}` : String(problem), right);
  }
}

async function people() {
  const [sponsor, builder] = [keySigner(), keySigner()];
  await Promise.all([fund(sponsor.address), fund(builder.address)]);
  return { sponsor, builder };
}

const open = (kind: Kind, sponsor: Signer, builder: Signer, root: Uint8Array, window = 3_600) =>
  openJob(
    sponsor,
    {
      title: `Proof run: ${kind}`,
      builder: builder.address,
      token: XLM,
      amount: PRICE,
      rulebook: unhex(rulebookHash(kind)),
      cases: CASES,
      tries: 5,
      deadline: Math.floor(Date.now() / 1000) + 86_400,
      window,
    },
    root,
  );

async function runToEnd(builder: Signer, id: number) {
  let last = { hash: '' };
  while ((await getJob(id)).stage === STAGE.testing) last = await run(builder, id);
  return { hash: last.hash, job: await getJob(id) };
}

async function fullJob(kind: Kind) {
  const { sponsor, builder } = await people();
  const root = random();
  const { value: id, hash } = await open(kind, sponsor, builder, root);
  note(`${kind}: sponsor locks 50 test XLM`, `Job ${id}`, true, hash);

  if (kind === 'split') {
    await mustRefuse('attack: sponsor takes the money back early', 5, () => refund(sponsor, id));
    await mustRefuse('attack: code that fetches its answers later', 7, () => submit(builder, id, file('phones-a-friend')));
  }
  for (const fault of ['cheat', 'buggy', 'honest']) {
    await submit(builder, id, file(`${kind}-${fault}`));
    if (kind === 'split' && fault === 'honest') {
      await mustRefuse('attack: sponsor swaps the secret after seeing the code', 4, () => reveal(sponsor, id, random()));
    }
    await reveal(sponsor, id, (await secretFor(root, (await getJob(id)).seal))!);
    const before = (await balance(builder.address))!;
    const { hash: tx, job } = await runToEnd(builder, id);
    const got = (await balance(builder.address))! - before;
    const attempt = job.attempts.at(-1)!;
    if (fault === 'honest') {
      const paid = job.stage === STAGE.paid && got > PRICE - UNITS_PER_XLM;
      note(`${kind}: honest code`, `${attempt.passed} of ${CASES} passed, builder paid`, paid, tx);
      const again = await Promise.all(
        Array.from({ length: CASES }, (_, i) => judge(rulebookAddress(kind), attempt.work, attempt.seed!, i)),
      );
      note(`${kind}: anyone replays the hidden tests for free`, `${again.filter((r) => r === 0).length} of ${CASES} pass again`, again.every((r) => r === 0));
    } else {
      const refused = job.stage === STAGE.open && attempt.broke > 0 && got < 0n;
      note(`${kind}: ${fault} code`, `Failed test ${attempt.passed + 1}, rule ${attempt.broke}. Nothing paid`, refused, tx);
    }
  }
}

async function silentSponsor() {
  const { sponsor, builder } = await people();
  const { value: id } = await open('split', sponsor, builder, random(), 60);
  await submit(builder, id, file('split-honest'));
  await mustRefuse('silent sponsor: drawing the tests before the wait is over', 5, () => draw(builder, id));
  await new Promise((done) => setTimeout(done, 75_000));
  const drawn = await draw(builder, id);
  note('silent sponsor: the network draws the tests', 'Tests drawn after 60 seconds', true, drawn.hash);
  const { hash, job } = await runToEnd(builder, id);
  note('silent sponsor: builder is still paid', `Job ${id}`, job.stage === STAGE.paid, hash);
}

const results = await Promise.allSettled([...KINDS.map(fullJob), silentSponsor()]);
for (const r of results) if (r.status === 'rejected') note('a run stopped early', String(r.reason), false);

const good = entries.filter((e) => e.expected).length;
const report = { contract: ESCROW, network: 'testnet', ranAt: new Date().toISOString(), good, total: entries.length, entries };
writeFileSync('proof/testnet.json', `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(
  'proof/testnet.md',
  [
    '# Live run on Stellar testnet',
    '',
    `Written by \`npm run prove\` on ${report.ranAt}. ${good} of ${entries.length} went as they should.`,
    '',
    `Contract: [${ESCROW}](${link.contract(ESCROW)})`,
    '',
    '| What | Result | Receipt |',
    '|---|---|---|',
    ...entries.map((e) => `| ${e.what} | ${e.expected ? '' : 'NOT AS EXPECTED: '}${e.result} | ${e.tx ? `[receipt](${e.tx})` : e.result.startsWith('Refused') ? 'refused before it was sent' : 'free check, no transaction'} |`),
    '',
  ].join('\n'),
);
process.exitCode = good === entries.length ? 0 : 1;

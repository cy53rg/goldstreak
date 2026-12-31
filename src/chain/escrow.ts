import deployment from '../../deployments/testnet.json' with { type: 'json' };
import {
  type Sent,
  type Signer,
  address,
  ask,
  bytes,
  i128,
  invoke,
  struct,
  text,
  u32,
  u64,
} from './network.ts';

export const ESCROW: string = deployment.escrow;
export const RUN_SIZE = 10;

export const STAGE = { open: 0, sealed: 1, testing: 2, paid: 3, refunded: 4 } as const;

export type Terms = {
  title: string;
  sponsor: string;
  builder: string;
  token: string;
  amount: bigint;
  rulebook: Uint8Array;
  cases: number;
  tries: number;
  deadline: number;
  window: number;
};

export type Attempt = {
  code: Uint8Array;
  work: string;
  sealedAt: number;
  seed: Uint8Array | null;
  openedAt: number;
  drawn: boolean;
  passed: number;
  broke: number;
};

export type Job = { id: number; terms: Terms; stage: number; seal: Uint8Array; attempts: Attempt[] };

type RawAttempt = Omit<Attempt, 'sealedAt' | 'openedAt'> & { sealed_at: bigint; opened_at: bigint };
type RawJob = {
  terms: Omit<Terms, 'deadline' | 'window'> & { deadline: bigint; window: bigint };
  stage: number;
  seal: Uint8Array;
  attempts: RawAttempt[];
};

export async function getJob(id: number): Promise<Job> {
  const raw = await ask<RawJob>(ESCROW, 'job', u32(id));
  return {
    id,
    stage: raw.stage,
    seal: raw.seal,
    terms: { ...raw.terms, deadline: Number(raw.terms.deadline), window: Number(raw.terms.window) },
    attempts: raw.attempts.map(({ sealed_at, opened_at, ...rest }) => ({
      ...rest,
      seed: rest.seed ?? null,
      sealedAt: Number(sealed_at),
      openedAt: Number(opened_at),
    })),
  };
}

export const countJobs = () => ask<number>(ESCROW, 'count');

export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(data)));
}

/**
 * The sponsor's secrets are a chain: each one is the SHA-256 of the one before. The network gets only
 * the last link. Opening a link proves it belongs to the chain and says nothing about earlier links.
 */
export async function secretChain(root: Uint8Array, tries: number): Promise<Uint8Array[]> {
  const chain = [root];
  for (let n = 0; n < tries; n++) chain.push(await sha256(chain[n]!));
  return chain;
}

/** Finds the secret that opens this seal, or null if the root is for another job. */
export async function secretFor(root: Uint8Array, seal: Uint8Array): Promise<Uint8Array | null> {
  let link = root;
  for (let n = 0; n < 20; n++) {
    const next = await sha256(link);
    if (hex(next) === hex(seal)) return link;
    link = next;
  }
  return null;
}

export async function openJob(sponsor: Signer, terms: Omit<Terms, 'sponsor'>, root: Uint8Array): Promise<Sent<number>> {
  const seal = (await secretChain(root, terms.tries)).at(-1)!;
  const sent = await invoke<number>(
    sponsor,
    ESCROW,
    'open',
    struct({
      title: text(terms.title),
      sponsor: address(sponsor.address),
      builder: address(terms.builder),
      token: address(terms.token),
      amount: i128(terms.amount),
      rulebook: bytes(terms.rulebook),
      cases: u32(terms.cases),
      tries: u32(terms.tries),
      deadline: u64(terms.deadline),
      window: u64(terms.window),
    }),
    bytes(seal),
  );
  // Another job may have taken the number that was free a moment ago, so look for our own seal.
  for (let id = sent.value; id < (await countJobs()); id++) {
    if (hex((await getJob(id)).seal) === hex(seal)) return { hash: sent.hash, value: id };
  }
  throw new Error('The job was created but its number was not found. Look for it under Jobs.');
}

export const submit = (builder: Signer, id: number, code: Uint8Array) =>
  invoke<string>(builder, ESCROW, 'submit', u32(id), bytes(code));

export const reveal = (anyone: Signer, id: number, secret: Uint8Array) =>
  invoke<null>(anyone, ESCROW, 'reveal', u32(id), bytes(secret));

export const run = (builder: Signer, id: number, count = RUN_SIZE) =>
  invoke<number>(builder, ESCROW, 'run', u32(id), u32(count));

export const draw = (anyone: Signer, id: number) => invoke<null>(anyone, ESCROW, 'draw', u32(id));
export const expire = (anyone: Signer, id: number) => invoke<null>(anyone, ESCROW, 'expire', u32(id));
export const refund = (anyone: Signer, id: number) => invoke<null>(anyone, ESCROW, 'refund', u32(id));

/** What each refusal means and what to do about it. The numbers match `Error` in the contract. */
export const REFUSALS: Record<number, string> = {
  1: 'There is no job with this number.',
  2: 'The terms are not allowed. Check the amount, the number of tests and the dates.',
  3: 'This step is not possible now. Reload the job to see where it stands.',
  4: 'This secret does not fit the seal, so the hidden tests stay closed.',
  5: 'It is too early for this step. The waiting time has not passed yet.',
  6: 'The deadline for submitting code has passed.',
  7: 'Refused before testing: this code can do more than calculate. It could read storage or the clock, or call another contract, so a test today would prove nothing about tomorrow.',
  8: 'This file is not a working Stellar contract.',
  9: 'All tries are used up. The sponsor can take the money back.',
  10: 'The job changed while the tests ran, so nothing was paid.',
};

export const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16));

import type { xdr } from '@stellar/stellar-sdk';
import deployment from '../../deployments/testnet.json' with { type: 'json' };
import { address, ask, bytes, i128, list, u32 } from './network.ts';
import { hex } from './escrow.ts';

export type Kind = 'split' | 'settle' | 'loan';
type Split = { total: bigint; weights: number[] };
type Settle = { balances: bigint[] };
type Loan = { loan: bigint; rate: number; months: number };
type Payment = [number, number, bigint];

export type Row = { who: string; given: string; answer: string };
/** One case in words: what the code was asked, what it answered. */
export type Shown = { question: string; rows: Row[]; answered: boolean; note: string };

type Rulebook = {
  kind: Kind;
  name: string;
  /** Who needs this, in one line. */
  use: string;
  /** What a builder has to write. */
  signature: string;
  answerIs: string;
  columns: [string, string, string];
  args: (c: any) => xdr.ScVal[];
  show: (c: any, answer: any) => Shown;
};

const num = (n: bigint | number) => n.toLocaleString('en-US');
const person = (i: number) => `Person ${String.fromCharCode(65 + i)}`;
const counted = (n: number, thing: string) => `${n} ${thing}${n === 1 ? '' : 's'}`;
const units = (n: bigint) => `${num(n)} ${n === 1n ? 'unit' : 'units'}`;

export const RULEBOOKS: Record<Kind, Rulebook> = {
  split: {
    kind: 'split',
    name: 'Share a payment',
    use: 'Payouts, royalties and team splits, where a rounding slip loses real money.',
    signature: 'split(total: i128, weights: Vec<u32>) -> Vec<i128>',
    answerIs: 'one share per person',
    columns: ['Person', 'Weight', 'Share given'],
    args: (c: Split) => [i128(c.total), list(c.weights.map(u32))],
    show: (c: Split, shares: bigint[] | null) => {
      const given = shares?.reduce((a, b) => a + b, 0n) ?? 0n;
      const gap = c.total - given;
      const sum = BigInt(c.weights.reduce((a, b) => a + b, 0));
      const off = (share: bigint, i: number) => {
        const d = share * sum - c.total * BigInt(c.weights[i]!);
        return (d < 0n ? -d : d) >= sum;
      };
      const worst = (shares?.findIndex(off) ?? -1) + 1;
      return {
        question: `Share ${units(c.total)} between ${c.weights.length} people by weight.`,
        answered: !!shares,
        rows: c.weights.map((w, i) => ({
          who: person(i),
          given: num(w),
          answer: shares?.[i] === undefined ? 'nothing' : num(shares[i]!),
        })),
        note: !shares
          ? 'The code gave no answer.'
          : shares.length !== c.weights.length
            ? `The code gave ${counted(shares.length, 'share')} for ${c.weights.length} people.`
          : gap === 0n
            ? `The shares add up to exactly ${units(c.total)}.${worst > 0 ? ` But ${person(worst - 1)} is more than one unit away from a fair share.` : ''}`
            : `The shares add up to ${units(given)}. That is ${units(gap < 0n ? -gap : gap)} ${gap > 0n ? 'short' : 'too many'}.`,
      };
    },
  },
  settle: {
    kind: 'settle',
    name: 'Settle group debts',
    use: 'Clearing between partners, sellers or friends with as few payments as possible.',
    signature: 'settle(balances: Vec<i128>) -> Vec<(u32, u32, i128)>',
    answerIs: 'a list of payments: who pays, who receives, how much',
    columns: ['Person', 'Before', 'After the payments'],
    args: (c: Settle) => [list(c.balances.map(i128))],
    show: (c: Settle, payments: Payment[] | null) => {
      const left = [...c.balances];
      for (const [from, to, amount] of payments ?? []) {
        if (left[from] !== undefined) left[from]! += amount;
        if (left[to] !== undefined) left[to]! -= amount;
      }
      const say = (n: bigint) => (n === 0n ? 'even' : n < 0n ? `owes ${num(-n)}` : `is owed ${num(n)}`);
      const empty = payments?.filter(([, , amount]) => amount <= 0n).length ?? 0;
      const open = left.filter((n) => n !== 0n).length;
      return {
        question: `Clear the debts of ${c.balances.length} people with fewer than ${c.balances.length} payments.`,
        answered: !!payments,
        rows: c.balances.map((b, i) => ({ who: person(i), given: say(b), answer: say(left[i]!) })),
        note: !payments
          ? 'The code gave no answer.'
          : payments.length >= c.balances.length
            ? `The code used ${counted(payments.length, 'payment')} for ${c.balances.length} people, and it needs fewer than ${c.balances.length}.`
          : empty
            ? `${payments.length} payments, but ${empty} of them ${empty === 1 ? 'is' : 'are'} for nothing.`
            : open
              ? `${payments.length} payments, and ${open} people are still not even.`
              : `${payments.length} payments, and everybody is even.`,
      };
    },
  },
  loan: {
    kind: 'loan',
    name: 'Plan a loan',
    use: 'Repayment plans that end at exactly zero and never overcharge.',
    signature: 'plan(loan: i128, rate: u32, months: u32) -> Vec<i128>',
    answerIs: 'one payment per month',
    columns: ['Month', 'Payment', 'Still owed'],
    args: (c: Loan) => [i128(c.loan), u32(c.rate), u32(c.months)],
    show: (c: Loan, plan: bigint[] | null) => {
      let owed = c.loan;
      const rows = Array.from({ length: c.months }, (_, m) => {
        owed += (owed * BigInt(c.rate)) / 1_000_000n;
        const paid = plan?.[m];
        if (paid !== undefined) owed -= paid;
        return { who: String(m + 1), given: paid === undefined ? 'nothing' : num(paid), answer: num(owed) };
      });
      return {
        question: `Repay ${units(c.loan)} over ${c.months} months at ${(c.rate / 10_000).toFixed(2)}% a month.`,
        answered: !!plan,
        rows,
        note: !plan
          ? 'The code gave no answer.'
          : plan.length !== c.months
            ? `The code gave ${counted(plan.length, 'payment')} for ${c.months} months.`
          : owed === 0n
            ? 'The loan ends at exactly zero.'
            : owed > 0n
              ? `After the last payment ${units(owed)} are still owed.`
              : `The borrower pays ${units(-owed)} too much.`,
      };
    },
  },
};

export const KINDS = Object.keys(RULEBOOKS) as Kind[];

/** The published rulebook with this fingerprint, or null if it is somebody's own. */
export function knownRulebook(hash: Uint8Array): (Rulebook & { address: string }) | null {
  const kind = KINDS.find((k) => deployment.rulebooks[k].hash === hex(hash));
  return kind ? { ...RULEBOOKS[kind], address: deployment.rulebooks[kind].address } : null;
}

export const rulebookHash = (kind: Kind) => deployment.rulebooks[kind].hash;
export const rulebookAddress = (kind: Kind) => deployment.rulebooks[kind].address;

export const readRules = (rulebook: string) => ask<string[]>(rulebook, 'rules');

/** Judges one hidden case again, for free. 0 means passed, otherwise the number of the broken rule. */
export const judge = (rulebook: string, work: string, seed: Uint8Array, i: number) =>
  ask<number>(rulebook, 'judge', address(work), bytes(seed), u32(i));

/** Rebuilds one case from its seed and puts the same question to the code. */
export async function showCase(kind: Kind, work: string, seed: Uint8Array, i: number): Promise<Shown> {
  const book = RULEBOOKS[kind];
  const question = await ask<unknown>(rulebookAddress(kind), 'case', bytes(seed), u32(i));
  const method = { split: 'split', settle: 'settle', loan: 'plan' }[kind];
  // Code that crashes on a case is an answer too: a wrong one.
  const answer = await ask<unknown>(work, method, ...book.args(question)).catch((problem: Error) => {
    if (problem.name === 'Error' || 'code' in problem) return null;
    throw problem;
  });
  return book.show(question, answer);
}

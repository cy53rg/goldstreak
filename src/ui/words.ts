import { Offline, Refused, UNITS_PER_XLM, XLM } from '../chain/network.ts';
import { REFUSALS, STAGE } from '../chain/touchstone.ts';

export const short = (id: string) => `${id.slice(0, 4)}…${id.slice(-4)}`;

export function money(units: bigint, token = XLM): string {
  const whole = units / UNITS_PER_XLM;
  const part = (units % UNITS_PER_XLM).toString().padStart(7, '0').replace(/0+$/, '');
  return `${whole.toLocaleString('en-US')}${part ? `.${part}` : ''} ${token === XLM ? 'test XLM' : `of token ${short(token)}`}`;
}

export function parseMoney(text: string): bigint | null {
  const m = /^(\d{1,9})(?:\.(\d{1,7}))?$/.exec(text.trim());
  return m ? BigInt(m[1]!) * UNITS_PER_XLM + BigInt((m[2] ?? '').padEnd(7, '0')) : null;
}

export const when = (seconds: number) =>
  new Date(seconds * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function span(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 90) return `${s} seconds`;
  if (s < 5400) return `${Math.round(s / 60)} minutes`;
  if (s < 129_600) return `${Math.round(s / 3600)} hours`;
  return `${Math.round(s / 86_400)} days`;
}

export const now = () => Math.floor(Date.now() / 1000);

export const STAGE_WORDS: Record<number, string> = {
  [STAGE.open]: 'Waiting for code',
  [STAGE.sealed]: 'Code sealed',
  [STAGE.testing]: 'Tests running',
  [STAGE.paid]: 'Paid',
  [STAGE.refunded]: 'Money returned',
};

export function explain(problem: unknown): string {
  if (problem instanceof Refused) return REFUSALS[problem.code] ?? problem.message;
  if (problem instanceof Offline) return `${problem.message} Your money and your place are safe. Try again in a moment.`;
  return problem instanceof Error ? problem.message : 'Something unexpected happened. Try again.';
}

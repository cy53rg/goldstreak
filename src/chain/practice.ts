import { type Signer, create, upload } from './network.ts';
import { judge } from './rulebooks.ts';

export const PRACTICE_CASES = 40;

/**
 * Lets a builder test code before sealing it: a separate, public copy goes on the network, and the rulebook
 * judges it on made-up cases. The questions are free and do not use up a try.
 */
export async function practiceRun(
  builder: Signer,
  rulebook: string,
  code: Uint8Array,
  onProgress: (done: number) => void,
): Promise<{ work: string; seed: Uint8Array; firstFail: number | null; broke: number }> {
  const uploaded = await upload(builder, code);
  const work = (await create(builder, uploaded.value)).value;
  const seed = crypto.getRandomValues(new Uint8Array(32));
  for (let start = 0; start < PRACTICE_CASES; start += 5) {
    const results = await Promise.all(Array.from({ length: 5 }, (_, k) => judge(rulebook, work, seed, start + k)));
    const bad = results.findIndex((rule) => rule !== 0);
    if (bad >= 0) return { work, seed, firstFail: start + bad, broke: results[bad]! };
    onProgress(start + 5);
  }
  return { work, seed, firstFail: null, broke: 0 };
}

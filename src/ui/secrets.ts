import { hex, secretFor, unhex } from '../chain/touchstone.ts';

/**
 * The sponsor's secret opens the hidden tests. It is kept in this browser and offered as a file,
 * because without it the network has to draw the tests instead.
 */
const STORE = 'touchstone.secrets';

const all = (): string[] => JSON.parse(localStorage.getItem(STORE) ?? '[]');

export function newSecret(): Uint8Array {
  const root = crypto.getRandomValues(new Uint8Array(32));
  remember(hex(root));
  return root;
}

export function remember(root: string): void {
  if (!/^[0-9a-f]{64}$/.test(root)) throw new Error('This is not a Touchstone secrets file.');
  localStorage.setItem(STORE, JSON.stringify([...new Set([...all(), root])]));
}

/** The secret that opens this seal, if this browser has it. */
export async function findSecret(seal: Uint8Array): Promise<{ root: string; secret: Uint8Array } | null> {
  for (const root of all()) {
    const secret = await secretFor(unhex(root), seal);
    if (secret) return { root, secret };
  }
  return null;
}

export function saveFile(id: number, root: string): void {
  const link = document.createElement('a');
  link.href = `data:text/plain,${root}`;
  link.download = `touchstone-job-${id}-secret.txt`;
  link.click();
}

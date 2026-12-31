import { type Signer, exists, fund, keySigner } from '../chain/network.ts';

export type Role = 'sponsor' | 'builder';
export type Me = Signer & { label: string };

const STORE = 'goldstreak.practice';

/**
 * Practice accounts let anybody try both sides without a wallet. Their keys stay in this browser and
 * hold only free test money from Stellar's faucet.
 */
function practiceKeys(): Record<Role, string> {
  const saved = localStorage.getItem(STORE);
  if (saved) return JSON.parse(saved);
  const fresh = { sponsor: keySigner().secret, builder: keySigner().secret };
  localStorage.setItem(STORE, JSON.stringify(fresh));
  return fresh;
}

export function practice(role: Role): Me {
  const signer = keySigner(practiceKeys()[role]);
  return { address: signer.address, sign: signer.sign, label: `Practice ${role}` };
}

const funded = new Set<string>();

/** Makes sure the account exists, and tops it up from the faucet if it does not. */
export async function ready(me: Me): Promise<void> {
  if (funded.has(me.address)) return;
  if (!(await exists(me.address))) await fund(me.address);
  funded.add(me.address);
}

/** Whichever of this visitor's accounts holds the given address. */
export const mine = (address: string): Me | null =>
  [practice('sponsor'), practice('builder')].find((me) => me.address === address) ?? null;

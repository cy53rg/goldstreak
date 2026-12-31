import { Transaction } from '@stellar/stellar-sdk';
import { PASSPHRASE, type Signer, exists, fund, keySigner } from '../chain/network.ts';

export type Role = 'sponsor' | 'builder';
export type Me = Signer & { label: string; practice: boolean };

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
  return { address: signer.address, sign: signer.sign, label: `Practice ${role}`, practice: true };
}

const funded = new Set<string>();

/** Makes sure the account exists. Only practice accounts are topped up from the faucet. */
export async function ready(me: Me): Promise<void> {
  if (funded.has(me.address)) return;
  if (!(await exists(me.address))) {
    if (!me.practice) {
      throw new Error('This wallet has no test money yet. Fund it with Stellar Friendbot, then try again.');
    }
    await fund(me.address);
  }
  funded.add(me.address);
}

let wallet: Me | null = null;
export const connectedWallet = () => wallet;

export async function connectFreighter(): Promise<Me> {
  const f = await import('@stellar/freighter-api');
  const found = await f.isConnected();
  if (!found.isConnected) {
    throw new Error('Freighter is not installed in this browser. You can keep using the practice accounts.');
  }
  const access = await f.requestAccess();
  if (access.error || !access.address) throw new Error('Freighter did not share an address.');
  const network = await f.getNetworkDetails();
  if (network.networkPassphrase !== PASSPHRASE) {
    throw new Error('Freighter is on another network. Switch it to Testnet, then connect again.');
  }
  wallet = {
    address: access.address,
    label: 'Freighter',
    practice: false,
    sign: async (tx) => {
      const signed = await f.signTransaction(tx.toXDR(), { networkPassphrase: PASSPHRASE, address: access.address });
      if (signed.error) throw new Error('The transaction was not signed in Freighter.');
      return new Transaction(signed.signedTxXdr, PASSPHRASE);
    },
  };
  return wallet;
}

/** Whichever of this visitor's accounts holds the given address. */
export const mine = (address: string): Me | null =>
  [wallet, practice('sponsor'), practice('builder')].find((me) => me?.address === address) ?? null;

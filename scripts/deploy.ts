// Puts a fresh escrow and the three rulebooks on Stellar testnet with a throwaway account.
import { readFileSync, writeFileSync } from 'node:fs';
import { create, fund, keySigner, upload } from '../src/chain/network.ts';

const file = (name: string) => readFileSync(`public/wasm/${name}.wasm`);
const hashes = JSON.parse(readFileSync('public/wasm/hashes.json', 'utf8')) as Record<string, string>;

async function put(name: string) {
  const signer = keySigner();
  await fund(signer.address);
  const uploaded = await upload(signer, file(name));
  const hash = Buffer.from(uploaded.value).toString('hex');
  if (hash !== hashes[name]) throw new Error(`${name}: the network has a different file`);
  const created = await create(signer, uploaded.value);
  console.log(name, created.value, hash);
  return { address: created.value, hash, tx: created.hash };
}

const [escrow, split, settle, loan] = await Promise.all(
  ['escrow', 'rulebook-split', 'rulebook-settle', 'rulebook-loan'].map(put),
);
writeFileSync(
  'deployments/testnet.json',
  `${JSON.stringify(
    {
      network: 'testnet',
      deployedAt: new Date().toISOString(),
      escrow: escrow!.address,
      escrowHash: escrow!.hash,
      escrowTx: escrow!.tx,
      rulebooks: { split, settle, loan },
    },
    null,
    2,
  )}\n`,
);

// Uploads your own rulebook to testnet and prints the fingerprint that "Post a job" asks for.
import { readFileSync } from 'node:fs';
import { fund, keySigner, upload } from '../src/chain/network.ts';
import { hex } from '../src/chain/touchstone.ts';

const path = process.argv[2];
if (!path) {
  console.error('Usage: npm run rulebook -- path/to/rulebook.wasm');
  process.exit(1);
}
const signer = keySigner();
await fund(signer.address);
console.log(hex((await upload(signer, readFileSync(path))).value));

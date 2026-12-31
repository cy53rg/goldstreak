// Builds the contracts, checks them, and copies the files the app needs. Needs Rust.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const FILES = [
  'escrow',
  ...['split', 'settle', 'loan'].flatMap((k) => [`rulebook-${k}`, `${k}-honest`, `${k}-cheat`, `${k}-buggy`]),
  'phones-a-friend',
];
const cargo = (...args: string[]) => execFileSync('cargo', args, { stdio: 'inherit' });

cargo('build', '--locked', '--target', 'wasm32v1-none', '--release');
if (process.argv[2] === 'test') {
  cargo('test', '--locked', '-p', 'escrow');
} else {
  mkdirSync('public/wasm', { recursive: true });
  const hashes: Record<string, string> = {};
  for (const name of FILES) {
    const from = `target/wasm32v1-none/release/${name.replaceAll('-', '_')}.wasm`;
    copyFileSync(from, `public/wasm/${name}.wasm`);
    hashes[name] = createHash('sha256').update(readFileSync(from)).digest('hex');
  }
  writeFileSync('public/wasm/hashes.json', `${JSON.stringify(hashes, null, 2)}\n`);
  console.log(hashes);
}

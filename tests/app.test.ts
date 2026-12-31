import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import deployment from '../deployments/testnet.json' with { type: 'json' };
import { Address, Contract, xdr } from '@stellar/stellar-sdk';
import { XLM, asksForMore } from '../src/chain/network.ts';
import { KINDS, RULEBOOKS, rulebookHash } from '../src/chain/rulebooks.ts';
import { REFUSALS, hex, secretChain, secretFor, unhex } from '../src/chain/escrow.ts';
import { money, parseMoney, span } from '../src/ui/words.ts';

const root = new Uint8Array(32).fill(7);

test('every try has its own secret, and each one opens the seal of the next', async () => {
  const chain = await secretChain(root, 5);
  assert.equal(chain.length, 6);
  let seal = chain.at(-1)!;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const secret = (await secretFor(root, seal))!;
    assert.equal(createHash('sha256').update(secret).digest('hex'), hex(seal));
    assert.equal(hex(secret), hex(chain[5 - attempt]!));
    seal = secret;
  }
  assert.equal(await secretFor(root, root), null, 'nothing is left after the last try');
});

test('a secret from another job does not open the seal', async () => {
  const seal = (await secretChain(root, 5)).at(-1)!;
  assert.equal(await secretFor(new Uint8Array(32).fill(8), seal), null);
});

test('amounts survive the way in and out without rounding', () => {
  assert.equal(parseMoney('12.5'), 125_000_000n);
  assert.equal(parseMoney('0.0000001'), 1n);
  assert.equal(money(125_000_000n), '12.5 test XLM');
  assert.equal(money(1_0000000n * 1000n), '1,000 test XLM');
  for (const bad of ['', '-1', '1e5', '1.23456789', '1,5', 'ten']) assert.equal(parseMoney(bad), null, bad);
});

test('waiting times read naturally', () => {
  assert.equal(span(-5), '0 seconds');
  assert.equal(span(3_600), '60 minutes');
  assert.equal(span(172_800), '2 days');
});

test('the files in this repository are the ones on the network', () => {
  const fingerprint = (name: string) => createHash('sha256').update(readFileSync(`public/wasm/${name}.wasm`)).digest('hex');
  assert.equal(fingerprint('escrow'), deployment.escrowHash);
  for (const kind of KINDS) assert.equal(fingerprint(`rulebook-${kind}`), rulebookHash(kind));
  assert.deepEqual(unhex(deployment.escrowHash).length, 32);
});

test('every refusal of the contract has an explanation', () => {
  const source = readFileSync('contracts/escrow/src/types.rs', 'utf8');
  const codes = [...source.split('pub enum Stage')[0]!.matchAll(/= (\d+),/g)].map((m) => Number(m[1]));
  assert.equal(codes.length, 10);
  for (const code of codes) assert.ok(REFUSALS[code], `no words for error ${code}`);
});

test('a case explains exactly what went wrong', () => {
  const short = RULEBOOKS.split.show({ total: 100n, weights: [1, 1, 1] }, [33n, 33n, 33n]);
  assert.match(short.note, /That is 1 unit short/);
  const unfair = RULEBOOKS.split.show({ total: 5n, weights: [1, 1, 1] }, [3n, 1n, 1n]);
  assert.match(unfair.note, /Person A is more than one unit away/);
  const fair = RULEBOOKS.split.show({ total: 100n, weights: [1, 1, 1] }, [33n, 33n, 34n]);
  assert.equal(fair.note, 'The shares add up to exactly 100 units.');
  assert.match(RULEBOOKS.settle.show({ balances: [-5n, 0n, 5n] }, [[0, 2, 5n], [1, 2, 0n]]).note, /1 of them is for nothing/);
  assert.match(RULEBOOKS.loan.show({ loan: 1_000n, rate: 10_000, months: 2 }, [508n, 507n]).note, /exactly zero/);
  assert.equal(RULEBOOKS.loan.show({ loan: 1_000n, rate: 0, months: 2 }, null).note, 'The code gave no answer.');
});

test('a wrong number of answers is named first', () => {
  const split = RULEBOOKS.split.show({ total: 9n, weights: [1, 2, 3] }, [9n]);
  assert.equal(split.note, 'The code gave 1 share for 3 people.');
  const settle = RULEBOOKS.settle.show({ balances: [-5n, 5n] }, [[0, 1, 2n], [0, 1, 3n]]);
  assert.equal(settle.note, 'The code used 2 payments for 2 people, and it needs fewer than 2.');
  const loan = RULEBOOKS.loan.show({ loan: 10n, rate: 0, months: 2 }, [10n]);
  assert.equal(loan.note, 'The code gave 1 payment for 2 months.');
});

test('the app never signs a request that a rulebook or token slips in', () => {
  const thief = 'CBOEJMBBBOQAKSMK6P5ADBLRWO5BTHYLANXWZOKTESMTJGAL6KTSNFHF';
  const fn = (contract: string, name: string) =>
    new xdr.InvokeContractArgs({ contractAddress: Address.fromString(contract).toScAddress(), functionName: name, args: [] });
  const invocation = (contract: string, name: string, sub: xdr.SorobanAuthorizedInvocation[] = []) =>
    new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(fn(contract, name)),
      subInvocations: sub,
    });
  const entry = (root: xdr.SorobanAuthorizedInvocation) =>
    new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: root,
    });
  const escrow = deployment.escrow;
  const call = (name: string) => new Contract(escrow).call(name);
  const transfer = invocation(XLM, 'transfer');

  assert.equal(asksForMore(call('run'), [entry(invocation(escrow, 'run'))]), false, 'a normal run');
  assert.equal(asksForMore(call('refund'), []), false, 'a step that needs no approval');
  assert.equal(asksForMore(call('open'), [entry(invocation(escrow, 'open', [transfer]))]), false, 'locking the money');
  assert.equal(asksForMore(call('run'), [entry(invocation(escrow, 'run', [transfer]))]), true, 'a transfer hidden inside run');
  assert.equal(asksForMore(call('run'), [entry(invocation(escrow, 'run')), entry(transfer)]), true, 'a transfer beside run');
  assert.equal(asksForMore(call('run'), [entry(invocation(thief, 'open', [transfer]))]), true, 'a false open');
});

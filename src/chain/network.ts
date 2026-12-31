import {
  Account,
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  Operation,
  type Transaction,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';

export const RPC_URL = 'https://soroban-testnet.stellar.org';
export const PASSPHRASE = Networks.TESTNET;
export const XLM = Asset.native().contractId(PASSPHRASE);
export const UNITS_PER_XLM = 10_000_000n;

const FRIENDBOT = 'https://friendbot.stellar.org';
const HORIZON = 'https://horizon-testnet.stellar.org';
const EXPLORER = 'https://stellar.expert/explorer/testnet';
const server = new rpc.Server(RPC_URL);

export type Signer = { address: string; sign: (tx: Transaction) => Promise<Transaction> };
export type Sent<T> = { hash: string; value: T };

/** A refusal by a contract. `code` is the contract's own error number. */
export class Refused extends Error {
  code: number;
  constructor(code: number) {
    super(`The contract refused with error ${code}.`);
    this.code = code;
  }
}

/** The network could not be reached or did not answer in time. Trying again is safe. */
export class Offline extends Error {}

export const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Public test servers drop requests now and then, so every read is tried a few times. */
async function steady<T>(work: () => Promise<T>, tries = 5): Promise<T> {
  for (let n = 1; ; n++) {
    try {
      return await Promise.race([
        work(),
        wait(20_000).then((): never => {
          throw new Offline('The Stellar test network did not answer.');
        }),
      ]);
    } catch (problem) {
      if (n === tries) {
        throw problem instanceof Offline ? problem : new Offline('Could not reach the Stellar test network.');
      }
      await wait(700 * n);
    }
  }
}

export const link = {
  tx: (hash: string) => `${EXPLORER}/tx/${hash}`,
  contract: (id: string) => `${EXPLORER}/contract/${id}`,
  account: (id: string) => `${EXPLORER}/account/${id}`,
};

export const u32 = (n: number) => nativeToScVal(n, { type: 'u32' });
export const u64 = (n: number) => nativeToScVal(n, { type: 'u64' });
export const i128 = (n: bigint) => nativeToScVal(n, { type: 'i128' });
export const text = (s: string) => nativeToScVal(s, { type: 'string' });
export const bytes = (b: Uint8Array) => xdr.ScVal.scvBytes(b);
export const address = (a: string) => new Address(a).toScVal();
export const list = (items: xdr.ScVal[]) => xdr.ScVal.scvVec(items);
export const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((key) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val: fields[key]! })),
  );

function refusal(error: string): Error {
  const code = /Error\(Contract, #(\d+)\)/.exec(error)?.[1];
  if (code) return new Refused(Number(code));
  if (/Error\(WasmVm|Error\(Value, InvalidInput\)/.test(error)) return new Refused(8);
  if (/ExceededLimit/.test(error)) return new Error('This needs more computing than one transaction allows.');
  return new Error(error.split('\n')[0]!.slice(0, 200));
}

/** Asks a contract a question without a transaction. Free, and needs no account. */
export async function ask<T>(contract: string, method: string, ...args: xdr.ScVal[]): Promise<T> {
  const nobody = new Account(Keypair.random().publicKey(), '0');
  const tx = new TransactionBuilder(nobody, { fee: '100', networkPassphrase: PASSPHRASE })
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(60)
    .build();
  const answer = await steady(() => server.simulateTransaction(tx));
  if (rpc.Api.isSimulationError(answer)) throw refusal(answer.error);
  return scValToNative(answer.result!.retval) as T;
}

/**
 * Signs, sends and waits until the network has the final result.
 *
 * A transaction lists the records it will touch before it runs. If somebody else changes one of them
 * first, for example by taking the next job number, it fails without any effect. So look again and
 * repeat: a real refusal then shows up in the trial run, with its reason.
 */
export async function send<T>(signer: Signer, operation: xdr.Operation): Promise<Sent<T>> {
  for (let n = 1; ; n++) {
    const sent = await sendOnce<T>(signer, operation);
    if (sent.ok) return sent;
    if (n === 4) throw new Error(`The transaction failed on the network: ${sent.hash}`);
    await wait(Math.random() * 3_000 * n);
  }
}

/**
 * A sponsor's own rulebook or token runs inside the builder's transaction, and could ask to spend the
 * builder's money there. So the signer only ever approves the call the app made itself. The one step
 * that also moves the signer's money is `open`, where the sponsor locks the payment.
 */
export function asksForMore(operation: xdr.Operation, auth: xdr.SorobanAuthorizationEntry[]): boolean {
  const body = operation.body;
  const host = body.type === 'invokeHostFunction' ? body.invokeHostFunctionOp.hostFunction : null;
  const call = host?.type === 'hostFunctionTypeInvokeContract' ? host.invokeContract : null;
  const own = call && call.toXDR('base64');
  const opening = call && String(call.functionName) === 'open';
  return auth.some(({ rootInvocation: { function: root, subInvocations } }) => {
    const asked = root.type === 'sorobanAuthorizedFunctionTypeContractFn' ? root.contractFn.toXDR('base64') : null;
    return asked !== own || (subInvocations.length > 0 && !opening);
  });
}

async function sendOnce<T>(signer: Signer, operation: xdr.Operation): Promise<Sent<T> & { ok: boolean }> {
  const account = await steady(() => server.getAccount(signer.address));
  const draft = new TransactionBuilder(account, { fee: '1000000', networkPassphrase: PASSPHRASE })
    .addOperation(operation)
    .setTimeout(120)
    .build();
  const trial = await steady(() => server.simulateTransaction(draft));
  if (rpc.Api.isSimulationError(trial)) throw refusal(trial.error);
  if (asksForMore(operation, trial.result?.auth ?? [])) {
    throw new Error('Stopped: this rulebook or token also asks for permission to use your account. Nothing was signed.');
  }

  const signed = await signer.sign(rpc.assembleTransaction(draft, trial).build());
  // Sending the same signed transaction twice is harmless: the network keeps one.
  const sent = await steady(() => server.sendTransaction(signed));
  const { hash } = sent;
  if (sent.status === 'ERROR') throw new Error('The network turned the transaction down. Try again.');

  for (let n = 0; n < 60; n++) {
    await wait(1_000);
    const status = await transactionStatus(hash);
    if (status === 'SUCCESS') {
      return { ok: true, hash, value: (trial.result ? scValToNative(trial.result.retval) : undefined) as T };
    }
    if (status === 'FAILED') return { ok: false, hash, value: undefined as T };
  }
  throw new Offline(`The network has not confirmed the transaction yet: ${hash}`);
}

/** Reads only the status, so an unfamiliar receipt format can never break a payment screen. */
async function transactionStatus(hash: string): Promise<string> {
  const reply = await steady(() =>
    fetch(RPC_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: { hash } }),
    }).then((r) => r.json()),
  );
  return reply.result?.status ?? 'NOT_FOUND';
}

export const invoke = <T>(signer: Signer, contract: string, method: string, ...args: xdr.ScVal[]) =>
  send<T>(signer, new Contract(contract).call(method, ...args));

export const upload = (signer: Signer, wasm: Uint8Array) =>
  send<Uint8Array>(signer, Operation.uploadContractWasm({ wasm }));

export const create = (signer: Signer, wasmHash: Uint8Array) =>
  send<string>(
    signer,
    Operation.createCustomContract({
      address: new Address(signer.address),
      wasmHash,
      salt: crypto.getRandomValues(new Uint8Array(32)),
    }),
  );

export function keySigner(secret?: string): Signer & { secret: string } {
  const pair = secret ? Keypair.fromSecret(secret) : Keypair.random();
  return {
    address: pair.publicKey(),
    secret: pair.secret(),
    sign: async (tx) => {
      tx.sign(pair);
      return tx;
    },
  };
}

/** Test money from Stellar's own faucet. It has no value. */
export async function fund(address: string): Promise<void> {
  await steady(async () => {
    const reply = await fetch(`${FRIENDBOT}?addr=${address}`);
    // 400 means the account already has its test money.
    if (!reply.ok && reply.status !== 400) throw new Error(`faucet ${reply.status}`);
  });
}

export async function exists(address: string): Promise<boolean> {
  return steady(() =>
    server.getAccount(address).then(
      () => true,
      (problem: Error) => {
        if (/not found/i.test(problem.message)) return false;
        throw problem;
      },
    ),
  );
}

/** Balance in units (1 XLM is 10,000,000 units), or null if the account does not exist yet. */
export async function balance(address: string): Promise<bigint | null> {
  return steady(async () => {
    const reply = await fetch(`${HORIZON}/accounts/${address}`);
    if (reply.status === 404) return null;
    if (!reply.ok) throw new Error(`horizon ${reply.status}`);
    const account = (await reply.json()) as { balances: { asset_type: string; balance: string }[] };
    const xlm = account.balances.find((b) => b.asset_type === 'native')?.balance ?? '0';
    return BigInt(xlm.replace('.', ''));
  });
}

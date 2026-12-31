# Goldstreak

**Pay for code when it passes. Nobody has to say yes.**

[Open the live app](https://cy53rg.github.io/goldstreak/) (no wallet needed)

A sponsor locks a payment on Stellar together with a public rulebook. A builder seals their code. Only then do the
hidden tests come into existence, inside the network, and the transaction that passes the last one also pays the
builder. With a published rulebook and payment in XLM, no client, judge, platform or server can approve it, block it
or change it.

![A submission that passes the public examples but fails a hidden test](docs/refused.png)

Goldsmiths used to rub metal on a dark stone and read the streak it left. Here every hidden test leaves a streak, and
the payment moves when all of them are gold.

## How to run

```
npm install && npm start
```

Needs Node 22.18 or newer. No wallet, no keys, no Rust and no server: the app makes two practice accounts and talks
to the contract on Stellar testnet. **Try it: lock the money, submit the bad work first, then the honest work.** The
whole tour takes about two minutes.

## The problem

Teams hire outsiders for small pieces of code that move money: splits, settlements, repayment plans. Somebody then
has to say the work is good. The client can stall, the builder can hand in code that only handles the examples, and
an escrow platform is one more person to trust. Tests on somebody's server do not fix it, because whoever runs them
decides.

Small slips in this kind of code are expensive. In November 2025 a rounding error in Balancer V2 led to losses of more
than $120 million across Balancer and its forks
([OpenZeppelin's analysis](https://www.openzeppelin.com/news/understanding-the-balancer-v2-exploit)). Goldstreak is not
an audit and we do not claim it would have caught that one. It makes checking the arithmetic part of getting paid.

## Why the code cannot be fitted to the tests

| Step | What happens | What it stops |
|---|---|---|
| 1. `open` | The sponsor locks the money, the rulebook's fingerprint and the seal of a secret (its SHA-256). | The sponsor cannot change the rules or the secret later. |
| 2. `submit` | The contract reads the code's import list, refuses anything that can do more than calculate, and deploys its own copy. | Swapping the code, upgrading it, or fetching answers from elsewhere. |
| 3. `reveal` | Secret, sealed code, job and try number make the seed of the hidden cases. | The builder cannot aim at cases that do not exist yet. The sponsor cannot pick them. |
| 4. `run` | A fresh copy of the rulebook judges each case. The last pass pays in the same transaction. | Anybody standing between a pass and the payment. |

If the sponsor goes silent after seeing the code, the network draws the cases instead (`draw`). If the builder walks
away, the try ends (`expire`) and the money can go back (`refund`).

Each secret is the seal of the next one, so one promise at the start covers fresh cases for every try. The number of
tries is fixed, because otherwise a builder could use up all the secrets with junk. That was a real hole in our first
version, and a test now keeps it closed.

## What to check, and where

| Claim | Proof |
|---|---|
| It works on the real network | [proof/testnet.md](proof/testnet.md): 21 live steps, with receipts. Repeat it with `npm run prove`. |
| Cheating does not pay | [attacks.rs](contracts/escrow/src/test/attacks.rs): eight attacks against the compiled contract. |
| Hidden results are honest | "Check it yourself" on any job page asks every question again from your browser, for free. |
| It is more than one demo | Three rulebooks, your own `.wasm` in the demo, and a form to post jobs on testnet. |
| The files here are the ones on the network | `npm test` compares their fingerprints with [deployments/testnet.json](deployments/testnet.json). |

| On Stellar testnet | Address |
|---|---|
| Escrow | [`CC5UZKS522F2YHWZMI5BTIJ4L2CFUMJ4PSENNZHUVUTZLKIVPYYHATWY`](https://stellar.expert/explorer/testnet/contract/CC5UZKS522F2YHWZMI5BTIJ4L2CFUMJ4PSENNZHUVUTZLKIVPYYHATWY) |
| Rulebook: share a payment | [`CBGQNG5EHLTABFRI4T6HGTLMKDESVEAMK5OVVTW6YT527IFLYJ4JELI5`](https://stellar.expert/explorer/testnet/contract/CBGQNG5EHLTABFRI4T6HGTLMKDESVEAMK5OVVTW6YT527IFLYJ4JELI5) |
| Rulebook: settle group debts | [`CBCWP7QA5RHAQLGJK3LAEOICRNSYM2FNZONUU74ULILMI2JJYN35EXP4`](https://stellar.expert/explorer/testnet/contract/CBCWP7QA5RHAQLGJK3LAEOICRNSYM2FNZONUU74ULILMI2JJYN35EXP4) |
| Rulebook: plan a loan | [`CC6YYVGGRPPZ3TXYEPGIQZ7L2DBAKD433SMRT534IINXZAQZ6DOHYZS2`](https://stellar.expert/explorer/testnet/contract/CC6YYVGGRPPZ3TXYEPGIQZ7L2DBAKD433SMRT534IINXZAQZ6DOHYZS2) |

The escrow has no owner, no fee and no upgrade function.

## Write your own rulebook

A rulebook fits jobs where **checking an answer is easier than producing it**. It is a contract with one required
function, which returns 0 for a pass or the number of the broken rule:

```rust
pub fn judge(e: Env, work: Address, seed: BytesN<32>, i: u32) -> u32
```

Make case `i` from `seed`, call `work`, check the answer. [The split rulebook](contracts/rulebooks/split/src/lib.rs)
is a complete example. State rules, never the solution: a rulebook that computes the answer gives the work away. Then:

```
npm run rulebook -- path/to/rulebook.wasm
```

It prints a fingerprint to paste into "My own rulebook" when you post a job. A job with an unknown rulebook shows
builders a warning to read it first.

## Limits, plainly

- **Testnet only, not audited.** Do not put real money in it.
- **Calculation only.** The work cannot keep storage or call other contracts, so this fits pure functions, not whole
  applications. Nothing here can judge design or taste.
- **Tests are samples.** Code that is wrong in one case out of ten passes 30 tests about 4 times in 100. Ask for more
  tests when rare faults matter.
- **A planted fault can slip through.** A dishonest builder can hide a trigger, such as one exact amount, that random
  cases almost never hit. Passing shows that the code follows the rules on cases nobody could choose. It does not show
  that nothing is hidden. Read the code, or check each answer against the rules where you use it.
- **The sponsor receives compiled code**, not its source. Ask for the source separately if you need it.
- **A sponsor's own rulebook has to be trusted or read.** It can be impossible to pass, it can call another contract
  and change its mind after seeing the code, and it runs inside the builder's transaction, so it can ask to spend the
  builder's money. The app refuses to sign such a request. Another client has to make the same check. The published
  rulebooks do none of this, and the app offers free practice runs for them.
- **Submitted code is public** from the moment it is sealed. If it fails, the sponsor has still seen it. A practice run
  also puts the code on the public test network, before it is sealed.
- **The silent-sponsor path is weaker.** A sponsor can work out the result in private and stay silent to get a second
  draw, which only hurts code that is partly wrong. The network's random draw is not known when the code is sealed, but a builder
  could wrap the draw in a contract that cancels unlucky ones and try again. Sponsors avoid this by answering in time.
- **No wallet support yet.** The app signs with two practice accounts it makes in your browser, and all live runs so
  far used practice accounts.
- **Stellar signatures are Ed25519**, which a large quantum computer would break. The seals and fingerprints here use
  SHA-256, which is expected to hold. See [cbom.json](cbom.json).

## Others working on this

[Fides Gate](https://github.com/gugusbintang/fides-gate) releases money when GitHub reports that checks passed, so
GitHub is trusted. [PayOnPass](https://github.com/Roy-Zidomi/PayOnPass) has chosen verifiers run the tests
off chain and vote on the result.
[pay-on-pass](https://github.com/vijaygopalbalasa/pay-on-pass) lets a person approve. Goldstreak runs the tests
themselves on chain, on cases that did not exist when the code was sealed. The price is that it covers fewer kinds
of code.

## For developers

```
contracts/escrow          the escrow, its import checker and its tests
contracts/rulebooks       the three published rulebooks
contracts/samples         honest, cheating and buggy work for each rulebook
contracts/hostile         contracts written only to attack the escrow
src/chain                 everything that talks to Stellar, shared by the app and the scripts
src/ui                    the app (Preact)
scripts                   build, deploy and prove
```

| Command | What it does |
|---|---|
| `npm test` | App tests and the fingerprint check |
| `npm run contracts:test` | Builds the contracts and runs their 17 tests. Needs Rust 1.100 with the `wasm32v1-none` target |
| `npm run contracts:build` | Rebuilds the files in `public/wasm` |
| `npm run deploy` | Puts a fresh copy on testnet, for example after a network reset |
| `npm run prove` | Plays every job and attack on the live contract and rewrites the proof file |

MIT licence.

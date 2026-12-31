import { StrKey } from '@stellar/stellar-sdk';
import { useState } from 'preact/hooks';
import { XLM } from '../chain/network.ts';
import { KINDS, type Kind, RULEBOOKS, rulebookHash } from '../chain/rulebooks.ts';
import { openJob, unhex } from '../chain/touchstone.ts';
import { connectedWallet, practice, ready } from './accounts.ts';
import { Problem } from './parts.tsx';
import { newSecret } from './secrets.ts';
import { explain, now, parseMoney, short } from './words.ts';

export function Post() {
  const [kind, setKind] = useState<Kind>('split');
  const [own, setOwn] = useState('');
  const [custom, setCustom] = useState(false);
  const [title, setTitle] = useState('');
  const [builder, setBuilder] = useState('');
  const [amount, setAmount] = useState('100');
  const [cases, setCases] = useState(30);
  const [tries, setTries] = useState(5);
  const [days, setDays] = useState(14);
  const [hours, setHours] = useState(48);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const me = connectedWallet() ?? practice('sponsor');

  const post = async (e: Event) => {
    e.preventDefault();
    setProblem('');
    try {
      const units = parseMoney(amount);
      if (!units) throw new Error('Enter the amount as a number, for example 100 or 12.5.');
      if (!StrKey.isValidEd25519PublicKey(builder.trim())) {
        throw new Error('The builder’s address should start with G and have 56 characters.');
      }
      if (custom && !/^[0-9a-f]{64}$/i.test(own.trim())) {
        throw new Error('A rulebook fingerprint has 64 characters, 0 to 9 and a to f.');
      }
      setBusy('Preparing your account…');
      await ready(me);
      setBusy('Locking the money…');
      const job = await openJob(
        me,
        {
          title: title.trim(),
          builder: builder.trim(),
          token: XLM,
          amount: units,
          rulebook: unhex(custom ? own.trim().toLowerCase() : rulebookHash(kind)),
          cases,
          tries,
          deadline: now() + days * 86_400,
          window: hours * 3_600,
        },
        newSecret(),
      );
      location.hash = `#/job/${job.value}`;
    } catch (p) {
      setProblem(explain(p));
      setBusy('');
    }
  };

  const whole = (set: (n: number) => void) => (e: { currentTarget: HTMLInputElement }) => set(e.currentTarget.valueAsNumber || 0);

  return (
    <div class="page">
      <h1>Post a job</h1>
      <p>
        You pay from {me.label === 'Freighter' ? 'your Freighter wallet' : 'a practice account'} ({short(me.address)}).
        This is Stellar’s test network, so the money has no value.
      </p>
      <form onSubmit={post}>
        <label>
          Title
          <input required maxLength={80} value={title} onInput={(e) => setTitle(e.currentTarget.value)} placeholder="Royalty split for the spring release" />
        </label>

        <fieldset class="books">
          <legend>What the code must do</legend>
          {KINDS.map((k) => (
            <label key={k}>
              <input type="radio" name="book" checked={!custom && kind === k} onChange={() => (setKind(k), setCustom(false))} />
              <span>
                <strong>{RULEBOOKS[k].name}</strong>
                {RULEBOOKS[k].use}
              </span>
            </label>
          ))}
          <label>
            <input type="radio" name="book" checked={custom} onChange={() => setCustom(true)} />
            <span>
              <strong>My own rulebook</strong>
              Any contract with a judge function. The README shows how to write one.
            </span>
          </label>
          {custom && (
            <label>
              Fingerprint of the uploaded rulebook
              <input value={own} onInput={(e) => setOwn(e.currentTarget.value)} />
            </label>
          )}
        </fieldset>

        <label>
          Builder’s Stellar address
          <input required value={builder} onInput={(e) => setBuilder(e.currentTarget.value)} placeholder="G…" />
          <button type="button" class="text" onClick={() => setBuilder(practice('builder').address)}>
            Use my practice builder, so I can play both sides
          </button>
        </label>

        <div class="row">
          <label>
            Payment in test XLM
            <input required inputMode="decimal" value={amount} onInput={(e) => setAmount(e.currentTarget.value)} />
          </label>
          <label>
            Hidden tests to pass
            <input required type="number" min={1} max={200} value={cases} onInput={whole(setCases)} />
          </label>
          <label>
            Tries for the builder
            <input required type="number" min={1} max={20} value={tries} onInput={whole(setTries)} />
          </label>
        </div>
        <div class="row">
          <label>
            Days to deliver
            <input required type="number" min={1} max={90} value={days} onInput={whole(setDays)} />
          </label>
          <label>
            Hours you need to answer
            <input required type="number" min={1} max={336} value={hours} onInput={whole(setHours)} />
          </label>
        </div>
        <p class="quiet">
          When code arrives, come back within {hours} hours to open the hidden tests. If you do not, the network draws
          them for you and the job goes on.
        </p>

        <div class="go">
          <button class="main" disabled={!!busy}>
            Lock the money and post
          </button>
          <span class="quiet" role="status">
            {busy}
          </span>
        </div>
        <Problem>{problem}</Problem>
      </form>
    </div>
  );
}

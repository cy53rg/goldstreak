import { link } from '../chain/network.ts';
import { ESCROW } from '../chain/touchstone.ts';
import { Out } from './parts.tsx';

export const How = () => (
  <div class="page how">
    <h1>How the code earns the money</h1>
    <p>
      Paying for code usually means trusting somebody: the client who says it is not good enough, or the platform that
      decides. Touchstone removes that person. The order of four steps does the work.
    </p>
    <ol class="steps">
      <li>
        <h2>The sponsor locks the money and seals a secret</h2>
        <p>The rules are public. The secret is sealed with a fingerprint, so it cannot be changed later.</p>
      </li>
      <li>
        <h2>The builder seals the code</h2>
        <p>
          The contract makes its own copy and refuses any file that can do more than calculate. Code that could ask
          for help, read the clock or be upgraded never gets in.
        </p>
      </li>
      <li>
        <h2>The secret comes out and makes the tests</h2>
        <p>
          The hidden tests are mixed from the secret and the sealed code. Before this moment they did not exist, so
          the builder could not aim at them and the sponsor could not choose them.
        </p>
      </li>
      <li>
        <h2>The last pass pays</h2>
        <p>The tests run inside the network. The transaction that passes the last one also sends the money.</p>
      </li>
    </ol>

    <h2>What if…</h2>
    <dl class="faq">
      <dt>The sponsor sees the code and goes silent?</dt>
      <dd>After an agreed wait, anyone can have the network draw the tests, and the job goes on.</dd>
      <dt>The builder sees the tests and walks away?</dt>
      <dd>The try ends after the same wait, and the sponsor can get the money back after the deadline.</dd>
      <dt>The sponsor writes rules that nobody can pass?</dt>
      <dd>
        That is possible, so the rules are public before any work starts, and jobs without a published rulebook carry
        a warning. With our rulebooks, builders can also practise as often as they like before using a try.
      </dd>
      <dt>The code works by luck?</dt>
      <dd>
        The sponsor chooses how many tests must pass. Code that is wrong in one case out of ten passes 30 tests about
        4 times in 100. For rarer faults, ask for more tests.
      </dd>
      <dt>The builder hides a rare fault on purpose?</dt>
      <dd>
        A trigger for one exact amount could slip past random tests. Passing shows that the code follows the rules on
        cases nobody could choose, not that nothing is hidden. Read the code before you rely on it.
      </dd>
    </dl>

    <h2>What it is not for</h2>
    <p>
      It works for code whose answer can be checked by a rule: sharing, settling, pricing, interest, vesting, limits.
      It cannot judge a design, a website or anything that needs taste. Submitted code is public once it is sealed.
      The contract has not been audited and runs only on the test network.
    </p>
    <p>
      <Out href={link.contract(ESCROW)}>See the contract on the network</Out>
    </p>
  </div>
);

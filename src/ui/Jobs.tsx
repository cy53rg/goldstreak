import { useEffect, useState } from 'preact/hooks';
import { type Job, countJobs, getJob } from '../chain/touchstone.ts';
import { mine } from './accounts.ts';
import { Problem } from './parts.tsx';
import { STAGE_WORDS, explain, money } from './words.ts';

const PAGE = 15;

export function Jobs() {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(PAGE);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      const count = await countJobs();
      const ids = Array.from({ length: Math.min(count, limit) }, (_, n) => count - 1 - n);
      const found = await Promise.all(ids.map(getJob));
      if (live) (setTotal(count), setJobs(found));
    })().catch((p) => live && setProblem(explain(p)));
    return () => {
      live = false;
    };
  }, [limit]);

  return (
    <div class="page">
      <h1>Jobs</h1>
      <p>Read straight from the contract. There is no database behind this page.</p>
      <Problem>{problem}</Problem>
      {!jobs && !problem && <p class="quiet">Reading the jobs…</p>}
      {jobs?.length === 0 && (
        <p>
          No jobs yet. <a href="#/post">Post the first one</a>.
        </p>
      )}
      {!!jobs?.length && (
        <div class="scroll">
          <table class="jobs">
            <thead>
              <tr>
                <th scope="col">Job</th>
                <th scope="col">Title</th>
                <th scope="col">Payment</th>
                <th scope="col">Tries</th>
                <th scope="col">Now</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id}>
                  <td>{j.id}</td>
                  <td>
                    <a href={`#/job/${j.id}`}>{j.terms.title}</a>
                    {(mine(j.terms.sponsor) || mine(j.terms.builder)) && <span class="quiet"> yours</span>}
                  </td>
                  <td>{money(j.terms.amount, j.terms.token)}</td>
                  <td>
                    {j.attempts.length} of {j.terms.tries}
                  </td>
                  <td>{STAGE_WORDS[j.stage]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > limit && (
        <button type="button" class="plain" onClick={() => setLimit(limit + PAGE)}>
          Show older jobs
        </button>
      )}
    </div>
  );
}

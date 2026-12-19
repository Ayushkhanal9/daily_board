import { useSource } from '../lib/data';
import { sortMatches } from '../lib/calc';
import { Card, FreshChip, ShowList, tableRows } from './ui';
import type { ResumeMatchRow } from '../lib/types';

/** How well your resume matches each readable top-10 posting, with what to change before applying. */
export function ResumeMatchCard() {
  const matches = useSource('resume_match');
  const unreadable = matches.status === 'ok' ? matches.data.filter((m) => m.score === null) : [];
  const scored = matches.status === 'ok' ? { ...matches, data: sortMatches(matches.data.filter((m) => m.score !== null)) } : matches;

  return (
    <Card
      id="resume-match"
      title="How your resume matches today's picks"
      chip={<FreshChip id="resume_match" label="Scored by DeepSeek" />}
      note={
        <>
          Scored against your resume in <code>private/resume.md</code>, which right now is the short version from your Indeed profile
          (titles and skills, no bullet points). Put your full resume there and the next sync scores it instead. Suggested bullets only
          reword what your resume already says; fill in anything in [brackets] and keep only what's true.
          {unreadable.length
            ? ` Not scored, because the full posting couldn't be read: ${unreadable.map((m) => m.company).join(', ')}.`
            : ''}
        </>
      }
    >
      <ShowList
        controls="resume-match-table"
        show={scored.status === 'ok' ? `Show ${scored.data.length} scored ${scored.data.length === 1 ? 'role' : 'roles'}` : 'Show scores'}
        hide="Hide scores"
      >
        <div className="db-scroll">
          <table className="db-table db-stack db-match" id="resume-match-table">
            <thead>
              <tr>
                <th>Role</th>
                <th>Match</th>
                <th>Your resume already shows</th>
                <th>Missing from your resume</th>
              </tr>
            </thead>
            <tbody>
              {tableRows(scored, 4, (rows) => rows.map((m) => <MatchRow key={m.job_id} m={m} />), 'No postings could be scored yet.')}
            </tbody>
          </table>
        </div>
      </ShowList>
    </Card>
  );
}

function MatchRow({ m }: { m: ResumeMatchRow }) {
  const score = m.score ?? 0;
  const band = score >= 70 ? 'Strong fit' : score >= 50 ? 'Worth applying after edits' : 'A stretch';
  return (
    <tr>
      <td>
        <span className="db-tkr">{m.title}</span>
        <span className="db-small">{m.company}</span>
        {m.verdict ? <span className="db-small">{m.verdict}</span> : null}
        {m.bullets?.length || m.keywords?.length ? (
          <details className="db-bullets">
            <summary>What to change before applying</summary>
            {m.bullets?.length ? (
              <ul>
                {m.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            ) : null}
            {m.keywords?.length ? <p className="db-small">Skills to add if true: {m.keywords.join(', ')}</p> : null}
          </details>
        ) : null}
      </td>
      <td>
        <span className="db-score">{score}</span>
        <span className="db-share" aria-hidden="true">
          <i style={{ width: `${score}%` }} />
        </span>
        <span className="db-small">{band}</span>
      </td>
      <td>
        <ul className="db-plainlist">
          {(m.covered ?? []).map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </td>
      <td>
        <ul className="db-plainlist db-missing">
          {(m.missing ?? []).map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </td>
    </tr>
  );
}

/** A small "Resume match 58" tag for a job list row; links to the details. */
export function MatchTag({ jobId }: { jobId: string }) {
  const matches = useSource('resume_match');
  if (matches.status !== 'ok') return null;
  const m = matches.data.find((x) => x.job_id === jobId);
  if (!m || m.score === null) return null;
  return (
    <a className="db-chip db-chip-block db-match-tag" href="#resume-match" title={m.verdict}>
      Resume match {m.score}
    </a>
  );
}

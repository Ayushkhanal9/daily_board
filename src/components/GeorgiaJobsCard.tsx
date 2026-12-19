import { useSource, type Loaded } from '../lib/data';
import { DASH, day } from '../lib/format';
import type { GeorgiaJobRow } from '../lib/types';
import { MarkApplied } from './MarkApplied';
import { MatchTag } from './ResumeMatchCard';
import { Card, Chip, ExternalLink, FreshChip, ShowList, tableRows } from './ui';

const GEORGIA_LINK = /^https:\/\/georgia\.wd5\.myworkdayjobs\.com\//;

/** Days from today until a YYYY-MM-DD date (negative once it has passed). */
function daysUntil(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const end = new Date(y!, m! - 1, d!);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((end.getTime() - today.getTime()) / 86_400_000);
}

/** Live State of Georgia IT openings, Atlanta area first; the rest of the state is folded away. */
export function GeorgiaJobsCard() {
  const jobs = useSource('georgia_jobs');
  const near: Loaded<GeorgiaJobRow[]> =
    jobs.status === 'ok' ? { status: 'ok', data: jobs.data.filter((j) => j.area !== 'Elsewhere in Georgia') } : jobs;
  const far = jobs.status === 'ok' ? jobs.data.filter((j) => j.area === 'Elsewhere in Georgia') : [];

  return (
    <Card
      id="georgia-jobs"
      title="State of Georgia IT openings"
      chip={<FreshChip id="georgia_jobs" label="Team Georgia Careers" />}
      info="Read live from the State of Georgia's careers site (state agencies and technical colleges) through the same job search the site uses, so closed postings drop off. Teaching, tutoring and student-worker roles are left out. State applications usually close on the date shown, so apply before it."
    >
      <ShowList
        controls="georgia-jobs-table"
        show={
          near.status === 'ok'
            ? `Show ${near.data.length} Atlanta-area ${near.data.length === 1 ? 'opening' : 'openings'}`
            : 'Show openings'
        }
        hide="Hide openings"
      >
        <GeorgiaTable id="georgia-jobs-table" jobs={near} empty="No IT openings in the Atlanta area right now." />
      </ShowList>
      {far.length ? (
        <details className="db-datatable">
          <summary>
            Elsewhere in Georgia · {far.length} opening{far.length === 1 ? '' : 's'}
          </summary>
          <GeorgiaTable id="georgia-jobs-elsewhere" jobs={{ status: 'ok', data: far }} empty="" />
        </details>
      ) : null}
    </Card>
  );
}

function GeorgiaTable({ id, jobs, empty }: { id: string; jobs: Loaded<GeorgiaJobRow[]>; empty: string }) {
  return (
    <div className="db-scroll">
      <table className="db-table db-stack db-georgia" id={id}>
        <thead>
          <tr>
            <th>Role</th>
            <th>Where</th>
            <th>Pay</th>
            <th>Posted</th>
            <th>Level</th>
          </tr>
        </thead>
        <tbody>
          {tableRows(
            jobs,
            5,
            (rows) =>
              rows.map((j) => {
                const left = j.apply_by ? daysUntil(j.apply_by) : null;
                return (
                  <tr key={j.job_id}>
                    <td>
                      <ExternalLink href={j.url} allow={GEORGIA_LINK}>
                        {j.title}
                      </ExternalLink>
                      <span className="db-small">{j.agency || j.company}</span>
                      <MatchTag jobId={j.job_id} />
                      <MarkApplied job={{ ...j, source: 'Team Georgia Careers' }} list="State of Georgia" />
                    </td>
                    <td>
                      <span>{j.location || DASH}</span>
                      <span className="db-small">{j.area}</span>
                    </td>
                    <td className="db-pay">{j.pay || 'Not listed'}</td>
                    <td>
                      <span>{j.posted ? day(j.posted) : DASH}</span>
                      {j.apply_by ? (
                        <span className={left !== null && left <= 5 ? 'db-small db-watch' : 'db-small'}>
                          Apply by {day(j.apply_by)}
                          {left !== null && left >= 0 ? ` · ${left === 0 ? 'today' : `${left} day${left === 1 ? '' : 's'} left`}` : ''}
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <Chip tone={j.level === 'Fits your level' ? 'live' : undefined}>{j.level ?? DASH}</Chip>
                      {j.min_years ? <span className="db-small">Asks for {j.min_years}+ years</span> : null}
                    </td>
                  </tr>
                );
              }),
            empty,
          )}
        </tbody>
      </table>
    </div>
  );
}

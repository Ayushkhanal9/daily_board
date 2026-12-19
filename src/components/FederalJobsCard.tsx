import { useSource, type Loaded } from '../lib/data';
import { DASH, day } from '../lib/format';
import type { FederalJobRow } from '../lib/types';
import { MarkApplied } from './MarkApplied';
import { Card, Chip, ExternalLink, FreshChip, ShowList, tableRows } from './ui';

const USAJOBS_LINK = /^https:\/\/www\.usajobs\.gov\/job\/\d+$/;

/** Days from today until a YYYY-MM-DD date (negative once it has passed). */
function daysUntil(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const end = new Date(y!, m! - 1, d!);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((end.getTime() - today.getTime()) / 86_400_000);
}

const isSenior = (j: FederalJobRow) => j.level === 'Senior or stretch';

/** Federal IT openings around Atlanta that the public can apply to; senior grades are folded away. */
export function FederalJobsCard() {
  const jobs = useSource('federal_jobs');
  const near: Loaded<FederalJobRow[]> =
    jobs.status === 'ok' ? { status: 'ok', data: jobs.data.filter((j) => !isSenior(j)) } : jobs;
  const senior = jobs.status === 'ok' ? jobs.data.filter(isSenior) : [];

  return (
    <Card
      id="federal-jobs"
      title="Federal IT openings"
      chip={<FreshChip id="federal_jobs" label="USAJOBS" />}
      info="Read live from USAJOBS through the site's own job search: IT Specialist (2210) and Computer Assistant (0335) jobs in or negotiable to Atlanta, open to the public or recent graduates. Jobs open only to current federal employees are left out. GS-7 to GS-9 fits a bachelor's plus about a year of IT work; GS-11 and up asks for a year at the grade below. Federal resumes need month and year for every job, and many announcements close early once enough people apply."
    >
      <ShowList
        controls="federal-jobs-table"
        show={
          near.status === 'ok'
            ? `Show ${near.data.length} ${near.data.length === 1 ? 'opening' : 'openings'} at or near your level`
            : 'Show openings'
        }
        hide="Hide openings"
      >
        <FederalTable id="federal-jobs-table" jobs={near} empty="No federal IT openings at your level around Atlanta right now." />
      </ShowList>
      {senior.length ? (
        <details className="db-datatable">
          <summary>
            Senior grades · {senior.length} opening{senior.length === 1 ? '' : 's'}
          </summary>
          <FederalTable id="federal-jobs-senior" jobs={{ status: 'ok', data: senior }} empty="" />
        </details>
      ) : null}
    </Card>
  );
}

function FederalTable({ id, jobs, empty }: { id: string; jobs: Loaded<FederalJobRow[]>; empty: string }) {
  return (
    <div className="db-scroll">
      <table className="db-table db-stack db-georgia db-federal" id={id}>
        <thead>
          <tr>
            <th>Role</th>
            <th>Where</th>
            <th>Pay</th>
            <th>Apply by</th>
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
                      <ExternalLink href={j.url} allow={USAJOBS_LINK}>
                        {j.title}
                      </ExternalLink>
                      <span className="db-small">{j.agency ? `${j.agency}, ${j.company}` : j.company}</span>
                      {j.open_to?.length ? <span className="db-small">{j.open_to.join(' · ')}</span> : null}
                      <MarkApplied job={{ ...j, source: 'USAJOBS' }} list="Federal IT openings" />
                    </td>
                    <td>
                      <span>{j.location || DASH}</span>
                      <span className="db-small">{j.area}</span>
                    </td>
                    <td className="db-pay">
                      <span>{j.pay || 'Not listed'}</span>
                      {j.grade ? <span className="db-small">{j.grade}</span> : null}
                    </td>
                    <td>
                      <span>{j.apply_by ? day(j.apply_by) : DASH}</span>
                      {left !== null && left >= 0 ? (
                        <span className={left <= 5 ? 'db-small db-watch' : 'db-small'}>
                          {left === 0 ? 'Closes today' : `${left} day${left === 1 ? '' : 's'} left`}
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <Chip tone={j.level === 'Fits your level' ? 'live' : undefined}>{j.level ?? DASH}</Chip>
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

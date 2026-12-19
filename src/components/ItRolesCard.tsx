import { CAN_EDIT, TOP_PICKS, topPicks, useAppliedLog, useDismissedRoles } from '../lib/applied';
import { useSource } from '../lib/data';
import { DASH, day } from '../lib/format';
import type { ItRoleRow } from '../lib/types';
import { isZipSearch, jobLink } from '../lib/links';
import { Card, ExternalLink, FreshChip, ShowList, tableRows } from './ui';
import { MarkApplied } from './MarkApplied';
import { MatchTag } from './ResumeMatchCard';

export function ItRolesCard() {
  const roles = useSource('it_roles');
  const { rows: appliedRows } = useAppliedLog();
  const { rows: dismissedRows, busy, error, send } = useDismissedRoles();
  // Leave out picks you've applied to or aren't interested in; the next-ranked pick moves up into each gap.
  const picks = roles.status === 'ok' ? topPicks(roles.data, appliedRows, dismissedRows) : null;
  const open = roles.status === 'ok' && picks ? { ...roles, data: picks.shown } : roles;
  const shown = picks?.shown.length;
  const gaps = picks ? TOP_PICKS - picks.shown.length : 0;
  const left = [
    picks?.applied ? `${picks.applied} you've applied to` : '',
    picks?.dismissed ? `${picks.dismissed} you're not interested in` : '',
  ].filter(Boolean);
  const dismissedHere = roles.status === 'ok' ? dismissedRows.filter((d) => roles.data.some((r) => r.job_id === d.job_id)) : [];
  const dismiss = (job: ItRoleRow) => void send({ action: 'add', job_id: job.job_id, company: job.company, title: job.title });

  return (
    <Card
      id="it-roles"
      title={shown === undefined || shown === TOP_PICKS ? 'Top 10 IT support roles' : `Top IT support roles (${shown} open)`}
      chip={<FreshChip id="it_roles" label="Picked daily" />}
      info="Found by searching Indeed, Dice and ZipRecruiter through their connectors, plus your Glassdoor and LinkedIn alert emails, so removed listings can't appear. Ranked by fit with your IT support and engineering background, then pay, then recency. Roles you've applied to or marked Not interested are left out, and the next-ranked pick takes their place. Check the full posting with the employer before applying."
    >
      {left.length ? (
        <p className="db-note">
          Leaving out {left.join(' and ')}.
          {gaps > 0
            ? ` No spare picks left to fill ${gaps === 1 ? 'the gap' : `all ${gaps} gaps`}; the next daily list brings new ones.`
            : ' Lower-ranked picks moved up to fill the gaps.'}
        </p>
      ) : null}
      <ShowList
        controls="it-roles-table"
        show={shown === undefined ? 'Show roles' : `Show ${shown} ${shown === 1 ? 'role' : 'roles'}`}
        hide="Hide roles"
      >
        <div className="db-scroll">
          <table className="db-table db-stack db-roles" id="it-roles-table">
            <thead>
              <tr>
                <th className="num">#</th>
                <th>Role</th>
                <th>Where</th>
                <th>Pay</th>
                <th>Posted</th>
                <th>Why it's promising</th>
              </tr>
            </thead>
            <tbody>
              {tableRows(
                open,
                6,
                (rows) =>
                  rows.map((job, i) => (
                    <tr key={job.job_id}>
                      <td className="num db-rank">{i + 1}</td>
                      <td>
                        <ExternalLink href={jobLink(job)}>{job.title || 'Listing'}</ExternalLink>
                        <span className="db-small">{job.company}</span>
                        {isZipSearch(jobLink(job)) ? (
                          <span className="db-small">Opens a ZipRecruiter search; pick the {job.company} listing</span>
                        ) : null}
                        <MatchTag jobId={job.job_id} />
                        <span className="db-pick-actions">
                          <MarkApplied job={job} list="Top 10 IT picks" />
                          {CAN_EDIT ? (
                            <button
                              type="button"
                              className="db-btn db-btn-quiet"
                              disabled={busy}
                              aria-label={`Not interested in ${job.title} at ${job.company}`}
                              onClick={() => dismiss(job)}
                            >
                              Not interested
                            </button>
                          ) : null}
                        </span>
                      </td>
                      <td>
                        <span>{job.location || DASH}</span>
                        {job.setting ? <span className="db-small">{job.setting}</span> : null}
                      </td>
                      <td className="db-pay">{job.pay || 'Not listed'}</td>
                      <td>
                        <span>{job.posted ? day(job.posted) : DASH}</span>
                        {job.posted_note ? <span className="db-small">{job.posted_note}</span> : null}
                      </td>
                      <td>
                        {job.why}
                        {job.watch_out ? <span className="db-small db-watch">{job.watch_out}</span> : null}
                      </td>
                    </tr>
                  )),
                "Nothing left on today's list: you've applied to or passed on every pick.",
              )}
            </tbody>
          </table>
        </div>
      </ShowList>
      {error ? (
        <p className="db-error" role="alert">
          Couldn't save: {error}
        </p>
      ) : null}
      {dismissedHere.length ? (
        <details className="db-add">
          <summary>Not interested ({dismissedHere.length})</summary>
          <ul className="db-dismissed">
            {dismissedHere.map((d) => (
              <li key={d.job_id}>
                {d.title}
                {d.company ? <span className="db-small">{d.company}</span> : null}
                {CAN_EDIT ? (
                  <button
                    type="button"
                    className="db-link-btn"
                    disabled={busy}
                    onClick={() => void send({ action: 'remove', job_id: d.job_id })}
                  >
                    Undo
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Card>
  );
}

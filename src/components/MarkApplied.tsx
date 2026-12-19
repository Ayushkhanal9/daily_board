import { CAN_EDIT, findApplied, useAppliedLog } from '../lib/applied';
import { day } from '../lib/format';
import { Chip } from './ui';

/**
 * Shown under a listing in a job list: "Mark applied" adds it to your log,
 * "Applied Nov 12" shows it's there, and "Undo" removes a mark you made.
 */
export function MarkApplied({
  job,
  list,
}: {
  job: { job_id: string; company: string; title: string; source?: string; rank?: number; checked?: string };
  /** The list's name, e.g. "Top 10 IT picks". */
  list: string;
}) {
  const { applied, rows, busy, error, add, remove } = useAppliedLog();
  if (applied.status !== 'ok') return null;
  const match = findApplied(rows, job);

  if (match) {
    return (
      <span className="db-mark">
        <Chip tone="live">Applied {match.applied_on ? day(match.applied_on) : ''}</Chip>
        {CAN_EDIT && match.source === 'you' ? (
          <button type="button" className="db-link-btn" disabled={busy} onClick={() => void remove(match.id)}>
            Undo
          </button>
        ) : null}
        {error ? <span className="db-error">{error}</span> : null}
      </span>
    );
  }
  if (!CAN_EDIT) return null;

  const fromBoard = `${list}${job.rank ? `, #${job.rank}` : ''}${job.checked ? ` on ${day(job.checked)}` : ''}`;
  return (
    <span className="db-mark">
      <button
        type="button"
        className="db-btn"
        disabled={busy}
        onClick={() =>
          void add({ company: job.company, role: job.title, via: job.source || 'Other', from_board: fromBoard, job_id: job.job_id })
        }
      >
        Mark applied
      </button>
      {error ? <span className="db-error">{error}</span> : null}
    </span>
  );
}

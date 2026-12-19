import { CAN_EDIT, useAppliedLog } from '../lib/applied';
import { isClosed, matchesSearch, pipelineIsDead, sortPipeline, STATUS_OPTIONS } from '../lib/calc';
import { DASH, day, isYes } from '../lib/format';
import { calendarLink } from '../lib/links';
import { usePipeline } from '../lib/pipeline';
import type { PipelineRow } from '../lib/types';
import { useState } from 'react';
import { Card, Chip, ExternalLink, FreshChip, ScrollRows, SearchBox, StageCell, tableRows } from './ui';

const STEPS = ['Applied', 'Screening', 'Interviewing', 'Offer'];
const norm = (s: string | undefined) =>
  (s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function ApplicationsCard() {
  const { pipeline, setStatus, setDone, busy, error } = usePipeline();
  const log = useAppliedLog();
  const [query, setQuery] = useState('');
  const all = pipeline.status === 'ok' ? pipeline.data : [];
  const matching = all.filter((r) => matchesSearch(r, query));

  /** Saves your status, and mirrors it to the one applied-log row for the same company, if there's exactly one. */
  const choose = async (row: PipelineRow, value: string) => {
    const status = value === '' ? null : value;
    const ok = await setStatus(row, status);
    if (!ok) return;
    // "Gmail says" puts the log row back to Gmail's stage too.
    const mirrored = status ?? row.gmail_stage ?? null;
    if (!mirrored || !(STATUS_OPTIONS as readonly string[]).includes(mirrored)) return;
    const same = log.rows.filter((r) => norm(r.company) !== '' && norm(r.company) === norm(row.company));
    if (same.length === 1 && same[0]!.status !== mirrored) await log.update(same[0]!.id, { status: mirrored });
  };

  return (
    <Card
      id="applications"
      title="Your applications"
      chip={<FreshChip id="pipeline" label="Read from Gmail" />}
      info={
        CAN_EDIT
          ? 'Stages come from your recruiting emails each evening. Use the menu to mark one Rejected, Not pursuing or Closed (or any other stage); your choice sticks over what Gmail says, and "Gmail says" puts it back. "Mark done" clears Your move after you do the next step; it comes back if the employer writes again.'
          : undefined
      }
    >
      {error ? (
        <p className="db-error" role="alert">
          Couldn't save: {error}
        </p>
      ) : null}
      <SearchBox value={query} onChange={setQuery} controls="applications-table" shown={matching.length} total={all.length} />
      <ScrollRows rows={2}>
        <table className="db-table db-stack db-pipe" id="applications-table">
          <thead>
            <tr>
              <th>Company</th>
              <th>Role</th>
              <th>Stage</th>
              <th>Last email</th>
              <th>Next step</th>
            </tr>
          </thead>
          <tbody>
            {tableRows(pipeline, 5, (rows) => {
              const found = sortPipeline(rows).filter((r) => matchesSearch(r, query));
              if (!found.length) {
                return (
                  <tr>
                    <td colSpan={5} className="db-fail">
                      No applications match "{query.trim()}".
                    </td>
                  </tr>
                );
              }
              return found.map((row) => {
                const closed = isClosed(row.stage);
                const dead = !closed && pipelineIsDead(row);
                const shown = dead ? 'Closed' : row.stage;
                return (
                  <tr key={row.id} className={closed || dead ? 'is-closed' : undefined}>
                    <td className="db-tkr">{row.company || DASH}</td>
                    <td>{row.role || DASH}</td>
                    {CAN_EDIT ? (
                      <td>
                        <span className="db-stage">
                          <span className="db-dots" aria-hidden="true">
                            {STEPS.map((s, i) => (
                              <i key={s} className={i <= STEPS.indexOf(shown) ? 'on' : undefined} />
                            ))}
                          </span>
                          <select
                            className="db-select"
                            value={row.gmail_stage ? row.stage : ''}
                            disabled={busy || log.busy}
                            aria-label={`Status for ${row.company}, ${row.role}`}
                            onChange={(e) => void choose(row, e.target.value)}
                          >
                            <option value="">Gmail says: {dead ? 'Closed (no reply in 45 days)' : (row.gmail_stage ?? row.stage)}</option>
                            {STATUS_OPTIONS.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </span>
                        {row.gmail_stage ? (
                          <span className="db-small">
                            Set by you{row.set_on ? ` on ${day(row.set_on)}` : ''}; Gmail says {row.gmail_stage}
                          </span>
                        ) : !dead && row.detail ? (
                          <span className="db-small">{row.detail}</span>
                        ) : null}
                      </td>
                    ) : (
                      <StageCell stage={shown} detail={dead || row.gmail_stage ? undefined : row.detail} />
                    )}
                    <td>
                      {day(row.last_email)}
                      {row.found_at ? <span className="db-small">Found by the data sync before the evening refresh</span> : null}
                    </td>
                    <td>
                      {closed || dead ? DASH : row.next || DASH}
                      {!closed && !dead && calendarLink(row) ? (
                        <span className="db-cal">
                          <ExternalLink href={calendarLink(row)}>Add to calendar</ExternalLink>
                        </span>
                      ) : null}
                      {isYes(row.your_move) && !closed && !dead ? <Chip tone="move">Your move</Chip> : null}
                      {CAN_EDIT && isYes(row.your_move) && !closed && !dead ? (
                        <button
                          type="button"
                          className="db-link-btn"
                          disabled={busy}
                          aria-label={`Mark the next step for ${row.company}, ${row.role}, as done`}
                          onClick={() => void setDone(row, 'Done')}
                        >
                          Mark done
                        </button>
                      ) : null}
                      {row.done_on && !closed && !dead ? (
                        <span className="db-small">
                          {row.done_note && row.done_note !== 'Done' ? `You ${row.done_note}` : 'You did your part'} on {day(row.done_on)}
                          {CAN_EDIT ? (
                            <button type="button" className="db-link-btn" disabled={busy} onClick={() => void setDone(row, null)}>
                              Undo
                            </button>
                          ) : null}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                );
              });
            })}
          </tbody>
        </table>
      </ScrollRows>
    </Card>
  );
}

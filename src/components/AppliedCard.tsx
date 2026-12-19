import { useState, type FormEvent } from 'react';
import { CAN_EDIT, useAppliedLog } from '../lib/applied';
import {
  appliedCounts,
  appliedIsDead,
  appliedLastActivity,
  DEAD_AFTER_DAYS,
  isClosed,
  matchesSearch,
  sortApplied,
  STATUS_OPTIONS,
} from '../lib/calc';
import { count, day, DASH, todayLocal } from '../lib/format';
import type { AppliedRow } from '../lib/types';
import { Card, Chip, FreshChip, SearchBox, ShowList, tableRows, Val } from './ui';

const STAGES: readonly string[] = STATUS_OPTIONS;
const VIA = ['Indeed', 'Dice', 'LinkedIn', 'ZipRecruiter', 'Glassdoor', 'Employer site', 'Referral', 'Other'];

/** Every job you've applied to, with running counts. You can add, re-stage and remove rows here. */
export function AppliedCard() {
  const log = useAppliedLog();
  const [query, setQuery] = useState('');
  const all = log.applied.status === 'ok' ? log.applied.data : [];
  const matching = all.filter((r) => matchesSearch(r, query));
  const counts = log.applied.status === 'ok' ? appliedCounts(log.applied.data) : null;

  const stats: Array<[string, number | undefined]> = [
    ['Applied in all', counts?.total],
    ['Last 7 days', counts?.last7],
    ['Last 30 days', counts?.last30],
    ['From this board', counts?.fromBoard],
    ['Still open', counts?.open],
    [`No reply in ${DEAD_AFTER_DAYS}+ days`, counts?.dead],
  ];

  return (
    <Card
      id="applied"
      title="Jobs you applied to"
      chip={<FreshChip id="applied" label="Your log" />}
      info={
        CAN_EDIT
          ? `Rows come from two places: confirmation emails in Gmail (each sync adds new ones) and what you mark here. Use "Mark applied" in the job lists, add one below, change a status, or remove a row that isn't right. An open application with no email or update for ${DEAD_AFTER_DAYS} days counts as presumed dead until the employer writes again. Changes save to public/data/applied.json.`
          : 'Editing works when the board runs on your Mac with npm run dev.'
      }
    >
      <dl className="db-stats">
        {stats.map(([label, n]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <Val loaded={log.applied}>{() => count(n)}</Val>
            </dd>
          </div>
        ))}
      </dl>

      {CAN_EDIT ? <AddApplication onAdd={log.add} busy={log.busy} /> : null}
      {log.error ? (
        <p className="db-error" role="alert">
          Couldn't save: {log.error}
        </p>
      ) : null}

      <ShowList
        controls="applied-table"
        show={counts ? `Show all ${count(counts.total)} applications` : 'Show all applications'}
        hide="Hide applications"
      >
        <SearchBox value={query} onChange={setQuery} controls="applied-table" shown={matching.length} total={all.length} />
        <div className="db-scroll db-scroll-tall">
          <table className="db-table db-stack db-applied" id="applied-table">
            <thead>
              <tr>
                <th>Applied</th>
                <th>Company</th>
                <th>Role</th>
                <th>Status</th>
                <th>Via</th>
              </tr>
            </thead>
            <tbody>
              {tableRows(
                log.applied,
                5,
                (rows) => {
                  const found = sortApplied(rows).filter((r) => matchesSearch(r, query));
                  if (!found.length) {
                    return (
                      <tr>
                        <td colSpan={5} className="db-fail">
                          No applications match "{query.trim()}".
                        </td>
                      </tr>
                    );
                  }
                  return found.map((r) => (
                    <AppliedTableRow key={r.id} row={r} busy={log.busy} onUpdate={log.update} onRemove={log.remove} />
                  ));
                },
                'No applications logged yet.',
              )}
            </tbody>
          </table>
        </div>
      </ShowList>
    </Card>
  );
}

function AppliedTableRow({
  row: r,
  busy,
  onUpdate,
  onRemove,
}: {
  row: AppliedRow;
  busy: boolean;
  onUpdate: (id: string, patch: Partial<AppliedRow>) => Promise<boolean>;
  onRemove: (id: string) => Promise<boolean>;
}) {
  const dead = appliedIsDead(r);
  // A quiet application shows as Closed; an email or a status change brings it back.
  const shown = dead ? 'Closed' : r.status;
  const reached = STAGES.indexOf(shown);
  const label = `${r.company || 'Unnamed company'}, ${r.role}`;

  return (
    <tr className={isClosed(shown) ? 'is-closed' : undefined}>
      <td>{r.applied_on ? day(r.applied_on) : 'Date unknown'}</td>
      <td>
        {CAN_EDIT && !r.company ? (
          <CompanyInput onSave={(company) => onUpdate(r.id, { company })} busy={busy} role={r.role} />
        ) : (
          <span className={r.company ? 'db-tkr' : 'db-muted'}>{r.company || 'Not named in the email'}</span>
        )}
        {r.from_board ? (
          <Chip tone="live" className="db-chip-block">
            {r.from_board}
          </Chip>
        ) : null}
      </td>
      <td>
        {r.role || DASH}
        {r.note ? <span className="db-small">{r.note}</span> : null}
      </td>
      <td>
        <span className="db-stage">
          <span className="db-dots" aria-hidden="true">
            {STAGES.slice(0, 4).map((s, i) => (
              <i key={s} className={i <= reached && !isClosed(shown) ? 'on' : undefined} />
            ))}
          </span>
          {CAN_EDIT ? (
            <select
              className="db-select"
              value={STAGES.includes(shown) ? shown : 'Applied'}
              title={dead ? `Closed automatically: nothing since ${day((appliedLastActivity(r) ?? '').slice(0, 10))}` : undefined}
              disabled={busy}
              aria-label={`Status for ${label}`}
              onChange={(e) => void onUpdate(r.id, { status: e.target.value })}
            >
              {STAGES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          ) : (
            <span>{shown}</span>
          )}
        </span>
      </td>
      <td>
        <span>{r.via || DASH}</span>
        <span className="db-small">
          {r.source === 'you'
            ? 'Added by you'
            : r.source === 'ziprecruiter'
              ? 'From your ZipRecruiter list'
              : r.source === 'glassdoor'
                ? 'From your Glassdoor list'
                : 'From Gmail'}
        </span>
        {CAN_EDIT ? (
          <button
            type="button"
            className="db-link-btn"
            disabled={busy}
            aria-label={`Remove ${label}`}
            onClick={() => {
              if (window.confirm(`Remove "${label}" from your log?`)) void onRemove(r.id);
            }}
          >
            Remove
          </button>
        ) : null}
      </td>
    </tr>
  );
}

/** Lets you name the company on a row whose confirmation email didn't. */
function CompanyInput({ onSave, busy, role }: { onSave: (company: string) => Promise<boolean>; busy: boolean; role: string }) {
  const [value, setValue] = useState('');
  return (
    <form
      className="db-inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) void onSave(value.trim());
      }}
    >
      <input
        className="db-input"
        value={value}
        placeholder="Add company"
        aria-label={`Company for ${role}`}
        onChange={(e) => setValue(e.target.value)}
      />
      {value.trim() ? (
        <button type="submit" className="db-link-btn" disabled={busy}>
          Save
        </button>
      ) : null}
    </form>
  );
}

function AddApplication({
  onAdd,
  busy,
}: {
  onAdd: (row: Omit<AppliedRow, 'id' | 'thread_ids' | 'status' | 'from_board'>) => Promise<boolean>;
  busy: boolean;
}) {
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [via, setVia] = useState('Indeed');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!role.trim()) return;
    const ok = await onAdd({
      company: company.trim(),
      role: role.trim(),
      applied_on: date || null,
      via,
    });
    if (ok) {
      setCompany('');
      setRole('');
    }
  };

  return (
    <details className="db-add">
      <summary>Add an application</summary>
      <form className="db-form" onSubmit={(e) => void submit(e)}>
        <label>
          Company
          <input className="db-input" value={company} onChange={(e) => setCompany(e.target.value)} />
        </label>
        <label>
          Role
          <input className="db-input" value={role} required onChange={(e) => setRole(e.target.value)} />
        </label>
        <label>
          Applied on
          <input className="db-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label>
          Via
          <select className="db-select" value={via} onChange={(e) => setVia(e.target.value)}>
            {VIA.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="db-btn" disabled={busy || !role.trim()}>
          Add to log
        </button>
      </form>
    </details>
  );
}

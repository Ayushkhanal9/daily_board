/** Reading and editing your applied-jobs log (public/data/applied.json) from the page. */

import { useCallback, useState } from 'react';
import { useReload, useSource } from './data';
import { todayLocal } from './format';
import type { AppliedRow } from './types';

/** Saving works only under `npm run dev`, where vite.config.ts serves /api/applied. */
export const CAN_EDIT = import.meta.env.DEV;

export type NewApplication = Pick<AppliedRow, 'company' | 'role' | 'via'> &
  Partial<Pick<AppliedRow, 'applied_on' | 'from_board' | 'note' | 'job_id' | 'status'>>;

type Change =
  { action: 'add'; row: NewApplication } | { action: 'update'; id: string; patch: Partial<AppliedRow> } | { action: 'remove'; id: string };

const norm = (s: string | undefined) =>
  (s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** The log row for a board listing: same listing id, or same company and role. */
export function findApplied(rows: AppliedRow[], job: { job_id: string; company: string; title: string }) {
  return rows.find(
    (r) => r.job_id === job.job_id || (norm(r.company) !== '' && norm(r.company) === norm(job.company) && norm(r.role) === norm(job.title)),
  );
}

export function useAppliedLog() {
  const applied = useSource('applied');
  const reload = useReload();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = useCallback(
    async (change: Change) => {
      setBusy(true);
      setError(null);
      try {
        const res = await fetch('/api/applied', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(change),
        });
        if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
        await reload('applied');
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [reload],
  );

  return {
    applied,
    rows: applied.status === 'ok' ? applied.data : [],
    busy,
    error,
    add: (row: NewApplication) => send({ action: 'add', row: { applied_on: todayLocal(), status: 'Applied', ...row } }),
    update: (id: string, patch: Partial<AppliedRow>) => send({ action: 'update', id, patch }),
    remove: (id: string) => send({ action: 'remove', id }),
  };
}

/** How many picks the Top IT roles list shows. */
export const TOP_PICKS = 10;

/**
 * The Top 10 IT picks as the page shows them: by rank, leaving out roles you've applied to or marked
 * "Not interested", so each one hidden lets the next-ranked pick (a spare beyond #10, when the list has them) move up.
 */
export function topPicks<T extends { job_id: string; company: string; title: string; rank?: number }>(
  jobs: T[],
  applied: AppliedRow[],
  dismissed: { job_id: string }[],
  n = TOP_PICKS,
) {
  const skip = new Set(dismissed.map((d) => d.job_id));
  const ranked = jobs.slice().sort((a, b) => (a.rank || 99) - (b.rank || 99));
  const isApplied = ranked.filter((j) => findApplied(applied, j)).length;
  const isDismissed = ranked.filter((j) => skip.has(j.job_id) && !findApplied(applied, j)).length;
  const open = ranked.filter((j) => !skip.has(j.job_id) && !findApplied(applied, j));
  return { shown: open.slice(0, n), spare: Math.max(0, open.length - n), applied: isApplied, dismissed: isDismissed };
}

/** "Not interested" on a Top 10 IT pick: saved to public/data/dismissed_roles.json through /api/dismissed-roles. */
export function useDismissedRoles() {
  const dismissed = useSource('dismissed_roles');
  const reload = useReload();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = useCallback(
    async (change: { action: 'add'; job_id: string; company: string; title: string } | { action: 'remove'; job_id: string }) => {
      setBusy(true);
      setError(null);
      try {
        const res = await fetch('/api/dismissed-roles', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(change),
        });
        if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
        await reload('dismissed_roles');
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [reload],
  );

  return { rows: dismissed.status === 'ok' ? dismissed.data : [], busy, error, send };
}

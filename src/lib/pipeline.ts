/**
 * "Your applications" with your own status choices applied on top of what Gmail says.
 * pipeline.json is rebuilt from Gmail every evening; pipeline_overrides.json holds your choices and wins.
 */

import { useCallback, useMemo, useState } from 'react';
import { useReload, useSource, useSourceMeta, type Loaded } from './data';
import type { PipelineDoneRow, PipelineLocalRow, PipelineOverrideRow, PipelineRow } from './types';

const words = (s: string | undefined) =>
  (s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w && !['llc', 'inc', 'corp', 'corporation', 'co', 'ltd', 'the', 'and', 'of', 'a'].includes(w));

/**
 * True when two rows are the same application: the same id, or the same company (ignoring LLC, Inc and the like)
 * and roles that share at least 60% of their words (or one role's words all appear in the other's).
 * Two different roles at one company (say, four openings at one employer) stay apart.
 */
export function sameApplication(a: PipelineRow, b: PipelineRow): boolean {
  if (a.id === b.id) return true;
  const ca = words(a.company).join(' ');
  if (!ca || ca !== words(b.company).join(' ')) return false;
  const ra = new Set(words(a.role));
  const rb = new Set(words(b.role));
  if (!ra.size || !rb.size) return false;
  const shared = [...ra].filter((w) => rb.has(w)).length;
  return shared === ra.size || shared === rb.size || shared / new Set([...ra, ...rb]).size >= 0.6;
}

/**
 * Adds what the local sync found in Gmail (pipeline_local.json) to the evening refresh's rows.
 * A local row replaces the board's row for the same application while its last_email is newer, or on the same
 * day when the sync found it after the board's copy was written (`boardAt`, the pipeline's updated time), so a
 * reply later that day still shows. An application the board doesn't have yet is added.
 */
export function mergeLocal(rows: PipelineRow[], local: PipelineLocalRow[], boardAt?: string): PipelineRow[] {
  const out = rows.slice();
  for (const l of local) {
    const i = out.findIndex((r) => sameApplication(r, l));
    if (i < 0) out.push(l);
    else if (localWins(l, out[i]!, boardAt)) out[i] = { ...out[i]!, ...l, id: out[i]!.id };
  }
  return out;
}

function localWins(l: PipelineLocalRow, board: PipelineRow, boardAt?: string): boolean {
  const a = l.last_email ?? '';
  const b = board.last_email ?? '';
  if (a !== b) return a > b;
  return !!boardAt && !!l.found_at && Date.parse(l.found_at) > Date.parse(boardAt);
}

/** Pipeline rows with your chosen status as `stage`; `gmail_stage` keeps what Gmail said. */
export function mergeOverrides(rows: PipelineRow[], overrides: PipelineOverrideRow[]): PipelineRow[] {
  const byId = new Map(overrides.map((o) => [o.id, o]));
  return rows.map((r) => {
    const o = byId.get(r.id);
    return o ? { ...r, stage: o.status, gmail_stage: r.stage, set_on: o.set_on } : r;
  });
}

/**
 * Hides "Your move" on rows whose next step you've finished, until a newer email from the employer
 * (a later last_email) brings a new next step.
 */
export function mergeDone(rows: PipelineRow[], done: PipelineDoneRow[]): PipelineRow[] {
  const byId = new Map(done.map((d) => [d.id, d]));
  return rows.map((r) => {
    const d = byId.get(r.id);
    if (!d || (r.last_email && r.last_email > d.done_on)) return r;
    return { ...r, your_move: false, next: 'Waiting to hear back', done_on: d.done_on, done_note: d.note };
  });
}

export function usePipeline() {
  const raw = useSource('pipeline');
  const overrides = useSource('pipeline_overrides');
  const done = useSource('pipeline_done');
  const local = useSource('pipeline_local');
  const boardAt = useSourceMeta('pipeline')?.updated?.at;
  const reload = useReload();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A missing overrides file just means you haven't chosen any statuses yet.
  const pipeline: Loaded<PipelineRow[]> = useMemo(() => {
    if (raw.status !== 'ok') return raw;
    if (overrides.status === 'loading' || done.status === 'loading' || local.status === 'loading') return { status: 'loading' };
    const found = mergeLocal(raw.data, local.status === 'ok' ? local.data : [], boardAt);
    const merged = mergeOverrides(found, overrides.status === 'ok' ? overrides.data : []);
    return { status: 'ok', data: mergeDone(merged, done.status === 'ok' ? done.data : []) };
  }, [raw, overrides, done, local, boardAt]);

  /** Sets your status for a row; null goes back to what Gmail says. */
  const setStatus = useCallback(
    async (row: PipelineRow, status: string | null) => {
      setBusy(true);
      setError(null);
      try {
        const res = await fetch('/api/pipeline-status', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: row.id, company: row.company, role: row.role, status }),
        });
        if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
        await reload('pipeline_overrides');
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

  /** Marks a row's next step done (with a short note), or undoes that. */
  const setDone = useCallback(
    async (row: PipelineRow, note: string | null) => {
      setBusy(true);
      setError(null);
      try {
        const res = await fetch('/api/pipeline-done', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(note === null ? { id: row.id, undo: true } : { id: row.id, company: row.company, role: row.role, note }),
        });
        if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
        await reload('pipeline_done');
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

  return { pipeline, setStatus, setDone, busy, error };
}

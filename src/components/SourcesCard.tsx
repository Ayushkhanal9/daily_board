import { useState } from 'react';
import { useSourcesFile, type Loaded } from '../lib/data';
import { isStale } from '../lib/calc';
import { DASH, stampTime } from '../lib/format';
import type { SourceMeta } from '../lib/types';
import { Chip, ExternalLink, tableRows } from './ui';

const CLAUDE_LINK = /^https:\/\/claude\.ai\//;
const OPEN_KEY = 'daily-board:sources-open';

/** Remembers in this browser whether you left the card open. Storage can be blocked, so every access is guarded. */
function useRememberedOpen(): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(OPEN_KEY) === '1';
    } catch {
      return false;
    }
  });
  const set = (value: boolean) => {
    setOpen(value);
    try {
      localStorage.setItem(OPEN_KEY, value ? '1' : '0');
    } catch {
      /* not remembered; still works for this visit */
    }
  };
  return [open, set];
}

/** Where each number comes from and how fresh it is. Collapsed by default; the summary still flags anything out of date. */
export function SourcesCard() {
  const file = useSourcesFile();
  const rows: Loaded<SourceMeta[]> = file.status === 'ok' ? { status: 'ok', data: file.data.sources } : file;
  const stale = file.status === 'ok' ? file.data.sources.filter((s) => !s.sample && isStale(s.updated?.at, s.staleAfterHours)) : [];
  const [open, setOpen] = useRememberedOpen();

  return (
    <section className="db-card" id="sources" aria-labelledby="sources-title">
      <details className="db-collapse" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="db-card-head">
          <h3 id="sources-title">
            <span className="db-caret" aria-hidden="true" />
            Where this data comes from
          </h3>
          <span className="db-chips">
            {stale.length ? (
              <Chip tone="warn" title={stale.map((s) => s.title).join(', ')}>
                {stale.length} out of date
              </Chip>
            ) : file.status === 'ok' ? (
              <Chip tone="live">All current</Chip>
            ) : null}
            {file.status === 'ok' ? <Chip>Synced {stampTime(file.data.syncedAt)}</Chip> : null}
          </span>
        </summary>

        <div className="db-collapse-body">
          <div className="db-scroll">
            <table className="db-table db-stack db-sources" id="sources-table">
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Updated</th>
                  <th>By</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {tableRows(rows, 4, (data) =>
                  data.map((s) => {
                    const old = isStale(s.updated?.at, s.staleAfterHours);
                    return (
                      <tr key={s.id}>
                        <td>
                          <span className="db-tkr">{s.title}</span>
                          {s.description ? <span className="db-small">{s.description}</span> : null}
                        </td>
                        <td>{stampTime(s.updated?.at)}</td>
                        <td>{s.updated?.by ?? DASH}</td>
                        <td>
                          {s.sample ? (
                            <Chip tone="sample">Sample</Chip>
                          ) : old ? (
                            <Chip tone="warn">Out of date</Chip>
                          ) : (
                            <Chip tone="live">Current</Chip>
                          )}
                        </td>
                      </tr>
                    );
                  }),
                )}
              </tbody>
            </table>
          </div>
          <p className="db-note">
            Each file in <code>public/data</code> is a copy of a source on your{' '}
            <ExternalLink href={file.status === 'ok' ? file.data.board : undefined} allow={CLAUDE_LINK}>
              claude.ai board
            </ExternalLink>
            , except the Gmail snapshots and the local files (your log, Georgia openings, matches and history). Ask Claude
            to sync the board data to bring them up to date.
          </p>
        </div>
      </details>
    </section>
  );
}

/** Small building blocks shared by every section. */

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useSourceMeta, type Loaded } from '../lib/data';
import { isStale } from '../lib/calc';
import { cx, DASH, stamp, stampTime } from '../lib/format';
import type { SourceId } from '../lib/types';

export function Card({
  id,
  title,
  chip,
  note,
  info,
  children,
}: {
  id: string;
  title: string;
  chip?: ReactNode;
  note?: ReactNode;
  /** Help text kept behind a circled "i" beside the title instead of printed under the card. */
  info?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="db-card" id={id} aria-labelledby={`${id}-title`}>
      <div className="db-card-head">
        <span className="db-card-title">
          <h3 id={`${id}-title`}>{title}</h3>
          {info ? (
            <details className="db-info">
              <summary aria-label={`About ${title}`} title={`About ${title}`}>
                i
              </summary>
              <p className="db-note">{info}</p>
            </details>
          ) : null}
        </span>
        {chip}
      </div>
      {children}
      {note ? <p className="db-note">{note}</p> : null}
    </section>
  );
}

export type ChipTone = 'live' | 'sample' | 'move' | 'warn';

export function Chip({ tone, title, className, children }: { tone?: ChipTone; title?: string; className?: string; children: ReactNode }) {
  return (
    <span className={cx('db-chip', tone && `is-${tone}`, className)} title={title}>
      {children}
    </span>
  );
}

/** A chip naming a source and the day it was last updated, flagged when it's out of date. */
export function FreshChip({ id, label }: { id: SourceId; label: string }) {
  const meta = useSourceMeta(id);
  const at = meta?.updated?.at;
  const stale = isStale(at, meta?.staleAfterHours);
  const tone: ChipTone = meta?.sample ? 'sample' : stale ? 'warn' : 'live';
  return (
    <Chip tone={tone} title={meta?.updated ? `Updated ${stampTime(at)} by ${meta.updated.by}` : undefined}>
      {label}
      {at ? ` · ${stamp(at)}` : ''}
      {stale ? ' · out of date' : ''}
    </Chip>
  );
}

export function Tile({ id, label, children }: { id: string; label: ReactNode; children: ReactNode }) {
  return (
    <div className="db-tile" id={id}>
      <div className="db-tile-label">{label}</div>
      {children}
    </div>
  );
}

/** Renders a value once its source has loaded: a placeholder while loading, a dash if it failed. */
export function Val<T>({ loaded, children }: { loaded: Loaded<T>; children: (data: T) => ReactNode }) {
  if (loaded.status === 'loading') return <span className="db-skeleton">{DASH}</span>;
  if (loaded.status !== 'ok') return <>{DASH}</>;
  return <>{children(loaded.data)}</>;
}

/** Table body content for a source: its rows, or one full-width row saying why there are none. */
export function tableRows<T>(
  loaded: Loaded<T[]>,
  cols: number,
  render: (rows: T[]) => ReactNode,
  emptyText = 'Nothing in the latest check.',
): ReactNode {
  const message = (text: string) => (
    <tr>
      <td colSpan={cols} className="db-fail">
        {text}
      </td>
    </tr>
  );
  if (loaded.status === 'loading') {
    return (
      <tr>
        <td colSpan={cols} className="db-skeleton db-skeleton-row" />
      </tr>
    );
  }
  if (loaded.status === 'missing') return message('No data yet. Sync the board data to fill this in.');
  if (loaded.status === 'error') return message(`Failed to load (${loaded.message}).`);
  if (!loaded.data.length) return message(emptyText);
  return render(loaded.data);
}

/** A link that only renders when the URL matches what this column should hold. */
export function ExternalLink({ href, allow = /^https:\/\//, children }: { href?: string; allow?: RegExp; children: ReactNode }) {
  if (!href || !allow.test(href)) return <>{children}</>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

const STAGES = ['Applied', 'Screening', 'Interviewing', 'Offer'];

/** A stage name with progress dots: Applied, Screening, Interviewing, Offer. */
export function StageCell({ stage, detail }: { stage: string; detail?: string }) {
  const reached = STAGES.indexOf(stage);
  return (
    <td>
      <span className="db-stage">
        <span className="db-dots" aria-hidden="true">
          {STAGES.map((s, i) => (
            <i key={s} className={i <= reached ? 'on' : undefined} />
          ))}
        </span>
        <span>{stage || DASH}</span>
      </span>
      {detail ? <span className="db-small">{detail}</span> : null}
    </td>
  );
}

/**
 * A table box that shows its first `rows` rows and scrolls for the rest. Rows differ in height, so it
 * measures where the last visible row ends (again whenever the table resizes) rather than guessing pixels.
 */
export function ScrollRows({ rows, children }: { rows: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [cap, setCap] = useState<{ height?: number; more: number }>({ more: 0 });

  useLayoutEffect(() => {
    const box = ref.current;
    const table = box?.querySelector('table');
    if (!box || !table) return;
    const measure = () => {
      const trs = box.querySelectorAll('tbody tr');
      if (trs.length <= rows) return setCap({ more: 0 });
      const end = trs[rows - 1]!.getBoundingClientRect().bottom - box.getBoundingClientRect().top + box.scrollTop;
      setCap({ height: Math.ceil(end), more: trs.length - rows });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(table);
    return () => watch.disconnect();
  }, [rows]);

  return (
    <>
      <div ref={ref} className="db-scroll db-scroll-rows" style={cap.height ? { maxHeight: cap.height } : undefined}>
        {children}
      </div>
      {cap.more ? <p className="db-small db-scroll-more">Scroll for {cap.more} more</p> : null}
    </>
  );
}

/** A search field for a list of applications: filters by company or role as you type. */
export function SearchBox({
  value,
  onChange,
  controls,
  shown,
  total,
}: {
  value: string;
  onChange: (value: string) => void;
  /** id of the table it filters. */
  controls: string;
  shown?: number;
  total?: number;
}) {
  return (
    <div className="db-search">
      <input
        className="db-input"
        type="search"
        placeholder="Search company or role"
        aria-label="Search applications by company or role"
        aria-controls={controls}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value.trim() && total !== undefined ? (
        <span className="db-small" role="status">
          {shown} of {total} match
        </span>
      ) : null}
    </div>
  );
}

/** A list that stays folded away until you ask for it, to keep the page short. `controls` is the id of the table inside. */
export function ShowList({ controls, show, hide, children }: { controls: string; show: string; hide: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="db-btn db-show-all" aria-expanded={open} aria-controls={controls} onClick={() => setOpen((v) => !v)}>
        {open ? hide : show}
      </button>
      {open ? children : null}
    </>
  );
}

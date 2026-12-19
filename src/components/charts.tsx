/** Charts shared by more than one card: weekly bars and the small tile line. d3 for scales and shapes, React for the SVG. */

import { useRef, useState, type PointerEvent } from 'react';
import { max } from 'd3-array';
import { scaleBand, scaleLinear } from 'd3-scale';
import { line } from 'd3-shape';
import type { WeekCount } from '../lib/calc';
import { count, day } from '../lib/format';
import { useElementWidth } from '../lib/useElementWidth';

const BAR_H = 160;
const BAR_TOP = 18;
const BAR_BOTTOM = 22;

/**
 * Bars per week with a hover tooltip and a table view. `noun` names one unit ("application", "workout day");
 * `title` starts the screen-reader summary ("Applications sent per week").
 */
export function WeeklyBars({
  weeks,
  noun = ['application', 'applications'],
  title = 'Applications sent per week',
  column = 'Applications',
  max: fixedMax,
}: {
  weeks: WeekCount[];
  noun?: [string, string];
  title?: string;
  column?: string;
  /** A fixed top for the y-axis, such as 7 for days in a week. */
  max?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const width = Math.max(280, useElementWidth(ref));
  const [hover, setHover] = useState<number | null>(null);
  const left = 26;
  const x = scaleBand<string>()
    .domain(weeks.map((w) => w.week))
    .range([left, width])
    .paddingInner(0.25);
  const top = fixedMax ?? Math.max(4, max(weeks, (w) => w.count) ?? 0);
  const y = scaleLinear()
    .domain([0, top])
    .range([BAR_H - BAR_BOTTOM, BAR_TOP]);
  // A fixed top (7 days in a week) stays exact; otherwise round it up to a clean number.
  if (fixedMax === undefined) y.nice(4);
  const ticks = y.ticks(4).filter(Number.isInteger);
  const h = hover === null ? undefined : weeks[hover];
  const total = weeks.reduce((s, w) => s + w.count, 0);
  const labelEvery = width < 480 ? 3 : width < 720 ? 2 : 1;

  const onPointer = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
    if (!box?.width) return;
    const px = (e.clientX - box.left) * (width / box.width);
    const step = x.step();
    const i = Math.floor((px - left + (step * x.paddingInner()) / 2) / step);
    setHover(i >= 0 && i < weeks.length ? i : null);
  };

  return (
    <>
      <div className="db-chart db-chart-short" ref={ref}>
        <svg
          width="100%"
          height={BAR_H}
          viewBox={`0 0 ${width} ${BAR_H}`}
          role="img"
          aria-label={`${title} over the last ${weeks.length} weeks: ${total} in all, ${weeks.at(-1)?.count ?? 0} this week.`}
        >
          <g className="db-grid">
            {ticks.map((t) => (
              <line key={t} x1={left} x2={width} y1={y(t)} y2={y(t)} />
            ))}
          </g>
          <g className="db-axis">
            {ticks.map((t) => (
              <text key={t} x={left - 6} y={y(t)} dy="0.32em" textAnchor="end">
                {t}
              </text>
            ))}
            {weeks.map((w, i) =>
              i % labelEvery === (weeks.length - 1) % labelEvery ? (
                <text key={w.week} x={(x(w.week) ?? 0) + x.bandwidth() / 2} y={BAR_H - 6} textAnchor="middle">
                  {day(w.week)}
                </text>
              ) : null,
            )}
          </g>
          {weeks.map((w, i) => {
            const bx = x(w.week) ?? 0;
            const by = y(w.count);
            const bh = BAR_H - BAR_BOTTOM - by;
            return (
              <g key={w.week}>
                {w.count > 0 ? (
                  <path
                    className={hover === i ? 'db-bar is-hover' : 'db-bar'}
                    d={roundedTop(bx, by, x.bandwidth(), bh, Math.min(4, x.bandwidth() / 2))}
                  />
                ) : null}
                {i === weeks.length - 1 || hover === i ? (
                  <text className="db-endlabel" x={bx + x.bandwidth() / 2} y={by - 5} textAnchor="middle">
                    {w.count}
                  </text>
                ) : null}
              </g>
            );
          })}
          <rect
            className="db-hit"
            x={left}
            y={0}
            width={width - left}
            height={BAR_H}
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
        {h ? (
          <div className="db-tip" style={{ left: Math.max(0, Math.min(width - 150, (x(h.week) ?? 0) - 40)) }} aria-hidden="true">
            <strong>Week of {day(h.week)}</strong>
            <br />
            <span>
              {h.count} {h.count === 1 ? noun[0] : noun[1]}
            </span>
          </div>
        ) : null}
      </div>
      <details className="db-datatable">
        <summary>Show these weeks as a table</summary>
        <div className="db-scroll">
          <table className="db-table">
            <thead>
              <tr>
                <th>Week of</th>
                <th className="num">{column}</th>
              </tr>
            </thead>
            <tbody>
              {weeks
                .slice()
                .reverse()
                .map((w) => (
                  <tr key={w.week}>
                    <td>{day(w.week)}</td>
                    <td className="num">{w.count}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

/** A bar whose top corners are rounded and whose base sits square on the axis. */
export function roundedTop(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

/** A small line with a hover readout, for tiles. `format` prints a value (whole numbers by default). */
export function MiniLine({
  points,
  label,
  format = count,
}: {
  points: Array<{ date: string; value: number }>;
  label: string;
  format?: (v: number) => string;
}) {
  const W = 120;
  const H = 30;
  const [hover, setHover] = useState<number | null>(null);
  const vals = points.map((p) => p.value);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const x = scaleLinear()
    .domain([0, points.length - 1])
    .range([2, W - 4]);
  const y = scaleLinear()
    .domain(lo === hi ? [lo - 1, hi + 1] : [lo, hi])
    .range([H - 3, 3]);
  const d = line<{ value: number }>()
    .x((_, i) => x(i))
    .y((p) => y(p.value))(points);
  const hp = hover === null ? undefined : points[hover];
  return (
    <div className="db-spark">
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${label} from ${day(points[0]!.date)} to ${day(points.at(-1)!.date)}`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setHover(Math.max(0, Math.min(points.length - 1, Math.round(x.invert((e.clientX - box.left) * (W / box.width))))));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <path className="db-line is-thin" d={d ?? ''} />
        <circle className="db-dot-fill" cx={x(points.length - 1)} cy={y(points.at(-1)!.value)} r={2.5} />
        {hp ? <circle className="db-dot-ink" cx={x(hover!)} cy={y(hp.value)} r={2.5} /> : null}
      </svg>
      {hp ? <span className="db-small">{`${day(hp.date)}: ${format(hp.value)}`}</span> : null}
    </div>
  );
}

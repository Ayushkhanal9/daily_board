import { useState, type PointerEvent } from 'react';
import { bisector, extent } from 'd3-array';
import { scaleLinear, scaleUtc } from 'd3-scale';
import { area, line } from 'd3-shape';
import type { Point } from '../lib/calc';
import { day, usd } from '../lib/format';

const W = 96;
const H = 28;
const bisectDate = bisector<Point, Date>((d) => d.date).center;

/** A small trend line for a table row. Pointing at it shows that session's close. */
export function Sparkline({ ticker, series }: { ticker: string; series: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);

  if (series.length < 10) {
    return (
      <span className="db-small">
        {series.length ? `${series.length} close${series.length === 1 ? '' : 's'} on file` : 'No closes on file'}
      </span>
    );
  }

  const first = series[0]!;
  const last = series[series.length - 1]!;
  const [lo = 0, hi = 1] = extent(series, (d) => d.close);
  const sx = scaleUtc().domain([first.date, last.date]).range([1, W - 4]);
  const sy = scaleLinear().domain([lo, hi]).range([H - 3, 3]);
  const linePath = line<Point>()
    .x((d) => sx(d.date))
    .y((d) => sy(d.close))(series);
  const areaPath = area<Point>()
    .x((d) => sx(d.date))
    .y0(H)
    .y1((d) => sy(d.close))(series);

  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    setHover(bisectDate(series, sx.invert((e.clientX - box.left) * (W / box.width))));
  };
  const h = hover === null ? undefined : series[hover];

  return (
    <div className="db-spark">
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${ticker} closes from ${day(first.date)} to ${day(last.date)}`}
        onPointerMove={onPointer}
        onPointerLeave={() => setHover(null)}
      >
        <path className="db-area" d={areaPath ?? ''} />
        <path className="db-line is-thin" d={linePath ?? ''} />
        <circle className="db-dot-fill" cx={sx(last.date)} cy={sy(last.close)} r={2.5} />
        {h ? <circle className="db-dot-ink" cx={sx(h.date)} cy={sy(h.close)} r={2.5} /> : null}
      </svg>
      <span className="db-small">{h ? `${day(h.date)}: ${usd(h.close)}` : `from ${day(first.date)}`}</span>
    </div>
  );
}

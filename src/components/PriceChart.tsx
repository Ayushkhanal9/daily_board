import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { bisector, extent } from 'd3-array';
import { scaleLinear, scaleUtc } from 'd3-scale';
import { area, line } from 'd3-shape';
import { useSource } from '../lib/data';
import { closes, type Point } from '../lib/calc';
import { cx, day, num, pct1, pct2, tone, usd, usdWhole } from '../lib/format';
import { useElementWidth } from '../lib/useElementWidth';
import { Card, FreshChip } from './ui';

const HEIGHT = 220;
const TOP = 14;
const BOTTOM = 26;
/** Rough width of one 12.5px tabular digit, used to size the margins for the axis and end labels. */
const CHAR_W = 7.2;

const bisectDate = bisector<Point, Date>((d) => d.date).center;
const vsCost = (close: number, cost: number) => Math.round((close / cost - 1) * 1000) / 10;

/** One ticker's daily closes with your average cost as a dashed reference line. */
export function PriceChartCard({ ticker = 'NVDA' }: { ticker?: string }) {
  const quotes = useSource('quotes');
  const holdings = useSource('holdings');
  const series = useMemo(() => (quotes.status === 'ok' ? closes(quotes.data, ticker) : []), [quotes, ticker]);
  const cost = holdings.status === 'ok' ? num(holdings.data.find((h) => h.ticker === ticker)?.avg_cost) : null;

  let body: ReactNode;
  if (quotes.status === 'loading') body = <div className="db-chart db-skeleton" />;
  else if (quotes.status === 'missing') body = <p className="db-fail">No data yet. Sync the board data to fill this in.</p>;
  else if (quotes.status === 'error') body = <p className="db-fail">Failed to load ({quotes.message}).</p>;
  else if (series.length < 2) body = <p className="db-fail">Not enough closes on file yet.</p>;
  else body = <PriceChart ticker={ticker} series={series} cost={cost} />;

  return (
    <Card
      id="price-chart"
      title={`${ticker} daily closes against your average cost`}
      chip={<FreshChip id="quotes" label="Daily closes" />}
    >
      {body}
      {series.length >= 2 ? (
        <details className="db-datatable">
          <summary>Show these closes as a table</summary>
          <div className="db-scroll">
            <table className="db-table">
              <thead>
                <tr>
                  <th>Session</th>
                  <th className="num">Close</th>
                  <th className="num">Day</th>
                  {cost !== null ? <th className="num">vs. your cost</th> : null}
                </tr>
              </thead>
              <tbody>
                {series
                  .slice()
                  .reverse()
                  .map((d) => (
                    <tr key={d.date.toISOString()}>
                      <td>{day(d.date)}</td>
                      <td className="num">{usd(d.close)}</td>
                      <td className={cx('num', tone(d.change))}>{pct2(d.change)}</td>
                      {cost !== null ? (
                        <td className={cx('num', tone(vsCost(d.close, cost)))}>{pct1(vsCost(d.close, cost))}</td>
                      ) : null}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </Card>
  );
}

function PriceChart({ ticker, series, cost }: { ticker: string; series: Point[]; cost: number | null }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const width = Math.max(280, useElementWidth(wrapRef));
  const [hover, setHover] = useState<number | null>(null);

  const first = series[0]!;
  const last = series[series.length - 1]!;
  const [lo = 0, hi = 1] = extent([...series.map((d) => d.close), ...(cost !== null ? [cost] : [])]);
  const y = scaleLinear().domain([lo, hi]).nice(4).range([HEIGHT - BOTTOM, TOP]);
  const yTicks = y.ticks(4);
  const left = Math.ceil(Math.max(...yTicks.map((t) => usdWhole(t).length)) * CHAR_W) + 10;
  const endText = usd(last.close);
  const right = Math.ceil(endText.length * CHAR_W) + 14;
  const x = scaleUtc().domain([first.date, last.date]).range([left, width - right]);
  const plotWidth = Math.max(0, width - right - left);

  // Evenly spaced session labels: 2 to 6 of them, about 90px apart.
  const xCount = Math.max(2, Math.min(6, Math.floor(plotWidth / 90) + 1));
  const xTicks = [
    ...new Set(Array.from({ length: xCount }, (_, i) => Math.round((i * (series.length - 1)) / (xCount - 1)))),
  ];

  const linePath = line<Point>()
    .x((d) => x(d.date))
    .y((d) => y(d.close))(series);
  const areaPath = area<Point>()
    .x((d) => x(d.date))
    .y0(HEIGHT - BOTTOM)
    .y1((d) => y(d.close))(series);

  const onPointer = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
    if (!box || !box.width) return;
    const px = (e.clientX - box.left) * (width / box.width);
    setHover(bisectDate(series, x.invert(px)));
  };

  const h = hover === null ? undefined : series[hover];
  const tipLines = h
    ? [
        `${day(h.date)}: ${usd(h.close)}`,
        h.change === null ? '' : `${pct2(h.change)} that day`,
        cost !== null ? `${pct1(vsCost(h.close, cost))} vs. your cost` : '',
      ].filter(Boolean)
    : [];

  const label =
    `${ticker} daily closes from ${day(first.date)} to ${day(last.date)}, ending at ${usd(last.close)}` +
    (cost !== null ? `, against an average cost of ${usd(cost)}.` : '.');

  return (
    <div className="db-chart" ref={wrapRef}>
      <svg width="100%" height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label={label}>
        <g className="db-grid">
          {yTicks.map((t) => (
            <line key={t} x1={left} x2={width - right} y1={y(t)} y2={y(t)} />
          ))}
        </g>
        <g className="db-axis">
          {yTicks.map((t) => (
            <text key={`y${t}`} x={left - 8} y={y(t)} dy="0.32em" textAnchor="end">
              {usdWhole(t)}
            </text>
          ))}
          {xTicks.map((i) => {
            const d = series[i];
            return d ? (
              <text key={`x${i}`} x={x(d.date)} y={HEIGHT - 6} textAnchor="middle">
                {day(d.date)}
              </text>
            ) : null;
          })}
        </g>
        <path className="db-area" d={areaPath ?? ''} />
        <path className="db-line" d={linePath ?? ''} />
        {cost !== null ? (
          <g>
            <line className="db-ref" x1={left} x2={width - right} y1={y(cost)} y2={y(cost)} />
            <text className="db-reflabel" x={left + 4} y={y(cost) - 6}>
              Your average cost {usd(cost)}
            </text>
          </g>
        ) : null}
        <circle className="db-dot" cx={x(last.date)} cy={y(last.close)} r={4} />
        <text className="db-endlabel" x={x(last.date) + 8} y={y(last.close) + 4}>
          {endText}
        </text>
        {h ? (
          <g>
            <line className="db-rule" x1={x(h.date)} x2={x(h.date)} y1={TOP} y2={HEIGHT - BOTTOM} />
            <circle className="db-dot" cx={x(h.date)} cy={y(h.close)} r={4} />
          </g>
        ) : null}
        <rect
          className="db-hit"
          x={left}
          y={0}
          width={plotWidth}
          height={HEIGHT}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setHover(null)}
        />
      </svg>
      {h ? <ChartTip x={x(h.date)} max={width} lines={tipLines} /> : null}
    </div>
  );
}

/** The hover tooltip, kept inside the chart's width. */
function ChartTip({ x, max, lines }: { x: number; max: number; lines: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(x);
  const text = lines.join('\n');

  useLayoutEffect(() => {
    const w = ref.current?.offsetWidth ?? 0;
    setLeft(Math.max(0, Math.min(max - w, x - w / 2)));
  }, [x, max, text]);

  return (
    <div className="db-tip" ref={ref} style={{ left }} aria-hidden="true">
      {lines.map((l, i) =>
        i === 0 ? (
          <strong key={i}>{l}</strong>
        ) : (
          <span key={i}>
            <br />
            {l}
          </span>
        ),
      )}
    </div>
  );
}

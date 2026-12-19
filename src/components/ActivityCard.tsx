import { lastDays } from '../lib/calc';
import { useSource } from '../lib/data';
import { count, day, DASH } from '../lib/format';
import type { HealthDayRow } from '../lib/types';
import { MiniLine } from './charts';
import { Card, FreshChip } from './ui';

type Metric = {
  label: string;
  pick: (d: HealthDayRow) => number | null | undefined;
  format: (v: number) => string;
  /** How to summarize the window: a daily average, or nothing for values like weight. */
  avg?: boolean;
};

const hours = (v: number) => `${(Math.round(v * 10) / 10).toFixed(1)} h`;

const METRICS: Metric[] = [
  { label: 'Steps', pick: (d) => d.steps, format: count, avg: true },
  { label: 'Exercise minutes', pick: (d) => d.exercise_min, format: count, avg: true },
  { label: 'Active energy (kcal)', pick: (d) => d.active_kcal, format: count, avg: true },
  { label: 'Sleep', pick: (d) => d.sleep_hours, format: hours, avg: true },
  { label: 'Resting heart rate', pick: (d) => d.resting_hr, format: (v) => `${count(v)} bpm`, avg: true },
  { label: 'Stand hours', pick: (d) => d.stand_hours, format: count, avg: true },
];

/** The last two weeks of Apple Health daily totals, one tile per measure. */
export function ActivityCard() {
  const health = useSource('health_days');
  const recent = new Set(lastDays(14));
  const days = health.status === 'ok' ? health.data.filter((d) => recent.has(d.date)) : [];

  return (
    <Card
      id="activity"
      title="Activity from Apple Health"
      chip={<FreshChip id="health_days" label="Apple Health" />}
      info="Daily totals from the iPhone Shortcut, which saves a file to iCloud Drive each evening; npm run health (and each data sync) reads it. Each tile shows the latest day and the last 14 days. Hover a line for a day's value."
    >
      {health.status === 'loading' ? (
        <p className="db-skeleton db-skeleton-row" />
      ) : health.status === 'error' ? (
        <p className="db-fail">Failed to load ({health.message}).</p>
      ) : !days.length ? (
        <p className="db-fail">
          No Apple Health data from the last two weeks yet. Set up the iPhone Shortcut in <code>docs/health-shortcut.md</code>, run it once,
          then run <code>npm run health</code>.
        </p>
      ) : (
        <div className="db-trend-tiles">
          {METRICS.map((m) => (
            <HealthTile key={m.label} metric={m} days={days} />
          ))}
        </div>
      )}
    </Card>
  );
}

function HealthTile({ metric, days }: { metric: Metric; days: HealthDayRow[] }) {
  const points = days.flatMap((d) => {
    const v = metric.pick(d);
    return typeof v === 'number' ? [{ date: d.date, value: v }] : [];
  });
  const last = points.at(-1);
  const avg = points.length ? points.reduce((s, p) => s + p.value, 0) / points.length : null;

  return (
    <div className="db-trend-tile">
      <div className="db-tile-label">{metric.label}</div>
      <div className="db-trend-value">{last ? metric.format(last.value) : DASH}</div>
      {points.length > 1 ? <MiniLine points={points} label={metric.label} format={metric.format} /> : null}
      <div className="db-tile-sub">
        {last ? `${day(last.date)}` : 'Not in the export'}
        {avg !== null && points.length > 1 ? ` · ${points.length}-day average ${metric.format(avg)}` : ''}
      </div>
    </div>
  );
}

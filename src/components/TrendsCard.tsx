import { useMemo } from 'react';
import { useSource } from '../lib/data';
import { applicationsPerWeek } from '../lib/calc';
import { count, day, DASH } from '../lib/format';
import type { HistoryRow } from '../lib/types';
import { MiniLine, WeeklyBars } from './charts';
import { Card, FreshChip, ShowList } from './ui';

/** Trends: applications per week (from your log) and the daily history snapshots. */
export function TrendsCard() {
  const applied = useSource('applied');
  const history = useSource('history');
  const weeks = useMemo(() => (applied.status === 'ok' ? applicationsPerWeek(applied.data, 12) : []), [applied]);
  const days = history.status === 'ok' ? history.data : [];
  const first = days[0];

  const tiles: Array<{ label: string; pick: (h: HistoryRow) => number | null; suffix?: string }> = [
    { label: 'Applications logged', pick: (h) => h.applied_total },
    { label: 'Still open', pick: (h) => h.applied_open },
    { label: 'Presumed dead', pick: (h) => h.applied_dead },
    { label: 'Interviewing', pick: (h) => h.interviewing },
    { label: 'Average resume match', pick: (h) => h.match_avg },
    { label: 'Remote roles in the top 10', pick: (h) => h.picks_remote },
  ];

  return (
    <Card
      id="trends"
      title="Trends"
      chip={<FreshChip id="history" label="Daily history" />}
      note={
        first
          ? `Applications per week come from your log, so they go back to mid-September. The other trends come from one snapshot per sync, which started on ${day(first.date)}; each sync adds a day.`
          : 'Applications per week come from your log. The other trends start with the first sync snapshot.'
      }
    >
      <ShowList controls="trends-body" show="Show trends" hide="Hide trends">
        <div id="trends-body" className="db-trends-body">
          <section aria-labelledby="trend-weekly" className="db-trend-block">
            <h4 className="db-h4" id="trend-weekly">
              Applications sent per week
            </h4>
            {weeks.length ? <WeeklyBars weeks={weeks} /> : <p className="db-fail">No dated applications yet.</p>}
          </section>

          <div className="db-trend-tiles">
            {tiles.map((t) => (
              <TrendTile key={t.label} label={t.label} days={days} pick={t.pick} />
            ))}
          </div>

          {days.length ? <ThemesOverTime days={days} /> : null}
        </div>
      </ShowList>
    </Card>
  );
}

function TrendTile({ label, days, pick }: { label: string; days: HistoryRow[]; pick: (h: HistoryRow) => number | null }) {
  const points = days.flatMap((h) => {
    const v = pick(h);
    return v === null ? [] : [{ date: h.date, value: v }];
  });
  const last = points.at(-1);
  const first = points[0];
  const change = last && first && points.length > 1 ? Math.round((last.value - first.value) * 10) / 10 : null;

  return (
    <div className="db-trend-tile">
      <div className="db-tile-label">{label}</div>
      <div className="db-trend-value">{last ? count(last.value) : DASH}</div>
      {points.length > 1 ? (
        <>
          <MiniLine points={points} label={label} />
          <div className="db-tile-sub">
            {change === 0 ? 'No change' : `${change! > 0 ? '+' : ''}${change}`} since {day(first!.date)}
          </div>
        </>
      ) : (
        <div className="db-tile-sub">{last ? `First reading ${day(last.date)}` : 'No snapshot yet'}</div>
      )}
    </div>
  );
}


/** How often each qualification theme shows up in the top-10 postings, day by day. */
function ThemesOverTime({ days }: { days: HistoryRow[] }) {
  const latest = days.at(-1)!;
  const themes = Object.entries(latest.themes).sort((a, b) => b[1] - a[1]);
  if (!themes.length) return null;
  return (
    <section aria-labelledby="trend-themes" className="db-trend-block">
      <h4 className="db-h4" id="trend-themes">
        How often each qualification is asked for
      </h4>
      <div className="db-scroll">
        <table className="db-table db-stack db-theme-trend">
          <thead>
            <tr>
              <th>Qualification</th>
              <th className="num">Share of postings, latest</th>
              <th>Over time</th>
            </tr>
          </thead>
          <tbody>
            {themes.map(([theme, share]) => {
              const points = days.flatMap((h) => (theme in h.themes ? [{ date: h.date, value: h.themes[theme]! }] : []));
              return (
                <tr key={theme}>
                  <td>{theme}</td>
                  <td className="num">{share}%</td>
                  <td>
                    {points.length > 1 ? (
                      <MiniLine points={points} label={`${theme} share`} />
                    ) : (
                      <span className="db-small">Builds up with each sync</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

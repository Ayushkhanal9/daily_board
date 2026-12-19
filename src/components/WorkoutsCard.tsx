import { useMemo } from 'react';
import { workoutDaysPerWeek, workoutSummary } from '../lib/calc';
import { useSource } from '../lib/data';
import { count, day, DASH } from '../lib/format';
import { WeeklyBars } from './charts';
import { Card, FreshChip, ShowList, tableRows, Val } from './ui';

const miles = (v: number | null | undefined) => (typeof v === 'number' && v > 0 ? `${v.toFixed(1)} mi` : DASH);

/** Workouts from Fitness (through Apple Health): how many days you trained, what kind, and the full log. */
export function WorkoutsCard() {
  const workouts = useSource('workouts');
  const rows = workouts.status === 'ok' ? workouts.data : [];
  const s = useMemo(() => workoutSummary(rows), [rows]);
  const weeks = useMemo(() => workoutDaysPerWeek(rows, 12), [rows]);

  const stats: Array<[string, string]> = [
    ['Workout days this week', `${s.daysThisWeek} of 7`],
    ['Minutes this week', count(s.minutesThisWeek)],
    ['Workout days, last 30', count(s.days30)],
    ['Current streak', s.streak ? `${s.streak} day${s.streak === 1 ? '' : 's'}` : DASH],
  ];

  return (
    <Card
      id="workouts"
      title="Workouts"
      chip={<FreshChip id="workouts" label="Fitness via Apple Health" />}
      info="Every workout your Apple Watch or iPhone saved to Health (Fitness, Strava and other apps that write workouts there), from the iPhone Shortcut export. A workout day is any day with at least one workout."
    >
      <dl className="db-stats">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <Val loaded={workouts}>{() => value}</Val>
            </dd>
          </div>
        ))}
      </dl>

      {workouts.status === 'ok' && rows.length ? (
        <>
          <section aria-labelledby="workouts-weekly" className="db-trend-block">
            <h4 className="db-h4" id="workouts-weekly">
              Workout days per week
            </h4>
            <WeeklyBars weeks={weeks} noun={['workout day', 'workout days']} title="Workout days per week" column="Workout days" max={7} />
          </section>

          <section aria-labelledby="workouts-types" className="db-trend-block">
            <h4 className="db-h4" id="workouts-types">
              By type, last 30 days
            </h4>
            {s.byType.length ? (
              <ul className="db-types">
                {s.byType.map((t) => (
                  <li key={t.type}>
                    <span className="db-tkr">{t.type}</span>
                    <span className="db-small">
                      {t.sessions} session{t.sessions === 1 ? '' : 's'} on {t.days} day{t.days === 1 ? '' : 's'} · {count(t.minutes)} min · last{' '}
                      {day(t.last)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="db-fail">No workouts in the last 30 days.</p>
            )}
          </section>
        </>
      ) : null}

      {workouts.status === 'missing' || (workouts.status === 'ok' && !rows.length) ? (
        <p className="db-fail">
          No workouts imported yet. Set up the iPhone Shortcut in <code>docs/health-shortcut.md</code>, run it once, then run{' '}
          <code>npm run health</code>.
        </p>
      ) : null}

      {rows.length ? (
        <ShowList controls="workouts-table" show={`Show all ${rows.length} workouts`} hide="Hide workouts">
          <div className="db-scroll db-scroll-tall">
            <table className="db-table db-stack db-workouts" id="workouts-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th className="num">Minutes</th>
                  <th className="num">kcal</th>
                  <th className="num">Distance</th>
                </tr>
              </thead>
              <tbody>
                {tableRows(workouts, 5, (list) =>
                  list.map((w) => (
                    <tr key={w.id}>
                      <td>{day(w.date)}</td>
                      <td className="db-tkr">{w.type}</td>
                      <td className="num">{w.minutes === null ? DASH : `${count(w.minutes)} min`}</td>
                      <td className="num">{typeof w.kcal === 'number' ? `${count(w.kcal)} kcal` : DASH}</td>
                      <td className="num">{miles(w.distance_mi)}</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
        </ShowList>
      ) : null}
    </Card>
  );
}

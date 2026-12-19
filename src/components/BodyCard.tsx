import { useMemo, useState, type FormEvent } from 'react';
import { CAN_EDIT } from '../lib/applied';
import { weightSeries } from '../lib/calc';
import { useSource } from '../lib/data';
import { day, DASH, todayLocal } from '../lib/format';
import { useHealthLog } from '../lib/health';
import { MiniLine } from './charts';
import { Card, ShowList, tableRows } from './ui';

const lb = (v: number) => `${v.toFixed(1)} lb`;
const opt = (v: number | null | undefined, unit: string) => (typeof v === 'number' ? `${v}${unit}` : DASH);

/** Weight and body measurements: what you log here, plus weight readings from Apple Health. */
export function BodyCard() {
  const body = useSource('body_log');
  const health = useSource('health_days');
  const { send, busy, error } = useHealthLog('body_log');
  const [form, setForm] = useState({ date: todayLocal(), weight_lb: '', body_fat_pct: '', waist_in: '', note: '' });

  const series = useMemo(
    () => weightSeries(body.status === 'ok' ? body.data : [], health.status === 'ok' ? health.data : []),
    [body, health],
  );
  const last = series.at(-1);
  // Change against the reading closest to 30 days before the latest one.
  const base = last ? series.find((p) => p.date >= shiftDays(last.date, -30)) : undefined;
  const change = last && base && base !== last ? Math.round((last.value - base.value) * 10) / 10 : null;
  const recent = last ? series.filter((p) => p.date >= shiftDays(last.date, -90)) : [];
  const entries = body.status === 'ok' ? body.data.slice().reverse() : [];

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await send({ action: 'add', ...form })) setForm({ ...form, weight_lb: '', body_fat_pct: '', waist_in: '', note: '' });
  };
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  return (
    <Card
      id="body"
      title="Weight and body"
      info="Your own entries are saved to public/data/body_log.json. Weight readings from Apple Health (a smart scale or the Health app) are added from the Shortcut export; on a day with both, your entry wins."
    >
      <div className="db-trend-tiles">
        <div className="db-trend-tile">
          <div className="db-tile-label">Weight</div>
          <div className="db-trend-value">{last ? lb(last.value) : DASH}</div>
          {recent.length > 1 ? <MiniLine points={recent} label="Weight, last 90 days" format={lb} /> : null}
          <div className="db-tile-sub">
            {last
              ? `${day(last.date)} · ${last.from === 'you' ? 'you logged it' : 'from Health'}${
                  change !== null ? ` · ${change > 0 ? '+' : ''}${change} lb since ${day(base!.date)}` : ''
                }`
              : 'No weight logged yet'}
          </div>
        </div>
      </div>

      {CAN_EDIT ? (
        <details className="db-add">
          <summary>Log a measurement</summary>
          <form className="db-form" onSubmit={(e) => void add(e)}>
            <label>
              Date
              <input className="db-input" type="date" value={form.date} max={todayLocal()} onChange={set('date')} />
            </label>
            <label>
              Weight (lb)
              <input className="db-input" type="number" inputMode="decimal" step="0.1" min="50" max="700" value={form.weight_lb} onChange={set('weight_lb')} />
            </label>
            <label>
              Body fat (%)
              <input className="db-input" type="number" inputMode="decimal" step="0.1" min="2" max="75" value={form.body_fat_pct} onChange={set('body_fat_pct')} />
            </label>
            <label>
              Waist (in)
              <input className="db-input" type="number" inputMode="decimal" step="0.1" min="15" max="80" value={form.waist_in} onChange={set('waist_in')} />
            </label>
            <label>
              Note
              <input className="db-input" maxLength={120} value={form.note} onChange={set('note')} />
            </label>
            <button type="submit" className="db-btn" disabled={busy || !(form.weight_lb || form.body_fat_pct || form.waist_in)}>
              Save
            </button>
          </form>
        </details>
      ) : null}
      {error ? (
        <p className="db-error" role="alert">
          Couldn't save: {error}
        </p>
      ) : null}

      {entries.length ? (
        <ShowList controls="body-table" show={entries.length === 1 ? 'Show your entry' : `Show your ${entries.length} entries`} hide="Hide entries">
          <div className="db-scroll db-scroll-tall">
            <table className="db-table db-stack db-body" id="body-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th className="num">Weight</th>
                  <th className="num">Body fat</th>
                  <th className="num">Waist</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {tableRows({ status: 'ok', data: entries }, 5, (list) =>
                  list.map((r) => (
                    <tr key={r.id}>
                      <td>{day(r.date)}</td>
                      <td className="num">{typeof r.weight_lb === 'number' ? lb(r.weight_lb) : DASH}</td>
                      <td className="num">{opt(r.body_fat_pct, '%')}</td>
                      <td className="num">{opt(r.waist_in, ' in')}</td>
                      <td>
                        {r.note || DASH}
                        {CAN_EDIT ? (
                          <button
                            type="button"
                            className="db-link-btn"
                            disabled={busy}
                            aria-label={`Remove the entry for ${day(r.date)}`}
                            onClick={() => void send({ action: 'remove', id: r.id })}
                          >
                            Remove
                          </button>
                        ) : null}
                      </td>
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

function shiftDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return todayLocal(new Date(y!, m! - 1, d! + n));
}

import { useState, type FormEvent } from 'react';
import { CAN_EDIT } from '../lib/applied';
import { habitStreak, lastDays } from '../lib/calc';
import { useSource } from '../lib/data';
import { day } from '../lib/format';
import { useHealthLog } from '../lib/health';
import { Card, Chip } from './ui';

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'narrow' });
const weekdayLong = new Intl.DateTimeFormat('en-US', { weekday: 'long' });
const asDate = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(y!, m! - 1, dd!);
};

/** Daily habits you tick by hand, with the last seven days and a streak. Saved to public/data/habits.json. */
export function HabitsCard() {
  const habits = useSource('habits');
  const { send, busy, error } = useHealthLog('habits');
  const [name, setName] = useState('');
  const week = lastDays(7);
  const today = week.at(-1)!;

  const rows = habits.status === 'ok' ? habits.data : [];
  const doneToday = rows.filter((h) => h.done.includes(today)).length;

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim() && (await send({ action: 'add', name }))) setName('');
  };

  return (
    <Card
      id="habits"
      title="Daily habits"
      chip={rows.length ? <Chip tone={doneToday === rows.length ? 'live' : undefined}>{`${doneToday} of ${rows.length} today`}</Chip> : undefined}
      info={
        CAN_EDIT
          ? 'Tick a day to mark the habit done; tick it again to undo. You can fill in the past week too. The streak counts days in a row up to today (or yesterday, until you tick today).'
          : 'Editing works when the board runs on your Mac with npm run dev.'
      }
    >
      {error ? (
        <p className="db-error" role="alert">
          Couldn't save: {error}
        </p>
      ) : null}

      {habits.status === 'loading' ? (
        <p className="db-skeleton db-skeleton-row" />
      ) : habits.status === 'error' ? (
        <p className="db-fail">Failed to load ({habits.message}).</p>
      ) : rows.length ? (
        <div className="db-habits">
          <div className="db-habit db-habit-head" aria-hidden="true">
            <span>Habit</span>
            <span className="db-habit-days">
              {week.map((d) => (
                <span key={d} className={d === today ? 'is-today' : undefined}>
                  {weekday.format(asDate(d))}
                </span>
              ))}
            </span>
          </div>
          {rows.map((h) => {
            const streak = habitStreak(h.done);
            return (
              <div className="db-habit" key={h.id}>
                <span>
                  <span className="db-tkr">{h.name}</span>
                  <span className="db-small">
                    {streak ? `${streak}-day streak` : 'No streak yet'}
                    {CAN_EDIT ? (
                      <>
                        {' · '}
                        <button
                          type="button"
                          className="db-link-btn"
                          disabled={busy}
                          aria-label={`Remove habit ${h.name}`}
                          onClick={() => {
                            if (window.confirm(`Remove "${h.name}" and its history?`)) void send({ action: 'remove', id: h.id });
                          }}
                        >
                          Remove
                        </button>
                      </>
                    ) : null}
                  </span>
                </span>
                <span className="db-habit-days">
                  {week.map((d) => {
                    const on = h.done.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        className={on ? 'db-habit-day is-on' : 'db-habit-day'}
                        aria-pressed={on}
                        aria-label={`${h.name}, ${weekdayLong.format(asDate(d))} ${day(d)}: ${on ? 'done' : 'not done'}`}
                        title={day(d)}
                        disabled={!CAN_EDIT || busy}
                        onClick={() => void send({ action: 'check', id: h.id, date: d })}
                      >
                        {on ? '✓' : ''}
                      </button>
                    );
                  })}
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="db-fail">No habits yet. Add one below, such as "Drink 2 liters of water" or "Stretch 10 minutes".</p>
      )}

      {CAN_EDIT ? (
        <form className="db-todo-form" onSubmit={(e) => void add(e)}>
          <input
            className="db-input"
            value={name}
            placeholder="Add a habit"
            aria-label="New habit"
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="db-btn" disabled={busy || !name.trim()}>
            Add
          </button>
        </form>
      ) : null}
    </Card>
  );
}

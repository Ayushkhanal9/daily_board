import { useState, type FormEvent } from 'react';
import { CAN_EDIT } from '../lib/applied';
import { useSource } from '../lib/data';
import { day, todayLocal } from '../lib/format';
import { useHealthLog } from '../lib/health';
import type { TodoRow } from '../lib/types';
import { Card, Chip, ShowList } from './ui';

/** Your to-do list: add, tick off, remove. Saved to public/data/todos.json under `npm run dev`. */
export function TodoCard() {
  const todos = useSource('todos');
  const { send, busy, error } = useHealthLog('todos');
  const [text, setText] = useState('');
  const [due, setDue] = useState('');
  const today = todayLocal();

  const rows = todos.status === 'ok' ? todos.data : [];
  // Dated items first, soonest first; then undated, oldest first.
  const open = rows
    .filter((r) => !r.done)
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.created.localeCompare(b.created));
  const done = rows.filter((r) => r.done).sort((a, b) => (b.done_on ?? '').localeCompare(a.done_on ?? ''));
  const overdue = open.filter((r) => r.due && r.due < today).length;

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    if (await send({ action: 'add', text, due: due || null })) {
      setText('');
      setDue('');
    }
  };

  return (
    <Card
      id="todos"
      title="To-dos"
      chip={
        todos.status === 'ok' ? (
          <Chip tone={overdue ? 'warn' : 'live'}>{overdue ? `${overdue} overdue` : `${open.length} open`}</Chip>
        ) : undefined
      }
      info={
        CAN_EDIT
          ? 'Saved to public/data/todos.json on this Mac. Tick one to mark it done; done items fold away below.'
          : 'Editing works when the board runs on your Mac with npm run dev.'
      }
    >
      {CAN_EDIT ? (
        <form className="db-todo-form" onSubmit={(e) => void add(e)}>
          <input
            className="db-input"
            value={text}
            placeholder="Add a to-do"
            aria-label="New to-do"
            maxLength={200}
            onChange={(e) => setText(e.target.value)}
          />
          <input className="db-input" type="date" value={due} aria-label="Due date (optional)" onChange={(e) => setDue(e.target.value)} />
          <button type="submit" className="db-btn" disabled={busy || !text.trim()}>
            Add
          </button>
        </form>
      ) : null}
      {error ? (
        <p className="db-error" role="alert">
          Couldn't save: {error}
        </p>
      ) : null}

      {todos.status === 'loading' ? (
        <p className="db-skeleton db-skeleton-row" />
      ) : todos.status === 'error' ? (
        <p className="db-fail">Failed to load ({todos.message}).</p>
      ) : open.length ? (
        <ul className="db-todo">
          {open.map((r) => (
            <TodoItem key={r.id} row={r} today={today} busy={busy} send={send} />
          ))}
        </ul>
      ) : (
        <p className="db-fail">{done.length ? 'All done.' : 'Nothing on your list yet.'}</p>
      )}

      {done.length ? (
        <ShowList controls="todos-done" show={`Show ${done.length} done`} hide="Hide done">
          <ul className="db-todo is-done" id="todos-done">
            {done.map((r) => (
              <TodoItem key={r.id} row={r} today={today} busy={busy} send={send} />
            ))}
          </ul>
          {CAN_EDIT ? (
            <button type="button" className="db-link-btn db-todo-clear" disabled={busy} onClick={() => void send({ action: 'clear_done' })}>
              Clear done items
            </button>
          ) : null}
        </ShowList>
      ) : null}
    </Card>
  );
}

function TodoItem({
  row,
  today,
  busy,
  send,
}: {
  row: TodoRow;
  today: string;
  busy: boolean;
  send: (change: Record<string, unknown>) => Promise<boolean>;
}) {
  const late = !row.done && row.due && row.due < today;
  return (
    <li>
      <label>
        <input
          type="checkbox"
          checked={row.done}
          disabled={!CAN_EDIT || busy}
          onChange={() => void send({ action: 'toggle', id: row.id })}
        />
        <span>{row.text}</span>
      </label>
      {row.done && row.done_on ? (
        <span className="db-small">Done {day(row.done_on)}</span>
      ) : row.due ? (
        <span className={late ? 'db-small db-watch' : 'db-small'}>
          {late ? `Overdue · was due ${day(row.due)}` : row.due === today ? 'Due today' : `Due ${day(row.due)}`}
        </span>
      ) : null}
      {CAN_EDIT ? (
        <button
          type="button"
          className="db-link-btn"
          disabled={busy}
          aria-label={`Remove ${row.text}`}
          onClick={() => void send({ action: 'remove', id: row.id })}
        >
          Remove
        </button>
      ) : null}
    </li>
  );
}

import { readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * A small local API so the page can edit public/data/applied.json:
 *   POST /api/applied  { action: 'add', row } | { action: 'update', id, patch } | { action: 'remove', id }
 * It exists only while `npm run dev` runs on this Mac; a built site has no way to write.
 */
const APPLIED_FILE = fileURLToPath(new URL('./public/data/applied.json', import.meta.url));
const DONE_FILE = fileURLToPath(new URL('./public/data/pipeline_done.json', import.meta.url));
const DISMISSED_FILE = fileURLToPath(new URL('./public/data/dismissed_roles.json', import.meta.url));
const OVERRIDES_FILE = fileURLToPath(new URL('./public/data/pipeline_overrides.json', import.meta.url));
const STAGES = ['Applied', 'Screening', 'Interviewing', 'Offer', 'Rejected', 'Not pursuing', 'Closed'];
const LIMITS: Record<string, number> = { company: 120, role: 160, via: 40, from_board: 80, note: 200, job_id: 120 };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Row = Record<string, unknown> & { id: string };

function clean(input: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    if (!(key in input)) continue;
    const v = input[key];
    if (key === 'applied_on') {
      if (v !== null && !(typeof v === 'string' && DAY.test(v))) throw new Error('applied_on must be YYYY-MM-DD or null');
      out[key] = v;
    } else if (key === 'status') {
      if (typeof v !== 'string' || !STAGES.includes(v)) throw new Error(`status must be one of ${STAGES.join(', ')}`);
      out[key] = v;
    } else {
      if (typeof v !== 'string') throw new Error(`${key} must be text`);
      const s = v.trim();
      if (s.length > (LIMITS[key] ?? 200)) throw new Error(`${key} is too long`);
      // Privacy rules: no email addresses or pay figures in the log.
      if (/@/.test(s)) throw new Error('Leave email addresses out of the log');
      if (/\$\s?\d/.test(s)) throw new Error('Leave pay figures out of the log');
      out[key] = s;
    }
  }
  return out;
}

function applyChange(rows: Row[], msg: Record<string, unknown>): Row[] {
  const id = typeof msg.id === 'string' ? msg.id : '';
  switch (msg.action) {
    case 'add': {
      const input = (msg.row ?? {}) as Record<string, unknown>;
      const row = clean(input, ['company', 'role', 'applied_on', 'via', 'status', 'from_board', 'note', 'job_id']);
      if (!row.role) throw new Error('A role is required');
      if (row.job_id && rows.some((r) => r.job_id === row.job_id)) throw new Error('That job is already in your log');
      const slug = String(row.job_id || `${row.company}-${row.role}`)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 60);
      return [
        {
          id: `you-${slug}-${Date.now().toString(36)}`,
          applied_on: null,
          company: '',
          via: 'Other',
          status: 'Applied',
          from_board: '',
          note: '',
          ...row,
          source: 'you',
          thread_ids: [],
        },
        ...rows,
      ];
    }
    case 'update': {
      if (!rows.some((r) => r.id === id)) throw new Error('No such application');
      const patch = clean((msg.patch ?? {}) as Record<string, unknown>, ['company', 'role', 'applied_on', 'via', 'status', 'note']);
      // A status change is news about the application, so it restarts the 45-day presumed-dead clock.
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const touch = 'status' in patch ? { last_activity: today } : {};
      return rows.map((r) => (r.id === id ? { ...r, ...patch, ...touch } : r));
    }
    case 'remove':
      if (!rows.some((r) => r.id === id)) throw new Error('No such application');
      return rows.filter((r) => r.id !== id);
    default:
      throw new Error('Unknown action');
  }
}

/**
 * The Health tab's own lists, edited from the page: POST /api/health-log { file, action, ... }.
 *   todos:    add { text, due? } · toggle { id } · remove { id } · clear_done
 *   habits:   add { name } · check { id, date } (ticks or unticks that day) · remove { id }
 *   body_log: add { date, weight_lb?, body_fat_pct?, waist_in?, note? } · remove { id }
 */
const HEALTH_FILES = ['todos', 'habits', 'body_log'] as const;
type HealthFile = (typeof HEALTH_FILES)[number];

function todayStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function text(v: unknown, label: string, max: number, required = true): string {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') throw new Error(`${label} must be text`);
  const s = v.trim();
  if (required && !s) throw new Error(`${label} is required`);
  if (s.length > max) throw new Error(`${label} is too long`);
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/.test(s)) throw new Error('Leave email addresses out');
  return s;
}

function optDay(v: unknown, label: string): string | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !DAY.test(v)) throw new Error(`${label} must be YYYY-MM-DD`);
  return v;
}

function optNum(v: unknown, label: string, lo: number, hi: number): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${label} should be between ${lo} and ${hi}`);
  return Math.round(n * 10) / 10;
}

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function applyHealthChange(file: HealthFile, rows: Row[], msg: Record<string, unknown>): Row[] {
  const id = typeof msg.id === 'string' ? msg.id : '';
  const need = () => {
    if (!rows.some((r) => r.id === id)) throw new Error('No such item');
  };
  if (msg.action === 'remove') {
    need();
    return rows.filter((r) => r.id !== id);
  }
  if (file === 'todos') {
    if (msg.action === 'add') {
      if (rows.length >= 500) throw new Error('The list is full; clear some done items first');
      return [
        ...rows,
        { id: newId('todo'), text: text(msg.text, 'A to-do', 200), done: false, created: todayStr(), due: optDay(msg.due, 'Due date') },
      ];
    }
    if (msg.action === 'toggle') {
      need();
      return rows.map((r) => (r.id === id ? { ...r, done: !r.done, done_on: r.done ? null : todayStr() } : r));
    }
    if (msg.action === 'clear_done') return rows.filter((r) => !r.done);
  }
  if (file === 'habits') {
    if (msg.action === 'add') {
      if (rows.length >= 30) throw new Error('That is a lot of habits; remove one first');
      return [...rows, { id: newId('habit'), name: text(msg.name, 'A habit', 60), created: todayStr(), done: [] }];
    }
    if (msg.action === 'check') {
      need();
      const date = optDay(msg.date, 'Date');
      if (!date || date > todayStr()) throw new Error('Pick today or an earlier day');
      return rows.map((r) => {
        if (r.id !== id) return r;
        const done = new Set(Array.isArray(r.done) ? (r.done as string[]) : []);
        if (done.has(date)) done.delete(date);
        else done.add(date);
        return { ...r, done: [...done].sort() };
      });
    }
  }
  if (file === 'body_log' && msg.action === 'add') {
    const row = {
      id: newId('body'),
      date: optDay(msg.date, 'Date') ?? todayStr(),
      weight_lb: optNum(msg.weight_lb, 'Weight', 50, 700),
      body_fat_pct: optNum(msg.body_fat_pct, 'Body fat', 2, 75),
      waist_in: optNum(msg.waist_in, 'Waist', 15, 80),
      note: text(msg.note, 'Note', 120, false),
    };
    if (row.weight_lb === null && row.body_fat_pct === null && row.waist_in === null) throw new Error('Enter at least one measurement');
    return [...rows, row].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }
  throw new Error('Unknown action');
}

function appliedApi(): Plugin {
  return {
    name: 'applied-api',
    apply: 'serve',
    configureServer(server) {
      // Serve public/data straight from disk. The watcher ignores that folder (so saves don't reload
      // the page), which also hides files a sync adds after the server started; reading on each
      // request means new and changed data files always show up.
      server.middlewares.use('/data', async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const name = decodeURIComponent((req.url ?? '').split('?')[0] ?? '').replace(/^\//, '');
        if (req.method !== 'GET' || !/^[a-z0-9_-]+\.json$/.test(name)) return next();
        try {
          const body = await readFile(fileURLToPath(new URL(`./public/data/${name}`, import.meta.url)), 'utf8');
          res.setHeader('content-type', 'application/json');
          res.setHeader('cache-control', 'no-store');
          res.end(body);
        } catch {
          // No status choices, to-dos, habits or measurements yet is normal, not an error.
          if (
            [
              'pipeline_overrides.json',
              'pipeline_done.json',
              'dismissed_roles.json',
              'todos.json',
              'habits.json',
              'body_log.json',
            ].includes(name)
          ) {
            res.setHeader('content-type', 'application/json');
            res.end('[]');
            return;
          }
          res.statusCode = 404;
          res.end('Not found');
        }
      });

      server.middlewares.use('/api/applied', (req: IncomingMessage, res: ServerResponse) => {
        const fail = (code: number, message: string) => {
          res.statusCode = code;
          res.setHeader('content-type', 'text/plain');
          res.end(message);
        };
        if (req.method !== 'POST') return fail(405, 'POST only');
        // Only this page may write: same origin, JSON body (another site can't send that without a preflight we never allow).
        const origin = req.headers.origin;
        if (origin && origin !== `http://${req.headers.host}`) return fail(403, 'Wrong origin');
        if (!String(req.headers['content-type']).startsWith('application/json')) return fail(415, 'Send JSON');

        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > 20_000) req.destroy();
        });
        req.on('end', async () => {
          try {
            const rows = JSON.parse(await readFile(APPLIED_FILE, 'utf8')) as Row[];
            const next = applyChange(rows, JSON.parse(body) as Record<string, unknown>);
            const tmp = `${APPLIED_FILE}.tmp`;
            await writeFile(tmp, `${JSON.stringify(next, null, 1)}\n`, 'utf8');
            await rename(tmp, APPLIED_FILE);
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ ok: true, count: next.length }));
          } catch (err) {
            fail(400, err instanceof Error ? err.message : String(err));
          }
        });
      });

      server.middlewares.use('/api/health-log', (req: IncomingMessage, res: ServerResponse) => {
        const fail = (code: number, message: string) => {
          res.statusCode = code;
          res.setHeader('content-type', 'text/plain');
          res.end(message);
        };
        if (req.method !== 'POST') return fail(405, 'POST only');
        const origin = req.headers.origin;
        if (origin && origin !== `http://${req.headers.host}`) return fail(403, 'Wrong origin');
        if (!String(req.headers['content-type']).startsWith('application/json')) return fail(415, 'Send JSON');

        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > 5_000) req.destroy();
        });
        req.on('end', async () => {
          try {
            const msg = JSON.parse(body) as Record<string, unknown>;
            const file = msg.file as HealthFile;
            if (!HEALTH_FILES.includes(file)) throw new Error('Unknown list');
            const path = fileURLToPath(new URL(`./public/data/${file}.json`, import.meta.url));
            let rows: Row[] = [];
            try {
              rows = JSON.parse(await readFile(path, 'utf8')) as Row[];
            } catch {
              rows = [];
            }
            const next = applyHealthChange(file, rows, msg);
            const tmp = `${path}.tmp`;
            await writeFile(tmp, `${JSON.stringify(next, null, 1)}\n`, 'utf8');
            await rename(tmp, path);
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ ok: true, count: next.length }));
          } catch (err) {
            fail(400, err instanceof Error ? err.message : String(err));
          }
        });
      });

      // POST /api/pipeline-status { id, company, role, status }: your status for a "Your applications" row.
      // status null (or "") removes your choice, so the stage from Gmail shows again.
      server.middlewares.use('/api/pipeline-status', (req: IncomingMessage, res: ServerResponse) => {
        const fail = (code: number, message: string) => {
          res.statusCode = code;
          res.setHeader('content-type', 'text/plain');
          res.end(message);
        };
        if (req.method !== 'POST') return fail(405, 'POST only');
        const origin = req.headers.origin;
        if (origin && origin !== `http://${req.headers.host}`) return fail(403, 'Wrong origin');
        if (!String(req.headers['content-type']).startsWith('application/json')) return fail(415, 'Send JSON');

        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > 5_000) req.destroy();
        });
        req.on('end', async () => {
          try {
            const msg = JSON.parse(body) as Record<string, unknown>;
            const id = typeof msg.id === 'string' ? msg.id.trim() : '';
            if (!/^[A-Za-z0-9._-]{1,120}$/.test(id)) throw new Error('A valid application id is required');
            let rows: Row[] = [];
            try {
              rows = JSON.parse(await readFile(OVERRIDES_FILE, 'utf8')) as Row[];
            } catch {
              rows = [];
            }
            rows = rows.filter((r) => r.id !== id);
            if (msg.status) {
              const now = new Date();
              const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
              const row = clean({ company: msg.company ?? '', role: msg.role ?? '', status: msg.status }, ['company', 'role', 'status']);
              rows.push({ id, ...row, set_on: today });
            }
            const tmp = `${OVERRIDES_FILE}.tmp`;
            await writeFile(tmp, `${JSON.stringify(rows, null, 1)}\n`, 'utf8');
            await rename(tmp, OVERRIDES_FILE);
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ ok: true, count: rows.length }));
          } catch (err) {
            fail(400, err instanceof Error ? err.message : String(err));
          }
        });
      });

      // POST /api/pipeline-done { id, company, role, note } | { id, undo: true }: "Your move" done on a "Your applications" row.
      server.middlewares.use('/api/pipeline-done', (req: IncomingMessage, res: ServerResponse) => {
        const fail = (code: number, message: string) => {
          res.statusCode = code;
          res.setHeader('content-type', 'text/plain');
          res.end(message);
        };
        if (req.method !== 'POST') return fail(405, 'POST only');
        const origin = req.headers.origin;
        if (origin && origin !== `http://${req.headers.host}`) return fail(403, 'Wrong origin');
        if (!String(req.headers['content-type']).startsWith('application/json')) return fail(415, 'Send JSON');

        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > 5_000) req.destroy();
        });
        req.on('end', async () => {
          try {
            const msg = JSON.parse(body) as Record<string, unknown>;
            const id = typeof msg.id === 'string' ? msg.id.trim() : '';
            if (!/^[A-Za-z0-9._-]{1,120}$/.test(id)) throw new Error('A valid application id is required');
            let rows: Row[] = [];
            try {
              rows = JSON.parse(await readFile(DONE_FILE, 'utf8')) as Row[];
            } catch {
              rows = [];
            }
            rows = rows.filter((r) => r.id !== id);
            if (!msg.undo) {
              const note = text(msg.note, 'Note', 160, false);
              if (/\$\s?\d/.test(note)) throw new Error('Leave pay figures out');
              rows.push({
                id,
                company: text(msg.company, 'Company', 120, false),
                role: text(msg.role, 'Role', 200, false),
                done_on: todayStr(),
                note,
              });
            }
            const tmp = `${DONE_FILE}.tmp`;
            await writeFile(tmp, `${JSON.stringify(rows, null, 1)}\n`, 'utf8');
            await rename(tmp, DONE_FILE);
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ ok: true, count: rows.length }));
          } catch (err) {
            fail(400, err instanceof Error ? err.message : String(err));
          }
        });
      });

      // POST /api/dismissed-roles { action: 'add', job_id, company, title } | { action: 'remove', job_id }:
      // "Not interested" on a Top 10 IT pick. The page then shows the next-ranked pick in its place.
      server.middlewares.use('/api/dismissed-roles', (req: IncomingMessage, res: ServerResponse) => {
        const fail = (code: number, message: string) => {
          res.statusCode = code;
          res.setHeader('content-type', 'text/plain');
          res.end(message);
        };
        if (req.method !== 'POST') return fail(405, 'POST only');
        const origin = req.headers.origin;
        if (origin && origin !== `http://${req.headers.host}`) return fail(403, 'Wrong origin');
        if (!String(req.headers['content-type']).startsWith('application/json')) return fail(415, 'Send JSON');

        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > 5_000) req.destroy();
        });
        req.on('end', async () => {
          try {
            const msg = JSON.parse(body) as Record<string, unknown>;
            const jobId = typeof msg.job_id === 'string' ? msg.job_id.trim() : '';
            if (!/^[A-Za-z0-9._:-]{1,160}$/.test(jobId)) throw new Error('A valid listing id is required');
            let rows: Row[] = [];
            try {
              rows = JSON.parse(await readFile(DISMISSED_FILE, 'utf8')) as Row[];
            } catch {
              rows = [];
            }
            rows = rows.filter((r) => r.job_id !== jobId);
            if (msg.action === 'add') {
              rows.push({
                job_id: jobId,
                company: text(msg.company, 'Company', 120, false),
                title: text(msg.title, 'Role', 200),
                on: todayStr(),
              });
            } else if (msg.action !== 'remove') {
              throw new Error('Unknown action');
            }
            const tmp = `${DISMISSED_FILE}.tmp`;
            await writeFile(tmp, `${JSON.stringify(rows, null, 1)}\n`, 'utf8');
            await rename(tmp, DISMISSED_FILE);
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ ok: true, count: rows.length }));
          } catch (err) {
            fail(400, err instanceof Error ? err.message : String(err));
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), appliedApi()],
  server: {
    port: 5173,
    strictPort: true,
    // Saving applied.json must not trigger a full page reload.
    watch: { ignored: ['**/public/data/**'] },
  },
});

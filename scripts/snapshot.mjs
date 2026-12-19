#!/usr/bin/env node
// Records today's key numbers in public/data/history.json so the board can show trends.
// Run with `npm run snapshot` (the data sync runs it last). Running it twice on one day
// replaces that day's entry, so it is safe to re-run.
//
// The 45-day rule below mirrors isPresumedDead / pipelineIsDead in src/lib/calc.ts. Keep them in step.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');
const DEAD_AFTER_DAYS = 45;

const read = (name, fallback = []) => {
  const path = join(DATA, name);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback;
};
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysBefore = (n, now = new Date()) => {
  const d = new Date(now);
  d.setDate(d.getDate() - n);
  return ymd(d);
};

const now = new Date();
const cutoff = daysBefore(DEAD_AFTER_DAYS, now);
const CLOSED = new Set(['Rejected', 'Not pursuing', 'Closed']); // mirrors CLOSED_STATUSES in calc.ts
const quiet = (last, status) => !CLOSED.has(status) && status !== 'Offer' && !!last && last.slice(0, 10) < cutoff;

const applied = read('applied.json');
// Your status choices on the page win over the stage Gmail gave.
const overrides = new Map(read('pipeline_overrides.json').map((o) => [o.id, o.status]));
// Next steps you've finished (pipeline_done.json) aren't waiting on you until the employer writes again. Mirrors mergeDone in pipeline.ts.
const done = new Map(read('pipeline_done.json').map((d) => [d.id, d.done_on]));
// What the local sync found in Gmail first (pipeline_local.json) wins while it's newer. Mirrors mergeLocal and
// sameApplication in src/lib/pipeline.ts, so change them together.
const STOP = new Set(['llc', 'inc', 'corp', 'corporation', 'co', 'ltd', 'the', 'and', 'of', 'a']);
const words = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w && !STOP.has(w));
const sameApplication = (a, b) => {
  if (a.id === b.id) return true;
  const ca = words(a.company).join(' ');
  if (!ca || ca !== words(b.company).join(' ')) return false;
  const ra = new Set(words(a.role));
  const rb = new Set(words(b.role));
  if (!ra.size || !rb.size) return false;
  const shared = [...ra].filter((w) => rb.has(w)).length;
  return shared === ra.size || shared === rb.size || shared / new Set([...ra, ...rb]).size >= 0.6;
};
const boardAt = (read('sources.json', { sources: [] }).sources ?? []).find((x) => x.id === 'pipeline')?.updated?.at;
const localWins = (l, b) => {
  const a = l.last_email ?? '';
  const c = b.last_email ?? '';
  if (a !== c) return a > c;
  return !!boardAt && !!l.found_at && Date.parse(l.found_at) > Date.parse(boardAt);
};
const boardRows = read('pipeline.json');
for (const l of read('pipeline_local.json')) {
  const i = boardRows.findIndex((r) => sameApplication(r, l));
  if (i < 0) boardRows.push(l);
  else if (localWins(l, boardRows[i])) boardRows[i] = { ...boardRows[i], ...l, id: boardRows[i].id };
}
const pipeline = boardRows
  .map((p) => (overrides.has(p.id) ? { ...p, stage: overrides.get(p.id) } : p))
  .map((p) => (done.has(p.id) && !(p.last_email && p.last_email > done.get(p.id)) ? { ...p, your_move: false } : p));
const roles = read('it_roles.json');
const themes = read('skill_themes.json');
const matches = read('resume_match.json').filter((m) => typeof m.score === 'number');

const appliedLast = (r) => [r.last_activity, r.applied_on].filter(Boolean).sort().at(-1) ?? null;
const appliedDead = applied.filter((r) => quiet(appliedLast(r), r.status)).length;
const pipelineOpen = pipeline.filter(
  (p) => !CLOSED.has(p.stage) && !(quiet(p.last_email, p.stage) && !(p.next_at && Date.parse(p.next_at) > now.getTime())),
);
const yes = (v) => v === true || v === 'true';
const round1 = (x) => Math.round(x * 10) / 10;

const entry = {
  date: ymd(now),
  applied_total: applied.length,
  applied_last7: applied.filter((r) => r.applied_on && r.applied_on > daysBefore(7, now)).length,
  applied_open: applied.filter((r) => !CLOSED.has(r.status)).length - appliedDead,
  applied_dead: appliedDead,
  interviewing: pipelineOpen.filter((p) => p.stage === 'Interviewing').length,
  waiting_on_you: pipelineOpen.filter((p) => yes(p.your_move)).length,
  picks_total: roles.filter((r) => (r.rank || 99) <= 10).length,
  picks_remote: roles.filter((r) => (r.rank || 99) <= 10 && r.area === 'Remote').length,
  match_scored: matches.length,
  match_avg: matches.length ? round1(matches.reduce((s, m) => s + m.score, 0) / matches.length) : null,
  match_best: matches.length ? Math.max(...matches.map((m) => m.score)) : null,
  // Share of the readable postings that ask for each qualification theme, 0-100.
  themes: Object.fromEntries(
    themes.filter((t) => t.roles_read > 0).map((t) => [t.theme, Math.round((t.roles_seen / t.roles_read) * 100)]),
  ),
};

const history = read('history.json').filter((h) => h.date !== entry.date);
history.push(entry);
history.sort((a, b) => a.date.localeCompare(b.date));
writeFileSync(join(DATA, 'history.json'), `${JSON.stringify(history, null, 1)}\n`);

const sourcesPath = join(DATA, 'sources.json');
if (existsSync(sourcesPath)) {
  const sources = JSON.parse(readFileSync(sourcesPath, 'utf8'));
  const meta = {
    id: 'history',
    title: 'Daily history',
    kind: 'local-file',
    description: 'One row per day with your application counts, pick counts, resume-match scores and qualification themes, for trends.',
    schedule: 'A row is added at the end of each data sync.',
    staleAfterHours: 80,
    updated: { at: now.toISOString().replace(/\.\d+Z$/, 'Z'), by: 'Snapshot script' },
  };
  sources.sources = [...sources.sources.filter((s) => s.id !== 'history'), meta];
  writeFileSync(sourcesPath, `${JSON.stringify(sources, null, 1)}\n`);
}

console.log(`snapshot: recorded ${entry.date} (${history.length} day${history.length === 1 ? '' : 's'} on file)`);

#!/usr/bin/env node
// Reads the daily Apple Health exports the iPhone Shortcut saves to iCloud Drive and writes
// public/data/health_days.json (one row per day) and public/data/workouts.json (one row per workout).
// Run with `npm run health`. Setup steps for the Shortcut are in docs/health-shortcut.md.
//
// The Shortcut saves one file per day, health-YYYY-MM-DD.json, in iCloud Drive › Shortcuts › DailyBoard, which
// syncs to this Mac. Running the Shortcut again for the same day replaces that day. Days are merged, never
// dropped, so history builds up even after old export files are deleted.
//
// Only the fields below are kept. Anything else the Shortcut sends (device names, sources, routes) is ignored.

import { existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'public', 'data');
const argDir = process.argv.indexOf('--dir');
const DIR =
  (argDir > 0 && process.argv[argDir + 1]) ||
  process.env.HEALTH_DIR ||
  join(homedir(), 'Library', 'Mobile Documents', 'iCloud~is~workflow~my~workflows', 'Documents', 'DailyBoard');

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Each day field, with the range a real reading falls in. Values outside it are treated as missing. */
const DAY_FIELDS = {
  steps: [0, 150_000],
  active_kcal: [0, 10_000],
  exercise_min: [0, 1_440],
  stand_hours: [0, 24],
  sleep_hours: [0, 24],
  resting_hr: [20, 220],
  weight_lb: [50, 700],
};

/**
 * A number from whatever Shortcuts wrote: 8123, "8,123", "8123 steps", "7.2 hr". Shortcuts sometimes writes a
 * list when a day has several samples; those are summed (steps, energy, minutes) or averaged (the rest).
 */
function toNumber(v, key) {
  if (Array.isArray(v)) {
    const nums = v.map((x) => toNumber(x, key)).filter((n) => n !== null);
    if (!nums.length) return null;
    const sum = nums.reduce((a, b) => a + b, 0);
    return ['steps', 'active_kcal', 'exercise_min', 'stand_hours', 'sleep_hours', 'minutes', 'kcal', 'distance_mi'].includes(key)
      ? sum
      : sum / nums.length;
  }
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const m = /-?\d+(?:\.\d+)?/.exec(v.replace(/,/g, ''));
  return m ? Number(m[0]) : null;
}

/**
 * Minutes from a duration however Shortcuts wrote it: "0:32:10", "32:10", "1 hr 5 min", "45 min", "1800 s",
 * or a bare number. A bare number is read as `bare` ('minutes' or 'seconds').
 */
function toMinutes(v, bare = 'minutes') {
  if (Array.isArray(v)) {
    const parts = v.map((x) => toMinutes(x, bare)).filter((n) => n !== null);
    return parts.length ? parts.reduce((a, b) => a + b, 0) : null;
  }
  if (typeof v === 'number') return Number.isFinite(v) ? (bare === 'seconds' ? v / 60 : v) : null;
  if (typeof v !== 'string' || !v.trim()) return null;
  const s = v.trim().toLowerCase().replace(/,/g, '');
  const clock = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (clock) {
    const [a, b, c] = [Number(clock[1]), Number(clock[2]), clock[3] === undefined ? null : Number(clock[3])];
    return c === null ? a + b / 60 : a * 60 + b + c / 60; // m:ss, or h:mm:ss
  }
  let total = 0;
  let found = false;
  for (const [, n, unit] of s.matchAll(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)\b/g)) {
    found = true;
    const x = Number(n);
    total += unit.startsWith('h') ? x * 60 : unit.startsWith('s') ? x / 60 : x;
  }
  if (found) return total;
  const n = toNumber(s, 'minutes');
  return n === null ? null : bare === 'seconds' ? n / 60 : n;
}

/** Hours of sleep. A total over 24 can only be minutes or seconds, so it's scaled down. */
function toSleepHours(v) {
  if (typeof v === 'string' && /[a-z:]/i.test(v)) {
    const m = toMinutes(v);
    return m === null ? null : m / 60;
  }
  const n = toNumber(v, 'sleep_hours');
  if (n === null) return null;
  if (n <= 24) return n;
  if (n <= 1_440) return n / 60;
  return n / 3_600;
}

function inRange(n, [lo, hi]) {
  return n !== null && n >= lo && n <= hi ? n : null;
}

const round = (n, places = 0) => (n === null ? null : Math.round(n * 10 ** places) / 10 ** places);

/** A date from the Shortcut: "2026-11-23", an ISO time, or the long form Shortcuts uses by default. */
function toDay(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (DAY.test(s)) return s;
  const iso = /^(\d{4}-\d{2}-\d{2})T/.exec(s);
  if (iso) return iso[1];
  const d = new Date(s.replace(' at ', ' '));
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toIso(v) {
  if (typeof v !== 'string' || !v.trim()) return null;
  const d = new Date(v.trim().replace(' at ', ' '));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Workout names arrive as "Running", "HKWorkoutActivityTypeRunning" or "traditionalStrengthTraining". */
function workoutType(v) {
  if (typeof v !== 'string' || !v.trim()) return 'Workout';
  const s = v
    .trim()
    .replace(/^HKWorkoutActivityType/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ');
  const t = s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  return t.slice(0, 40);
}

/** Workouts as a list of dictionaries, or as lines of "type | start | minutes | kcal | miles" text. */
function workoutsFrom(raw, day) {
  let list = raw;
  if (typeof raw === 'string') {
    list = raw
      .split(/\n+/)
      .map((line) => line.split('|').map((x) => x.trim()))
      .filter((parts) => parts[0])
      .map(([type, start, minutes, kcal, distance_mi]) => ({ type, start, minutes, kcal, distance_mi }));
    // In a text line the third part is a duration as Shortcuts printed it, so "1800" there means seconds
    // only when it can't be minutes (no workout runs 30 hours).
    for (const w of list) if (typeof w.minutes === 'string' && /^\d+(\.\d+)?$/.test(w.minutes) && Number(w.minutes) > 1_440) {
      w.duration = w.minutes;
      delete w.minutes;
    }
  }
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const w of list) {
    if (!w || typeof w !== 'object') continue;
    const rawStart = w.start ?? w.start_date ?? w.startDate;
    const start = toIso(rawStart);
    // "minutes" is minutes; a bare "duration" number is seconds, which is what Health stores.
    let minutes = toMinutes(w.minutes ?? w.duration_min, 'minutes');
    if (minutes === null && w.duration !== undefined) minutes = toMinutes(w.duration, 'seconds');
    const type = workoutType(w.type ?? w.name ?? w.workout_type);
    // The day as the iPhone wrote it (local time), not the UTC day of the start time: an 8 pm workout stays on its day.
    const date = toDay(rawStart) || toDay(w.date) || day;
    if (!date) continue;
    out.push({
      date,
      start,
      type,
      minutes: round(inRange(minutes, [0, 1_440])),
      kcal: round(inRange(toNumber(w.kcal ?? w.active_kcal ?? w.energy, 'kcal'), [0, 10_000])),
      distance_mi: round(inRange(toNumber(w.distance_mi ?? w.distance, 'distance_mi'), [0, 500]), 2),
    });
  }
  return out;
}

function idFor(w) {
  const key = `${w.date}|${w.start ?? ''}|${w.type}|${w.minutes ?? ''}`;
  let h = 0;
  for (const ch of key) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  return `w-${w.date}-${(h >>> 0).toString(36)}`;
}

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(path, value) {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 1)}\n`, 'utf8');
  renameSync(tmp, path);
}

if (!existsSync(DIR)) {
  console.log(`health: no exports yet. Looked in ${DIR}`);
  console.log('Set up the iPhone Shortcut (docs/health-shortcut.md), run it once, and wait for iCloud Drive to sync.');
  process.exit(0);
}

const files = readdirSync(DIR)
  .filter((f) => /\.json$/i.test(f))
  .map((f) => ({ f, path: join(DIR, f), mtime: statSync(join(DIR, f)).mtimeMs }))
  .sort((a, b) => a.mtime - b.mtime); // newer files win for the same day

const days = new Map(readJson(join(DATA, 'health_days.json'), []).map((r) => [r.date, r]));
const oldWorkouts = readJson(join(DATA, 'workouts.json'), []);
const freshWorkouts = new Map(); // date → workouts from the newest export for that date
const problems = [];

for (const { f, path } of files) {
  let raw;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    problems.push(`${f}: not valid JSON (${err.message})`);
    continue;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    problems.push(`${f}: expected one dictionary for one day`);
    continue;
  }
  const date = toDay(raw.date) ?? /(\d{4}-\d{2}-\d{2})/.exec(f)?.[1] ?? null;
  if (!date) {
    problems.push(`${f}: no date`);
    continue;
  }
  const row = { date };
  for (const [key, range] of Object.entries(DAY_FIELDS)) {
    const places = key === 'sleep_hours' || key === 'weight_lb' ? 1 : 0;
    const value =
      key === 'sleep_hours' ? toSleepHours(raw[key]) : key === 'exercise_min' && typeof raw[key] === 'string' ? toMinutes(raw[key]) : toNumber(raw[key], key);
    row[key] = round(inRange(value, range), places);
  }
  days.set(date, row);
  if (raw.workouts !== undefined) freshWorkouts.set(date, workoutsFrom(raw.workouts, date));
}

// A day's newest export replaces that day's workouts; other days keep what was imported before.
const workouts = new Map();
for (const w of oldWorkouts) if (!freshWorkouts.has(w.date)) workouts.set(w.id, w);
for (const list of freshWorkouts.values()) for (const w of list) workouts.set(idFor(w), { id: idFor(w), ...w });

const dayRows = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
const workoutRows = [...workouts.values()].sort((a, b) => (b.start ?? b.date).localeCompare(a.start ?? a.date));

writeJson(join(DATA, 'health_days.json'), dayRows);
writeJson(join(DATA, 'workouts.json'), workoutRows);

// Record the update in sources.json, adding the two entries the first time.
const sourcesPath = join(DATA, 'sources.json');
const sources = readJson(sourcesPath, null);
if (sources && Array.isArray(sources.sources)) {
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const entries = {
    health_days: {
      title: 'Apple Health daily totals',
      description: 'Steps, active energy, exercise minutes, stand hours, sleep, resting heart rate and weight per day, from the iPhone Shortcut export.',
    },
    workouts: {
      title: 'Workouts',
      description: 'Each workout recorded in Fitness or another app that writes to Apple Health: type, length, energy and distance.',
    },
  };
  for (const [id, info] of Object.entries(entries)) {
    let meta = sources.sources.find((s) => s.id === id);
    if (!meta) {
      meta = {
        id,
        ...info,
        kind: 'local-file',
        schedule: 'The iPhone Shortcut saves a file each evening; `npm run health` (also run by each data sync) reads it.',
        staleAfterHours: 48,
      };
      sources.sources.push(meta);
    }
    meta.updated = { at: now, by: 'Health import' };
  }
  writeJson(sourcesPath, sources);
}

const last = dayRows.at(-1);
console.log(
  `health: read ${files.length} export file${files.length === 1 ? '' : 's'}; ${dayRows.length} days and ${workoutRows.length} workouts on file` +
    (last ? `, latest ${last.date}.` : '.'),
);
for (const p of problems) console.warn(`  - ${p}`);

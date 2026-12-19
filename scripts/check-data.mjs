#!/usr/bin/env node
// Checks public/data before the dashboard uses it:
//   1. every file is there and has the shape src/lib/types.ts expects, and
//   2. nothing private slipped in (see "Privacy rules" in CLAUDE.md).
// Run with `npm run check:data`. Exits 1 and lists every problem when something is wrong.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');

const REQUIRED = {
  pipeline: ['id', 'company', 'role', 'stage'],
  it_roles: ['rank', 'job_id', 'title', 'company', 'location'],
  openings: ['job_id', 'track', 'title', 'company', 'location'],
  quotes: ['ticker', 'date', 'close'],
  holdings: ['ticker'],
  recruiting_inbox: ['thread_id', 'date', 'from', 'subject'],
  application_confirmations: ['thread_id'],
  applied: ['id', 'role', 'via', 'status'],
  skill_themes: ['theme', 'roles_seen', 'roles_read', 'fit', 'work_on'],
  resume_match: ['job_id', 'company', 'title'],
  history: ['date', 'applied_total', 'themes'],
  georgia_jobs: ['job_id', 'title', 'company', 'area', 'url'],
};

// The Health tab's files. Each is optional (there are none until the iPhone Shortcut runs or you add a to-do),
// but checked like the rest once it exists.
const OPTIONAL = {
  health_days: ['date'],
  workouts: ['id', 'date', 'type'],
  todos: ['id', 'text', 'created'],
  habits: ['id', 'name', 'created'],
  body_log: ['id', 'date'],
  dismissed_roles: ['job_id', 'title', 'on'],
  pipeline_done: ['id', 'done_on'],
  pipeline_local: ['id', 'company', 'role', 'stage', 'last_email', 'found_at'],
  federal_jobs: ['job_id', 'title', 'company', 'area', 'url'],
};

const STAGES = new Set(['Applied', 'Screening', 'Interviewing', 'Offer', 'Rejected', 'Not pursuing', 'Closed']);
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
const TRACKING = /[?&#](utm_[a-z]+|authuser|mt|tk|trk|refid|trackingid|gclid|fbclid|mc_eid|match[a-z_]*)=/i;
// The owner allowed one exception: a ZipRecruiter job-redirect link may carry its match_token, the only way to
// open the exact posting. Nothing else may ride along on it (no tsid, auto_apply or utm).
const ZIP_REDIRECT = /^https:\/\/www\.ziprecruiter\.com\/job-redirect\?match_token=[A-Za-z0-9%_-]+$/;
const MEETING = /teams\.microsoft\.com|zoom\.us\/|meet\.google\.com|webex\.com|passcode|meeting id/i;
const PHONE = /(\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/;
const MONEY = /\$\s?\d/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const problems = [];
const report = (where, message) => problems.push(`${where}: ${message}`);

function load(name) {
  const path = join(DATA, name);
  if (!existsSync(path)) {
    report(name, 'missing');
    return undefined;
  }
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    report(name, `not valid JSON (${err.message})`);
    return undefined;
  }
}

/** Every string inside a value, with a path to it. */
function* strings(value, path) {
  if (typeof value === 'string') yield [path, value];
  else if (Array.isArray(value)) for (const [i, v] of value.entries()) yield* strings(v, `${path}[${i}]`);
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) yield* strings(v, `${path}.${k}`);
}

function checkPrivacy(file, data) {
  for (const [path, s] of strings(data, file)) {
    if (EMAIL.test(s)) report(path, 'contains an email address');
    // An "external" listing's token wraps the employer's own link, utm tag and all.
    if (ZIP_REDIRECT.test(s) && /utm_|https?:/.test(Buffer.from(decodeURIComponent(s.split('match_token=')[1] ?? ''), 'base64').toString('latin1')))
      report(path, 'ZipRecruiter match_token carries a link with tracking inside it');
    if (TRACKING.test(s) && !ZIP_REDIRECT.test(s)) report(path, 'contains a tracking or account parameter in a URL');
    if (MEETING.test(s)) report(path, 'contains a meeting link, meeting ID or passcode');
  }
}

for (const [source, fields] of Object.entries(REQUIRED)) {
  const file = `${source}.json`;
  const rows = load(file);
  if (rows === undefined) continue;
  if (!Array.isArray(rows)) {
    report(file, 'should be a JSON array of rows');
    continue;
  }
  rows.forEach((row, i) => {
    const where = `${file}[${i}]`;
    if (!row || typeof row !== 'object' || Array.isArray(row)) return report(where, 'row is not an object');
    for (const f of fields) if (row[f] === undefined || row[f] === null || row[f] === '') report(where, `missing ${f}`);
  });
  checkPrivacy(file, rows);

  if (source === 'openings') {
    rows.forEach((row, i) => {
      const where = `openings.json[${i}]`;
      if (row.level !== undefined && !['Entry', 'Junior', 'Stretch'].includes(row.level)) report(where, `unknown level "${row.level}"`);
      if (row.posted !== undefined && !DAY.test(String(row.posted))) report(where, 'posted should be YYYY-MM-DD');
      for (const [path, s] of strings(row, where)) if (MONEY.test(s)) report(path, 'contains a pay figure');
    });
  }
  if (source === 'pipeline') {
    rows.forEach((row, i) => {
      const where = `pipeline.json[${i}]`;
      if (row.stage && !STAGES.has(row.stage)) report(where, `unknown stage "${row.stage}"`);
      if (row.next_at && Number.isNaN(Date.parse(row.next_at))) report(where, `next_at is not a date: ${row.next_at}`);
      for (const [path, s] of strings(row, where)) {
        if (PHONE.test(s)) report(path, 'looks like a phone number');
        if (MONEY.test(s)) report(path, 'contains a pay figure');
      }
    });
  }
  if (source === 'applied') {
    const seen = new Map();
    rows.forEach((row, i) => {
      const where = `applied.json[${i}]`;
      if (row.applied_on !== null && !DAY.test(String(row.applied_on))) report(where, `applied_on should be YYYY-MM-DD or null`);
      if (!Array.isArray(row.thread_ids)) report(where, 'thread_ids should be a list');
      if (row.source !== undefined && !['email', 'you', 'ziprecruiter', 'glassdoor'].includes(row.source)) report(where, 'source should be "email", "you", "ziprecruiter" or "glassdoor"');
      if (row.last_activity !== undefined && !DAY.test(String(row.last_activity))) report(where, 'last_activity should be YYYY-MM-DD');
      if (!STAGES.has(row.status)) report(where, `unknown status "${row.status}"`);
      for (const t of row.thread_ids ?? []) {
        if (seen.has(t)) report(where, `thread ${t} is already counted in row ${seen.get(t)}`);
        seen.set(t, i);
      }
      for (const [path, s] of strings(row, where)) {
        if (PHONE.test(s)) report(path, 'looks like a phone number');
        if (MONEY.test(s)) report(path, 'contains a pay figure');
      }
    });
  }
  if (source === 'skill_themes') {
    rows.forEach((row, i) => {
      if (!['Strength', 'Partial', 'Gap'].includes(row.fit)) report(`skill_themes.json[${i}]`, `fit should be Strength, Partial or Gap`);
      if (row.roles_seen > row.roles_read) report(`skill_themes.json[${i}]`, 'roles_seen is more than roles_read');
    });
  }
  if (source === 'resume_match') {
    rows.forEach((row, i) => {
      const where = `resume_match.json[${i}]`;
      if (row.score !== null && !(Number.isInteger(row.score) && row.score >= 0 && row.score <= 100)) report(where, 'score should be 0-100 or null');
      if (row.score === null && !row.reason) report(where, 'an unscored role needs a reason');
      if (JSON.stringify(row).length > 6000) report(where, 'row is unexpectedly large; resume or posting text may have leaked in');
    });
  }
  if (source === 'georgia_jobs') {
    rows.forEach((row, i) => {
      const where = `georgia_jobs.json[${i}]`;
      if (!/^https:\/\/georgia\.wd5\.myworkdayjobs\.com\//.test(String(row.url))) report(where, 'url should point at the Team Georgia Careers site');
      if (/[?&]/.test(String(row.url))) report(where, 'url should carry no query parameters');
      for (const k of ['posted', 'apply_by']) if (row[k] && !DAY.test(String(row[k]))) report(where, `${k} should be YYYY-MM-DD`);
      if (JSON.stringify(row).length > 2000) report(where, 'row is unexpectedly large; posting text may have leaked in');
    });
  }
  if (source === 'federal_jobs') {
    rows.forEach((row, i) => {
      const where = `federal_jobs.json[${i}]`;
      if (!/^https:\/\/www\.usajobs\.gov\/job\/\d+$/.test(String(row.url))) report(where, 'url should be a plain USAJOBS job link');
      for (const k of ['posted', 'apply_by']) if (row[k] && !DAY.test(String(row[k]))) report(where, `${k} should be YYYY-MM-DD`);
      if (JSON.stringify(row).length > 2000) report(where, 'row is unexpectedly large; posting text may have leaked in');
    });
  }
  if (source === 'history') {
    const dates = new Set();
    rows.forEach((row, i) => {
      if (!DAY.test(String(row.date))) report(`history.json[${i}]`, 'date should be YYYY-MM-DD');
      if (dates.has(row.date)) report(`history.json[${i}]`, `${row.date} appears twice`);
      dates.add(row.date);
    });
  }
  if (source === 'quotes') {
    rows.forEach((row, i) => {
      if (!DAY.test(String(row.date))) report(`quotes.json[${i}]`, `date should be YYYY-MM-DD: ${row.date}`);
      if (!Number.isFinite(Number(row.close))) report(`quotes.json[${i}]`, `close is not a number: ${row.close}`);
    });
  }
  if (source === 'recruiting_inbox') {
    rows.forEach((row, i) => {
      if (row.url && !/^https:\/\/mail\.google\.com\/mail\/u\/\d+\/#all\//.test(row.url)) {
        report(`recruiting_inbox.json[${i}]`, 'url should be built from the thread id, not copied from Gmail');
      }
    });
  }
}

for (const [source, fields] of Object.entries(OPTIONAL)) {
  const file = `${source}.json`;
  if (!existsSync(join(DATA, file))) continue;
  const rows = load(file);
  if (rows === undefined) continue;
  if (!Array.isArray(rows)) {
    report(file, 'should be a JSON array of rows');
    continue;
  }
  rows.forEach((row, i) => {
    const where = `${file}[${i}]`;
    if (!row || typeof row !== 'object' || Array.isArray(row)) return report(where, 'row is not an object');
    for (const f of fields) if (row[f] === undefined || row[f] === null || row[f] === '') report(where, `missing ${f}`);
    for (const k of ['date', 'created', 'due', 'done_on', 'on']) if (row[k] && !DAY.test(String(row[k]))) report(where, `${k} should be YYYY-MM-DD`);
    if (source === 'pipeline_local') {
      if (!STAGES.has(row.stage)) report(where, `unknown stage "${row.stage}"`);
      if (row.next_at && Number.isNaN(Date.parse(row.next_at))) report(where, `next_at is not a date: ${row.next_at}`);
      if (!DAY.test(String(row.last_email))) report(where, 'last_email should be YYYY-MM-DD');
      for (const [path, s] of strings(row, where)) {
        if (PHONE.test(s)) report(path, 'looks like a phone number');
        if (MONEY.test(s)) report(path, 'contains a pay figure');
        if (MEETING.test(s)) report(path, 'looks like a meeting link or passcode');
      }
    }
    if (source === 'habits' && (!Array.isArray(row.done) || row.done.some((d) => !DAY.test(String(d))))) report(where, 'done should be a list of YYYY-MM-DD days');
    if (source === 'todos' && typeof row.done !== 'boolean') report(where, 'done should be true or false');
    // Health exports carry only numbers, dates and workout names; anything long means something else slipped in.
    if (JSON.stringify(row).length > 600) report(where, 'row is unexpectedly large');
  });
  if (source === 'health_days') {
    const dates = new Set();
    rows.forEach((row, i) => {
      if (dates.has(row.date)) report(`health_days.json[${i}]`, `${row.date} appears twice`);
      dates.add(row.date);
    });
  }
  checkPrivacy(file, rows);
}

const sources = load('sources.json');
if (sources !== undefined) {
  if (!sources || !Array.isArray(sources.sources)) report('sources.json', 'should be { syncedAt, board, sources: [...] }');
  else {
    if (Number.isNaN(Date.parse(sources.syncedAt))) report('sources.json', 'syncedAt is not a date');
    for (const id of Object.keys(REQUIRED)) {
      const meta = sources.sources.find((s) => s.id === id);
      if (!meta) report('sources.json', `no entry for ${id}`);
      else if (meta.updated && Number.isNaN(Date.parse(meta.updated.at))) report(`sources.json ${id}`, 'updated.at is not a date');
    }
    checkPrivacy('sources.json', sources);
  }
}

if (problems.length) {
  console.error(`check-data: ${problems.length} problem${problems.length === 1 ? '' : 's'} in public/data\n`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`check-data: all ${Object.keys(REQUIRED).length} sources and sources.json look right.`);

#!/usr/bin/env node
// Merges the "applied jobs" list from a job site's own account page into public/data/applied.json.
//
// Neither ZipRecruiter nor Glassdoor sends confirmation emails the sync can rely on, and their connectors can't list
// applications. So during a sync the signed-in page is opened in the built-in browser, its text is saved to
// private/<site>/applied-YYYY-MM-DD.txt, and this script reads that file:
//
//   npm run zip-applied       -- private/ziprecruiter/applied-2026-11-24.txt [--captured 2026-11-24] [--dry-run]
//   npm run glassdoor-applied -- private/glassdoor/applied-2026-11-24.txt    [--captured 2026-11-24] [--dry-run]
//
// Pages read:
//   ziprecruiter  https://www.ziprecruiter.com/candidate/my-jobs (Applied tab). Per job: Company / Title / Location /
//                 "Applied Yesterday" ("Applied on November 22", "… · Job Closed on November 23"), then updates such as
//                 "Employer Interested - Yesterday" or "Reviewed by Employer - Nov 22".
//   glassdoor     https://www.glassdoor.com/member/profile/savedJobActivity?content=applied. Easy Apply applications from
//                 Glassdoor and Indeed. Per job: Company / [rating] / Title / Location / [pay estimate] /
//                 "Applied on Glassdoor Nov 24" (or "on Indeed") / posting age ("5d"). No status updates shown so far.
//
// Rules (your edits always win):
//   - A job already in the log (same company and role, or the role alone on a row whose company is blank, which is
//     how Indeed's emails arrive) gets this site's key and any blanks filled; no new row.
//   - A new job gets a row with source = the site.
//   - A job whose row you removed is never added back (keys seen before live in private/<site>/seen.json).
//   - Statuses only move forward: interest → Screening; a rejection → Rejected; a closed posting → Closed (only while
//     still Applied). Views add a note. Nothing moves a status backward.
//   - Only company, role, location and dates are kept. Pay estimates and anything else on the page are ignored.

import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITES = {
  ziprecruiter: { name: 'ZipRecruiter', keyField: 'zip_key', idPrefix: 'zip', label: 'ZipRecruiter' },
  glassdoor: { name: 'Glassdoor', keyField: 'gd_key', idPrefix: 'gd', label: 'Glassdoor' },
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APPLIED = join(ROOT, 'public', 'data', 'applied.json');
const SOURCES = join(ROOT, 'public', 'data', 'sources.json');

const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const siteId = opt('--site');
const site = SITES[siteId];
const file = args.find((a, i) => !a.startsWith('--') && !['--site', '--captured'].includes(args[i - 1]));
const dryRun = args.includes('--dry-run');
const capturedArg = opt('--captured');

if (!site) {
  console.error(`applied-import: --site must be one of ${Object.keys(SITES).join(', ')}`);
  process.exit(1);
}
if (!file || !existsSync(file)) {
  console.error(`applied-import: give the saved page text, e.g. private/${siteId}/applied-2026-11-24.txt`);
  process.exit(1);
}
const SEEN = join(ROOT, 'private', siteId, 'seen.json');

const text = readFileSync(file, 'utf8');
const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const captured = capturedArg ? new Date(`${capturedArg}T12:00:00`) : new Date(statSync(file).mtime);
const today = key(captured);

if (/\b(log in|sign in)\b/i.test(text.slice(0, 400)) && !/\bApplied\b/.test(text)) {
  console.error(`applied-import: the saved page is the sign-in screen. Sign in to ${site.name} in the browser pane, then save the page again.`);
  process.exit(2);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DATE_AT_END = /(today|yesterday|\d+\s+days?\s+ago|[A-Za-z]{3,9}\.?\s+\d{1,2}(?:,\s*\d{4})?)$/i;

/** "Yesterday", "Today", "3 days ago", "November 22", "Nov 22", "Nov 22, 2026" → YYYY-MM-DD, relative to the capture day. */
function toDay(s) {
  if (!s) return null;
  const t = s.trim().toLowerCase();
  const base = new Date(captured.getFullYear(), captured.getMonth(), captured.getDate());
  if (t === 'today' || /just now|hours? ago|minutes? ago/.test(t)) return key(base);
  if (t === 'yesterday') return key(new Date(base.getFullYear(), base.getMonth(), base.getDate() - 1));
  const ago = /^(\d+)\s+days?\s+ago$/.exec(t);
  if (ago) return key(new Date(base.getFullYear(), base.getMonth(), base.getDate() - Number(ago[1])));
  const m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,\s*(\d{4}))?$/.exec(t);
  if (!m) return null;
  const month = MONTHS.indexOf(m[1]);
  if (month < 0) return null;
  const year = m[3] ? Number(m[3]) : base.getFullYear();
  let d = new Date(year, month, Number(m[2]));
  // No year shown and the date would be in the future: it was last year.
  if (!m[3] && d > base) d = new Date(year - 1, month, Number(m[2]));
  return key(d);
}

const UPDATE = /^(.+?)\s+(?:-|–|on)\s+(.+)$/; // "Employer Interested - Yesterday", "Job Closed on November 23"

/** What an update line means for the board. Unknown labels become notes and are reported. */
function classify(label) {
  const l = label.toLowerCase();
  if (/not selected|not moving forward|no longer (being )?considered|not considered|rejected|declined|not a fit|unsuccessful/.test(l))
    return 'Rejected';
  if (/job closed|position filled|filled|no longer accepting|expired/.test(l)) return 'Closed';
  if (/interview/.test(l)) return 'Interviewing';
  if (/employer interested|interested|great fit|wants to connect|message from/.test(l)) return 'Screening';
  if (/reviewed|viewed|seen/.test(l)) return 'note';
  return 'unknown';
}

const LOCATION = /,\s*[A-Z]{2}\b|remote|hybrid|on-site|united states/i;

// ---- Read the jobs off the page ----
const lines = text
  .split('\n')
  .map((l) => l.trim())
  .filter(Boolean);

function readZipRecruiter() {
  const jobs = [];
  for (let i = 3; i < lines.length; i++) {
    if (!/^Applied\b/.test(lines[i])) continue;
    // The tab bar also says "Applied"; a real job has a location line just above.
    if (!LOCATION.test(lines[i - 1])) continue;
    const parts = lines[i].split(/\s+·\s+/);
    const date = DATE_AT_END.exec(parts[0]);
    const job = { company: lines[i - 3], role: lines[i - 2], location: lines[i - 1], applied_on: date ? toDay(date[1]) : null, via: 'ZipRecruiter', events: parts.slice(1) };
    for (let j = i + 1; j < lines.length && j < i + 4; j++) {
      if (/^Applied\b/.test(lines[j + 3] ?? '') || /^Follow Up$/i.test(lines[j]) || /^Not seeing your application/i.test(lines[j])) break;
      if (UPDATE.test(lines[j]) && !LOCATION.test(lines[j])) job.events.push(lines[j]);
      else break;
    }
    jobs.push(job);
  }
  return jobs;
}

function readGlassdoor() {
  const jobs = [];
  const isPay = (l) => /\$|glassdoor est|employer est|per hour/i.test(l);
  const isRating = (l) => /^\d(\.\d)?$/.test(l);
  for (let i = 0; i < lines.length; i++) {
    const applied = /^Applied on (Glassdoor|Indeed)\s+(.+)$/i.exec(lines[i]);
    if (!applied) continue;
    let j = i - 1;
    if (isPay(lines[j])) j--;
    const location = lines[j--];
    const role = lines[j--];
    if (isRating(lines[j])) j--;
    const company = lines[j];
    if (!company || !role || !LOCATION.test(location ?? '')) continue;
    const job = { company, role, location, applied_on: toDay(applied[2]), via: applied[1][0].toUpperCase() + applied[1].slice(1).toLowerCase(), events: [] };
    // Any status Glassdoor shows would sit after the posting age ("5d", "30d+").
    for (let k = i + 1; k < Math.min(lines.length, i + 3); k++) {
      if (/^\d+d\+?$/.test(lines[k])) continue;
      if (classify(lines[k].replace(UPDATE, '$1')) !== 'unknown') job.events.push(UPDATE.test(lines[k]) ? lines[k] : `${lines[k]} - ${today}`);
      break;
    }
    jobs.push(job);
  }
  if (jobs.length) return jobs;
  // Glassdoor's newer "Job activity › Applied" layout (seen 2026-12-03) drops the "Applied on <site> <date>" line:
  // each card is company, [rating], title, location, [pay estimate], [Easy Apply], posting age ("8d", "30d+").
  // The applied date isn't shown, so new rows get none.
  const isAge = (l) => /^(\d+[dh]\+?|just posted|today)$/i.test(l ?? '');
  for (let i = 0; i < lines.length; i++) {
    if (!isAge(lines[i])) continue;
    let j = i - 1;
    if (/^easy apply$/i.test(lines[j] ?? '')) j--;
    if (isPay(lines[j] ?? '') || /\(est\.\)/i.test(lines[j] ?? '')) j--;
    const location = lines[j--];
    const role = lines[j--];
    if (isRating(lines[j] ?? '')) j--;
    const company = lines[j];
    if (!company || !role || !LOCATION.test(location ?? '')) continue;
    jobs.push({ company, role, location, applied_on: null, via: 'Glassdoor', events: [] });
  }
  return jobs;
}

const jobs = siteId === 'glassdoor' ? readGlassdoor() : readZipRecruiter();
if (!jobs.length) {
  console.error(`applied-import: found no applications in the saved ${site.name} page. It may have changed or not finished loading; nothing was changed.`);
  process.exit(3);
}

// ---- Merge into the log ----
const norm = (s) =>
  (s ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[–—-]+/g, ' ')
    .replace(/\b(inc|llc|l\.l\.c|corp|corporation|co|ltd|lp|llp|pllc|group)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const siteKey = (j) => `${norm(j.company)}|${norm(j.role)}|${norm(j.location)}`;
const blankRole = (r) => !r.role || /role not named/i.test(r.role);
const ORDER = ['Applied', 'Screening', 'Interviewing', 'Offer'];
const CLOSED = ['Rejected', 'Not pursuing', 'Closed'];
const KF = site.keyField;

const rows = JSON.parse(readFileSync(APPLIED, 'utf8'));
const seen = new Set(existsSync(SEEN) ? JSON.parse(readFileSync(SEEN, 'utf8')) : []);
const report = { added: [], matched: [], moved: [], skippedRemoved: [] };
const unknown = new Set();

for (const job of jobs) {
  const k = siteKey(job);
  const c = norm(job.company);
  const r = norm(job.role);
  // Company names drift between sites ("Advanced Urology" in an email, "Advanced Urology Center" here).
  const sameCompany = (x) => {
    const xc = norm(x.company);
    if (xc === c || (Math.min(xc.length, c.length) >= 5 && (xc.startsWith(c) || c.startsWith(xc)))) return true;
    // "Allied Digital Services" in an email, "Allied digital service limited" here: same first two words.
    const a = xc.split(' ');
    const b = c.split(' ');
    return a.length >= 2 && b.length >= 2 && a[0] === b[0] && a[0].length >= 3 && a[1].replace(/s$/, '') === b[1].replace(/s$/, '');
  };
  const similarRole = (x) => {
    const xr = norm(x.role);
    return xr === r || (xr.length > 3 && (xr.includes(r) || r.includes(xr)));
  };
  const free = (x) => !x[KF];
  let row =
    rows.find((x) => x[KF] === k) ??
    // The site renamed the company since the last import ("Xtreme Solutions" became "Xtreme Solutions Corporate"):
    // same role and location under the old key.
    rows.find((x) => x[KF] && x[KF].split('|').slice(1).join('|') === k.split('|').slice(1).join('|') && sameCompany(x)) ??
    rows.find((x) => free(x) && sameCompany(x) && (norm(x.role) === r || blankRole(x))) ??
    rows.find((x) => free(x) && sameCompany(x) && similarRole(x)) ??
    // Indeed Apply emails name only the role, so those rows have no company yet.
    rows.find((x) => free(x) && !x.company && norm(x.role) === r);

  if (!row && seen.has(k)) {
    report.skippedRemoved.push(`${job.company}, ${job.role}`);
    continue;
  }

  const label = `${job.company}, ${job.role}`;
  if (!row) {
    const slug = `${c}-${r}`.replace(/\s+/g, '-').slice(0, 60);
    row = {
      id: `${site.idPrefix}-${slug}-${(job.applied_on ?? today).replace(/-/g, '')}`,
      applied_on: job.applied_on,
      company: job.company,
      role: job.role,
      via: job.via,
      status: 'Applied',
      from_board: '',
      note: `${job.location}. Found in your ${site.label} applied list.`,
      thread_ids: [],
      source: siteId,
      [KF]: k,
      last_activity: job.applied_on ?? today,
    };
    rows.unshift(row);
    report.added.push(label);
  } else {
    const filled = [];
    if (!row.company) {
      row.company = job.company;
      filled.push('company');
      // The old "the email names only the role" note no longer applies.
      if (row.note) row.note = row.note.replace(/[^.]*\b(role only|names (only )?the role)\b[^.]*\.?\s*/gi, '').replace(/\.(?=[A-Z])/g, '. ').trim();
    }
    if (blankRole(row)) {
      row.role = job.role;
      filled.push('role');
    }
    if (!row.applied_on && job.applied_on) {
      row.applied_on = job.applied_on;
      filled.push('date');
    }
    // An employer-site confirmation email for an application sent through this site: say where it really came from.
    if (['Employer site', 'Not in Gmail', 'Other'].includes(row.via)) row.via = job.via;
    if (!row[KF]) report.matched.push(`${label}${filled.length ? ` (filled in ${filled.join(', ')})` : ''}`);
    row[KF] = k;
  }
  seen.add(k);

  // ---- Updates: notes, status forward only, last_activity forward only ----
  for (const ev of job.events) {
    const m = UPDATE.exec(ev);
    if (!m) continue;
    const [, what, when] = m;
    const day = toDay(when) ?? (/^\d{4}-\d{2}-\d{2}$/.test(when) ? when : today);
    const kind = classify(what);
    if (kind === 'unknown') unknown.add(what);
    const noteBit = `${site.label}: ${what} ${day.slice(5).replace('-', '/')}`;
    if (!(row.note ?? '').includes(`${site.label}: ${what}`)) row.note = row.note ? `${row.note} ${noteBit}.` : `${noteBit}.`;
    if (!row.last_activity || day > row.last_activity) row.last_activity = day;

    const before = row.status;
    if (kind === 'Rejected' && !CLOSED.includes(before) && before !== 'Offer') row.status = 'Rejected';
    else if (kind === 'Closed' && before === 'Applied') row.status = 'Closed';
    else if (ORDER.includes(kind) && ORDER.includes(before) && ORDER.indexOf(kind) > ORDER.indexOf(before)) row.status = kind;
    if (row.status !== before) report.moved.push(`${label}: ${before} → ${row.status} (${what})`);
  }
}

if (dryRun) {
  console.log(JSON.stringify({ read: jobs.length, ...report, unknownLabels: [...unknown] }, null, 1));
  process.exit(0);
}

const write = (path, value) => {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 1)}\n`, 'utf8');
  renameSync(tmp, path);
};
write(APPLIED, rows);
mkdirSync(dirname(SEEN), { recursive: true });
write(SEEN, [...seen].sort());

const sources = JSON.parse(readFileSync(SOURCES, 'utf8'));
const meta = sources.sources?.find((s) => s.id === 'applied');
if (meta) {
  meta.updated = { at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), by: `Data sync (${site.name} list)` };
  write(SOURCES, sources);
}

console.log(`applied-import: read ${jobs.length} applications from ${site.name}.`);
for (const [title, list] of [
  ['Added', report.added],
  ['Matched to rows already in your log', report.matched],
  ['Status changes', report.moved],
  ['Left out because you removed them', report.skippedRemoved],
])
  if (list.length) console.log(`${title}:\n${list.map((x) => `  - ${x}`).join('\n')}`);
if (unknown.size) console.log(`Labels not understood (kept as notes): ${[...unknown].join('; ')}`);

#!/usr/bin/env node
// Lists federal IT openings in the Atlanta area that are open to the public, from USAJOBS (https://www.usajobs.gov).
//
//   npm run federal
//
// It calls the job search that the USAJOBS site itself uses (no API key, no email address sent), so every posting is
// live, with its own open and close dates. It asks for:
//   - the IT Management series (2210) and Computer Assistant series (0335),
//   - located in or negotiable to Atlanta, Georgia,
//   - open to the public or to recent graduates (internal-only and federal-employee-only jobs are left out),
// and writes public/data/federal_jobs.json. Each row says how its grade compares with an entry-level IT background.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'public', 'data');
const SEARCH = 'https://www.usajobs.gov/Search/ExecuteSearch';
const SERIES = ['2210', '0335'];
const LOCATION = 'Atlanta, Georgia';
// Who may apply: the public, plus recent graduates.
const OPEN_TO = new Set(['public', 'graduates']);
// Some announcements cover several series at once (e.g. clerical plus computer assistant); keep the IT-sounding ones.
const IT_TITLE = /\b(IT|information technology|computer|cyber\w*|infosec|network|systems?|software|help ?desk|technical support|data)\b/i;
// Duty stations around Atlanta, so a job listed first in Smyrna or Decatur still counts as the Atlanta area.
const METRO = /\b(Atlanta|Smyrna|Marietta|Decatur|Chamblee|Kennesaw|Dobbins|Fort McPherson|East Point|College Park|Forest Park|Duluth|Norcross|Lawrenceville|Alpharetta|Sandy Springs|Tucker|Conyers|Morrow|Peachtree)\b/i;
const SENIOR_TITLE = /\b(supervisory|supervisor|chief|director|manager|lead|senior|sr\.?|principal|architect)\b/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One page of results, with a pause first and a few retries if the site is slow or refuses. */
async function page(body) {
  for (let attempt = 0; ; attempt++) {
    await sleep(2000);
    try {
      const res = await fetch(SEARCH, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (daily-board)' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`USAJOBS ${res.status}`);
      return await res.json();
    } catch (err) {
      if (attempt >= 3) throw err;
      await sleep(5000 * 2 ** attempt);
    }
  }
}

/** Every result for the search, following the pager. */
async function searchAll() {
  const jobs = [];
  for (let p = 1; p <= 10; p++) {
    const res = await page({
      JobCategoryCode: SERIES,
      LocationName: [LOCATION],
      HiringPath: [...OPEN_TO],
      Page: String(p),
      SortField: 'opendate',
      SortDirection: 'desc',
    });
    jobs.push(...(res.Jobs ?? []));
    if (!res.Pager?.HasNextPage) break;
  }
  return jobs;
}

const ymd = (s) => (/^\d{4}-\d{2}-\d{2}/.test(String(s ?? '')) ? String(s).slice(0, 10) : null);

/** "GS 7-9", "NH 4", "GS 13". */
function grade(j) {
  const lo = String(j.LowGrade ?? '').replace(/^0+/, '');
  const hi = String(j.HighGrade ?? '').replace(/^0+/, '');
  if (!lo) return j.JobGrade || '';
  return `${j.JobGrade} ${lo === hi || !hi ? lo : `${lo}-${hi}`}`.trim();
}

/**
 * How the grade compares with about two years of IT support and a BS in Computer Science.
 * GS-5 to GS-9 is in reach (a bachelor's qualifies for GS-7; a year at GS-7 level for GS-9). GS-11 needs a year at
 * GS-9 level, and GS-12 and up need more. NH pay bands: NH-2 runs about GS-5 to GS-10, NH-3 about GS-11 to GS-13.
 */
function level(j) {
  const lo = Number(j.LowGrade);
  const kind = String(j.JobGrade ?? '');
  if (SENIOR_TITLE.test(j.Title ?? '')) return 'Senior or stretch';
  if (kind === 'GS' || kind === 'GG' || kind === 'WG') {
    if (lo <= 9) return 'Fits your level';
    if (lo <= 11) return 'A stretch';
    return 'Senior or stretch';
  }
  if (kind === 'NH') return lo <= 2 ? 'Fits your level' : lo === 3 ? 'A stretch' : 'Senior or stretch';
  // Other pay plans (court CL grades and the like): judge by the starting salary instead.
  const pay = Number(j.MinimumRange);
  if (!pay) return 'Check the grade';
  return pay <= 65_000 ? 'Fits your level' : pay <= 85_000 ? 'A stretch' : 'Senior or stretch';
}

/** "Atlanta, Georgia + 20 location(s)" → whether Atlanta is a named location; negotiable jobs count as Atlanta too. */
function where(j) {
  const d = String(j.LocationDisplay ?? '');
  if (/negotiable/i.test(d)) return { location: 'Location negotiable', area: 'Atlanta possible' };
  if (METRO.test(d.split('+')[0])) return { location: d.replace(/\s*\+\s*/, ' + '), area: 'Atlanta area' };
  // The search matched Atlanta, but it isn't the first location listed: one of many duty stations.
  return { location: d, area: 'Many locations' };
}

async function main() {
  const raw = await searchAll();
  const seen = new Set();
  const rows = [];
  for (const j of raw) {
    const id = String(j.DocumentID ?? '');
    if (!/^\d+$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    const paths = (j.HiringPath ?? []).map((h) => h.Code);
    if (!paths.some((p) => OPEN_TO.has(p))) continue;
    if (!IT_TITLE.test(j.Title ?? '')) continue;
    const { location, area } = where(j);
    rows.push({
      job_id: `usa-${id}`,
      title: j.Title,
      company: j.Department || j.Agency || 'Federal government',
      agency: String(j.SubAgency || j.Agency || '').slice(0, 80),
      location,
      area,
      grade: grade(j),
      pay: String(j.SalaryDisplay ?? '').replace(/\s*\((GS|NH|GG|CL|WG)[^)]*\)\s*$/, '').replace(/ Per year$/i, '/yr') || 'Not listed',
      // Some agencies write a paragraph here; keep the first phrase of each ("Full-time", "Permanent", "Term").
      schedule: [j.WorkSchedule, j.WorkType].filter(Boolean).map((x) => String(x).split(/\s+-\s+|[.,;(]/)[0].trim()).join(', '),
      open_to: (j.HiringPath ?? []).filter((h) => OPEN_TO.has(h.Code)).map((h) => h.SearchDisplay || h.Code),
      posted: ymd(j.PositionStartDate),
      apply_by: ymd(j.PositionEndDate),
      level: level(j),
      url: `https://www.usajobs.gov/job/${id}`,
      checked: new Date().toISOString().slice(0, 10),
    });
  }

  const order = { 'Fits your level': 0, 'A stretch': 1, 'Check the grade': 2, 'Senior or stretch': 3 };
  rows.sort((a, b) => (order[a.level] ?? 9) - (order[b.level] ?? 9) || String(a.apply_by).localeCompare(String(b.apply_by)));
  writeFileSync(join(DATA, 'federal_jobs.json'), `${JSON.stringify(rows, null, 1)}\n`);

  const sourcesPath = join(DATA, 'sources.json');
  if (existsSync(sourcesPath)) {
    const s = JSON.parse(readFileSync(sourcesPath, 'utf8'));
    s.sources = [
      ...s.sources.filter((x) => x.id !== 'federal_jobs'),
      {
        id: 'federal_jobs',
        title: 'Federal IT openings (USAJOBS)',
        kind: 'local-file',
        description:
          'Live federal IT postings (series 2210 and 0335) in or negotiable to Atlanta, open to the public or recent graduates, read through the USAJOBS site\'s own job search. Jobs open only to current federal employees are left out.',
        schedule: 'Read during each data sync with npm run federal.',
        staleAfterHours: 48,
        updated: { at: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), by: 'Federal jobs script' },
      },
    ];
    writeFileSync(sourcesPath, `${JSON.stringify(s, null, 1)}\n`);
  }
  const fit = rows.filter((r) => r.level === 'Fits your level').length;
  console.log(`federal-jobs: ${rows.length} federal IT openings open to the public (${fit} at your level); wrote public/data/federal_jobs.json`);
}

main().catch((err) => {
  console.error(`federal-jobs: ${err.message}`);
  process.exit(1);
});

#!/usr/bin/env node
// Lists State of Georgia IT openings from Team Georgia Careers (https://georgia.wd5.myworkdayjobs.com/en-US/TGC).
//
//   npm run georgia
//
// It calls the Workday job-search API that the careers page itself uses, so every posting is live,
// with the site's own posted and closing dates (not a cached web page). It reads:
//   - every posting in the Information Technology and Cyber Security job families, and
//   - postings from a few IT keyword searches whose titles look like IT support,
// skips teaching, tutoring and student-worker roles, and writes:
//   - public/data/georgia_jobs.json   (title, agency, where, pay, dates, link, years asked for)
//   - private/postings/ga-<req id>.md (the full posting text, for the resume match; never served)

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'public', 'data');
const POSTINGS = join(ROOT, 'private', 'postings');
const SITE = 'https://georgia.wd5.myworkdayjobs.com';
const API = `${SITE}/wday/cxs/georgia/TGC`;
const FAMILIES = ['Information Technology', 'Cyber Security'];
const SEARCHES = ['help desk'];
// Posting details already read are kept here for a few days, so each run only asks the site for new ones.
const CACHE = join(ROOT, 'private', 'georgia-cache');
const CACHE_DAYS = 3;

// Titles worth keeping from the keyword searches, and titles to drop everywhere.
const IT_TITLE = /\b(IT|info(rmation)?\s*tech\w*|help\s*desk|service desk|desktop|systems? (support|analyst|admin\w*|spec\w*)|network|cyber\w*|computer|tech(nology|nical)? support|technology spec\w*)\b/i;
const NOT_A_FIT = /\b(adjunct|instructor|instr|tutor|work study|lab assist|educational aide|faculty|professor|teacher)\b/i;
const SENIOR = /\b(chief|director|manager|architect|senior|sr\.?|lead|principal|head of|3|4|III|IV)\b/i;

const ATLANTA_AREA = new Set([
  'Atlanta', 'Decatur', 'Tucker', 'Marietta', 'Lawrenceville', 'Conyers', 'Alpharetta', 'Norcross', 'Smyrna',
  'Sandy Springs', 'Roswell', 'Duluth', 'Kennesaw', 'Doraville', 'Scottdale', 'East Point', 'Douglasville',
  'McDonough', 'Jonesboro', 'Stockbridge', 'Morrow', 'Clarkston', 'Austell', 'Acworth', 'Woodstock', 'Fayetteville',
  'Peachtree City', 'Covington', 'Lithonia', 'Stone Mountain', 'Snellville', 'Buford', 'Suwanee', 'Cumming',
  'Johns Creek', 'Lilburn', 'Forest Park', 'College Park', 'Union City', 'Fairburn', 'Powder Springs', 'Hiram',
  'Lovejoy', 'Riverdale', 'Chamblee', 'Dunwoody', 'Brookhaven', 'Mableton', 'Dallas', 'Canton', 'Newnan',
]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One polite request: a pause before each call, and backing off when the site says to slow down (429). */
async function api(path, body) {
  for (let attempt = 0; ; attempt++) {
    await sleep(3000);
    const res = await fetch(`${API}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 429 && attempt < 6) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || 5000 * 2 ** attempt;
      console.log(`  site asked to slow down; waiting ${Math.round(wait / 1000)}s`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) throw new Error(`Workday ${res.status} for ${path}`);
    return res.json();
  }
}

/** Postings for a search, 20 per page, up to `maxPages` pages (keyword searches only need their best matches). */
async function search(searchText, appliedFacets = {}, maxPages = 10) {
  const out = [];
  let total = Infinity;
  for (let offset = 0; offset < total && offset < maxPages * 20; offset += 20) {
    const page = await api('/jobs', { appliedFacets, limit: 20, offset, searchText });
    if (offset === 0) total = page.total ?? 0;
    if (!page.jobPostings?.length) break;
    out.push(...page.jobPostings);
    if (offset === 0) search.facets = page.facets;
  }
  return out;
}

/** The facet ids for the named job families, read from the site so they never go stale. */
async function familyIds() {
  const page = await api('/jobs', { appliedFacets: {}, limit: 1, offset: 0, searchText: '' });
  const fam = page.facets?.find((f) => f.facetParameter === 'jobFamily');
  return (fam?.values ?? []).filter((v) => FAMILIES.includes(v.descriptor)).map((v) => v.id);
}

const toText = (html) =>
  String(html ?? '')
    .replace(/<\/(p|li|div|h\d)>|<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const PHONE = /(\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g;

function field(text, label) {
  const m = new RegExp(`${label}:?\\s*\\n?([^\\n]+)`, 'i').exec(text);
  return m ? m[1].trim() : '';
}

/** The smallest number of years the minimum qualifications ask for, if stated ("Five (5) years", "3 years"). */
function minYears(text) {
  const min = text.search(/minimum qualifications/i);
  if (min < 0) return null;
  // The first figure after the heading is the requirement ("Five (5) years of ..."); later ones are often alternatives.
  const m = /\(?(\d{1,2})\)?\+?\s*(?:or more\s*)?years?/i.exec(text.slice(min, min + 1200));
  return m ? Number(m[1]) : null;
}

/** "SALARY RANGE: $56,310 - $73,677" → "$56,310 - $73,677"; anything without a dollar figure is "Not listed". */
function cleanPay(raw) {
  const s = String(raw ?? '').replace(/^\s*salary( range)?:\s*/i, '').trim();
  if (!/\$\s?\d/.test(s)) return 'Not listed';
  return s.replace(/,?\s*commensurate.*$/i, '').replace(/\s+annually$/i, '/yr').slice(0, 60);
}

async function main() {
  const found = new Map();
  let fromCache = false;
  try {
    const ids = await familyIds();
    for (const p of await search('', { jobFamily: ids })) found.set(p.externalPath, 'IT job family');
    for (const q of SEARCHES) {
      for (const p of await search(q, {}, 1)) if (!found.has(p.externalPath) && IT_TITLE.test(p.title)) found.set(p.externalPath, `"${q}" search`);
    }
  } catch (err) {
    // The site rate-limits searches. Fall back to the postings read in the last few days, which are cached.
    fromCache = true;
    console.log(`georgia-jobs: search unavailable (${err.message}); rebuilding from postings cached in the last ${CACHE_DAYS} days`);
    mkdirSync(CACHE, { recursive: true });
    for (const f of readdirSync(CACHE)) {
      const full = join(CACHE, f);
      if (!f.endsWith('.json') || Date.now() - statSync(full).mtimeMs > CACHE_DAYS * 86_400_000) continue;
      const url = JSON.parse(readFileSync(full, 'utf8')).jobPostingInfo?.externalUrl ?? '';
      const path = url.replace(/^https:\/\/[^/]+\/(?:[a-z]{2}-[A-Z]{2}\/)?TGC/, '');
      if (path.startsWith('/job/')) found.set(path, 'cached');
    }
    if (!found.size) throw err;
  }

  mkdirSync(POSTINGS, { recursive: true });
  mkdirSync(CACHE, { recursive: true });
  const rows = [];
  const skipped = [];
  for (const [path, how] of found) {
    // Teaching and student roles are dropped by title before spending a request on them.
    if (NOT_A_FIT.test(decodeURIComponent(path).replace(/[-_]/g, ' '))) continue;
    let d;
    const req = /_(JR\d+(?:-\d+)?)$/.exec(path)?.[1];
    const cached = req ? join(CACHE, `${req}.json`) : null;
    try {
      if (cached && existsSync(cached) && Date.now() - statSync(cached).mtimeMs < CACHE_DAYS * 86_400_000) {
        d = JSON.parse(readFileSync(cached, 'utf8'));
      } else {
        d = await api(path);
        if (cached) writeFileSync(cached, JSON.stringify(d));
      }
    } catch (err) {
      // One posting the site won't serve shouldn't sink the whole list.
      skipped.push(`${path} (${err.message})`);
      continue;
    }
    const i = d.jobPostingInfo ?? {};
    if (NOT_A_FIT.test(i.title ?? '') || !i.jobReqId) continue;
    if (/part\s*time/i.test(i.timeType ?? '')) continue;
    const text = toText(i.jobDescription);
    const city = (i.location ?? '').trim();
    const area = ATLANTA_AREA.has(city) ? 'Atlanta area' : /remote/i.test(`${i.remoteType ?? ''} ${city}`) ? 'Remote' : 'Elsewhere in Georgia';
    const years = minYears(text);
    const job_id = `ga-${i.jobReqId}`;
    rows.push({
      job_id,
      title: i.title,
      company: d.hiringOrganization?.name ? d.hiringOrganization.name.replace(/^(.*), (Georgia|Department of)$/, '$2 $1').replace(/^Georgia /, 'Georgia ') : field(text, 'Agency'),
      agency: field(text, 'Agency') || d.hiringOrganization?.name || '',
      location: city && !/^\d/.test(city) && city !== 'None' ? city : 'Not stated',
      area,
      time_type: i.timeType ?? '',
      pay: cleanPay(field(text, 'Compensation Details') || field(text, 'Salary')),
      posted: i.startDate ?? null,
      apply_by: i.endDate ?? null,
      min_years: years,
      level: SENIOR.test(i.title) || (years ?? 0) >= 5 ? 'Senior or stretch' : 'Fits your level',
      found_by: how,
      url: `${SITE}/en-US/TGC${path}`,
      checked: new Date().toISOString().slice(0, 10),
    });
    // The full posting, for the resume match. Contact details are stripped; never served to the browser.
    const body = text.replace(EMAIL, '[email]').replace(PHONE, '[phone]').replace(/Explore a World of Opportunity[\s\S]*?(?=Job Title)/i, '');
    writeFileSync(
      join(POSTINGS, `${job_id}.md`),
      `# ${i.title}, ${field(text, 'Agency') || 'State of Georgia'} (${city || 'Georgia'})\nSource: Team Georgia Careers (Workday API), read ${new Date().toISOString().slice(0, 10)}.\n\n${body.slice(0, 9000)}\n`,
    );
  }

  const order = { 'Atlanta area': 0, Remote: 1, 'Elsewhere in Georgia': 2 };
  rows.sort(
    (a, b) =>
      (order[a.area] ?? 3) - (order[b.area] ?? 3) ||
      Number(a.level !== 'Fits your level') - Number(b.level !== 'Fits your level') ||
      String(b.posted).localeCompare(String(a.posted)),
  );
  writeFileSync(join(DATA, 'georgia_jobs.json'), `${JSON.stringify(rows, null, 1)}\n`);

  const sourcesPath = join(DATA, 'sources.json');
  if (existsSync(sourcesPath)) {
    const s = JSON.parse(readFileSync(sourcesPath, 'utf8'));
    s.sources = [
      ...s.sources.filter((x) => x.id !== 'georgia_jobs'),
      {
        id: 'georgia_jobs',
        title: 'State of Georgia IT openings',
        kind: 'local-file',
        description: 'Live IT and cybersecurity postings from Team Georgia Careers (state agencies and technical colleges), read through the careers site\'s own job-search API. Teaching and student-worker roles are left out.',
        schedule: fromCache ? 'Rebuilt from cached postings because the site was rate-limiting searches; postings that closed since may still show.' : 'Read during each data sync with npm run georgia.',
        staleAfterHours: 48,
        updated: { at: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), by: 'Georgia jobs script' },
      },
    ];
    writeFileSync(sourcesPath, `${JSON.stringify(s, null, 1)}\n`);
  }
  const near = rows.filter((r) => r.area === 'Atlanta area').length;
  console.log(`georgia-jobs: ${rows.length} IT openings (${near} in the Atlanta area); wrote public/data/georgia_jobs.json`);
  if (skipped.length) console.log(`georgia-jobs: skipped ${skipped.length} the site wouldn't serve:\n  ${skipped.join('\n  ')}`);
}

main().catch((err) => {
  console.error(`georgia-jobs: ${err.message}`);
  process.exit(1);
});

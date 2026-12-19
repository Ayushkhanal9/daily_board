// The daily picks routine runs on claude.ai and can't see this Mac's applied log or "Not interested" list.
// This script carries both ways between them, through two documents in the board's store that its page never draws:
//
//   node scripts/role-skip.mjs build
//     Writes private/board/it_skip.json from applied.json and dismissed_roles.json: listing id, company and title only.
//     The sync then stores it as local/it_skip on the board, and the routine leaves those roles out of its picks.
//
//   node scripts/role-skip.mjs spares <downloaded local/it_spares json>
//     The routine stores its next 5 picks (ranks 11-15) as local/it_spares. This adds them to public/data/it_roles.json,
//     so a pick you apply to or pass on during the day is replaced by the next one on this page.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'public', 'data');
const SKIP_FILE = join(ROOT, 'private', 'board', 'it_skip.json');
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/;
const MONEY = /\$\s?\d/;

const read = (file, fallback) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
};
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const norm = (s) => clean(s, 300).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function build() {
  const applied = read(join(DATA, 'applied.json'), []);
  const dismissed = read(join(DATA, 'dismissed_roles.json'), []);
  const rows = [];
  const seen = new Set();
  const add = (r, why) => {
    const row = { job_id: clean(r.job_id, 160), company: clean(r.company, 120), title: clean(r.title ?? r.role, 200), why };
    if (!row.title) return;
    for (const v of Object.values(row)) if (EMAIL.test(v) || MONEY.test(v)) throw new Error(`skip list row looks private: ${row.title}`);
    if (!row.job_id) delete row.job_id;
    const key = row.job_id || `${norm(row.company)}|${norm(row.title)}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push(row);
  };
  for (const r of applied) add(r, 'applied');
  for (const r of dismissed) add(r, 'not interested');
  mkdirSync(dirname(SKIP_FILE), { recursive: true });
  const doc = {
    description: "Roles the owner applied to or marked Not interested on the local board. The daily IT picks leave these out. Written by each data sync; listing id, company and title only.",
    updated_at: new Date().toISOString(),
    count: rows.length,
    rows,
  };
  writeFileSync(SKIP_FILE, `${JSON.stringify(doc, null, 1)}\n`);
  console.log(`role-skip: ${rows.length} roles (${applied.length} applied rows, ${dismissed.length} not interested) -> ${SKIP_FILE}`);
}

function spares(file) {
  if (!file) throw new Error('Give the downloaded local/it_spares file');
  const doc = read(file, null);
  const list = Array.isArray(doc?.rows) ? doc.rows : null;
  if (!list) throw new Error(`${file} has no rows list`);
  const rolesFile = join(DATA, 'it_roles.json');
  const top = read(rolesFile, []).filter((r) => (r.rank || 99) <= 10);
  const checked = top[0]?.checked;
  // Spares from another day's run would sit under a newer top 10 they weren't ranked against.
  if (!checked || doc.checked !== checked) {
    writeFileSync(rolesFile, `${JSON.stringify(top, null, 1)}\n`);
    console.log(`role-skip: spares are from ${doc.checked ?? 'an unknown day'}, the top 10 from ${checked ?? 'an unknown day'}; none added.`);
    return;
  }
  const have = new Set(top.flatMap((r) => [r.job_id, `${norm(r.company)}|${norm(r.title)}`]));
  const extra = [];
  for (const r of list) {
    if (!r || !r.job_id || !r.title || !r.company || !r.location) continue;
    if (have.has(r.job_id) || have.has(`${norm(r.company)}|${norm(r.title)}`)) continue;
    have.add(r.job_id);
    extra.push({ ...r, rank: 11 + extra.length });
  }
  writeFileSync(rolesFile, `${JSON.stringify([...top, ...extra.slice(0, 10)], null, 1)}\n`);
  console.log(`role-skip: added ${Math.min(extra.length, 10)} spare picks (ranks 11+) to it_roles.json`);
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'build') build();
else if (cmd === 'spares') spares(arg);
else {
  console.error('Usage: node scripts/role-skip.mjs build | spares <file>');
  process.exit(1);
}

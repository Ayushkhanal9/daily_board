#!/usr/bin/env node
// Scores how well your resume matches each of today's top IT support roles, using the DeepSeek API.
//
//   npm run match            score roles whose resume or posting changed since the last run
//   npm run match -- --force score every role again
//
// Reads:  private/resume.md, private/postings/<job_id>.md, public/data/it_roles.json, public/data/georgia_jobs.json
// Writes: public/data/resume_match.json (scores and suggestions only; no resume text, no contact details)
//
// The API key (DEEPSEEK_API_KEY) comes from the environment, or from a .env file in this folder or the folder above it.
// It is never printed or copied here.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'public', 'data');
const PRIVATE = join(ROOT, 'private');
const OUT = join(DATA, 'resume_match.json');
const MODEL = 'deepseek-flash';
const ENDPOINT = 'https://api.deepseek.com/chat/completions';
const PROMPT_VERSION = 2; // bump when the prompt changes, so every role is scored again
const FORCE = process.argv.includes('--force');

function loadKey() {
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY;
  const candidates = [join(ROOT, '.env'), join(ROOT, '..', '.env')];
  for (const envPath of candidates.filter((p) => existsSync(p))) {
    for (const line of readFileSync(envPath, 'utf8').split('\n')) {
      const m = /^\s*(?:export\s+)?DEEPSEEK_API_KEY\s*=\s*(.*)\s*$/.exec(line);
      if (m) return m[1].replace(/^["']|["']$/g, '');
    }
  }
  throw new Error('No DEEPSEEK_API_KEY: set it in the environment or in a .env file here or in the parent folder');
}

const readJson = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback);
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const SYSTEM = `You are an experienced technical recruiter for IT support, help desk and desktop support roles.
You compare one candidate's resume with one job posting, the way an applicant tracking system and a hiring manager would.
Rules:
- Judge only from what the resume actually says. Do not assume skills it doesn't state.
- Never invent experience. A suggested bullet may only reword or expand on something the resume already lists
  (a job, a skill, a tool). If a bullet needs a detail you can't see, write it with a [bracketed placeholder] for the candidate to fill in.
- Be specific to this posting. Short, plain sentences.
Return only a JSON object with exactly these keys:
{
  "score": integer 0-100, how well the resume as written matches the posting's must-have requirements (70+ strong, 50-69 worth applying after edits, below 50 a stretch),
  "verdict": one sentence on the overall fit,
  "covered": up to 6 short phrases, requirements from the posting that the resume clearly shows,
  "missing": up to 6 short phrases, must-have or strongly preferred requirements the resume doesn't show, most important first,
  "bullets": exactly 3 resume bullet points to add or rewrite for this application, each starting with a strong verb,
  "keywords": up to 6 exact terms from the posting worth adding to the resume's skills section if true
}`;

function hashOf(...parts) {
  return createHash('sha256').update(parts.join('\n---\n')).digest('hex').slice(0, 16);
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const cleanText = (s, max) => String(s ?? '').replace(EMAIL, '[email]').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanList = (v, n, max) => (Array.isArray(v) ? v : []).map((s) => cleanText(s, max)).filter(Boolean).slice(0, n);

async function score(key, resume, posting) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 240_000);
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 16000,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: `RESUME\n${resume}\n\nJOB POSTING\n${posting}` },
        ],
      }),
    });
    if (!res.ok) throw new Error(`DeepSeek HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const body = await res.json();
    const raw = JSON.parse(body.choices?.[0]?.message?.content ?? '{}');
    const s = Math.round(Number(raw.score));
    if (!Number.isFinite(s) || s < 0 || s > 100) throw new Error('score missing or out of range');
    return {
      score: s,
      verdict: cleanText(raw.verdict, 300),
      covered: cleanList(raw.covered, 6, 120),
      missing: cleanList(raw.missing, 6, 120),
      bullets: cleanList(raw.bullets, 3, 260),
      keywords: cleanList(raw.keywords, 6, 50),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const resumePath = join(PRIVATE, 'resume.md');
  if (!existsSync(resumePath)) throw new Error('private/resume.md is missing');
  const resume = readFileSync(resumePath, 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim();
  // Today's top 10, plus State of Georgia openings in the Atlanta area or remote that fit your level (senior roles and the rest of the state aren't scored).
  const georgia = readJson(join(DATA, 'georgia_jobs.json'), [])
    .filter((g) => g.area !== 'Elsewhere in Georgia' && g.level === 'Fits your level')
    .map((g) => ({ job_id: g.job_id, company: g.agency || g.company, title: g.title, source: 'Team Georgia Careers' }));
  const roles = [...readJson(join(DATA, 'it_roles.json'), []), ...georgia];
  const previous = new Map(readJson(OUT, []).map((r) => [r.job_id, r]));
  const key = loadKey();

  const results = await Promise.all(
    roles.map(async (role) => {
      const base = { job_id: role.job_id, company: role.company, title: role.title, checked: today() };
      const postingPath = join(PRIVATE, 'postings', `${role.job_id}.md`);
      if (!existsSync(postingPath)) {
        return { ...base, score: null, reason: `${role.source ?? 'This'} posting couldn't be read in full` };
      }
      const posting = readFileSync(postingPath, 'utf8');
      const input_hash = hashOf(PROMPT_VERSION, MODEL, resume, posting);
      const cached = previous.get(role.job_id);
      if (!FORCE && cached?.input_hash === input_hash && cached.score !== null) {
        console.log(`  same as before  ${role.company}`);
        return cached;
      }
      try {
        const result = await score(key, resume, posting);
        console.log(`  scored ${String(result.score).padStart(3)}  ${role.company}`);
        return { ...base, ...result, model: MODEL, input_hash };
      } catch (err) {
        console.error(`  failed          ${role.company}: ${err.message}`);
        return cached ?? { ...base, score: null, reason: `Scoring failed: ${err.message.slice(0, 120)}` };
      }
    }),
  );

  writeFileSync(OUT, `${JSON.stringify(results, null, 1)}\n`);

  const sourcesPath = join(DATA, 'sources.json');
  const sources = readJson(sourcesPath, null);
  if (sources) {
    const entry = {
      id: 'resume_match',
      title: 'Resume match for today\'s picks',
      kind: 'local-file',
      description: `How well your resume (private/resume.md) matches each readable posting in the top 10, scored by DeepSeek (${MODEL}).`,
      schedule: 'Scored during each data sync, only for roles whose posting or your resume changed.',
      staleAfterHours: 48,
      updated: { at: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), by: 'Resume match script' },
    };
    sources.sources = [...sources.sources.filter((s) => s.id !== 'resume_match'), entry];
    writeFileSync(sourcesPath, `${JSON.stringify(sources, null, 1)}\n`);
  }
  const scored = results.filter((r) => r.score !== null).length;
  console.log(`match-resume: ${scored} of ${results.length} roles scored; wrote public/data/resume_match.json`);
}

main().catch((err) => {
  console.error(`match-resume: ${err.message}`);
  process.exit(1);
});

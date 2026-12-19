# Daily Board

A job-search, portfolio and health dashboard built with React 19, TypeScript 7 and Vite 8, with no backend.
The page has three tabs: Job search, Portfolio & market, and Health & to-dos. `App.tsx` places each card in its tab.

## Personal setup (read first)

This repo holds no one's personal information. Each person keeps theirs in files that git ignores:

- `CLAUDE.local.md`: your name, your claude.ai board URL, your scheduled-task IDs, where your tools live, and any rules
  you've decided on. Claude Code reads it alongside this file. Copy `CLAUDE.local.example.md` to start.
- `private/career-facts.md`: your resume and career facts. Copy `careerfacts.md` (the template) there and fill it in.
  Resume matching, cover letters and application answers use only what's confirmed in it.
- `private/resume.md`: the resume text that `npm run match` scores against each posting.
- `.env` (in this folder or its parent): `DEEPSEEK_API_KEY=...`. Never print it or copy it anywhere.
- `.claude/launch.json`: copy `.claude/launch.example.json`; it lets Claude Code preview the app.

"The owner" in this repo's docs and code means whoever runs this copy. Where `CLAUDE.local.md` gives a name, use it.

## Run it

- `npm install`, then `npm run dev` serves the app at http://localhost:5173.
- `npm run typecheck`, `npm run check:data` and `npm run build` (output goes to `dist/`) are the checks to run after a change.
- Install new packages with `npm install --before=<two weeks ago>`, so a freshly published bad release can't get in.

## Layout

- `src/App.tsx` is the page, section by section. To add a section, write a component and place it here.
- `src/components/` holds one component per section, plus `ui.tsx` with the shared pieces: Card, Chip, FreshChip, Tile, Val, tableRows, StageCell and ExternalLink.
- `src/lib/types.ts` holds the data contracts: one interface per file in `public/data`.
- `src/lib/data.tsx` loads every data file once. Components call `useSource('<id>')` and get `{ status: 'loading' | 'ok' | 'missing' | 'error' }`.
- `src/lib/calc.ts` holds the derived numbers: positions, next interview and counts. Keep math here, not in components.
- `src/lib/format.ts` formats every number and date, with an em dash for a missing value.
- `src/styles/tokens.css` holds colors, spacing and type as CSS variables, for light and dark. Use the variables, never raw colors.
- `src/styles/board.css` holds the layout. Below about 620px, tables stack into small cards through a container query on `.db`. Each table has its own narrow-layout rules there.

## Data

- `public/data/<source>.json`, one per source in `types.ts`, plus `sources.json`, which records each source's title, description, `updated {at, by}`, `staleAfterHours` and `sample` flag.
  All of these files are gitignored because they hold personal data.
- `pipeline`, `it_roles`, `openings` and `quotes` are written by scheduled claude.ai tasks to a claude.ai board, and the sync copies them here. `holdings` is sample data.
  `recruiting_inbox` and `application_confirmations` are Gmail snapshots taken during a sync.
- `applied.json` is editable from the page under `npm run dev`: "Mark applied" in the job lists, an add form, a status menu, a company field and Remove. The page posts to `/api/applied`, a dev-only endpoint defined in `vite.config.ts` that validates the change (no email addresses or pay figures) and rewrites the file. The owner's edits win over email: see the sync skill.
- Statuses: Applied, Screening, Interviewing, Offer, Rejected, Not pursuing, Closed (`STATUS_OPTIONS` in `calc.ts`). Rejected, Not pursuing and Closed all count as closed (`isClosed`); use it rather than comparing with 'Closed'. `snapshot.mjs`, `vite.config.ts` and `check-data.mjs` keep their own copies of the list, so change them together.
- "Your applications" has a status menu under `npm run dev`. Choices go to `pipeline_overrides.json` through the dev-only `/api/pipeline-status` endpoint, and `usePipeline()` (`src/lib/pipeline.ts`) applies them over the Gmail-built `pipeline.json`. The header, tiles and snapshot all read through it. The sync never edits that file. A choice is also copied to the matching `applied.json` row when exactly one row has that company.
- "Mark done" on a "Your move" row writes `pipeline_done.json` `{id, company, role, done_on, note}` through the dev-only `/api/pipeline-done` endpoint. `mergeDone()` in `src/lib/pipeline.ts` then shows "Waiting to hear back" and drops it from "Waiting on you", until the employer's next email (a `last_email` after `done_on`) brings a new step. `snapshot.mjs` mirrors it. The sync never edits that file.
- Employer emails: each sync runs step 2b of the sync skill, a Gmail check that doesn't depend on subject words (hiring-system senders, Promotions included, any field of job). What it finds before the evening refresh goes in `pipeline_local.json` (pipeline rows plus `found_at`). `mergeLocal()` in `src/lib/pipeline.ts` shows a local row in place of the board's row for the same application (`sameApplication`: same id, or same company and mostly the same role words) only while its `last_email` is newer. `snapshot.mjs` mirrors both. The evening refresh and the midday email check run the same three searches, so change their prompts together.
- The 45-day rule: an open application (in `applied` or `pipeline`) with no email or update for 45 days is shown as Closed and left out of open counts and "Waiting on you", until an email from the employer gives it a newer date. It's computed in `calc.ts` (`DEAD_AFTER_DAYS`) from `last_activity` / `applied_on` and `pipeline.last_email`, never written as a status. Changing a status on the page restarts the clock.
- The Top 10 IT picks list and the header's pick counts leave out any pick already in `applied.json` (same `job_id`, or same company and role) and picks marked "Not interested" (`dismissed_roles.json`, written through the dev-only `/api/dismissed-roles` endpoint). `topPicks()` in `src/lib/applied.ts` then shows the first 10 that remain by rank, so spare picks ranked below #10 move up into the gaps.
- The daily picks routine can't see this computer, so each sync stores a skip list (`npm run role-skip`: listing id, company and title of applied and Not interested roles) as `local/it_skip` in the board's store, and the routine leaves those roles out. The routine stores its ranks 11-15 as `local/it_spares`; `npm run role-spares` adds them to `it_roles.json` as spares.
- ZipRecruiter and Glassdoor applications: neither site sends usable confirmation emails, so each sync reads the owner's signed-in applied list in the built-in browser.
  The pages are ZipRecruiter "My Jobs › Applied" (https://www.ziprecruiter.com/candidate/my-jobs) and Glassdoor "Job activity › Applied" (https://www.glassdoor.com/member/profile/savedJobActivity?content=applied).
  The sync saves the page text to `private/<site>/applied-<date>.txt` and runs `npm run zip-applied` or `npm run glassdoor-applied` (`scripts/applied-import.mjs --site …`).
  That merges into `applied.json` with source "ziprecruiter" or "glassdoor". The owner's edits win, and a removed row stays removed (`private/<site>/seen.json`). Status updates move statuses forward only. Glassdoor's pay estimates are never copied.
  This is reading the owner's own account pages, not job listings, so the never-WebFetch rule below doesn't apply.
  If a page is signed out or shows a bot check, stop and ask the owner to sign in in the browser pane (never get past a CAPTCHA, never type a password).
- `applied` (the log of every job applied to) and `skill_themes` (qualifications that recur across the current top 10) exist only here. The sync adds new application confirmations to `applied.json` (never removing rows) and rebuilds `skill_themes.json` from the full postings.
- Resume match: `npm run match` (`scripts/match-resume.mjs`) scores `private/resume.md` against each saved posting in `private/postings/<job_id>.md` with the DeepSeek API (`deepseek-flash`) and writes only scores and suggestions to `resume_match.json`. It caches by a hash of resume + posting + prompt version + model, so unchanged roles cost nothing. `private/` is gitignored and never served; never copy resume or posting text into `public/data`.
- State of Georgia jobs: `npm run georgia` (`scripts/georgia-jobs.mjs`) reads Team Georgia Careers (Workday, tenant `georgia`, site `TGC`) through its own job-search API, which returns live postings. That's allowed, unlike WebFetching job pages. It writes `georgia_jobs.json` and saves full postings to `private/postings/ga-<req id>.md`. The site rate-limits (HTTP 429), so the script waits between requests and backs off; don't remove that.
- Federal jobs: `npm run federal` (`scripts/federal-jobs.mjs`) reads USAJOBS through the search the site itself uses (`POST /Search/ExecuteSearch`, no API key, no email address sent). It takes series 2210 and 0335 in or negotiable to Atlanta, open to the public or recent graduates, labels each by grade and writes `federal_jobs.json`.
- Health & to-dos tab:
  - Apple Health has no web API. An iPhone Shortcut (set up from `docs/health-shortcut.md`) saves `health-YYYY-MM-DD.json` each evening to iCloud Drive › Shortcuts › DailyBoard.
  - `npm run health` (`scripts/health-import.mjs`) merges those files into `health_days.json` and `workouts.json`, keeping only whitelisted fields.
  - `todos.json`, `habits.json` and `body_log.json` are edited from the page through the dev-only `/api/health-log` endpoint in `vite.config.ts`.
  - Workout days, streaks and weight series are computed in `calc.ts`. The shared charts (`WeeklyBars`, `MiniLine`) are in `src/components/charts.tsx`.
- History: `npm run snapshot` (`scripts/snapshot.mjs`) appends one row per day to `history.json`; the Trends section reads it. Its 45-day logic mirrors `calc.ts`, so change both together.
- To refresh the data, run the `sync-board-data` skill (`.claude/skills/sync-board-data/SKILL.md`). Then run `npm run check:data`, which validates the shapes and the privacy rules.

## Privacy rules

These are hard rules.

- Nothing personal goes into a tracked file: no names, employers, applications, resume text, career facts, board URLs, task IDs or home-folder paths. Those belong in `CLAUDE.local.md` or `private/`.
- In `pipeline`: company, role, stage, dates and next steps only. Never meeting links, meeting IDs, passcodes, phone numbers, pay figures, or anyone's name or email address.
- No email addresses anywhere in `public/data`. Senders are named by organization.
- No email address, match token, utm parameter or other tracking parameter in any URL. Gmail's `viewUrl` carries `authuser=<email>`, so build Gmail links from the thread id.
- One exception: a ZipRecruiter `job-redirect?match_token=…` link is allowed, because it's the only link that opens the exact posting. Keep only `match_token`. `check-data.mjs` allows exactly that form.
- Health data (`health_days`, `workouts`, `body_log`) is health information: only the whitelisted numbers, dates and workout names. It never ships anywhere.
- Keep `public/data` out of git. `dist/` includes whatever is in `public/data`, so decide what data ships before publishing a build anywhere.

## Scheduled tasks

- The claude.ai routines (daily IT picks, the evening board refresh, the midday employer email check) and the local sync are listed, with their IDs, in `CLAUDE.local.md`. Look at a routine with RemoteTrigger `get`; never send it a partial update.
- They write to the claude.ai board, not to this folder. Changing a data shape means changing their prompts as well as `types.ts` and `scripts/check-data.mjs`.
- Never WebFetch job sites to find or check listings, because cached pages show removed jobs. Use the job-board connectors and the alert emails.

## Adding a component

- Read data with `useSource`. Render table rows with `tableRows`, which handles the loading, missing, error and empty states. Format values with `format.ts`. Show freshness with `<FreshChip id="..." label="..." />`.
- Wrap each section in `<Card id=... title=...>`, with a stable `id`. For a new table, add its narrow-layout rules to `board.css`.
- Charts use d3 for scales and shapes and React for the SVG. One y-axis, 2px lines, a crosshair tooltip and a table view. A single series uses `--series-1`.
- Label anything that comes from what the owner said in chat, rather than from an account, as Sample.

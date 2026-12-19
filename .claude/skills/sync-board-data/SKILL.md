---
name: sync-board-data
description: Pull the latest data from the claude.ai Daily Board into public/data and take fresh Gmail snapshots, so the local dashboard is current. Use when asked to sync, refresh, pull or update the dashboard's data.
---

# Sync the board's data

The scheduled tasks write to the claude.ai board whose URL is in `CLAUDE.local.md`.
This copies what they wrote into `public/data/`, then re-runs the board's two live Gmail searches as snapshots.
Don't change the scheduled tasks or the claude.ai board while doing this.

## 1. Copy the board's file datasets

1. Load the tools with ToolSearch (`select:ArtifactData`), then run `ArtifactData` `list` on collection `datasets` with the board URL.
2. Copy these five file datasets: pipeline, it_roles, openings, quotes, holdings.
   Skip `pipeline_notes`: past-chat applications are not shown on the local board.
   For each one, the asset id is the part of `source.url` after `/_blob/`.
   Read it with `Artifact` `read`, `url` = the board, `path` = the asset id. The result names the file it saved.
3. Copy each saved file unchanged to `public/data/<dataset id>.json`.
   Never touch `public/data/pipeline_overrides.json`: it holds the statuses the owner chose in "Your applications" (Rejected, Not pursuing and so on), and they win over the copied pipeline. If the new pipeline has a newer `last_email` for an application they marked Rejected, Not pursuing or Closed, mention it in your summary so they can decide; don't change their choice.
4. In `public/data/sources.json`, set that source's `updated` to the dataset's `updated` (`{ at, by }`).
   Write `by` as the task's name: "Scheduled refresh" means Daily Board refresh, "Midday email check" means Midday employer email check, and "Daily IT roles" means Daily IT support picks.

5. ZipRecruiter links in `it_roles.json`: any pick whose `url` is still a `ziprecruiter.com/jobs-search` search gets a direct link.
   Run the ZipRecruiter connector's `search_jobs` with the pick's core title (no "(Remote)", "Full Time" or text after a dash), plus `location_types` REMOTE for a remote pick or its city as `location`.
   When a result has the same title and company, set `url` to its `job_redirect_url` with only `match_token` kept: `https://www.ziprecruiter.com/job-redirect?match_token=<token>` (drop `tsid`, `auto_apply` and everything else).
   Skip a result marked `is_external: true`: its token carries the employer's own link with a `utm_source` tag inside it (check-data rejects it). Leave that pick's search link.
   Leave the search link if no result matches; the page rebuilds a cleaner search for it. Never show the listing key.

6. Spare picks: run ArtifactData `get` on collection `local`, doc_id `it_spares` with `out_dir` set to the scratchpad, then `npm run role-spares -- <saved file>`.
   The daily picks routine stores its ranks 11-15 there (not as a dataset, so the claude.ai board doesn't show them). The script adds them to `it_roles.json` only when they're from the same run as the top 10, so this page can fill a gap when the owner applies to or passes on a pick. If the document doesn't exist yet, skip this.

## 2. Take the Gmail snapshots

Run Gmail `search_threads` with the exact `source.args` of the board's `recruiting_inbox` and `application_confirmations` datasets, as read in step 1.
Don't retype the queries from memory.

- `application_confirmations.json`: `[{ "thread_id": "<id>" }, ...]`, one row per thread.
- `recruiting_inbox.json`: one row per thread, built from its newest message:
  `{ "thread_id", "date" (ISO), "from", "domain", "subject", "messages", "url" }`
  - `from` is an organization, never a person's name. For a job-board relay (noreply@indeed.com and the like), use the display name, which is the employer. For a person's address, use the company that owns the domain (shepherd.org is Shepherd Center). Write "You" when you sent the newest message.
  - `domain` is the sender's domain only, never the full address. Leave it empty for "You".
  - `url` is `https://mail.google.com/mail/u/0/#all/thread-f:<the hex thread id as a decimal number>`. Never copy Gmail's `viewUrl`: it carries the owner's email address in `authuser=`.
  - Leave out snippets, recipients and labels. Snippets carry meeting links and passcodes.
- Set both sources' `updated` to `{ "at": <now, UTC ISO>, "by": "Data sync" }`.

## 2b. Check every employer email (`public/data/pipeline_local.json`)

This is the board's "eye" for interview, offer and next-step emails, so it never depends on subject words.
This step exists because an employer's "Next Steps" email (screener questions and an assessment) was once missed: its subject had none of the old keywords, one copy landed in Promotions, and the evening refresh hadn't run yet. Run this step on every sync, and whenever the owner asks you to check their email.

1. Window: `newer_than:<N>d`, where N covers the time since `syncedAt` in `sources.json` plus one day, and is at least 3.
2. Run these three Gmail `search_threads` calls (view `THREAD_VIEW_SUMMARY`, pageSize 50, and fetch the next page whenever a `nextPageToken` comes back). They are the same searches the evening refresh and the midday email check use; change all three together (their prompt texts are in `private/board/refresh-prompt.txt` and `private/board/midday-email-prompt.txt`).
   - `newer_than:<N>d -in:sent -category:promotions -category:social -category:forums -from:(glassdoor.com OR jobalerts-noreply@linkedin.com OR jobs-noreply@linkedin.com OR lensa.com OR match.indeed.com OR alert@indeed.com OR jobright.ai OR talent.com OR monster.com OR simplyhired.com)`
   - `newer_than:<N>d -in:sent category:promotions (from:(paylocity.com OR icims.com OR myworkday.com OR greenhouse-mail.io OR greenhouse.io OR lever.co OR ashbyhq.com OR bamboohr.com OR ukg.net OR applicantstack.com OR smartrecruiters.com OR jobvite.com OR taleo.net OR successfactors.com OR adp.com OR workablemail.com OR clrco.com OR clearcompany.com OR paycomonline.com OR paycor.com OR applytojob.com OR breezy.hr OR calendly.com OR sparkhire.com OR hirevue.com OR amazon.jobs) OR "next steps" OR "next step" OR "move forward" OR interview OR assessment OR "your application" OR candidacy)`
   - `newer_than:<N>d -in:sent from:(inmail-hit-reply@linkedin.com OR messages-noreply@linkedin.com)`
   Don't build one long query with many quoted phrases instead: the Gmail connector misreads it and matches nearly everything.
3. Read the subject, sender name and snippet of every thread. Keep each one from an employer, a hiring system, a scheduling or assessment service, or a recruiter about a job the owner applied to (any field, not only IT) or about a specific role for them. An email that names a company or role in `applied.json` or `pipeline.json` is theirs. Skip job alerts, newsletters, receipts and marketing; when unsure, read it. Read each kept thread (`get_message` or `get_thread`, plain text).
4. Compare with `pipeline.json` (just copied) after `pipeline_local.json` is applied, the way the page does (`mergeLocal` in `src/lib/pipeline.ts`). For each email that is newer than what the board shows, or about an application the board doesn't have, write a row in `pipeline_local.json`:
   `{ id, company, role, stage, detail, last_email, next, next_at, your_move, found_at }`, the pipeline's own shape plus `found_at` (UTC ISO now).
   - Use the board row's `id` when it's the same application; otherwise a new slug of company plus role.
   - Stage rules: a confirmation is Applied. An email that asks the owner to do something (fill out a form, answer screener questions, take an assessment, record a video, pick an interview time, reply) is Screening with `your_move: true` and `next` saying exactly what to do and by when. A live interview invite is Interviewing, with `next_at` from the email or its calendar file. An offer is Offer. A rejection is Rejected.
   - Privacy: company, role, stage, dates and next steps only. No pay figures (not even the salary a screener asks for), phone numbers, meeting links or IDs, passcodes, or anyone's name or email address.
   - The page shows a local row in place of the board's row while its `last_email` is newer, or on the same day when its `found_at` is later than the board's pipeline `updated.at` (a reply the same afternoon). The refresh takes over once it catches up.
5. Remove local rows the board's `pipeline.json` has caught up with (same application, board `last_email` after the local one, or the same day with the board's pipeline `updated.at` after the row's `found_at`), and closed rows older than 30 days.
6. Apply the same news to `applied.json` (step 3): add the thread ids, move `status` forward, set `last_activity`.
7. If a row in `pipeline_done.json` (a step the owner marked done) has a newer employer email, leave that file alone: the newer `last_email` already brings the row back as their move.

## 3. Update tthey applied-jobs log (`public/data/applied.json`)

This file lives only here; never replace it, only add to it and update it.
the owner edits it from the page as well (rows with `"source": "you"`, and any status or company they changed). Their edits win:
never remove a row, never undo a status they set, and never re-add a row they removed (if a confirmation's thread id isn't in the file and the job looks like one they removed, leave it out and mention it in your summary instead).

1. Run Gmail `search_threads` (view `THREAD_VIEW_SUMMARY`, pageSize 50) with
   `newer_than:14d -in:sent (from:indeedapply@indeed.com OR from:applyonline@dice.com OR subject:("thank you for applying" OR "application received" OR "thank you for your application" OR "your application" OR "application for"))`.
2. Skip any thread whose id is already in some row's `thread_ids`. Skip "continue your application" reminders (not submitted) and rejections, which update a row instead.
3. If a new confirmation is for a job already in the log (same `job_id`, or same company and role within a few days, which is typical after the owner clicks "Mark applied"), add the thread id to that row's `thread_ids` and change nothing else.
   Otherwise add a row: `{ id, applied_on (YYYY-MM-DD of the email), company ("" if the email doesn't name it; Indeed Apply subjects give only the role), role, via, status: "Applied", from_board, note, thread_ids: [thread id], source: "email" }`.
   If a second email (for example a CareerPlug or employer confirmation) is the same application (same role, within a day), add its thread id to the existing row and fill in the company instead of adding a row.
4. `from_board`: if the company and role match a row in `it_roles.json` or `openings.json`, write which list and rank, for example "Top 10 IT picks, #3 on Nov 14". Otherwise "".
5. Keep `last_activity` (YYYY-MM-DD) current: set it to the date of the newest email from that employer about the application (a confirmation, reply, interview invite, rejection or Indeed message), or to `last_email` of the matching `pipeline.json` row, whichever is newer. Never move it backward.
   the owner's rule: an open application with no email or update for 45 days is presumed dead until the employer writes again. The page works this out from `last_activity`, so a new email is all it takes to bring one back. Never set `status` to Closed just because it went quiet. List any application that came back to life in your summary.
6. Move `status` forward from `pipeline.json` where the company matches (Applied → Screening → Interviewing → Offer), and set Closed with a short note on a rejection email. Never move a status backward.
7. When the owner tells you they applied somewhere or names a blank company, edit that row the same way.
8. Set its `updated` in `sources.json` to now, by "Data sync".
9. ZipRecruiter applications (ZipRecruiter sends no confirmation emails, and its connector can't list them):
   - In the built-in browser, open https://www.ziprecruiter.com/candidate/my-jobs (the "Applied" tab). The owner signs in there once; never type a password.
     If it shows a sign-in page or a "verify you're human" check, don't try to get past it. Stop and ask the owner to sign in (or clear the check) in the browser pane, wait for "signed in", then carry on.
     Always ask; never skip quietly. On a run with no one to answer (the scheduled sync), finish the other steps and say at the top of the summary which site needs a sign-in.
   - Wait for the list to load, scroll to the bottom until no more jobs appear, then read `document.querySelector('main').innerText`. Only read: never click Apply, Follow Up, Archive or anything else on the page.
   - Save that text unchanged as `private/ziprecruiter/applied-<today>.txt`, then run `npm run zip-applied -- private/ziprecruiter/applied-<today>.txt` (`scripts/applied-import.mjs --site ziprecruiter`).
     It adds new applications (source "ziprecruiter"), fills blanks on matching rows, never re-adds a row the owner removed, and moves statuses forward only. "Employer Interested" moves a row to Screening. A rejection moves it to Rejected. "Job Closed" moves a row that's still Applied to Closed. "Reviewed by Employer" adds a note.
   - Report what it added and changed. If it prints "Labels not understood", list them so the mapping in `scripts/applied-import.mjs` can be extended.
10. Glassdoor applications (Easy Apply applications from Glassdoor and Indeed):
   - In the built-in browser, open https://www.glassdoor.com/member/profile/savedJobActivity?content=applied. Close any promo popup.
     Signed out or a bot check: stop and ask the owner to sign in or clear it, exactly as for ZipRecruiter.
   - Scroll to the bottom until no more jobs appear. Read `document.querySelector('main').innerText` from "Your Easy Apply applications" onward. Only read: never click anything that changes the account.
   - Save it as `private/glassdoor/applied-<today>.txt` and run `npm run glassdoor-applied -- private/glassdoor/applied-<today>.txt`.
     The same rules apply. It also fills in the company on Indeed Apply rows whose emails named only the role.
     Glassdoor shows pay estimates on that page: the script never copies them, and nothing else may either.
   - Report what it added, matched and filled in.

## 3b. Send the skip list to the board (`local/it_skip`)

The daily picks routine runs on claude.ai and can't see `applied.json` or `dismissed_roles.json`, so each sync hands it a skip list.
Run this after step 3, once tthey applied log is current.

1. `npm run role-skip` writes `private/board/it_skip.json`: listing id, company and title of every role the owner applied to or marked Not interested. Nothing else (no status, dates, notes or pay).
2. Run ArtifactData `get` on collection `local`, doc_id `it_skip` to learn its version, then `set` it with `file_path` = that file, pinned with `if_version`. It's a store document, not a dataset, so the board's page and Sources list don't show it.
3. The routine reads it at its next run (7:37 am ET) and leaves those roles out of the top 10 and the spares.

## 4. Rebuild the qualification themes (`public/data/skill_themes.json`)

1. Read the current `it_roles.json` picks in full where the connectors allow: Dice `get_job_details` with the guid from `job_id` (`dice-<guid>`); Indeed `get_job_details` with the "Job Id" from `search_jobs` (search the title and company, Atlanta, GA or remote; the `to.indeed.com` codes don't work as ids). Glassdoor and LinkedIn alert listings can't be read: skip them. Never WebFetch a posting.
2. Group the required and preferred qualifications into 5 to 8 themes, each found in at least 2 of the postings read. Rows: `{ theme, roles_seen, roles_read, companies, evidence (one sentence in your own words), fit ("Strength" | "Partial" | "Gap"), work_on (one concrete, low-cost step: a cert, a lab or a portfolio piece), checked }`.
   Judge fit against the owner's strengths and gaps in `careerfacts.md` (the local copy in `private/career-facts.md` if it exists). Keep any fit the owner has corrected.
3. If fewer than 3 postings could be read, keep the existing file and say so.
4. Set its `updated` in `sources.json` to now, by "Data sync".

## 4b. Read the State of Georgia openings (`public/data/georgia_jobs.json`)

Run `npm run georgia`. It reads Team Georgia Careers (https://georgia.wd5.myworkdayjobs.com/en-US/TGC) through the job-search API that site uses, so the postings are live, and it saves each full posting to `private/postings/ga-<req id>.md` for step 5. It pauses between requests and backs off if the site says to slow down; if it still fails, report the error and keep the old file. Don't fetch the careers pages with WebFetch.

## 4b2. Read the federal IT openings (`public/data/federal_jobs.json`)

Run `npm run federal`. It reads USAJOBS (https://www.usajobs.gov) through the job search the site itself uses (no API key, and no email address sent): IT Specialist (2210) and Computer Assistant (0335) jobs in or negotiable to Atlanta that are open to the public or recent graduates. Jobs open only to current federal employees are left out. If it fails, report the error and keep the old file. Don't fetch USAJOBS pages with WebFetch.

## 4c. Read the Apple Health export (`public/data/health_days.json`, `workouts.json`)

Run `npm run health`. It reads the files the iPhone Shortcut saves to iCloud Drive (see `docs/health-shortcut.md`) and merges them in. If it says there are no exports yet, skip it and mention it once. If it reports a file it couldn't use, say which. Never touch `todos.json`, `habits.json` or `body_log.json`: the owner edits those on the page.

## 5. Score the resume match (`public/data/resume_match.json`)

1. For each posting you read in full in step 4, save it as `private/postings/<job_id>.md` (the job_id exactly as in `it_roles.json`): a title line with role, company and location, a "Source" line with the tool and date, then the responsibilities and the required and preferred qualifications as short bullet lists. Leave out EEO boilerplate, benefits, recruiter names, emails and phone numbers. Overwrite the file if it exists; don't delete files for roles that left the list.
2. Run `npm run match`. It scores the top 10 plus the Atlanta-area and remote State of Georgia openings. It calls the DeepSeek API (key from the environment or a `.env` file in this folder or its parent; never print it) only for roles whose posting or resume changed, and marks the rest as unreadable with a reason. If it fails, report the error and keep the old file.
3. The resume it uses is `private/resume.md`. Never put that file's text into `public/data`.

## 6. Finish

1. Set `syncedAt` in `sources.json` to now (UTC ISO).
2. Run `npm run snapshot` to add today's row to `history.json` (it replaces today's row if it already exists).
3. Run `npm run check:data` (if npm isn't found, first run `export PATH="$HOME/.local/node/bin:$PATH"`). Fix every problem it reports. Never weaken a check to make it pass.
4. Tell the owner what changed since the last sync. Start with a line for each email that needs them ("ACTION NEEDED: <company> - <what to do, by when>", most urgent first, from step 2b), or "No new employer emails need action". Then new applications, stage changes, a new next interview, new top roles, the best resume matches and their biggest gaps, not the file mechanics.

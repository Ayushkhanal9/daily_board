/**
 * Data contracts for the files in public/data.
 * Each source file is a JSON array of rows; sources.json describes them all.
 * The scheduled tasks on the claude.ai board write these shapes, so change a
 * field here only together with the task prompts and scripts/check-data.mjs.
 */

export type Stage = 'Applied' | 'Screening' | 'Interviewing' | 'Offer' | 'Rejected' | 'Not pursuing' | 'Closed';

/** pipeline.json: applications read from Gmail by the evening task. */
export interface PipelineRow {
  id: string;
  company: string;
  role: string;
  stage: Stage | string;
  detail?: string;
  /** YYYY-MM-DD of the newest email about this application. */
  last_email?: string;
  next?: string;
  /** ISO time of the next scheduled step (an interview), or "" when there is none. */
  next_at?: string;
  your_move?: boolean | string;
  /** Set on the page only: the stage Gmail gave, when you've chosen a different one. */
  gmail_stage?: string;
  /** Set on the page only: the date you chose the stage (YYYY-MM-DD). */
  set_on?: string;
  /** Set on the page only: this row came from the local sync's Gmail check (pipeline_local.json), not the evening refresh. */
  found_at?: string;
  /** Set on the page only: you finished the next step on this day (from pipeline_done.json), and what you did. */
  done_on?: string;
  done_note?: string;
}

/**
 * pipeline_overrides.json: statuses you chose for applications in "Your applications".
 * pipeline.json is rebuilt from Gmail every evening, so your choices live here and win over it.
 */
export interface PipelineOverrideRow {
  /** The pipeline row's id. */
  id: string;
  company: string;
  role?: string;
  status: Stage | string;
  set_on: string;
}

/** it_roles.json: the morning task's top 10 IT support roles. */
export interface ItRoleRow {
  rank: number;
  job_id: string;
  title: string;
  company: string;
  location: string;
  /** "Remote" or "Atlanta area". */
  area?: string;
  setting?: string;
  pay?: string;
  posted?: string;
  posted_note?: string;
  why?: string;
  watch_out?: string;
  url?: string;
  source?: string;
  checked?: string;
}

/** openings.json: AI/ML engineering listings from Dice (evening task). */
export interface OpeningRow {
  job_id: string;
  /** "AI" or "IT". */
  track: string;
  title: string;
  company: string;
  location: string;
  setting?: string;
  dice_date?: string;
  /** "Entry", "Junior" or "Stretch" (since 2026-12-10). */
  level?: string;
  /** One sentence on why it fits. */
  why?: string;
  watch_out?: string;
  /** YYYY-MM-DD the board says it was posted. */
  posted?: string;
  /** "Dice", "Indeed" or "ZipRecruiter". */
  source?: string;
  url?: string;
  checked?: string;
}

/** quotes.json: one row per ticker per trading session. */
export interface QuoteRow {
  ticker: string;
  /** YYYY-MM-DD of the session the close belongs to. */
  date: string;
  close: number | string;
  change_pct?: number | string | null;
  source?: string;
}

/** holdings.json: tickers and average costs mentioned in chat (Sample). */
export interface HoldingRow {
  ticker: string;
  name?: string;
  avg_cost?: number | null;
  note?: string;
}

/** recruiting_inbox.json: Gmail snapshot, one row per thread. No email addresses or personal names. */
export interface InboxRow {
  thread_id: string;
  /** ISO time of the newest message in the thread. */
  date: string;
  /** The sending organization, or "You". */
  from: string;
  domain?: string;
  subject: string;
  messages?: number;
  url?: string;
}

/** application_confirmations.json: Gmail snapshot of confirmation threads (counted, not shown). */
export interface ConfirmationRow {
  thread_id: string;
}

/**
 * applied.json: your application log, one row per job you applied to. Kept in this folder
 * (not on the claude.ai board); the sync appends new confirmation emails by thread id.
 */
export interface AppliedRow {
  id: string;
  /** YYYY-MM-DD, or null when no confirmation email gives the date. */
  applied_on: string | null;
  /** "" when the confirmation email doesn't name the company. */
  company: string;
  role: string;
  /** Indeed, Dice, Employer site, Amazon.jobs, Not in Gmail… */
  via: string;
  status: Stage | string;
  /** Which board list the job came from, e.g. "Top 10 IT picks, #1 on Nov 12"; "" if none. */
  from_board: string;
  note?: string;
  /** Gmail thread ids already counted, so a sync never adds the same application twice. */
  thread_ids: string[];
  /** "email": found in a Gmail confirmation. "you": marked or added on the page. "ziprecruiter" / "glassdoor": read from that site's applied list. */
  source?: 'email' | 'you' | 'ziprecruiter' | 'glassdoor';
  /** ZipRecruiter company|role|location key, so the applied-list import matches the same job every sync. */
  zip_key?: string;
  /** Same for the Glassdoor applied-list import. */
  gd_key?: string;
  /** The job_id of the board listing it came from, when marked from a list. */
  job_id?: string;
  /**
   * YYYY-MM-DD of the newest sign of life: an email from the employer or a change you made.
   * After 45 days without one, an open application counts as presumed dead (see calc.ts).
   */
  last_activity?: string;
}

/** skill_themes.json: requirements that recur across today's top roles. */
export interface SkillThemeRow {
  theme: string;
  /** How many of the readable postings ask for it. */
  roles_seen: number;
  /** How many postings could be read in full. */
  roles_read: number;
  companies: string[];
  evidence: string;
  /** How well the owner matches it today. */
  fit: 'Strength' | 'Partial' | 'Gap' | string;
  work_on: string;
  checked?: string;
}

/**
 * georgia_jobs.json: live State of Georgia IT openings from Team Georgia Careers (scripts/georgia-jobs.mjs).
 * The full posting text is saved privately to private/postings/<job_id>.md for the resume match.
 */
export interface GeorgiaJobRow {
  /** "ga-" + the requisition id, e.g. ga-JR0000008335. */
  job_id: string;
  title: string;
  /** The hiring agency or college. */
  company: string;
  agency?: string;
  location: string;
  area: 'Atlanta area' | 'Remote' | 'Elsewhere in Georgia' | string;
  time_type?: string;
  pay?: string;
  posted?: string | null;
  /** The posting's closing date (YYYY-MM-DD), when it has one. */
  apply_by?: string | null;
  /** The fewest years of experience the minimum qualifications ask for, when stated. */
  min_years?: number | null;
  level?: 'Fits your level' | 'Senior or stretch' | string;
  found_by?: string;
  url?: string;
  checked?: string;
}

/**
 * federal_jobs.json: live federal IT openings around Atlanta that are open to the public, from the USAJOBS site's
 * own job search (scripts/federal-jobs.mjs).
 */
export interface FederalJobRow {
  /** "usa-" + the USAJOBS announcement number, e.g. usa-888437200. */
  job_id: string;
  title: string;
  /** The department, e.g. Department of Veterans Affairs. */
  company: string;
  /** The agency or office inside it. */
  agency?: string;
  location: string;
  area: 'Atlanta area' | 'Atlanta possible' | 'Many locations' | string;
  /** Pay plan and grade range, e.g. "GS 7-9". */
  grade?: string;
  pay?: string;
  schedule?: string;
  /** Who may apply, as USAJOBS words it: "Open to the public", "Recent graduates". */
  open_to?: string[];
  posted?: string | null;
  /** The announcement's closing date (YYYY-MM-DD). Some close earlier, once enough people apply. */
  apply_by?: string | null;
  level?: 'Fits your level' | 'A stretch' | 'Senior or stretch' | 'Check the grade' | string;
  url?: string;
  checked?: string;
}

/**
 * resume_match.json: how well private/resume.md matches each top-10 posting, scored by DeepSeek
 * (scripts/match-resume.mjs). score is null when the posting couldn't be read in full.
 */
export interface ResumeMatchRow {
  job_id: string;
  company: string;
  title: string;
  score: number | null;
  reason?: string;
  verdict?: string;
  covered?: string[];
  missing?: string[];
  bullets?: string[];
  keywords?: string[];
  checked?: string;
  model?: string;
  input_hash?: string;
}

/** history.json: one row per day, written by scripts/snapshot.mjs at the end of each sync. */
export interface HistoryRow {
  date: string;
  applied_total: number;
  applied_last7: number;
  applied_open: number;
  applied_dead: number;
  interviewing: number;
  waiting_on_you: number;
  picks_total: number;
  picks_remote: number;
  match_scored: number;
  match_avg: number | null;
  match_best: number | null;
  /** Qualification theme → share (0-100) of readable postings that ask for it that day. */
  themes: Record<string, number>;
}

/**
 * health_days.json: one row per day from Apple Health, written by scripts/health-import.mjs from the files the
 * iPhone Shortcut saves to iCloud Drive. Any value Health didn't have that day is null.
 */
export interface HealthDayRow {
  date: string;
  steps?: number | null;
  active_kcal?: number | null;
  exercise_min?: number | null;
  stand_hours?: number | null;
  sleep_hours?: number | null;
  resting_hr?: number | null;
  weight_lb?: number | null;
}

/** workouts.json: one row per workout logged in Fitness (or any app that writes workouts to Health). */
export interface WorkoutRow {
  id: string;
  date: string;
  /** ISO start time, when the Shortcut sent one. */
  start?: string | null;
  type: string;
  minutes: number | null;
  kcal?: number | null;
  distance_mi?: number | null;
}

/** todos.json: edited from the page under `npm run dev`. */
export interface TodoRow {
  id: string;
  text: string;
  done: boolean;
  created: string;
  due?: string | null;
  done_on?: string | null;
}

/** habits.json: each habit and the days (YYYY-MM-DD) you ticked it. Edited from the page. */
export interface HabitRow {
  id: string;
  name: string;
  created: string;
  done: string[];
}

/** body_log.json: measurements you enter on the page. Weight from Health lives in health_days.json. */
export interface BodyRow {
  id: string;
  date: string;
  weight_lb?: number | null;
  body_fat_pct?: number | null;
  waist_in?: number | null;
  note?: string;
}

/** dismissed_roles.json: Top 10 IT picks you marked "Not interested" on the page. Kept so they never come back. */
export interface DismissedRoleRow {
  job_id: string;
  company: string;
  title: string;
  /** YYYY-MM-DD you dismissed it. */
  on: string;
}

/**
 * pipeline_done.json: next steps you've finished ("Your move" done), e.g. a form filled in or a message answered.
 * pipeline.json is rebuilt from Gmail and can't see that, so this hides "Your move" until the employer writes again.
 */
export interface PipelineDoneRow {
  /** The pipeline row's id. */
  id: string;
  company: string;
  role?: string;
  /** YYYY-MM-DD you finished it. */
  done_on: string;
  /** What you did, in a few words. */
  note?: string;
}

/**
 * pipeline_local.json: application updates the local data sync found in Gmail before the evening refresh did
 * (or that the refresh missed). Same shape as a pipeline row. A row wins over the board's copy only while its
 * last_email is newer; once the refresh catches up, the board's row shows again.
 */
export interface PipelineLocalRow extends PipelineRow {
  /** UTC ISO time the sync found it. */
  found_at: string;
}

export interface BoardData {
  pipeline: PipelineRow[];
  it_roles: ItRoleRow[];
  openings: OpeningRow[];
  quotes: QuoteRow[];
  holdings: HoldingRow[];
  recruiting_inbox: InboxRow[];
  application_confirmations: ConfirmationRow[];
  applied: AppliedRow[];
  skill_themes: SkillThemeRow[];
  resume_match: ResumeMatchRow[];
  history: HistoryRow[];
  georgia_jobs: GeorgiaJobRow[];
  federal_jobs: FederalJobRow[];
  pipeline_overrides: PipelineOverrideRow[];
  pipeline_done: PipelineDoneRow[];
  pipeline_local: PipelineLocalRow[];
  dismissed_roles: DismissedRoleRow[];
  health_days: HealthDayRow[];
  workouts: WorkoutRow[];
  todos: TodoRow[];
  habits: HabitRow[];
  body_log: BodyRow[];
}

export type SourceId = keyof BoardData;

/** One entry of sources.json: where a file came from and how fresh it is. */
export interface SourceMeta {
  id: SourceId;
  title: string;
  description?: string;
  /** board-file: copied from the claude.ai board. gmail-snapshot: searched in Gmail during the sync. */
  kind: 'board-file' | 'gmail-snapshot' | 'local-file';
  sample?: boolean;
  schedule?: string;
  staleAfterHours?: number;
  updated?: { at: string; by: string };
}

export interface SourcesFile {
  syncedAt: string;
  board?: string;
  sources: SourceMeta[];
}

/** Values worked out from the data files (the old board's dash.calc blocks). */

import type {
  AppliedRow,
  BodyRow,
  HealthDayRow,
  HoldingRow,
  ItRoleRow,
  PipelineRow,
  QuoteRow,
  ResumeMatchRow,
  SkillThemeRow,
  WorkoutRow,
} from './types';
import { isYes, num, parseDay } from './format';

export interface Position {
  ticker: string;
  name: string;
  close: number | null;
  change_pct: number | null;
  as_of: string | null;
  closes_on_file: number;
  window_start: string | null;
  window_pct: number | null;
  avg_cost: number | null;
  vs_cost_pct: number | null;
  /** How many newer sessions other tickers have that this one lacks (its quote page lags). */
  sessions_behind: number | null;
}

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Each holding's newest close, its change across the closes on file, and its gap to your average cost. */
export function positions(quotes: QuoteRow[], holdings: HoldingRow[]): Position[] {
  const allDates = Array.from(new Set(quotes.map((q) => q.date))).sort();
  return holdings.map((h) => {
    const rows = quotes.filter((q) => q.ticker === h.ticker && num(q.close) !== null).sort((a, b) => a.date.localeCompare(b.date));
    const first = rows[0];
    const last = rows.at(-1);
    const close = last ? num(last.close) : null;
    const firstClose = first ? num(first.close) : null;
    const cost = num(h.avg_cost);
    const longEnough = rows.length >= 10;
    return {
      ticker: h.ticker,
      name: h.name ?? '',
      close,
      change_pct: last ? num(last.change_pct) : null,
      as_of: last?.date ?? null,
      closes_on_file: rows.length,
      window_start: longEnough && first ? first.date : null,
      window_pct: longEnough && close !== null && firstClose ? round1((close / firstClose - 1) * 100) : null,
      avg_cost: cost,
      vs_cost_pct: cost && close !== null ? round1((close / cost - 1) * 100) : null,
      sessions_behind: last ? allDates.filter((d) => d > last.date).length : null,
    };
  });
}

export interface Point {
  date: Date;
  close: number;
  change: number | null;
}

/** One ticker's closes in date order, ready to plot. */
export function closes(quotes: QuoteRow[], ticker: string): Point[] {
  return quotes
    .flatMap((q) => {
      if (q.ticker !== ticker) return [];
      const date = parseDay(q.date);
      const close = num(q.close);
      return date && close !== null ? [{ date, close, change: num(q.change_pct) }] : [];
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

/**
 * The 45-day rule: an open application with no email and no update for 45 days is presumed dead,
 * until an email from the employer says otherwise (which gives it a newer activity date).
 */
export const DEAD_AFTER_DAYS = 45;

/** Every status an application can have, in order. The last three all mean it's over. */
export const STATUS_OPTIONS = ['Applied', 'Screening', 'Interviewing', 'Offer', 'Rejected', 'Not pursuing', 'Closed'] as const;
export const CLOSED_STATUSES: readonly string[] = ['Rejected', 'Not pursuing', 'Closed'];

/** Rejected, Not pursuing and Closed all end an application. */
export function isClosed(status: string | null | undefined): boolean {
  return CLOSED_STATUSES.includes(String(status));
}

/** YYYY-MM-DD for `days` days before `now`, in the viewer's time zone. */
export function daysBefore(days: number, now = new Date()): string {
  const d = new Date(now);
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Closed stays closed; an open one goes quiet when its newest activity is older than the cutoff. Unknown dates can't be judged. */
export function isPresumedDead(lastActivity: string | null | undefined, status: string, now = new Date()): boolean {
  if (isClosed(status) || status === 'Offer' || !lastActivity) return false;
  return lastActivity.slice(0, 10) < daysBefore(DEAD_AFTER_DAYS, now);
}

/** An application's newest sign of life: its last email or edit, else the day it was sent. */
export function appliedLastActivity(r: AppliedRow): string | null {
  const dates = [r.last_activity, r.applied_on].filter((d): d is string => !!d).sort();
  return dates.at(-1) ?? null;
}

export function appliedIsDead(r: AppliedRow, now = new Date()): boolean {
  return isPresumedDead(appliedLastActivity(r), r.status, now);
}

export function pipelineIsDead(p: PipelineRow, now = new Date()): boolean {
  if (p.next_at && Date.parse(p.next_at) > now.getTime()) return false; // something is scheduled
  return isPresumedDead(p.last_email, p.stage, now);
}

/** Applications still in play: not closed and not presumed dead. */
export function openApplications(pipeline: PipelineRow[]): PipelineRow[] {
  return pipeline.filter((p) => !isClosed(p.stage) && !pipelineIsDead(p));
}

/** Open applications whose next step is yours. */
export function yourMoves(pipeline: PipelineRow[]): PipelineRow[] {
  return openApplications(pipeline).filter((p) => isYes(p.your_move));
}

export function itRoleCounts(roles: ItRoleRow[]) {
  return {
    all: roles.length,
    remote: roles.filter((r) => r.area === 'Remote').length,
    atlanta: roles.filter((r) => r.area === 'Atlanta area').length,
  };
}

/** The soonest scheduled step, counting one that started up to 2 hours ago as still upcoming. */
export function nextInterview(pipeline: PipelineRow[], now = Date.now()): PipelineRow | null {
  const cutoff = now - 2 * 3600 * 1000;
  let best: { row: PipelineRow; t: number } | null = null;
  for (const row of openApplications(pipeline)) {
    const t = row.next_at ? Date.parse(row.next_at) : Number.NaN;
    if (!Number.isFinite(t) || t < cutoff) continue;
    if (!best || t < best.t) best = { row, t };
  }
  return best?.row ?? null;
}

const STAGE_ORDER: Record<string, number> = {
  Offer: 0,
  Interviewing: 1,
  Screening: 2,
  Applied: 3,
  Rejected: 4,
  'Not pursuing': 4,
  Closed: 4,
};

/** Furthest stage first (presumed-dead ones just above Closed), then newest email first. */
export function sortPipeline(rows: PipelineRow[]): PipelineRow[] {
  const rank = (p: PipelineRow) => (!isClosed(p.stage) && pipelineIsDead(p) ? 3.5 : (STAGE_ORDER[p.stage] ?? 5));
  return rows.slice().sort((a, b) => rank(a) - rank(b) || String(b.last_email ?? '').localeCompare(String(a.last_email ?? '')));
}

/** Application counts: total, recent, from the board's lists, still open, and presumed dead. */
export function appliedCounts(rows: AppliedRow[], now = new Date()) {
  const since = (n: number) => rows.filter((r) => r.applied_on && r.applied_on > daysBefore(n, now)).length;
  const dead = rows.filter((r) => appliedIsDead(r, now)).length;
  return {
    total: rows.length,
    last7: since(7),
    last30: since(30),
    fromBoard: rows.filter((r) => r.from_board).length,
    open: rows.filter((r) => !isClosed(r.status)).length - dead,
    dead,
  };
}

/** Newest first; applications without a date go last. */
export function sortApplied(rows: AppliedRow[]): AppliedRow[] {
  return rows.slice().sort((a, b) => String(b.applied_on ?? '').localeCompare(String(a.applied_on ?? '')));
}

const FIT_ORDER: Record<string, number> = { Gap: 0, Partial: 1, Strength: 2 };

/** Most common first; among equals, gaps before strengths. */
export function sortThemes(rows: SkillThemeRow[]): SkillThemeRow[] {
  return rows.slice().sort((a, b) => b.roles_seen - a.roles_seen || (FIT_ORDER[a.fit] ?? 3) - (FIT_ORDER[b.fit] ?? 3));
}

export interface WeekCount {
  /** Monday of the week, YYYY-MM-DD. */
  week: string;
  count: number;
}

/** Applications sent per week (Monday to Sunday) for the last `weeks` weeks, including empty weeks. Undated rows are skipped. */
export function applicationsPerWeek(rows: AppliedRow[], weeks = 12, now = new Date()): WeekCount[] {
  const monday = (d: Date) => {
    const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
    return m;
  };
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const start = monday(now);
  start.setDate(start.getDate() - 7 * (weeks - 1));
  const out: WeekCount[] = [];
  for (let i = 0; i < weeks; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + 7 * i);
    out.push({ week: key(d), count: 0 });
  }
  for (const r of rows) {
    if (!r.applied_on) continue;
    const [y, m, d] = r.applied_on.split('-').map(Number);
    const wk = key(monday(new Date(y!, m! - 1, d!)));
    const slot = out.find((w) => w.week === wk);
    if (slot) slot.count += 1;
  }
  return out;
}

/** The match scores for roles that could be scored, best first. */
export function sortMatches(rows: ResumeMatchRow[]): ResumeMatchRow[] {
  return rows.slice().sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

export function isStale(updatedAt: string | undefined, staleAfterHours: number | undefined, now = Date.now()): boolean {
  if (!updatedAt || !staleAfterHours) return false;
  const t = Date.parse(updatedAt);
  return Number.isFinite(t) && now - t > staleAfterHours * 3600 * 1000;
}

/* ---------- Health tab ---------- */

/** YYYY-MM-DD for a local date. */
function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The last `n` calendar days ending today, oldest first, as YYYY-MM-DD. */
export function lastDays(n: number, now = new Date()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    out.push(dayKey(d));
  }
  return out;
}

/** Monday of the week holding `day` (YYYY-MM-DD). */
function mondayOf(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y!, m! - 1, d!);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return dayKey(date);
}

/** Days with at least one workout, per week (Monday to Sunday), for the last `weeks` weeks. */
export function workoutDaysPerWeek(rows: WorkoutRow[], weeks = 12, now = new Date()): WeekCount[] {
  const thisMonday = mondayOf(dayKey(now));
  const [y, m, d] = thisMonday.split('-').map(Number);
  const out: WeekCount[] = [];
  for (let i = weeks - 1; i >= 0; i--) out.push({ week: dayKey(new Date(y!, m! - 1, d! - 7 * i)), count: 0 });
  const days = new Set(rows.map((r) => r.date));
  for (const day of days) {
    const slot = out.find((w) => w.week === mondayOf(day));
    if (slot) slot.count += 1;
  }
  return out;
}

export interface WorkoutTypeSummary {
  type: string;
  sessions: number;
  days: number;
  minutes: number;
  last: string;
}

export interface WorkoutSummary {
  daysThisWeek: number;
  minutesThisWeek: number;
  days30: number;
  sessions30: number;
  /** Consecutive days with a workout, ending today (or yesterday, so an evening workout still to come doesn't break it). */
  streak: number;
  lastWorkout: WorkoutRow | undefined;
  byType: WorkoutTypeSummary[];
}

export function workoutSummary(rows: WorkoutRow[], now = new Date()): WorkoutSummary {
  const today = dayKey(now);
  const monday = mondayOf(today);
  const since30 = lastDays(30, now)[0]!;
  const week = rows.filter((r) => r.date >= monday && r.date <= today);
  const recent = rows.filter((r) => r.date >= since30 && r.date <= today);
  const days = new Set(rows.map((r) => r.date));

  let streak = 0;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(today)) cursor.setDate(cursor.getDate() - 1);
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  const types = new Map<string, WorkoutTypeSummary & { daySet: Set<string> }>();
  for (const r of recent) {
    const t = types.get(r.type) ?? { type: r.type, sessions: 0, days: 0, minutes: 0, last: r.date, daySet: new Set<string>() };
    t.sessions += 1;
    t.minutes += r.minutes ?? 0;
    t.daySet.add(r.date);
    if (r.date > t.last) t.last = r.date;
    types.set(r.type, t);
  }

  return {
    daysThisWeek: new Set(week.map((r) => r.date)).size,
    minutesThisWeek: Math.round(week.reduce((s, r) => s + (r.minutes ?? 0), 0)),
    days30: new Set(recent.map((r) => r.date)).size,
    sessions30: recent.length,
    streak,
    lastWorkout: rows.slice().sort((a, b) => (b.start ?? b.date).localeCompare(a.start ?? a.date))[0],
    byType: [...types.values()]
      .map(({ daySet, ...t }) => ({ ...t, days: daySet.size, minutes: Math.round(t.minutes) }))
      .sort((a, b) => b.sessions - a.sessions || b.minutes - a.minutes),
  };
}

/** Days in a row a habit was ticked, ending today, or yesterday when today isn't ticked yet. */
export function habitStreak(done: string[], now = new Date()): number {
  const set = new Set(done);
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!set.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let n = 0;
  while (set.has(dayKey(cursor))) {
    n += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return n;
}

/** Weight readings from your own log and from Health, one per day (your entry wins), oldest first. */
export function weightSeries(body: BodyRow[], health: HealthDayRow[]): Array<{ date: string; value: number; from: 'you' | 'health' }> {
  const byDay = new Map<string, { date: string; value: number; from: 'you' | 'health' }>();
  for (const h of health) if (typeof h.weight_lb === 'number') byDay.set(h.date, { date: h.date, value: h.weight_lb, from: 'health' });
  for (const b of body) if (typeof b.weight_lb === 'number') byDay.set(b.date, { date: b.date, value: b.weight_lb, from: 'you' });
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** True when every word typed in a search box appears in the row's company or role (case and punctuation ignored). */
export function matchesSearch(row: { company?: string; role?: string }, query: string): boolean {
  const words = query
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (!words.length) return true;
  const text = `${row.company ?? ''} ${row.role ?? ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  return words.every((w) => text.includes(w));
}

/** Formatting helpers. Every formatter returns an em dash for a missing value. */

export const DASH = '—';

const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const signed1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'always' });
const signed2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'always' });
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const dayUtc = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const dayLocal = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const whenLocal = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const stampLocal = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** A finite number, or null for anything else (including "" and null). */
export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** "1:30 PM" → "1:30 pm", with the narrow no-break space some browsers use made plain. */
function meridiem(s: string): string {
  return s.replace(/[  ]/g, ' ').replace(/ AM\b/, ' am').replace(/ PM\b/, ' pm');
}

/** $203 for whole dollars, $168.89 otherwise. */
export function usd(v: unknown): string {
  const n = num(v);
  if (n === null) return DASH;
  return Number.isInteger(n) ? usd0.format(n) : usd2.format(n);
}

export function usdWhole(v: unknown): string {
  const n = num(v);
  return n === null ? DASH : usd0.format(n);
}

/** +3.1% */
export function pct1(v: unknown): string {
  const n = num(v);
  return n === null ? DASH : `${signed1.format(n)}%`;
}

/** +3.14% */
export function pct2(v: unknown): string {
  const n = num(v);
  return n === null ? DASH : `${signed2.format(n)}%`;
}

export function count(v: unknown): string {
  const n = num(v);
  return n === null ? DASH : whole.format(n);
}

/** "2026-11-12" → a Date at UTC midnight, or null. */
export function parseDay(v: unknown): Date | null {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseTime(v: unknown): Date | null {
  if (!v) return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** A calendar date ("2026-11-12" or a UTC-midnight Date) → "Nov 12". */
export function day(v: unknown): string {
  const d = v instanceof Date ? v : parseDay(v);
  return d ? dayUtc.format(d) : DASH;
}

/** An ISO time → "Fri, Nov 13, 1:30 pm" in the viewer's time zone. */
export function when(v: unknown): string {
  const d = parseTime(v);
  return d ? meridiem(whenLocal.format(d)) : DASH;
}

/** An ISO time → "Nov 12" in the viewer's time zone. */
export function stamp(v: unknown): string {
  const d = parseTime(v);
  return d ? dayLocal.format(d) : DASH;
}

/** An ISO time → "Nov 12, 7:44 am" in the viewer's time zone. */
export function stampTime(v: unknown): string {
  const d = parseTime(v);
  return d ? meridiem(stampLocal.format(d)) : DASH;
}

/** Today's date as YYYY-MM-DD in the viewer's time zone. */
export function todayLocal(now = new Date()): string {
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

/** Class for a signed change: green up, red down. The sign is always printed too. */
export function tone(v: unknown): string {
  const n = num(v);
  if (n === null || n === 0) return '';
  return n > 0 ? 'db-up' : 'db-down';
}

export function isYes(v: unknown): boolean {
  return v === true || v === 'true';
}

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

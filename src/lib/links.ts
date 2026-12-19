import type { ItRoleRow } from './types';

/**
 * ZipRecruiter's connector offers no plain link to a posting: only a "job-redirect" link carrying a match
 * token, or a search. Direct links are preferred. Older rows hold
 * searches that cram the whole title and legal company name into one query ("IAM Help Desk Analyst (Remote)
 * Govcio LLC"), which ZipRecruiter treats as loose keywords; for those this rebuilds a tighter search: the
 * core title, the plain company name, and the role's own location (or the remote-only filter).
 */
const ZIP_SEARCH = /^https:\/\/www\.ziprecruiter\.com\/jobs-search\?/;
const ZIP_REDIRECT = /^https:\/\/www\.ziprecruiter\.com\/job-redirect\?/;

export const isZipSearch = (url?: string) => !!url && ZIP_SEARCH.test(url);

/**
 * A direct ZipRecruiter link keeps only its match_token, the part that opens
 * the exact posting; tsid, auto_apply and anything else are dropped.
 */
export function directZipLink(url: string): string | undefined {
  if (!ZIP_REDIRECT.test(url)) return undefined;
  const token = new URL(url).searchParams.get('match_token');
  return token ? `https://www.ziprecruiter.com/job-redirect?match_token=${encodeURIComponent(token)}` : undefined;
}

export function coreTitle(title: string): string {
  const [head = ''] = title
    .replace(/\([^)]*\)/g, ' ') // "(Remote)", "(MSP)"
    .split(/\s+(?:--|–|—|-|\|)\s+/); // "Field IT Support Technician – Onsite Client Support"
  return head
    .replace(/\b(full[- ]?time|part[- ]?time|remote|hybrid|onsite|on-site)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function plainCompany(company: string): string {
  return company
    .replace(/,?\s+\b(inc|llc|l\.l\.c|corp|corporation|co|ltd|lp|llp|pllc)\b\.?$/i, '')
    .replace(/,\s*$/, '')
    .trim();
}

/** The direct ZipRecruiter link when there is one, else a search that should list this posting first. Returns the original URL for anything else. */
export function jobLink(job: Pick<ItRoleRow, 'url' | 'title' | 'company' | 'location' | 'setting'>): string | undefined {
  if (job.url && ZIP_REDIRECT.test(job.url)) return directZipLink(job.url);
  if (!isZipSearch(job.url) || !job.title) return job.url;
  const remote = /remote/i.test(`${job.location ?? ''} ${job.setting ?? ''}`) && !/hybrid/i.test(job.setting ?? '');
  const params = new URLSearchParams({
    search: [coreTitle(job.title), plainCompany(job.company ?? '')].filter(Boolean).join(' '),
    location: remote || !job.location ? 'United States' : job.location,
  });
  if (remote) params.set('refine_by_location_type', 'only_remote');
  return `https://www.ziprecruiter.com/jobs-search?${params}`;
}

/**
 * A Google Calendar "add event" link for an application step with a time (an interview or call), prefilled with
 * the company, role and next step. Opening it shows Google's own event form, so nothing is saved until you
 * press Save there. Calls and phone screens default to 30 minutes, other interviews to an hour.
 * Returns undefined when the step has no time, or the time has passed.
 */
export function calendarLink(
  row: { company: string; role?: string; next?: string; next_at?: string },
  now = Date.now(),
): string | undefined {
  const start = row.next_at ? Date.parse(row.next_at) : Number.NaN;
  if (!Number.isFinite(start) || start < now) return undefined;
  const minutes = /\b(call|phone|screen)\b/i.test(row.next ?? '') ? 30 : 60;
  const stamp = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const title = `${/interview/i.test(row.next ?? '') ? 'Interview' : 'Call'}: ${row.company}${row.role ? `, ${row.role}` : ''}`;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${stamp(start)}/${stamp(start + minutes * 60_000)}`,
    details: row.next ?? '',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

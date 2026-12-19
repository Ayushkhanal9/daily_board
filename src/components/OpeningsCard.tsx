import { useSource, type Loaded } from '../lib/data';
import { DASH, day } from '../lib/format';
import type { OpeningRow } from '../lib/types';
import { Card, Chip, ExternalLink, FreshChip, ShowList, tableRows } from './ui';
import { MarkApplied } from './MarkApplied';

const JOB_LINK = /^https:\/\/((www\.)?dice\.com|to\.indeed\.com|www\.ziprecruiter\.com)\//;
const LEVEL_ORDER: Record<string, number> = { Entry: 0, Junior: 1, Stretch: 2 };

export function OpeningsCard() {
  const openings = useSource('openings');
  const ai: Loaded<OpeningRow[]> =
    openings.status === 'ok' ? { status: 'ok', data: openings.data.filter((o) => o.track === 'AI') } : openings;

  return (
    <Card
      id="openings"
      title="Entry-level AI roles to break into"
      chip={<FreshChip id="openings" label="Dice, Indeed, ZipRecruiter" />}
      info="Associate, junior and entry-level AI engineering roles (0 to 3 years) in Atlanta or remote in the US, picked each evening for your background: AI coding tools, Python, LLM APIs and automation. Senior roles, 4+ years, PhD and active-clearance roles are left out. Stretch means it asks a little more than you have but the core skills match. Check the full posting before applying."
    >
      <ShowList
        controls="openings-ai-table"
        show={ai.status === 'ok' ? `Show ${ai.data.length} ${ai.data.length === 1 ? 'opening' : 'openings'}` : 'Show openings'}
        hide="Hide openings"
      >
        <div className="db-jobs-grid">
          <div id="openings-ai">
            <table className="db-table db-stack db-jobs" id="openings-ai-table">
              <thead>
                <tr>
                  <th>Role</th>
                  <th>Company</th>
                  <th>Where</th>
                  <th>Posted</th>
                </tr>
              </thead>
              <tbody>
                {tableRows(ai, 4, (rows) =>
                  rows
                    .slice()
                    .sort((a, b) => (LEVEL_ORDER[a.level ?? ''] ?? 3) - (LEVEL_ORDER[b.level ?? ''] ?? 3))
                    .map((o) => (
                      <tr key={o.job_id}>
                        <td>
                          <ExternalLink href={o.url} allow={JOB_LINK}>
                            {o.title || 'Listing'}
                          </ExternalLink>
                          {o.level ? <Chip tone={o.level === 'Stretch' ? 'warn' : 'live'}>{o.level}</Chip> : null}
                          {o.why ? <span className="db-small">{o.why}</span> : null}
                          {o.watch_out ? <span className="db-small db-watch">{o.watch_out}</span> : null}
                          <MarkApplied job={{ ...o, source: o.source ?? 'Dice' }} list="AI openings" />
                        </td>
                        <td>{o.company || DASH}</td>
                        <td>{o.setting && o.setting !== 'Not stated' ? `${o.location} · ${o.setting}` : o.location || DASH}</td>
                        <td>
                          {o.posted || o.dice_date ? day(o.posted ?? o.dice_date) : DASH}
                          {o.source ? <span className="db-small">{o.source}</span> : null}
                        </td>
                      </tr>
                    )),
                )}
              </tbody>
            </table>
          </div>
        </div>
      </ShowList>
    </Card>
  );
}

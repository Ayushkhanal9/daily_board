import { useSource } from '../lib/data';
import { sortThemes } from '../lib/calc';
import { Card, Chip, FreshChip, ShowList, tableRows, type ChipTone } from './ui';

const FIT_TONE: Record<string, ChipTone | undefined> = { Strength: 'live', Partial: undefined, Gap: 'warn' };

/** Requirements that recur across today's top roles, how you match, and what to work on. */
export function SkillThemesCard() {
  const themes = useSource('skill_themes');

  return (
    <Card
      id="skill-themes"
      title="What today's roles keep asking for"
      chip={<FreshChip id="skill_themes" label="From the full postings" />}
      note="Read from the postings that could be opened in full through the job-board connectors. Glassdoor alert listings can't be read, so they don't count. Fit is judged from your background as Claude knows it; correct it if it's off."
    >
      <ShowList
        controls="skill-themes-table"
        show={
          themes.status === 'ok'
            ? `Show ${themes.data.length} ${themes.data.length === 1 ? 'qualification' : 'qualifications'}`
            : 'Show qualifications'
        }
        hide="Hide qualifications"
      >
        <div className="db-scroll">
          <table className="db-table db-stack db-themes" id="skill-themes-table">
            <thead>
              <tr>
                <th>Qualification</th>
                <th>Asked for in</th>
                <th>Your fit</th>
                <th>What to work on</th>
              </tr>
            </thead>
            <tbody>
              {tableRows(
                themes,
                4,
                (rows) =>
                  sortThemes(rows).map((t) => (
                    <tr key={t.theme}>
                      <td>
                        <span className="db-tkr">{t.theme}</span>
                        <span className="db-small">{t.evidence}</span>
                      </td>
                      <td>
                        <span className="db-share" aria-hidden="true">
                          <i style={{ width: `${Math.round((t.roles_seen / Math.max(1, t.roles_read)) * 100)}%` }} />
                        </span>
                        <span>
                          {t.roles_seen} of {t.roles_read} roles
                        </span>
                        <span className="db-small">{t.companies.join(', ')}</span>
                      </td>
                      <td>
                        <Chip tone={FIT_TONE[t.fit]}>{t.fit}</Chip>
                      </td>
                      <td>{t.work_on}</td>
                    </tr>
                  )),
                'No postings could be read today.',
              )}
            </tbody>
          </table>
        </div>
      </ShowList>
    </Card>
  );
}

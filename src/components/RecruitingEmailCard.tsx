import { useSource } from '../lib/data';
import { DASH, stamp } from '../lib/format';
import { Card, ExternalLink, FreshChip, tableRows } from './ui';

const GMAIL_LINK = /^https:\/\/mail\.google\.com\//;

export function RecruitingEmailCard() {
  const inbox = useSource('recruiting_inbox');

  return (
    <Card
      id="recruiting-email"
      title="Recent recruiting email"
      chip={<FreshChip id="recruiting_inbox" label="Gmail snapshot" />}
      note="A copy of the Gmail search your claude.ai board runs live: threads from the last 30 days whose subject mentions an interview or an application, leaving out job alerts. Senders are shown by organization, not by name."
    >
      <div className="db-scroll">
        <table className="db-table db-stack db-mail" id="recruiting-email-table">
          <thead>
            <tr>
              <th>When</th>
              <th>From</th>
              <th>Subject</th>
            </tr>
          </thead>
          <tbody>
            {tableRows(
              inbox,
              3,
              (rows) =>
                rows
                  .slice()
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .slice(0, 10)
                  .map((m) => (
                    <tr key={m.thread_id}>
                      <td>{stamp(m.date)}</td>
                      <td>
                        <span>{m.from || DASH}</span>
                        {m.domain ? <span className="db-small">{m.domain}</span> : null}
                      </td>
                      <td>
                        <ExternalLink href={m.url} allow={GMAIL_LINK}>
                          {m.subject || '(no subject)'}
                        </ExternalLink>
                        {(m.messages ?? 0) > 1 ? <span className="db-small">{m.messages} messages</span> : null}
                      </td>
                    </tr>
                  )),
              'No recruiting email in the last 30 days.',
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

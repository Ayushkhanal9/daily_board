import { useSource, useSourcesFile } from '../lib/data';
import { topPicks } from '../lib/applied';
import { usePipeline } from '../lib/pipeline';
import { itRoleCounts, nextInterview, positions } from '../lib/calc';
import { day, pct1, stampTime, todayLocal, tone, usd, when } from '../lib/format';

/** Title and the one-paragraph summary: next interview, NVDA against cost, today's picks. */
export function Header() {
  const { pipeline } = usePipeline();
  const quotes = useSource('quotes');
  const holdings = useSource('holdings');
  const roles = useSource('it_roles');
  const applied = useSource('applied');
  const dismissed = useSource('dismissed_roles');
  const file = useSourcesFile();

  const next = pipeline.status === 'ok' ? nextInterview(pipeline.data) : null;
  const nvda =
    quotes.status === 'ok' && holdings.status === 'ok' ? positions(quotes.data, holdings.data).find((p) => p.ticker === 'NVDA') : undefined;
  const picks =
    roles.status === 'ok'
      ? itRoleCounts(
          topPicks(roles.data, applied.status === 'ok' ? applied.data : [], dismissed.status === 'ok' ? dismissed.data : []).shown,
        )
      : null;
  const pickedOn = roles.status === 'ok' ? roles.data[0]?.checked : undefined;
  const picksLabel = pickedOn === todayLocal() ? "Today's IT support picks" : `IT support picks from ${day(pickedOn)}`;

  return (
    <header className="db-head" id="top">
      <h1>Daily Board</h1>
      <p className="db-lede" id="takeaway">
        {next ? (
          <>
            Your next interview is with <b>{next.company}</b> on <b>{when(next.next_at)}</b>.{' '}
          </>
        ) : null}
        {nvda && nvda.close !== null ? (
          <>
            NVDA last closed at <b>{usd(nvda.close)}</b> on {day(nvda.as_of)}
            {nvda.vs_cost_pct !== null ? (
              <>
                , <b className={tone(nvda.vs_cost_pct)}>{pct1(nvda.vs_cost_pct)}</b> against your {usd(nvda.avg_cost)} average cost
              </>
            ) : null}
            .{' '}
          </>
        ) : null}
        {picks ? (
          <>
            {picksLabel}: <b>{picks.all}</b> roles, <b>{picks.remote}</b> remote and <b>{picks.atlanta}</b> in the Atlanta area.
          </>
        ) : null}
      </p>
      <p className="db-meta">
        Job search, portfolio and health.{' '}
        {file.status === 'ok' ? <>Data copied from your claude.ai board on {stampTime(file.data.syncedAt)}.</> : null}
      </p>
    </header>
  );
}

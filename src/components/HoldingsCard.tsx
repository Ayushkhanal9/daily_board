import { combine, useSource, type Loaded } from '../lib/data';
import { closes, positions, type Position } from '../lib/calc';
import { cx, day, pct1, pct2, tone, usd } from '../lib/format';
import { Sparkline } from './Sparkline';
import { Card, Chip, tableRows } from './ui';

export function HoldingsCard() {
  const quotes = useSource('quotes');
  const both = combine(quotes, useSource('holdings'));
  const rows: Loaded<Position[]> =
    both.status === 'ok' ? { status: 'ok', data: positions(both.data[0], both.data[1]) } : both;

  return (
    <Card
      id="holdings"
      title="All holdings"
      chip={<Chip tone="sample">Holdings list: sample · from past chats</Chip>}
      note="Some quote pages lag behind the market, so each holding shows the date of its newest close and how many sessions it trails the newest one on file. Share counts aren't on file, so there's no position value yet."
    >
      <div className="db-scroll">
        <table className="db-table db-stack db-hold" id="holdings-table">
          <thead>
            <tr>
              <th>Holding</th>
              <th className="num">Last close</th>
              <th className="num">Day</th>
              <th>Closes on file</th>
              <th className="num">Change</th>
              <th className="num">vs. your cost</th>
              <th>As of</th>
            </tr>
          </thead>
          <tbody>
            {tableRows(rows, 7, (data) =>
              data.map((r) => (
                <tr key={r.ticker}>
                  <td>
                    <span className="db-tkr">{r.ticker}</span>
                    <span className="db-small">{r.name}</span>
                  </td>
                  <td className="num">{usd(r.close)}</td>
                  <td className={cx('num', tone(r.change_pct))}>{pct2(r.change_pct)}</td>
                  <td>
                    <Sparkline ticker={r.ticker} series={quotes.status === 'ok' ? closes(quotes.data, r.ticker) : []} />
                  </td>
                  <td className={cx('num', tone(r.window_pct))}>{pct1(r.window_pct)}</td>
                  <td className={cx('num', tone(r.vs_cost_pct))}>{pct1(r.vs_cost_pct)}</td>
                  <td>
                    <span>{day(r.as_of)}</span>
                    {r.sessions_behind !== null ? (
                      <Chip tone={r.sessions_behind >= 2 ? 'warn' : undefined} className="db-chip-inline">
                        {r.sessions_behind === 0
                          ? 'Latest'
                          : `${r.sessions_behind} session${r.sessions_behind === 1 ? '' : 's'} behind`}
                      </Chip>
                    ) : null}
                  </td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

import type { ReactNode } from 'react';
import { combine, useSource } from '../lib/data';
import { positions, type Position } from '../lib/calc';
import { DASH, day, pct1, pct2, tone, usd } from '../lib/format';
import { Chip, Tile } from './ui';

export function PortfolioTiles({ ticker = 'NVDA' }: { ticker?: string }) {
  const both = combine(useSource('quotes'), useSource('holdings'));
  const pos = both.status === 'ok' ? positions(both.data[0], both.data[1]).find((p) => p.ticker === ticker) : undefined;

  const show = (render: (p: Position) => ReactNode): ReactNode => {
    if (both.status === 'loading') return <span className="db-skeleton">{DASH}</span>;
    return pos ? render(pos) : DASH;
  };

  return (
    <div className="db-tiles">
      <Tile id="tile-nvda-close" label={`${ticker} last close`}>
        <div className="db-big">{show((p) => usd(p.close))}</div>
        <div className="db-tile-sub">
          {show((p) => (
            <>
              <span className={tone(p.change_pct)}>{pct2(p.change_pct)}</span> on {day(p.as_of)}
            </>
          ))}
        </div>
      </Tile>
      <Tile
        id="tile-nvda-cost"
        label={
          <>
            {ticker} vs. your average cost <Chip tone="sample">Sample</Chip>
          </>
        }
      >
        <div className="db-big">{show((p) => <span className={tone(p.vs_cost_pct)}>{pct1(p.vs_cost_pct)}</span>)}</div>
        <div className="db-tile-sub">Average cost {show((p) => usd(p.avg_cost))} a share</div>
      </Tile>
      <Tile id="tile-nvda-window" label={pos?.window_start ? `${ticker} since ${day(pos.window_start)}` : `${ticker} change on file`}>
        <div className="db-big">{show((p) => <span className={tone(p.window_pct)}>{pct1(p.window_pct)}</span>)}</div>
        <div className="db-tile-sub">{show((p) => `Across ${p.closes_on_file} daily closes`)}</div>
      </Tile>
    </div>
  );
}

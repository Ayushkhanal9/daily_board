import { CAN_EDIT } from '../lib/applied';
import { useSource } from '../lib/data';
import { usePipeline } from '../lib/pipeline';
import { nextInterview, yourMoves } from '../lib/calc';
import { count, when } from '../lib/format';
import { calendarLink } from '../lib/links';
import { ExternalLink, FreshChip, Tile, Val } from './ui';

export function JobTiles() {
  return (
    <div className="db-tiles">
      <NextInterviewTile />
      <WaitingOnYouTile />
      <ConfirmationsTile />
    </div>
  );
}

function NextInterviewTile() {
  const { pipeline } = usePipeline();
  const row = pipeline.status === 'ok' ? nextInterview(pipeline.data) : null;
  return (
    <Tile id="tile-next-interview" label="Next interview">
      <div className="db-next">
        {pipeline.status === 'loading' ? (
          <span className="db-skeleton db-skeleton-block" />
        ) : row ? (
          <>
            <span className="db-next-co">{row.company}</span>
            <span className="db-next-when">{when(row.next_at)}</span>
            <span className="db-tile-sub">{row.next}</span>
            {calendarLink(row) ? (
              <span className="db-cal">
                <ExternalLink href={calendarLink(row)}>Add to Google Calendar</ExternalLink>
              </span>
            ) : null}
          </>
        ) : (
          <span className="db-tile-sub">
            {pipeline.status === 'ok' ? 'No interview times in your emails yet' : 'Applications not loaded'}
          </span>
        )}
      </div>
    </Tile>
  );
}

function WaitingOnYouTile() {
  const { pipeline, setDone, busy, error } = usePipeline();
  const moves = pipeline.status === 'ok' ? yourMoves(pipeline.data) : [];
  return (
    <Tile id="tile-your-move" label="Waiting on you">
      <div className="db-big">
        <Val loaded={pipeline}>{() => count(moves.length)}</Val>
      </div>
      {moves.length ? (
        <ul className="db-movelist">
          {moves.map((p) => (
            <li key={p.id}>
              <b>{p.company}</b>: {p.next}
              {CAN_EDIT ? (
                <button
                  type="button"
                  className="db-btn db-move-done"
                  disabled={busy}
                  aria-label={`Mark done: ${p.company}, ${p.role}`}
                  onClick={() => void setDone(p, 'Done')}
                >
                  Done
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p className="db-error" role="alert">
          Couldn't save: {error}
        </p>
      ) : null}
      {CAN_EDIT && moves.length ? (
        <p className="db-tile-sub">Done hides a step until the employer writes again; Undo is in Your applications.</p>
      ) : null}
    </Tile>
  );
}

function ConfirmationsTile() {
  const confirmations = useSource('application_confirmations');
  return (
    <Tile
      id="tile-confirmations"
      label={
        <>
          Applications confirmed, last 30 days <FreshChip id="application_confirmations" label="Gmail" />
        </>
      }
    >
      <div className="db-big">
        <Val loaded={confirmations}>{(rows) => count(rows.length)}</Val>
      </div>
      <div className="db-tile-sub">Confirmation emails from employers and Indeed</div>
    </Tile>
  );
}

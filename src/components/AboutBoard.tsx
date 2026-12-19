export function AboutBoard() {
  return (
    <details className="db-foot" id="about">
      <summary>How this board stays current</summary>
      <ul>
        <li>
          This page is the local version of your claude.ai board, built with React and TypeScript in this folder. The
          claude.ai board stays as it is, and its scheduled tasks keep writing to it.
        </li>
        <li>
          Every day at about 7:40 am ET, the Daily IT support picks task searches Indeed, Dice and ZipRecruiter through
          their connectors, reads your job-alert emails from the last two days, and replaces the top 10 list.
        </li>
        <li>
          Every weekday at about 6:15 pm ET, the Daily Board refresh task re-reads the stockanalysis.com quote pages,
          searches Dice for AI engineering roles, and reads your recruiting emails to update your applications.
        </li>
        <li>
          A data sync copies those files into <code>public/data</code> and takes a fresh snapshot of the two Gmail
          searches, which the claude.ai board runs live each time it opens. Ask Claude to sync the board data, or run{' '}
          <code>/sync-board-data</code>.
        </li>
        <li>
          Marked Sample: the holdings list and the average costs. They come from what you told Claude, not from an
          account.
        </li>
      </ul>
    </details>
  );
}

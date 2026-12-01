import { DEMO_FINALISTS } from '@tm/shared';
import type { ClientView } from '../useGame.js';
import { nameOf } from './Panels.js';

/** Standings, shown to two decimals and compared unrounded on the server. */
export function Results({ view }: { view: ClientView }): JSX.Element {
  const standings = view.standings;
  const finalists = standings.slice(0, DEMO_FINALISTS);

  return (
    <div className="panel">
      <h2>Standings &mdash; {view.room.name}</h2>
      <p className="muted">
        Provisional = 0.7 x build + 0.3 x wealth. The top {DEMO_FINALISTS} across both rooms demo;
        demo marks are added to their provisional score.
      </p>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ textAlign: 'left', color: 'var(--muted)', fontSize: 12 }}>
            <th>#</th><th>Team</th><th>Provisional</th><th>Final</th><th>Passed</th><th>Net worth</th>
          </tr>
        </thead>
        <tbody>
          {standings.map((row, i) => (
            <tr key={row.teamId} style={{ borderTop: '1px solid var(--line)' }}>
              <td>{i + 1}</td>
              <td>
                {nameOf(view, row.teamId)}
                {finalists.includes(row) && <span className="tag" style={{ marginLeft: 6 }}>finalist</span>}
                {row.tied && <span className="tag" style={{ marginLeft: 6 }}>tied</span>}
              </td>
              <td>{row.provisional.toFixed(2)}</td>
              <td>{row.final.toFixed(2)}</td>
              <td>{row.passedFeatures}</td>
              <td>{row.netWorth}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {standings.some((row) => row.tied) && (
        <p className="muted">
          A tie survived every tie-break. The organiser runs a sudden-death question.
        </p>
      )}
    </div>
  );
}

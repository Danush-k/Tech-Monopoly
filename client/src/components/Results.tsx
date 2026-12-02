import { DEMO_FINALISTS } from '@tm/shared';
import type { ClientView } from '../useGame.js';
import { teamColour, teamInitials } from './Board.js';
import { Coins } from './CoinIcon.js';
import { nameOf } from './Panels.js';

/** Standings, shown to two decimals and compared unrounded on the server. */
export function Results({ view }: { view: ClientView }): JSX.Element {
  const standings = view.standings;
  const finalists = standings.slice(0, DEMO_FINALISTS);
  const leader = standings[0];
  const leaderTeam = leader ? view.teams.find((t) => t.id === leader.teamId) : undefined;

  const propCounts = new Map<string, number>();
  for (const prop of Object.values(view.properties)) {
    if (prop.ownerId) propCounts.set(prop.ownerId, (propCounts.get(prop.ownerId) ?? 0) + 1);
  }
  const licenceCounts = new Map<string, number>();
  for (const lic of view.licences) {
    licenceCounts.set(lic.teamId, (licenceCounts.get(lic.teamId) ?? 0) + 1);
  }

  const podiumOrder = [standings[1], standings[0], standings[2]].filter(
    (s): s is NonNullable<typeof s> => Boolean(s),
  );
  const rankMap = new Map(standings.map((s, idx) => [s.teamId, idx + 1]));

  return (
    <div className="stack results-view">
      {leader && leaderTeam && (
        <div className="panel winner-banner">
          <div className="row">
            <div className="row" style={{ gap: 10 }}>
              <span
                className="team-badge"
                style={{ background: teamColour(leaderTeam.order, leaderTeam.id), width: 34, height: 34, fontSize: 14 }}
              >
                {teamInitials(leaderTeam.name)}
              </span>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16 }}>
                  Leading: {leaderTeam.name}
                </div>
                <div className="muted">
                  Final score {leader.final.toFixed(2)} &middot; {leader.passedFeatures} passed features &middot; <Coins value={leader.netWorth} size={12} /> net worth
                </div>
              </div>
            </div>
            <span className="tag" style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}>
              {view.room.stage}
            </span>
          </div>
        </div>
      )}

      {podiumOrder.length >= 2 && (
        <div className="panel podium-panel">
          <div className="podium-grid">
            {podiumOrder.map((entry) => {
              const rank = rankMap.get(entry.teamId) ?? 1;
              const team = view.teams.find((t) => t.id === entry.teamId);
              const colour = team ? teamColour(team.order, team.id) : 'var(--accent)';
              return (
                <div key={entry.teamId} className={`podium-slot rank-${rank}`}>
                  <div className="podium-card" style={{ borderColor: colour }}>
                    <span className="podium-rank">#{rank}</span>
                    <span
                      className="team-badge podium-avatar"
                      style={{ background: colour }}
                    >
                      {team ? teamInitials(team.name) : '?'}
                    </span>
                    <strong className="podium-name">{nameOf(view, entry.teamId)}</strong>
                    <span className="podium-score">{entry.final.toFixed(2)} pts</span>
                    <span className="muted" style={{ fontSize: 11 }}>
                      {entry.passedFeatures} built &middot; <Coins value={entry.netWorth} size={11} />
                    </span>
                  </div>
                  <div className="podium-pedestal" style={{ '--pedestal-color': colour } as React.CSSProperties}>
                    {rank === 1 ? '1ST' : rank === 2 ? '2ND' : '3RD'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="panel">
        <h2>Standings &mdash; {view.room.name}</h2>
        <p className="muted">
          Provisional = 0.7 &times; build + 0.3 &times; wealth. The top {DEMO_FINALISTS} across both rooms demo;
          demo marks are added to their provisional score.
        </p>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--muted)', fontSize: 12 }}>
              <th>#</th>
              <th>Team</th>
              <th>Provisional</th>
              <th>Final</th>
              <th>Properties</th>
              <th>Licences</th>
              <th>Passed</th>
              <th>Net worth</th>
            </tr>
          </thead>
          <tbody>
            {standings.map((row, i) => {
              const team = view.teams.find((t) => t.id === row.teamId);
              return (
                <tr key={row.teamId} style={{ borderTop: '1px solid var(--line)' }}>
                  <td>{i + 1}</td>
                  <td>
                    <span className="row" style={{ justifyContent: 'flex-start', gap: 6 }}>
                      {team && (
                        <span className="team-badge" style={{ background: teamColour(team.order, team.id) }}>
                          {teamInitials(team.name)}
                        </span>
                      )}
                      <span>{nameOf(view, row.teamId)}</span>
                      {finalists.includes(row) && <span className="tag">finalist</span>}
                      {row.tied && <span className="tag">tied</span>}
                    </span>
                  </td>
                  <td>{row.provisional.toFixed(2)}</td>
                  <td><strong>{row.final.toFixed(2)}</strong></td>
                  <td>{propCounts.get(row.teamId) ?? 0}</td>
                  <td>{licenceCounts.get(row.teamId) ?? 0}</td>
                  <td>{row.passedFeatures}</td>
                  <td><Coins value={row.netWorth} size={12} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {standings.some((row) => row.tied) && (
          <p className="muted">
            A tie survived every tie-break. The organiser runs a sudden-death question.
          </p>
        )}
      </div>
    </div>
  );
}

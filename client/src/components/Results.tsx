import { useEffect, useState } from 'react';
import { DEMO_FINALISTS } from '@tm/shared';
import type { ClientView } from '../useGame.js';
import { teamColour, teamInitials } from './Board.js';
import { Coins } from './CoinIcon.js';
import { nameOf } from './Panels.js';

/** Standings, shown to two decimals and compared unrounded on the server. */
export function Results({ view }: { view: ClientView }): JSX.Element {
  const standings = view.standings;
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
  const maxFinal = Math.max(1, ...standings.map((s) => s.final));
  const isFinalStage = view.room.stage === 'RESULTS';
  const [showShower, setShowShower] = useState(true);

  // Trigger celebration shower every time the Results section is opened (or enters RESULTS).
  useEffect(() => {
    setShowShower(true);
    const id = window.setTimeout(() => setShowShower(false), 5800);
    return () => window.clearTimeout(id);
  }, [isFinalStage, view.room.gameNumber]);

  return (
    <div className="stack results-view">
      {showShower && <ConfettiShower />}
      {leader && leaderTeam && (
        <div className="panel winner-banner">
          <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div className="row" style={{ gap: 12 }}>
              <span
                className="team-badge"
                style={{ background: teamColour(leaderTeam.order, leaderTeam.id), width: 38, height: 38, fontSize: 14 }}
              >
                {teamInitials(leaderTeam.name)}
              </span>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16 }}>
                  {isFinalStage ? `Final Winner: ${leaderTeam.name}` : `Leading: ${leaderTeam.name}`}
                </div>
                <div className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span>🏆 Final Score: <strong style={{ color: 'var(--text)' }}>{leader.final.toFixed(2)}</strong></span>
                  <span>&middot;</span>
                  <span>{leader.passedFeatures} passed features</span>
                  <span>&middot;</span>
                  <span><Coins value={leader.netWorth} size={12} /> net worth</span>
                </div>
              </div>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <span className="tag">70% Build + 30% Wealth</span>
              <span className="tag" style={{ borderColor: 'var(--accent)', color: 'var(--accent)', fontWeight: 700 }}>
                {view.room.stage}
              </span>
            </div>
          </div>
        </div>
      )}

      {podiumOrder.length >= 2 && (
        <div className="panel podium-panel">
          <LaurelWreath side="left" />
          <LaurelWreath side="right" />
          <div className="podium-grid">
            {podiumOrder.map((entry) => {
              const rank = rankMap.get(entry.teamId) ?? 1;
              const team = view.teams.find((t) => t.id === entry.teamId);
              const colour = team ? teamColour(team.order, team.id) : 'var(--accent)';
              const propsOwned = propCounts.get(entry.teamId) ?? 0;
              return (
                <div
                  key={entry.teamId}
                  className={`podium-slot rank-${rank}`}
                  style={{ '--pedestal-color': colour } as React.CSSProperties}
                >
                  {rank === 1 && (
                    <div className="podium-crown" aria-hidden="true">
                      <svg width="28" height="22" viewBox="0 0 28 22" fill="none">
                        <path
                          d="M3 18L1 5L8.5 11L14 2L19.5 11L27 5L25 18H3Z"
                          fill="#f2b441"
                          stroke="#fde68a"
                          strokeWidth="1.2"
                          strokeLinejoin="round"
                        />
                        <rect x="3" y="18.5" width="22" height="2.5" rx="1" fill="#d97706" />
                      </svg>
                    </div>
                  )}
                  <div className="podium-card">
                    <span className="podium-rank">#{rank}</span>
                    <span
                      className="team-badge podium-avatar"
                      style={{ background: colour }}
                    >
                      {team ? teamInitials(team.name) : '?'}
                    </span>
                    <strong className="podium-name">{nameOf(view, entry.teamId)}</strong>
                    <span className="podium-score">{entry.final.toFixed(2)} pts</span>
                    <span className="muted" style={{ fontSize: 11.5 }}>
                      {propsOwned} props &middot; {entry.passedFeatures} built &middot; <Coins value={entry.netWorth} size={11} />
                    </span>
                  </div>
                  <div className="podium-pedestal">
                    {rank === 1 ? '🏆 1st' : rank === 2 ? '2nd' : '3rd'}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="podium-floor" aria-hidden="true" />
        </div>
      )}

      <div className="panel">
        <div className="row" style={{ marginBottom: 4 }}>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="standings-icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <rect x="2" y="8" width="3" height="6" rx="1" fill="var(--access)" />
                <rect x="6.5" y="3" width="3" height="11" rx="1" fill="var(--accent)" />
                <rect x="11" y="6" width="3" height="8" rx="1" fill="var(--engage)" />
              </svg>
            </span>
            Standings &mdash; {view.room.name}
          </h2>
          <span className="muted" style={{ fontSize: 12 }}>Top {DEMO_FINALISTS} across rooms demo</span>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          Provisional = 0.7 &times; build + 0.3 &times; wealth; demo marks add to provisional score.
        </p>
        <div className="table-scroll">
          <table className="results-table">
            <thead>
              <tr>
                <th title="Position across every room in the event">Event #</th>
                <th>Team</th>
                <th className="num">Provisional</th>
                <th className="num">Final</th>
                <th className="num">Properties</th>
                <th className="num">Licences</th>
                <th className="num">Passed</th>
                <th className="num">Net worth</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((row) => {
                const team = view.teams.find((t) => t.id === row.teamId);
                const pct = Math.max(4, Math.round((row.final / maxFinal) * 100));
                return (
                  <tr key={row.teamId} className={row.finalist ? 'finalist-row' : undefined}>
                    <td>{row.eventRank}</td>
                    <td>
                      <span className="row" style={{ justifyContent: 'flex-start', gap: 6 }}>
                        {team && (
                          <span className="team-badge" style={{ background: teamColour(team.order, team.id) }}>
                            {teamInitials(team.name)}
                          </span>
                        )}
                        <span>{nameOf(view, row.teamId)}</span>
                        {row.finalist && <span className="tag">finalist</span>}
                        {row.tied && <span className="tag">tied</span>}
                      </span>
                    </td>
                    <td className="num">{row.provisional.toFixed(2)}</td>
                    <td className="num">
                      <div className="score-cell">
                        <strong>{row.final.toFixed(2)}</strong>
                        <div className="score-bar-track">
                          <div className="score-bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </td>
                    <td className="num">{propCounts.get(row.teamId) ?? 0}</td>
                    <td className="num">{licenceCounts.get(row.teamId) ?? 0}</td>
                    <td className="num">{row.passedFeatures}</td>
                    <td className="num"><Coins value={row.netWorth} size={12} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {standings.some((row) => row.tied) && (
          <div className="tie-callout">
            <span aria-hidden="true">ⓘ</span>
            <span>A tie survived every tie-break. The organiser runs a sudden-death question.</span>
          </div>
        )}
      </div>
    </div>
  );
}

function LaurelWreath({ side }: { side: 'left' | 'right' }): JSX.Element {
  return (
    <svg
      className={`podium-laurel ${side}`}
      viewBox="0 0 80 140"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M52 126C28 106 18 76 26 42C30 26 38 14 48 8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {[
        { cx: 34, cy: 108, rot: -35 },
        { cx: 26, cy: 90, rot: -25 },
        { cx: 21, cy: 70, rot: -12 },
        { cx: 22, cy: 50, rot: 4 },
        { cx: 28, cy: 32, rot: 22 },
        { cx: 39, cy: 17, rot: 38 },
      ].map((leaf, i) => (
        <ellipse
          key={i}
          cx={leaf.cx}
          cy={leaf.cy}
          rx="10"
          ry="4.5"
          transform={`rotate(${leaf.rot} ${leaf.cx} ${leaf.cy})`}
          fill="currentColor"
        />
      ))}
    </svg>
  );
}

const CONFETTI_COLOURS = ['#f2b441', '#6cc8f0', '#7fd99a', '#f59a72', '#c084fc', '#fde047'];

function ConfettiShower(): JSX.Element {
  const pieces = Array.from({ length: 36 }, (_, idx) => {
    const left = ((idx * 29 + 7) % 98) + 1;
    const delay = ((idx * 17) % 14) * 0.08;
    const duration = 2.6 + ((idx * 13) % 10) * 0.18;
    const drift = ((idx % 2 === 0 ? 1 : -1) * (18 + ((idx * 11) % 34)));
    const colour = CONFETTI_COLOURS[idx % CONFETTI_COLOURS.length];
    return { idx, left, delay, duration, drift, colour };
  });

  return (
    <div className="confetti-shower" aria-hidden="true">
      {pieces.map((p) => (
        <span
          key={p.idx}
          className="confetti-piece"
          style={
            {
              left: `${p.left}%`,
              background: p.colour,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
              '--drift': `${p.drift}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

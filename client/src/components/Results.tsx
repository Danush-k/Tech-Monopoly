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

      <div className="panel standings-panel">
        <div className="standings-header">
          <div>
            <h2 style={{ margin: 0 }}>Standings &mdash; {view.room.name}</h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Provisional = 0.7 &times; build + 0.3 &times; wealth. Top {DEMO_FINALISTS} across rooms demo; demo marks add to provisional score.
            </p>
          </div>
          <span className="tag">Top {DEMO_FINALISTS} Demo</span>
        </div>
        <div className="table-scroll">
          <table className="standings-cards">
            <thead>
              <tr>
                <th title="Position across every room in the event">Rank</th>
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
                return (
                  <tr key={row.teamId} className={`standings-row rank-${row.eventRank}`}>
                    <td>
                      <span className={`rank-pill rank-${row.eventRank}`}>#{row.eventRank}</span>
                    </td>
                    <td>
                      <span className="row" style={{ justifyContent: 'flex-start', gap: 8 }}>
                        {team && (
                          <span className="team-badge" style={{ background: teamColour(team.order, team.id) }}>
                            {teamInitials(team.name)}
                          </span>
                        )}
                        <strong>{nameOf(view, row.teamId)}</strong>
                        {row.finalist && <span className="tag finalist-pill">Finalist</span>}
                        {row.tied && <span className="tag tied-pill">Tied</span>}
                      </span>
                    </td>
                    <td className="num muted">{row.provisional.toFixed(2)}</td>
                    <td className="num">
                      <span className="final-score-pill">{row.final.toFixed(2)}</span>
                    </td>
                    <td className="num">{propCounts.get(row.teamId) ?? 0}</td>
                    <td className="num">{licenceCounts.get(row.teamId) ?? 0}</td>
                    <td className="num">{row.passedFeatures}</td>
                    <td className="num"><Coins value={row.netWorth} size={13} /></td>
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
  const leafPairs: Array<{ x: number; y: number; a1: number; a2: number; s: number }> = [
    { x: 56, y: 124, a1: -55, a2: 12, s: 0.85 },
    { x: 43, y: 112, a1: -48, a2: 18, s: 0.95 },
    { x: 33, y: 97, a1: -36, a2: 28, s: 1 },
    { x: 26, y: 80, a1: -24, a2: 38, s: 1.02 },
    { x: 24, y: 62, a1: -10, a2: 48, s: 1 },
    { x: 27, y: 44, a1: 6, a2: 60, s: 0.94 },
    { x: 35, y: 28, a1: 22, a2: 72, s: 0.86 },
    { x: 47, y: 15, a1: 36, a2: 86, s: 0.74 },
  ];

  return (
    <svg
      className={`podium-laurel ${side}`}
      viewBox="0 0 90 144"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`laurel-grad-${side}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="60%" stopColor="#f2b441" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
      </defs>
      <path
        d="M66 132C40 118 22 92 23 62C24 38 35 19 52 10"
        stroke={`url(#laurel-grad-${side})`}
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.7"
      />
      {leafPairs.map((p, i) => (
        <g key={i} transform={`translate(${p.x} ${p.y}) scale(${p.s})`} fill={`url(#laurel-grad-${side})`}>
          <path
            d="M0 0C4 -7 12 -10 17 -8C14 -2 7 2 0 0Z"
            transform={`rotate(${p.a1})`}
          />
          <path
            d="M0 0C4 -6 11 -9 16 -7C13 -1 7 2 0 0Z"
            transform={`rotate(${p.a2}) scale(0.9)`}
          />
        </g>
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

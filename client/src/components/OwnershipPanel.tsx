import { useMemo, useState } from 'react';
import { COMPONENTS, componentAt, effectiveMaxHolders } from '@tm/shared';
import type { ClientView } from '../useGame.js';
import { teamColour, teamInitials } from './Board.js';
import { ComponentLogo } from './ComponentLogo.js';
import { nameOf } from './Panels.js';

type Filter = 'all' | 'owned' | 'traded' | 'retired' | 'unowned';

function viaLabel(via: 'buy' | 'auction' | 'trade'): string {
  if (via === 'buy') return 'Bought';
  if (via === 'auction') return 'Auction';
  return 'Traded';
}

/**
 * Full component ownership & transfer ledger for the Host screen.
 * Offers both "By Team" (current + dimmed past holdings per team) and
 * "By Component" (every tile's holder chain and remaining trade limit).
 */
export function OwnershipPanel({ view }: { view: ClientView }): JSX.Element {
  const [mode, setMode] = useState<'team' | 'component'>('team');
  const [filter, setFilter] = useState<Filter>('all');
  const maxHolders = effectiveMaxHolders(view.room.settings);

  const activeTeams = useMemo(
    () => view.teams.filter((t) => t.status !== 'removed').sort((a, b) => a.order - b.order),
    [view.teams],
  );

  const teamById = useMemo(() => new Map(view.teams.map((t) => [t.id, t])), [view.teams]);

  const rows = useMemo(() => {
    return COMPONENTS.map((comp) => {
      const prop = view.properties[comp.index];
      const history = prop?.ownerHistory ?? [];
      const holdersUsed = prop?.holdersUsed ?? history.length;
      const tradeMaxed = holdersUsed >= maxHolders;
      const isRetired = !prop?.ownerId && tradeMaxed;
      const hasTraded = holdersUsed >= 2 || history.some((h) => h.via === 'trade');
      return { comp, prop, history, holdersUsed, tradeMaxed, isRetired, hasTraded };
    }).filter((row) => {
      if (filter === 'owned') return Boolean(row.prop?.ownerId);
      if (filter === 'traded') return row.hasTraded;
      if (filter === 'retired') return row.tradeMaxed;
      if (filter === 'unowned') return !row.prop?.ownerId && !row.tradeMaxed;
      return true;
    });
  }, [view.properties, maxHolders, filter]);

  return (
    <div id="ownership-ledger" className="panel ownership-ledger">
      <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <div>
          <h2 style={{ margin: 0 }}>Component Ownership Ledger</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>
            Current &amp; past holdings across every team &middot; Max holders: <strong>{maxHolders}</strong> ({Math.max(0, maxHolders - 1)} trades)
          </p>
        </div>
        <div className="tabs" style={{ margin: 0 }}>
          <button
            type="button"
            className={`tab${mode === 'team' ? ' active' : ''}`}
            onClick={() => setMode('team')}
          >
            By Team
          </button>
          <button
            type="button"
            className={`tab${mode === 'component' ? ' active' : ''}`}
            onClick={() => setMode('component')}
          >
            By Component
          </button>
        </div>
      </div>

      {mode === 'team' ? (
        <div className="ledger-team-grid">
          {activeTeams.map((team) => {
            const current = Object.values(view.properties).filter((p) => p.ownerId === team.id);
            const past = Object.values(view.properties).filter((p) => {
              if (p.ownerId === team.id) return false;
              const history = p.ownerHistory ?? [];
              return history.some((h) => h.teamId === team.id);
            });
            return (
              <div key={team.id} className="ledger-team-card">
                <div className="row" style={{ marginBottom: 6 }}>
                  <span className="row" style={{ gap: 7, justifyContent: 'flex-start' }}>
                    <span className="team-badge" style={{ background: teamColour(team.order, team.id, team.colour) }}>
                      {teamInitials(team.name)}
                    </span>
                    <strong>{team.name}</strong>
                  </span>
                  <span className="muted" style={{ fontSize: 11.5 }}>
                    {current.length} held{past.length > 0 ? ` · ${past.length} traded` : ''}
                  </span>
                </div>

                {current.length === 0 && past.length === 0 && (
                  <p className="muted" style={{ margin: '4px 0 0', fontSize: 12 }}>No components held yet.</p>
                )}

                {current.length > 0 && (
                  <div className="ledger-pill-list">
                    {current.map((prop) => {
                      const comp = componentAt(prop.index);
                      if (!comp) return null;
                      const used = prop.holdersUsed ?? (prop.ownerHistory?.length ?? 1);
                      const maxed = used >= maxHolders;
                      const timesHeld = (prop.ownerHistory ?? []).filter((h) => h.teamId === team.id).length;
                      return (
                        <div key={prop.index} className={`owned-item side-${comp.side}${prop.mortgaged ? ' is-mortgaged' : ''}`}>
                          <span className="owned-logo" aria-hidden="true">
                            <ComponentLogo index={prop.index} size={16} />
                          </span>
                          <span className="owned-name">{comp.name}</span>
                          {timesHeld > 1 && <span className="tag" title="Held multiple times">{timesHeld}×</span>}
                          {prop.mortgaged && <span className="owned-mortgaged-tag">Mortgaged</span>}
                          <span className={`tier-badge${maxed ? ' locked-for-trade' : ' trade-count-badge'}`}>
                            {maxed ? `🔒 ${used}/${maxHolders}` : `${used}/${maxHolders}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {past.length > 0 && (
                  <div className="ledger-past-group">
                    <span className="ledger-past-label">Previously held (traded away)</span>
                    <div className="ledger-pill-list">
                      {past.map((prop) => {
                        const comp = componentAt(prop.index);
                        if (!comp) return null;
                        const used = prop.holdersUsed ?? (prop.ownerHistory?.length ?? 0);
                        const maxed = used >= maxHolders;
                        const nextOwner = prop.ownerId ? nameOf(view, prop.ownerId) : 'Bank';
                        return (
                          <div key={prop.index} className={`owned-item side-${comp.side} is-past`} title={`Now held by ${nextOwner}`}>
                            <span className="owned-logo" aria-hidden="true">
                              <ComponentLogo index={prop.index} size={16} />
                            </span>
                            <span className="owned-name">{comp.name}</span>
                            <span className="owned-past-tag">→ {nextOwner}</span>
                            <span className={`tier-badge${maxed ? ' locked-for-trade' : ' trade-count-badge'}`}>
                              {used}/{maxHolders}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <div className="row" style={{ justifyContent: 'flex-start', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
            {([
              ['all', 'All (28)'],
              ['owned', 'Owned'],
              ['traded', 'Traded'],
              ['retired', 'Maxed / Locked'],
              ['unowned', 'Unowned'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`role-chip${filter === key ? ' active' : ''}`}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ledger-comp-scroll">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Component</th>
                  <th>Owner</th>
                  <th>Holders</th>
                  <th>Ownership Trail</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="muted" style={{ textAlign: 'center', padding: 14 }}>
                      No components match this filter.
                    </td>
                  </tr>
                )}
                {rows.map(({ comp, prop, history, holdersUsed, tradeMaxed, isRetired }) => {
                  const ownerTeam = prop?.ownerId ? teamById.get(prop.ownerId) : undefined;
                  return (
                    <tr key={comp.index} className={isRetired ? 'is-retired' : undefined}>
                      <td>
                        <span className="row" style={{ justifyContent: 'flex-start', gap: 7 }}>
                          <ComponentLogo index={comp.index} size={18} />
                          <strong>{comp.name}</strong>
                          <span className={`pill pill-${comp.side}`}>{comp.side}</span>
                        </span>
                      </td>
                      <td>
                        {ownerTeam ? (
                          <span className="row" style={{ justifyContent: 'flex-start', gap: 6 }}>
                            <span
                              className="team-badge"
                              style={{ background: teamColour(ownerTeam.order, ownerTeam.id, ownerTeam.colour), width: 18, height: 18, fontSize: 9 }}
                            >
                              {teamInitials(ownerTeam.name)}
                            </span>
                            <span>{ownerTeam.name}</span>
                            {prop?.mortgaged && <span className="owned-mortgaged-tag">M</span>}
                          </span>
                        ) : isRetired ? (
                          <span className="tier-badge locked-for-trade">Retired</span>
                        ) : (
                          <span className="muted">Unowned</span>
                        )}
                      </td>
                      <td>
                        <span className={`tier-badge${tradeMaxed ? ' locked-for-trade' : ' trade-count-badge'}`}>
                          {tradeMaxed ? `🔒 ${holdersUsed}/${maxHolders}` : `${holdersUsed}/${maxHolders}`}
                        </span>
                      </td>
                      <td>
                        {history.length === 0 ? (
                          <span className="muted" style={{ fontSize: 11.5 }}>
                            {ownerTeam ? `${teamInitials(ownerTeam.name)} (current)` : '—'}
                          </span>
                        ) : (
                          <div className="ownership-trail compact">
                            {history.map((h, i) => {
                              const t = teamById.get(h.teamId);
                              const isCurrent = i === history.length - 1 && prop?.ownerId === h.teamId;
                              return (
                                <span key={`${h.teamId}-${i}-${h.at}`} className="trail-step">
                                  {i > 0 && <span className="trail-arrow" aria-hidden="true">→</span>}
                                  <span
                                    className={`trail-chip${isCurrent ? ' current' : ' past'}`}
                                    title={`${t ? t.name : h.teamId} · ${viaLabel(h.via)}`}
                                  >
                                    <i
                                      className="trail-dot"
                                      style={{ background: t ? teamColour(t.order, t.id, t.colour) : '#64748b' }}
                                    />
                                    <span>{t ? teamInitials(t.name) : h.teamId}</span>
                                    <small>{viaLabel(h.via)[0]}</small>
                                  </span>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

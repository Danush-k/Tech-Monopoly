import {
  UPGRADE_MAX_LEVEL,
  componentAt,
  effectiveMaxHolders,
  mortgageReceive,
  upgradeCost,
  upgradeTierName,
  upgradedRent,
} from '@tm/shared';
import type { ClientView } from '../useGame.js';
import { teamColour, teamInitials } from './Board.js';
import { Coins } from './CoinIcon.js';
import { ComponentLogo } from './ComponentLogo.js';
import { nameOf } from './Panels.js';

/** Levels above Base, for the "with Beta / with Pro / with Enterprise" rows. */
const TIERS = Array.from({ length: UPGRADE_MAX_LEVEL }, (_, i) => i + 1);

/**
 * A component shown as a printed title card: side colour band, the
 * component's picture, price and what it earns. Actions go in `children`.
 *
 * In upgrade mode the rent row becomes a short "when / get" ladder, so a team
 * reads what the tile pays now and what each tier would pay, in one glance.
 */
export function PropertyCard({
  view,
  index,
  children,
  compact = false,
}: {
  view: ClientView;
  index: number;
  children?: React.ReactNode;
  /** Header and price only, for use beside a question. */
  compact?: boolean;
}): JSX.Element | null {
  const component = componentAt(index);
  if (!component) return null;
  const property = view.properties[index];
  const owner = property?.ownerId ? view.teams.find((t) => t.id === property.ownerId) : undefined;
  const market = view.market[component.side] ?? 1;
  const upgrades = view.room.settings.upgrades === true;
  const level = upgrades ? (property?.level ?? 0) : 0;
  const maxHolders = effectiveMaxHolders(view.room.settings);
  const holdersUsed = property?.holdersUsed ?? 0;
  const tradesLeft = Math.max(0, maxHolders - holdersUsed);
  const tradeMaxed = holdersUsed >= maxHolders;

  return (
    <div className={`deed-card side-${component.side}${compact ? ' compact' : ''}`}>
      <div className="deed-band">
        <span className="deed-side">
          {component.side} · {'★'.repeat(component.weight)}
        </span>
        <span className="deed-name">{component.name}</span>
      </div>

      <div className="deed-picture" aria-hidden="true">
        <ComponentLogo index={component.index} size={compact ? 40 : 64} />
      </div>

      {!compact && upgrades && (
        <>
          <dl className="deed-ladder">
            <div className="deed-ladder-head">
              <dt>when</dt>
              <dd>get</dd>
            </div>
            <div className={level === 0 ? 'at-tier' : undefined}>
              <dt>with rent</dt>
              <dd>{upgradedRent(component.rent, 0)}</dd>
            </div>
            {TIERS.map((tier) => (
              <div key={tier} className={level === tier ? 'at-tier' : undefined}>
                <dt>with {upgradeTierName(tier)}</dt>
                <dd>{upgradedRent(component.rent, tier)}</dd>
              </div>
            ))}
          </dl>

          <div className="deed-foot">
            <div>
              <span>Price</span>
              <strong><Coins value={component.price} size={13} /></strong>
            </div>
            <div>
              <span>Upgrade</span>
              <strong><Coins value={upgradeCost(component.price)} size={13} /></strong>
            </div>
          </div>
          <p className="deed-balance" style={{ marginTop: 6, marginBottom: 0 }}>
            Holders: {holdersUsed}/{maxHolders} ({tradeMaxed ? 'Trade locked' : `${tradesLeft} left`})
          </p>
        </>
      )}

      {!compact && !upgrades && (
        <>
          <div className="deed-price">
            <span>Price</span>
            <strong><Coins value={component.price} size={14} /></strong>
          </div>
          <dl className="deed-rows">
            <div><dt>Rent</dt><dd>{component.rent}</dd></div>
            <div><dt>Owning 3 on this side</dt><dd>{component.rent * 2}</dd></div>
            {market !== 1 && (
              <div><dt>Market now ({market}×)</dt><dd>{Math.floor(component.rent * market)}</dd></div>
            )}
            <div><dt>Mortgage value</dt><dd>{mortgageReceive(component.price)}</dd></div>
            <div>
              <dt>Holders / Trade limit</dt>
              <dd>{holdersUsed} / {maxHolders} ({tradeMaxed ? 'Locked' : `${tradesLeft} left`})</dd>
            </div>
          </dl>
          <p className="deed-test">Pass test: {component.passTest}</p>
        </>
      )}

      {compact && (
        <div className="deed-price">
          <span>Price</span>
          <strong><Coins value={component.price} size={14} /></strong>
        </div>
      )}

      {owner && (
        <div className="deed-owner">
          <i style={{ background: teamColour(owner.order, owner.id, owner.colour) }} />
          Owned by {nameOf(view, owner.id)}
          {property?.mortgaged ? ' · mortgaged' : ''}
          {level > 0 ? ` · ${upgradeTierName(level)}` : ''}
        </div>
      )}

      {!compact && (property?.ownerHistory?.length ?? 0) > 0 && (
        <div className="deed-trail-wrap">
          <span className="deed-trail-label">History</span>
          <div className="ownership-trail compact">
            {(property?.ownerHistory ?? []).map((h, i, arr) => {
              const t = view.teams.find((x) => x.id === h.teamId);
              const isCurrent = i === arr.length - 1 && property?.ownerId === h.teamId;
              return (
                <span key={`${h.teamId}-${i}-${h.at}`} className="trail-step">
                  {i > 0 && <span className="trail-arrow" aria-hidden="true">→</span>}
                  <span
                    className={`trail-chip${isCurrent ? ' current' : ' past'}`}
                    title={`${t ? t.name : h.teamId} (${h.via})`}
                  >
                    <i
                      className="trail-dot"
                      style={{ background: t ? teamColour(t.order, t.id, t.colour) : '#64748b' }}
                    />
                    <span>{t ? teamInitials(t.name) : h.teamId}</span>
                  </span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {children && <div className="deed-actions">{children}</div>}
    </div>
  );
}

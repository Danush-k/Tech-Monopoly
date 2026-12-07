import { componentAt, licencePrice, mortgageReceive } from '@tm/shared';
import type { ClientView } from '../useGame.js';
import { teamColour } from './Board.js';
import { Coins } from './CoinIcon.js';
import { ComponentLogo } from './ComponentLogo.js';
import { nameOf } from './Panels.js';

/**
 * A component shown as a printed title card: side colour band, the
 * component's picture, price and what it earns. Actions go in `children`.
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

      <div className="deed-price">
        <span>Price</span>
        <strong><Coins value={component.price} size={14} /></strong>
      </div>

      {!compact && (
        <>
          <dl className="deed-rows">
            <div><dt>Rent</dt><dd>{component.rent}</dd></div>
            <div><dt>Owning 3 on this side</dt><dd>{component.rent * 2}</dd></div>
            {market !== 1 && (
              <div><dt>Market now ({market}×)</dt><dd>{Math.floor(component.rent * market)}</dd></div>
            )}
            <div><dt>Bank licence</dt><dd>{licencePrice(component.price)}</dd></div>
            <div><dt>Mortgage value</dt><dd>{mortgageReceive(component.price)}</dd></div>
          </dl>
          <p className="deed-test">Pass test: {component.passTest}</p>
        </>
      )}

      {owner && (
        <div className="deed-owner">
          <i style={{ background: teamColour(owner.order, owner.id) }} />
          Owned by {nameOf(view, owner.id)}
          {property?.mortgaged ? ' · mortgaged' : ''}
        </div>
      )}

      {children && <div className="deed-actions">{children}</div>}
    </div>
  );
}

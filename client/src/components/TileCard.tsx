import { useEffect, useRef } from 'react';
import { componentAt, licencePrice, tileAt } from '@tm/shared';
import { send } from '../socket.js';
import type { ClientView } from '../useGame.js';
import { Coins } from './CoinIcon.js';
import { ComponentLogo } from './ComponentLogo.js';
import { nameOf } from './Panels.js';

export interface TilePopoverAnchor {
  style: React.CSSProperties;
  caretSide: 'top' | 'bottom' | 'left' | 'right';
  caretPos: number;
}

/** The anchored property info popover shown when a tile is clicked. */
export function TileCard({
  view,
  index,
  anchor,
  onClose,
}: {
  view: ClientView;
  index: number;
  anchor: TilePopoverAnchor;
  onClose: () => void;
}): JSX.Element {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const tile = tileAt(index);
  const component = componentAt(index);
  const property = view.properties[index];
  const me = view.me;
  const haveBuildRight =
    property?.ownerId === me?.id || view.licences.some((l) => l.teamId === me?.id && l.index === index);
  const canBuyLicence =
    component !== null &&
    me !== null &&
    view.turn?.teamId === me?.id &&
    view.turn?.phase === 'TURN_END' &&
    !haveBuildRight &&
    !view.debts[me.id];

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (cardRef.current?.contains(target)) return;
      if (target.closest('.tile')) return;
      onClose();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [onClose]);

  const marketMult = component ? (view.market[component.side] ?? 1) : 1;
  const ownerTeam = property?.ownerId ? view.teams.find((t) => t.id === property.ownerId) : undefined;
  const caretStyle: React.CSSProperties =
    anchor.caretSide === 'top' || anchor.caretSide === 'bottom'
      ? { left: `calc(50% + ${anchor.caretPos}px)` }
      : { top: `calc(50% + ${anchor.caretPos}px)` };

  return (
    <div
      ref={cardRef}
      className={`tile-popover caret-${anchor.caretSide}`}
      style={anchor.style}
      role="dialog"
      aria-label={`${tile.name} details`}
    >
      <span className="tile-popover-caret" style={caretStyle} aria-hidden="true" />

      <div className="tile-popover-head">
        <div className={`tile-popover-icon${component ? ` side-${component.side}` : ''}`} aria-hidden="true">
          {component ? <ComponentLogo index={component.index} size={24} /> : tile.emoji}
        </div>
        <h3>{tile.name}</h3>
        {component && (
          <div className="row" style={{ justifyContent: 'center', gap: 6, marginTop: 4 }}>
            <span className={`pill pill-${component.side}`}>{component.side}</span>
            <span className={`pill ${ownerTeam ? '' : 'avail-pill'}`}>
              {ownerTeam
                ? property?.mortgaged
                  ? `${nameOf(view, ownerTeam.id)} (Mortgaged)`
                  : `Owned · ${nameOf(view, ownerTeam.id)}`
                : 'AVAILABLE'}
            </span>
          </div>
        )}
      </div>

      {component ? (
        <>
          <div className="tile-popover-table">
            <div className="tile-popover-th">
              <span>when</span>
              <span>get</span>
            </div>
            <div className="tile-popover-tr">
              <span>Base rent</span>
              <strong><Coins value={component.rent} size={12} /></strong>
            </div>
            <div className="tile-popover-tr">
              <span>Full {component.side} side</span>
              <strong><Coins value={component.rent * 2} size={12} /></strong>
            </div>
            <div className="tile-popover-tr">
              <span>Market ({marketMult}x)</span>
              <strong><Coins value={Math.round(component.rent * marketMult)} size={12} /></strong>
            </div>
            <div className="tile-popover-tr">
              <span>Build weight</span>
              <strong>{'★'.repeat(component.weight)}</strong>
            </div>
          </div>

          <div className="tile-popover-price">
            <span className="muted">Price</span>
            <strong><Coins value={component.price} size={14} /></strong>
          </div>

          <p className="tile-popover-test">
            <strong>Pass test:</strong> {component.passTest}
          </p>

          {canBuyLicence && (
            <button
              type="button"
              className="primary full"
              style={{ marginTop: 10 }}
              onClick={() => {
                void send({ type: 'BUY_LICENCE', teamId: me.id, index });
                onClose();
              }}
            >
              Buy bank licence &middot; <Coins value={licencePrice(component.price)} size={13} />
            </button>
          )}
          {haveBuildRight && (
            <p className="muted" style={{ textAlign: 'center', margin: '8px 0 0' }}>
              You may build this component.
            </p>
          )}
        </>
      ) : (
        <p className="muted" style={{ textAlign: 'center', margin: '6px 0 0', lineHeight: 1.5 }}>
          {describeTile(tile.kind === 'corner' ? tile.corner : tile.kind === 'mystery' ? tile.mystery : '')}
        </p>
      )}
    </div>
  );
}

function describeTile(kind: string): string {
  switch (kind) {
    case 'start': return 'Pass or land here by dice movement and collect 200 credits.';
    case 'debug_jail': return 'Answer a bug question. Wrong costs 100 credits. A Jail Pass skips it. Nobody is ever held here.';
    case 'hackathon': return 'Every team in the room gets the same task for two minutes. The first correct answer wins 200 credits.';
    case 'tax_audit': return 'Pay 100 credits.';
    case 'chance': return 'Draw from a deck of eight: credits in, credits out, or a bug bounty worth 150.';
    case 'treasure': return 'One random power card, free.';
    case 'mystery_box': return 'Pay 50 credits to open. Often nothing, sometimes credits or a card.';
    case 'black_market': return 'Pay 100 credits for one power card, hidden until you buy it.';
    case 'client_twist': return 'A new app requirement. A judge verifying it is worth 10 marks. Two per team at most.';
    case 'hacker_attack': return 'A security question. Wrong costs 100 credits.';
    case 'server_glitch': return 'Jump to a random tile and resolve it. No Start bonus on the way.';
    case 'secret_mission': return 'One hidden goal per team, worth 10 marks if it is true when PLAY ends.';
    default: return '';
  }
}

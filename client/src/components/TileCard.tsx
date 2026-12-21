import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  PASS_START_BONUS,
  UPGRADE_MAX_LEVEL,
  componentAt,
  mortgageReceive,
  redeemCost,
  tileAt,
  upgradeCost,
  upgradeRefund,
  upgradeTierName,
} from '@tm/shared';
import { send } from '../socket.js';
import { playMortgage, playStamp, playUiClick } from '../sound.js';
import type { ClientView } from '../useGame.js';
import { Coins } from './CoinIcon.js';
import { CornerLogo, MysteryLogo } from './ComponentLogo.js';
import { PropertyCard } from './PropertyCard.js';

export interface TilePopoverAnchor {
  style: React.CSSProperties;
  caretSide: 'top' | 'bottom' | 'left' | 'right' | 'tl' | 'tr' | 'br' | 'bl';
  caretPos: number;
  /** Exact px offset from the top edge of the card (used for top-edge side tiles like Fake Booking Check). */
  caretOffsetPx?: number;
  /** Exact px offset from the bottom edge of the card (used for bottom-edge side tiles). */
  caretOffsetFromBottomPx?: number;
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
  const haveBuildRight = Boolean(me && property?.ownerId === me.id);
  const isOwner = haveBuildRight;
  const myCash = me ? (view.teams.find((t) => t.id === me.id)?.cash ?? 0) : 0;
  const inDebt = Boolean(me && view.debts[me.id]);
  const ownTurn = Boolean(me && view.turn?.teamId === me.id);
  const inOpenResolve = Boolean(ownTurn && !inDebt && view.turn?.phase === 'RESOLVE' && view.turn.resolveKind !== null);
  const upgrades = view.room.settings.upgrades === true;
  const level = upgrades ? (property?.level ?? 0) : 0;
  const tierCost = component ? upgradeCost(component.price) : 0;
  const tierRefund = component ? upgradeRefund(component.price) : 0;
  const canMortgage =
    Boolean(
      component &&
        isOwner &&
        property &&
        !property.mortgaged &&
        !property.locked &&
        (ownTurn || inDebt) &&
        !inOpenResolve &&
        level === 0,
    );
  // Buying a tier spends, so it is own-turn only; selling one back raises cash,
  // so it is also allowed while a debt window is open. Same rule as mortgaging.
  const canUpgrade =
    Boolean(
      upgrades &&
        component &&
        isOwner &&
        property &&
        !property.mortgaged &&
        !property.locked &&
        ownTurn &&
        !inDebt &&
        !inOpenResolve &&
        level < UPGRADE_MAX_LEVEL &&
        myCash >= tierCost,
    );
  const canDowngrade =
    Boolean(
      upgrades && component && isOwner && property && !property.locked && (ownTurn || inDebt) && !inOpenResolve && level > 0,
    );

  const upgradeHint = !ownTurn
    ? 'Available on your turn'
    : level >= UPGRADE_MAX_LEVEL
      ? `Already at ${upgradeTierName(UPGRADE_MAX_LEVEL)}`
      : property?.mortgaged
        ? 'Redeem the mortgage first'
        : myCash < tierCost
          ? 'Not enough coins'
          : `Raise the rent to ${upgradeTierName(level + 1)}`;
  const canRedeem =
    Boolean(
      component &&
        isOwner &&
        property?.mortgaged &&
        ownTurn &&
        !inDebt &&
        !inOpenResolve &&
        myCash >= redeemCost(component.price),
    );

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (cardRef.current?.contains(target)) return;
      if (target.closest('.tile, .owned-item')) return;
      onClose();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [onClose]);

  const isCornerCaret =
    anchor.caretSide === 'tl' ||
    anchor.caretSide === 'tr' ||
    anchor.caretSide === 'br' ||
    anchor.caretSide === 'bl';

  const [measuredH, setMeasuredH] = useState(0);
  useLayoutEffect(() => {
    setMeasuredH(cardRef.current?.offsetHeight ?? 0);
  }, [index, anchor.caretSide, anchor.caretOffsetPx, anchor.caretOffsetFromBottomPx]);

  const caretStyle: React.CSSProperties = isCornerCaret
    ? {}
    : anchor.caretSide === 'top' || anchor.caretSide === 'bottom'
      ? { left: `calc(50% + ${anchor.caretPos}px)` }
      : anchor.caretOffsetPx !== undefined
        ? {
            top: Math.max(24, measuredH > 0 ? Math.min(measuredH - 24, anchor.caretOffsetPx) : anchor.caretOffsetPx),
          }
        : anchor.caretOffsetFromBottomPx !== undefined
          ? {
              top: Math.max(
                24,
                measuredH > 0
                  ? Math.min(measuredH - 24, measuredH - anchor.caretOffsetFromBottomPx)
                  : 200,
              ),
            }
          : { top: `calc(50% + ${anchor.caretPos}px)` };

  const specialKind = tile.kind === 'corner' ? tile.corner : tile.kind === 'mystery' ? tile.mystery : '';

  return (
    <div
      ref={cardRef}
      className={`tile-popover caret-${anchor.caretSide} is-deed`}
      style={anchor.style}
      role="dialog"
      aria-label={`${tile.name} details`}
    >
      <div key={index} className="tile-popover-anim">
        <span className="tile-popover-caret" style={caretStyle} aria-hidden="true" />

      {component ? (
        <PropertyCard view={view} index={index}>
          {upgrades && isOwner && property && !property.mortgaged && level < UPGRADE_MAX_LEVEL && (
            <button
              type="button"
              className="deed-buy"
              disabled={!canUpgrade}
              title={upgradeHint}
              onClick={() => {
                if (!me) return;
                playStamp();
                void send({ type: 'UPGRADE_COMPONENT', teamId: me.id, index });
              }}
            >
              <span>
                Upgrade to {upgradeTierName(level + 1)} &mdash; <Coins value={tierCost} size={13} />
              </span>
            </button>
          )}
          {upgrades && isOwner && level > 0 && (
            <button
              type="button"
              className="deed-mortgage"
              disabled={!canDowngrade}
              title={canDowngrade ? 'Sell this tier back for half' : 'Available on your turn or while settling debt'}
              onClick={() => {
                if (!me) return;
                playUiClick();
                void send({ type: 'DOWNGRADE_COMPONENT', teamId: me.id, index });
              }}
            >
              <span>
                Sell back to {upgradeTierName(level - 1)} &mdash; +<Coins value={tierRefund} size={13} />
              </span>
            </button>
          )}
          {upgrades && isOwner && level > 0 && (
            <p className="deed-balance">Take it back to Base before trading or mortgaging it.</p>
          )}
          {isOwner && property && !property.mortgaged && (
            <button
              type="button"
              className="deed-mortgage"
              disabled={!canMortgage}
              title={
                level > 0
                  ? 'Take it back to Base before mortgaging'
                  : canMortgage
                    ? 'Mortgage this component for coins'
                    : 'Available on your turn or while settling debt'
              }
              onClick={() => {
                if (!me) return;
                playMortgage();
                void send({ type: 'MORTGAGE', teamId: me.id, index });
                onClose();
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="14" cy="7" r="4" />
                <path d="M14 5.5v3M12.5 7h3" />
                <path d="M3 16h6l4 2h5a2 2 0 0 1 0 4H9l-6-2z" />
              </svg>
              <span>Mortgage for <Coins value={mortgageReceive(component.price)} size={13} /></span>
            </button>
          )}
          {isOwner && property?.mortgaged && (
            <button
              type="button"
              className="deed-buy"
              disabled={!canRedeem}
              title={canRedeem ? 'Pay mortgage amount to regain this component' : 'Available on your turn with enough coins'}
              onClick={() => {
                if (!me) return;
                playUiClick();
                void send({ type: 'REDEEM', teamId: me.id, index });
                onClose();
              }}
            >
              <span>Redeem for <Coins value={redeemCost(component.price)} size={13} /></span>
            </button>
          )}
          {haveBuildRight && (
            <p className="deed-balance">
              {property?.mortgaged ? 'Mortgaged — redeem to collect rent.' : 'You may build this component.'}
            </p>
          )}
        </PropertyCard>
      ) : (
        <div
          className="deed-card special-deed"
          style={{ '--band': specialBand(specialKind) } as React.CSSProperties}
        >
          <div className="deed-band">
            <span className="deed-side">
              {tile.kind === 'corner' ? 'CORNER' : 'EVENT TILE'}
            </span>
            <span className="deed-name">{tile.name}</span>
          </div>

          <div className="deed-picture" aria-hidden="true">
            {tile.kind === 'corner' ? (
              <CornerLogo corner={tile.corner} />
            ) : tile.kind === 'mystery' ? (
              <MysteryLogo mystery={tile.mystery} />
            ) : null}
          </div>

          <p className="deed-special-desc">{describeTile(specialKind)}</p>
        </div>
      )}
      </div>
    </div>
  );
}

function specialBand(kind: string): string {
  switch (kind) {
    case 'start':
    case 'mystery_box':
    case 'secret_mission':
      return '#f2b441';
    case 'tax_audit':
    case 'hacker_attack':
      return '#e8705a';
    case 'treasure':
    case 'client_twist':
    case 'hackathon':
      return '#7fd99a';
    case 'chance':
    case 'server_glitch':
      return '#6cc8f0';
    case 'black_market':
      return '#c084fc';
    case 'debug_jail':
    default:
      return '#94a3b8';
  }
}

function describeTile(kind: string): string {
  switch (kind) {
    case 'start': return `Pass or land here by dice movement and collect ${PASS_START_BONUS} coins.`;
    case 'debug_jail': return 'Answer a bug question. Wrong costs 100 coins. A Jail Pass skips it. Nobody is ever held here.';
    case 'hackathon': return 'Every team in the room gets the same task for two minutes. The first correct answer wins 200 coins.';
    case 'tax_audit': return 'Pay 100 coins.';
    case 'chance': return 'Draw a Chance card: coins in, coins out, a bug bounty, or one of six AI cards.';
    case 'treasure': return 'One random power card, free.';
    case 'mystery_box': return 'Pay 50 coins to open. Often nothing, sometimes coins or a card.';
    case 'black_market': return 'Pay 100 coins for one power card, hidden until you buy it.';
    case 'client_twist': return 'A new app requirement. A judge verifying it is worth 10 marks. Two per team at most.';
    case 'hacker_attack': return 'A security question. Wrong costs 100 coins.';
    case 'server_glitch': return 'Jump to a random tile and resolve it. No Start bonus on the way.';
    case 'secret_mission': return 'One hidden goal per team, worth 10 marks if it is true when PLAY ends.';
    default: return '';
  }
}

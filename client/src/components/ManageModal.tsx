import { useState } from 'react';
import {
  UPGRADE_MAX_LEVEL,
  componentAt,
  effectiveMaxHolders,
  mortgageReceive,
  redeemCost,
  upgradeCost,
  upgradeRefund,
  upgradeTierName,
  upgradedRent,
} from '@tm/shared';
import { send } from '../socket.js';
import { playStamp, playUiClick } from '../sound.js';
import type { ClientView } from '../useGame.js';
import { Coins } from './CoinIcon.js';
import { ConfirmModal } from './ConfirmModal.js';
import { cardDescription, cardLabel } from './Panels.js';

/** Everything a team can do with what it owns: mortgage, redeem, arm cards, declare bankruptcy. */
export function ManageModal({ view, onClose }: { view: ClientView; onClose: () => void }): JSX.Element | null {
  const me = view.me;
  const [pending, setPending] = useState<{
    title: string;
    message: string;
    note?: string;
    confirmLabel: string;
    danger?: boolean;
    run: () => void;
  } | null>(null);
  if (!me) return null;

  const myTeam = view.teams.find((t) => t.id === me.id);
  const cash = myTeam?.cash ?? 0;
  const myProperties = Object.values(view.properties).filter((p) => p.ownerId === me.id);
  const inDebt = Boolean(view.debts[me.id]);
  const ownTurnEnd = view.turn?.teamId === me.id && view.turn?.phase === 'TURN_END';
  // The buy window after a right answer: raising cash is allowed so the team can afford it.
  const buyWindow =
    view.turn?.teamId === me.id && view.turn?.phase === 'RESOLVE' && view.turn?.resolveKind === 'buy_or_pass';
  const canRaiseCash = ownTurnEnd || buyWindow || inDebt;
  const upgrades = view.room.settings.upgrades === true;
  const holdsTopBid = view.auction?.highestBidderId === me.id;

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="modal manage-modal" role="dialog" aria-modal="true" aria-labelledby="manage-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close-x" aria-label="Close" onClick={onClose}>&times;</button>
        <h3 id="manage-title">Your properties</h3>
        <p className="muted manage-hint">
          {inDebt
            ? upgrades
              ? 'You are in debt: sell a tier back or mortgage something to pay it off.'
              : 'You are in debt: mortgage something to pay it off.'
            : buyWindow
              ? upgrades
                ? 'Short of cash to buy? Sell a tier back or mortgage something, then buy.'
                : 'Short of cash to buy? Mortgage something, then buy.'
            : ownTurnEnd
              ? upgrades
                ? 'Upgrade, sell a tier back, mortgage or redeem now, before you end your turn.'
                : 'Mortgage or redeem now, before you end your turn.'
              : 'You can upgrade, mortgage or redeem at the end of your own turn.'}
        </p>

        {myProperties.length === 0 ? (
          <p className="muted">You don&rsquo;t own any components yet.</p>
        ) : (
          <div className="manage-list">
            {myProperties.map((property) => {
              const component = componentAt(property.index);
              if (!component) return null;
              const mVal = mortgageReceive(component.price);
              const rCost = redeemCost(component.price);
              const level = upgrades ? (property.level ?? 0) : 0;
              const tierCost = upgradeCost(component.price);
              const tierRefund = upgradeRefund(component.price);
              const rentNow = upgrades ? upgradedRent(component.rent, level) : component.rent;
              const maxHolders = effectiveMaxHolders(view.room.settings);
              const holdersUsed = property.holdersUsed ?? 0;
              const tradeMaxed = holdersUsed >= maxHolders;
              return (
                <div key={property.index} className={`manage-row side-${component.side}${property.mortgaged ? ' is-mortgaged' : ''}`}>
                  <span className="manage-band" aria-hidden="true" />
                  <span className="manage-name">
                    {component.name}
                    {level > 0 && <span className="tier-badge">{upgradeTierName(level)}</span>}
                    <span className={`tier-badge${tradeMaxed ? ' locked-for-trade' : ' trade-count-badge'}`}>
                      {tradeMaxed ? `Locked ${holdersUsed}/${maxHolders}` : `${holdersUsed}/${maxHolders} held`}
                    </span>
                    <span className="muted">
                      {property.mortgaged ? 'Mortgaged, earns no rent' : `Rent ${rentNow}`}
                    </span>
                  </span>
                  {upgrades && !property.mortgaged && level > 0 && (
                    <button
                      type="button"
                      disabled={!canRaiseCash || property.locked}
                      title={`Sell one tier back for ${tierRefund}`}
                      onClick={() =>
                        setPending({
                          title: `Sell ${component.name} back to ${upgradeTierName(level - 1)}?`,
                          message: `Receive ${tierRefund} coins now.`,
                          note: `Rent drops to ${upgradedRent(component.rent, level - 1)}. A tier returns half of what it cost.`,
                          confirmLabel: `Sell back +${tierRefund}`,
                          run: () => void send({ type: 'DOWNGRADE_COMPONENT', teamId: me.id, index: property.index }),
                        })
                      }
                    >
                      Sell tier +{tierRefund}
                    </button>
                  )}
                  {upgrades && !property.mortgaged && level < UPGRADE_MAX_LEVEL && (
                    <button
                      type="button"
                      className="primary"
                      disabled={!ownTurnEnd || inDebt || property.locked || cash < tierCost}
                      title={
                        cash < tierCost
                          ? 'Not enough coins'
                          : `Rent rises to ${upgradedRent(component.rent, level + 1)}`
                      }
                      onClick={() => {
                        playStamp();
                        void send({ type: 'UPGRADE_COMPONENT', teamId: me.id, index: property.index });
                      }}
                    >
                      {upgradeTierName(level + 1)} &minus;{tierCost}
                    </button>
                  )}
                  {property.mortgaged ? (
                    <button
                      type="button"
                      disabled={!ownTurnEnd || inDebt || cash < rCost}
                      onClick={() => {
                        playUiClick();
                        void send({ type: 'REDEEM', teamId: me.id, index: property.index });
                      }}
                    >
                      Redeem &minus;{rCost}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canRaiseCash || property.locked || level > 0}
                      title={level > 0 ? 'Sell every tier back to Base before mortgaging' : undefined}
                      onClick={() =>
                        setPending({
                          title: `Mortgage ${component.name}?`,
                          message: `Receive ${mVal} coins now.`,
                          note: `It earns no rent until you redeem it for ${rCost} coins.`,
                          confirmLabel: `Mortgage +${mVal}`,
                          run: () => void send({ type: 'MORTGAGE', teamId: me.id, index: property.index }),
                        })
                      }
                    >
                      Mortgage +{mVal}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <h4 className="manage-sub">Power cards ({me.cards.length}/2)</h4>
        {me.cards.length === 0 ? (
          <p className="muted">No power cards.</p>
        ) : (
          me.cards.map((card, i) => (
            <div key={`${card}-${i}`} className="manage-row">
              <span className="manage-name">
                {cardLabel(card)}
                <span className="muted">{cardDescription(card)}</span>
              </span>
              {card === 'double_rent' && (
                <button
                  type="button"
                  disabled={myTeam?.armedDouble}
                  onClick={() =>
                    setPending({
                      title: 'Arm Double Rent?',
                      message: 'The next rent you collect is doubled.',
                      confirmLabel: 'Arm Double Rent',
                      run: () => void send({ type: 'ARM_DOUBLE_RENT', teamId: me.id }),
                    })
                  }
                >
                  {myTeam?.armedDouble ? 'Armed' : 'Arm'}
                </button>
              )}
            </div>
          ))
        )}

        <div className="manage-footer">
          <span className="muted">
            Cash <Coins value={cash} size={12} />
          </span>
          <button
            type="button"
            className="link-danger"
            disabled={holdsTopBid}
            title={holdsTopBid ? 'Not while you hold the highest auction bid' : undefined}
            onClick={() =>
              setPending({
                title: 'Declare bankruptcy?',
                message: 'You lose all your money and your components are mortgaged. You keep playing.',
                note: 'This cannot be undone.',
                confirmLabel: 'Declare bankruptcy',
                danger: true,
                run: () => void send({ type: 'DECLARE_BANKRUPTCY', teamId: me.id }),
              })
            }
          >
            Declare bankruptcy
          </button>
        </div>
      </div>

      {pending && (
        <div onClick={(e) => e.stopPropagation()}>
          <ConfirmModal
            title={pending.title}
            message={pending.message}
            note={pending.note}
            confirmLabel={pending.confirmLabel}
            danger={pending.danger}
            onConfirm={() => {
              pending.run();
              setPending(null);
            }}
            onCancel={() => setPending(null)}
          />
        </div>
      )}
    </div>
  );
}

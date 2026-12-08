import { useState } from 'react';
import { componentAt, mortgageReceive, redeemCost } from '@tm/shared';
import { send } from '../socket.js';
import { playUiClick } from '../sound.js';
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
  const myLicences = view.licences.filter((l) => l.teamId === me.id);
  const inDebt = Boolean(view.debts[me.id]);
  const ownTurnEnd = view.turn?.teamId === me.id && view.turn?.phase === 'TURN_END';
  const holdsTopBid = view.auction?.highestBidderId === me.id;

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="modal manage-modal" role="dialog" aria-modal="true" aria-labelledby="manage-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close-x" aria-label="Close" onClick={onClose}>&times;</button>
        <h3 id="manage-title">Your properties</h3>
        <p className="muted manage-hint">
          {inDebt
            ? 'You are in debt: mortgage something to pay it off.'
            : ownTurnEnd
              ? 'Mortgage or redeem now, before you end your turn.'
              : 'You can mortgage or redeem at the end of your own turn.'}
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
              return (
                <div key={property.index} className={`manage-row side-${component.side}${property.mortgaged ? ' is-mortgaged' : ''}`}>
                  <span className="manage-band" aria-hidden="true" />
                  <span className="manage-name">
                    {component.name}
                    <span className="muted">{property.mortgaged ? 'Mortgaged, earns no rent' : `Rent ${component.rent}`}</span>
                  </span>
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
                      disabled={(!ownTurnEnd && !inDebt) || property.locked}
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

        {myLicences.length > 0 && (
          <>
            <h4 className="manage-sub">Build licences</h4>
            <p className="muted">{myLicences.map((l) => componentAt(l.index)?.name).join(', ')}</p>
          </>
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

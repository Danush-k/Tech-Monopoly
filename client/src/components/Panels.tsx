import { useState } from 'react';
import { componentAt, licencePrice, redeemCost } from '@tm/shared';
import { emit, send } from '../socket.js';
import type { ClientView } from '../useGame.js';
import { teamColour } from './Board.js';

export function LeftPanel({ view, onOpenTrades }: { view: ClientView; onOpenTrades: () => void }): JSX.Element {
  const inviteLink = `${window.location.origin}/?room=${view.room.id}`;
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const say = async (): Promise<void> => {
    const text = draft.trim();
    if (text.length === 0) return;
    const reply = await emit<{ ok: boolean; error?: string }>('chat', { text });
    if (reply?.ok) {
      setDraft('');
      setChatError(null);
    } else {
      setChatError(reply?.error ?? 'Could not send');
    }
  };

  return (
    <div className="scroll">
      <div className="panel">
        <h1 className="logo">
          Tech <em>Monopoly</em>
        </h1>
        <p className="muted" style={{ margin: '4px 0 0' }}>
          Campus Event Hub &middot; {view.room.name}
        </p>
      </div>

      <div className="panel">
        <h2>Invite teams</h2>
        <input readOnly value={inviteLink} aria-label="Invite link" />
        <button type="button" className="primary full" style={{ marginTop: 8 }} onClick={() => void copy()}>
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>

      <div className="panel">
        <h2>Chat</h2>
        <div className="chat-log">
          {view.chat.length === 0 ? (
            <p className="chat-empty">No messages yet</p>
          ) : (
            view.chat.map((message) => (
              <div key={message.id} className="chat-msg">
                <strong>{message.authorName}</strong> {message.text}
              </div>
            ))
          )}
        </div>
        {chatError && <p className="muted">{chatError}</p>}
        <input
          value={draft}
          maxLength={200}
          placeholder="Type a message"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void say();
          }}
          style={{ marginTop: 8 }}
        />
      </div>

      <div className="panel">
        <button type="button" className="full" onClick={onOpenTrades}>
          Open trades
        </button>
      </div>
    </div>
  );
}

export function RightPanel({
  view,
  onCreateTrade,
  onViewTrade,
}: {
  view: ClientView;
  onCreateTrade: () => void;
  onViewTrade: (threadId: string) => void;
}): JSX.Element {
  const me = view.me;
  const myTeam = me ? view.teams.find((t) => t.id === me.id) : undefined;
  const myProperties = Object.values(view.properties).filter((p) => p.ownerId === me?.id);
  const myLicences = view.licences.filter((l) => l.teamId === me?.id);
  const openTrades = view.trades.filter((t) => t.status === 'open' || t.status === 'countered');
  const canManage = view.turn?.teamId === me?.id && view.turn?.phase === 'TURN_END';

  return (
    <div className="scroll">
      <div className="panel">
        <h2>Teams</h2>
        <div className="stack" style={{ gap: 2 }}>
          {[...view.teams]
            .filter((t) => t.status !== 'removed')
            .sort((a, b) => a.order - b.order)
            .map((team) => (
              <div key={team.id} className={`team-row${view.turn?.teamId === team.id ? ' active' : ''}`}>
                <span className="team-badge" style={{ background: teamColour(team.order) }}>
                  {team.name.slice(0, 1).toUpperCase()}
                </span>
                <span>{team.name}</span>
                {team.status === 'bankrupt' && <span className="tag bankrupt">bankrupt</span>}
                {view.debts[team.id] && <span className="tag debt">in debt</span>}
                {!team.connected && <span className="tag">offline</span>}
                <span className="cash">{team.cash} cr</span>
              </div>
            ))}
        </div>
      </div>

      {me && (
        <div className="panel">
          <button
            type="button"
            className="danger full"
            disabled={view.auction?.highestBidderId === me.id}
            onClick={() => {
              if (window.confirm('Declare bankruptcy? Everything you own will be mortgaged and your cash set to 0.')) {
                void send({ type: 'DECLARE_BANKRUPTCY', teamId: me.id });
              }
            }}
          >
            Declare bankruptcy
          </button>
          {view.auction?.highestBidderId === me.id && (
            <p className="muted">You hold the highest bid, so this is disabled.</p>
          )}
        </div>
      )}

      <div className="panel">
        <div className="row">
          <h2 style={{ margin: 0 }}>Trades</h2>
          <button type="button" onClick={onCreateTrade} disabled={!me}>
            + Create
          </button>
        </div>
        {openTrades.length === 0 ? (
          <p className="muted">No open offers</p>
        ) : (
          openTrades.map((trade) => (
            <div key={trade.id} className="row" style={{ marginTop: 6 }}>
              <span className="muted">
                {nameOf(view, trade.fromTeamId)} &rarr; {trade.toTeamId === 'ALL' ? 'everyone' : nameOf(view, trade.toTeamId)}
              </span>
              <button type="button" onClick={() => onViewTrade(trade.id)}>
                View
              </button>
            </div>
          ))
        )}
      </div>

      {me && (
        <div className="panel">
          <h2>My properties ({myProperties.length})</h2>
          {myProperties.length === 0 && <p className="muted">None yet</p>}
          {myProperties.map((property) => {
            const component = componentAt(property.index);
            if (!component) return null;
            return (
              <div key={property.index} className="row" style={{ marginTop: 6 }}>
                <span>
                  {component.name}
                  {property.mortgaged && <span className="tag" style={{ marginLeft: 6 }}>mortgaged</span>}
                </span>
                {property.mortgaged ? (
                  <button
                    type="button"
                    disabled={!canManage || (myTeam?.cash ?? 0) < redeemCost(component.price)}
                    onClick={() => void send({ type: 'REDEEM', teamId: me.id, index: property.index })}
                  >
                    Redeem {redeemCost(component.price)}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={(!canManage && !view.debts[me.id]) || property.locked}
                    onClick={() => void send({ type: 'MORTGAGE', teamId: me.id, index: property.index })}
                  >
                    Mortgage
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {me && (
        <div className="panel">
          <h2>My licences ({myLicences.length})</h2>
          {myLicences.length === 0 ? (
            <p className="muted">None yet</p>
          ) : (
            myLicences.map((licence) => (
              <div key={licence.index} className="muted">
                {componentAt(licence.index)?.name}
              </div>
            ))
          )}
          <p className="muted" style={{ marginTop: 6 }}>
            A bank licence costs {licencePrice(150)}&ndash;{licencePrice(350)} cr during your turn.
          </p>
        </div>
      )}

      {me && (
        <div className="panel">
          <h2>My power cards ({me.cards.length} of 2)</h2>
          {me.cards.length === 0 ? (
            <p className="muted">None yet</p>
          ) : (
            <div className="stack">
              {me.cards.map((card, i) => (
                <div key={`${card}-${i}`} className="row">
                  <span>{cardLabel(card)}</span>
                  {card === 'double_rent' && (
                    <button
                      type="button"
                      disabled={myTeam?.armedDouble}
                      onClick={() => void send({ type: 'ARM_DOUBLE_RENT', teamId: me.id })}
                    >
                      Arm
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {myTeam?.armedDouble && <p className="muted">Double Rent is armed for your next rent.</p>}
        </div>
      )}

      {me && me.twists.length > 0 && (
        <div className="panel">
          <h2>Client twists</h2>
          {me.twists.map((twist) => (
            <p key={twist} className="muted">
              {twist}
            </p>
          ))}
        </div>
      )}

      <div className="panel">
        <h2>Game settings</h2>
        <div className="row"><span className="muted">Maximum teams</span><span>{view.room.settings.maxTeams}</span></div>
        <div className="row"><span className="muted">Private room</span><span>{view.room.settings.privateRoom ? 'On' : 'Off'}</span></div>
        <div className="row"><span className="muted">Turn limit</span><span>{view.room.settings.turnLimitSeconds} sec</span></div>
        <div className="row"><span className="muted">Starting cash</span><span>{view.room.settings.startingCash} cr</span></div>
        <div className="row"><span className="muted">Market shift</span><span>{view.marketShifted ? 'Applied' : 'Round 7'}</span></div>
      </div>
    </div>
  );
}

export function nameOf(view: ClientView, teamId: string): string {
  return view.teams.find((t) => t.id === teamId)?.name ?? teamId;
}

export function cardLabel(card: string): string {
  switch (card) {
    case 'shield': return 'Shield';
    case 'double_rent': return 'Double Rent';
    case 'jail_pass': return 'Jail Pass';
    case 'hint': return 'Hint';
    case 'reroll': return 'Re-roll';
    default: return card;
  }
}

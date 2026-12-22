import { useMemo, useRef, useState } from 'react';
import {
  TRADE_NOTE_MAX_LENGTH,
  componentAt,
  effectiveMaxHolders,
  upgradeTierName,
  valueProblem,
  type PowerCard,
  type TradeSide,
} from '@tm/shared';
import { send } from '../socket.js';
import {
  playCancel,
  playError,
  playSend,
  playUiClick,
  playUiOpen,
  playUiSelect,
} from '../sound.js';
import { useFocusTrap } from '../useFocusTrap.js';
import type { ClientView } from '../useGame.js';
import { teamColour, teamInitials } from './Board.js';
import { CoinIcon, Coins } from './CoinIcon.js';
import { ComponentLogo } from './ComponentLogo.js';
import { cardLabel, nameOf } from './Panels.js';

const empty = (): TradeSide => ({ cash: 0, components: [], cards: [] });

/** Tier per component, empty in a room that plays without upgrades. */
function levelsOf(view: ClientView, properties: { index: number; level?: number }[]): Map<number, number> {
  const levels = new Map<number, number>();
  if (view.room.settings.upgrades !== true) return levels;
  for (const p of properties) {
    const level = p.level ?? 0;
    if (level > 0) levels.set(p.index, level);
  }
  return levels;
}

export function TradeComposer({
  view,
  threadId,
  onClose,
}: {
  view: ClientView;
  threadId?: string;
  onClose: () => void;
}): JSX.Element | null {
  const me = view.me;
  const others = view.teams.filter((t) => t.id !== me?.id && t.status !== 'removed');
  const existing = threadId ? view.trades.find((t) => t.id === threadId) : undefined;
  const iAmFrom = existing ? me?.id === existing.fromTeamId : true;
  const prevMine: TradeSide | null = existing
    ? (() => {
        const s = iAmFrom ? existing.from : existing.to;
        return { cash: s.cash, components: [...s.components], cards: [...s.cards] as PowerCard[] };
      })()
    : null;
  const prevTheirs: TradeSide | null = existing
    ? (() => {
        const s = iAmFrom ? existing.to : existing.from;
        return { cash: s.cash, components: [...s.components], cards: [...s.cards] as PowerCard[] };
      })()
    : null;

  const [partner, setPartner] = useState(existing ? counterpartOf(existing, me?.id) : (others[0]?.id ?? ''));
  const [mine, setMine] = useState<TradeSide>(() => prevMine ?? empty());
  const [theirs, setTheirs] = useState<TradeSide>(() => prevTheirs ?? empty());
  const [note, setNote] = useState(existing?.note ?? '');
  const [showNote, setShowNote] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const myTeam = view.teams.find((t) => t.id === me?.id);
  const theirTeam = view.teams.find((t) => t.id === partner);
  const myCash = myTeam?.cash ?? 0;
  const theirCash = theirTeam?.cash ?? 0;

  const maxHolders = effectiveMaxHolders(view.room.settings);
  const myComponents = useMemo(
    () => Object.values(view.properties).filter((p) => p.ownerId === me?.id && !p.locked),
    [view.properties, me?.id],
  );
  const theirComponents = useMemo(
    () => Object.values(view.properties).filter((p) => p.ownerId === partner && !p.locked),
    [view.properties, partner],
  );

  const modalRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(modalRef);

  if (!me) return null;

  const liveIssue = valueProblem(mine, theirs);

  const submit = async (): Promise<void> => {
    if (sending) return;
    setSending(true);
    setError(null);
    try {
      const ack = existing
        ? await send({
            type: 'COUNTER_TRADE',
            teamId: me.id,
            threadId: existing.id,
            from: iAmFrom ? mine : theirs,
            to: iAmFrom ? theirs : mine,
            note,
          })
        : await send({
            type: 'SEND_TRADE',
            teamId: me.id,
            toTeamId: partner,
            from: mine,
            to: theirs,
            note,
          });
      if (ack.ok) {
        playSend();
        onClose();
      } else {
        playError();
        setError(ack.error?.message ?? 'The server refused that offer');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="backdrop" onClick={onClose}>
      <div ref={modalRef} className="modal trade-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
        <button
          type="button"
          className="trade-close"
          aria-label="Close"
          onClick={onClose}
        >
          &times;
        </button>
        <h3 style={{ textAlign: 'center', margin: '0 0 14px' }}>
          {existing
            ? existing.counters > 0
              ? `Counter offer #${existing.counters + 1}`
              : 'Counter trade offer'
            : 'Create a trade'}
        </h3>

        {existing && prevMine && prevTheirs && (
          <div className="trade-last-offer">
            <div className="row" style={{ marginBottom: 4 }}>
              <span className="tag" style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}>
                {existing.counters > 0 ? `Last counter (#${existing.counters})` : 'Current offer'}
              </span>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: '2px 8px', fontSize: 11 }}
                onClick={() => {
                  setMine({ cash: prevMine.cash, components: [...prevMine.components], cards: [...prevMine.cards] });
                  setTheirs({ cash: prevTheirs.cash, components: [...prevTheirs.components], cards: [...prevTheirs.cards] });
                }}
              >
                Reset to last
              </button>
            </div>
            <div className="trade-inbox-sides">
              <TradeSideChips label="You" side={prevMine} />
              <TradeSideChips label={nameOf(view, partner)} side={prevTheirs} />
            </div>
          </div>
        )}

        <div className="trade-grid">
          <SideEditor
            header={
              <div className="trade-player-head">
                {myTeam && (
                  <span className="team-badge" style={{ background: teamColour(myTeam.order, myTeam.id, myTeam.colour) }}>
                    {teamInitials(myTeam.name)}
                  </span>
                )}
                <strong>{myTeam?.name ?? me.id}</strong>
              </div>
            }
            side={mine}
            setSide={setMine}
            prevSide={prevMine}
            maxCash={myCash}
            components={myComponents.map((p) => p.index)}
            mortgagedSet={new Set(myComponents.filter((p) => p.mortgaged).map((p) => p.index))}
            upgradedLevels={levelsOf(view, myComponents)}
            holdersMap={new Map(myComponents.map((p) => [p.index, p.holdersUsed ?? 0]))}
            maxHolders={maxHolders}
            cards={me.cards as PowerCard[]}
            disableCash={theirs.cash > 0}
          />

          <div className="trade-divider" aria-hidden="true">
            <span>&harr;</span>
          </div>

          <SideEditor
            header={
              <div className="trade-player-head">
                {theirTeam && (
                  <span className="team-badge" style={{ background: teamColour(theirTeam.order, theirTeam.id, theirTeam.colour) }}>
                    {teamInitials(theirTeam.name)}
                  </span>
                )}
                <select
                  aria-label="Trade partner"
                  className="trade-partner-select"
                  value={partner}
                  disabled={Boolean(existing)}
                  onChange={(event) => {
                    setPartner(event.target.value);
                    setTheirs(empty());
                  }}
                >
                  {others.map((team) => (
                    <option key={team.id} value={team.id}>{team.name}</option>
                  ))}
                </select>
              </div>
            }
            side={theirs}
            setSide={setTheirs}
            prevSide={prevTheirs}
            maxCash={theirCash}
            components={theirComponents.map((p) => p.index)}
            mortgagedSet={new Set(theirComponents.filter((p) => p.mortgaged).map((p) => p.index))}
            upgradedLevels={levelsOf(view, theirComponents)}
            holdersMap={new Map(theirComponents.map((p) => [p.index, p.holdersUsed ?? 0]))}
            maxHolders={maxHolders}
            cards={[]}
            disableCash={mine.cash > 0}
          />
        </div>

        {showNote && (
          <input
            aria-label="Trade note"
            placeholder="Add a note (optional)"
            value={note}
            maxLength={TRADE_NOTE_MAX_LENGTH}
            onChange={(event) => setNote(event.target.value)}
            style={{ marginTop: 12 }}
          />
        )}

        {(error || liveIssue) && (
          <p className="muted" style={{ textAlign: 'center', color: error ? 'var(--danger)' : 'var(--muted)', margin: '12px 0 0' }}>
            {error ?? liveIssue}
          </p>
        )}

        <div className="trade-footer">
          <button
            type="button"
            className={`trade-note-btn${showNote ? ' active' : ''}`}
            title="Add a note"
            aria-label="Toggle trade note"
            onClick={() => {
              playUiClick();
              setShowNote((v) => !v);
            }}
          >
            💬
          </button>
          <button
            type="button"
            className="buy-btn cta-btn"
            disabled={sending || Boolean(liveIssue) || !partner}
            onClick={() => void submit()}
          >
            {sending ? 'Sending...' : '✈ Send trade'}
          </button>
        </div>
      </div>
    </div>
  );
}

function counterpartOf(trade: ClientView['trades'][number], myId: string | undefined): string {
  return trade.fromTeamId === myId ? trade.toTeamId : trade.fromTeamId;
}

function SideEditor({
  header,
  side,
  setSide,
  prevSide = null,
  maxCash,
  components,
  mortgagedSet,
  upgradedLevels,
  holdersMap,
  maxHolders,
  cards,
  disableCash,
}: {
  header: React.ReactNode;
  side: TradeSide;
  setSide: (next: TradeSide) => void;
  prevSide?: TradeSide | null;
  maxCash: number;
  components: number[];
  mortgagedSet: Set<number>;
  /** Components held above Base: shown, but not selectable until sold back. */
  upgradedLevels?: Map<number, number>;
  /** Total holder count per component (including initial buyer and past owners). */
  holdersMap?: Map<number, number>;
  maxHolders: number;
  cards: PowerCard[];
  disableCash: boolean;
}): JSX.Element {
  const toggle = (index: number): void => {
    setSide({
      ...side,
      components: side.components.includes(index)
        ? side.components.filter((i) => i !== index)
        : [...side.components, index],
    });
  };
  const toggleCard = (card: PowerCard, checked: boolean): void => {
    if (checked) {
      const idx = side.cards.indexOf(card);
      if (idx !== -1) {
        const next = [...side.cards];
        next.splice(idx, 1);
        setSide({ ...side, cards: next });
      }
    } else {
      setSide({ ...side, cards: [...side.cards, card] });
    }
  };

  return (
    <div className="trade-side">
      {header}
      <input
        type="range"
        className="trade-slider"
        min={0}
        max={maxCash}
        step={10}
        value={side.cash}
        disabled={disableCash}
        aria-label="Cash amount"
        onChange={(event) => setSide({ ...side, cash: Number(event.target.value) })}
      />
      <div className="row muted" style={{ fontSize: 11 }}>
        <span>0</span>
        <span>{maxCash}</span>
      </div>
      <div className="trade-cash-input-wrap">
        <CoinIcon size={15} />
        <input
          type="number"
          className="trade-cash-input"
          min={0}
          max={maxCash}
          disabled={disableCash}
          aria-label="Manual coins amount"
          value={side.cash}
          onChange={(event) => {
            const raw = Number(event.target.value);
            const clamped = Number.isFinite(raw) ? Math.max(0, Math.min(maxCash, Math.floor(raw))) : 0;
            setSide({ ...side, cash: clamped });
          }}
        />
      </div>

      <div className="trade-items">
        {components.length === 0 && cards.length === 0 && (
          <span className="muted" style={{ textAlign: 'center' }}>No items available</span>
        )}
        {components.map((index) => {
          const comp = componentAt(index);
          const selected = side.components.includes(index);
          const wasInPrev = prevSide?.components.includes(index) ?? false;
          // A tier is an investment in the tile, so the tile cannot move until
          // its owner sells every tier back. Shown and explained, never hidden.
          const level = upgradedLevels?.get(index) ?? 0;
          const holdersUsed = holdersMap?.get(index) ?? 0;
          const tradesLeft = Math.max(0, maxHolders - holdersUsed);
          const tradeMaxed = holdersUsed >= maxHolders;
          const blocked = level > 0 || tradeMaxed;
          const blockedReason = tradeMaxed
            ? `${comp?.name ?? 'It'} reached ${holdersUsed}/${maxHolders} holders and cannot return to the market`
            : level > 0
              ? `Sell ${comp?.name ?? 'it'} back to Base before trading it`
              : undefined;
          return (
            <button
              key={index}
              type="button"
              className={`trade-item-pill${selected ? ' selected' : ''}${wasInPrev ? ' was-in-offer' : ''}${tradeMaxed ? ' maxed-trades' : ''}`}
              disabled={blocked}
              title={blockedReason}
              onClick={() => {
                playUiSelect();
                toggle(index);
              }}
            >
              <span className="row" style={{ gap: 6, justifyContent: 'flex-start', flexWrap: 'wrap' }}>
                <ComponentLogo index={index} size={18} />
                <span>{comp?.name}</span>
                {wasInPrev && <span className="tag last-tag">Last</span>}
                {mortgagedSet.has(index) && <span className="tag">Mortgaged</span>}
                {level > 0 && <span className="tier-badge locked-for-trade">{upgradeTierName(level)}</span>}
                {tradeMaxed ? (
                  <span className="tier-badge locked-for-trade">🔒 {holdersUsed}/{maxHolders} · Maxed</span>
                ) : (
                  <span className="tier-badge trade-count-badge" title={`${tradesLeft} trade${tradesLeft === 1 ? '' : 's'} remaining`}>
                    {holdersUsed}/{maxHolders} held
                  </span>
                )}
              </span>
              <Coins value={comp?.price ?? 0} size={12} />
            </button>
          );
        })}
        {cards.map((card, i) => {
          const occurrence = cards.slice(0, i + 1).filter((c) => c === card).length;
          const selectedCount = side.cards.filter((c) => c === card).length;
          const isChecked = selectedCount >= occurrence;
          return (
            <button
              key={`${card}-${i}`}
              type="button"
              className={`trade-item-pill${isChecked ? ' selected' : ''}`}
              onClick={() => {
                playUiSelect();
                toggleCard(card, isChecked);
              }}
            >
              <span>🃏 {cardLabel(card)}</span>
              <Coins value={100} size={12} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TradeInbox({
  view,
  onCounter,
  onClose,
}: {
  view: ClientView;
  onCounter?: (threadId: string) => void;
  onClose: () => void;
}): JSX.Element | null {
  const me = view.me;
  const modalRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(modalRef);

  if (!me) return null;
  const live = view.trades.filter((t) => t.status === 'open' || t.status === 'countered');

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        ref={modalRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        style={{ width: 'min(680px, 100%)' }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="row">
          <h3 style={{ margin: 0 }}>Open trades</h3>
          <button
            type="button"
            onClick={onClose}
          >
            Close
          </button>
        </div>
        {live.length === 0 && <p className="muted">Nothing on the table.</p>}
        {live.map((trade) => {
          const iRespond =
            (trade.status === 'open' || trade.status === 'countered') &&
            (trade.counters % 2 === 1 ? trade.fromTeamId === me.id : trade.toTeamId === me.id);
          const fromTeam = view.teams.find((t) => t.id === trade.fromTeamId);
          const toTeam = trade.toTeamId === 'ALL' ? undefined : view.teams.find((t) => t.id === trade.toTeamId);
          return (
            <div key={trade.id} className="trade-col" style={{ marginTop: 10 }}>
              <div className="row">
                <span className="row" style={{ gap: 6 }}>
                  {fromTeam && (
                    <span className="team-badge" style={{ background: teamColour(fromTeam.order, fromTeam.id, fromTeam.colour), width: 20, height: 20, fontSize: 10 }}>
                      {teamInitials(fromTeam.name)}
                    </span>
                  )}
                  <strong>{nameOf(view, trade.fromTeamId)}</strong>
                  <span className="muted">&rarr;</span>
                  {toTeam && (
                    <span className="team-badge" style={{ background: teamColour(toTeam.order, toTeam.id, toTeam.colour), width: 20, height: 20, fontSize: 10 }}>
                      {teamInitials(toTeam.name)}
                    </span>
                  )}
                  <strong>{trade.toTeamId === 'ALL' ? 'Everyone' : nameOf(view, trade.toTeamId)}</strong>
                </span>
                <span className="tag">
                  {trade.counters > 0 ? `Counter #${trade.counters}` : trade.status}
                </span>
              </div>

              <div className="trade-inbox-sides">
                <TradeSideChips label="Offers" side={trade.from} />
                <TradeSideChips label="For" side={trade.to} />
              </div>

              {trade.note && <p className="muted" style={{ margin: '4px 0' }}>&ldquo;{trade.note}&rdquo;</p>}
              <div className="row" style={{ justifyContent: 'flex-start', gap: 8, marginTop: 6 }}>
                {iRespond && !trade.broadcast && (
                  <>
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        playUiClick();
                        void send({ type: 'ACCEPT_TRADE', teamId: me.id, threadId: trade.id });
                      }}
                    >
                      Accept
                    </button>
                    {onCounter && (
                      <button
                        type="button"
                        className="btn-counter"
                        onClick={() => {
                          playUiOpen();
                          onClose();
                          onCounter(trade.id);
                        }}
                      >
                        Counter
                      </button>
                    )}
                    <button
                      type="button"
                      className="danger"
                      onClick={() => {
                        playCancel();
                        void send({ type: 'REJECT_TRADE', teamId: me.id, threadId: trade.id });
                      }}
                    >
                      Reject
                    </button>
                  </>
                )}
                {trade.broadcast && trade.fromTeamId !== me.id && (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      playSend();
                      void send({ type: 'BROADCAST_RESPOND', teamId: me.id, threadId: trade.id, cash: trade.to.cash, accepted: true });
                    }}
                  >
                    Offer <Coins value={trade.to.cash} size={13} />
                  </button>
                )}
                {trade.fromTeamId === me.id && (
                  <button
                    type="button"
                    className="danger"
                    onClick={() => {
                      playCancel();
                      void send({ type: 'CANCEL_TRADE', teamId: me.id, threadId: trade.id });
                    }}
                  >
                    Cancel
                  </button>
                )}
              </div>
              {trade.broadcast && trade.fromTeamId === me.id && trade.responses.length > 0 && (
                <div className="stack" style={{ marginTop: 8 }}>
                  {trade.responses.map((response) => (
                    <div key={response.teamId} className="row">
                      <span>{nameOf(view, response.teamId)} offers <Coins value={response.cash} size={13} /></span>
                      <button
                        type="button"
                        onClick={() => {
                          playUiClick();
                          void send({ type: 'BROADCAST_PICK', teamId: me.id, threadId: trade.id, responderId: response.teamId });
                        }}
                      >
                        Take it
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TradeSideChips({
  label,
  side,
}: {
  label: string;
  side: { cash: number; components: number[]; cards: string[] };
}): JSX.Element {
  const isEmpty = side.cash <= 0 && side.components.length === 0 && side.cards.length === 0;
  return (
    <div className="trade-chips-row">
      <span className="muted" style={{ fontSize: 11, minWidth: 42 }}>{label}:</span>
      {isEmpty ? (
        <span className="muted" style={{ fontSize: 12 }}>Nothing</span>
      ) : (
        <div className="trade-chips">
          {side.cash > 0 && <span className="trade-chip cash"><Coins value={side.cash} size={13} /></span>}
          {side.components.map((idx) => (
            <span key={idx} className="trade-chip">
              <ComponentLogo index={idx} size={15} />
              <span>{componentAt(idx)?.name ?? `Tile ${idx}`}</span>
            </span>
          ))}
          {side.cards.map((c, i) => (
            <span key={`${c}-${i}`} className="trade-chip">{cardLabel(c)}</span>
          ))}
        </div>
      )}
    </div>
  );
}

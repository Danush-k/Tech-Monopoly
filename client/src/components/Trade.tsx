import { useMemo, useRef, useState } from 'react';
import {
  TRADE_NOTE_MAX_LENGTH,
  componentAt,
  valueProblem,
  type PowerCard,
  type TradeSide,
} from '@tm/shared';
import { send } from '../socket.js';
import { useFocusTrap } from '../useFocusTrap.js';
import type { ClientView } from '../useGame.js';
import { teamColour, teamInitials } from './Board.js';
import { ComponentLogo } from './ComponentLogo.js';
import { cardLabel, nameOf } from './Panels.js';

const empty = (): TradeSide => ({ cash: 0, components: [], cards: [] });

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
  const [partner, setPartner] = useState(existing ? counterpartOf(existing, me?.id) : (others[0]?.id ?? ''));
  const [mine, setMine] = useState<TradeSide>(empty());
  const [theirs, setTheirs] = useState<TradeSide>(empty());
  const [note, setNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const myTeam = view.teams.find((t) => t.id === me?.id);
  const theirTeam = view.teams.find((t) => t.id === partner);
  const myCash = myTeam?.cash ?? 0;
  const theirCash = theirTeam?.cash ?? 0;

  const myComponents = useMemo(
    () => Object.values(view.properties).filter((p) => p.ownerId === me?.id && !p.mortgaged && !p.locked),
    [view.properties, me?.id],
  );
  const theirComponents = useMemo(
    () => Object.values(view.properties).filter((p) => p.ownerId === partner && !p.mortgaged && !p.locked),
    [view.properties, partner],
  );

  const modalRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(modalRef);

  if (!me) return null;

  const liveIssue = valueProblem(mine, theirs);

  const submit = async (): Promise<void> => {
    const ack = await send({
      type: 'SEND_TRADE',
      teamId: me.id,
      toTeamId: partner,
      from: mine,
      to: theirs,
      note,
    });
    if (ack.ok) onClose();
    else setError(ack.error?.message ?? 'The server refused that offer');
  };

  return (
    <div className="backdrop" onClick={onClose}>
      <div ref={modalRef} className="modal trade-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
        <button type="button" className="trade-close" aria-label="Close" onClick={onClose}>
          &times;
        </button>
        <h3 style={{ textAlign: 'center', margin: '0 0 18px' }}>Create a trade</h3>

        <div className="trade-grid">
          <SideEditor
            header={
              <div className="trade-player-head">
                {myTeam && (
                  <span className="team-badge" style={{ background: teamColour(myTeam.order, myTeam.id) }}>
                    {teamInitials(myTeam.name)}
                  </span>
                )}
                <strong>{myTeam?.name ?? me.id}</strong>
              </div>
            }
            side={mine}
            setSide={setMine}
            maxCash={myCash}
            components={myComponents.map((p) => p.index)}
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
                  <span className="team-badge" style={{ background: teamColour(theirTeam.order, theirTeam.id) }}>
                    {teamInitials(theirTeam.name)}
                  </span>
                )}
                <select
                  aria-label="Trade partner"
                  className="trade-partner-select"
                  value={partner}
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
            maxCash={theirCash}
            components={theirComponents.map((p) => p.index)}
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
            onClick={() => setShowNote((v) => !v)}
          >
            💬
          </button>
          <button
            type="button"
            className="buy-btn cta-btn"
            disabled={Boolean(liveIssue) || !partner}
            onClick={() => void submit()}
          >
            ✈ Send trade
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
  maxCash,
  components,
  cards,
  disableCash,
}: {
  header: React.ReactNode;
  side: TradeSide;
  setSide: (next: TradeSide) => void;
  maxCash: number;
  components: number[];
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
      <div className="trade-cash-pill">{side.cash} cr</div>

      <div className="trade-items">
        {components.length === 0 && cards.length === 0 && (
          <span className="muted" style={{ textAlign: 'center' }}>No items available</span>
        )}
        {components.map((index) => {
          const comp = componentAt(index);
          const selected = side.components.includes(index);
          return (
            <button
              key={index}
              type="button"
              className={`trade-item-pill${selected ? ' selected' : ''}`}
              onClick={() => toggle(index)}
            >
              <span className="row" style={{ gap: 6, justifyContent: 'flex-start' }}>
                <ComponentLogo index={index} size={18} />
                <span>{comp?.name}</span>
              </span>
              <span>{comp?.price} cr</span>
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
              onClick={() => toggleCard(card, isChecked)}
            >
              <span>🃏 {cardLabel(card)}</span>
              <span>100 cr</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TradeInbox({ view, onClose }: { view: ClientView; onClose: () => void }): JSX.Element | null {
  const me = view.me;
  const modalRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(modalRef);

  if (!me) return null;
  const live = view.trades.filter((t) => t.status === 'open' || t.status === 'countered');

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="modal" style={{ width: 'min(680px, 100%)' }} onClick={(event) => event.stopPropagation()}>
        <div className="row">
          <h3 style={{ margin: 0 }}>Open trades</h3>
          <button type="button" onClick={onClose}>Close</button>
        </div>
        {live.length === 0 && <p className="muted">Nothing on the table.</p>}
        {live.map((trade) => {
          const iRespond =
            (trade.status === 'open' && trade.toTeamId === me.id) ||
            (trade.status === 'countered' && trade.fromTeamId === me.id);
          return (
            <div key={trade.id} className="trade-col" style={{ marginTop: 10 }}>
              <div className="row">
                <strong>
                  {nameOf(view, trade.fromTeamId)} &rarr;{' '}
                  {trade.toTeamId === 'ALL' ? 'everyone' : nameOf(view, trade.toTeamId)}
                </strong>
                <span className="tag">{trade.status}</span>
              </div>
              <p className="muted">{describe(trade.from)} for {describe(trade.to)}</p>
              {trade.note && <p className="muted">&ldquo;{trade.note}&rdquo;</p>}
              <div className="row">
                {iRespond && !trade.broadcast && (
                  <>
                    <button type="button" className="primary" onClick={() => void send({ type: 'ACCEPT_TRADE', teamId: me.id, threadId: trade.id })}>
                      Accept
                    </button>
                    <button type="button" onClick={() => void send({ type: 'REJECT_TRADE', teamId: me.id, threadId: trade.id })}>
                      Reject
                    </button>
                  </>
                )}
                {trade.broadcast && trade.fromTeamId !== me.id && (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => void send({ type: 'BROADCAST_RESPOND', teamId: me.id, threadId: trade.id, cash: trade.to.cash, accepted: true })}
                  >
                    Offer {trade.to.cash} cr
                  </button>
                )}
                {trade.fromTeamId === me.id && (
                  <button type="button" onClick={() => void send({ type: 'CANCEL_TRADE', teamId: me.id, threadId: trade.id })}>
                    Cancel
                  </button>
                )}
              </div>
              {trade.broadcast && trade.fromTeamId === me.id && trade.responses.length > 0 && (
                <div className="stack" style={{ marginTop: 8 }}>
                  {trade.responses.map((response) => (
                    <div key={response.teamId} className="row">
                      <span>{nameOf(view, response.teamId)} offers {response.cash} cr</span>
                      <button
                        type="button"
                        onClick={() => void send({ type: 'BROADCAST_PICK', teamId: me.id, threadId: trade.id, responderId: response.teamId })}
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

function describe(side: { cash: number; components: number[]; cards: string[] }): string {
  const parts: string[] = [];
  if (side.cash > 0) parts.push(`${side.cash} cr`);
  for (const index of side.components) parts.push(componentAt(index)?.name ?? `tile ${index}`);
  for (const card of side.cards) parts.push(cardLabel(card));
  return parts.length > 0 ? parts.join(', ') : 'nothing';
}

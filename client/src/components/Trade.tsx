import { useMemo, useState } from 'react';
import { TRADE_NOTE_MAX_LENGTH, componentAt, type PowerCard, type TradeSide } from '@tm/shared';
import { send } from '../socket.js';
import type { ClientView } from '../useGame.js';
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
  const [error, setError] = useState<string | null>(null);

  const myCash = view.teams.find((t) => t.id === me?.id)?.cash ?? 0;
  const theirCash = view.teams.find((t) => t.id === partner)?.cash ?? 0;

  const myComponents = useMemo(
    () => Object.values(view.properties).filter((p) => p.ownerId === me?.id && !p.mortgaged && !p.locked),
    [view.properties, me?.id],
  );
  const theirComponents = useMemo(
    () => Object.values(view.properties).filter((p) => p.ownerId === partner && !p.mortgaged && !p.locked),
    [view.properties, partner],
  );

  if (!me) return null;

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
    <div className="backdrop">
      <div className="modal" style={{ width: 'min(760px, 100%)' }}>
        <div className="row">
          <h3 style={{ margin: 0 }}>Create a trade</h3>
          <button type="button" onClick={onClose}>Close</button>
        </div>

        <label className="muted" htmlFor="trade-partner">Trade with</label>
        <select id="trade-partner" value={partner} onChange={(event) => setPartner(event.target.value)}>
          {others.map((team) => (
            <option key={team.id} value={team.id}>{team.name}</option>
          ))}
        </select>

        <div className="trade-columns">
          <SideEditor
            title="You give"
            side={mine}
            setSide={setMine}
            maxCash={myCash}
            components={myComponents.map((p) => p.index)}
            cards={me.cards as PowerCard[]}
            disableCash={theirs.cash > 0}
          />
          <SideEditor
            title={`${nameOf(view, partner)} gives`}
            side={theirs}
            setSide={setTheirs}
            maxCash={theirCash}
            components={theirComponents.map((p) => p.index)}
            cards={[]}
            disableCash={mine.cash > 0}
          />
        </div>

        <label className="muted" htmlFor="trade-note" style={{ marginTop: 10, display: 'block' }}>
          Note (optional)
        </label>
        <input
          id="trade-note"
          value={note}
          maxLength={TRADE_NOTE_MAX_LENGTH}
          onChange={(event) => setNote(event.target.value)}
        />

        {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
        <p className="muted">
          Each side must give something, cash may sit on one side only, and the larger side may not be
          worth more than 1.5 times the smaller. A power card counts as 100 cr.
        </p>
        <button type="button" className="primary full" onClick={() => void submit()}>
          Send trade
        </button>
      </div>
    </div>
  );
}

function counterpartOf(trade: ClientView['trades'][number], myId: string | undefined): string {
  return trade.fromTeamId === myId ? trade.toTeamId : trade.fromTeamId;
}

function SideEditor({
  title,
  side,
  setSide,
  maxCash,
  components,
  cards,
  disableCash,
}: {
  title: string;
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
  const toggleCard = (card: PowerCard): void => {
    setSide({
      ...side,
      cards: side.cards.includes(card) ? side.cards.filter((c) => c !== card) : [...side.cards, card],
    });
  };

  return (
    <div className="trade-col">
      <h4 style={{ margin: '0 0 8px' }}>{title}</h4>
      <label className="muted">Cash: {side.cash} cr</label>
      <input
        type="range"
        min={0}
        max={maxCash}
        step={10}
        value={side.cash}
        disabled={disableCash}
        onChange={(event) => setSide({ ...side, cash: Number(event.target.value) })}
      />
      {disableCash && <p className="muted">Cash is already on the other side.</p>}

      <p className="muted" style={{ margin: '8px 0 4px' }}>Components</p>
      <div className="checklist">
        {components.length === 0 && <span className="muted">None available</span>}
        {components.map((index) => (
          <label key={index}>
            <input type="checkbox" checked={side.components.includes(index)} onChange={() => toggle(index)} />
            {componentAt(index)?.name} ({componentAt(index)?.price} cr)
          </label>
        ))}
      </div>

      <p className="muted" style={{ margin: '8px 0 4px' }}>Power cards</p>
      <div className="checklist">
        {cards.length === 0 && <span className="muted">None shown</span>}
        {cards.map((card, i) => (
          <label key={`${card}-${i}`}>
            <input type="checkbox" checked={side.cards.includes(card)} onChange={() => toggleCard(card)} />
            {cardLabel(card)} (100 cr)
          </label>
        ))}
      </div>
    </div>
  );
}

export function TradeInbox({ view, onClose }: { view: ClientView; onClose: () => void }): JSX.Element | null {
  const me = view.me;
  if (!me) return null;
  const live = view.trades.filter((t) => t.status === 'open' || t.status === 'countered');

  return (
    <div className="backdrop">
      <div className="modal" style={{ width: 'min(680px, 100%)' }}>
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

import { useEffect, useState } from 'react';
import {
  AUCTION_BID_INCREMENT,
  PHASE_SECONDS,
  componentAt,
  type PowerCard,
} from '@tm/shared';
import { send } from '../socket.js';
import type { ClientView } from '../useGame.js';
import { cardLabel, nameOf } from './Panels.js';

function secondsLeft(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function Countdown({ deadline, now, total }: { deadline: number; now: number; total: number }): JSX.Element {
  const left = secondsLeft(deadline, now);
  const fraction = total > 0 ? Math.min(1, Math.max(0, (deadline - now) / (total * 1000))) : 0;
  return (
    <div>
      <div className="row">
        <span className="muted">Time left</span>
        <span className="countdown">{left}s</span>
      </div>
      <div className="bar" aria-hidden="true">
        <div style={{ width: `${fraction * 100}%` }} />
      </div>
    </div>
  );
}

interface ModalProps {
  view: ClientView;
  now: number;
}

/** Picks whichever modal the current state calls for, if any. */
export function ActiveModal({ view, now }: ModalProps): JSX.Element | null {
  const me = view.me;
  const turn = view.turn;

  if (view.auction && me && me.id !== view.auction.excludedTeamId) {
    return <AuctionModal view={view} now={now} />;
  }
  if (!me || !turn) return null;

  if (turn.phase === 'CARD_DISCARD' && turn.teamId === me.id) {
    return <DiscardModal view={view} now={now} />;
  }
  if (turn.phase === 'REROLL_PROMPT' && turn.teamId === me.id) {
    return <RerollModal view={view} now={now} />;
  }
  if (turn.phase !== 'RESOLVE') return null;

  switch (turn.resolveKind) {
    case 'buy_question':
    case 'duel_question':
    case 'penalty_question':
      return turn.teamId === me.id ? <QuestionModal view={view} now={now} /> : null;
    case 'hackathon':
      return <HackathonModal view={view} now={now} />;
    case 'buy_or_pass':
      return turn.teamId === me.id ? <BuyModal view={view} now={now} /> : null;
    case 'rent_choice':
      return turn.teamId === me.id ? <RentModal view={view} now={now} /> : null;
    case 'mystery_choice':
      return turn.teamId === me.id ? <MysteryModal view={view} now={now} /> : null;
    default:
      return null;
  }
}

function QuestionModal({ view, now }: ModalProps): JSX.Element | null {
  const question = view.question;
  const me = view.me;
  const turn = view.turn;
  if (!question || !me || !turn) return null;
  const canHint = turn.resolveKind === 'buy_question' && me.cards.includes('hint');
  const canJailPass = turn.resolveKind === 'penalty_question' && me.cards.includes('jail_pass');
  const total = turn.resolveKind === 'buy_question' ? PHASE_SECONDS.buyQuestion : PHASE_SECONDS.duelQuestion;

  return (
    <div className="backdrop">
      <div className="modal">
        <h3>{titleFor(turn.resolveKind, view)}</h3>
        <p className="muted">{question.text}</p>
        <div className="options">
          {question.options.map((option, position) => {
            const removed = question.hiddenOptions.includes(position);
            return (
              <button
                key={`${question.id}-${position}`}
                type="button"
                className={`option${removed ? ' removed' : ''}`}
                disabled={removed}
                onClick={() => void send({ type: 'ANSWER', teamId: me.id, option: position })}
              >
                {option}
              </button>
            );
          })}
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          {canHint && (
            <button type="button" onClick={() => void send({ type: 'USE_HINT', teamId: me.id })}>
              Use Hint
            </button>
          )}
          {canJailPass && (
            <button type="button" onClick={() => void send({ type: 'USE_JAIL_PASS', teamId: me.id })}>
              Use Jail Pass
            </button>
          )}
        </div>
        <Countdown deadline={turn.deadline} now={now} total={total} />
        <p className="muted">No answer in time counts as wrong.</p>
      </div>
    </div>
  );
}

function titleFor(kind: string | null, view: ClientView): string {
  const name = view.turn?.resolveIndex !== null && view.turn?.resolveIndex !== undefined
    ? componentAt(view.turn.resolveIndex)?.name
    : undefined;
  switch (kind) {
    case 'buy_question': return `Answer to buy ${name ?? 'this component'}`;
    case 'duel_question': return 'Duel: answer to avoid rent';
    case 'penalty_question': return 'Answer or pay the penalty';
    default: return 'Question';
  }
}

function BuyModal({ view, now }: ModalProps): JSX.Element | null {
  const me = view.me;
  const turn = view.turn;
  const index = turn?.resolveIndex;
  const component = index !== null && index !== undefined ? componentAt(index) : null;
  if (!me || !turn || !component) return null;
  const myCash = view.teams.find((t) => t.id === me.id)?.cash ?? 0;

  return (
    <div className="backdrop">
      <div className="modal">
        <h3>Correct. Buy {component.name}?</h3>
        <p className="muted">
          Price {component.price} cr &middot; rent {component.rent} cr &middot; you hold {myCash} cr
        </p>
        <p className="muted">Pass test: {component.passTest}</p>
        <div className="row" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="primary"
            disabled={myCash < component.price}
            onClick={() => void send({ type: 'BUY', teamId: me.id })}
          >
            Buy for {component.price} cr
          </button>
          <button type="button" onClick={() => void send({ type: 'PASS_BUY', teamId: me.id })}>
            Pass to auction
          </button>
        </div>
        <Countdown deadline={turn.deadline} now={now} total={PHASE_SECONDS.buyOrPass} />
      </div>
    </div>
  );
}

function RentModal({ view, now }: ModalProps): JSX.Element | null {
  const me = view.me;
  const turn = view.turn;
  const index = turn?.resolveIndex;
  const component = index !== null && index !== undefined ? componentAt(index) : null;
  if (!me || !turn || !component) return null;
  const owner = view.properties[component.index]?.ownerId;
  const amount = turn.rentAmount ?? component.rent;

  return (
    <div className="backdrop">
      <div className="modal">
        <h3>Rent on {component.name}</h3>
        <p className="muted">
          {owner ? nameOf(view, owner) : 'The owner'} is owed {amount} cr.
        </p>
        <div className="options">
          <button type="button" className="option primary" onClick={() => void send({ type: 'RENT_CHOICE', teamId: me.id, choice: 'pay' })}>
            Pay {amount} cr &mdash; you also receive a licence to build it
          </button>
          <button type="button" className="option" onClick={() => void send({ type: 'RENT_CHOICE', teamId: me.id, choice: 'duel' })}>
            Duel &mdash; answer a question; wrong doubles the rent
          </button>
          <button
            type="button"
            className="option"
            disabled={!me.cards.includes('shield')}
            onClick={() => void send({ type: 'RENT_CHOICE', teamId: me.id, choice: 'shield' })}
          >
            Shield &mdash; skip this rent{me.cards.includes('shield') ? '' : ' (you hold none)'}
          </button>
        </div>
        <Countdown deadline={turn.deadline} now={now} total={PHASE_SECONDS.rentChoice} />
        <p className="muted">No choice in time pays the rent.</p>
      </div>
    </div>
  );
}

function AuctionModal({ view, now }: ModalProps): JSX.Element | null {
  const auction = view.auction;
  const me = view.me;
  if (!auction || !me) return null;
  const component = componentAt(auction.index);
  const minimum = auction.highestBid === null ? auction.openingBid : auction.highestBid + AUCTION_BID_INCREMENT;
  const myCash = view.teams.find((t) => t.id === me.id)?.cash ?? 0;
  const [amount, setAmount] = useState(minimum);

  useEffect(() => {
    setAmount(minimum);
  }, [minimum]);

  return (
    <div className="backdrop">
      <div className="modal">
        <h3>Auction: {component?.name}</h3>
        <p className="muted">
          Opening bid {auction.openingBid} cr &middot; each bid rises by at least {AUCTION_BID_INCREMENT} cr
        </p>
        <p>
          {auction.highestBidderId
            ? `Highest: ${auction.highestBid} cr from ${nameOf(view, auction.highestBidderId)}`
            : 'No bids yet'}
        </p>
        <div className="row" style={{ marginTop: 10 }}>
          <input
            type="number"
            min={minimum}
            max={myCash}
            value={amount}
            onChange={(event) => setAmount(Number(event.target.value))}
          />
          <button
            type="button"
            className="primary"
            disabled={amount < minimum || amount > myCash}
            onClick={() => void send({ type: 'BID', teamId: me.id, amount })}
          >
            Bid
          </button>
        </div>
        <p className="muted">You hold {myCash} cr. A bid is reserved until the auction closes.</p>
        <Countdown deadline={auction.deadline} now={now} total={PHASE_SECONDS.auction} />
      </div>
    </div>
  );
}

function MysteryModal({ view, now }: ModalProps): JSX.Element | null {
  const me = view.me;
  const turn = view.turn;
  if (!me || !turn || turn.resolveIndex === null) return null;
  const isBlackMarket = turn.resolveIndex === 15;
  const cost = isBlackMarket ? 100 : 50;

  return (
    <div className="backdrop">
      <div className="modal">
        <h3>{isBlackMarket ? 'Black Market' : 'Mystery Box'}</h3>
        <p className="muted">
          {isBlackMarket
            ? `Pay ${cost} cr for one power card, hidden until you buy it.`
            : `Pay ${cost} cr to open: often nothing, sometimes credits, sometimes a power card.`}
        </p>
        <div className="row" style={{ marginTop: 12 }}>
          <button type="button" className="primary" onClick={() => void send({ type: 'MYSTERY_CHOICE', teamId: me.id, accept: true })}>
            Pay {cost} cr
          </button>
          <button type="button" onClick={() => void send({ type: 'MYSTERY_CHOICE', teamId: me.id, accept: false })}>
            Walk away
          </button>
        </div>
        <Countdown deadline={turn.deadline} now={now} total={PHASE_SECONDS.mysteryChoice} />
      </div>
    </div>
  );
}

function DiscardModal({ view, now }: ModalProps): JSX.Element | null {
  const me = view.me;
  const turn = view.turn;
  if (!me || !turn) return null;
  return (
    <div className="backdrop">
      <div className="modal">
        <h3>Choose a card to discard</h3>
        <p className="muted">A team may hold two power cards. Pick the one to let go.</p>
        <div className="options">
          {me.cards.map((card, i) => (
            <button
              key={`${card}-${i}`}
              type="button"
              className="option"
              onClick={() => void send({ type: 'DISCARD_CARD', teamId: me.id, card: card as PowerCard })}
            >
              {cardLabel(card)}
            </button>
          ))}
        </div>
        <Countdown deadline={turn.deadline} now={now} total={PHASE_SECONDS.cardDiscard} />
        <p className="muted">No choice in time discards the new card.</p>
      </div>
    </div>
  );
}

function RerollModal({ view, now }: ModalProps): JSX.Element | null {
  const me = view.me;
  const turn = view.turn;
  if (!me || !turn) return null;
  return (
    <div className="backdrop">
      <div className="modal">
        <h3>Roll again?</h3>
        <p className="muted">
          You rolled {turn.dice?.[0]} and {turn.dice?.[1]}. A Re-roll replaces it, and the second result is final.
        </p>
        <div className="row" style={{ marginTop: 12 }}>
          <button type="button" className="primary" onClick={() => void send({ type: 'USE_REROLL', teamId: me.id })}>
            Use Re-roll
          </button>
          <button type="button" onClick={() => void send({ type: 'KEEP_ROLL', teamId: me.id })}>
            Keep this roll
          </button>
        </div>
        <Countdown deadline={turn.deadline} now={now} total={PHASE_SECONDS.rerollPrompt} />
      </div>
    </div>
  );
}

function HackathonModal({ view, now }: ModalProps): JSX.Element | null {
  const me = view.me;
  const question = view.question;
  const hackathon = view.hackathon;
  if (!me || !question || !hackathon) return null;
  const alreadyTried = hackathon.attempted.includes(me.id);

  return (
    <div className="backdrop">
      <div className="modal">
        <h3>Hackathon: every team plays</h3>
        <p className="muted">
          First correct answer wins 200 cr. One attempt each.
          {hackathon.winnerId && ` ${nameOf(view, hackathon.winnerId)} got there first.`}
        </p>
        <p>{question.text}</p>
        <div className="options">
          {question.options.map((option, position) => (
            <button
              key={position}
              type="button"
              className="option"
              disabled={alreadyTried || hackathon.winnerId !== null}
              onClick={() => void send({ type: 'HACKATHON_ANSWER', teamId: me.id, option: position })}
            >
              {option}
            </button>
          ))}
        </div>
        {alreadyTried && <p className="muted">You have used your attempt.</p>}
        <Countdown deadline={hackathon.deadline} now={now} total={120} />
      </div>
    </div>
  );
}

/** Shown to a team with an open debt, wherever it is on the board. */
export function DebtBanner({ view, now }: ModalProps): JSX.Element | null {
  const me = view.me;
  if (!me) return null;
  const debt = view.debts[me.id];
  if (!debt) return null;
  return (
    <div className="panel" style={{ borderColor: 'var(--danger)' }}>
      <h2>You owe {debt.amount} cr</h2>
      <p className="muted">
        Mortgage, trade or declare bankruptcy before the window closes. At the deadline your cheapest
        components are mortgaged automatically.
      </p>
      <Countdown deadline={debt.deadline} now={now} total={60} />
    </div>
  );
}

import { useEffect, useRef } from 'react';
import { CHANCE_DECK, PASS_START_BONUS, componentAt, upgradeTierName } from '@tm/shared';
import type { GameEvent } from '@tm/shared';
import type { ClientView } from '../useGame.js';
import { teamColour, teamInitials } from './Board.js';
import { cardLabel, nameOf } from './Panels.js';

/** Turns engine events into one plain sentence each. */
export function describeEvent(event: GameEvent, view: ClientView): string | null {
  const who = (id: string): string => nameOf(view, id);
  switch (event.type) {
    case 'TURN_STARTED': return `${who(event.teamId)} starts turn, round ${event.round}.`;
    case 'DICE_ROLLED': return `${who(event.teamId)} rolled ${event.dice[0]} and ${event.dice[1]}${event.rerolled ? ' after a re-roll' : ''}.`;
    case 'MOVED': return event.passedStart ? `${who(event.teamId)} passed Start and collected ${PASS_START_BONUS} coins.` : null;
    case 'BOUGHT': return `${who(event.teamId)} bought ${componentAt(event.index)?.name} for ${event.price} coins.`;
    case 'AUCTION_STARTED': return `${componentAt(event.index)?.name} goes to auction from ${event.openingBid} coins.`;
    case 'BID_PLACED': return `${who(event.teamId)} bid ${event.amount} coins.`;
    case 'AUCTION_WON': return `${who(event.teamId)} won ${componentAt(event.index)?.name} for ${event.amount} coins.`;
    case 'AUCTION_PASSED': return `${componentAt(event.index)?.name} found no buyer.`;
    case 'BUY_SKIPPED': return `${who(event.teamId)} could not afford ${componentAt(event.index)?.name} and ended the turn.`;
    case 'RENT_PAID': return `${who(event.teamId)} paid ${event.amount} coins rent to ${who(event.creditorId)}.`;
    case 'SHIELD_USED': return `${who(event.teamId)} used a Shield.`;
    case 'DUEL_RESULT': return `${who(event.teamId)} ${event.won ? 'won' : 'lost'} the duel.`;
    case 'MORTGAGED': return `${who(event.teamId)} mortgaged ${componentAt(event.index)?.name} for ${event.received} coins.`;
    case 'REDEEMED': return `${who(event.teamId)} redeemed ${componentAt(event.index)?.name}.`;
    case 'UPGRADED':
      return `${who(event.teamId)} upgraded ${componentAt(event.index)?.name} to ${upgradeTierName(event.level)} for ${event.cost} coins.`;
    case 'DOWNGRADED':
      return event.forced
        ? `${who(event.teamId)}'s ${componentAt(event.index)?.name} was sold back to ${upgradeTierName(event.level)} to cover a debt (+${event.refund} coins).`
        : `${who(event.teamId)} sold ${componentAt(event.index)?.name} back to ${upgradeTierName(event.level)} for ${event.refund} coins.`;
    case 'UPGRADE_MODE_SET':
      return `Component upgrades are ${event.enabled ? 'on' : 'off'} for this room.`;
    case 'CARD_DRAWN': return `${who(event.teamId)} drew a ${cardLabel(event.card)} card.`;
    case 'CARD_USED': return `${who(event.teamId)} used ${cardLabel(event.card)}.`;
    case 'DOUBLE_RENT_ARMED': return `${who(event.teamId)} armed Double Rent.`;
    case 'CHANCE_DRAWN': {
      const card = CHANCE_DECK.find((c) => c.id === event.cardId);
      return card ? `${who(event.teamId)} drew ${card.label}: ${card.text}` : `${who(event.teamId)} drew a Chance card.`;
    }
    case 'RATE_LIMITED': return `${who(event.teamId)} is rate limited for ${event.turns} turns.`;
    case 'RENT_WAIVED': return `${who(event.teamId)} has bankruptcy protection: no rent to ${who(event.creditorId)} for ${componentAt(event.index)?.name}.`;
    case 'RATE_LIMIT_BLOCKED': return `${who(event.teamId)} is rate limited, so ${componentAt(event.index)?.name} goes to auction.`;
    case 'COMPONENT_RETIRED': return `${componentAt(event.index)?.name} reached its max holder limit and is off the market.`;
    case 'MAX_COMPONENT_HOLDERS_SET':
      return event.maxHolders === null
        ? 'Max component holders reset to default (n - 2).'
        : `Max component holders set to ${event.maxHolders}.`;
    case 'EDGE_PINS_INSIDE_SET':
      return event.enabled
        ? 'Edge player pins moved inside the board perimeter.'
        : 'Edge player pins moved onto the tiles.';
    case 'PROMPT_INJECTION': return `${who(event.attackerId)} launches a prompt injection at ${who(event.teamId)}.`;
    case 'OPEN_SOURCE_PAID': return `${who(event.teamId)} earned ${event.amount} coins from open source (${event.sides} sides).`;
    case 'PREMIUM_PLAN_PAID': return `${who(event.teamId)} collected ${event.total} coins in subscriptions.`;
    case 'QUEST_POSTED': return `New side quest: ${event.text} (${event.reward} coins).`;
    case 'QUEST_CLAIMED': return `${who(event.teamId)} claims a side quest.`;
    case 'QUEST_COMPLETED': return `${who(event.teamId)} completed a side quest for ${event.reward} coins.`;
    case 'ROOM_RESET': return `The room was reset for game ${event.gameNumber}.`;
    case 'TWIST_RECEIVED': return `${who(event.teamId)} received a Client Twist.`;
    case 'MISSION_ASSIGNED': return `${who(event.teamId)} received a Secret Mission.`;
    case 'MYSTERY_RESULT': return `${who(event.teamId)}: ${event.detail}`;
    case 'CASH_CHANGED':
      return event.reason === 'tax_audit'
        ? `${who(event.teamId)} paid ${Math.abs(event.delta)} coins for Tax Audit.`
        : null;
    case 'GLITCH_JUMP': return `${who(event.teamId)} was thrown to another tile by a Server Glitch.`;
    case 'HACKATHON_STARTED': return 'Hackathon: every team has two minutes.';
    case 'HACKATHON_WON': return `${who(event.teamId)} won the hackathon and 200 coins.`;
    case 'DEBT_OPENED': return `${who(event.teamId)} owes ${event.amount} coins and has 60 seconds.`;
    case 'DEBT_SETTLED': return event.shortfall > 0 ? `${who(event.teamId)} paid ${event.paid} coins and fell ${event.shortfall} coins short.` : `${who(event.teamId)} settled a debt of ${event.paid} coins.`;
    case 'BANKRUPT': return `${who(event.teamId)} is bankrupt, but keeps playing.`;
    case 'TRADE_ACCEPTED': return 'A trade went through.';
    case 'TRADE_CANCELLED': return `A trade was cancelled: ${event.reason}.`;
    case 'TRADE_EXPIRED': return 'A trade offer expired.';
    case 'MARKET_SHIFTED': return `Market shift: ${event.high} rent doubles, ${event.low} rent halves.`;
    case 'ROUND_STARTED': return `Round ${event.round} begins.`;
    case 'PLAY_ENDED': return 'PLAY has ended. Net worth is frozen.';
    case 'TEAM_REMOVED': return `${who(event.teamId)} was removed by the host.`;
    default: return null;
  }
}

export function EventLog({ log, view }: { log: GameEvent[]; view: ClientView }): JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  const entries = log
    .map((event) => {
      const text = describeEvent(event, view);
      if (!text) return null;
      const teamId = 'teamId' in event ? event.teamId : undefined;
      return { text, teamId };
    })
    .filter((entry): entry is { text: string; teamId: string | undefined } => entry !== null)
    .slice(-12)
    .reverse();

  useEffect(() => {
    if (ref.current) {
      ref.current.scrollTop = 0;
    }
  }, [entries.length]);

  return (
    <div className="log" ref={ref} aria-live="polite">
      {entries.length === 0 ? (
        <span className="muted">Game events will appear here.</span>
      ) : (
        entries.map((entry, i) => {
          const team = entry.teamId ? view.teams.find((t) => t.id === entry.teamId) : undefined;
          return (
            <div key={`${i}-${entry.text}`} className={`log-row${i === 0 ? ' log-latest' : ''}`}>
              {team && (
                <span
                  className="log-badge"
                  style={{ background: teamColour(team.order, team.id) }}
                >
                  {teamInitials(team.name)}
                </span>
              )}
              <span>{entry.text}</span>
            </div>
          );
        })
      )}
    </div>
  );
}

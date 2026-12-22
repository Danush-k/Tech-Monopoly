import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { CHANCE_DECK, componentAt } from '@tm/shared';
import type { GameEvent } from '@tm/shared';
import type { ClientView } from '../useGame.js';
import { Board, teamColour, teamInitials } from './Board.js';
import { Coins } from './CoinIcon.js';
import { EventLog } from './EventLog.js';
import { nameOf } from './Panels.js';
import { ProjectorQuests } from './SideQuests.js';
import { ChangeRequestCard } from './ChangeRequestCard.js';
import { capitalise, roundLabel } from '../rounds.js';

const Dice = lazy(() => import('./Dice.js').then((m) => ({ default: m.Dice })));
const Results = lazy(() => import('./Results.js').then((m) => ({ default: m.Results })));

/** How long a big-moment pop-up stays on the projector. */
const MOMENT_MS = 4500;

interface Moment {
  key: number;
  kicker: string;
  title: string;
  detail?: string;
  teamId?: string;
  tone: 'good' | 'bad' | 'neutral' | 'ai';
}

/** The events worth stopping the room for, as a headline. */
function momentFor(event: GameEvent, view: ClientView): Omit<Moment, 'key'> | null {
  const who = (id: string): string => nameOf(view, id);
  switch (event.type) {
    case 'PLAY_STARTED':
      return { kicker: 'Let’s go', title: 'The game has started', detail: `First up: ${who(event.order[0] ?? '')}`, tone: 'neutral' };
    case 'AUCTION_WON':
      return {
        kicker: 'Sold',
        title: `${who(event.teamId)} wins ${componentAt(event.index)?.name ?? 'the auction'}`,
        detail: `for ${event.amount} coins`,
        teamId: event.teamId,
        tone: 'good',
      };
    case 'HACKATHON_WON':
      return { kicker: 'Hackathon', title: `${who(event.teamId)} wins the hackathon`, detail: `+${event.amount} coins`, teamId: event.teamId, tone: 'good' };
    case 'BANKRUPT':
      return { kicker: 'Bankrupt', title: `${who(event.teamId)} has run out of money`, detail: 'They keep playing', teamId: event.teamId, tone: 'bad' };
    case 'MARKET_SHIFTED':
      return { kicker: 'Market shift', title: `${event.high} rent doubles`, detail: `${event.low} rent halves`, tone: 'neutral' };
    case 'CHANCE_DRAWN': {
      const card = CHANCE_DECK.find((c) => c.id === event.cardId);
      if (!card) return null;
      return {
        kicker: card.ai ? `AI card · ${who(event.teamId)}` : `Chance · ${who(event.teamId)}`,
        title: card.label,
        detail: card.text,
        teamId: event.teamId,
        tone: card.ai ? 'ai' : card.amount < 0 ? 'bad' : 'good',
      };
    }
    case 'PROMPT_INJECTION':
      return {
        kicker: 'Prompt injection',
        title: `${who(event.attackerId)} attacks ${who(event.teamId)}`,
        detail: 'One security question to defend',
        teamId: event.teamId,
        tone: 'ai',
      };
    case 'QUEST_POSTED':
      return { kicker: 'New side quest', title: event.text, detail: `${event.reward} coins to the first team that does it`, tone: 'neutral' };
    case 'QUEST_COMPLETED':
      return { kicker: 'Side quest done', title: `${who(event.teamId)} completes it`, detail: `+${event.reward} coins`, teamId: event.teamId, tone: 'good' };
    case 'DUEL_RESULT':
      return event.won
        ? { kicker: 'Duel', title: `${who(event.teamId)} wins the duel`, detail: 'No rent to pay', teamId: event.teamId, tone: 'good' }
        : null;
    case 'PLAY_ENDED':
      return { kicker: 'Time', title: 'The board game is over', detail: 'Net worth is frozen', tone: 'neutral' };
    case 'ROOM_RESET':
      return { kicker: 'New game', title: `Game ${event.gameNumber}`, detail: 'The room has been reset', tone: 'neutral' };
    default:
      return null;
  }
}

/** Shows each big moment in turn, one at a time. */
function useMoments(log: GameEvent[], view: ClientView): Moment | null {
  const [queue, setQueue] = useState<Moment[]>([]);
  const seen = useRef(log.length);
  const counter = useRef(0);

  useEffect(() => {
    if (log.length < seen.current) seen.current = 0;
    const fresh = log.slice(seen.current);
    seen.current = log.length;
    const moments = fresh
      .map((event) => momentFor(event, view))
      .filter((m): m is Omit<Moment, 'key'> => m !== null)
      .map((m) => ({ ...m, key: ++counter.current }));
    // Never let a burst of events pile up a long backlog on the screen.
    if (moments.length > 0) setQueue((q) => [...q, ...moments].slice(-3));
  }, [log, view]);

  const current = queue[0] ?? null;
  useEffect(() => {
    if (!current) return;
    const id = setTimeout(() => setQueue((q) => q.slice(1)), MOMENT_MS);
    return () => clearTimeout(id);
  }, [current]);

  return current;
}

export function Projector({
  view,
  log,
  now,
  onSignOut,
}: {
  view: ClientView;
  log: GameEvent[];
  now: number;
  onSignOut: () => void;
}): JSX.Element {
  const moment = useMoments(log, view);
  const turn = view.turn;
  const practice = view.room.settings.practice === true;
  const showResults = view.room.stage === 'DEMO' || view.room.stage === 'RESULTS';

  const netWorth = new Map(view.standings.map((row) => [row.teamId, row.netWorth]));
  const owned = new Map<string, number>();
  for (const p of Object.values(view.properties)) {
    if (p.ownerId) owned.set(p.ownerId, (owned.get(p.ownerId) ?? 0) + 1);
  }
  const leaderboard = view.teams
    .filter((t) => t.status !== 'removed')
    .map((t) => ({ team: t, worth: view.netWorthFrozen?.[t.id] ?? netWorth.get(t.id) ?? t.cash }))
    .sort((a, b) => b.worth - a.worth);

  const toggleFullscreen = (): void => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  };

  return (
    <div className="projector">
      <header className="proj-header">
        <div className="proj-brand">
          TECH <em>MONOPOLY</em>
        </div>
        <div className="proj-status">
          <span className="proj-pill">{view.room.name}</span>
          {practice && <span className="proj-pill practice">Practice game</span>}
          {view.room.settings.upgrades && <span className="proj-pill upgrades">Upgrades</span>}
          <span className="proj-pill stage">{view.room.stage}</span>
          {turn && <span className="proj-pill">{capitalise(roundLabel(turn.round, view, now))}</span>}
          {view.room.paused && <span className="proj-pill paused">Paused</span>}
        </div>
        <div className="proj-tools">
          <button type="button" onClick={toggleFullscreen} title="Full screen (or press F11)">⛶ Full screen</button>
          <button type="button" onClick={onSignOut}>Sign out</button>
        </div>
      </header>

      <div className="proj-main">
        {showResults ? (
          <div className="proj-results">
            <Suspense fallback={<div className="panel muted">Loading results…</div>}>
              <Results view={view} />
            </Suspense>
          </div>
        ) : (
          <Board view={view} onSelectTile={() => undefined}>
            <div className="centre-brand">
              <div className="centre-title">
                TECH <em>MONOPOLY</em>
              </div>
              <div className="centre-sub">CAMPUS EVENT HUB</div>
            </div>
            <Suspense fallback={<div className="dice-stage-placeholder" aria-hidden="true" />}>
              <Dice
                dice={turn?.dice ?? [1, 6]}
                {...(turn ? { rollKey: `${turn.round}-${turn.teamId}-${turn.dice?.[0] ?? 0}-${turn.dice?.[1] ?? 0}` } : {})}
              />
            </Suspense>
            {turn ? (
              <TurnCard view={view} now={now} />
            ) : view.room.stage === 'CHANGE' && view.room.changeRequest ? (
              <ChangeRequestCard view={view} projector />
            ) : (
              <div className="proj-waiting">
                {view.room.stage === 'LOBBY'
                  ? `${view.teams.filter((t) => t.status !== 'removed').length} teams ready. Waiting for the host to start.`
                  : `Stage: ${view.room.stage}`}
              </div>
            )}
            {view.auction && (
              <div className="proj-banner">
                Auction: <strong>{componentAt(view.auction.index)?.name}</strong>{' '}
                {view.auction.highestBidderId ? (
                  <>
                    <Coins value={view.auction.highestBid} size={18} /> by {nameOf(view, view.auction.highestBidderId)}
                  </>
                ) : (
                  <>opens at <Coins value={view.auction.openingBid} size={18} /></>
                )}
                <span className="proj-seconds">{secondsLeft(view.auction.deadline, now)}s</span>
              </div>
            )}
            {view.hackathon && (
              <div className="proj-banner hackathon">
                Hackathon! Every team answers on their device.{' '}
                {view.hackathon.attempted.length} of {leaderboard.length} have tried
                <span className="proj-seconds">{secondsLeft(view.hackathon.deadline, now)}s</span>
              </div>
            )}
          </Board>
        )}

        <aside className="proj-side">
          <div className="proj-card">
            <div className="proj-card-title">{view.netWorthFrozen ? 'Final net worth' : 'Net worth'}</div>
            {leaderboard.map(({ team, worth }, i) => (
              <div
                key={team.id}
                className={`proj-team${turn?.teamId === team.id ? ' on-turn' : ''}${team.status === 'bankrupt' ? ' bankrupt' : ''}`}
              >
                <span className="proj-rank">{i + 1}</span>
                <span className="team-badge proj-badge" style={{ background: teamColour(team.order, team.id, team.colour) }}>
                  {teamInitials(team.name)}
                </span>
                <span className="proj-team-name">
                  {team.name}
                  <span className="proj-team-meta">
                    <Coins value={team.cash} size={12} /> cash · {owned.get(team.id) ?? 0} components
                    {team.rateLimitTurns > 0 && ' · rate limited'}
                    {!team.connected && ' · offline'}
                  </span>
                </span>
                <span className="proj-worth"><Coins value={worth} size={18} /></span>
              </div>
            ))}
          </div>
          <ProjectorQuests view={view} />
          <div className="proj-card proj-log">
            <div className="proj-card-title">What just happened</div>
            <EventLog log={log} view={view} />
          </div>
        </aside>
      </div>

      {moment && (
        <div className={`proj-moment tone-${moment.tone}`} key={moment.key} role="status" aria-live="polite">
          <div className="proj-moment-kicker">{moment.kicker}</div>
          <div className="proj-moment-title">{moment.title}</div>
          {moment.detail && <div className="proj-moment-detail">{moment.detail}</div>}
        </div>
      )}
    </div>
  );
}

function secondsLeft(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

function TurnCard({ view, now }: { view: ClientView; now: number }): JSX.Element | null {
  const turn = view.turn;
  if (!turn) return null;
  const team = view.teams.find((t) => t.id === turn.teamId);
  const colour = team ? teamColour(team.order, team.id, team.colour) : 'var(--accent)';
  return (
    <div className="proj-turn" style={{ borderColor: colour }}>
      {team && (
        <span className="team-badge proj-badge" style={{ background: colour }}>
          {teamInitials(team.name)}
        </span>
      )}
      <div>
        <div className="proj-turn-name">{nameOf(view, turn.teamId)}</div>
        <div className="proj-turn-phase">{phaseText(turn.phase, turn.resolveKind)}</div>
      </div>
      <div className="proj-turn-clock">{view.room.paused ? '❚❚' : `${secondsLeft(turn.deadline, now)}s`}</div>
    </div>
  );
}

function phaseText(phase: string, resolveKind: string | null): string {
  if (phase === 'RESOLVE') {
    switch (resolveKind) {
      case 'buy_question': return 'answering a question to buy';
      case 'buy_or_pass': return 'deciding whether to buy';
      case 'auction': return 'auction running';
      case 'rent_choice': return 'paying rent or duelling';
      case 'duel_question': return 'in a duel';
      case 'penalty_question': return 'defending with a question';
      case 'mystery_choice': return 'deciding on a mystery';
      case 'hackathon': return 'hackathon running';
      default: return 'resolving the tile';
    }
  }
  switch (phase) {
    case 'ROLL': return 'rolling the dice';
    case 'REROLL_PROMPT': return 'deciding on a re-roll';
    case 'CARD_DISCARD': return 'discarding a card';
    case 'TURN_END': return 'wrapping up the turn';
    default: return phase.toLowerCase();
  }
}

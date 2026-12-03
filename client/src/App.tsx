import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { MAX_ROUNDS, MIN_TEAMS_TO_START, PHASE_SECONDS, PRE_PLAY_STAGES, TURN_BUDGET_SECONDS, componentAt } from '@tm/shared';
import {
  APPEARANCE_PALETTE,
  Board,
  getSavedAppearance,
  saveAppearance,
  teamColour,
  teamInitials,
} from './components/Board.js';
import { describeEvent, EventLog } from './components/EventLog.js';
import { playPurchase, playRentPaid, playTurnStart } from './sound.js';
import { Join } from './components/Join.js';
import { ActiveModal, Countdown, DebtBanner } from './components/Modals.js';
import { Coins } from './components/CoinIcon.js';
import { LeftPanel, RightPanel, nameOf } from './components/Panels.js';
import { TradeComposer, TradeInbox } from './components/Trade.js';

const Dice = lazy(() => import('./components/Dice.js').then((m) => ({ default: m.Dice })));
const BuildScreen = lazy(() => import('./components/BuildScreen.js').then((m) => ({ default: m.BuildScreen })));
const HostScreen = lazy(() => import('./components/HostScreen.js').then((m) => ({ default: m.HostScreen })));
const JudgeScreen = lazy(() => import('./components/JudgeScreen.js').then((m) => ({ default: m.JudgeScreen })));
const Results = lazy(() => import('./components/Results.js').then((m) => ({ default: m.Results })));
const Projector = lazy(() => import('./components/Projector.js').then((m) => ({ default: m.Projector })));
import { send } from './socket.js';
import { applyBgTheme, getSavedBgTheme } from './themes.js';
import { useGame, useTicker } from './useGame.js';

export function App(): JSX.Element {
  const { session, view, log, connected, error, signIn, signOut, serverNow } = useGame();
  useTicker(250);
  const now = serverNow();

  useEffect(() => {
    applyBgTheme(getSavedBgTheme());
  }, []);

  // Sync server-authoritative team colors into local cache so every client sees updates.
  useEffect(() => {
    if (!view) return;
    for (const t of view.teams) {
      if (t.colour) saveAppearance(t.id, t.colour);
    }
    if (session?.teamId) {
      const mine = view.teams.find((t) => t.id === session.teamId);
      if (mine?.colour) {
        setMyColour(mine.colour);
        setColourConfirmed(true);
      } else if (mine && !mine.colour) {
        try {
          if (localStorage.getItem(`tm.colourConfirmed.${session.roomId}.${session.teamId}`) !== '1') {
            setColourConfirmed(false);
          }
        } catch {
          setColourConfirmed(false);
        }
      }
    }
  }, [view, session?.roomId, session?.teamId]);

  const [tab, setTab] = useState<'game' | 'build' | 'judge' | 'host' | 'results'>('game');
  const [selectedTile, setSelectedTile] = useState<number | null>(null);
  const [showComposer, setShowComposer] = useState(false);
  const [counterThreadId, setCounterThreadId] = useState<string | undefined>(undefined);
  const [showInbox, setShowInbox] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [myColour, setMyColour] = useState<string | null>(() =>
    session?.teamId ? getSavedAppearance(session.teamId) : null,
  );
  const [colourConfirmed, setColourConfirmed] = useState<boolean>(() => {
    if (!session?.teamId) return true;
    try {
      return localStorage.getItem(`tm.colourConfirmed.${session.roomId}.${session.teamId}`) === '1';
    } catch {
      return false;
    }
  });
  const [toast, setToast] = useState<string | null>(null);
  const seenLogRef = useRef(0);

  const [rollSeq, setRollSeq] = useState(0);
  const [diceRolling, setDiceRolling] = useState(false);
  const [tokenMoving, setTokenMoving] = useState(false);
  const interactionBlocked = diceRolling || tokenMoving;
  const [enteringGame, setEnteringGame] = useState(false);
  const hadSessionRef = useRef(Boolean(session));
  const [tipIndex] = useState(() => Math.floor(Math.random() * GAME_TIPS.length));

  useEffect(() => {
    if (!hadSessionRef.current && session) {
      setEnteringGame(true);
      const id = setTimeout(() => setEnteringGame(false), 750);
      hadSessionRef.current = true;
      return () => clearTimeout(id);
    }
    if (!session) {
      hadSessionRef.current = false;
      setEnteringGame(false);
    }
  }, [session]);

  useEffect(() => {
    if (rollSeq === 0) return;
    setDiceRolling(true);
    const id = setTimeout(() => setDiceRolling(false), 700);
    return () => clearTimeout(id);
  }, [rollSeq]);

  useEffect(() => {
    if (!view || log.length <= seenLogRef.current) {
      seenLogRef.current = log.length;
      return;
    }
    const fresh = log.slice(seenLogRef.current);
    seenLogRef.current = log.length;
    if (fresh.some((e) => e.type === 'DICE_ROLLED')) {
      setRollSeq((n) => n + 1);
    }
    const important = fresh.find((e) =>
      [
        'TURN_STARTED', 'BOUGHT', 'RENT_PAID', 'TRADE_ACCEPTED', 'BANKRUPT', 'HACKATHON_WON',
        'CHANCE_DRAWN', 'QUEST_POSTED', 'QUEST_COMPLETED', 'ROOM_RESET',
      ].includes(e.type),
    );
    if (!important) return;
    if (important.type === 'BOUGHT' || important.type === 'TRADE_ACCEPTED') {
      playPurchase();
    } else if (important.type === 'RENT_PAID') {
      playRentPaid();
    } else if (important.type === 'TURN_STARTED') {
      playTurnStart();
    }
    const msg =
      important.type === 'TURN_STARTED'
        ? `${nameOf(view, important.teamId).toUpperCase()}'S TURN`
        : describeEvent(important, view);
    if (!msg) return;
    setToast(msg);
    const id = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(id);
  }, [log, view]);

  const isPaused = view?.room.paused ?? false;
  useEffect(() => {
    if (isPaused) {
      setPausedAt((prev) => prev ?? serverNow());
    } else {
      setPausedAt(null);
    }
  }, [isPaused, serverNow]);

  const effectiveNow = isPaused && pausedAt !== null ? pausedAt : now;

  // Escape closes whatever is open on top.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      setSelectedTile(null);
      setShowComposer(false);
      setShowInbox(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const me = view?.me ?? null;
  const turn = view?.turn ?? null;
  const myTurn = Boolean(me && turn?.teamId === me.id);
  const canRoll = Boolean(myTurn && turn?.phase === 'ROLL' && !view?.room.paused);
  const canRollAgain = Boolean(
    myTurn &&
      turn?.phase === 'TURN_END' &&
      turn.dice &&
      turn.dice[0] === turn.dice[1] &&
      !turn.bonusRollUsed &&
      !view?.room.paused,
  );
  const canBuyInline = Boolean(
    myTurn &&
      turn?.phase === 'RESOLVE' &&
      turn.resolveKind === 'buy_or_pass' &&
      turn.resolveIndex !== null &&
      !view?.room.paused,
  );
  const canEndTurn = Boolean(myTurn && turn?.phase === 'TURN_END');

  const runAction = useCallback(async (command: Parameters<typeof send>[0]): Promise<void> => {
    setActionBusy(true);
    setActionError(null);
    const ack = await send(command);
    setActionBusy(false);
    if (!ack.ok && ack.error?.message) {
      setActionError(ack.error.message);
    }
  }, []);

  // Spacebar rolls dice or ends turn when no modal or input is focused.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.code !== 'Space') return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      if (selectedTile !== null || showComposer || showInbox) return;
      if (!me) return;
      if ((canRoll || canRollAgain) && !actionBusy) {
        event.preventDefault();
        void runAction({ type: 'ROLL', teamId: me.id });
      } else if (canEndTurn && !actionBusy) {
        event.preventDefault();
        void runAction({ type: 'END_TURN', teamId: me.id });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canRoll, canRollAgain, canEndTurn, actionBusy, me, selectedTile, showComposer, showInbox, runAction]);

  const handleSelectTile = useCallback(
    (index: number) => setSelectedTile((prev) => (prev === index ? null : index)),
    [],
  );

  if (!session) return <Join onSignIn={signIn} error={error} />;

  if (!view || enteringGame) {
    return (
      <LoadingScreen
        title={connected ? 'Loading game...' : 'Reconnecting...'}
        tip={GAME_TIPS[tipIndex] ?? GAME_TIPS[0]!}
        onSignOut={signOut}
      />
    );
  }

  const role = session.role;

  // A spectator screen is the room's projector: its own full-screen layout.
  if (role === 'spectator') {
    return (
      <Suspense fallback={<div className="panel muted">Loading projector view...</div>}>
        <Projector view={view} log={log} now={effectiveNow} onSignOut={signOut} />
      </Suspense>
    );
  }

  const tabs: { id: typeof tab; label: string }[] = [
    { id: 'game', label: 'Game' },
    ...(role === 'team' ? [{ id: 'build' as const, label: 'Build' }] : []),
    ...(role === 'judge' ? [{ id: 'judge' as const, label: 'Judge' }] : []),
    ...(role === 'host' || role === 'organiser' ? [{ id: 'host' as const, label: 'Host' }] : []),
    { id: 'results', label: 'Results' },
  ];

  if (tab === 'judge' || tab === 'host' || tab === 'results') {
    return (
      <div style={{ padding: 12, height: '100%', overflowY: 'auto' }}>
        <Tabs tabs={tabs} current={tab} onChange={setTab} onSignOut={signOut} />
        <Suspense fallback={<div className="panel muted">Loading view...</div>}>
          {tab === 'judge' && <JudgeScreen view={view} judgeId={session.userId ?? 'judge'} />}
          {tab === 'host' && <HostScreen view={view} role={role} onSignOut={signOut} />}
          {tab === 'results' && <Results view={view} />}
        </Suspense>
      </div>
    );
  }

  return (
    <>
      {role === 'team' && (
        <div style={{ display: tab === 'build' ? 'block' : 'none', padding: 12, height: '100%', overflowY: 'auto' }}>
          <Tabs tabs={tabs} current={tab} onChange={setTab} onSignOut={signOut} />
          <Suspense fallback={<div className="panel muted">Loading build view...</div>}>
            <BuildScreen view={view} />
          </Suspense>
        </div>
      )}
      <div className="app" style={{ display: tab === 'game' ? undefined : 'none' }}>
      <LeftPanel view={view} onOpenTrades={() => setShowInbox(true)} />

      <Board
        view={view}
        selectedTile={selectedTile}
        onSelectTile={handleSelectTile}
        onCloseTile={() => setSelectedTile(null)}
        onMovingChange={setTokenMoving}
        selectedColour={myColour}
      >
        <div className="centre-topbar">
          <Tabs tabs={tabs} current={tab} onChange={setTab} onSignOut={signOut} />
          <div className="row" style={{ gap: 6 }}>
            <span className="role-pill">
              {me ? `Playing as ${nameOf(view, me.id)}` : `Viewing as ${role}`}
            </span>
            {!me && (
              <button
                type="button"
                className="host-signout-btn"
                onClick={signOut}
              >
                Sign out
              </button>
            )}
          </div>
        </div>
        {!connected && (
          <div className="reconnect-banner" role="status" aria-live="polite">
            Connection lost &mdash; reconnecting to room&hellip;
          </div>
        )}
        {toast && (
          <div className="game-toast" role="status" aria-live="polite">
            {toast}
          </div>
        )}
        {view.room.paused && (
          <div className="turn-banner" style={{ borderColor: 'var(--danger)' }}>
            Paused by the host &mdash; every timer is frozen
          </div>
        )}

        {view.auction && (!me || me.id === view.auction.excludedTeamId) && (
          <div className="auction-banner">
            <strong>Auction: {componentAt(view.auction.index)?.name}</strong>
            {' · '}
            {view.auction.highestBidderId
              ? <><Coins value={view.auction.highestBid} size={12} /> by {nameOf(view, view.auction.highestBidderId)}</>
              : <>Opening bid <Coins value={view.auction.openingBid} size={12} /></>}
          </div>
        )}

        <div className="centre-brand">
          <div className="centre-title">
            TECH <em>MONOPOLY</em>
          </div>
          <div className="centre-sub">CAMPUS EVENT HUB</div>
        </div>
        {turn ? (
          <>
            <Suspense fallback={<div className="dice-stage-placeholder" aria-hidden="true" />}>
              <Dice
                dice={turn.dice}
                rollKey={`${turn.round}-${turn.teamId}-${turn.bonusRollUsed ? 1 : 0}-${rollSeq}-${turn.dice?.[0] ?? 0}-${turn.dice?.[1] ?? 0}`}
                isMine={myTurn}
              />
            </Suspense>
            {(() => {
              const s = Math.max(0, Math.ceil((turn.deadline - effectiveNow) / 1000));
              const mins = Math.floor(s / 60);
              const secs = String(s % 60).padStart(2, '0');
              const total = budgetFor(turn.phase, view.room.settings.turnLimitSeconds);
              const fraction = total > 0 ? Math.min(1, Math.max(0, (turn.deadline - effectiveNow) / (total * 1000))) : 0;
              const active = view.teams.find((t) => t.id === turn.teamId);
              const activeColour = active ? teamColour(active.order, active.id) : 'var(--accent)';
              return (
                <div className="turn-card-wrap">
                  <div
                    className={`turn-card${myTurn ? ' mine' : ''}`}
                    style={{ borderColor: activeColour }}
                  >
                    <div className="row" aria-live="polite">
                      <span className="row" style={{ gap: 8 }}>
                        {active && (
                          <span
                            className="team-badge"
                            style={{ background: activeColour }}
                          >
                            {teamInitials(active.name)}
                          </span>
                        )}
                        <strong>{nameOf(view, turn.teamId)} is {phaseLabel(turn.phase)}...</strong>
                      </span>
                      <span className="countdown">{mins}:{secs}</span>
                    </div>
                    <div className="bar" style={{ marginTop: 8 }} aria-hidden="true">
                      <div style={{ width: `${fraction * 100}%` }} />
                    </div>
                    <div className="muted" style={{ fontSize: 11, marginTop: 5 }}>
                      Round {turn.round} of {view.room.settings.maxRounds ?? MAX_ROUNDS}
                      {view.room.settings.practice && ' · practice game'}
                    </div>
                  </div>
                </div>
              );
            })()}
            <div className="centre-actions">
              {canRoll && (
                <button
                  type="button"
                  className="primary cta-btn"
                  disabled={actionBusy}
                  onClick={() => void runAction({ type: 'ROLL', teamId: me!.id })}
                >
                  {actionBusy ? 'Rolling...' : '🎲 Roll dice'}
                </button>
              )}
              {canRollAgain && (
                <button
                  type="button"
                  className="roll-again-btn cta-btn"
                  disabled={actionBusy}
                  onClick={() => void runAction({ type: 'ROLL', teamId: me!.id })}
                >
                  {actionBusy ? 'Rolling...' : '🎲 Roll again'}
                </button>
              )}
              {!interactionBlocked && canBuyInline && (() => {
                const comp = turn.resolveIndex !== null ? componentAt(turn.resolveIndex) : null;
                const myCash = view.teams.find((t) => t.id === me?.id)?.cash ?? 0;
                if (!comp) return null;
                return (
                  <>
                    <button
                      type="button"
                      className="buy-btn cta-btn"
                      disabled={actionBusy || myCash < comp.price}
                      onClick={() => void runAction({ type: 'BUY', teamId: me!.id })}
                    >
                      Buy for <Coins value={comp.price} size={13} />
                    </button>
                    <button
                      type="button"
                      className="cta-btn"
                      disabled={actionBusy}
                      onClick={() => void runAction({ type: 'PASS_BUY', teamId: me!.id })}
                    >
                      Pass
                    </button>
                  </>
                );
              })()}
              {!interactionBlocked && canEndTurn && (
                <button
                  type="button"
                  className="cta-btn"
                  disabled={actionBusy}
                  onClick={() => void runAction({ type: 'END_TURN', teamId: me!.id })}
                >
                  End turn
                </button>
              )}
            </div>
            {!interactionBlocked && myTurn && turn.phase === 'TURN_END' && turn.dice && (() => {
              const myTeam = view.teams.find((t) => t.id === me?.id);
              const landedComp = myTeam ? componentAt(myTeam.position) : undefined;
              const landedProp = landedComp ? view.properties[landedComp.index] : undefined;
              if (!landedComp || landedProp?.ownerId !== me?.id) return null;
              return (
                <div className="own-property-banner" role="status">
                  <span className="own-prop-badge">YOU OWN THIS PROPERTY</span>
                  <div className="own-prop-title">
                    <span>{landedComp.emoji}</span>
                    <strong>{landedComp.name}</strong>
                    <span className={`pill pill-${landedComp.side}`}>{landedComp.side}</span>
                  </div>
                  <span className="muted" style={{ fontSize: 11 }}>No rent charged &middot; Rent value <Coins value={landedComp.rent} size={11} /></span>
                </div>
              );
            })()}
            {actionError && (
              <p className="muted" role="alert" style={{ color: 'var(--danger)', margin: 0 }}>
                {actionError}
              </p>
            )}
          </>
        ) : (
          <>
            <Suspense fallback={<div className="dice-stage-placeholder" aria-hidden="true" />}>
              <Dice dice={[1, 6]} />
            </Suspense>
            {(role === 'host' || role === 'organiser') &&
              view.room.playStartedAt === null &&
              (PRE_PLAY_STAGES as readonly string[]).includes(view.room.stage) && (
              <button
                type="button"
                className="primary"
                disabled={
                  actionBusy || view.teams.filter((t) => t.status !== 'removed').length < MIN_TEAMS_TO_START
                }
                onClick={() => void runAction({ type: 'START_PLAY' })}
              >
                {actionBusy ? 'Starting...' : '▶ Start Game'}
              </button>
            )}
            <div className="turn-banner">
              {view.room.stage === 'LOBBY' ? 'Waiting for the host to start' : `Stage: ${view.room.stage}`}
            </div>
            {me && view.room.stage === 'PLANNING' && (
              <p className="muted" style={{ textAlign: 'center' }}>
                {view.me?.productPlan
                  ? 'Product plan sent. You can still edit it in the Build tab.'
                  : 'Write your team’s product plan in the Build tab before play starts.'}
              </p>
            )}
            {me && view.room.stage === 'LOBBY' && !colourConfirmed && (() => {
              const takenColours = new Set(
                view.teams
                  .filter((t) => t.id !== me.id && t.status !== 'removed')
                  .map((t) => teamColour(t.order, t.id)),
              );
              const activeTeam = view.teams.find((t) => t.id === me.id);
              const current = myColour ?? (activeTeam ? teamColour(activeTeam.order, me.id) : APPEARANCE_PALETTE[0]);
              const isTaken = takenColours.has(current);
              return (
                <div className="appearance-box">
                  <span className="muted">Choose your unique player color:</span>
                  <div className="appearance-grid">
                    {APPEARANCE_PALETTE.map((colour) => {
                      const usedByOther = takenColours.has(colour);
                      return (
                        <button
                          key={colour}
                          type="button"
                          disabled={usedByOther}
                          title={usedByOther ? 'Already chosen by another team' : 'Select this color'}
                          aria-label={usedByOther ? `Color ${colour} taken` : `Select color ${colour}`}
                          className={`swatch${current === colour ? ' selected' : ''}${usedByOther ? ' taken' : ''}`}
                          style={{ background: colour }}
                          onClick={() => {
                            saveAppearance(me.id, colour);
                            setMyColour(colour);
                          }}
                        >
                          <span className="token-eyes" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="primary"
                    disabled={isTaken}
                    onClick={() => {
                      saveAppearance(me.id, current);
                      setMyColour(current);
                      setColourConfirmed(true);
                      void runAction({ type: 'SET_TEAM_COLOUR', teamId: me.id, colour: current });
                      try {
                        localStorage.setItem(`tm.colourConfirmed.${session.roomId}.${me.id}`, '1');
                      } catch {
                        // ignore
                      }
                    }}
                  >
                    {isTaken ? 'Pick an unused color' : 'Confirm color'}
                  </button>
                </div>
              );
            })()}
            {me && view.room.stage === 'LOBBY' && colourConfirmed && (
              <div className="row" style={{ gap: 8 }}>
                <span className="muted">Color locked in</span>
                <button
                  type="button"
                  style={{ padding: '2px 8px', fontSize: 11 }}
                  onClick={() => {
                    setColourConfirmed(false);
                    try {
                      localStorage.removeItem(`tm.colourConfirmed.${session.roomId}.${me.id}`);
                    } catch {
                      // ignore
                    }
                  }}
                >
                  Change
                </button>
              </div>
            )}
          </>
        )}

        {me && <DebtBanner view={view} now={effectiveNow} />}
        <EventLog log={log} view={view} />
        <div className="dot-legend" aria-hidden="true">
          <span><i style={{ background: 'var(--access)' }} />ACCESS</span>
          <span><i style={{ background: 'var(--core)' }} />CORE</span>
          <span><i style={{ background: 'var(--engage)' }} />ENGAGE</span>
          <span><i style={{ background: 'var(--insight)' }} />INSIGHT</span>
        </div>
      </Board>

      <RightPanel
        view={view}
        onCreateTrade={() => setShowComposer(true)}
        onViewTrade={() => setShowInbox(true)}
      />

      {!interactionBlocked && <ActiveModal view={view} now={effectiveNow} />}
      {showComposer && (
        <TradeComposer
          view={view}
          threadId={counterThreadId}
          onClose={() => {
            setShowComposer(false);
            setCounterThreadId(undefined);
          }}
        />
      )}
      {showInbox && (
        <TradeInbox
          view={view}
          onCounter={(threadId) => {
            setCounterThreadId(threadId);
            setShowComposer(true);
          }}
          onClose={() => setShowInbox(false)}
        />
      )}
      </div>
    </>
  );
}

function Tabs({
  tabs,
  current,
  onChange,
  onSignOut,
}: {
  tabs: { id: 'game' | 'build' | 'judge' | 'host' | 'results'; label: string }[];
  current: string;
  onChange: (next: 'game' | 'build' | 'judge' | 'host' | 'results') => void;
  onSignOut: () => void;
}): JSX.Element {
  return (
    <div className="tabs">
      {tabs.map((entry) => (
        <button
          key={entry.id}
          type="button"
          className={`tab${current === entry.id ? ' active' : ''}`}
          onClick={() => onChange(entry.id)}
        >
          {entry.label}
        </button>
      ))}
      <button type="button" className="tab" onClick={onSignOut}>
        Sign out
      </button>
    </div>
  );
}

function phaseLabel(phase: string): string {
  switch (phase) {
    case 'ROLL': return 'rolling';
    case 'REROLL_PROMPT': return 'deciding on a re-roll';
    case 'MOVE': return 'moving';
    case 'RESOLVE': return 'resolving the tile';
    case 'CARD_DISCARD': return 'discarding a card';
    case 'TURN_END': return 'wrapping up';
    default: return phase.toLowerCase();
  }
}

function budgetFor(phase: string, turnLimitSeconds = TURN_BUDGET_SECONDS): number {
  switch (phase) {
    case 'ROLL': return PHASE_SECONDS.roll;
    case 'REROLL_PROMPT': return PHASE_SECONDS.rerollPrompt;
    case 'TURN_END': return PHASE_SECONDS.turnEnd;
    case 'CARD_DISCARD': return PHASE_SECONDS.cardDiscard;
    default: return turnLimitSeconds;
  }
}

const GAME_TIPS = [
  'Own every component on one side to double their rent!',
  'Declined properties go straight to an open auction.',
  'Click any board tile to inspect its rent, price, and pass test.',
  'Mortgage properties to raise emergency cash without selling.',
  'Trade with other teams to complete a full side bonus.',
];

function LoadingScreen({
  title,
  tip,
  onSignOut,
}: {
  title: string;
  tip: string;
  onSignOut: () => void;
}): JSX.Element {
  return (
    <div className="loading-screen" role="status" aria-live="polite">
      <div className="loading-die" aria-hidden="true">
        <svg width="46" height="46" viewBox="0 0 48 48" fill="none">
          <rect x="6" y="6" width="36" height="36" rx="9" stroke="currentColor" strokeWidth="3.2" />
          <circle cx="17" cy="17" r="2.6" fill="currentColor" />
          <circle cx="31" cy="17" r="2.6" fill="currentColor" />
          <circle cx="17" cy="31" r="2.6" fill="currentColor" />
          <circle cx="31" cy="31" r="2.6" fill="currentColor" />
        </svg>
      </div>
      <h2 className="loading-title">{title}</h2>
      <p className="loading-tip">
        <span aria-hidden="true">💡</span> Tip | {tip}
      </p>
      <button type="button" className="loading-signout" onClick={onSignOut}>
        Sign out
      </button>
    </div>
  );
}

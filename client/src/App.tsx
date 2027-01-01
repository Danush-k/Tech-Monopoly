import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { MIN_TEAMS_TO_START, PHASE_SECONDS, PRE_PLAY_STAGES, TURN_BUDGET_SECONDS, componentAt } from '@tm/shared';
import {
  APPEARANCE_PALETTE,
  Board,
  getSavedAppearance,
  saveAppearance,
  teamColour,
  teamInitials,
} from './components/Board.js';
import { describeEvent, EventLog } from './components/EventLog.js';
import {
  LANDING_CUES,
  collectEventCues,
  playAuctionTick,
  playCardClose,
  playCardInspect,
  playChatMessage,
  playCueSequence,
  playDefeat,
  playDicePickup,
  playDoubles,
  playError,
  playFanfare,
  playTimeUp,
  playTradePing,
  playUiClick,
  playUiClose,
  playUiOpen,
  playUiSelect,
  playWrapUpReady,
  unlockAudio,
  type CueName,
} from './sound.js';
import { Join } from './components/Join.js';
import { ActiveModal, Countdown, DebtBanner } from './components/Modals.js';
import { Coins } from './components/CoinIcon.js';
import { ChatPanel, InvitePanel, RightPanel, nameOf } from './components/Panels.js';
import { ManageModal } from './components/ManageModal.js';
import { ChangeRequestCard } from './components/ChangeRequestCard.js';
import { ConfirmModal } from './components/ConfirmModal.js';
import { SpecialEventOverlay, type SpecialEventItem } from './components/SpecialEventOverlay.js';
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
import { roundLabel } from './rounds.js';

export function App(): JSX.Element {
  const { session, view, log, eventBatch, connected, error, signIn, signOut, serverNow } = useGame();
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
  const prevStageRef = useRef<string | null>(null);

  useEffect(() => {
    const stage = view?.room.stage ?? null;
    if (!stage) {
      prevStageRef.current = null;
      return;
    }
    const transitionedToResults = prevStageRef.current !== null && prevStageRef.current !== 'RESULTS' && stage === 'RESULTS';
    const joinedInResults = prevStageRef.current === null && stage === 'RESULTS' && session?.role === 'team';
    if (transitionedToResults || joinedInResults) {
      setTab('results');
      setSelectedTile(null);
      setShowComposer(false);
      setShowInbox(false);
      setShowManage(false);
      setDrawer(null);
      if (transitionedToResults) {
        const myId = view?.me?.id;
        const myStanding = myId ? view?.standings.find((s) => s.teamId === myId) : undefined;
        const won = !myStanding || view?.standings[0]?.teamId === myId || myStanding.finalist;
        if (won) playFanfare();
        else playDefeat();
      }
    }
    prevStageRef.current = stage;
  }, [view?.room.stage, session?.role]);
  const [selectedTile, setSelectedTile] = useState<number | null>(null);
  const [showComposer, setShowComposer] = useState(false);
  const [counterThreadId, setCounterThreadId] = useState<string | undefined>(undefined);
  const [showInbox, setShowInbox] = useState(false);
  const [showManage, setShowManage] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [drawer, setDrawer] = useState<'chat' | 'invite' | null>(null);
  const [seenChat, setSeenChat] = useState(0);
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
  const [answerFeedback, setAnswerFeedback] = useState<{ id: number; correct: boolean; text: string } | null>(null);
  const answerSeqRef = useRef(0);
  const seenBatchSeqRef = useRef(0);
  const pendingLandingCuesRef = useRef<CueName[]>([]);
  const doublesTimerRef = useRef<number | null>(null);
  const specialSeqRef = useRef(0);
  const [specialQueue, setSpecialQueue] = useState<SpecialEventItem[]>([]);
  const pendingSpecialRef = useRef<SpecialEventItem[]>([]);

  const DICE_WAIT_MS = 3100; // 2.2s 3D dice roll + 0.9s read beat before locator moves

  const [rollSeq, setRollSeq] = useState(0);
  const [diceRolling, setDiceRolling] = useState(false);
  const [tokenMoving, setTokenMoving] = useState(false);
  const interactionBlocked = diceRolling || tokenMoving;
  const rawTurnDice = view?.turn?.dice ?? null;
  const turnDiceKey = view?.turn && rawTurnDice
    ? `${view.turn.round}-${view.turn.teamId}-${view.turn.bonusRollUsed ? 1 : 0}-${rawTurnDice[0]}-${rawTurnDice[1]}`
    : '';
  const prevTurnDiceKeyRef = useRef<string | null>(null);
  const [enteringGame, setEnteringGame] = useState(false);
  const hadSessionRef = useRef(Boolean(session));
  const [tipIndex] = useState(() => Math.floor(Math.random() * GAME_TIPS.length));
  const [highlightedTeamId, setHighlightedTeamId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const handleLocateTeam = useCallback((teamId: string) => {
    playUiSelect();
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    setHighlightedTeamId(teamId);
    highlightTimerRef.current = window.setTimeout(() => {
      highlightTimerRef.current = null;
      setHighlightedTeamId(null);
    }, 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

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
    if (!view) return;
    if (prevTurnDiceKeyRef.current === null) {
      prevTurnDiceKeyRef.current = turnDiceKey;
      return;
    }
    if (turnDiceKey && turnDiceKey !== prevTurnDiceKeyRef.current) {
      prevTurnDiceKeyRef.current = turnDiceKey;
      setDiceRolling(true);
      const id = setTimeout(() => setDiceRolling(false), DICE_WAIT_MS);
      return () => clearTimeout(id);
    }
    prevTurnDiceKeyRef.current = turnDiceKey;
  }, [Boolean(view), turnDiceKey]);

  useEffect(() => {
    if (rollSeq === 0) return;
    setDiceRolling(true);
    // Keep locator waiting until the 2.2s 3D dice roll settles plus a 0.9s read beat.
    const id = setTimeout(() => setDiceRolling(false), DICE_WAIT_MS);
    return () => clearTimeout(id);
  }, [rollSeq]);

  useEffect(() => {
    const unlock = (): void => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    if (!interactionBlocked && pendingLandingCuesRef.current.length > 0) {
      const cues = pendingLandingCuesRef.current;
      pendingLandingCuesRef.current = [];
      playCueSequence(cues);
    }
    if (!interactionBlocked && pendingSpecialRef.current.length > 0) {
      const nextSpecials = pendingSpecialRef.current;
      pendingSpecialRef.current = [];
      setSpecialQueue((prev) => [...prev, ...nextSpecials]);
    }
  }, [interactionBlocked]);

  useEffect(() => {
    return () => {
      if (doublesTimerRef.current !== null) {
        window.clearTimeout(doublesTimerRef.current);
        doublesTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!view || !eventBatch || eventBatch.seq <= seenBatchSeqRef.current) return;
    seenBatchSeqRef.current = eventBatch.seq;
    const fresh = eventBatch.events;
    if (fresh.length === 0) return;

    const role = session?.role ?? 'team';
    const myTeamId = view.me?.id;
    const isForViewer = (tid: string): boolean => role === 'spectator' || (role === 'team' && tid === myTeamId);

    // Queue choreographed special-tile experiences (Treasure, Secret Mission, Server Glitch, Hacker Attack, etc.)
    const newSpecials: SpecialEventItem[] = [];
    const specialHandledTypes = new Set<string>();
    const hasMissionAssigned = fresh.some((ev) => ev.type === 'MISSION_ASSIGNED');
    for (const ev of fresh) {
      if (ev.type === 'CARD_DRAWN' && isForViewer(ev.teamId)) {
        newSpecials.push({ id: ++specialSeqRef.current, kind: 'treasure', card: ev.card });
        specialHandledTypes.add('CARD_DRAWN');
      } else if (ev.type === 'MISSION_ASSIGNED' && isForViewer(ev.teamId)) {
        newSpecials.push({
          id: ++specialSeqRef.current,
          kind: 'secret_mission',
          mission: view.me?.mission ?? null,
          isReminder: false,
        });
        specialHandledTypes.add('MISSION_ASSIGNED');
      } else if (
        ev.type === 'MOVED' &&
        !hasMissionAssigned &&
        isForViewer(ev.teamId) &&
        (ev.to === 15 || ev.to === 35) &&
        view.me?.mission
      ) {
        // Team already holds a mission and landed on Secret Mission again: show their active dossier.
        newSpecials.push({
          id: ++specialSeqRef.current,
          kind: 'secret_mission',
          mission: view.me.mission,
          isReminder: true,
        });
      } else if (ev.type === 'QUESTION_ASKED' && ev.kind === 'security' && ev.index === 25 && isForViewer(ev.teamId)) {
        newSpecials.push({ id: ++specialSeqRef.current, kind: 'hacker_attack' });
        specialHandledTypes.add('QUESTION_ASKED');
      } else if (ev.type === 'GLITCH_JUMP' && isForViewer(ev.teamId)) {
        newSpecials.push({ id: ++specialSeqRef.current, kind: 'server_glitch', to: ev.to });
        specialHandledTypes.add('GLITCH_JUMP');
      } else if (ev.type === 'CHANCE_DRAWN' && isForViewer(ev.teamId)) {
        newSpecials.push({ id: ++specialSeqRef.current, kind: 'chance', cardId: ev.cardId });
        specialHandledTypes.add('CHANCE_DRAWN');
      } else if (ev.type === 'TWIST_RECEIVED' && isForViewer(ev.teamId)) {
        newSpecials.push({ id: ++specialSeqRef.current, kind: 'client_twist', twist: ev.twist });
        specialHandledTypes.add('TWIST_RECEIVED');
      } else if (ev.type === 'MYSTERY_RESULT' && isForViewer(ev.teamId)) {
        newSpecials.push({ id: ++specialSeqRef.current, kind: 'mystery_result', mystery: ev.mystery, detail: ev.detail });
        specialHandledTypes.add('MYSTERY_RESULT');
      } else if (ev.type === 'CASH_CHANGED' && ev.reason === 'tax_audit' && isForViewer(ev.teamId)) {
        newSpecials.push({ id: ++specialSeqRef.current, kind: 'tax_audit', amount: Math.abs(ev.delta) });
        specialHandledTypes.add('CASH_CHANGED');
      }
    }

    // Filter out events whose choreographed overlay already owns their sound sequence.
    const audioEvents = specialHandledTypes.size > 0
      ? fresh.filter((ev) => !(ev.type !== 'CASH_CHANGED' && specialHandledTypes.has(ev.type)) && !(ev.type === 'CASH_CHANGED' && ev.reason === 'tax_audit' && specialHandledTypes.has('CASH_CHANGED')))
      : fresh;

    const rolled = fresh.find((e) => e.type === 'DICE_ROLLED');
    if (rolled && rolled.type === 'DICE_ROLLED') {
      setDiceRolling(true);
      setRollSeq((n) => n + 1);
      // Announce doubles right after the 2.2s dice settle.
      if (
        rolled.dice[0] === rolled.dice[1] &&
        (role === 'spectator' || (role === 'team' && rolled.teamId === myTeamId))
      ) {
        if (doublesTimerRef.current !== null) window.clearTimeout(doublesTimerRef.current);
        doublesTimerRef.current = window.setTimeout(() => {
          doublesTimerRef.current = null;
          playDoubles();
        }, 2250);
      }
      // Split roll batch: play immediate cues now, hold landing cues & special overlays until pawn arrives.
      const allCues = collectEventCues(audioEvents, role, myTeamId);
      const immediate = allCues.filter((c) => !LANDING_CUES.has(c));
      const landing = allCues.filter((c) => LANDING_CUES.has(c));
      if (immediate.length > 0) playCueSequence(immediate);
      if (landing.length > 0) {
        const merged = new Set<CueName>([...pendingLandingCuesRef.current, ...landing]);
        pendingLandingCuesRef.current = [...merged].slice(0, 2);
      }
      if (newSpecials.length > 0) {
        pendingSpecialRef.current.push(...newSpecials);
      }
    } else {
      playCueSequence(collectEventCues(audioEvents, role, myTeamId));
      if (newSpecials.length > 0) {
        if (interactionBlocked) pendingSpecialRef.current.push(...newSpecials);
        else setSpecialQueue((prev) => [...prev, ...newSpecials]);
      }
    }
    const answered = fresh.find((e) => e.type === 'ANSWERED');
    if (answered && answered.type === 'ANSWERED' && (role === 'spectator' || answered.teamId === myTeamId)) {
      const who = answered.teamId === myTeamId ? '' : `${nameOf(view, answered.teamId)}: `;
      setAnswerFeedback({
        id: ++answerSeqRef.current,
        correct: answered.correct,
        text: answered.correct ? `${who}✓ Correct Answer!` : `${who}✕ Wrong Answer!`,
      });
      window.setTimeout(() => setAnswerFeedback(null), 2200);
    }
    const important =
      fresh.find((e) =>
        [
          'BOUGHT', 'AUCTION_WON', 'RENT_PAID', 'TRADE_ACCEPTED', 'BANKRUPT', 'HACKATHON_WON',
          'CHANCE_DRAWN', 'CARD_DRAWN', 'TWIST_RECEIVED', 'MISSION_ASSIGNED', 'GLITCH_JUMP',
          'RATE_LIMITED', 'PROMPT_INJECTION', 'OPEN_SOURCE_PAID', 'PREMIUM_PLAN_PAID',
          'QUEST_POSTED', 'QUEST_COMPLETED', 'ROOM_RESET', 'MYSTERY_RESULT',
        ].includes(e.type) ||
        (e.type === 'MOVED' && e.passedStart) ||
        (e.type === 'CASH_CHANGED' && e.reason === 'tax_audit'),
      ) ?? fresh.find((e) => e.type === 'TURN_STARTED');
    if (!important) return;
    const msg =
      important.type === 'TURN_STARTED'
        ? `${nameOf(view, important.teamId).toUpperCase()}'S TURN`
        : describeEvent(important, view);
    if (!msg) return;
    setToast(msg);
    const id = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(id);
  }, [eventBatch, view]);

  // Chat already in the room when this screen opens is not "unread"; nor is
  // anything that arrives while the chat drawer is open.
  const chatSeeded = useRef(false);
  const knownChatRef = useRef(0);
  const chatCount = view?.chat.length ?? 0;
  useEffect(() => {
    if (!view) return;
    if (!chatSeeded.current || drawer === 'chat') {
      chatSeeded.current = true;
      setSeenChat(chatCount);
    }
  }, [view, chatCount, drawer]);

  // A chat message from anyone else pings, even with the drawer closed.
  useEffect(() => {
    if (!view) return;
    if (!chatSeeded.current || chatCount <= knownChatRef.current) {
      knownChatRef.current = chatCount;
      return;
    }
    const arrived = view.chat.slice(knownChatRef.current);
    knownChatRef.current = chatCount;
    const mine = view.me?.id ?? null;
    if (arrived.some((m) => m.teamId !== mine)) {
      playChatMessage();
    }
  }, [view, chatCount]);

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
      setShowManage(false);
      setDrawer(null);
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
  const canEndTurn = Boolean(myTurn && turn?.phase === 'TURN_END' && !canRollAgain);
  const seenIncomingTradesRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!view || !me) {
      seenIncomingTradesRef.current = null;
      return;
    }
    const incomingKeys = view.trades
      .filter(
        (t) =>
          (t.status === 'open' || t.status === 'countered') &&
          ((t.broadcast && t.fromTeamId !== me.id) ||
            (!t.broadcast && (t.counters % 2 === 1 ? t.fromTeamId === me.id : t.toTeamId === me.id))),
      )
      .map((t) => `${t.id}:${t.counters}`);

    if (seenIncomingTradesRef.current === null) {
      seenIncomingTradesRef.current = new Set(incomingKeys);
      return;
    }
    let hasNew = false;
    for (const key of incomingKeys) {
      if (!seenIncomingTradesRef.current.has(key)) {
        seenIncomingTradesRef.current.add(key);
        hasNew = true;
      }
    }
    if (hasNew) playTradePing();
  }, [view?.trades, me?.id]);
  const wrapUpNotifiedRef = useRef(false);
  useEffect(() => {
    const ready = canEndTurn && !interactionBlocked && !isPaused;
    if (ready && !wrapUpNotifiedRef.current) {
      wrapUpNotifiedRef.current = true;
      playWrapUpReady();
    } else if (!canEndTurn) {
      wrapUpNotifiedRef.current = false;
    }
  }, [canEndTurn, interactionBlocked, isPaused]);
  const turnTickRef = useRef<number | null>(null);
  const modalCountdownOpen = Boolean(
    view?.auction ||
      (myTurn &&
        !interactionBlocked &&
        turn &&
        (turn.phase === 'RESOLVE' || turn.phase === 'REROLL_PROMPT' || turn.phase === 'CARD_DISCARD')),
  );
  const watchTurnClock = Boolean(turn && view?.room.stage === 'PLAY' && !isPaused && !modalCountdownOpen);
  const turnSecsLeft =
    watchTurnClock && turn ? Math.max(0, Math.ceil((turn.deadline - effectiveNow) / 1000)) : 0;

  useEffect(() => {
    if (!watchTurnClock) {
      turnTickRef.current = null;
      return;
    }
    if (turnSecsLeft >= 1 && turnSecsLeft <= 5 && turnTickRef.current !== turnSecsLeft) {
      turnTickRef.current = turnSecsLeft;
      playAuctionTick(turnSecsLeft);
    } else if (turnSecsLeft === 0 && turnTickRef.current !== 0) {
      turnTickRef.current = 0;
      playTimeUp();
    }
  }, [watchTurnClock, turnSecsLeft]);

  const runAction = useCallback(async (command: Parameters<typeof send>[0]): Promise<void> => {
    setActionBusy(true);
    setActionError(null);
    const ack = await send(command);
    setActionBusy(false);
    if (!ack.ok && ack.error?.message) {
      playError();
      setActionError(ack.error.message);
    }
  }, []);

  // Spacebar rolls dice or ends turn when no modal or input is focused.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.code !== 'Space') return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      if (selectedTile !== null || showComposer || showInbox || showManage) return;
      if (!me) return;
      if ((canRoll || canRollAgain) && !actionBusy) {
        event.preventDefault();
        playDicePickup();
        void runAction({ type: 'ROLL', teamId: me.id });
      } else if (canEndTurn && !actionBusy) {
        event.preventDefault();
        void runAction({ type: 'END_TURN', teamId: me.id });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canRoll, canRollAgain, canEndTurn, actionBusy, me, selectedTile, showComposer, showInbox, showManage, runAction]);

  const handleSelectTile = useCallback((index: number) => {
    setSelectedTile((prev) => {
      const next = prev === index ? null : index;
      if (next === null) playCardClose();
      else playCardInspect();
      return next;
    });
  }, []);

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
    ...(role === 'host' ? [{ id: 'host' as const, label: 'Host' }] : []),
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

  const incomingTrades = me
    ? view.trades.filter(
        (t) =>
          (t.status === 'open' || t.status === 'countered') &&
          t.fromTeamId !== me.id &&
          (t.toTeamId === me.id || t.toTeamId === 'ALL'),
      ).length
    : 0;
  const inDebt = Boolean(me && view.debts[me.id]);
  const unreadChat = Math.max(0, view.chat.length - seenChat);
  const activeTeam = turn ? view.teams.find((t) => t.id === turn.teamId) : undefined;
  const myTeamRow = me ? view.teams.find((t) => t.id === me.id) : undefined;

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
      <div className={`app table-layout${drawer ? ' drawer-open' : ''}`} style={{ display: tab === 'game' ? undefined : 'none' }}>
      <div className="left-dock">
        <nav className="nav-rail" aria-label="Main">
          <div className="nav-identity" title={myTeamRow ? myTeamRow.name : `Viewing as ${role}`}>
            {myTeamRow ? (
              <span className="team-badge" style={{ background: teamColour(myTeamRow.order, myTeamRow.id, myTeamRow.colour) }}>
                {teamInitials(myTeamRow.name)}
              </span>
            ) : (
              <span className="nav-role">{role.slice(0, 4)}</span>
            )}
            <span className="nav-room">{view.room.settings.practice ? 'Practice' : `Room ${view.room.id}`}</span>
          </div>
          {tabs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`nav-item${tab === entry.id ? ' active' : ''}`}
              aria-current={tab === entry.id ? 'page' : undefined}
              onClick={() => {
                playUiClick();
                setTab(entry.id);
              }}
            >
              <NavIcon name={entry.id} />
              {entry.label}
            </button>
          ))}
          <span className="nav-sep" aria-hidden="true" />
          <button
            type="button"
            className={`nav-item${drawer === 'chat' ? ' active' : ''}`}
            aria-expanded={drawer === 'chat'}
            onClick={() => {
              setDrawer((d) => {
                const next = d === 'chat' ? null : 'chat';
                if (next === null) playUiClose();
                else playUiOpen();
                return next;
              });
              setSeenChat(view.chat.length);
            }}
          >
            <NavIcon name="chat" />
            Chat
            {unreadChat > 0 && drawer !== 'chat' && <span className="nav-badge">{unreadChat}</span>}
          </button>
          <button
            type="button"
            className={`nav-item${drawer === 'invite' ? ' active' : ''}`}
            aria-expanded={drawer === 'invite'}
            onClick={() =>
              setDrawer((d) => {
                const next = d === 'invite' ? null : 'invite';
                if (next === null) playUiClose();
                else playUiOpen();
                return next;
              })
            }
          >
            <NavIcon name="invite" />
            Invite
          </button>
          <button type="button" className="nav-item nav-bottom" onClick={signOut}>
            <NavIcon name="signout" />
            Sign out
          </button>
        </nav>
        {drawer && (
          <aside className="drawer" aria-label={drawer === 'chat' ? 'Chat' : 'Invite teams'}>
            <button
              type="button"
              className="drawer-close"
              aria-label="Close panel"
              onClick={() => {
                playUiClose();
                setDrawer(null);
              }}
            >
              &times;
            </button>
            {drawer === 'chat' ? <ChatPanel view={view} /> : <InvitePanel view={view} />}
          </aside>
        )}
      </div>

      <Board
        view={view}
        selectedTile={selectedTile}
        onSelectTile={handleSelectTile}
        onCloseTile={() => setSelectedTile(null)}
        onMovingChange={setTokenMoving}
        diceRolling={diceRolling}
        selectedColour={myColour}
        highlightedTeamId={highlightedTeamId}
      >
        <div className={`board-print${toast ? ' is-dimmed' : ''}`} aria-hidden="true">
          <div>TECH <em>MONOPOLY</em></div>
          <span>Campus Event Hub</span>
        </div>
        {!connected && (
          <div className="reconnect-banner" role="status" aria-live="polite">
            Connection lost &mdash; reconnecting to room&hellip;
          </div>
        )}
        {answerFeedback && (
          <div
            key={answerFeedback.id}
            className={`answer-feedback-banner ${answerFeedback.correct ? 'correct' : 'wrong'}`}
            role="status"
            aria-live="assertive"
          >
            {answerFeedback.text}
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

        {turn ? (
          (() => {
            const isAuction = Boolean(view.auction && turn.resolveKind === 'auction');
            const deadline = isAuction && view.auction ? view.auction.deadline : turn.deadline;
            const total = isAuction ? PHASE_SECONDS.auction : TURN_BUDGET_SECONDS;
            const s = Math.max(0, Math.ceil((deadline - effectiveNow) / 1000));
            const fraction = total > 0 ? Math.min(1, Math.max(0, (deadline - effectiveNow) / (total * 1000))) : 0;
            const activeColour = activeTeam ? teamColour(activeTeam.order, activeTeam.id, activeTeam.colour) : 'var(--accent)';
            return (
              <div className={`table-status${myTurn ? ' mine' : ''}`} aria-live="polite">
                {activeTeam && (
                  <span className="team-badge" style={{ background: activeColour }}>
                    {teamInitials(activeTeam.name)}
                  </span>
                )}
                <div className="table-status-text">
                  <strong>{myTurn ? 'Your turn' : nameOf(view, turn.teamId)}</strong>
                  <span>
                    {turn.phase === 'TURN_END' && turn.dice && turn.dice[0] === turn.dice[1] && !turn.bonusRollUsed
                      ? 'rolled doubles · roll again'
                      : phaseLabel(turn.phase)}{' '}
                    &middot; {roundLabel(turn.round, view, effectiveNow)}
                    {view.room.settings.practice && ' · practice'}
                  </span>
                </div>
                <span className="countdown">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>
                <div className="table-status-bar" aria-hidden="true">
                  <div style={{ width: `${fraction * 100}%`, background: activeColour }} />
                </div>
              </div>
            );
          })()
        ) : view.room.stage === 'LOBBY' ? (
          <div className="table-status idle">
            <div className="table-status-text">
              <strong>Waiting to start</strong>
              <span>{view.teams.filter((t) => t.status !== 'removed').length} teams at the table</span>
            </div>
          </div>
        ) : (
          <ChangeRequestCard view={view} />
        )}

        <Suspense fallback={<div className="dice-stage-placeholder" aria-hidden="true" />}>
          {turn ? (
            <Dice
              dice={turn.dice}
              rollKey={turnDiceKey || `${turn.round}-${turn.teamId}-${rollSeq}`}
              isMine={myTurn}
            />
          ) : (
            <Dice dice={[1, 6]} />
          )}
        </Suspense>

        {!turn && role === 'host' &&
          view.room.playStartedAt === null &&
          (PRE_PLAY_STAGES as readonly string[]).includes(view.room.stage) && (
          <button
            type="button"
            className="primary cta-btn"
            disabled={actionBusy || view.teams.filter((t) => t.status !== 'removed').length < MIN_TEAMS_TO_START}
            onClick={() => {
              playUiClick();
              void runAction({ type: 'START_PLAY' });
            }}
          >
            {actionBusy ? 'Starting...' : 'Start game'}
          </button>
        )}
        {!turn && role === 'host' &&
          view.room.playStartedAt !== null && view.room.stage !== 'PLAY' && (
          <button
            type="button"
            className="primary cta-btn"
            disabled={actionBusy || view.teams.filter((t) => t.status !== 'removed').length < MIN_TEAMS_TO_START}
            onClick={() => setConfirmRestart(true)}
          >
            Start a new game
          </button>
        )}
        {me && view.room.stage === 'PLANNING' && (
          <p className="muted" style={{ textAlign: 'center', margin: 0 }}>
            {view.me?.productPlan
              ? 'Product plan sent. You can still edit it in the Build tab.'
              : 'Write your team’s product plan in the Build tab before play starts.'}
          </p>
        )}
        {me && view.room.stage === 'LOBBY' && !colourConfirmed && (() => {
          const takenColours = new Set(
            view.teams
              .filter((t) => t.id !== me.id && t.status !== 'removed')
              .map((t) => teamColour(t.order, t.id, t.colour)),
          );
          const current = myColour ?? (myTeamRow ? teamColour(myTeamRow.order, me.id, myTeamRow.colour) : APPEARANCE_PALETTE[0]);
          const isTaken = takenColours.has(current);
          return (
            <div className="appearance-box">
              <span className="muted">Choose your token colour:</span>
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
                        playUiSelect();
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
                  playUiClick();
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
            <span className="muted">Colour locked in</span>
            <button
              type="button"
              style={{ padding: '2px 8px', fontSize: 11 }}
              onClick={() => {
                playUiClick();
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

        {me && <DebtBanner view={view} now={effectiveNow} onOpenTrade={() => setShowComposer(true)} />}
        <EventLog log={log} view={view} />

        {me && view.room.stage === 'PLAY' && (
          <div className="action-bar" role="toolbar" aria-label="Your actions">
            {(() => {
              const rollReady = (canRoll || canRollAgain) && !interactionBlocked && !actionBusy;
              const endReady = canEndTurn && !interactionBlocked && !actionBusy;
              return (
                <>
                  <button
                    type="button"
                    className={`action${rollReady ? ' ready' : ''}`}
                    disabled={!rollReady}
                    onClick={() => {
                      playDicePickup();
                      void runAction({ type: 'ROLL', teamId: me.id });
                    }}
                  >
                    <NavIcon name="dice" />
                    {canRollAgain ? 'Roll again' : 'Roll dice'}
                  </button>
                  <button
                    type="button"
                    className="action"
                    onClick={() => {
                      playUiOpen();
                      setShowComposer(true);
                    }}
                  >
                    <NavIcon name="trade" />
                    Trade
                    {incomingTrades > 0 && <span className="nav-badge">{incomingTrades}</span>}
                  </button>
                  <button
                    type="button"
                    className={`action${inDebt ? ' ready' : ''}`}
                    onClick={() => {
                      playUiOpen();
                      setShowManage(true);
                    }}
                  >
                    <NavIcon name="properties" />
                    Properties
                  </button>
                  <button
                    type="button"
                    className={`action${endReady && !rollReady ? ' ready' : ''}`}
                    disabled={!endReady}
                    title={canRollAgain ? 'You rolled doubles — you must roll again' : undefined}
                    onClick={() => void runAction({ type: 'END_TURN', teamId: me.id })}
                  >
                    <NavIcon name="end" />
                    End turn
                  </button>
                </>
              );
            })()}
          </div>
        )}
        {actionError && (
          <p className="muted" role="alert" style={{ color: 'var(--danger)', margin: 0 }}>
            {actionError}
          </p>
        )}
      </Board>

      <RightPanel
        view={view}
        onViewTrade={() => {
          playUiOpen();
          setShowInbox(true);
        }}
        onSelectTile={handleSelectTile}
        highlightedTeamId={highlightedTeamId}
        onLocateTeam={handleLocateTeam}
        role={role}
      />

      {!interactionBlocked && specialQueue[0] ? (
        <SpecialEventOverlay
          key={specialQueue[0].id}
          item={specialQueue[0]}
          liveMission={view.me?.mission ?? null}
          onDone={() => setSpecialQueue((prev) => prev.slice(1))}
        />
      ) : (
        !interactionBlocked && (
          <ActiveModal
            view={view}
            now={effectiveNow}
            lastAnswer={answerFeedback}
            onOpenManage={() => setShowManage(true)}
            onOpenTrade={() => setShowComposer(true)}
          />
        )
      )}
      {showManage && (
        <ManageModal
          view={view}
          onClose={() => {
            playUiClose();
            setShowManage(false);
          }}
        />
      )}
      {confirmRestart && (
        <ConfirmModal
          title="Start a fresh game?"
          message="This wipes the last game: money, components, cards, trades, judging marks and scores all go back to the start. Teams and their PINs stay."
          note="It cannot be undone."
          confirmLabel="Wipe and start"
          danger
          onConfirm={() => {
            setConfirmRestart(false);
            void runAction({ type: 'START_PLAY', restart: true });
          }}
          onCancel={() => setConfirmRestart(false)}
        />
      )}
      {showComposer && (
        <TradeComposer
          view={view}
          threadId={counterThreadId}
          onClose={() => {
            playUiClose();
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
          onClose={() => {
            playUiClose();
            setShowInbox(false);
          }}
        />
      )}
      </div>
    </>
  );
}

/** Small line icons, used only in the navigation rail and the action bar. */
function NavIcon({ name }: { name: string }): JSX.Element {
  const paths: Record<string, string> = {
    game: 'M4 4h16v16H4zM4 9h16M9 4v16',
    build: 'M14 4l6 6-9 9H5v-6zM12 6l6 6',
    judge: 'M5 12l4 4 10-10',
    host: 'M4 6h16M4 12h16M4 18h10',
    results: 'M6 20V10M12 20V4M18 20v-7',
    chat: 'M4 5h16v11H9l-5 4z',
    invite: 'M10 14a4 4 0 0 1 0-6l2-2a4 4 0 0 1 6 6l-1 1M14 10a4 4 0 0 1 0 6l-2 2a4 4 0 0 1-6-6l1-1',
    signout: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
    dice: 'M5 5h14v14H5zM9 9h.01M15 15h.01M12 12h.01',
    trade: 'M5 8h13l-3-3M19 16H6l3 3',
    properties: 'M4 20V9l8-5 8 5v11zM10 20v-6h4v6',
    end: 'M6 12h12M13 7l5 5-5 5',
  };
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name] ?? ''} />
    </svg>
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
          onClick={() => {
            playUiClick();
            onChange(entry.id);
          }}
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

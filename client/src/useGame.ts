import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameEvent } from '@tm/shared';
import { connect, emit, forgetSession, rememberSession, storedSession, type Session } from './socket.js';

/** The shape the server sends; mirrored from the server's view module. */
export interface ClientView {
  room: {
    id: string;
    name: string;
    stage: string;
    settings: {
      maxTeams: number; privateRoom: boolean; turnLimitSeconds: number; startingCash: number;
      practice?: boolean; maxRounds?: number;
      /** Component upgrade mode, set by the host before play starts. */
      upgrades?: boolean;
      /** Max total holders per component (initial buy + trades). Unset = n - 2. */
      maxComponentHolders?: number;
      /** True (default): edge player pins rest inside board centre rim. */
      edgePinsInside?: boolean;
    };
    paused: boolean;
    serverTime: number;
    playStartedAt: number | null;
    /** Server time after which no new round starts. */
    lastRoundBy: number | null;
    changeRequest: string | null;
    gameNumber: number;
  };
  teams: {
    id: string; name: string; members: string[]; cash: number; position: number;
    status: string; order: number; colour?: string; connected: boolean; cardCount: number;
    armedDouble: boolean; twistCount: number; hasMission: boolean;
    duelsWon: number; tradesCompleted: number; hasProductPlan: boolean; rateLimitTurns: number; protectedTurns: number;
  }[];
  turnOrder: string[];
  properties: Record<
    number,
    {
      index: number; ownerId: string | null; mortgaged: boolean; locked: boolean;
      /** Upgrade tier, 0 to UPGRADE_MAX_LEVEL. Absent means Base. */
      level?: number;
      /** Total acquisitions/transfers including initial buyer and past owners. */
      holdersUsed?: number;
      /** Ordered ownership history for player/host tracking. */
      ownerHistory?: { teamId: string; via: 'buy' | 'auction' | 'trade'; at: number; fromTeamId?: string }[];
    }
  >;
  turn: {
    round: number; teamId: string; phase: string; deadline: number;
    dice: [number, number] | null; bonusRollUsed?: boolean; rateLimited: boolean; resolveKind: string | null;
    resolveIndex: number | null; rentAmount: number | null;
  } | null;
  auction: {
    index: number; excludedTeamId: string | null; openingBid: number;
    highestBid: number | null; highestBidderId: string | null; deadline: number;
  } | null;
  debts: Record<string, { teamId: string; amount: number; deadline: number; creditorId: string | null }>;
  trades: {
    id: string; fromTeamId: string; toTeamId: string; status: string; deadline: number;
    note: string; counters: number; broadcast: boolean;
    from: { cash: number; components: number[]; cards: string[] };
    to: { cash: number; components: number[]; cards: string[] };
    responses: { teamId: string; cash: number; accepted: boolean; at: number }[];
  }[];
  market: Record<string, number>;
  marketShifted: boolean;
  chat: { id: string; teamId: string | null; authorName: string; text: string; at: number; deleted: boolean }[];
  hackathon: { deadline: number; attempted: string[]; winnerId: string | null } | null;
  netWorthFrozen: Record<string, number> | null;
  question: {
    id: string; type: string; text: string; options: string[];
    hiddenOptions: number[]; deadline: number;
  } | null;
  me: {
    id: string; cards: string[]; mission: string | null; twists: string[]; correctAnswers: number;
    productPlan: string | null;
  } | null;
  /** Every team's product plan; filled only for judges and hosts. */
  productPlans: Record<string, string>;
  ledgerTail: { seq: number; teamId: string; delta: number; reason: string; detail: string; at: number }[];
  submissions: ClientSubmission[];
  scoring: Record<string, { changeMarks: number; twistsVerified: number; combosConfirmed: string[]; demoMarks: number }>;
  sideQuests: SideQuest[];
  /** Host only. */
  questionBank: { buy: number; bug: number; security: number; hackathon: number; warnings: string[] } | null;
  standings: {
    teamId: string;
    provisional: number;
    final: number;
    passedFeatures: number;
    netWorth: number;
    tied: boolean;
    /** Position across every room in the event (1 = best). */
    eventRank: number;
    finalist: boolean;
  }[];
}

export interface SideQuest {
  id: string;
  text: string;
  reward: number;
  status: 'open' | 'done' | 'cancelled';
  claims: string[];
  winnerId: string | null;
  postedAt: number;
}

export interface ClientSubmission {
  teamId: string;
  index: number;
  status: string;
  plan: string;
  design: string;
  buildLink: string;
  buildPrompts: string;
  testNormal: string;
  testFailure: string;
  explainMemberId: string | null;
  submittedAt: number | null;
  approvedAt: number | null;
  autoApproved: boolean;
  judgeComment: string;
  marks: Record<string, number>;
  passTestYes: boolean;
  scoredByJudgeId: string | null;
  history: { at: number; judgeId: string; action: string; detail: string }[];
}

const MAX_LOG = 60;

export function useGame() {
  const [session, setSession] = useState<Session | null>(storedSession());
  const [view, setView] = useState<ClientView | null>(null);
  const [log, setLog] = useState<GameEvent[]>([]);
  const [eventBatch, setEventBatch] = useState<{ seq: number; events: GameEvent[] } | null>(null);
  const eventSeqRef = useRef(0);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Difference between the server clock and this browser's, in milliseconds. */
  const skew = useRef(0);

  useEffect(() => {
    const socket = connect();
    const onConnect = (): void => {
      setConnected(true);
      const saved = storedSession();
      if (saved) {
        void emit<{ ok: boolean; error?: string }>('resume', { token: saved.token }).then((reply) => {
          if (!reply?.ok) {
            forgetSession();
            setSession(null);
          }
        });
      }
    };
    const onDisconnect = (): void => setConnected(false);
    const onState = (next: ClientView): void => {
      skew.current = next.room.serverTime - Date.now();
      setView(next);
    };
    const onEvents = (events: GameEvent[]): void => {
      if (!events || events.length === 0) return;
      setLog((previous) => [...previous, ...events].slice(-MAX_LOG));
      setEventBatch({ seq: ++eventSeqRef.current, events });
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('state', onState);
    socket.on('events', onEvents);
    if (socket.connected) onConnect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('state', onState);
      socket.off('events', onEvents);
    };
  }, []);

  const signIn = useCallback(
    async (payload: { role: string; roomId?: string; teamId?: string; secret: string; name?: string }) => {
      try {
        const reply = await emit<{ ok: boolean; error?: string } & Session>('login', payload);
        if (!reply?.ok) {
          setError(reply?.error ?? 'Could not sign in');
          return false;
        }
        const next: Session = {
          token: reply.token,
          role: reply.role,
          ...(reply.roomId ? { roomId: reply.roomId } : {}),
          ...(reply.teamId ? { teamId: reply.teamId } : {}),
          ...(reply.userId ? { userId: reply.userId } : {}),
        };
        rememberSession(next);
        setSession(next);
        setError(null);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not reach the game server. Please try again.';
        setError(msg);
        return false;
      }
    },
    [],
  );

  const signOut = useCallback(() => {
    forgetSession();
    setSession(null);
    setView(null);
  }, []);

  /** Server time, so every countdown on every screen agrees. */
  const serverNow = useCallback(() => Date.now() + skew.current, []);

  return { session, view, log, eventBatch, connected, error, setError, signIn, signOut, serverNow };
}

/** Re-renders a few times a second so countdowns tick smoothly. */
export function useTicker(intervalMs = 250): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return Date.now();
}

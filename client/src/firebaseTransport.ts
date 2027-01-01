import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getDatabase,
  get,
  onChildAdded,
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  runTransaction,
  set,
  type Database,
  type Unsubscribe,
} from 'firebase/database';
import {
  PRACTICE_ROOM_ID,
  apply,
  createRoom,
  loadQuestions,
  viewFor,
  type Command,
  type GameEvent,
  type Role,
  type RoomState,
} from '@tm/shared';
import starterQuestionsRaw from '../../shared/data/questions.json';
import type { CommandAck, Session } from './socket.js';

const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDonSQkbB3Du87KVoIiHSacZo242S3xn-w',
  authDomain: 'tech-monopoly.firebaseapp.com',
  databaseURL:
    import.meta.env['VITE_FIREBASE_DATABASE_URL'] ||
    'https://tech-monopoly-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'tech-monopoly',
  storageBucket: 'tech-monopoly.firebasestorage.app',
  messagingSenderId: '30764219767',
  appId: '1:30764219767:web:ab042e8ba9136e6f23f572',
  measurementId: 'G-LJHD5C2BMG',
};

const DEFAULT_HOST_CODE = import.meta.env['VITE_TM_HOST_CODE'] || 'host';
const DEFAULT_JUDGE_CODE = import.meta.env['VITE_TM_JUDGE_CODE'] || 'judge';

/** Role-based command allowlist mirroring server/src/auth.ts. */
const ROLE_COMMANDS: Record<Role, 'all' | readonly string[]> = {
  host: 'all',
  judge: [
    'JUDGE_APPROVE', 'JUDGE_RETURN', 'JUDGE_SCORE', 'JUDGE_CHANGE_SCORE',
    'JUDGE_VERIFY_TWIST', 'JUDGE_CONFIRM_COMBO', 'JUDGE_DEMO_SCORE',
  ],
  team: [
    'ROLL', 'USE_REROLL', 'KEEP_ROLL', 'USE_HINT', 'ANSWER', 'BUY', 'PASS_BUY', 'BID',
    'RENT_CHOICE', 'MYSTERY_CHOICE', 'DISCARD_CARD', 'USE_JAIL_PASS', 'HACKATHON_ANSWER',
    'END_TURN', 'MORTGAGE', 'REDEEM', 'ARM_DOUBLE_RENT', 'DECLARE_BANKRUPTCY',
    'UPGRADE_COMPONENT', 'DOWNGRADE_COMPONENT',
    'SET_TEAM_COLOUR',
    'SEND_TRADE', 'CANCEL_TRADE', 'ACCEPT_TRADE', 'REJECT_TRADE', 'COUNTER_TRADE',
    'BROADCAST_OFFER', 'BROADCAST_RESPOND', 'BROADCAST_PICK',
    'SUBMIT_PRODUCT_PLAN', 'SUBMIT_PLAN_DESIGN', 'SUBMIT_BUILD', 'SET_EXPLAIN_MEMBER',
    'CLAIM_QUEST',
  ],
  spectator: [],
};

function maySend(role: Role, commandType: string): boolean {
  const allowed = ROLE_COMMANDS[role];
  if (allowed === 'all') return true;
  return allowed.includes(commandType);
}

function actsAsSelf(role: Role, sessionTeamId: string | undefined, command: Command): boolean {
  if (role !== 'team') return true;
  if (!('teamId' in command)) return false;
  return typeof command.teamId === 'string' && command.teamId === sessionTeamId;
}

type Listener = (...args: unknown[]) => void;

interface PendingCommand {
  commandId: string;
  command: Command;
  role: Role;
  teamId?: string;
  userId: string;
  at: number;
}

interface PendingChat {
  id: string;
  action: 'send' | 'delete';
  teamId?: string | null;
  authorName?: string;
  text?: string;
  msgId?: string;
  at: number;
}

function getQuestions(roomIds: string[]) {
  return loadQuestions(starterQuestionsRaw, roomIds).questions;
}

function randomToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function sanitizeChat(raw: string): string {
  return raw.replace(/[<>&"']/g, (ch) => {
    switch (ch) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case '"': return '&quot;';
      case "'": return '&#39;';
      default: return ch;
    }
  });
}

class FirebaseSocketAdapter {
  private app: FirebaseApp;
  private db: Database;
  private listeners = new Map<string, Set<Listener>>();
  private currentSession: (Session & { userId: string }) | null = null;
  private roomUnsub: Unsubscribe | null = null;
  private cmdUnsub: Unsubscribe | null = null;
  private chatUnsub: Unsubscribe | null = null;
  private presenceUnsub: Unsubscribe | null = null;
  private tickTimer: number | null = null;
  private tickInFlight = false;
  private watchdogTimer: number | null = null;
  private watchdogInFlight = false;
  private lastWatchdogAt = 0;
  private latestState: RoomState | null = null;
  private allRoomsCache: RoomState[] = [];
  private eventsSeq = 0;
  private seenEventsSeq = 0;
  private hasLoadedInitialSnap = false;
  private processedCmds = new Set<string>();
  private processedChats = new Set<string>();
  private presenceMap: Record<string, boolean> = {};
  public connected = false;

  constructor() {
    this.app = initializeApp(DEFAULT_FIREBASE_CONFIG);
    this.db = getDatabase(this.app);

    const connRef = ref(this.db, '.info/connected');
    onValue(connRef, (snap) => {
      const next = Boolean(snap.val());
      if (next === this.connected) return;
      this.connected = next;
      this.fire(next ? 'connect' : 'disconnect');
    });
  }

  on(event: string, fn: Listener): void {
    let setForEvent = this.listeners.get(event);
    if (!setForEvent) {
      setForEvent = new Set();
      this.listeners.set(event, setForEvent);
    }
    setForEvent.add(fn);
  }

  off(event: string, fn: Listener): void {
    this.listeners.get(event)?.delete(fn);
  }

  private fire(event: string, ...args: unknown[]): void {
    const setForEvent = this.listeners.get(event);
    if (!setForEvent) return;
    for (const fn of setForEvent) fn(...args);
  }

  private async ensureDefaultRooms(): Promise<void> {
    const defaultIds = ['A', 'B', PRACTICE_ROOM_ID];
    const snaps = await Promise.all(
      defaultIds.map((id) => get(ref(this.db, `rooms/${id}/snapshot`))),
    );
    const missing = defaultIds.filter((_, idx) => {
      const val = snaps[idx]?.val() as { stateJson?: string } | null;
      return !val?.stateJson;
    });
    if (missing.length === 0) return;

    const questions = getQuestions(['A', 'B']);
    const writes: Promise<void>[] = [];
    for (const id of missing) {
      const practice = id === PRACTICE_ROOM_ID;
      const state = createRoom({
        id,
        eventId: 'csi-event',
        name: practice ? 'Practice Room' : `Room ${id}`,
        seed: `${id}-${Date.now()}`,
        questions,
        ...(practice ? { settings: { practice: true, maxRounds: 3 } } : {}),
      });
      writes.push(
        set(ref(this.db, `rooms/${id}/snapshot`), {
          stateJson: JSON.stringify(state),
          eventsSeq: 0,
          eventsJson: '[]',
          updatedAt: Date.now(),
        }),
      );
      // Write-once host/judge credentials individually to match strict RTDB rules.
      writes.push(
        (async () => {
          const [hostSnap, judgeSnap] = await Promise.all([
            get(ref(this.db, `credentials/${id}/host`)),
            get(ref(this.db, `credentials/${id}/judge`)),
          ]);
          const credWrites: Promise<void>[] = [];
          if (!hostSnap.exists()) {
            credWrites.push(set(ref(this.db, `credentials/${id}/host`), DEFAULT_HOST_CODE));
          }
          if (!judgeSnap.exists()) {
            credWrites.push(set(ref(this.db, `credentials/${id}/judge`), DEFAULT_JUDGE_CODE));
          }
          await Promise.all(credWrites);
        })(),
      );
    }
    await Promise.all(writes);
  }

  private stopRoomSubscriptions(): void {
    this.roomUnsub?.();
    this.roomUnsub = null;
    this.cmdUnsub?.();
    this.cmdUnsub = null;
    this.chatUnsub?.();
    this.chatUnsub = null;
    this.presenceUnsub?.();
    this.presenceUnsub = null;
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    this.tickInFlight = false;
    if (this.watchdogTimer !== null) {
      window.clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    this.watchdogInFlight = false;
    this.lastWatchdogAt = 0;
    this.latestState = null;
    this.eventsSeq = 0;
    this.seenEventsSeq = 0;
    this.hasLoadedInitialSnap = false;
    this.processedCmds.clear();
    this.processedChats.clear();
  }

  private async refreshAllRooms(currentState: RoomState): Promise<void> {
    const ids = Array.from(new Set(['A', 'B', PRACTICE_ROOM_ID, currentState.id]));
    const snaps = await Promise.all(
      ids.map((id) => get(ref(this.db, `rooms/${id}/snapshot`))),
    );
    const list: RoomState[] = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i]!;
      if (id === currentState.id) {
        list.push(currentState);
      } else {
        const val = snaps[i]?.val() as { stateJson?: string } | null;
        if (val?.stateJson) {
          try {
            list.push(JSON.parse(val.stateJson) as RoomState);
          } catch {
            // ignore malformed room snapshot
          }
        }
      }
    }
    this.allRoomsCache = list.length > 0 ? list : [currentState];
  }

  private startRoomSession(session: Session & { userId: string }): void {
    this.stopRoomSubscriptions();
    this.currentSession = session;
    const roomId = session.roomId ?? 'A';

    // Track team online presence
    if (session.role === 'team' && session.teamId) {
      const presRef = ref(this.db, `rooms/${roomId}/presence/${session.teamId}`);
      void set(presRef, true);
      void onDisconnect(presRef).set(false);
    }

    // Listen to room state snapshots
    const snapRef = ref(this.db, `rooms/${roomId}/snapshot`);
    this.roomUnsub = onValue(snapRef, (snap) => {
      const val = snap.val() as { stateJson?: string; eventsSeq?: number; eventsJson?: string } | null;
      if (!val?.stateJson) return;
      try {
        const parsed = JSON.parse(val.stateJson) as RoomState;
        // Overlay live presence onto team.connected
        for (const [tid, online] of Object.entries(this.presenceMap)) {
          if (parsed.teams[tid]) parsed.teams[tid].connected = online;
        }
        this.latestState = parsed;
        const allRooms = this.allRoomsCache.some((r) => r.id === parsed.id)
          ? this.allRoomsCache.map((r) => (r.id === parsed.id ? parsed : r))
          : [parsed, ...this.allRoomsCache];
        this.allRoomsCache = allRooms;

        // Emit updated state BEFORE events so listeners inspecting view (e.g. me.mission)
        // always read the freshly committed snapshot.
        const view = viewFor(parsed, session.role as Role, session.teamId, Date.now(), allRooms);
        this.fire('state', view);

        const seq = val.eventsSeq ?? 0;
        this.eventsSeq = seq;
        if (!this.hasLoadedInitialSnap) {
          // Seed sequence on first snapshot after join/reconnect so stale events never replay,
          // while every subsequent live event batch (including Turn 1) always fires.
          this.hasLoadedInitialSnap = true;
          this.seenEventsSeq = seq;
        } else if (seq > this.seenEventsSeq) {
          this.seenEventsSeq = seq;
          if (val.eventsJson) {
            const fresh = JSON.parse(val.eventsJson) as GameEvent[];
            if (fresh.length > 0) this.fire('events', fresh);
          }
        } else if (seq < this.seenEventsSeq) {
          this.seenEventsSeq = seq;
        }
      } catch {
        // ignore parse errors
      }
    });

    // Listen to team presence map
    this.presenceUnsub = onValue(ref(this.db, `rooms/${roomId}/presence`), (snap) => {
      const raw = (snap.val() as Record<string, boolean> | null) ?? {};
      this.presenceMap = raw;
      if (this.latestState) {
        for (const [tid, online] of Object.entries(raw)) {
          if (this.latestState.teams[tid]) this.latestState.teams[tid].connected = online;
        }
        const view = viewFor(this.latestState, session.role as Role, session.teamId, Date.now(), this.allRoomsCache);
        this.fire('state', view);
      }
    });

    // Host runs the authoritative game engine & timer loop
    if (session.role === 'host') {
      void this.refreshAllRooms(
        this.latestState ??
          createRoom({ id: roomId, eventId: 'csi-event', name: `Room ${roomId}`, seed: `${roomId}-init`, questions: [] }),
      );

      this.cmdUnsub = onChildAdded(ref(this.db, `rooms/${roomId}/commands`), async (snap) => {
        const key = snap.key;
        const payload = snap.val() as PendingCommand | null;
        if (!key || !payload || this.processedCmds.has(payload.commandId)) return;
        this.processedCmds.add(payload.commandId);

        let ackPayload: { ok: boolean; error?: { code: string; message: string } } = {
          ok: false,
          error: { code: 'TX_ABORTED', message: 'Could not apply action, please try again' },
        };
        if (!maySend(payload.role, payload.command.type)) {
          ackPayload = { ok: false, error: { code: 'FORBIDDEN', message: 'Your role cannot perform that action' } };
          await set(ref(this.db, `rooms/${roomId}/acks/${payload.commandId}`), ackPayload);
          await remove(ref(this.db, `rooms/${roomId}/commands/${key}`));
          return;
        }
        if (!actsAsSelf(payload.role, payload.teamId, payload.command)) {
          ackPayload = { ok: false, error: { code: 'FORBIDDEN', message: 'A team may only act as itself' } };
          await set(ref(this.db, `rooms/${roomId}/acks/${payload.commandId}`), ackPayload);
          await remove(ref(this.db, `rooms/${roomId}/commands/${key}`));
          return;
        }
        await runTransaction(
          snapRef,
          (current: { stateJson?: string; eventsSeq?: number; eventsJson?: string } | null) => {
            if (!current?.stateJson) return current;
            const curState = JSON.parse(current.stateJson) as RoomState;
            const result = apply(curState, payload.command, Date.now());
            if (!result.ok) {
              ackPayload = {
                ok: false,
                error: { code: result.error.code, message: result.error.message },
              };
              return undefined;
            }
            ackPayload = { ok: true };
            const nextSeq = (current.eventsSeq ?? this.eventsSeq) + (result.events.length > 0 ? 1 : 0);
            return {
              stateJson: JSON.stringify(result.state),
              eventsSeq: nextSeq,
              eventsJson: JSON.stringify(result.events),
              updatedAt: Date.now(),
            };
          },
          { applyLocally: false },
        );
        await set(ref(this.db, `rooms/${roomId}/acks/${payload.commandId}`), ackPayload);
        await remove(ref(this.db, `rooms/${roomId}/commands/${key}`));
      });

      this.chatUnsub = onChildAdded(ref(this.db, `rooms/${roomId}/chatQueue`), async (snap) => {
        const key = snap.key;
        const item = snap.val() as PendingChat | null;
        if (!key || !item || this.processedChats.has(key)) return;
        this.processedChats.add(key);

        if (item.action === 'send' && item.text) {
          const clean = sanitizeChat(item.text.trim().slice(0, 200));
          if (clean) {
            await runTransaction(
              snapRef,
              (current: { stateJson?: string; eventsSeq?: number; eventsJson?: string } | null) => {
                if (!current?.stateJson) return current;
                const curState = JSON.parse(current.stateJson) as RoomState;
                curState.chat.push({
                  id: item.id,
                  roomId,
                  teamId: item.teamId ?? null,
                  authorName: item.authorName ?? 'Player',
                  text: clean,
                  at: item.at,
                  deleted: false,
                });
                if (curState.chat.length > 100) curState.chat.splice(0, curState.chat.length - 100);
                return {
                  stateJson: JSON.stringify(curState),
                  eventsSeq: current.eventsSeq ?? this.eventsSeq,
                  eventsJson: '[]',
                  updatedAt: Date.now(),
                };
              },
              { applyLocally: false },
            );
          }
        } else if (item.action === 'delete' && item.msgId) {
          await runTransaction(
            snapRef,
            (current: { stateJson?: string; eventsSeq?: number; eventsJson?: string } | null) => {
              if (!current?.stateJson) return current;
              const curState = JSON.parse(current.stateJson) as RoomState;
              const target = curState.chat.find((m) => m.id === item.msgId);
              if (!target) return undefined;
              target.deleted = true;
              return {
                stateJson: JSON.stringify(curState),
                eventsSeq: current.eventsSeq ?? this.eventsSeq,
                eventsJson: '[]',
                updatedAt: Date.now(),
              };
            },
            { applyLocally: false },
          );
        }
        await remove(ref(this.db, `rooms/${roomId}/chatQueue/${key}`));
      });

      this.tickTimer = window.setInterval(() => {
        if (this.tickInFlight) return;
        const state = this.latestState;
        if (!state || state.paused) return;
        const now = Date.now();
        const due =
          (state.auction && now >= state.auction.deadline) ||
          (state.hackathon && now >= state.hackathon.deadline) ||
          (state.turn && state.stage === 'PLAY' && now >= state.turn.deadline) ||
          Object.values(state.debts).some((d) => now >= d.deadline) ||
          state.trades.some((t) => (t.status === 'open' || t.status === 'countered') && now >= t.deadline);
        if (!due) return;

        this.tickInFlight = true;
        void runTransaction(
          snapRef,
          (current: { stateJson?: string; eventsSeq?: number; eventsJson?: string } | null) => {
            if (!current?.stateJson) return current;
            const curState = JSON.parse(current.stateJson) as RoomState;
            if (curState.paused) return undefined;
            const txNow = Date.now();
            const result = apply(curState, { type: 'TICK' }, txNow);
            if (!result.ok) return undefined;
            const next = result.state;
            const changed =
              result.events.length > 0 ||
              next.stage !== curState.stage ||
              JSON.stringify(next.turn) !== JSON.stringify(curState.turn) ||
              JSON.stringify(next.auction) !== JSON.stringify(curState.auction) ||
              JSON.stringify(next.debts) !== JSON.stringify(curState.debts) ||
              JSON.stringify(next.hackathon) !== JSON.stringify(curState.hackathon) ||
              JSON.stringify(next.trades) !== JSON.stringify(curState.trades);
            if (!changed) return undefined;
            return {
              stateJson: JSON.stringify(next),
              eventsSeq: (current.eventsSeq ?? this.eventsSeq) + (result.events.length > 0 ? 1 : 0),
              eventsJson: JSON.stringify(result.events),
              updatedAt: txNow,
            };
          },
          { applyLocally: false },
        ).finally(() => {
          this.tickInFlight = false;
        });
      }, 300);
    } else {
      // Deadline watchdog: settles auctions/timers immediately at 0s even if Host tab is backgrounded.
      this.watchdogTimer = window.setInterval(() => {
        if (this.watchdogInFlight) return;
        const state = this.latestState;
        if (!state || state.paused || state.stage !== 'PLAY') return;
        const now = Date.now();
        if (now - this.lastWatchdogAt < 900) return;

        const overdueDeadline =
          (state.auction && now >= state.auction.deadline + 100 ? state.auction.deadline : null) ??
          (state.hackathon && now >= state.hackathon.deadline + 400 ? state.hackathon.deadline : null) ??
          (state.turn && now >= state.turn.deadline + 900 ? state.turn.deadline : null) ??
          Object.values(state.debts).find((d) => now >= d.deadline + 700)?.deadline ??
          null;
        if (overdueDeadline === null) return;

        this.lastWatchdogAt = now;
        this.watchdogInFlight = true;
        void runTransaction(
          snapRef,
          (current: { stateJson?: string; eventsSeq?: number; eventsJson?: string } | null) => {
            if (!current?.stateJson) return current;
            const curState = JSON.parse(current.stateJson) as RoomState;
            if (curState.paused || curState.stage !== 'PLAY') return undefined;
            const txNow = Date.now();
            const tickRes = apply(curState, { type: 'TICK' }, txNow);
            if (!tickRes.ok) return undefined;
            const next = tickRes.state;
            const changed =
              tickRes.events.length > 0 ||
              next.stage !== curState.stage ||
              JSON.stringify(next.turn) !== JSON.stringify(curState.turn) ||
              JSON.stringify(next.auction) !== JSON.stringify(curState.auction) ||
              JSON.stringify(next.debts) !== JSON.stringify(curState.debts) ||
              JSON.stringify(next.hackathon) !== JSON.stringify(curState.hackathon) ||
              JSON.stringify(next.trades) !== JSON.stringify(curState.trades);
            if (!changed) return undefined;
            return {
              stateJson: JSON.stringify(next),
              eventsSeq: (current.eventsSeq ?? this.eventsSeq) + (tickRes.events.length > 0 ? 1 : 0),
              eventsJson: JSON.stringify(tickRes.events),
              updatedAt: txNow,
            };
          },
          { applyLocally: false },
        ).finally(() => {
          this.watchdogInFlight = false;
        });
      }, 300);
    }
  }

  async emitRequest<T>(event: string, payload: unknown): Promise<T> {
    if (event === 'rooms') {
      await this.ensureDefaultRooms();
      const ids = ['A', 'B', PRACTICE_ROOM_ID];
      const snaps = await Promise.all(
        ids.map((id) => get(ref(this.db, `rooms/${id}/snapshot`))),
      );
      const list: { id: string; name: string; practice: boolean }[] = [];
      for (const snap of snaps) {
        const val = snap.val() as { stateJson?: string } | null;
        if (val?.stateJson) {
          try {
            const s = JSON.parse(val.stateJson) as RoomState;
            list.push({ id: s.id, name: s.name, practice: Boolean(s.settings.practice) });
          } catch {
            // ignore
          }
        }
      }
      return list as T;
    }

    if (event === 'login') {
      await this.ensureDefaultRooms();
      const req = payload as { role: Role; roomId?: string; teamId?: string; secret?: string; name?: string };
      const roomId = req.roomId ?? 'A';
      const secret = (req.secret ?? '').trim();

      if (req.role === 'host') {
        const expected = ((await get(ref(this.db, `credentials/${roomId}/host`))).val() as string | null) ?? DEFAULT_HOST_CODE;
        if (secret !== expected) return { ok: false, error: 'Wrong host passcode' } as T;
      } else if (req.role === 'judge') {
        if (!req.name?.trim()) return { ok: false, error: 'Enter your judge name' } as T;
        const expected = ((await get(ref(this.db, `credentials/${roomId}/judge`))).val() as string | null) ?? DEFAULT_JUDGE_CODE;
        if (secret !== expected) return { ok: false, error: 'Wrong judge passcode' } as T;
      } else if (req.role === 'team') {
        if (!req.teamId) return { ok: false, error: 'Enter your Team ID' } as T;
        const snap = await get(ref(this.db, `rooms/${roomId}/snapshot`));
        const stateJson = (snap.val() as { stateJson?: string } | null)?.stateJson;
        if (!stateJson) return { ok: false, error: 'Room not found' } as T;
        const state = JSON.parse(stateJson) as RoomState;
        if (!state.teams[req.teamId]) return { ok: false, error: 'Team not found in this room. Ask the host to set up teams first.' } as T;
        const savedPin = (await get(ref(this.db, `credentials/${roomId}/teams/${req.teamId}`))).val() as string | null;
        if (savedPin && secret !== savedPin) return { ok: false, error: 'Wrong team PIN' } as T;
        if (!savedPin && secret !== '1234' && secret !== req.teamId) {
          // If host hasn't set a custom PIN yet, accept '1234' or register first PIN
          if (secret.length < 4) return { ok: false, error: 'Enter at least a 4-character team PIN' } as T;
          await set(ref(this.db, `credentials/${roomId}/teams/${req.teamId}`), secret);
        }
      }

      const token = randomToken();
      const userId =
        req.role === 'judge'
          ? `judge-${roomId}-${(req.name ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
          : `${req.role}-${req.teamId ?? roomId}`;
      const session: Session & { userId: string } = {
        token,
        role: req.role,
        roomId,
        ...(req.teamId ? { teamId: req.teamId } : {}),
        userId,
      };
      await set(ref(this.db, `sessions/${token}`), session);
      this.startRoomSession(session);
      return { ok: true, ...session } as T;
    }

    if (event === 'resume') {
      const { token } = payload as { token: string };
      const snap = await get(ref(this.db, `sessions/${token}`));
      const session = snap.val() as (Session & { userId: string }) | null;
      if (!session) return { ok: false, error: 'Session expired' } as T;
      this.startRoomSession(session);
      return { ok: true } as T;
    }

    if (event === 'team:pin') {
      const session = this.currentSession;
      if (!session?.roomId || session.role !== 'host') {
        return { ok: false, error: 'Only a host may set a team PIN' } as T;
      }
      const { teamId, pin } = payload as { teamId: string; pin: string };
      if ((pin ?? '').trim().length < 4) {
        return { ok: false, error: 'A PIN needs at least four characters' } as T;
      }
      await set(ref(this.db, `credentials/${session.roomId}/teams/${teamId}`), pin.trim());
      return { ok: true } as T;
    }

    if (event === 'chat') {
      const session = this.currentSession;
      if (!session?.roomId) return { ok: false, error: 'Sign in first' } as T;
      const { text } = payload as { text: string };
      const authorName =
        session.teamId && this.latestState?.teams[session.teamId]
          ? this.latestState.teams[session.teamId]!.name
          : session.role;
      await push(ref(this.db, `rooms/${session.roomId}/chatQueue`), {
        id: randomToken().slice(0, 12),
        action: 'send',
        teamId: session.teamId ?? null,
        authorName,
        text: text ?? '',
        at: Date.now(),
      } satisfies PendingChat);
      return { ok: true } as T;
    }

    if (event === 'chat:delete') {
      const session = this.currentSession;
      if (!session?.roomId || session.role !== 'host') {
        return { ok: false, error: 'Only a host may delete a message' } as T;
      }
      const { id } = payload as { id: string };
      await push(ref(this.db, `rooms/${session.roomId}/chatQueue`), {
        id: randomToken().slice(0, 12),
        action: 'delete',
        msgId: id,
        at: Date.now(),
      } satisfies PendingChat);
      return { ok: true } as T;
    }

    if (event === 'command') {
      const session = this.currentSession;
      if (!session?.roomId) {
        return { ok: false, error: { code: 'UNAUTHENTICATED', message: 'Sign in first' } } as T;
      }
      const { command } = payload as { commandId: string; command: Command };
      if (!maySend(session.role as Role, command.type)) {
        return { ok: false, error: { code: 'FORBIDDEN', message: 'Your role cannot perform that action' } } as T;
      }
      if (!actsAsSelf(session.role as Role, session.teamId, command)) {
        return { ok: false, error: { code: 'FORBIDDEN', message: 'A team may only act as itself' } } as T;
      }
      const roomId = session.roomId;
      const snapRef = ref(this.db, `rooms/${roomId}/snapshot`);

      // Apply atomically via Firebase transaction so any player/judge/host move
      // commits immediately without waiting on a backgrounded Host tab.
      let txResult: CommandAck = {
        ok: false,
        error: { code: 'TX_ABORTED', message: 'Could not apply action, please try again' },
      };
      await runTransaction(
        snapRef,
        (current: { stateJson?: string; eventsSeq?: number; eventsJson?: string } | null) => {
          if (!current?.stateJson) return current;
          const curState = JSON.parse(current.stateJson) as RoomState;
          const res = apply(curState, command, Date.now());
          if (!res.ok) {
            txResult = {
              ok: false,
              error: { code: res.error.code, message: res.error.message },
            };
            return undefined;
          }
          txResult = { ok: true };
          const nextSeq = (current.eventsSeq ?? this.eventsSeq) + (res.events.length > 0 ? 1 : 0);
          return {
            stateJson: JSON.stringify(res.state),
            eventsSeq: nextSeq,
            eventsJson: JSON.stringify(res.events),
            updatedAt: Date.now(),
          };
        },
        { applyLocally: false },
      );
      return txResult as T;
    }

    return { ok: false, error: `Unknown event: ${event}` } as T;
  }
}

let instance: FirebaseSocketAdapter | null = null;

export function getFirebaseTransport(): FirebaseSocketAdapter {
  instance ??= new FirebaseSocketAdapter();
  return instance;
}

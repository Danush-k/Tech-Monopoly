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

const DEFAULT_HOST_CODE = import.meta.env['VITE_TM_HOST_CODE'] || 'host@ssn';
const DEFAULT_JUDGE_CODE = import.meta.env['VITE_TM_JUDGE_CODE'] || 'judge';
const DEFAULT_ORGANISER_CODE = import.meta.env['VITE_TM_ORGANISER_CODE'] || 'organiser';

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
  private latestState: RoomState | null = null;
  private allRoomsCache: RoomState[] = [];
  private eventsSeq = 0;
  private seenEventsSeq = 0;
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
    const snap = await get(ref(this.db, 'rooms'));
    const existing = (snap.val() as Record<string, unknown> | null) ?? {};
    const defaultIds = ['A', 'B', PRACTICE_ROOM_ID];
    const missing = defaultIds.filter((id) => !existing[id] || !(existing[id] as Record<string, unknown>)['snapshot']);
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
      writes.push(
        set(ref(this.db, `credentials/${id}`), {
          host: DEFAULT_HOST_CODE,
          judge: DEFAULT_JUDGE_CODE,
        }),
      );
    }
    const orgSnap = await get(ref(this.db, 'credentials/organiser'));
    if (!orgSnap.exists()) {
      writes.push(set(ref(this.db, 'credentials/organiser'), DEFAULT_ORGANISER_CODE));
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
    this.latestState = null;
    this.eventsSeq = 0;
    this.seenEventsSeq = 0;
    this.processedCmds.clear();
    this.processedChats.clear();
  }

  private async refreshAllRooms(currentState: RoomState): Promise<void> {
    const snap = await get(ref(this.db, 'rooms'));
    const raw = (snap.val() as Record<string, { snapshot?: { stateJson?: string } }> | null) ?? {};
    const list: RoomState[] = [];
    for (const [id, entry] of Object.entries(raw)) {
      if (id === currentState.id) {
        list.push(currentState);
      } else if (entry?.snapshot?.stateJson) {
        try {
          list.push(JSON.parse(entry.snapshot.stateJson) as RoomState);
        } catch {
          // ignore malformed room snapshot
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
        const seq = val.eventsSeq ?? 0;
        this.eventsSeq = seq;
        if (seq > this.seenEventsSeq) {
          this.seenEventsSeq = seq;
          if (val.eventsJson) {
            const fresh = JSON.parse(val.eventsJson) as GameEvent[];
            if (fresh.length > 0) this.fire('events', fresh);
          }
        } else if (seq < this.seenEventsSeq) {
          this.seenEventsSeq = seq;
        }

        const allRooms = this.allRoomsCache.some((r) => r.id === parsed.id)
          ? this.allRoomsCache.map((r) => (r.id === parsed.id ? parsed : r))
          : [parsed, ...this.allRoomsCache];
        this.allRoomsCache = allRooms;

        const view = viewFor(parsed, session.role as Role, session.teamId, Date.now(), allRooms);
        this.fire('state', view);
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

    // Host / Organiser runs the authoritative game engine & timer loop
    if (session.role === 'host' || session.role === 'organiser') {
      void this.refreshAllRooms(
        this.latestState ??
          createRoom({ id: roomId, eventId: 'csi-event', name: `Room ${roomId}`, seed: `${roomId}-init`, questions: [] }),
      );

      this.cmdUnsub = onChildAdded(ref(this.db, `rooms/${roomId}/commands`), async (snap) => {
        const key = snap.key;
        const payload = snap.val() as PendingCommand | null;
        if (!key || !payload || this.processedCmds.has(payload.commandId)) return;
        this.processedCmds.add(payload.commandId);

        let state = this.latestState;
        if (!state) {
          const curSnap = await get(snapRef);
          const curVal = curSnap.val() as { stateJson?: string } | null;
          if (curVal?.stateJson) state = JSON.parse(curVal.stateJson) as RoomState;
        }
        if (!state) return;

        const result = apply(state, payload.command, Date.now());
        if (result.ok) {
          this.latestState = result.state;
          this.eventsSeq += 1;
          await set(snapRef, {
            stateJson: JSON.stringify(result.state),
            eventsSeq: this.eventsSeq,
            eventsJson: JSON.stringify(result.events),
            updatedAt: Date.now(),
          });
        }
        await set(ref(this.db, `rooms/${roomId}/acks/${payload.commandId}`), {
          ok: result.ok,
          ...(result.ok ? {} : { error: { code: result.error.code, message: result.error.message } }),
        });
        await remove(ref(this.db, `rooms/${roomId}/commands/${key}`));
      });

      this.chatUnsub = onChildAdded(ref(this.db, `rooms/${roomId}/chatQueue`), async (snap) => {
        const key = snap.key;
        const item = snap.val() as PendingChat | null;
        if (!key || !item || this.processedChats.has(key)) return;
        this.processedChats.add(key);

        const state = this.latestState;
        if (state) {
          if (item.action === 'send' && item.text) {
            const clean = sanitizeChat(item.text.trim().slice(0, 200));
            if (clean) {
              state.chat.push({
                id: item.id,
                roomId,
                teamId: item.teamId ?? null,
                authorName: item.authorName ?? 'Player',
                text: clean,
                at: item.at,
                deleted: false,
              });
              if (state.chat.length > 100) state.chat.splice(0, state.chat.length - 100);
              await set(snapRef, {
                stateJson: JSON.stringify(state),
                eventsSeq: this.eventsSeq,
                eventsJson: '[]',
                updatedAt: Date.now(),
              });
            }
          } else if (item.action === 'delete' && item.msgId) {
            const target = state.chat.find((m) => m.id === item.msgId);
            if (target) {
              target.deleted = true;
              await set(snapRef, {
                stateJson: JSON.stringify(state),
                eventsSeq: this.eventsSeq,
                eventsJson: '[]',
                updatedAt: Date.now(),
              });
            }
          }
        }
        await remove(ref(this.db, `rooms/${roomId}/chatQueue/${key}`));
      });

      this.tickTimer = window.setInterval(() => {
        const state = this.latestState;
        if (!state) return;
        const result = apply(state, { type: 'TICK' }, Date.now());
        if (!result.ok) return;
        const next = result.state;
        const changed =
          result.events.length > 0 ||
          next.stage !== state.stage ||
          JSON.stringify(next.turn) !== JSON.stringify(state.turn) ||
          JSON.stringify(next.auction) !== JSON.stringify(state.auction) ||
          JSON.stringify(next.debts) !== JSON.stringify(state.debts) ||
          JSON.stringify(next.hackathon) !== JSON.stringify(state.hackathon) ||
          JSON.stringify(next.trades) !== JSON.stringify(state.trades);
        if (changed) {
          this.latestState = next;
          if (result.events.length > 0) this.eventsSeq += 1;
          void set(snapRef, {
            stateJson: JSON.stringify(next),
            eventsSeq: this.eventsSeq,
            eventsJson: JSON.stringify(result.events),
            updatedAt: Date.now(),
          });
        }
      }, 1000);
    }
  }

  async emitRequest<T>(event: string, payload: unknown): Promise<T> {
    if (event === 'rooms') {
      await this.ensureDefaultRooms();
      const [roomsSnap, credsSnap] = await Promise.all([
        get(ref(this.db, 'rooms')),
        get(ref(this.db, 'credentials')),
      ]);
      const raw = (roomsSnap.val() as Record<string, { snapshot?: { stateJson?: string } }> | null) ?? {};
      const creds = (credsSnap.val() as Record<string, { roomPin?: string }> | null) ?? {};
      const list: {
        id: string;
        name: string;
        practice: boolean;
        teamCount: number;
        maxTeams: number;
        stage: string;
        hasPin: boolean;
        teams: { id: string; name: string }[];
      }[] = [];
      for (const [id, entry] of Object.entries(raw)) {
        if (entry?.snapshot?.stateJson) {
          try {
            const s = JSON.parse(entry.snapshot.stateJson) as RoomState;
            const activeTeams = Object.values(s.teams)
              .filter((t) => t.status !== 'removed')
              .sort((a, b) => a.order - b.order);
            list.push({
              id: s.id,
              name: s.name,
              practice: Boolean(s.settings.practice),
              teamCount: activeTeams.length,
              maxTeams: s.settings.maxTeams ?? 6,
              stage: s.stage,
              hasPin: Boolean(creds[id]?.roomPin),
              teams: activeTeams.map((t) => ({ id: t.id, name: t.name })),
            });
          } catch {
            // ignore
          }
        }
      }
      list.sort((a, b) => {
        if (a.practice !== b.practice) return a.practice ? 1 : -1;
        return a.id.localeCompare(b.id);
      });
      return list as T;
    }

    if (event === 'room:create') {
      await this.ensureDefaultRooms();
      const req = payload as { roomId?: string; roomPin?: string; secret?: string };
      const secret = (req.secret ?? '').trim();
      if (secret !== DEFAULT_HOST_CODE) {
        return { ok: false, error: 'Wrong host passcode' } as T;
      }
      const cleanId = (req.roomId ?? '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 12);
      if (cleanId.length < 2) {
        return { ok: false, error: 'Room code must be at least 2 characters (e.g. HALL-A)' } as T;
      }
      const existing = await get(ref(this.db, `rooms/${cleanId}/snapshot`));
      if (existing.exists()) {
        return { ok: false, error: `Room ${cleanId} already exists` } as T;
      }
      const roomPin = (req.roomPin ?? '').trim();
      if (roomPin && roomPin.length < 4) {
        return { ok: false, error: 'Room PIN must be at least 4 characters (or leave blank)' } as T;
      }

      const questions = getQuestions([cleanId, 'A']);
      const state = createRoom({
        id: cleanId,
        eventId: 'csi-event',
        name: `Room ${cleanId}`,
        seed: `${cleanId}-${Date.now()}`,
        questions,
      });
      await set(ref(this.db, `rooms/${cleanId}/snapshot`), {
        stateJson: JSON.stringify(state),
        eventsSeq: 0,
        eventsJson: '[]',
        updatedAt: Date.now(),
      });
      await set(ref(this.db, `credentials/${cleanId}`), {
        host: secret,
        judge: DEFAULT_JUDGE_CODE,
        ...(roomPin ? { roomPin } : {}),
      });

      const token = randomToken();
      const session: Session & { userId: string } = {
        token,
        role: 'host',
        roomId: cleanId,
        userId: `host-${cleanId}`,
      };
      await set(ref(this.db, `sessions/${token}`), session);
      this.startRoomSession(session);
      return { ok: true, ...session } as T;
    }

    if (event === 'login') {
      await this.ensureDefaultRooms();
      const req = payload as {
        role: Role;
        roomId?: string;
        teamId?: string;
        teamName?: string;
        roomPin?: string;
        action?: 'create' | 'join';
        secret?: string;
        name?: string;
      };
      const roomId = (req.roomId ?? 'A').trim().toUpperCase();
      const secret = (req.secret ?? '').trim();
      let resolvedTeamId = req.teamId?.trim();

      if (req.role === 'organiser') {
        const expected = ((await get(ref(this.db, 'credentials/organiser'))).val() as string | null) ?? DEFAULT_ORGANISER_CODE;
        if (secret !== expected) return { ok: false, error: 'Wrong organiser passcode' } as T;
      } else if (req.role === 'host') {
        const expected = ((await get(ref(this.db, `credentials/${roomId}/host`))).val() as string | null) ?? DEFAULT_HOST_CODE;
        if (secret !== expected && secret !== DEFAULT_HOST_CODE) return { ok: false, error: 'Wrong host passcode' } as T;
      } else if (req.role === 'judge') {
        if (!req.name?.trim()) return { ok: false, error: 'Enter your judge name' } as T;
        const expected = ((await get(ref(this.db, `credentials/${roomId}/judge`))).val() as string | null) ?? DEFAULT_JUDGE_CODE;
        if (secret !== expected) return { ok: false, error: 'Wrong judge passcode' } as T;
      } else if (req.role === 'team') {
        const snapRef = ref(this.db, `rooms/${roomId}/snapshot`);
        const snap = await get(snapRef);
        const snapVal = snap.val() as { stateJson?: string; eventsSeq?: number } | null;
        if (!snapVal?.stateJson) return { ok: false, error: `Room ${roomId} not found` } as T;
        const state = JSON.parse(snapVal.stateJson) as RoomState;

        if (req.action === 'create') {
          const teamName = (req.teamName ?? '').trim().slice(0, 24);
          if (!teamName) return { ok: false, error: 'Enter a team name' } as T;
          if (secret.length < 4) return { ok: false, error: 'Choose a Team PIN of at least 4 characters' } as T;
          if (state.stage !== 'LOBBY') return { ok: false, error: 'Game already started — join an existing team instead' } as T;

          const requiredRoomPin = (await get(ref(this.db, `credentials/${roomId}/roomPin`))).val() as string | null;
          if (requiredRoomPin && (req.roomPin ?? '').trim() !== requiredRoomPin) {
            return { ok: false, error: 'Wrong Room PIN (ask the Host for the room PIN)' } as T;
          }

          const activeTeams = Object.values(state.teams).filter((t) => t.status !== 'removed');
          const cap = Math.min(6, state.settings.maxTeams ?? 6);
          if (activeTeams.length >= cap) {
            return { ok: false, error: `Room is full (max ${cap} teams)` } as T;
          }

          const usedIds = new Set(Object.keys(state.teams));
          let nextId = '';
          for (let i = 1; i <= 6; i += 1) {
            const candidate = `T${i}`;
            if (!usedIds.has(candidate)) {
              nextId = candidate;
              break;
            }
          }
          if (!nextId) return { ok: false, error: 'No team slots left in this room' } as T;

          const result = apply(state, { type: 'ADD_TEAM', teamId: nextId, name: teamName }, Date.now());
          if (!result.ok) {
            return { ok: false, error: result.error.message } as T;
          }
          const nextSeq = (snapVal.eventsSeq ?? 0) + 1;
          await set(snapRef, {
            stateJson: JSON.stringify(result.state),
            eventsSeq: nextSeq,
            eventsJson: JSON.stringify(result.events),
            updatedAt: Date.now(),
          });
          await set(ref(this.db, `credentials/${roomId}/teams/${nextId}`), secret);
          resolvedTeamId = nextId;
        } else {
          if (!resolvedTeamId) return { ok: false, error: 'Select or enter your Team ID' } as T;
          if (!state.teams[resolvedTeamId]) {
            return { ok: false, error: 'Team not found in this room. Switch to "Create Team" to start one!' } as T;
          }
          const savedPin = (await get(ref(this.db, `credentials/${roomId}/teams/${resolvedTeamId}`))).val() as string | null;
          if (savedPin && secret !== savedPin) return { ok: false, error: 'Wrong team PIN' } as T;
          if (!savedPin && secret !== '1234' && secret !== resolvedTeamId) {
            if (secret.length < 4) return { ok: false, error: 'Enter at least a 4-character team PIN' } as T;
            await set(ref(this.db, `credentials/${roomId}/teams/${resolvedTeamId}`), secret);
          }
        }
      }

      const token = randomToken();
      const userId =
        req.role === 'judge'
          ? `judge-${roomId}-${(req.name ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
          : `${req.role}-${resolvedTeamId ?? roomId}`;
      const session: Session & { userId: string } = {
        token,
        role: req.role,
        roomId,
        ...(resolvedTeamId ? { teamId: resolvedTeamId } : {}),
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
      if (!session?.roomId || (session.role !== 'host' && session.role !== 'organiser')) {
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
      if (!session?.roomId || (session.role !== 'host' && session.role !== 'organiser')) {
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
      const { commandId, command } = payload as { commandId: string; command: Command };
      const roomId = session.roomId;

      // Host / Organiser can apply immediately without round-trip delay
      if ((session.role === 'host' || session.role === 'organiser') && this.latestState) {
        const result = apply(this.latestState, command, Date.now());
        if (result.ok) {
          this.latestState = result.state;
          this.eventsSeq += 1;
          await set(ref(this.db, `rooms/${roomId}/snapshot`), {
            stateJson: JSON.stringify(result.state),
            eventsSeq: this.eventsSeq,
            eventsJson: JSON.stringify(result.events),
            updatedAt: Date.now(),
          });
        }
        return (
          result.ok
            ? { ok: true }
            : { ok: false, error: { code: result.error.code, message: result.error.message } }
        ) as T;
      }

      // Players & Judges queue the command and await the Host's ack
      const ackRef = ref(this.db, `rooms/${roomId}/acks/${commandId}`);
      const ackPromise = new Promise<CommandAck>((resolve) => {
        let settled = false;
        const timer = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          unsub();
          resolve({
            ok: false,
            error: { code: 'HOST_OFFLINE', message: 'Host screen must be open to process moves' },
          });
        }, 6000);
        const unsub = onValue(ackRef, (snap) => {
          const val = snap.val() as CommandAck | null;
          if (!val || settled) return;
          settled = true;
          window.clearTimeout(timer);
          unsub();
          void remove(ackRef);
          resolve(val);
        });
      });

      await push(ref(this.db, `rooms/${roomId}/commands`), {
        commandId,
        command,
        role: session.role as Role,
        ...(session.teamId ? { teamId: session.teamId } : {}),
        userId: session.userId,
        at: Date.now(),
      } satisfies PendingCommand);

      return (await ackPromise) as T;
    }

    return { ok: false, error: `Unknown event: ${event}` } as T;
  }
}

let instance: FirebaseSocketAdapter | null = null;

export function getFirebaseTransport(): FirebaseSocketAdapter {
  instance ??= new FirebaseSocketAdapter();
  return instance;
}

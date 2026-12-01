import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { Server, type Socket } from 'socket.io';
import {
  MIN_TEAMS_TO_START,
  loadQuestions,
  type Command,
  type Question,
  type Role,
} from '@tm/shared';
import { RateLimiter, actsAsSelf, login, maySend, registerCredential } from './auth.js';
import { deleteChat, sendChat } from './chat.js';
import { Store } from './db.js';
import { RoomManager } from './room-manager.js';
import { viewFor } from './views.js';

const PORT = Number(process.env['PORT'] ?? 4000);
const TICK_MS = 250;
const DB_PATH = process.env['TM_DB'] ?? 'data/tech-monopoly.sqlite';

const store = new Store(DB_PATH);
const rooms = new RoomManager({ store });
const limiter = new RateLimiter();

// Bootstrap: restore rooms, or create the two default rooms on first run.
const restored = rooms.restore();
if (restored.length === 0) {
  const questions = loadStarterQuestions();
  for (const id of ['A', 'B']) {
    rooms.create({ id, eventId: 'csi-event', name: `Room ${id}`, questions });
  }
  registerCredential(store, 'organiser', process.env['TM_ORGANISER_CODE'] ?? 'organiser');
  for (const id of ['A', 'B']) {
    registerCredential(store, 'host', process.env['TM_HOST_CODE'] ?? 'host', id);
    registerCredential(store, 'judge', process.env['TM_JUDGE_CODE'] ?? 'judge', id);
  }
}

/** Loads and validates the shipped bank, printing the pre-event warnings. */
function loadStarterQuestions(): Question[] {
  try {
    const path = new URL('../../shared/data/questions.json', import.meta.url);
    const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
    const result = loadQuestions(raw, ['A', 'B']);
    for (const error of result.errors) console.error(`question bank: ${error}`);
    for (const warning of result.warnings) console.warn(`question bank: ${warning}`);
    return result.questions;
  } catch (error) {
    console.error('Could not read the question bank:', error);
    return [];
  }
}

const http = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.ids() }));
    return;
  }
  res.writeHead(404);
  res.end();
});

const io = new Server(http, {
  cors: { origin: process.env['TM_ORIGIN'] ?? '*' },
});

interface SocketSession {
  token: string;
  role: Role;
  roomId?: string;
  teamId?: string;
  userId: string;
}

const sessions = new WeakMap<Socket, SocketSession>();

function push(roomId: string): void {
  const state = rooms.get(roomId);
  if (!state) return;
  const now = Date.now();
  for (const [, socket] of io.of('/').sockets) {
    const session = sessions.get(socket);
    if (!session || session.roomId !== roomId) continue;
    socket.emit('state', viewFor(state, session.role, session.teamId, now));
  }
}

rooms.onEvents((roomId, events) => {
  push(roomId);
  io.to(roomId).emit('events', events);
});

io.on('connection', (socket) => {
  socket.on('login', (payload: { role: Role; roomId?: string; teamId?: string; secret: string }, ack?: (r: unknown) => void) => {
    const key = `${socket.handshake.address}:${payload?.role ?? 'unknown'}`;
    const result = login(store, limiter, payload, key);
    if (!result.ok || !result.token || !result.role) {
      ack?.({ ok: false, error: result.error });
      return;
    }
    const session: SocketSession = {
      token: result.token,
      role: result.role,
      ...(result.roomId ? { roomId: result.roomId } : {}),
      ...(result.teamId ? { teamId: result.teamId } : {}),
      userId: `${result.role}-${result.teamId ?? result.roomId ?? 'global'}`,
    };
    sessions.set(socket, session);
    if (session.roomId) {
      void socket.join(session.roomId);
      markConnected(session, true);
    }
    ack?.({ ok: true, token: session.token, role: session.role, roomId: session.roomId, teamId: session.teamId });
    if (session.roomId) push(session.roomId);
  });

  // Reconnecting with an existing token restores the full state.
  socket.on('resume', (payload: { token: string }, ack?: (r: unknown) => void) => {
    const stored = store.findSession(payload?.token ?? '');
    if (!stored) {
      ack?.({ ok: false, error: 'That session has expired. Sign in again.' });
      return;
    }
    const session: SocketSession = {
      token: stored.token,
      role: stored.role as Role,
      ...(stored.roomId ? { roomId: stored.roomId } : {}),
      ...(stored.teamId ? { teamId: stored.teamId } : {}),
      userId: stored.userId,
    };
    sessions.set(socket, session);
    if (session.roomId) {
      void socket.join(session.roomId);
      markConnected(session, true);
    }
    ack?.({ ok: true, role: session.role, roomId: session.roomId, teamId: session.teamId });
    if (session.roomId) push(session.roomId);
  });

  socket.on('command', async (payload: { commandId: string; command: Command }, ack?: (r: unknown) => void) => {
    const session = sessions.get(socket);
    if (!session?.roomId) {
      ack?.({ ok: false, error: { code: 'NO_SESSION', message: 'Sign in first' } });
      return;
    }
    const command = payload?.command;
    if (!command || typeof command.type !== 'string') {
      ack?.({ ok: false, error: { code: 'INVALID_INPUT', message: 'Malformed command' } });
      return;
    }
    if (!maySend(session.role, command.type)) {
      ack?.({ ok: false, error: { code: 'FORBIDDEN', message: 'Your role cannot do that' } });
      return;
    }
    if (!actsAsSelf(session.role, session.teamId, (command as { teamId?: unknown }).teamId)) {
      ack?.({ ok: false, error: { code: 'FORBIDDEN', message: 'You may only act as your own team' } });
      return;
    }
    const outcome = await rooms.submit(session.roomId, payload.commandId ?? `${Date.now()}`, command);
    ack?.(outcome);
    if (outcome.ok) push(session.roomId);
  });

  socket.on('chat', (payload: { text: string }, ack?: (r: unknown) => void) => {
    const session = sessions.get(socket);
    const state = session?.roomId ? rooms.get(session.roomId) : undefined;
    if (!session || !state) {
      ack?.({ ok: false, error: 'Sign in first' });
      return;
    }
    const name = session.teamId ? (state.teams[session.teamId]?.name ?? session.role) : session.role;
    const result = sendChat(
      state,
      { teamId: session.teamId ?? null, name, key: session.token },
      payload?.text ?? '',
      Date.now(),
    );
    ack?.(result.ok ? { ok: true } : { ok: false, error: result.error });
    if (result.ok) push(session.roomId!);
  });

  socket.on('chat:delete', (payload: { id: string }, ack?: (r: unknown) => void) => {
    const session = sessions.get(socket);
    const state = session?.roomId ? rooms.get(session.roomId) : undefined;
    if (!session || !state || (session.role !== 'host' && session.role !== 'organiser')) {
      ack?.({ ok: false, error: 'Only a host may delete a message' });
      return;
    }
    const done = deleteChat(state, payload?.id ?? '');
    ack?.({ ok: done });
    if (done) push(session.roomId!);
  });

  socket.on('disconnect', () => {
    const session = sessions.get(socket);
    if (session) markConnected(session, false);
  });
});

/** Timers keep running for a disconnected team; the defaults apply. */
function markConnected(session: SocketSession, connected: boolean): void {
  if (!session.roomId || !session.teamId || session.role !== 'team') return;
  void rooms.submit(session.roomId, `conn-${session.teamId}-${connected}-${Date.now()}`, {
    type: 'SET_CONNECTED',
    teamId: session.teamId,
    connected,
  });
}

setInterval(() => {
  void rooms.tickAll();
}, TICK_MS);

http.listen(PORT, () => {
  console.log(`Tech Monopoly server listening on ${PORT}`);
  console.log(`Rooms: ${rooms.ids().join(', ') || 'none'} (minimum ${MIN_TEAMS_TO_START} teams to start)`);
});

export { io, rooms, store };

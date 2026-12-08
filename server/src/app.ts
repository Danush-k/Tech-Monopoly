import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server as HttpServer, type ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, type Socket } from 'socket.io';
import type { Command, Role } from '@tm/shared';
import { RateLimiter, actsAsSelf, login, maySend, needsOrganiser, registerCredential } from './auth.js';
import { deleteChat, sendChat } from './chat.js';
import type { Store } from './db.js';
import { RoomManager } from './room-manager.js';
import { viewFor } from './views.js';

const TICK_MS = 250;

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

const DEFAULT_CLIENT_DIST = resolve(fileURLToPath(new URL('../../client/dist', import.meta.url)));

function serveStaticClient(req: IncomingMessage, res: ServerResponse, distDir: string): boolean {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const indexFile = resolve(distDir, 'index.html');
  if (!existsSync(indexFile)) return false;

  const rawPath = (req.url ?? '/').split('?')[0] || '/';
  let decodedPath = '/';
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    res.writeHead(400);
    res.end();
    return true;
  }

  const rel = decodedPath.replace(/^\/+/, '');
  const candidate = rel ? resolve(distDir, rel) : indexFile;
  const isInside = candidate === distDir || candidate.startsWith(distDir + sep);
  if (!isInside) {
    res.writeHead(403);
    res.end();
    return true;
  }

  let target = candidate;
  let isAsset = false;
  if (!existsSync(target) || !statSync(target).isFile()) {
    if (extname(rel)) return false;
    target = indexFile;
  } else {
    isAsset = rel.startsWith('assets/');
  }

  const ext = extname(target).toLowerCase();
  res.writeHead(200, {
    'content-type': MIME_TYPES[ext] ?? 'application/octet-stream',
    'cache-control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  res.end(readFileSync(target));
  return true;
}

export interface AppOptions {
  store: Store;
  rooms: RoomManager;
  origin?: string;
  tickMs?: number;
}

export interface App {
  http: HttpServer;
  io: Server;
  rooms: RoomManager;
  store: Store;
  listen(port: number): Promise<number>;
  close(): Promise<void>;
}

interface SocketSession {
  token: string;
  role: Role;
  roomId?: string;
  teamId?: string;
  userId: string;
}

/** Builds the whole socket gateway. Tests boot it on an ephemeral port. */
export function createApp(options: AppOptions): App {
  const { store, rooms } = options;
  const limiter = new RateLimiter();
  const sessions = new WeakMap<Socket, SocketSession>();

  const http = createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, rooms: rooms.ids() }));
      return;
    }
    if (serveStaticClient(req, res, DEFAULT_CLIENT_DIST)) return;
    res.writeHead(404);
    res.end();
  });

  const io = new Server(http, { cors: { origin: options.origin ?? '*' } });

  const push = (roomId: string): void => {
    const state = rooms.get(roomId);
    if (!state) return;
    const now = Date.now();
    const allRooms = rooms.ids().map((id) => rooms.get(id)).filter((r): r is NonNullable<typeof r> => r !== undefined);
    for (const [, socket] of io.of('/').sockets) {
      const session = sessions.get(socket);
      if (!session || session.roomId !== roomId) continue;
      socket.emit('state', viewFor(state, session.role, session.teamId, now, allRooms));
    }
  };

  rooms.onEvents((roomId, events) => {
    push(roomId);
    io.to(roomId).emit('events', events);
  });

  /** Timers keep running for a disconnected team; the defaults apply. */
  const markConnected = (session: SocketSession, connected: boolean): void => {
    if (!session.roomId || !session.teamId || session.role !== 'team') return;
    const roomId = session.roomId;
    void rooms
      .submit(roomId, `conn-${session.teamId}-${connected}-${Date.now()}`, {
        type: 'SET_CONNECTED',
        teamId: session.teamId,
        connected,
      })
      // SET_CONNECTED emits no game event, so nothing else would tell the other
      // screens. Push the new state ourselves so online dots are never stale.
      .then((outcome) => {
        if (outcome.ok) push(roomId);
      });
  };

  const attach = (socket: Socket, session: SocketSession): void => {
    sessions.set(socket, session);
    if (session.roomId) {
      void socket.join(session.roomId);
      markConnected(session, true);
    }
  };

  io.on('connection', (socket) => {
    socket.on('login', (payload: { role: Role; roomId?: string; teamId?: string; secret: string; name?: string }, ack?: (r: unknown) => void) => {
      const key = `${socket.handshake.address}:${payload?.role ?? 'unknown'}:${payload?.teamId ?? ''}`;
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
        userId: result.userId ?? `${result.role}-${result.teamId ?? result.roomId ?? 'global'}`,
      };
      attach(socket, session);
      ack?.({ ok: true, token: session.token, role: session.role, roomId: session.roomId, teamId: session.teamId, userId: session.userId });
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
      attach(socket, session);
      ack?.({ ok: true, role: session.role, roomId: session.roomId, teamId: session.teamId, userId: session.userId });
      if (session.roomId) push(session.roomId);
    });

    socket.on('command', async (payload: { commandId: string; command: Command }, ack?: (r: unknown) => void) => {
      const session = sessions.get(socket);
      if (!session?.roomId) {
        ack?.({ ok: false, error: { code: 'NO_SESSION', message: 'Sign in first' } });
        return;
      }
      const sent = payload?.command;
      if (!sent || typeof sent.type !== 'string') {
        ack?.({ ok: false, error: { code: 'INVALID_INPUT', message: 'Malformed command' } });
        return;
      }
      // Marks are always recorded against the signed-in judge, never an id the browser chose.
      const command: Command = 'judgeId' in sent ? { ...sent, judgeId: session.userId } : sent;
      if (!maySend(session.role, command.type)) {
        ack?.({ ok: false, error: { code: 'FORBIDDEN', message: 'Your role cannot do that' } });
        return;
      }
      if (session.role !== 'organiser' && needsOrganiser(command)) {
        ack?.({ ok: false, error: { code: 'FORBIDDEN', message: 'Only the organiser can do that' } });
        return;
      }
      if (!actsAsSelf(session.role, session.teamId, (command as { teamId?: unknown }).teamId)) {
        ack?.({ ok: false, error: { code: 'FORBIDDEN', message: 'You may only act as your own team' } });
        return;
      }
      try {
        const outcome = await rooms.submit(session.roomId, payload.commandId ?? `${Date.now()}`, command);
        ack?.(outcome);
        if (outcome.ok) push(session.roomId);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        ack?.({ ok: false, error: { code: 'INTERNAL', message } });
      }
    });

    /** The sign-in page lists the rooms, practice room included. No secrets. */
    socket.on('rooms', (_payload: unknown, ack?: (r: unknown) => void) => {
      ack?.(
        rooms
          .ids()
          .map((id) => rooms.get(id))
          .filter((r): r is NonNullable<typeof r> => r !== undefined)
          .map((r) => ({ id: r.id, name: r.name, practice: r.settings.practice === true })),
      );
    });

    /** Hosts set each team's PIN; it is stored as a salted hash like any passcode. */
    socket.on('team:pin', (payload: { teamId: string; pin: string }, ack?: (r: unknown) => void) => {
      const session = sessions.get(socket);
      if (!session?.roomId || (session.role !== 'host' && session.role !== 'organiser')) {
        ack?.({ ok: false, error: 'Only a host may set a team PIN' });
        return;
      }
      const pin = (payload?.pin ?? '').trim();
      if (pin.length < 4) {
        ack?.({ ok: false, error: 'A PIN needs at least four characters' });
        return;
      }
      if (!rooms.get(session.roomId)?.teams[payload.teamId]) {
        ack?.({ ok: false, error: 'No such team in this room' });
        return;
      }
      registerCredential(store, 'team', pin, session.roomId, payload.teamId);
      ack?.({ ok: true });
    });

    socket.on('chat', (payload: { text: string }, ack?: (r: unknown) => void) => {
      const session = sessions.get(socket);
      const state = session?.roomId ? rooms.get(session.roomId) : undefined;
      if (!session || !state) {
        ack?.({ ok: false, error: 'Sign in first' });
        return;
      }
      const name = session.teamId ? (state.teams[session.teamId]?.name ?? session.role) : session.role;
      const result = sendChat(state, { teamId: session.teamId ?? null, name, key: session.token }, payload?.text ?? '', Date.now());
      ack?.(result.ok ? { ok: true } : { ok: false, error: result.error });
      if (result.ok && session.roomId) push(session.roomId);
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
      if (done && session.roomId) push(session.roomId);
    });

    socket.on('disconnect', () => {
      const session = sessions.get(socket);
      if (session) markConnected(session, false);
    });
  });

  const timer = setInterval(() => {
    void rooms.tickAll();
  }, options.tickMs ?? TICK_MS);

  return {
    http,
    io,
    rooms,
    store,
    listen(port: number): Promise<number> {
      return new Promise((resolve) => {
        http.listen(port, () => {
          const address = http.address();
          resolve(typeof address === 'object' && address ? address.port : port);
        });
      });
    },
    async close(): Promise<void> {
      clearInterval(timer);
      // Drop every socket first: an open connection would otherwise hold the
      // HTTP server open and the close callback would never fire.
      io.disconnectSockets(true);
      await new Promise<void>((resolve) => {
        http.closeAllConnections?.();
        http.close(() => resolve());
      });
      await io.close();
    },
  };
}

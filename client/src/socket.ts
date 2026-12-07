import { io, type Socket } from 'socket.io-client';
import type { Command } from '@tm/shared';

const SERVER = import.meta.env['VITE_TM_SERVER'] ?? '';
const TOKEN_KEY = 'tm.session';

export interface Session {
  token: string;
  role: string;
  roomId?: string;
  teamId?: string;
  /** Who the server records this session's actions against (a judge's name). */
  userId?: string;
}

export interface CommandAck {
  ok: boolean;
  duplicate?: boolean;
  error?: { code: string; message: string };
}

let socket: Socket | null = null;
let counter = 0;

export function connect(): Socket {
  socket ??= io(SERVER, { transports: ['websocket', 'polling'] });
  return socket;
}

/**
 * Each browser tab keeps its own sign-in (it survives a refresh, not a closed
 * tab), so one browser can have a host, a team and the projector open at once.
 */
export function storedSession(): Session | null {
  try {
    // Sessions used to be shared by every tab; drop that old copy.
    localStorage.removeItem(TOKEN_KEY);
    const raw = sessionStorage.getItem(TOKEN_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function rememberSession(session: Session): void {
  try {
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify(session));
  } catch {
    // Private windows block storage; the session simply will not survive a reload.
  }
}

export function forgetSession(): void {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // Nothing to do.
  }
}

/** Every command carries a fresh id, so a retry after a dropped socket is safe. */
export function nextCommandId(): string {
  counter += 1;
  return `${Date.now().toString(36)}-${counter}`;
}

export function send(command: Command): Promise<CommandAck> {
  return new Promise((resolve) => {
    connect().emit('command', { commandId: nextCommandId(), command }, (ack: CommandAck) => {
      resolve(ack ?? { ok: false, error: { code: 'NO_ACK', message: 'No reply from the server' } });
    });
  });
}

export function emit<T>(event: string, payload: unknown): Promise<T> {
  return new Promise((resolve) => {
    connect().emit(event, payload, (reply: T) => resolve(reply));
  });
}

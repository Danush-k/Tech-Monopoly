/** Passcodes and PINs are salted and hashed; logins are rate limited. */
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Role } from '@tm/shared';
import type { Store } from './db.js';

const KEY_LENGTH = 64;
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 60_000;

export function hashSecret(secret: string, salt = randomBytes(16).toString('hex')): { hash: string; salt: string } {
  return { hash: scryptSync(secret, salt, KEY_LENGTH).toString('hex'), salt };
}

export function verifySecret(secret: string, hash: string, salt: string): boolean {
  const candidate = scryptSync(secret, salt, KEY_LENGTH);
  const expected = Buffer.from(hash, 'hex');
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

export function newToken(): string {
  return randomBytes(32).toString('hex');
}

export class RateLimiter {
  private readonly attempts = new Map<string, number[]>();

  /** False when this key has used up its attempts for the window. */
  allow(key: string, now = Date.now()): boolean {
    const recent = (this.attempts.get(key) ?? []).filter((at) => now - at < WINDOW_MS);
    if (recent.length >= MAX_ATTEMPTS) {
      this.attempts.set(key, recent);
      return false;
    }
    recent.push(now);
    this.attempts.set(key, recent);
    return true;
  }

  reset(key: string): void {
    this.attempts.delete(key);
  }
}

export interface LoginRequest {
  role: Role;
  roomId?: string;
  teamId?: string;
  secret: string;
  /** A judge's own name. Every mark they give is recorded against it. */
  name?: string;
}

export interface LoginResult {
  ok: boolean;
  token?: string;
  role?: Role;
  roomId?: string;
  teamId?: string;
  userId?: string;
  error?: string;
}

/** Longest judge name kept, in characters. */
export const JUDGE_NAME_MAX_LENGTH = 40;

function judgeName(request: LoginRequest): string {
  return (request.name ?? '').trim().slice(0, JUDGE_NAME_MAX_LENGTH);
}

/**
 * The identity a session acts under. Judges share one passcode per room, so
 * their name is what tells two judges apart in a submission's history, and it
 * stays the same when the same judge signs in again.
 */
export function sessionUserId(request: LoginRequest): string {
  if (request.role === 'judge') {
    const slug = judgeName(request)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return `judge-${request.roomId ?? 'global'}-${slug}`;
  }
  return `${request.role}-${request.teamId ?? request.roomId ?? 'global'}`;
}

function credentialId(role: Role, roomId?: string, teamId?: string): string {
  if (role === 'team') return `team:${roomId}:${teamId}`;
  if (role === 'organiser') return 'organiser';
  return `${role}:${roomId}`;
}

export function registerCredential(
  store: Store,
  role: Role,
  secret: string,
  roomId?: string,
  teamId?: string,
): void {
  const { hash, salt } = hashSecret(secret);
  store.saveCredential({
    id: credentialId(role, roomId, teamId),
    role,
    roomId: roomId ?? null,
    teamId: teamId ?? null,
    hash,
    salt,
  });
}

export function login(
  store: Store,
  limiter: RateLimiter,
  request: LoginRequest,
  clientKey: string,
): LoginResult {
  if (!limiter.allow(clientKey)) {
    return { ok: false, error: 'Too many attempts. Wait a minute and try again.' };
  }

  // A spectator only needs the room code.
  if (request.role === 'spectator') {
    const token = newToken();
    const session = { token, role: 'spectator', userId: `spectator-${token.slice(0, 8)}`, ...(request.roomId ? { roomId: request.roomId } : {}) };
    store.saveSession(session);
    return { ok: true, token, role: 'spectator', ...(request.roomId ? { roomId: request.roomId } : {}) };
  }

  if (request.role === 'judge' && !/[a-z0-9]/i.test(judgeName(request))) {
    return { ok: false, error: 'Enter your name so your marks are recorded against you.' };
  }

  const record = store.findCredential(credentialId(request.role, request.roomId, request.teamId));
  if (!record || !verifySecret(request.secret, record.hash, record.salt)) {
    return { ok: false, error: 'That code was not recognised.' };
  }

  limiter.reset(clientKey);
  const token = newToken();
  store.saveSession({
    token,
    role: request.role,
    ...(request.roomId ? { roomId: request.roomId } : {}),
    ...(request.teamId ? { teamId: request.teamId } : {}),
    userId: sessionUserId(request),
  });
  // A second controller login for a team replaces the first.
  if (request.role === 'team' && request.roomId && request.teamId) {
    store.clearTeamSessions(request.roomId, request.teamId, token);
  }
  return {
    ok: true,
    token,
    role: request.role,
    ...(request.roomId ? { roomId: request.roomId } : {}),
    ...(request.teamId ? { teamId: request.teamId } : {}),
    userId: sessionUserId(request),
  };
}

/** Which roles may send which commands. */
const ROLE_COMMANDS: Record<Role, 'all' | string[]> = {
  organiser: 'all',
  host: 'all',
  judge: [
    'JUDGE_APPROVE', 'JUDGE_RETURN', 'JUDGE_SCORE', 'JUDGE_CHANGE_SCORE',
    'JUDGE_VERIFY_TWIST', 'JUDGE_CONFIRM_COMBO', 'JUDGE_DEMO_SCORE',
  ],
  team: [
    'ROLL', 'USE_REROLL', 'KEEP_ROLL', 'USE_HINT', 'ANSWER', 'BUY', 'PASS_BUY', 'BID',
    'RENT_CHOICE', 'MYSTERY_CHOICE', 'DISCARD_CARD', 'USE_JAIL_PASS', 'HACKATHON_ANSWER',
    'END_TURN', 'BUY_LICENCE', 'MORTGAGE', 'REDEEM', 'ARM_DOUBLE_RENT', 'DECLARE_BANKRUPTCY',
    'SET_TEAM_COLOUR',
    'SEND_TRADE', 'CANCEL_TRADE', 'ACCEPT_TRADE', 'REJECT_TRADE', 'COUNTER_TRADE',
    'BROADCAST_OFFER', 'BROADCAST_RESPOND', 'BROADCAST_PICK',
    'SUBMIT_PRODUCT_PLAN', 'SUBMIT_PLAN_DESIGN', 'SUBMIT_BUILD', 'SET_EXPLAIN_MEMBER',
    'CLAIM_QUEST',
  ],
  spectator: [],
};

/**
 * Commands that wipe a game or change a room's size belong to the organiser.
 * In a practice room a host may reset and restart too, so practice can run
 * without the organiser.
 */
export function needsOrganiser(command: { type: string; restart?: boolean }, practiceRoom: boolean): boolean {
  if (command.type === 'SET_MAX_TEAMS') return true;
  const wipes = command.type === 'RESET_ROOM' || (command.type === 'START_PLAY' && command.restart === true);
  return wipes && !practiceRoom;
}

export function maySend(role: Role, commandType: string): boolean {
  const allowed = ROLE_COMMANDS[role];
  if (allowed === 'all') return true;
  return allowed.includes(commandType);
}

/** A team may only ever act as itself. */
export function actsAsSelf(role: Role, sessionTeamId: string | undefined, commandTeamId: unknown): boolean {
  if (role !== 'team') return true;
  return typeof commandTeamId === 'string' && commandTeamId === sessionTeamId;
}

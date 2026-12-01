/**
 * SQLite persistence. Every accepted command and every state snapshot is
 * written, so a restart restores each room with its timers intact.
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import type { RoomState } from '@tm/shared';
import type { Command } from '@tm/shared';

export interface StoredCommand {
  seq: number;
  roomId: string;
  commandId: string;
  at: number;
  command: Command;
}

export class Store {
  private readonly db: Database.Database;

  constructor(path = 'data/tech-monopoly.sqlite') {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new Database(path);
    this.db.pragma('journal_mode = WAL');
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        event_id TEXT NOT NULL,
        name TEXT NOT NULL,
        snapshot TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS commands (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        room_id TEXT NOT NULL,
        command_id TEXT NOT NULL,
        at INTEGER NOT NULL,
        payload TEXT NOT NULL,
        UNIQUE (room_id, command_id)
      );
      CREATE INDEX IF NOT EXISTS commands_room ON commands (room_id, seq);
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        role TEXT NOT NULL,
        room_id TEXT,
        team_id TEXT,
        user_id TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS credentials (
        id TEXT PRIMARY KEY,
        role TEXT NOT NULL,
        room_id TEXT,
        team_id TEXT,
        hash TEXT NOT NULL,
        salt TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS submissions (
        room_id TEXT NOT NULL,
        team_id TEXT NOT NULL,
        component_index INTEGER NOT NULL,
        payload TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (room_id, team_id, component_index)
      );
    `);
  }

  saveRoom(state: RoomState): void {
    this.db
      .prepare(
        `INSERT INTO rooms (id, event_id, name, snapshot, updated_at)
         VALUES (@id, @eventId, @name, @snapshot, @updatedAt)
         ON CONFLICT(id) DO UPDATE SET snapshot = @snapshot, updated_at = @updatedAt, name = @name`,
      )
      .run({
        id: state.id,
        eventId: state.eventId,
        name: state.name,
        snapshot: JSON.stringify(state),
        updatedAt: Date.now(),
      });
  }

  loadRooms(): RoomState[] {
    const rows = this.db.prepare('SELECT snapshot FROM rooms').all() as { snapshot: string }[];
    return rows.map((row) => JSON.parse(row.snapshot) as RoomState);
  }

  loadRoom(id: string): RoomState | null {
    const row = this.db.prepare('SELECT snapshot FROM rooms WHERE id = ?').get(id) as
      | { snapshot: string }
      | undefined;
    return row ? (JSON.parse(row.snapshot) as RoomState) : null;
  }

  /** Returns false when this commandId has already been applied. */
  recordCommand(roomId: string, commandId: string, command: Command, at: number): boolean {
    try {
      this.db
        .prepare('INSERT INTO commands (room_id, command_id, at, payload) VALUES (?, ?, ?, ?)')
        .run(roomId, commandId, at, JSON.stringify(command));
      return true;
    } catch (error) {
      if (error instanceof Error && error.message.includes('UNIQUE')) return false;
      throw error;
    }
  }

  hasCommand(roomId: string, commandId: string): boolean {
    const row = this.db
      .prepare('SELECT 1 AS present FROM commands WHERE room_id = ? AND command_id = ?')
      .get(roomId, commandId);
    return row !== undefined;
  }

  commandsFor(roomId: string): StoredCommand[] {
    const rows = this.db
      .prepare('SELECT seq, room_id, command_id, at, payload FROM commands WHERE room_id = ? ORDER BY seq')
      .all(roomId) as { seq: number; room_id: string; command_id: string; at: number; payload: string }[];
    return rows.map((row) => ({
      seq: row.seq,
      roomId: row.room_id,
      commandId: row.command_id,
      at: row.at,
      command: JSON.parse(row.payload) as Command,
    }));
  }

  saveCredential(record: {
    id: string;
    role: string;
    roomId: string | null;
    teamId: string | null;
    hash: string;
    salt: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO credentials (id, role, room_id, team_id, hash, salt)
         VALUES (@id, @role, @roomId, @teamId, @hash, @salt)
         ON CONFLICT(id) DO UPDATE SET hash = @hash, salt = @salt, role = @role`,
      )
      .run(record);
  }

  findCredential(id: string): { id: string; role: string; roomId: string | null; teamId: string | null; hash: string; salt: string } | null {
    const row = this.db.prepare('SELECT * FROM credentials WHERE id = ?').get(id) as
      | { id: string; role: string; room_id: string | null; team_id: string | null; hash: string; salt: string }
      | undefined;
    if (!row) return null;
    return { id: row.id, role: row.role, roomId: row.room_id, teamId: row.team_id, hash: row.hash, salt: row.salt };
  }

  saveSession(session: { token: string; role: string; roomId?: string; teamId?: string; userId: string }): void {
    this.db
      .prepare(
        `INSERT INTO sessions (token, role, room_id, team_id, user_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(token) DO UPDATE SET role = excluded.role, room_id = excluded.room_id, team_id = excluded.team_id`,
      )
      .run(session.token, session.role, session.roomId ?? null, session.teamId ?? null, session.userId, Date.now());
  }

  findSession(token: string): { token: string; role: string; roomId?: string; teamId?: string; userId: string } | null {
    const row = this.db.prepare('SELECT * FROM sessions WHERE token = ?').get(token) as
      | { token: string; role: string; room_id: string | null; team_id: string | null; user_id: string }
      | undefined;
    if (!row) return null;
    return {
      token: row.token,
      role: row.role,
      ...(row.room_id ? { roomId: row.room_id } : {}),
      ...(row.team_id ? { teamId: row.team_id } : {}),
      userId: row.user_id,
    };
  }

  /** A second controller login for a team replaces the first. */
  clearTeamSessions(roomId: string, teamId: string, keepToken: string): void {
    this.db
      .prepare('DELETE FROM sessions WHERE room_id = ? AND team_id = ? AND token != ?')
      .run(roomId, teamId, keepToken);
  }

  close(): void {
    this.db.close();
  }
}

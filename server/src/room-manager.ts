/**
 * One command queue per room, processed strictly one at a time. This is what
 * stops two teams buying the same component or spending the same credits.
 */
import {
  apply,
  assertInvariants,
  createRng,
  createRoom,
  loadQuestions,
  type Command,
  type GameEvent,
  type Question,
  type RoomState,
} from '@tm/shared';
import type { Store } from './db.js';

export interface CommandOutcome {
  ok: boolean;
  duplicate?: boolean;
  events?: GameEvent[];
  error?: { code: string; message: string };
}

export type Clock = () => number;

export interface RoomManagerOptions {
  store: Store;
  clock?: Clock;
  /** Asserts the invariants after every accepted command. On in development. */
  checkInvariants?: boolean;
}

export class RoomManager {
  private readonly rooms = new Map<string, RoomState>();
  /**
   * One generator per room. Rebuilding it from the seed on every command
   * replays every draw made so far, which is quadratic over a long game and
   * eventually pins the server at 100% CPU.
   */
  private readonly generators = new Map<string, ReturnType<typeof createRng>>();
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly listeners = new Set<(roomId: string, events: GameEvent[]) => void>();
  private readonly clock: Clock;
  private readonly store: Store;
  private readonly check: boolean;

  constructor(options: RoomManagerOptions) {
    this.store = options.store;
    this.clock = options.clock ?? (() => Date.now());
    this.check = options.checkInvariants ?? process.env['NODE_ENV'] !== 'production';
  }

  /** Restores every room from the last snapshot. Timers keep their remaining time. */
  restore(): string[] {
    const restored: string[] = [];
    for (const state of this.store.loadRooms()) {
      this.rooms.set(state.id, state);
      // Fast-forwarding the generator once on restore is what keeps a restarted
      // room on the same random sequence it was already following.
      this.generators.set(state.id, createRng(state.seed, state.rngCalls));
      restored.push(state.id);
    }
    return restored;
  }

  create(options: {
    id: string;
    eventId: string;
    name: string;
    seed?: string;
    questions?: Question[];
    settings?: Partial<RoomState['settings']>;
  }): RoomState {
    const seed = options.seed ?? `${options.id}-${this.clock()}`;
    const state = createRoom({
      id: options.id,
      eventId: options.eventId,
      name: options.name,
      seed,
      ...(options.questions ? { questions: options.questions } : {}),
      ...(options.settings ? { settings: options.settings } : {}),
    });
    this.rooms.set(state.id, state);
    this.generators.set(state.id, createRng(seed, state.rngCalls));
    this.store.saveRoom(state);
    return state;
  }

  get(roomId: string): RoomState | undefined {
    return this.rooms.get(roomId);
  }

  ids(): string[] {
    return [...this.rooms.keys()];
  }

  onEvents(listener: (roomId: string, events: GameEvent[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Queues a command behind everything already pending for this room.
   * A repeated commandId is ignored, so a retry after a dropped socket is safe.
   */
  submit(roomId: string, commandId: string, command: Command): Promise<CommandOutcome> {
    const previous = this.queues.get(roomId) ?? Promise.resolve();
    const next = previous.then(() => this.process(roomId, commandId, command));
    this.queues.set(
      roomId,
      next.catch(() => undefined),
    );
    return next;
  }

  private process(roomId: string, commandId: string, command: Command): CommandOutcome {
    try {
      return this.processOrThrow(roomId, commandId, command);
    } catch (error) {
      // An unexpected fault must never leave a client waiting for an ack.
      // The room keeps its last good state and the command is dropped.
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Room ${roomId}: ${command.type} failed unexpectedly: ${message}`);
      this.faults.push({ roomId, commandType: command.type, message, at: this.clock() });
      return { ok: false, error: { code: 'INTERNAL', message: 'The server could not apply that' } };
    }
  }

  /** Faults recorded for the host screen and for tests. */
  readonly faults: { roomId: string; commandType: string; message: string; at: number }[] = [];

  private processOrThrow(roomId: string, commandId: string, command: Command): CommandOutcome {
    const state = this.rooms.get(roomId);
    if (!state) return { ok: false, error: { code: 'NO_ROOM', message: 'Unknown room' } };

    if (commandId !== 'tick' && this.store.hasCommand(roomId, commandId)) {
      return { ok: true, duplicate: true, events: [] };
    }

    const now = this.clock();
    let rng = this.generators.get(roomId);
    if (!rng) {
      rng = createRng(state.seed, state.rngCalls);
      this.generators.set(roomId, rng);
    }
    const result = apply(state, command, now, rng);

    if (!result.ok) {
      return { ok: false, error: { code: result.error.code, message: result.error.message } };
    }

    if (this.check) assertInvariants(result.state, command.type);

    this.rooms.set(roomId, result.state);
    if (commandId !== 'tick') this.store.recordCommand(roomId, commandId, command, now);

    // A tick that changed nothing needs no snapshot: writing one several times
    // a second would serialise the whole room, question bank included.
    const isIdleTick = command.type === 'TICK' && result.events.length === 0;
    if (!isIdleTick) this.store.saveRoom(result.state);

    if (result.events.length > 0) {
      for (const listener of this.listeners) listener(roomId, result.events);
    }
    return { ok: true, events: result.events };
  }

  /** Called on a timer: applies every deadline that has passed. */
  async tickAll(): Promise<void> {
    for (const roomId of this.rooms.keys()) {
      await this.submit(roomId, 'tick', { type: 'TICK' });
    }
  }

  /** Loads a question bank into a room, reporting any problems to the host. */
  setQuestions(roomId: string, raw: unknown): { errors: string[]; warnings: string[] } {
    const state = this.rooms.get(roomId);
    if (!state) return { errors: ['Unknown room'], warnings: [] };
    const result = loadQuestions(raw, [roomId]);
    if (result.errors.length === 0) {
      state.questions = result.questions;
      this.store.saveRoom(state);
    }
    return { errors: result.errors, warnings: result.warnings };
  }
}

/**
 * End-to-end: a real socket server, six real clients, one full room.
 * Nothing is stubbed except the question bank and the clock source.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { MAX_TEAMS_PER_ROOM, buildQuestions } from '@tm/shared';
import { createApp, type App } from './app.js';
import { registerCredential } from './auth.js';
import { Store } from './db.js';
import { RoomManager } from './room-manager.js';
import type { ClientView } from './views.js';

const TEAMS = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'];

interface Client {
  socket: Socket;
  teamId?: string;
  view: ClientView | null;
}

let app: App;
let port: number;
let store: Store;
const clients: Client[] = [];
let serverFaults: string[] = [];

function call<T>(socket: Socket, event: string, payload: unknown): Promise<T> {
  return new Promise((resolve) => socket.emit(event, payload, (reply: T) => resolve(reply)));
}

async function openClient(login: Record<string, unknown>): Promise<Client> {
  const socket = connect(`http://localhost:${port}`, { transports: ['websocket'] });
  await new Promise<void>((resolve) => socket.on('connect', () => resolve()));
  const client: Client = { socket, view: null, ...(typeof login['teamId'] === 'string' ? { teamId: login['teamId'] } : {}) };
  socket.on('state', (view: ClientView) => {
    client.view = view;
  });
  const reply = await call<{ ok: boolean }>(socket, 'login', login);
  expect(reply.ok).toBe(true);
  clients.push(client);
  return client;
}

function send(client: Client, command: unknown): Promise<{ ok: boolean; error?: { code: string } }> {
  return call(client.socket, 'command', { commandId: `${Math.random()}`, command });
}

async function settle(ms = 120): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

beforeAll(async () => {
  store = new Store(':memory:');
  const rooms = new RoomManager({ store });
  rooms.create({ id: 'A', eventId: 'E', name: 'Room A', seed: 'e2e', questions: buildQuestions() });
  registerCredential(store, 'host', 'host-code', 'A');
  registerCredential(store, 'judge', 'judge-code', 'A');
  for (const teamId of TEAMS) registerCredential(store, 'team', '1234', 'A', teamId);

  app = createApp({ store, rooms, tickMs: 50 });
  serverFaults = rooms.faults as unknown as string[];
  port = await app.listen(0);
}, 30_000);

afterAll(async () => {
  for (const client of clients) client.socket.close();
  await app?.close();
  store?.close();
});

describe('a full room, end to end', () => {
  it('seats six teams, plays, trades and reaches a ranking', async () => {
    const host = await openClient({ role: 'host', roomId: 'A', secret: 'host-code' });

    for (const teamId of TEAMS) {
      const ack = await send(host, { type: 'ADD_TEAM', teamId, name: teamId });
      expect(ack.ok).toBe(true);
    }

    const teams: Client[] = [];
    for (const teamId of TEAMS) {
      teams.push(await openClient({ role: 'team', roomId: 'A', teamId, secret: '1234' }));
    }
    await settle();
    expect(teams[0]!.view!.teams).toHaveLength(MAX_TEAMS_PER_ROOM);

    expect((await send(host, { type: 'START_PLAY' })).ok).toBe(true);
    await settle();
    expect(teams[0]!.view!.room.stage).toBe('PLAY');

    // Play until the round cap or the clock stops the room.
    for (let step = 0; step < 600; step++) {
      if (step % 25 === 0) console.log('step', step, 'stage', teams[0]!.view?.room.stage, 'round', teams[0]!.view?.turn?.round, 'phase', teams[0]!.view?.turn?.phase, 'team', teams[0]!.view?.turn?.teamId);
      const view = teams[0]!.view;
      if (!view || view.room.stage !== 'PLAY') break;
      const turn = view.turn;
      if (!turn) break;
      const actor = teams.find((t) => t.teamId === turn.teamId);
      if (!actor) break;

      switch (turn.phase) {
        case 'ROLL':
          await send(actor, { type: 'ROLL', teamId: actor.teamId });
          break;
        case 'REROLL_PROMPT':
          await send(actor, { type: 'KEEP_ROLL', teamId: actor.teamId });
          break;
        case 'CARD_DISCARD':
          await send(actor, { type: 'DISCARD_CARD', teamId: actor.teamId, card: actor.view?.me?.cards[0] });
          break;
        case 'TURN_END':
          await send(actor, { type: 'END_TURN', teamId: actor.teamId });
          break;
        case 'RESOLVE':
          await resolve(actor, teams, turn);
          break;
        default:
          break;
      }
      await settle(20);
    }

    await settle(200);
    const final = teams[0]!.view!;
    expect(['CHANGE', 'PLAY']).toContain(final.room.stage);

    // Somebody bought something along the way.
    const owned = Object.values(final.properties).filter((p) => p.ownerId !== null);
    expect(owned.length).toBeGreaterThan(0);

    // Every client payload stayed free of answers.
    for (const client of clients) {
      expect(JSON.stringify(client.view ?? {})).not.toContain('"answer"');
    }

    if (final.room.stage === 'PLAY') await send(host, { type: 'END_PLAY' });
    await settle(200);
    expect(faultsOf(host)).toEqual([]);
    const ranked = teams[0]!.view!.standings;
    expect(ranked).toHaveLength(MAX_TEAMS_PER_ROOM);
    expect(ranked[0]!.provisional).toBeGreaterThanOrEqual(ranked[ranked.length - 1]!.provisional);
  }, 60_000);

  it('refuses a team acting as another team', async () => {
    const impostor = clients.find((c) => c.teamId === 'T2')!;
    const ack = await send(impostor, { type: 'ROLL', teamId: 'T1' });
    expect(ack.ok).toBe(false);
    expect(ack.error?.code).toBe('FORBIDDEN');
  });

  it('refuses a spectator sending a command', async () => {
    const spectator = await openClient({ role: 'spectator', roomId: 'A', secret: '' });
    const ack = await send(spectator, { type: 'ROLL', teamId: 'T1' });
    expect(ack.ok).toBe(false);
    expect(ack.error?.code).toBe('FORBIDDEN');
  });

  it('restores a reconnecting team from its token', async () => {
    const original = clients.find((c) => c.teamId === 'T3')!;
    const token = await call<{ ok: boolean }>(original.socket, 'resume', { token: 'nonsense' });
    expect(token.ok).toBe(false);

    const reply = await call<{ ok: boolean; token: string }>(original.socket, 'login', {
      role: 'team', roomId: 'A', teamId: 'T3', secret: '1234',
    });
    expect(reply.ok).toBe(true);

    const fresh = connect(`http://localhost:${port}`, { transports: ['websocket'] });
    await new Promise<void>((resolve) => fresh.on('connect', () => resolve()));
    let restored: ClientView | null = null;
    fresh.on('state', (view: ClientView) => {
      restored = view;
    });
    const resumed = await call<{ ok: boolean }>(fresh, 'resume', { token: reply.token });
    expect(resumed.ok).toBe(true);
    await settle();
    expect(restored).not.toBeNull();
    expect(restored!.me?.id).toBe('T3');
    fresh.close();
  });

  it('carries chat between clients with markup escaped', async () => {
    const sender = clients.find((c) => c.teamId === 'T1')!;
    const listener = clients.find((c) => c.teamId === 'T2')!;
    const ack = await call<{ ok: boolean }>(sender.socket, 'chat', { text: '<b>good luck</b>' });
    expect(ack.ok).toBe(true);
    await settle();
    const message = listener.view!.chat.at(-1)!;
    expect(message.text).toContain('&lt;b&gt;');
    expect(message.text).not.toContain('<b>');
  });
});

function faultsOf(_host: Client): string[] {
  return serverFaults;
}

async function resolve(actor: Client, teams: Client[], turn: NonNullable<ClientView['turn']>): Promise<void> {
  switch (turn.resolveKind) {
    case 'buy_question':
    case 'duel_question':
    case 'penalty_question':
      await send(actor, { type: 'ANSWER', teamId: actor.teamId, option: 0 });
      break;
    case 'buy_or_pass':
      await send(actor, { type: 'BUY', teamId: actor.teamId });
      break;
    case 'rent_choice':
      await send(actor, { type: 'RENT_CHOICE', teamId: actor.teamId, choice: 'pay' });
      break;
    case 'mystery_choice':
      await send(actor, { type: 'MYSTERY_CHOICE', teamId: actor.teamId, accept: false });
      break;
    case 'hackathon':
      for (const team of teams) {
        await send(team, { type: 'HACKATHON_ANSWER', teamId: team.teamId, option: 0 });
      }
      break;
    case 'auction': {
      const auction = actor.view?.auction;
      const bidder = teams.find((t) => t.teamId !== auction?.excludedTeamId);
      if (auction && bidder) {
        await send(bidder, { type: 'BID', teamId: bidder.teamId, amount: auction.openingBid });
      }
      break;
    }
    default:
      break;
  }
}

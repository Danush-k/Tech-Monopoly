/**
 * Socket-level checks for behaviour that only shows up through the real
 * server: who the server records judges as, online status reaching other
 * screens, and who may read a team's product plan.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { buildQuestions } from '@tm/shared';
import { createApp, type App } from './app.js';
import { registerCredential } from './auth.js';
import { Store } from './db.js';
import { RoomManager } from './room-manager.js';
import type { ClientView } from './views.js';

interface Client {
  socket: Socket;
  view: ClientView | null;
  reply: { ok: boolean; error?: string; userId?: string };
}

let app: App;
let port: number;
let store: Store;
let rooms: RoomManager;
const clients: Client[] = [];

function call<T>(socket: Socket, event: string, payload: unknown): Promise<T> {
  return new Promise((resolve) => socket.emit(event, payload, (reply: T) => resolve(reply)));
}

async function open(login: Record<string, unknown>): Promise<Client> {
  const socket = connect(`http://localhost:${port}`, { transports: ['websocket'], reconnection: false });
  await new Promise<void>((resolve) => socket.on('connect', () => resolve()));
  const client: Client = { socket, view: null, reply: { ok: false } };
  socket.on('state', (view: ClientView) => {
    client.view = view;
  });
  client.reply = await call(socket, 'login', login);
  clients.push(client);
  return client;
}

function send(client: Client, command: unknown): Promise<{ ok: boolean; error?: { code: string } }> {
  return call(client.socket, 'command', { commandId: `${Math.random()}`, command });
}

const settle = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

beforeAll(async () => {
  store = new Store(':memory:');
  rooms = new RoomManager({ store });
  rooms.create({ id: 'A', eventId: 'E', name: 'Room A', seed: 'fixes', questions: buildQuestions() });
  registerCredential(store, 'host', 'host-code', 'A');
  registerCredential(store, 'organiser', 'org-code');
  rooms.create({ id: 'P', eventId: 'E', name: 'Practice', seed: 'p', questions: buildQuestions(), settings: { practice: true, maxRounds: 3 } });
  registerCredential(store, 'host', 'host-code', 'P');
  for (const teamId of ['P1', 'P2']) registerCredential(store, 'team', '1234', 'P', teamId);
  registerCredential(store, 'judge', 'judge-code', 'A');
  for (const teamId of ['T1', 'T2']) registerCredential(store, 'team', '1234', 'A', teamId);
  app = createApp({ store, rooms, tickMs: 50 });
  port = await app.listen(0);
}, 30_000);

afterAll(async () => {
  for (const client of clients) client.socket.close();
  await app?.close();
  store?.close();
});

describe('server fixes', () => {
  let host: Client;
  let t1: Client;
  let t2: Client;

  it('sets up a room with two teams', async () => {
    host = await open({ role: 'host', roomId: 'A', secret: 'host-code' });
    expect(host.reply.ok).toBe(true);
    for (const teamId of ['T1', 'T2']) {
      expect((await send(host, { type: 'ADD_TEAM', teamId, name: teamId })).ok).toBe(true);
    }
    t1 = await open({ role: 'team', roomId: 'A', teamId: 'T1', secret: '1234' });
    t2 = await open({ role: 'team', roomId: 'A', teamId: 'T2', secret: '1234' });
    expect(t1.reply.ok && t2.reply.ok).toBe(true);
  });

  it('tells other screens at once when a team goes offline and comes back', async () => {
    await settle();
    const status = () => host.view!.teams.find((t) => t.id === 'T2')!.connected;
    expect(status()).toBe(true);
    t2.socket.close();
    await settle();
    expect(status()).toBe(false); // no other command was sent in between
    t2 = await open({ role: 'team', roomId: 'A', teamId: 'T2', secret: '1234' });
    await settle();
    expect(status()).toBe(true);
  });

  it('keeps a team product plan private to that team and the staff', async () => {
    expect((await send(host, { type: 'SET_STAGE', stage: 'PLANNING' })).ok).toBe(true);
    const sent = await send(t1, { type: 'SUBMIT_PRODUCT_PLAN', teamId: 'T1', plan: 'A secret plan for the hub' });
    expect(sent.ok).toBe(true);
    await settle();
    expect(t1.view!.me!.productPlan).toBe('A secret plan for the hub');
    expect(JSON.stringify(t2.view)).not.toContain('A secret plan for the hub');
    expect(t2.view!.teams.find((t) => t.id === 'T1')!.hasProductPlan).toBe(true);
    expect(host.view!.productPlans['T1']).toBe('A secret plan for the hub');
    // A team may not send a plan for another team.
    expect((await send(t2, { type: 'SUBMIT_PRODUCT_PLAN', teamId: 'T1', plan: 'overwrite' })).ok).toBe(false);
  });

  it('asks a judge for their name and records marks against it, whatever id the browser sends', async () => {
    const nameless = await open({ role: 'judge', roomId: 'A', secret: 'judge-code' });
    expect(nameless.reply.ok).toBe(false);
    expect(nameless.reply.error).toContain('name');

    const judge = await open({ role: 'judge', roomId: 'A', secret: 'judge-code', name: 'Asha Rao' });
    expect(judge.reply).toMatchObject({ ok: true, userId: 'judge-A-asha-rao' });
    const again = await open({ role: 'judge', roomId: 'A', secret: 'judge-code', name: '  asha rao ' });
    expect(again.reply.userId).toBe('judge-A-asha-rao');
    await settle();
    expect(judge.view!.productPlans['T1']).toBe('A secret plan for the hub');

    expect((await send(host, { type: 'START_PLAY' })).ok).toBe(true);
    rooms.get('A')!.properties[1]!.ownerId = 'T1';
    const plan = { type: 'SUBMIT_PLAN_DESIGN', teamId: 'T1', index: 1, plan: 'Students sign up', design: 'Form: name, email' };
    expect((await send(t1, plan)).ok).toBe(true);
    const approved = await send(judge, { type: 'JUDGE_APPROVE', judgeId: 'someone-else', teamId: 'T1', index: 1 });
    expect(approved.ok).toBe(true);
    await settle();
    const submission = judge.view!.submissions.find((s) => s.teamId === 'T1' && s.index === 1)!;
    expect(submission.history.at(-1)!.judgeId).toBe('judge-A-asha-rao');
  });

  it('refuses to start play again once it has ended', async () => {
    expect((await send(host, { type: 'END_PLAY' })).ok).toBe(true);
    const restart = await send(host, { type: 'START_PLAY' });
    expect(restart.ok).toBe(false);
    expect(restart.error?.code).toBe('WRONG_STAGE');
    await settle();
    expect(host.view!.room.stage).toBe('CHANGE');
  });

  it('leaves restart and reset of a real room to the organiser', async () => {
    const byHost = await send(host, { type: 'START_PLAY', restart: true });
    expect(byHost.error?.code).toBe('FORBIDDEN');
    expect((await send(host, { type: 'RESET_ROOM' })).error?.code).toBe('FORBIDDEN');
    expect((await send(host, { type: 'SET_MAX_TEAMS', maxTeams: 8 })).error?.code).toBe('FORBIDDEN');

    const organiser = await open({ role: 'organiser', roomId: 'A', secret: 'org-code' });
    expect(organiser.reply.ok).toBe(true);
    expect((await send(organiser, { type: 'SET_MAX_TEAMS', maxTeams: 8 })).ok).toBe(true);
    expect((await send(organiser, { type: 'START_PLAY', restart: true })).ok).toBe(true);
    await settle();
    expect(host.view!.room.stage).toBe('PLAY');
    expect(host.view!.room.gameNumber).toBe(2);
    expect(host.view!.room.settings.maxTeams).toBe(8);
  });

  it('lets a host reset the practice room, and keeps practice out of the event standings', async () => {
    const rooms = await call<{ id: string; practice: boolean }[]>(host.socket, 'rooms', {});
    expect(rooms).toContainEqual(expect.objectContaining({ id: 'P', practice: true }));

    const practiceHost = await open({ role: 'host', roomId: 'P', secret: 'host-code' });
    for (const teamId of ['P1', 'P2']) {
      expect((await send(practiceHost, { type: 'ADD_TEAM', teamId, name: teamId })).ok).toBe(true);
    }
    expect((await send(practiceHost, { type: 'START_PLAY' })).ok).toBe(true);
    expect((await send(practiceHost, { type: 'RESET_ROOM' })).ok).toBe(true);
    await settle();
    expect(practiceHost.view!.room.stage).toBe('LOBBY');
    expect(practiceHost.view!.standings.map((row) => row.teamId).sort()).toEqual(['P1', 'P2']);
    expect(host.view!.standings.some((row) => row.teamId.startsWith('P'))).toBe(false);
  });

  it('runs a side quest end to end', async () => {
    expect((await send(host, { type: 'POST_QUEST', text: 'Show a working login', reward: 120 })).ok).toBe(true);
    await settle();
    const quest = t1.view!.sideQuests[0]!;
    expect(quest.text).toBe('Show a working login');
    expect((await send(t1, { type: 'CLAIM_QUEST', teamId: 'T1', questId: quest.id })).ok).toBe(true);
    expect((await send(t1, { type: 'CLAIM_QUEST', teamId: 'T2', questId: quest.id })).error?.code).toBe('FORBIDDEN');
    expect((await send(t1, { type: 'AWARD_QUEST', teamId: 'T1', questId: quest.id })).error?.code).toBe('FORBIDDEN');
    const before = host.view!.teams.find((t) => t.id === 'T1')!.cash;
    expect((await send(host, { type: 'AWARD_QUEST', teamId: 'T1', questId: quest.id })).ok).toBe(true);
    await settle();
    expect(host.view!.teams.find((t) => t.id === 'T1')!.cash).toBe(before + 120);
  });
});

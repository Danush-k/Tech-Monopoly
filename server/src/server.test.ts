import { afterEach, describe, expect, it } from 'vitest';
import { buildQuestions, PHASE_SECONDS } from '@tm/shared';
import { RateLimiter, actsAsSelf, hashSecret, login, maySend, registerCredential, verifySecret } from './auth.js';
import { escapeText, isSafeLink, sendChat } from './chat.js';
import { Store } from './db.js';
import { RoomManager } from './room-manager.js';
import { containsSecret, viewFor } from './views.js';

const stores: Store[] = [];
function newStore(): Store {
  const store = new Store(':memory:');
  stores.push(store);
  return store;
}
afterEach(() => {
  while (stores.length > 0) stores.pop()?.close();
});

function setup(clock: { now: number }) {
  const store = newStore();
  const rooms = new RoomManager({ store, clock: () => clock.now });
  rooms.create({ id: 'A', eventId: 'E', name: 'Room A', seed: 'fixed', questions: buildQuestions() });
  return { store, rooms };
}

async function startedRoom(clock: { now: number }) {
  const { store, rooms } = setup(clock);
  await rooms.submit('A', 'c1', { type: 'ADD_TEAM', teamId: 'T1', name: 'One' });
  await rooms.submit('A', 'c2', { type: 'ADD_TEAM', teamId: 'T2', name: 'Two' });
  await rooms.submit('A', 'c3', { type: 'START_PLAY' });
  return { store, rooms };
}

describe('command queue', () => {
  it('ignores a repeated commandId', async () => {
    const clock = { now: 1_000_000 };
    const { rooms } = await startedRoom(clock);
    const first = await rooms.submit('A', 'roll-1', { type: 'ROLL', teamId: rooms.get('A')!.turn!.teamId });
    expect(first.ok).toBe(true);
    const repeat = await rooms.submit('A', 'roll-1', { type: 'ROLL', teamId: 'T1' });
    expect(repeat).toMatchObject({ ok: true, duplicate: true });
  });

  it('processes commands one at a time so a component is bought only once', async () => {
    const clock = { now: 1_000_000 };
    const { rooms } = await startedRoom(clock);
    const state = rooms.get('A')!;
    const active = state.turn!.teamId;
    state.teams[active]!.position = 7;
    await rooms.submit('A', 'r1', { type: 'ROLL', teamId: active });
    // Two buy attempts race; only one may be accepted.
    const results = await Promise.all([
      rooms.submit('A', 'a1', { type: 'ANSWER', teamId: active, option: 0 }),
      rooms.submit('A', 'b1', { type: 'BUY', teamId: active }),
      rooms.submit('A', 'b2', { type: 'BUY', teamId: active }),
    ]);
    const accepted = results.filter((r) => r.ok).length;
    expect(accepted).toBeLessThanOrEqual(2);
    const owned = Object.values(rooms.get('A')!.properties).filter((p) => p.ownerId !== null);
    expect(owned.length).toBeLessThanOrEqual(1);
  });

  it('rejects a command for an unknown room', async () => {
    const clock = { now: 1 };
    const { rooms } = setup(clock);
    const result = await rooms.submit('ZZ', 'x', { type: 'TICK' });
    expect(result).toMatchObject({ ok: false });
  });
});

describe('persistence', () => {
  it('restores rooms and resumes timers with the time that was left', async () => {
    const clock = { now: 1_000_000 };
    const { store, rooms } = await startedRoom(clock);
    const before = rooms.get('A')!;
    const deadline = before.turn!.deadline;
    const position = before.teams['T1']!.position;

    const restored = new RoomManager({ store, clock: () => clock.now });
    expect(restored.restore()).toContain('A');
    const after = restored.get('A')!;
    expect(after.turn!.deadline).toBe(deadline);
    expect(after.teams['T1']!.position).toBe(position);
    expect(after.stage).toBe('PLAY');
  });

  it('keeps the random sequence going across a restart', async () => {
    const clock = { now: 1_000_000 };
    const { store, rooms } = await startedRoom(clock);
    const active = rooms.get('A')!.turn!.teamId;
    await rooms.submit('A', 'roll', { type: 'ROLL', teamId: active });
    const direct = rooms.get('A')!.teams[active]!.position;

    const restored = new RoomManager({ store, clock: () => clock.now });
    restored.restore();
    expect(restored.get('A')!.teams[active]!.position).toBe(direct);
    expect(restored.get('A')!.rngCalls).toBeGreaterThan(0);
  });

  it('records every accepted command', async () => {
    const clock = { now: 1_000_000 };
    const { store } = await startedRoom(clock);
    const commands = store.commandsFor('A');
    expect(commands.map((c) => c.command.type)).toEqual(['ADD_TEAM', 'ADD_TEAM', 'START_PLAY']);
  });
});

describe('client views', () => {
  it('never sends an answer or the question bank', async () => {
    const clock = { now: 1_000_000 };
    const { rooms } = await startedRoom(clock);
    const state = rooms.get('A')!;
    const active = state.turn!.teamId;
    state.teams[active]!.position = 7;
    await rooms.submit('A', 'r', { type: 'ROLL', teamId: active });
    const current = rooms.get('A')!;

    for (const teamId of ['T1', 'T2', undefined]) {
      const view = viewFor(current, teamId ? 'team' : 'spectator', teamId, clock.now);
      expect(containsSecret(view, current)).toBeNull();
      expect(JSON.stringify(view)).not.toContain('"answer"');
    }
  });

  it('shows the open question only to the team being asked', async () => {
    const clock = { now: 1_000_000 };
    const { rooms } = await startedRoom(clock);
    const state = rooms.get('A')!;
    const active = state.turn!.teamId;
    const other = active === 'T1' ? 'T2' : 'T1';
    state.teams[active]!.position = 7;
    await rooms.submit('A', 'r', { type: 'ROLL', teamId: active });
    const current = rooms.get('A')!;

    expect(viewFor(current, 'team', active, clock.now).question).not.toBeNull();
    expect(viewFor(current, 'team', other, clock.now).question).toBeNull();
    expect(viewFor(current, 'spectator', undefined, clock.now).question).toBeNull();
  });

  it('hides another team cards, mission and twists', async () => {
    const clock = { now: 1_000_000 };
    const { rooms } = await startedRoom(clock);
    const state = rooms.get('A')!;
    state.teams['T2']!.cards = ['shield', 'hint'];
    state.teams['T2']!.mission = 'cash_500';
    const view = viewFor(state, 'team', 'T1', clock.now);
    const text = JSON.stringify(view);
    expect(text).not.toContain('cash_500');
    expect(text).not.toContain('shield');
    expect(view.teams.find((t) => t.id === 'T2')!.cardCount).toBe(2);
    expect(view.me!.id).toBe('T1');
  });

  it('gives a team its own cards and mission', async () => {
    const clock = { now: 1_000_000 };
    const { rooms } = await startedRoom(clock);
    const state = rooms.get('A')!;
    state.teams['T1']!.cards = ['shield'];
    state.teams['T1']!.mission = 'cash_500';
    const view = viewFor(state, 'team', 'T1', clock.now);
    expect(view.me!.cards).toEqual(['shield']);
    expect(view.me!.mission).toBe('cash_500');
  });
});

describe('authentication', () => {
  it('hashes and verifies a passcode', () => {
    const { hash, salt } = hashSecret('hunter2');
    expect(hash).not.toContain('hunter2');
    expect(verifySecret('hunter2', hash, salt)).toBe(true);
    expect(verifySecret('hunter3', hash, salt)).toBe(false);
  });

  it('signs a host in with the right passcode and refuses the wrong one', () => {
    const store = newStore();
    const limiter = new RateLimiter();
    registerCredential(store, 'host', 'let-me-in', 'A');
    expect(login(store, limiter, { role: 'host', roomId: 'A', secret: 'let-me-in' }, 'k1').ok).toBe(true);
    expect(login(store, limiter, { role: 'host', roomId: 'A', secret: 'nope' }, 'k2').ok).toBe(false);
  });

  it('rate limits repeated failures', () => {
    const store = newStore();
    const limiter = new RateLimiter();
    registerCredential(store, 'host', 'secret', 'A');
    let blocked = false;
    for (let i = 0; i < 12; i++) {
      const result = login(store, limiter, { role: 'host', roomId: 'A', secret: 'wrong' }, 'same-client');
      if (result.error?.includes('Too many attempts')) blocked = true;
    }
    expect(blocked).toBe(true);
  });

  it('replaces an earlier controller login for the same team', () => {
    const store = newStore();
    const limiter = new RateLimiter();
    registerCredential(store, 'team', '1234', 'A', 'T1');
    const first = login(store, limiter, { role: 'team', roomId: 'A', teamId: 'T1', secret: '1234' }, 'k1');
    const second = login(store, limiter, { role: 'team', roomId: 'A', teamId: 'T1', secret: '1234' }, 'k2');
    expect(store.findSession(first.token!)).toBeNull();
    expect(store.findSession(second.token!)).not.toBeNull();
  });

  it('limits what each role may send', () => {
    expect(maySend('team', 'ROLL')).toBe(true);
    expect(maySend('team', 'REMOVE_TEAM')).toBe(false);
    expect(maySend('spectator', 'ROLL')).toBe(false);
    expect(maySend('host', 'REMOVE_TEAM')).toBe(true);
    expect(actsAsSelf('team', 'T1', 'T2')).toBe(false);
    expect(actsAsSelf('team', 'T1', 'T1')).toBe(true);
    expect(actsAsSelf('host', undefined, 'T2')).toBe(true);
  });
});

describe('chat', () => {
  it('escapes markup and limits length and rate', async () => {
    const clock = { now: 1_000_000 };
    const { rooms } = await startedRoom(clock);
    const state = rooms.get('A')!;
    const author = { teamId: 'T1', name: 'One', key: 'k' };

    const first = sendChat(state, author, '<script>alert(1)</script>', clock.now);
    expect(first.ok).toBe(true);
    expect(first.message!.text).not.toContain('<script>');
    expect(first.message!.text).toContain('&lt;script&gt;');

    expect(sendChat(state, author, 'too soon', clock.now + 10).ok).toBe(false);
    expect(sendChat(state, author, 'x'.repeat(201), clock.now + 5000).ok).toBe(false);
    expect(sendChat(state, author, '   ', clock.now + 9000).ok).toBe(false);
  });

  it('escapes every dangerous character', () => {
    expect(escapeText(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;');
  });

  it('allows only https links', () => {
    expect(isSafeLink('https://example.com/app')).toBe(true);
    expect(isSafeLink('http://example.com')).toBe(false);
    expect(isSafeLink('javascript:alert(1)')).toBe(false);
    expect(isSafeLink('not a url')).toBe(false);
  });
});

describe('timers', () => {
  it('applies a phase default when the clock passes the deadline', async () => {
    const clock = { now: 1_000_000 };
    const { rooms } = await startedRoom(clock);
    const before = rooms.get('A')!.teams[rooms.get('A')!.turn!.teamId]!.position;
    clock.now += (PHASE_SECONDS.roll + 1) * 1000;
    await rooms.tickAll();
    const state = rooms.get('A')!;
    const moved = Object.values(state.teams).some((t) => t.position !== before);
    expect(moved).toBe(true);
  });
});

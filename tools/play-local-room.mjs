/**
 * Drives the four seeded teams in room A through a whole game against a
 * running server. Prints a line per turn so a stall is obvious.
 */
import { io } from 'socket.io-client';

const SERVER = process.env.TM_SERVER ?? 'http://localhost:4000';
const TEAMS = ['T1', 'T2', 'T3', 'T4'];
const call = (socket, event, payload) =>
  new Promise((resolve) => socket.emit(event, payload, resolve));

const clients = {};

async function open(teamId) {
  const socket = io(SERVER, { transports: ['websocket'] });
  await new Promise((resolve) => socket.on('connect', resolve));
  const client = { socket, teamId, view: null };
  socket.on('state', (view) => { client.view = view; });
  const reply = await call(socket, 'login', { role: 'team', roomId: 'A', teamId, secret: '1234' });
  if (!reply.ok) throw new Error(`${teamId} login failed: ${reply.error}`);
  clients[teamId] = client;
  return client;
}

const send = (client, command) =>
  call(client.socket, 'command', { commandId: `${client.teamId}-${Math.random()}`, command });

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function act(view) {
  const turn = view.turn;
  const actor = clients[turn.teamId];
  if (!actor) return;
  const id = actor.teamId;

  if (view.auction && view.auction.excludedTeamId !== id) {
    const bidder = TEAMS.map((t) => clients[t]).find((c) => c && c.teamId !== view.auction.excludedTeamId);
    if (bidder) await send(bidder, { type: 'BID', teamId: bidder.teamId, amount: view.auction.openingBid });
    return;
  }

  switch (turn.phase) {
    case 'ROLL': return void (await send(actor, { type: 'ROLL', teamId: id }));
    case 'REROLL_PROMPT': return void (await send(actor, { type: 'KEEP_ROLL', teamId: id }));
    case 'CARD_DISCARD':
      return void (await send(actor, { type: 'DISCARD_CARD', teamId: id, card: actor.view?.me?.cards?.[0] }));
    case 'TURN_END': return void (await send(actor, { type: 'END_TURN', teamId: id }));
    case 'RESOLVE':
      switch (turn.resolveKind) {
        case 'buy_question':
        case 'duel_question':
        case 'penalty_question':
          return void (await send(actor, { type: 'ANSWER', teamId: id, option: 0 }));
        case 'buy_or_pass':
          return void (await send(actor, { type: 'BUY', teamId: id }));
        case 'rent_choice':
          return void (await send(actor, { type: 'RENT_CHOICE', teamId: id, choice: 'pay' }));
        case 'mystery_choice':
          return void (await send(actor, { type: 'MYSTERY_CHOICE', teamId: id, accept: false }));
        case 'hackathon':
          for (const t of TEAMS) {
            if (clients[t]) await send(clients[t], { type: 'HACKATHON_ANSWER', teamId: t, option: 0 });
          }
          return;
        default: return;
      }
    default: return;
  }
}

for (const teamId of TEAMS) await open(teamId);
await wait(300);

let last = '';
for (let step = 0; step < 2000; step++) {
  const view = clients['T1'].view;
  if (!view) { await wait(100); continue; }
  if (view.room.stage !== 'PLAY' || !view.turn) {
    console.log(`stopped at step ${step}: stage ${view.room.stage}`);
    break;
  }
  const marker = `r${view.turn.round} ${view.turn.teamId} ${view.turn.phase} ${view.turn.resolveKind ?? ''}`;
  if (marker !== last) {
    console.log(`step ${String(step).padStart(4)} | ${marker}`);
    last = marker;
  }
  await act(view);
  await wait(30);
}

const final = clients['T1'].view;
console.log('\nfinal stage:', final.room.stage);
console.log('cash:', final.teams.map((t) => `${t.name} ${t.cash}`).join(', '));
console.log('owned:', Object.values(final.properties).filter((p) => p.ownerId).length, 'components');
console.log('standings:', final.standings.map((s) => `${s.teamId} ${s.provisional.toFixed(2)}`).join(', '));
for (const t of TEAMS) clients[t].socket.close();
process.exit(0);

import { readFileSync } from 'node:fs';
import { loadQuestions, MIN_TEAMS_TO_START, PRACTICE_ROOM_ID, PRACTICE_ROUNDS, type Question } from '@tm/shared';
import { createApp } from './app.js';
import { registerCredential } from './auth.js';
import { Store } from './db.js';
import { RoomManager } from './room-manager.js';

const PORT = Number(process.env['PORT'] ?? 4000);
const DB_PATH = process.env['TM_DB'] ?? 'data/tech-monopoly.sqlite';

/** Loads and validates the shipped bank, printing the pre-event warnings. */
function loadStarterQuestions(rooms: string[], warn = true): Question[] {
  try {
    const path = new URL('../../shared/data/questions.json', import.meta.url);
    const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
    const result = loadQuestions(raw, rooms);
    for (const error of result.errors) console.error(`question bank: ${error}`);
    if (warn) for (const warning of result.warnings) console.warn(`question bank: ${warning}`);
    return result.questions;
  } catch (error) {
    console.error('Could not read the question bank:', error);
    return [];
  }
}

const store = new Store(DB_PATH);
const rooms = new RoomManager({ store });

const restored = rooms.restore();
if (restored.length === 0) {
  const roomIds = ['A', 'B'];
  const questions = loadStarterQuestions(roomIds);
  for (const id of roomIds) {
    rooms.create({ id, eventId: 'csi-event', name: `Room ${id}`, questions });
    registerCredential(store, 'host', process.env['TM_HOST_CODE'] ?? 'host', id);
    registerCredential(store, 'judge', process.env['TM_JUDGE_CODE'] ?? 'judge', id);
  }
  registerCredential(store, 'organiser', process.env['TM_ORGANISER_CODE'] ?? 'organiser');
  console.log('Created rooms A and B. Set TM_HOST_CODE, TM_JUDGE_CODE and TM_ORGANISER_CODE before the event.');
}

// The practice room is always there, including on a database made before it existed.
if (!rooms.get(PRACTICE_ROOM_ID)) {
  rooms.create({
    id: PRACTICE_ROOM_ID,
    eventId: 'csi-event',
    name: 'Practice room',
    // A 3-round practice game does not need the event minimums.
    questions: loadStarterQuestions([PRACTICE_ROOM_ID], false),
    settings: { practice: true, maxRounds: PRACTICE_ROUNDS },
  });
  registerCredential(store, 'host', process.env['TM_HOST_CODE'] ?? 'host', PRACTICE_ROOM_ID);
  registerCredential(store, 'judge', process.env['TM_JUDGE_CODE'] ?? 'judge', PRACTICE_ROOM_ID);
  console.log(`Created practice room ${PRACTICE_ROOM_ID}: ${PRACTICE_ROUNDS} rounds, left out of the event standings.`);
}

const app = createApp({ store, rooms, ...(process.env['TM_ORIGIN'] ? { origin: process.env['TM_ORIGIN'] } : {}) });

void app.listen(PORT).then((port) => {
  console.log(`Tech Monopoly server listening on ${port}`);
  console.log(`Rooms: ${rooms.ids().join(', ') || 'none'} (minimum ${MIN_TEAMS_TO_START} teams to start)`);
});

export { app, rooms, store };

import { io } from 'socket.io-client';

const socket = io('http://localhost:4000', { transports: ['websocket'] });
const call = (event, payload) => new Promise((resolve) => socket.emit(event, payload, resolve));

socket.on('connect', async () => {
  const login = await call('login', { role: 'host', roomId: 'A', secret: 'host' });
  if (!login.ok) { console.error('host login failed:', login.error); process.exit(1); }

  const teams = [['T1', 'Team A'], ['T2', 'Team B'], ['T3', 'Team C'], ['T4', 'Team D']];
  for (const [id, name] of teams) {
    const added = await call('command', { commandId: `seed-${id}`, command: { type: 'ADD_TEAM', teamId: id, name } });
    const pinned = await call('team:pin', { teamId: id, pin: '1234' });
    console.log(id, name, 'added:', added.ok, 'pin:', pinned.ok);
  }

  const started = await call('command', { commandId: 'seed-start', command: { type: 'START_PLAY' } });
  console.log('play started:', started.ok, started.error ?? '');
  socket.close();
  process.exit(0);
});

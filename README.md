# Tech Monopoly

An online, Monopoly-style event game for a college CSI club. Teams move around a
40-tile board, win the components of an app, trade them, and build a real
**Campus Event Hub** while the game runs.

> **Problem statement shown to teams:** Build an app that lets students discover
> and register for college events, and lets organisers manage entry and attendance.

About 12 teams of 3&ndash;4 people, two rooms of up to six teams, two hours.

## How it is put together

| Package | What it holds |
|---|---|
| `shared/` | Every number (`src/config.ts`), the domain types, the 40-tile board, the question loader, and the whole game engine |
| `server/` | Node + Socket.IO gateway, SQLite persistence, one command queue per room |
| `client/` | React + Vite game screen, build screen, judge, host, organiser and results screens |

The engine is a set of pure functions. One call does everything:

```ts
apply(state, command, now, rng) -> { ok: true, state, events } | { ok: false, error }
```

It performs no I/O, takes its clock and randomness from the caller, and clones
the state it is given, so a rejected command changes nothing and a seed replays
a game exactly. The server is the only authority: clients send commands and
render state.

Every tunable number lives in `shared/src/config.ts`. There are no magic numbers
anywhere else.

## Running it

```bash
npm install
npm run build          # builds shared, server and client
npm run dev            # server on :4000, client on :5173 (Windows, macOS, Linux)
```

`npm run dev` builds `shared` once, then runs the server (with `tsx watch`) and
the client side by side; Ctrl+C stops both. After changing anything in `shared`,
restart it so the server picks the change up.

Node 20 or newer is needed; Node 24 works.

The first start creates rooms A and B and registers the default passcodes.
**Set real codes before an event:**

```bash
TM_ORGANISER_CODE=... TM_HOST_CODE=... TM_JUDGE_CODE=... npm start -w @tm/server
```

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `4000` | Server port |
| `TM_DB` | `data/tech-monopoly.sqlite` | Where rooms and the command log are kept |
| `TM_ORIGIN` | `*` | Allowed browser origin |
| `TM_ORGANISER_CODE` / `TM_HOST_CODE` / `TM_JUDGE_CODE` | `organiser` / `host` / `judge` | Passcodes created on first run |

## Tests

```bash
npm test                                  # everything
npx vitest run shared/src/engine          # engine only
npx vitest run server/src/e2e.test.ts     # six real clients against a real server
```

The suite covers every money row, every rent example, the debt and bankruptcy
paths, each trade validity rule, every mystery tile and card, the round and
clock caps, scoring and ties, and that no client payload ever carries an answer
or another team's secrets. A seeded simulation runs 1,000 random games with
2&ndash;6 teams and asserts the invariants in section 15 after every accepted
command. It takes about two and a half minutes; the seed is printed with any
failure so it can be replayed exactly.

## Guides

- [Running the event](docs/running-the-event.md) &mdash; host and organiser
- [Judging](docs/judging.md) &mdash; what judges do and how marks work
- [Deployment](docs/deployment.md) &mdash; putting it on a server
- [Security notes](docs/security.md) &mdash; what is protected and how

## Art and naming

The board, the tile names, the colours and the logo wordmark are original to
this project. Nothing is taken from any other game's logo, art or theme.

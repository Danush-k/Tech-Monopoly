# Deployment

One small server runs both rooms comfortably. Twelve teams at human speed is a
tiny load: the work is a handful of commands a second and a 250 ms timer.

## What you need

- Node 20 or newer.
- A writable directory for the SQLite file. That file **is** the event: it holds
  every room snapshot and every accepted command.
- HTTPS. Teams will be on campus wifi, and links teams submit are only accepted
  over `https`.

## Build and start

```bash
npm install
npm run build

PORT=4000 \
TM_DB=/var/lib/tech-monopoly/event.sqlite \
TM_ORIGIN=https://game.example.edu \
TM_ORGANISER_CODE='...' \
TM_HOST_CODE='...' \
TM_JUDGE_CODE='...' \
npm start -w @tm/server
```

The client is a static bundle in `client/dist`. Serve it from any web server and
point it at the game server with `VITE_TM_SERVER` at build time, or serve both
from the same origin and leave it unset.

## Keeping it up

Run the server under a supervisor that restarts it: systemd, pm2, a container
restart policy, whatever you already use. A restart is safe. On start the server
reads every room back from SQLite with its timers resuming from the time that
was left, and a command id that has already been applied is ignored, so a client
retrying after a dropped socket cannot double-spend.

A minimal systemd unit:

```ini
[Unit]
Description=Tech Monopoly
After=network.target

[Service]
WorkingDirectory=/opt/tech-monopoly
Environment=PORT=4000
Environment=TM_DB=/var/lib/tech-monopoly/event.sqlite
EnvironmentFile=/etc/tech-monopoly.env
ExecStart=/usr/bin/node server/dist/index.js
Restart=always
User=techmonopoly

[Install]
WantedBy=multi-user.target
```

Put the passcodes in `/etc/tech-monopoly.env`, readable only by root.

## Behind a proxy

WebSockets need to be passed through. For nginx:

```nginx
location /socket.io/ {
    proxy_pass http://127.0.0.1:4000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 600s;
}
```

Set `TM_ORIGIN` to the exact origin the browsers use. Leaving it as `*` is fine
on a closed network and careless on a public one.

## On the day

1. Start the server an hour early and open `/health`. It returns the room list.
2. Sign in as organiser and load the question bank for each room. Clear every
   warning the loader prints.
3. Have a second machine signed in as host for each room, in case one fails.
4. Back up the SQLite file before teams arrive. If the worst happens, copying it
   back and restarting puts the event exactly where it was.

## After the event

The SQLite file holds the full command log. Keep it: it is the record of what
happened, down to every cash movement and its reason.

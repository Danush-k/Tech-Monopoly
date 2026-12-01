# Security notes

What is protected, how, and where the limits are. This is a club event game, not
a bank, but the rules only mean something if they cannot be bypassed.

## The server decides everything

Clients send commands and render state. They never compute an outcome. Every
command is checked on the server for role, stage, phase, ownership and funds
before it touches the state, and the engine clones the state it is given, so a
rejected command changes nothing at all.

## One command at a time per room

Each room has its own queue and commands are processed strictly in order. Two
teams cannot buy the same component, and no team can spend the same credits
twice by sending two commands at once. There is a test for exactly this race.

## Answers never leave the server

A client is only ever sent its own secrets. The projection in
`server/src/views.ts` builds what each role may see:

- The question bank, with its answers, stays on the server. A client receives
  the question text and the options, never the answer index.
- The options are reordered on the server for each draw, so the position of the
  right answer cannot be inferred from the bank.
- A question goes only to the team being asked. The hackathon, where every team
  plays at once, is the one exception.
- Another team's power cards, secret mission and client twists are never sent.
  Other teams see only a count.

Tests assert that no payload sent to any role contains an `answer` field, the
question bank, or another team's cards or mission.

## Identity

- Passcodes and team PINs are stored as scrypt hashes with a per-record salt,
  and compared in constant time.
- Login attempts are rate limited per client and role: eight a minute, then a
  cool-off.
- A team may only ever act as itself. A command carrying another team's id from
  a team session is refused, whatever the role check says.
- A second controller login for a team invalidates the first, so a team cannot
  quietly run two controllers.
- Spectators can send no commands at all.

## User text and links

All chat is escaped and rendered as plain text; nothing a team types is ever
treated as markup. Chat is limited to 200 characters and one message a second.
Links teams submit are accepted only over `https`.

## What is deliberately not done

- There are no accounts, no email and no password reset. Codes are handed out on
  the day and the event lasts two hours.
- Sessions do not expire on a timer. The event is short and a dropped team needs
  to get back in quickly.
- There is no protection against a team telling another team an answer out loud.
  That is what the no-phones rule and the host are for.

## If you change the code

The invariants in section 15 of the specification are checked after every
accepted command in development and in every test. If a change makes one of them
fail, the change is wrong, not the invariant.

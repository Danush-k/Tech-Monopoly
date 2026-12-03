# Running the event

For the organiser and the two room hosts. Read this once before the day.

## Before anyone arrives

1. Start the server with real passcodes set (see the README). The defaults are
   placeholders and should never be used at a live event.
2. Open the organiser screen and check both rooms exist. The organiser picks a
   room on the sign-in page like everyone else.
3. Set each room's team limit under **Room size** on the Host tab (2 to 12,
   default 6). More teams means fewer turns each before the 54-minute cutoff.
4. Load the question bank for each room. **Give each room different questions.**
   The loader warns you if a room has fewer than three buy questions for any
   component, ten bug questions, ten security questions or four hackathon
   questions. Fix the warnings before teams arrive.
5. Decide the change request text, or keep the default:
   *Limit each student to 2 event bookings.*
6. Put a spectator screen on each room's projector (see below).
7. Tell every team: no AI and no phones for the questions. The host enforces it.

## The two hours

| Stage | Minutes | What happens |
|---|---|---|
| LOBBY | before | Teams join, set their name and member names |
| BRIEFING | 10 | Rules and a short demo |
| PLANNING | 15 | Each team writes one overall product plan in its Build tab. Required, not scored |
| PLAY | 60 | The board game, trading, building and judging all run together |
| CHANGE | 15 | You publish the change request. Building and judging only |
| DEMO | 12 | The top four teams across both rooms, three minutes each |
| RESULTS | 8 | Final ranking |

You advance each stage by hand from the Host tab; room hosts and the organiser
can both do it. The timers show the target, not a hard stop.

Stages only move forward, and each move asks you to confirm. Nothing after PLAY
can be reached before play has started.

Once a game has ended, Start play becomes **Restart play**. It asks you to
confirm, then wipes the room and starts a fresh game with the same teams.
Restarting and **Reset room** (back to the lobby, nothing kept but teams, PINs,
settings and chat) are organiser-only in rooms A and B, so a host cannot wipe a
real result by accident.

During PLANNING the Host tab shows which teams have sent their product plan, and
hosts and judges can read every plan. Teams cannot see each other's plans.

Submissions stay open through PLAY and CHANGE and lock when CHANGE ends. Judges
may finish scoring during DEMO.

## The projector

Sign in as **Spectator** for the room and the screen becomes a projector view:
a large board, the net worth leaderboard, open side quests, recent events, and
big pop-ups for the moments the room should see (auction wins, hackathon
winners, bankruptcies, AI cards, completed side quests). Use the Full screen
button, or press F11.

## The practice room

The **Practice** room is always there. It plays a short three-round game and
never appears in the event standings. Room hosts can reset and restart it
themselves, so teams can learn the rules before the real game. Add teams and
PINs on its Host tab as in any other room.

## While PLAY is running

- One controlling device per team. Teammates can open read-only views.
- A second controller login for a team replaces the first.
- The board stops after nine rounds, and no new round starts once 54 minutes of
  play time have passed. A round that has started always finishes.

## Things you may need to do

**Pause.** Freezes every timer at once: the turn, debts, trades, auctions and
the play clock. Resuming gives each one back exactly the time it had left. Use
it for a fire alarm, a projector failure or a rules dispute.

**Remove a team.** Its components go back to the bank unmortgaged, and its
licences, cards, offers, bids and debts are dropped. Money it owed is not paid.
Its turns are skipped. If it was the active team the turn ends at once.

**Re-admit a team.** This restores nothing by itself. Put things right with
logged corrections, which are recorded in the ledger with your reason.

**Adjust cash.** Every correction is written to the ledger with who, what and
why. Use it rather than editing anything by hand.

**Post a side quest.** On the Host tab, write a quick challenge ("first team
to show a working login page") and a reward of 10 to 300 coins. Teams press
**We did it**; you check their work and press **Award**, or **Not yet** to turn
a claim down. You can also award a team directly or cancel the quest. Up to
five quests can be open at once, and any still open close when play ends.

**AI cards.** The Chance deck now includes six AI-themed cards: Token Crash
(pay 75), Free Tier Boost (collect 100), API Rate Limit (no buying on the next
two turns), Prompt Injection Attack (answer a security question or a random
other team takes 100), Open Source Release (50 per side owned) and Premium
Plan (every other team pays 25).

**Delete a chat message.** Hosts and the organiser can remove a message. It
stays in the record, marked deleted.

## If something goes wrong

- **A team loses its connection.** Timers keep running and the defaults apply:
  the roll auto-rolls, an unanswered question counts as wrong, a rent choice
  pays. When they reconnect the full state comes back.
- **The server restarts.** Every room is restored from its last snapshot with
  timers resuming from the time that was left. Nothing is replayed twice: a
  repeated command id is ignored.
- **A tie survives every tie-break.** The order is: more passed features, then
  higher net worth, then more correct answers. Anything still level is marked
  *tied* on the results screen, and you run a sudden-death question.

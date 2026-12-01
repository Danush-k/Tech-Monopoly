# Running the event

For the organiser and the two room hosts. Read this once before the day.

## Before anyone arrives

1. Start the server with real passcodes set (see the README). The defaults are
   placeholders and should never be used at a live event.
2. Open the organiser screen and check both rooms exist.
3. Load the question bank for each room. **Give each room different questions.**
   The loader warns you if a room has fewer than three buy questions for any
   component, ten bug questions, ten security questions or four hackathon
   questions. Fix the warnings before teams arrive.
4. Decide the change request text, or keep the default:
   *Limit each student to 2 event bookings.*
5. Tell every team: no AI and no phones for the questions. The host enforces it.

## The two hours

| Stage | Minutes | What happens |
|---|---|---|
| LOBBY | before | Teams join, set their name and member names |
| BRIEFING | 10 | Rules and a short demo |
| PLANNING | 15 | Each team sends one overall product plan. Required, not scored |
| PLAY | 60 | The board game, trading, building and judging all run together |
| CHANGE | 15 | You publish the change request. Building and judging only |
| DEMO | 12 | The top four teams across both rooms, three minutes each |
| RESULTS | 8 | Final ranking |

You advance each stage by hand. The timers show the target, not a hard stop.

Submissions stay open through PLAY and CHANGE and lock when CHANGE ends. Judges
may finish scoring during DEMO.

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

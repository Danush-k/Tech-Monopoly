import { useState } from 'react';
import {
  DEFAULT_CHANGE_REQUEST,
  MAX_TEAMS_LIMIT,
  MIN_TEAMS_TO_START,
  PRE_PLAY_STAGES,
  STAGE_MINUTES,
  STAGE_ORDER,
} from '@tm/shared';
import { emit, send } from '../socket.js';
import { playError, playPause, playResume, playStamp, playTeamJoined, playUiClick } from '../sound.js';
import type { ClientView } from '../useGame.js';
import { nameOf } from './Panels.js';
import { Coins } from './CoinIcon.js';
import { ConfirmModal } from './ConfirmModal.js';
import { ProductPlans } from './JudgeScreen.js';
import { HostQuests } from './SideQuests.js';
import { QuestionBankPanel } from './QuestionBankPanel.js';

const STAGES = ['BRIEFING', 'PLANNING', 'CHANGE', 'DEMO', 'RESULTS'] as const;

export function HostScreen({
  view,
  role,
  onSignOut,
}: {
  view: ClientView;
  role: string;
  onSignOut: () => void;
}): JSX.Element {
  const [teamId, setTeamId] = useState('');
  const [teamName, setTeamName] = useState('');
  const [teamPin, setTeamPin] = useState('');
  const [pinNote, setPinNote] = useState<string | null>(null);
  const [delta, setDelta] = useState(0);
  const [target, setTarget] = useState('');
  const [detail, setDetail] = useState('');
  const [changeText, setChangeText] = useState(view.room.changeRequest ?? DEFAULT_CHANGE_REQUEST);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    run: () => void;
  } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [maxTeams, setMaxTeams] = useState(view.room.settings.maxTeams);
  const isOrganiser = role === 'organiser';
  const practice = view.room.settings.practice === true;
  const run = (command: Parameters<typeof send>[0]): void => {
    setNote(null);
    void send(command).then((ack) => {
      if (!ack.ok) setNote(ack.error?.message ?? 'That did not work');
    });
  };
  const playing = view.teams.filter((t) => t.status !== 'removed').length;
  const stage = view.room.stage as (typeof STAGE_ORDER)[number];
  const stageAt = STAGE_ORDER.indexOf(stage);
  const playHasRun = view.room.playStartedAt !== null;
  const canStartPlay = (PRE_PLAY_STAGES as readonly string[]).includes(stage) && !playHasRun;
  // After a game has ended, Start play becomes a confirmed clean restart.
  const canRestart = playHasRun && stage !== 'PLAY';
  // Stages only move forward, and nothing after PLAY opens until play has run.
  const canMoveTo = (next: (typeof STAGES)[number]): boolean => {
    const at = STAGE_ORDER.indexOf(next);
    if (at <= stageAt) return false;
    return at < STAGE_ORDER.indexOf('PLAY') || playHasRun;
  };

  return (
    <div>
      <div className="panel">
        <div className="row">
          <h2 style={{ margin: 0 }}>
            Room {view.room.id} &mdash; {view.room.stage}
            {practice && <span className="tag practice-tag" style={{ marginLeft: 8 }}>Practice</span>}
            {view.room.gameNumber > 1 && <span className="tag" style={{ marginLeft: 8 }}>Game {view.room.gameNumber}</span>}
          </h2>
          <button type="button" onClick={onSignOut}>
            Sign out
          </button>
        </div>
        <p className="muted">
          {playing} of {view.room.settings.maxTeams} teams in the room. A room needs at least {MIN_TEAMS_TO_START} to start.
          Timers show the target; you advance each stage yourself.
          {practice && ' This is the practice room: a short game that never counts in the event results.'}
        </p>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {playHasRun && stage !== 'PLAY' ? (
            <button
              type="button"
              className="primary"
              disabled={!canRestart || playing < MIN_TEAMS_TO_START}
              onClick={() =>
                setPendingConfirm({
                  title: 'Start a fresh game?',
                  message:
                    'This wipes the last game: money, components, cards, trades, judging marks and scores all go back to the start. Teams and their PINs stay. It cannot be undone.',
                  confirmLabel: 'Wipe and start',
                  run: () => run({ type: 'START_PLAY', restart: true }),
                })
              }
            >
              Restart play
            </button>
          ) : (
            <button
              type="button"
              className="primary"
              disabled={!canStartPlay || playing < MIN_TEAMS_TO_START}
              onClick={() => {
                playUiClick();
                run({ type: 'START_PLAY' });
              }}
            >
              Start play
            </button>
          )}
          {view.room.paused ? (
            <button
              type="button"
              onClick={() => {
                playResume();
                void send({ type: 'RESUME' });
              }}
            >
              Resume
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                playPause();
                void send({ type: 'PAUSE' });
              }}
            >
              Pause everything
            </button>
          )}
          <button
            type="button"
            className="danger"
            disabled={view.room.stage !== 'PLAY'}
            onClick={() =>
              setPendingConfirm({
                title: 'End PLAY now?',
                message: 'Debts settle, open trades cancel, and net worth freezes.',
                confirmLabel: 'End play',
                run: () => void send({ type: 'END_PLAY' }),
              })
            }
          >
            End play
          </button>
          <button
            type="button"
            className="danger"
            disabled={stage === 'LOBBY' && !playHasRun}
            title="Back to the lobby with the same teams"
            onClick={() =>
              setPendingConfirm({
                title: `Reset room ${view.room.id}?`,
                message:
                  'The room goes back to the lobby. Money, components, cards, trades, product plans, judging marks, scores and side quests are cleared. Teams, PINs, settings and chat stay. It cannot be undone.',
                confirmLabel: 'Reset room',
                run: () => run({ type: 'RESET_ROOM' }),
              })
            }
          >
            Reset room
          </button>
        </div>
        {note && <p style={{ color: 'var(--danger)', marginBottom: 0 }}>{note}</p>}
      </div>

      <div className="panel">
        <h2>Stages</h2>
        <p className="muted">Stages only move forward. Use Start play above to begin the board game.</p>
        <div className="tabs">
          {STAGES.map((next) => (
            <button
              key={next}
              type="button"
              className={`tab${stage === next ? ' active' : ''}`}
              disabled={!canMoveTo(next)}
              onClick={() =>
                setPendingConfirm({
                  title: `Move room ${view.room.id} to ${next}?`,
                  message:
                    stage === 'PLAY'
                      ? 'This ends the board game: debts settle, open trades cancel, and net worth freezes. It cannot be undone.'
                      : 'Stages only move forward, so this cannot be undone.',
                  confirmLabel: `Move to ${next}`,
                  run: () => void send({ type: 'SET_STAGE', stage: next }),
                })
              }
            >
              {next} ({STAGE_MINUTES[next]} min)
            </button>
          ))}
        </div>
      </div>

      {isOrganiser && (
        <div className="panel">
          <h2>Room size</h2>
          <p className="muted">
            Most teams this room takes ({MIN_TEAMS_TO_START}&ndash;{MAX_TEAMS_LIMIT}). More teams means fewer turns
            each in the time limit and a busier board.
          </p>
          <div className="row" style={{ gap: 6 }}>
            <input
              type="number"
              aria-label="Maximum teams"
              min={Math.max(MIN_TEAMS_TO_START, view.teams.length)}
              max={MAX_TEAMS_LIMIT}
              value={maxTeams}
              onChange={(event) => setMaxTeams(Number(event.target.value))}
            />
            <button
              type="button"
              className="primary"
              disabled={maxTeams === view.room.settings.maxTeams}
              onClick={() => {
                playStamp();
                run({ type: 'SET_MAX_TEAMS', maxTeams });
              }}
            >
              Save
            </button>
          </div>
        </div>
      )}

      {isOrganiser && <QuestionBankPanel view={view} />}

      <HostQuests view={view} />

      {isOrganiser && (
        <div className="panel">
          <h2>Change request</h2>
          <input value={changeText} onChange={(event) => setChangeText(event.target.value)} />
          <button
            type="button"
            className="primary full"
            style={{ marginTop: 6 }}
            onClick={() => {
              playStamp();
              void send({ type: 'SET_CHANGE_REQUEST', text: changeText });
            }}
          >
            Publish to every team
          </button>
        </div>
      )}

      <div className="panel">
        <h2>Teams</h2>
        <div className="row">
          <input placeholder="Team id" value={teamId} onChange={(event) => setTeamId(event.target.value)} />
          <input placeholder="Team name" value={teamName} onChange={(event) => setTeamName(event.target.value)} />
          <input placeholder="Team PIN" value={teamPin} onChange={(event) => setTeamPin(event.target.value)} />
          <button
            type="button"
            disabled={teamId.trim() === '' || teamPin.trim().length < 4 || view.room.stage !== 'LOBBY'}
            onClick={() => {
              void (async () => {
                const id = teamId.trim();
                const ack = await send({ type: 'ADD_TEAM', teamId: id, name: teamName.trim() || id });
                if (!ack.ok) {
                  playError();
                  setPinNote(ack.error?.message ?? 'Could not add that team');
                  return;
                }
                playTeamJoined();
                const pinned = await emit<{ ok: boolean; error?: string }>('team:pin', { teamId: id, pin: teamPin.trim() });
                setPinNote(pinned.ok ? `${id} can sign in with that PIN.` : (pinned.error ?? 'PIN not set'));
                setTeamId('');
                setTeamName('');
                setTeamPin('');
              })();
            }}
          >
            Add
          </button>
        </div>
        {pinNote && <p className="muted">{pinNote}</p>}
        {view.teams.map((team) => (
          <div key={team.id} className="row" style={{ marginTop: 6 }}>
            <span>
              {team.name} &middot; <Coins value={team.cash} size={12} />
              {team.status !== 'active' && <span className="tag" style={{ marginLeft: 6 }}>{team.status}</span>}
              {(stage === 'PLANNING' || team.hasProductPlan) && (
                <span className="tag" style={{ marginLeft: 6 }}>
                  {team.hasProductPlan ? 'plan sent' : 'no plan yet'}
                </span>
              )}
            </span>
            {team.status === 'removed' ? (
              <button
                type="button"
                onClick={() => {
                  playTeamJoined();
                  void send({ type: 'READMIT_TEAM', teamId: team.id });
                }}
              >
                Re-admit
              </button>
            ) : (
              <button
                type="button"
                className="danger"
                onClick={() =>
                  setPendingConfirm({
                    title: `Remove ${team.name}?`,
                    message: 'Its components return to the bank and its turns are skipped.',
                    confirmLabel: 'Remove team',
                    run: () => void send({ type: 'REMOVE_TEAM', teamId: team.id }),
                  })
                }
              >
                Remove
              </button>
            )}
          </div>
        ))}
        <p className="muted">
          Re-admitting restores nothing automatically. Put anything right with a logged correction.
        </p>
      </div>

      <div className="panel">
        <h2>Logged correction</h2>
        <div className="row">
          <select value={target} onChange={(event) => setTarget(event.target.value)}>
            <option value="">Pick a team</option>
            {view.teams.map((team) => (
              <option key={team.id} value={team.id}>{team.name}</option>
            ))}
          </select>
          <input type="number" value={delta} onChange={(event) => setDelta(Number(event.target.value))} />
        </div>
        <input placeholder="Why" value={detail} onChange={(event) => setDetail(event.target.value)} style={{ marginTop: 6 }} />
        <button
          type="button"
          className="full"
          style={{ marginTop: 6 }}
          disabled={target === '' || detail.trim() === ''}
          onClick={() => {
            playStamp();
            void send({ type: 'HOST_ADJUST_CASH', teamId: target, delta, detail });
          }}
        >
          Apply and record in the ledger
        </button>
      </div>

      <div className="panel">
        <h2>Recent ledger</h2>
        {view.ledgerTail.slice(-15).reverse().map((entry) => (
          <div key={entry.seq} className="row">
            <span className="muted">
              {nameOf(view, entry.teamId)} &middot; {entry.reason.replace(/_/g, ' ')}
            </span>
            <span style={{ color: entry.delta < 0 ? 'var(--danger)' : 'var(--ok)' }}>
              {entry.delta > 0 ? '+' : ''}{entry.delta}
            </span>
          </div>
        ))}
      </div>

      <ProductPlans view={view} />

      {pendingConfirm && (
        <ConfirmModal
          title={pendingConfirm.title}
          message={pendingConfirm.message}
          confirmLabel={pendingConfirm.confirmLabel}
          danger
          onConfirm={() => {
            pendingConfirm.run();
            setPendingConfirm(null);
          }}
          onCancel={() => setPendingConfirm(null)}
        />
      )}
    </div>
  );
}

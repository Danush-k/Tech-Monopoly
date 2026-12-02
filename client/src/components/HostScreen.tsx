import { useState } from 'react';
import { DEFAULT_CHANGE_REQUEST, MIN_TEAMS_TO_START, STAGE_MINUTES } from '@tm/shared';
import { emit, send } from '../socket.js';
import type { ClientView } from '../useGame.js';
import { nameOf } from './Panels.js';
import { Coins } from './CoinIcon.js';
import { ConfirmModal } from './ConfirmModal.js';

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
  const isOrganiser = role === 'organiser';
  const playing = view.teams.filter((t) => t.status !== 'removed').length;

  return (
    <div>
      <div className="panel">
        <div className="row">
          <h2 style={{ margin: 0 }}>Room {view.room.id} &mdash; {view.room.stage}</h2>
          <button type="button" onClick={onSignOut}>
            Sign out
          </button>
        </div>
        <p className="muted">
          {playing} teams in the room. A room needs at least {MIN_TEAMS_TO_START} to start.
          Timers show the target; you advance each stage yourself.
        </p>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="primary"
            disabled={view.room.stage === 'PLAY' || playing < MIN_TEAMS_TO_START}
            onClick={() => void send({ type: 'START_PLAY' })}
          >
            Start play
          </button>
          {view.room.paused ? (
            <button type="button" onClick={() => void send({ type: 'RESUME' })}>Resume</button>
          ) : (
            <button type="button" onClick={() => void send({ type: 'PAUSE' })}>Pause everything</button>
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
        </div>
      </div>

      {isOrganiser && (
        <div className="panel">
          <h2>Stages</h2>
          <div className="tabs">
            {STAGES.map((stage) => (
              <button
                key={stage}
                type="button"
                className={`tab${view.room.stage === stage ? ' active' : ''}`}
                onClick={() => void send({ type: 'SET_STAGE', stage })}
              >
                {stage} ({STAGE_MINUTES[stage]} min)
              </button>
            ))}
          </div>

          <h2 style={{ marginTop: 12 }}>Change request</h2>
          <input value={changeText} onChange={(event) => setChangeText(event.target.value)} />
          <button
            type="button"
            className="primary full"
            style={{ marginTop: 6 }}
            onClick={() => void send({ type: 'SET_CHANGE_REQUEST', text: changeText })}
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
                  setPinNote(ack.error?.message ?? 'Could not add that team');
                  return;
                }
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
            </span>
            {team.status === 'removed' ? (
              <button type="button" onClick={() => void send({ type: 'READMIT_TEAM', teamId: team.id })}>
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
          onClick={() => void send({ type: 'HOST_ADJUST_CASH', teamId: target, delta, detail })}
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

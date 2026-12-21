import { useState } from 'react';
import {
  DEFAULT_CHANGE_REQUEST,
  MAX_COMPONENT_HOLDERS,
  MAX_TEAMS_LIMIT,
  MIN_COMPONENT_HOLDERS,
  MIN_TEAMS_TO_START,
  PRE_PLAY_STAGES,
  STAGE_MINUTES,
  STAGE_ORDER,
  defaultMaxComponentHolders,
  effectiveMaxHolders,
} from '@tm/shared';
import { emit, send } from '../socket.js';
import { playError, playPause, playResume, playStamp, playTeamJoined, playUiClick } from '../sound.js';
import type { ClientView } from '../useGame.js';
import { nameOf } from './Panels.js';
import { teamColour, teamInitials } from './Board.js';
import { Coins } from './CoinIcon.js';
import { ConfirmModal } from './ConfirmModal.js';
import { ProductPlans } from './JudgeScreen.js';
import { HostQuests } from './SideQuests.js';
import { OwnershipPanel } from './OwnershipPanel.js';
import { QuestionBankPanel } from './QuestionBankPanel.js';

const STAGES = ['BRIEFING', 'PLANNING', 'CHANGE', 'DEMO', 'RESULTS'] as const;

export function HostScreen({
  view,
  onSignOut: _onSignOut,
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
  const currentMaxHolders = effectiveMaxHolders(view.room.settings);
  const defaultHolders = defaultMaxComponentHolders(view.room.settings.maxTeams);
  const [maxHoldersInput, setMaxHoldersInput] = useState(currentMaxHolders);
  const [hostTab, setHostTab] = useState<'plans' | 'bank'>('bank');
  const practice = view.room.settings.practice === true;
  const run = (command: Parameters<typeof send>[0]): void => {
    setNote(null);
    void send(command).then((ack) => {
      if (!ack.ok) {
        playError();
        setNote(ack.error?.message ?? 'That did not work');
      }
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
    <div className="host-dashboard">
      <div className="panel host-hero">
        <div className="host-hero-top">
          <div>
            <div className="host-hero-title">
              <h2>Room {view.room.id}</h2>
              <span className="tag host-stage-pill">{view.room.stage}</span>
              {view.room.paused && <span className="tag danger">PAUSED</span>}
              {practice && <span className="tag practice-tag">Practice</span>}
              {view.room.gameNumber > 1 && <span className="tag">Game {view.room.gameNumber}</span>}
            </div>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              {playing} of {view.room.settings.maxTeams} teams in room &middot; Min {MIN_TEAMS_TO_START} to start
              {practice && ' · Practice room (excluded from event results)'}
            </p>
          </div>
          <div className="host-hero-actions">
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
            <button
              type="button"
              onClick={() => {
                playUiClick();
                document.getElementById('ownership-ledger')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            >
              Property log
            </button>
            {view.room.paused ? (
              <button
                type="button"
                onClick={() => {
                  playResume();
                  run({ type: 'RESUME' });
                }}
              >
                Resume
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  playPause();
                  run({ type: 'PAUSE' });
                }}
              >
                Pause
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
                  run: () => run({ type: 'END_PLAY' }),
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
        </div>

        <div className="host-stepper" role="group" aria-label="Event stages">
          {STAGES.map((next, idx) => {
            const nextAt = STAGE_ORDER.indexOf(next);
            const isCurrent = stage === next;
            const isDone = stageAt > nextAt;
            return (
              <button
                key={next}
                type="button"
                className={`host-step${isCurrent ? ' current' : ''}${isDone ? ' done' : ''}`}
                disabled={!canMoveTo(next)}
                onClick={() =>
                  setPendingConfirm({
                    title: `Move room ${view.room.id} to ${next}?`,
                    message:
                      stage === 'PLAY'
                        ? 'This ends the board game: debts settle, open trades cancel, and net worth freezes. It cannot be undone.'
                        : 'Stages only move forward, so this cannot be undone.',
                    confirmLabel: `Move to ${next}`,
                    run: () => run({ type: 'SET_STAGE', stage: next }),
                  })
                }
              >
                <span className="host-step-num">{isDone ? '✓' : idx + 1}</span>
                <span className="host-step-name">{next}</span>
                <span className="host-step-time">{STAGE_MINUTES[next]}m</span>
              </button>
            );
          })}
        </div>
        {note && <p style={{ color: 'var(--danger)', margin: '8px 0 0' }}>{note}</p>}
      </div>

      <div className="host-grid">
        <div className="host-col-main">
          <div className="panel">
            <div className="row" style={{ marginBottom: 8 }}>
              <h2 style={{ margin: 0 }}>Teams</h2>
              <span className="tag">{playing} / {view.room.settings.maxTeams}</span>
            </div>
            <div className="host-add-team">
              <input placeholder="Team ID" value={teamId} onChange={(event) => setTeamId(event.target.value)} />
              <input placeholder="Team name" value={teamName} onChange={(event) => setTeamName(event.target.value)} />
              <input placeholder="PIN (4+)" value={teamPin} onChange={(event) => setTeamPin(event.target.value)} />
              <button
                type="button"
                className="primary"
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
                Add team
              </button>
            </div>
            {pinNote && <p className="muted" style={{ margin: '6px 0 0' }}>{pinNote}</p>}

            <div className="host-team-list">
              {view.teams.filter((t) => t.status !== 'removed').length === 0 && (
                <p className="muted" style={{ margin: '8px 0 0' }}>No teams added yet.</p>
              )}
              {view.teams
                .filter((team) => team.status !== 'removed')
                .map((team) => {
                  const colour = teamColour(team.order, team.id, team.colour);
                  return (
                    <div key={team.id} className="host-team-row">
                      <div className="host-team-info">
                        <span
                          className="team-badge"
                          style={{ background: colour, width: 26, height: 26, fontSize: 10 }}
                        >
                          {teamInitials(team.name)}
                        </span>
                        <span className={`dot${team.connected ? ' on' : ''}`} title={team.connected ? 'Online' : 'Offline'} />
                        <strong className="host-team-name">{team.name}</strong>
                        {team.status !== 'active' && <span className="tag">{team.status}</span>}
                        {(stage === 'PLANNING' || team.hasProductPlan) && (
                          <span className={`tag${team.hasProductPlan ? ' ok' : ''}`}>
                            {team.hasProductPlan ? 'Plan sent' : 'No plan'}
                          </span>
                        )}
                      </div>
                      <div className="host-team-actions">
                        <Coins value={team.cash} size={13} />
                        <button
                          type="button"
                          className="danger"
                          onClick={() =>
                            setPendingConfirm({
                              title: `Remove ${team.name}?`,
                              message: 'Its components return to the bank and it is removed from the active teams.',
                              confirmLabel: 'Remove team',
                              run: () => run({ type: 'REMOVE_TEAM', teamId: team.id }),
                            })
                          }
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          <HostQuests view={view} />

          <div className="panel">
            <h2 style={{ marginTop: 0 }}>Change request</h2>
            <input value={changeText} onChange={(event) => setChangeText(event.target.value)} />
            <button
              type="button"
              className="primary full"
              style={{ marginTop: 8 }}
              onClick={() => {
                playStamp();
                run({ type: 'SET_CHANGE_REQUEST', text: changeText });
              }}
            >
              Publish to every team
            </button>
          </div>
        </div>

        <div className="host-col-side">
          <div className="panel">
            <h2 style={{ marginTop: 0 }}>Coin correction</h2>
            <div className="host-correction-grid">
              <select value={target} onChange={(event) => setTarget(event.target.value)}>
                <option value="">Pick a team</option>
                {view.teams
                  .filter((team) => team.status !== 'removed')
                  .map((team) => (
                    <option key={team.id} value={team.id}>{team.name}</option>
                  ))}
              </select>
              <input type="number" value={delta} onChange={(event) => setDelta(Number(event.target.value))} />
            </div>
            <div className="host-preset-row">
              {[-100, -50, 50, 100].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="btn-ghost"
                  onClick={() => setDelta((prev) => prev + preset)}
                >
                  {preset > 0 ? `+${preset}` : preset}
                </button>
              ))}
            </div>
            <input
              placeholder="Reason (required for ledger)"
              value={detail}
              onChange={(event) => setDetail(event.target.value)}
              style={{ marginTop: 8 }}
            />
            <button
              type="button"
              className="primary full"
              style={{ marginTop: 8 }}
              disabled={target === '' || delta === 0 || detail.trim() === ''}
              onClick={() => {
                playStamp();
                run({ type: 'HOST_ADJUST_CASH', teamId: target, delta, detail: detail.trim() });
                setDelta(0);
                setDetail('');
              }}
            >
              Apply &amp; record in ledger
            </button>
          </div>

          <div className="panel">
            <div className="row" style={{ marginBottom: 8 }}>
              <h2 style={{ margin: 0 }}>Recent ledger</h2>
              <span className="muted" style={{ fontSize: 11.5 }}>{view.ledgerTail.length} entries</span>
            </div>
            <div className="host-ledger-scroll">
              {view.ledgerTail.length === 0 && <p className="muted" style={{ margin: 0 }}>No transactions yet.</p>}
              {view.ledgerTail.slice(-20).reverse().map((entry) => (
                <div key={entry.seq} className="host-ledger-row">
                  <span className="muted">
                    <strong>{nameOf(view, entry.teamId)}</strong> &middot; {entry.reason.replace(/_/g, ' ')}
                  </span>
                  <span
                    className="mono"
                    style={{ color: entry.delta < 0 ? 'var(--danger)' : 'var(--ok)', fontWeight: 600 }}
                  >
                    {entry.delta > 0 ? '+' : ''}{entry.delta}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="panel">
            <div className="tabs" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className={`tab${hostTab === 'bank' ? ' active' : ''}`}
                onClick={() => setHostTab('bank')}
              >
                Room &amp; Bank
              </button>
              <button
                type="button"
                className={`tab${hostTab === 'plans' ? ' active' : ''}`}
                onClick={() => setHostTab('plans')}
              >
                Product plans
              </button>
            </div>
            {hostTab === 'plans' ? (
              <ProductPlans view={view} />
            ) : (
              <div className="stack">
                <div>
                  <h3 style={{ margin: '0 0 4px' }}>Room size</h3>
                  <p className="muted" style={{ margin: '0 0 8px' }}>
                    Max teams ({MIN_TEAMS_TO_START}&ndash;{MAX_TEAMS_LIMIT}).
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
                <div>
                  <h3 style={{ margin: '0 0 4px' }}>Max component holders (trade limit)</h3>
                  <p className="muted" style={{ margin: '0 0 8px' }}>
                    Total holders per component including initial buy &amp; past owners. Default{' '}
                    <strong>n &minus; 2 = {defaultHolders}</strong> ({Math.max(0, defaultHolders - 1)} trades).
                    Once reached, a component cannot return to the market.
                  </p>
                  <div className="row" style={{ gap: 6 }}>
                    <input
                      type="number"
                      aria-label="Max component holders"
                      min={MIN_COMPONENT_HOLDERS}
                      max={MAX_COMPONENT_HOLDERS}
                      value={maxHoldersInput}
                      onChange={(event) => setMaxHoldersInput(Number(event.target.value))}
                    />
                    <button
                      type="button"
                      className="primary"
                      disabled={
                        !Number.isInteger(maxHoldersInput) ||
                        maxHoldersInput < MIN_COMPONENT_HOLDERS ||
                        maxHoldersInput > MAX_COMPONENT_HOLDERS ||
                        maxHoldersInput === view.room.settings.maxComponentHolders
                      }
                      onClick={() => {
                        playStamp();
                        run({ type: 'SET_MAX_COMPONENT_HOLDERS', maxHolders: maxHoldersInput });
                      }}
                    >
                      Save
                    </button>
                    {view.room.settings.maxComponentHolders !== undefined && (
                      <button
                        type="button"
                        onClick={() => {
                          playStamp();
                          setMaxHoldersInput(defaultHolders);
                          run({ type: 'SET_MAX_COMPONENT_HOLDERS', maxHolders: null });
                        }}
                      >
                        Default ({defaultHolders})
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <h3 style={{ margin: '0 0 4px' }}>Player locator pins</h3>
                  <p className="muted" style={{ margin: '0 0 8px' }}>
                    When on, edge tile pins sit inside the board centre perimeter pointing to
                    their tile. Corner pins always stay inside corner boxes.
                  </p>
                  <button
                    type="button"
                    className={view.room.settings.edgePinsInside !== false ? 'primary' : ''}
                    onClick={() => {
                      playStamp();
                      run({
                        type: 'SET_EDGE_PINS_INSIDE',
                        enabled: view.room.settings.edgePinsInside === false,
                      });
                    }}
                  >
                    {view.room.settings.edgePinsInside !== false
                      ? 'Edge pins: Inside perimeter'
                      : 'Edge pins: On tile'}
                  </button>
                </div>
                <div>
                  <h3 style={{ margin: '0 0 4px' }}>Component upgrades</h3>
                  <p className="muted" style={{ margin: '0 0 8px' }}>
                    Teams invest in components to raise their rent, through Beta, Pro and
                    Enterprise. The three-on-a-side bonus is off in this mode. Can only be
                    changed before play starts.
                  </p>
                  <div className="row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className={view.room.settings.upgrades ? 'primary' : ''}
                      disabled={view.room.playStartedAt !== null || view.room.stage === 'PLAY'}
                      onClick={() => {
                        playStamp();
                        run({ type: 'SET_UPGRADE_MODE', enabled: view.room.settings.upgrades !== true });
                      }}
                    >
                      {view.room.settings.upgrades ? 'Upgrades are On' : 'Upgrades are Off'}
                    </button>
                    {(view.room.playStartedAt !== null || view.room.stage === 'PLAY') && (
                      <span className="muted" style={{ fontSize: 12 }}>Locked once play starts</span>
                    )}
                  </div>
                </div>
                <QuestionBankPanel view={view} />
              </div>
            )}
          </div>
        </div>
      </div>

      <OwnershipPanel view={view} />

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

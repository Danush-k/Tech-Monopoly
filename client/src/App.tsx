import { useEffect, useState } from 'react';
import { PHASE_SECONDS, TURN_BUDGET_SECONDS } from '@tm/shared';
import { Board } from './components/Board.js';
import { BuildScreen } from './components/BuildScreen.js';
import { HostScreen } from './components/HostScreen.js';
import { JudgeScreen } from './components/JudgeScreen.js';
import { Results } from './components/Results.js';
import { Dice } from './components/Dice.js';
import { EventLog } from './components/EventLog.js';
import { Join } from './components/Join.js';
import { ActiveModal, Countdown, DebtBanner } from './components/Modals.js';
import { LeftPanel, RightPanel, nameOf } from './components/Panels.js';
import { TileCard } from './components/TileCard.js';
import { TradeComposer, TradeInbox } from './components/Trade.js';
import { send } from './socket.js';
import { useGame, useTicker } from './useGame.js';

export function App(): JSX.Element {
  const { session, view, log, connected, error, signIn, signOut, serverNow } = useGame();
  useTicker(250);
  const now = serverNow();

  const [tab, setTab] = useState<'game' | 'build' | 'judge' | 'host' | 'results'>('game');
  const [selectedTile, setSelectedTile] = useState<number | null>(null);
  const [showComposer, setShowComposer] = useState(false);
  const [showInbox, setShowInbox] = useState(false);

  // Escape closes whatever is open on top.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      setSelectedTile(null);
      setShowComposer(false);
      setShowInbox(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!session) return <Join onSignIn={signIn} error={error} />;

  if (!view) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}>
        <div className="panel">
          <p>{connected ? 'Loading the room...' : 'Reconnecting...'}</p>
          <button type="button" onClick={signOut}>Sign out</button>
        </div>
      </div>
    );
  }

  const me = view.me;
  const turn = view.turn;
  const myTurn = turn?.teamId === me?.id;
  const role = session.role;

  const tabs: { id: typeof tab; label: string }[] = [
    { id: 'game', label: 'Game' },
    ...(role === 'team' ? [{ id: 'build' as const, label: 'Build' }] : []),
    ...(role === 'judge' ? [{ id: 'judge' as const, label: 'Judge' }] : []),
    ...(role === 'host' || role === 'organiser' ? [{ id: 'host' as const, label: 'Host' }] : []),
    { id: 'results', label: 'Results' },
  ];

  if (tab !== 'game') {
    return (
      <div style={{ padding: 12, height: '100%', overflowY: 'auto' }}>
        <Tabs tabs={tabs} current={tab} onChange={setTab} onSignOut={signOut} />
        {tab === 'build' && <BuildScreen view={view} />}
        {tab === 'judge' && <JudgeScreen view={view} judgeId={session.token.slice(0, 8)} />}
        {tab === 'host' && <HostScreen view={view} role={role} />}
        {tab === 'results' && <Results view={view} />}
      </div>
    );
  }

  const canRoll = myTurn && turn?.phase === 'ROLL' && !view.room.paused;
  const canEndTurn = myTurn && turn?.phase === 'TURN_END';

  return (
    <div className="app">
      <LeftPanel view={view} onOpenTrades={() => setShowInbox(true)} />

      <Board view={view} onSelectTile={setSelectedTile}>
        <Tabs tabs={tabs} current={tab} onChange={setTab} onSignOut={signOut} />
        {view.room.paused && (
          <div className="turn-banner" style={{ borderColor: 'var(--danger)' }}>
            Paused by the host &mdash; every timer is frozen
          </div>
        )}

        {turn ? (
          <>
            <div className={`turn-banner${myTurn ? ' mine' : ''}`}>
              {nameOf(view, turn.teamId)}&rsquo;s turn &middot; {phaseLabel(turn.phase)} &middot; round{' '}
              {turn.round} of 9
            </div>
            <Dice dice={turn.dice} />
            {canRoll && (
              <button type="button" className="primary" onClick={() => void send({ type: 'ROLL', teamId: me!.id })}>
                Roll dice
              </button>
            )}
            {canEndTurn && (
              <button type="button" onClick={() => void send({ type: 'END_TURN', teamId: me!.id })}>
                End turn
              </button>
            )}
            <div style={{ width: 260 }}>
              <Countdown deadline={turn.deadline} now={now} total={budgetFor(turn.phase)} />
            </div>
          </>
        ) : (
          <div className="turn-banner">
            {view.room.stage === 'LOBBY' ? 'Waiting for the host to start' : `Stage: ${view.room.stage}`}
          </div>
        )}

        {me && <DebtBanner view={view} now={now} />}
        <EventLog log={log} view={view} />
      </Board>

      <RightPanel
        view={view}
        onCreateTrade={() => setShowComposer(true)}
        onViewTrade={() => setShowInbox(true)}
      />

      <ActiveModal view={view} now={now} />
      {selectedTile !== null && (
        <TileCard view={view} index={selectedTile} onClose={() => setSelectedTile(null)} />
      )}
      {showComposer && <TradeComposer view={view} onClose={() => setShowComposer(false)} />}
      {showInbox && <TradeInbox view={view} onClose={() => setShowInbox(false)} />}
    </div>
  );
}

function Tabs({
  tabs,
  current,
  onChange,
  onSignOut,
}: {
  tabs: { id: 'game' | 'build' | 'judge' | 'host' | 'results'; label: string }[];
  current: string;
  onChange: (next: 'game' | 'build' | 'judge' | 'host' | 'results') => void;
  onSignOut: () => void;
}): JSX.Element {
  return (
    <div className="tabs">
      {tabs.map((entry) => (
        <button
          key={entry.id}
          type="button"
          className={`tab${current === entry.id ? ' active' : ''}`}
          onClick={() => onChange(entry.id)}
        >
          {entry.label}
        </button>
      ))}
      <button type="button" className="tab" onClick={onSignOut}>
        Sign out
      </button>
    </div>
  );
}

function phaseLabel(phase: string): string {
  switch (phase) {
    case 'ROLL': return 'rolling';
    case 'REROLL_PROMPT': return 'deciding on a re-roll';
    case 'MOVE': return 'moving';
    case 'RESOLVE': return 'resolving the tile';
    case 'CARD_DISCARD': return 'discarding a card';
    case 'TURN_END': return 'wrapping up';
    default: return phase.toLowerCase();
  }
}

function budgetFor(phase: string): number {
  switch (phase) {
    case 'ROLL': return PHASE_SECONDS.roll;
    case 'REROLL_PROMPT': return PHASE_SECONDS.rerollPrompt;
    case 'TURN_END': return PHASE_SECONDS.turnEnd;
    case 'CARD_DISCARD': return PHASE_SECONDS.cardDiscard;
    default: return TURN_BUDGET_SECONDS;
  }
}

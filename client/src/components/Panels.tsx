import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { componentAt, mortgageReceive, redeemCost } from '@tm/shared';
import { emit, send } from '../socket.js';
import { getVolume, isSoundEnabled, setSoundEnabled, setVolume } from '../sound.js';
import { BG_THEMES, applyBgTheme, getSavedBgTheme } from '../themes.js';
import type { ClientView } from '../useGame.js';
import { teamColour, teamInitials } from './Board.js';
import { CoinIcon, Coins } from './CoinIcon.js';
import { ComponentLogo } from './ComponentLogo.js';
import { ConfirmModal } from './ConfirmModal.js';
import { TeamQuests } from './SideQuests.js';

export function LeftPanel({ view, onOpenTrades }: { view: ClientView; onOpenTrades: () => void }): JSX.Element {
  const inviteLink = `${window.location.origin}/?room=${view.room.id}`;
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);
  const chatRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [view.chat.length]);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const say = async (): Promise<void> => {
    const text = draft.trim();
    if (text.length === 0) return;
    const reply = await emit<{ ok: boolean; error?: string }>('chat', { text });
    if (reply?.ok) {
      setDraft('');
      setChatError(null);
    } else {
      setChatError(reply?.error ?? 'Could not send');
    }
  };

  const openTradeCount = view.trades.filter((t) => t.status === 'open' || t.status === 'countered').length;

  return (
    <div className="scroll left-rail">
      <div className="panel">
        <h1 className="logo">
          Tech <em>Monopoly</em>
        </h1>
        <p className="muted" style={{ margin: '4px 0 0' }}>
          Campus Event Hub &middot; {view.room.name}
        </p>
      </div>

      <div className="panel">
        <h2>🔗 Invite teams</h2>
        <div className="row" style={{ gap: 6 }}>
          <input readOnly value={inviteLink} aria-label="Invite link" />
          <button type="button" className="primary" style={{ flexShrink: 0 }} onClick={() => void copy()}>
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
      </div>

      <div className="panel chat-panel">
        <h2>💬 Chat</h2>
        <div className="chat-log" ref={chatRef}>
          {view.chat.length === 0 ? (
            <p className="chat-empty">No messages yet</p>
          ) : (
            view.chat.map((message) => (
              <div key={message.id} className="chat-msg">
                <div className="row">
                  <strong>{message.authorName}</strong>
                  <span className="muted" style={{ fontSize: 10 }}>
                    {new Date(message.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <span>{message.text}</span>
              </div>
            ))
          )}
        </div>
        {chatError && <p className="muted">{chatError}</p>}
        <div className="row" style={{ marginTop: 8, gap: 6 }}>
          <input
            value={draft}
            maxLength={200}
            placeholder="Type a message"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void say();
            }}
          />
          <button
            type="button"
            aria-label="Send message"
            style={{ flexShrink: 0 }}
            onClick={() => void say()}
          >
            &rsaquo;
          </button>
        </div>
      </div>

      <div className="panel">
        <button type="button" className="full" onClick={onOpenTrades}>
          Open trades{openTradeCount > 0 ? ` (${openTradeCount})` : ''}
        </button>
      </div>
    </div>
  );
}

export function RightPanel({
  view,
  onCreateTrade,
  onViewTrade,
}: {
  view: ClientView;
  onCreateTrade: () => void;
  onViewTrade: (threadId: string) => void;
}): JSX.Element {
  const me = view.me;
  const myTeam = me ? view.teams.find((t) => t.id === me.id) : undefined;
  const myProperties = Object.values(view.properties).filter((p) => p.ownerId === me?.id);
  const myLicences = view.licences.filter((l) => l.teamId === me?.id);
  const openTrades = view.trades.filter((t) => t.status === 'open' || t.status === 'countered');
  const canManage = view.turn?.teamId === me?.id && view.turn?.phase === 'TURN_END';
  const [soundOn, setSoundOn] = useState(isSoundEnabled);
  const [volume, setVolumeState] = useState(getVolume);
  const [bgTheme, setBgTheme] = useState(getSavedBgTheme);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bankruptOpen, setBankruptOpen] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    message: string;
    note?: string;
    confirmLabel: string;
    danger?: boolean;
    run: () => void;
  } | null>(null);

  const ownedCounts = new Map<string, number>();
  for (const prop of Object.values(view.properties)) {
    if (prop.ownerId) {
      ownedCounts.set(prop.ownerId, (ownedCounts.get(prop.ownerId) ?? 0) + 1);
    }
  }

  const openTradeCount = view.trades.filter((t) => t.status === 'open' || t.status === 'countered').length;

  return (
    <div className="scroll">
      <TeamsPanel view={view} ownedCounts={ownedCounts} />

      {myTeam && myTeam.rateLimitTurns > 0 && (
        <div className="panel rate-limit-note" role="status">
          API Rate Limit: no buying on your next {myTeam.rateLimitTurns === 1 ? 'turn' : `${myTeam.rateLimitTurns} turns`}.
        </div>
      )}
      {view.turn?.rateLimited && view.turn.teamId === me?.id && (
        <div className="panel rate-limit-note" role="status">
          API Rate Limit: you cannot buy components or licences this turn.
        </div>
      )}

      <TeamQuests view={view} />

      {me && (
        <div className="bankrupt-bar">
          {view.auction?.highestBidderId === me.id && (
            <span className="muted" style={{ fontSize: 11 }}>Highest bidder</span>
          )}
          <button
            type="button"
            className="bankrupt-pill"
            disabled={view.auction?.highestBidderId === me.id}
            onClick={() => setBankruptOpen(true)}
            title={
              view.auction?.highestBidderId === me.id
                ? 'Disabled while you hold the highest auction bid'
                : 'Declare bankruptcy'
            }
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M3 2a.75.75 0 0 1 .75.75V3h8.5a.75.75 0 0 1 .6 1.2L11 6.75l1.85 2.55a.75.75 0 0 1-.6 1.2H3.75v3.75a.75.75 0 0 1-1.5 0V2.75A.75.75 0 0 1 3 2Z" />
            </svg>
            Bankrupt
          </button>
        </div>
      )}

      {me && bankruptOpen && (
        <div className="backdrop" onClick={() => setBankruptOpen(false)}>
          <div
            className="modal bankrupt-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bankrupt-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close-x"
              aria-label="Close"
              onClick={() => setBankruptOpen(false)}
            >
              &times;
            </button>
            <h3 id="bankrupt-title">File your bankruptcy</h3>
            <p>
              Are you sure you want to bankrupt?
              <br />
              You will lose all your money and purchased properties!
            </p>
            <p className="bankrupt-warn">This cannot be undone.</p>
            <div className="bankrupt-actions">
              <button
                type="button"
                className="bankrupt-confirm-btn"
                onClick={() => {
                  setBankruptOpen(false);
                  void send({ type: 'DECLARE_BANKRUPTCY', teamId: me.id });
                }}
              >
                Bankrupt
              </button>
              <button
                type="button"
                className="bankrupt-cancel-btn"
                onClick={() => setBankruptOpen(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="panel sidebar-section">
        <div className="row">
          <h2 style={{ margin: 0 }}>Trades</h2>
          <button
            type="button"
            className="sidebar-create-btn"
            onClick={onCreateTrade}
            disabled={!me}
          >
            + Create
          </button>
        </div>
        {openTrades.length === 0 ? (
          <p className="muted sidebar-empty">No open trade offers</p>
        ) : (
          <div className="stack" style={{ gap: 6, marginTop: 8 }}>
            {openTrades.map((trade) => (
              <div key={trade.id} className="trade-row">
                <span className="trade-row-label">
                  {nameOf(view, trade.fromTeamId)} &rarr; {trade.toTeamId === 'ALL' ? 'All' : nameOf(view, trade.toTeamId)}
                </span>
                <button type="button" className="compact-btn" onClick={() => onViewTrade(trade.id)}>
                  View
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {me && (
        <div className="panel sidebar-section">
          <div className="row" style={{ marginBottom: myProperties.length > 0 ? 8 : 2 }}>
            <h2 style={{ margin: 0 }}>My properties</h2>
            <span className="sidebar-count">{myProperties.length}</span>
          </div>
          {myProperties.length === 0 ? (
            <p className="muted sidebar-empty">Click any unowned property you land on to buy it.</p>
          ) : (
            <div className="prop-list">
              {myProperties.map((property) => {
                const component = componentAt(property.index);
                if (!component) return null;
                const mVal = mortgageReceive(component.price);
                const rCost = redeemCost(component.price);
                return (
                  <div
                    key={property.index}
                    className={`prop-row side-accent-${component.side}${property.mortgaged ? ' is-mortgaged' : ''}`}
                  >
                    <span className="prop-row-icon" aria-hidden="true">
                      <ComponentLogo index={property.index} size={20} />
                    </span>
                    <div className="prop-row-info">
                      <span className="prop-row-name">{component.name}</span>
                      <span className="prop-row-meta">
                        {property.mortgaged ? 'Mortgaged' : <Coins value={`${component.rent} rent`} size={11} />}
                      </span>
                    </div>
                    {property.mortgaged ? (
                      <button
                        type="button"
                        className="prop-action-btn redeem"
                        disabled={!canManage || (myTeam?.cash ?? 0) < rCost}
                        onClick={() => void send({ type: 'REDEEM', teamId: me.id, index: property.index })}
                        title={`Redeem for ${rCost} coins`}
                      >
                        Redeem {rCost}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="prop-action-btn"
                        disabled={(!canManage && !view.debts[me.id]) || property.locked}
                        onClick={() =>
                          setPendingConfirm({
                            title: `Mortgage ${component.name}?`,
                            message: `Receive +${mVal} coins immediately.`,
                            note: `Rent is paused until you redeem it for ${rCost} coins.`,
                            confirmLabel: `Mortgage +${mVal}`,
                            run: () => void send({ type: 'MORTGAGE', teamId: me.id, index: property.index }),
                          })
                        }
                        title={`Mortgage for +${mVal} coins`}
                      >
                        +{mVal}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {me && (
        <div className="panel sidebar-section">
          <div className="row" style={{ marginBottom: 6 }}>
            <h2 style={{ margin: 0 }}>Cards &amp; licences</h2>
            <span className="sidebar-count">{me.cards.length}/2 · {myLicences.length}</span>
          </div>
          {me.cards.length === 0 && myLicences.length === 0 ? (
            <p className="muted sidebar-empty">No power cards or build licences yet</p>
          ) : (
            <div className="stack" style={{ gap: 6 }}>
              {me.cards.map((card, i) => (
                <div key={`${card}-${i}`} className="prop-row">
                  <div className="prop-row-info">
                    <span className="prop-row-name">{cardLabel(card)}</span>
                    <span className="prop-row-meta">{cardDescription(card)}</span>
                  </div>
                  {card === 'double_rent' && (
                    <button
                      type="button"
                      className="prop-action-btn redeem"
                      disabled={myTeam?.armedDouble}
                      onClick={() =>
                        setPendingConfirm({
                          title: 'Arm Double Rent?',
                          message: 'Your next opponent rent collection will be doubled.',
                          confirmLabel: 'Arm Double Rent',
                          run: () => void send({ type: 'ARM_DOUBLE_RENT', teamId: me.id }),
                        })
                      }
                    >
                      {myTeam?.armedDouble ? 'Armed' : 'Arm'}
                    </button>
                  )}
                </div>
              ))}
              {myLicences.length > 0 && (
                <div className="licence-chips">
                  {myLicences.map((licence) => (
                    <span key={licence.index} className="licence-chip">
                      {componentAt(licence.index)?.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {me && me.twists.length > 0 && (
        <div className="panel">
          <h2>Client twists</h2>
          {me.twists.map((twist) => (
            <p key={twist} className="muted">
              {twist}
            </p>
          ))}
        </div>
      )}

      <div className="panel">
        <button
          type="button"
          className="row full settings-toggle"
          aria-expanded={settingsOpen}
          onClick={() => setSettingsOpen((v) => !v)}
        >
          <span>⚙️ Game settings</span>
          <span className="muted">{settingsOpen ? '▲' : '▼'}</span>
        </button>
        {settingsOpen && (
          <div className="stack" style={{ marginTop: 8, gap: 4 }}>
            <div className="row"><span className="muted">Maximum teams</span><span>{view.room.settings.maxTeams}</span></div>
            <div className="row"><span className="muted">Private room</span><span>{view.room.settings.privateRoom ? 'On' : 'Off'}</span></div>
            <div className="row"><span className="muted">Turn limit</span><span>{view.room.settings.turnLimitSeconds} sec</span></div>
            <div className="row"><span className="muted">Starting coins</span><Coins value={view.room.settings.startingCash} size={12} /></div>
            <div className="row"><span className="muted">Market shift</span><span>{view.marketShifted ? 'Applied' : 'Round 7'}</span></div>
            <div className="row" style={{ marginTop: 4 }}>
              <span className="muted">Board theme</span>
              <div className="theme-swatches" role="group" aria-label="Background theme">
                {BG_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`theme-swatch${bgTheme === t.id ? ' active' : ''}`}
                    style={{ background: t.swatch }}
                    title={`${t.label} — ${t.hint}`}
                    aria-label={t.label}
                    aria-pressed={bgTheme === t.id}
                    onClick={() => {
                      applyBgTheme(t.id);
                      setBgTheme(t.id);
                    }}
                  />
                ))}
              </div>
            </div>
            <div className="row" style={{ marginTop: 4 }}>
              <span className="muted">Sound effects</span>
              <button
                type="button"
                style={{ padding: '2px 10px', fontSize: 12 }}
                onClick={() => {
                  const next = !soundOn;
                  setSoundEnabled(next);
                  setSoundOn(next);
                }}
              >
                {soundOn ? 'On' : 'Off'}
              </button>
            </div>
            {soundOn && (
              <div className="row" style={{ marginTop: 2 }}>
                <span className="muted">Volume</span>
                <input
                  type="range"
                  aria-label="Sound volume"
                  min={0}
                  max={1}
                  step={0.1}
                  value={volume}
                  style={{ width: 110, padding: 0 }}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setVolume(next);
                    setVolumeState(next);
                  }}
                />
              </div>
            )}
          </div>
        )}
      </div>
      {pendingConfirm && (
        <ConfirmModal
          title={pendingConfirm.title}
          message={pendingConfirm.message}
          note={pendingConfirm.note}
          confirmLabel={pendingConfirm.confirmLabel}
          danger={pendingConfirm.danger}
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

const BURST_VECTORS = [
  { tx: '-16px', ty: '-18px', delay: '0ms' },
  { tx: '12px', ty: '-22px', delay: '50ms' },
  { tx: '-8px', ty: '-28px', delay: '95ms' },
  { tx: '18px', ty: '-12px', delay: '130ms' },
];

const STREAM_DELAYS = ['0ms', '85ms', '170ms', '255ms'];

/** Teams list with real-time +/- coin deltas, smooth counting, and coin flow particles. */
function TeamsPanel({ view, ownedCounts }: { view: ClientView; ownedCounts: Map<string, number> }): JSX.Element {
  const prevCashRef = useRef<Map<string, number>>(new Map());
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const deltaTimersRef = useRef<Map<string, number>>(new Map());
  const burstTimersRef = useRef<Map<string, number>>(new Map());
  const flowTimersRef = useRef<Set<number>>(new Set());
  const seqRef = useRef(0);

  const [deltas, setDeltas] = useState<Record<string, { id: number; amount: number }>>({});
  const [bursts, setBursts] = useState<Record<string, { id: number; positive: boolean }>>({});
  const [flows, setFlows] = useState<Array<{ id: number; fromY: number; toY: number }>>([]);

  useEffect(() => {
    const changes: Array<{ teamId: string; diff: number }> = [];
    for (const team of view.teams) {
      if (team.status === 'removed') continue;
      const prev = prevCashRef.current.get(team.id);
      if (prev === undefined) {
        prevCashRef.current.set(team.id, team.cash);
        continue;
      }
      const diff = team.cash - prev;
      if (diff !== 0) {
        prevCashRef.current.set(team.id, team.cash);
        changes.push({ teamId: team.id, diff });
      }
    }
    if (changes.length === 0) return;

    setDeltas((cur) => {
      const next = { ...cur };
      for (const { teamId, diff } of changes) {
        next[teamId] = { id: ++seqRef.current, amount: diff };
      }
      return next;
    });
    setBursts((cur) => {
      const next = { ...cur };
      for (const { teamId, diff } of changes) {
        next[teamId] = { id: seqRef.current, positive: diff > 0 };
      }
      return next;
    });

    for (const { teamId } of changes) {
      const prevDeltaTimer = deltaTimersRef.current.get(teamId);
      if (prevDeltaTimer) window.clearTimeout(prevDeltaTimer);
      deltaTimersRef.current.set(
        teamId,
        window.setTimeout(() => {
          deltaTimersRef.current.delete(teamId);
          setDeltas((cur) => {
            if (!(teamId in cur)) return cur;
            const next = { ...cur };
            delete next[teamId];
            return next;
          });
        }, 2600),
      );

      const prevBurstTimer = burstTimersRef.current.get(teamId);
      if (prevBurstTimer) window.clearTimeout(prevBurstTimer);
      burstTimersRef.current.set(
        teamId,
        window.setTimeout(() => {
          burstTimersRef.current.delete(teamId);
          setBursts((cur) => {
            if (!(teamId in cur)) return cur;
            const next = { ...cur };
            delete next[teamId];
            return next;
          });
        }, 850),
      );
    }

    const payers = changes.filter((c) => c.diff < 0);
    const receivers = changes.filter((c) => c.diff > 0);
    if (payers.length > 0 && receivers.length > 0) {
      const spawned: Array<{ id: number; fromY: number; toY: number }> = [];
      for (const payer of payers) {
        const fromEl = rowRefs.current.get(payer.teamId);
        if (!fromEl) continue;
        const fromY = fromEl.offsetTop + fromEl.offsetHeight / 2;
        for (const receiver of receivers) {
          const toEl = rowRefs.current.get(receiver.teamId);
          if (!toEl) continue;
          const toY = toEl.offsetTop + toEl.offsetHeight / 2;
          const flowId = ++seqRef.current;
          spawned.push({ id: flowId, fromY, toY });
          const timer = window.setTimeout(() => {
            flowTimersRef.current.delete(timer);
            setFlows((cur) => cur.filter((f) => f.id !== flowId));
          }, 920);
          flowTimersRef.current.add(timer);
        }
      }
      if (spawned.length > 0) {
        setFlows((cur) => [...cur, ...spawned]);
      }
    }
  }, [view.teams]);

  useEffect(() => {
    const dTimers = deltaTimersRef.current;
    const bTimers = burstTimersRef.current;
    const fTimers = flowTimersRef.current;
    return () => {
      dTimers.forEach((t) => window.clearTimeout(t));
      bTimers.forEach((t) => window.clearTimeout(t));
      fTimers.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const activeTeams = [...view.teams]
    .filter((t) => t.status !== 'removed')
    .sort((a, b) => a.order - b.order);

  return (
    <div className="panel">
      <h2>Teams</h2>
      <div className="stack teams-stack" style={{ gap: 2 }}>
        {activeTeams.map((team) => {
          const delta = deltas[team.id];
          const burst = bursts[team.id];
          const flashClass = burst ? (burst.positive ? ' cash-gain' : ' cash-loss') : '';
          return (
            <div
              key={team.id}
              ref={(el) => {
                if (el) rowRefs.current.set(team.id, el);
                else rowRefs.current.delete(team.id);
              }}
              className={`team-row${view.turn?.teamId === team.id ? ' active' : ''}${flashClass}`}
            >
              <span className="team-badge" style={{ background: teamColour(team.order, team.id) }}>
                {teamInitials(team.name)}
              </span>
              <span className="team-name">{team.name}</span>
              <span
                className={team.connected ? 'online-dot' : 'offline-dot'}
                title={team.connected ? 'Online' : 'Offline'}
                aria-label={team.connected ? 'Online' : 'Offline'}
              />
              {team.status === 'bankrupt' && <span className="tag bankrupt">bankrupt</span>}
              {view.debts[team.id] && <span className="tag debt">debt</span>}
              <span className="team-props-pill" title="Properties owned">
                {ownedCounts.get(team.id) ?? 0}p
              </span>
              <div className="team-cash-col">
                <span className={`cash${burst ? (burst.positive ? ' bump-up' : ' bump-down') : ''}`}>
                  <Coins value={<AnimatedCash value={team.cash} />} size={13} />
                </span>
                {delta && (
                  <span
                    key={`delta-${delta.id}`}
                    className={`cash-delta ${delta.amount > 0 ? 'gain' : 'loss'}`}
                    aria-live="polite"
                  >
                    {delta.amount > 0 ? `+${delta.amount}` : delta.amount}
                  </span>
                )}
                {burst && (
                  <span key={`burst-${burst.id}`} className="coin-burst-anchor" aria-hidden="true">
                    {BURST_VECTORS.map((v, idx) => (
                      <span
                        key={idx}
                        className={`coin-burst-dot ${burst.positive ? 'in' : 'out'}`}
                        style={{ '--tx': v.tx, '--ty': v.ty, '--delay': v.delay } as CSSProperties}
                      >
                        <CoinIcon size={10} />
                      </span>
                    ))}
                  </span>
                )}
              </div>
            </div>
          );
        })}

        {flows.map((flow) => (
          <div key={flow.id} className="coin-flow-stream" aria-hidden="true">
            {STREAM_DELAYS.map((delay, idx) => (
              <span
                key={idx}
                className="coin-flow-dot"
                style={
                  {
                    '--from-y': `${flow.fromY}px`,
                    '--to-y': `${flow.toY}px`,
                    '--delay': delay,
                  } as CSSProperties
                }
              >
                <CoinIcon size={11} />
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function AnimatedCash({ value }: { value: number }): JSX.Element {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);

  useEffect(() => {
    const start = shownRef.current;
    const diff = value - start;
    if (diff === 0) return;
    const startTime = performance.now();
    const duration = 450;
    let raf = 0;
    const tick = (now: number): void => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(start + diff * eased);
      shownRef.current = next;
      setShown(next);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <>{shown}</>;
}

function cardDescription(card: string): string {
  switch (card) {
    case 'shield': return 'Skip one rent payment when landing on an owned tile.';
    case 'double_rent': return 'Double the next rent payment you collect.';
    case 'jail_pass': return 'Skip the Debug Jail bug question with no penalty.';
    case 'hint': return 'Remove two wrong options on a buy question.';
    case 'reroll': return 'Replace your dice roll before moving.';
    default: return '';
  }
}

export function nameOf(view: ClientView, teamId: string): string {
  return view.teams.find((t) => t.id === teamId)?.name ?? teamId;
}

export function cardLabel(card: string): string {
  switch (card) {
    case 'shield': return 'Shield';
    case 'double_rent': return 'Double Rent';
    case 'jail_pass': return 'Jail Pass';
    case 'hint': return 'Hint';
    case 'reroll': return 'Re-roll';
    default: return card;
  }
}

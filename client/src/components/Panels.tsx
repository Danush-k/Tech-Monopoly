import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { componentAt, effectiveMaxHolders, upgradeTierName } from '@tm/shared';
import { emit, send } from '../socket.js';
import {
  getVolume,
  isSoundEnabled,
  playError,
  playSend,
  playUiClick,
  playUiSelect,
  setSoundEnabled,
  setVolume,
} from '../sound.js';
import { BG_THEMES, applyBgTheme, getSavedBgTheme } from '../themes.js';
import type { ClientView } from '../useGame.js';
import { teamColour, teamInitials } from './Board.js';
import { CoinIcon, Coins } from './CoinIcon.js';
import { ComponentLogo } from './ComponentLogo.js';
import { OwnershipPanel } from './OwnershipPanel.js';
import { TeamQuests } from './SideQuests.js';

/** Room chat, shown in the left drawer. */
export function ChatPanel({ view }: { view: ClientView }): JSX.Element {
  const [draft, setDraft] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);
  const chatRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [view.chat.length]);

  const say = async (): Promise<void> => {
    const text = draft.trim();
    if (text.length === 0) return;
    const reply = await emit<{ ok: boolean; error?: string }>('chat', { text });
    if (reply?.ok) {
      playSend();
      setDraft('');
      setChatError(null);
    } else {
      playError();
      setChatError(reply?.error ?? 'Could not send');
    }
  };

  return (
    <div className="drawer-section chat-panel">
      <h2>Chat</h2>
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
          placeholder="Message the room"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void say();
          }}
        />
        <button type="button" style={{ flexShrink: 0 }} onClick={() => void say()}>
          Send
        </button>
      </div>
    </div>
  );
}

/** The room's join link, shown in the left drawer. */
export function InvitePanel({ view }: { view: ClientView }): JSX.Element {
  const inviteLink = `${window.location.origin}/?room=${view.room.id}`;
  const [copied, setCopied] = useState(false);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      playUiClick();
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      playError();
      setCopied(false);
    }
  };
  return (
    <div className="drawer-section">
      <h2>Invite teams</h2>
      <p className="muted" style={{ marginTop: 0 }}>Share this link; it opens {view.room.name} on the sign-in page.</p>
      <input readOnly value={inviteLink} aria-label="Invite link" />
      <button type="button" className="primary full" style={{ marginTop: 6 }} onClick={() => void copy()}>
        {copied ? 'Copied' : 'Copy link'}
      </button>
    </div>
  );
}

/**
 * Component upgrades. A host flips it before play starts;
 * everyone else reads it. Locked once a game has begun, because the tier a
 * component sits on decides what it charges.
 */
function UpgradeModeRow({ view, role }: { view: ClientView; role?: string }): JSX.Element {
  const on = view.room.settings.upgrades === true;
  const canSet = role === 'host';
  const locked = view.room.playStartedAt !== null || view.room.stage === 'PLAY';

  if (!canSet) {
    return (
      <div className="row">
        <span className="muted">Component upgrades</span>
        <span>{on ? 'On' : 'Off'}</span>
      </div>
    );
  }

  return (
    <div className="row">
      <span className="muted">Component upgrades</span>
      <button
        type="button"
        style={{ padding: '2px 10px', fontSize: 12 }}
        disabled={locked}
        title={locked ? 'Locked once play starts' : 'Teams upgrade components to raise rent'}
        onClick={() => {
          playUiSelect();
          void send({ type: 'SET_UPGRADE_MODE', enabled: !on });
        }}
      >
        {on ? 'On' : 'Off'}
      </button>
    </div>
  );
}

function EdgePinsRow({ view, role }: { view: ClientView; role?: string }): JSX.Element {
  const on = view.room.settings.edgePinsInside !== false;
  const canSet = role === 'host';

  if (!canSet) {
    return (
      <div className="row">
        <span className="muted">Edge token pins</span>
        <span>{on ? 'Inside rim' : 'On tile'}</span>
      </div>
    );
  }

  return (
    <div className="row">
      <span className="muted">Edge token pins</span>
      <button
        type="button"
        style={{ padding: '2px 10px', fontSize: 12 }}
        title="Place edge player pins inside the centre perimeter (corner pins stay inside corners)"
        onClick={() => {
          playUiSelect();
          void send({ type: 'SET_EDGE_PINS_INSIDE', enabled: !on });
        }}
      >
        {on ? 'Inside rim' : 'On tile'}
      </button>
    </div>
  );
}

export function RightPanel({
  view,
  onViewTrade,
  onSelectTile,
  highlightedTeamId,
  onLocateTeam,
  role,
}: {
  view: ClientView;
  onViewTrade: (threadId: string) => void;
  onSelectTile?: (index: number) => void;
  highlightedTeamId?: string | null;
  onLocateTeam?: (teamId: string) => void;
  /** Hosts may switch upgrade mode on before play starts. */
  role?: string;
}): JSX.Element {
  const me = view.me;
  const myTeam = me ? view.teams.find((t) => t.id === me.id) : undefined;
  const myProperties = Object.values(view.properties).filter((p) => p.ownerId === me?.id);
  const myPastProperties = Object.values(view.properties).filter((p) => {
    if (p.ownerId === me?.id) return false;
    return (p.ownerHistory ?? []).some((h) => h.teamId === me?.id);
  });
  const maxHolders = effectiveMaxHolders(view.room.settings);
  const openTrades = view.trades.filter((t) => t.status === 'open' || t.status === 'countered');
  const [soundOn, setSoundOn] = useState(isSoundEnabled);
  const [volume, setVolumeState] = useState(getVolume);
  const [bgTheme, setBgTheme] = useState(getSavedBgTheme);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hostLogTeam, setHostLogTeam] = useState<string>('ALL');
  const [showFullLedger, setShowFullLedger] = useState(false);
  const isHost = role === 'host';
  const orderedTeams = (() => {
    const orderIndex = new Map(view.turnOrder.map((id, i) => [id, i]));
    return view.teams
      .filter((t) => t.status !== 'removed')
      .sort((a, b) => (orderIndex.get(a.id) ?? a.order) - (orderIndex.get(b.id) ?? b.order) || a.order - b.order);
  })();

  const ownedCounts = new Map<string, number>();
  for (const prop of Object.values(view.properties)) {
    if (prop.ownerId) ownedCounts.set(prop.ownerId, (ownedCounts.get(prop.ownerId) ?? 0) + 1);
  }

  return (
    <div className="scroll side-panel">
      <TeamsPanel
        view={view}
        ownedCounts={ownedCounts}
        highlightedTeamId={highlightedTeamId}
        onLocateTeam={onLocateTeam}
      />

      {myTeam && myTeam.rateLimitTurns > 0 && (
        <div className="side-note" role="status">
          API Rate Limit: no buying on your next {myTeam.rateLimitTurns === 1 ? 'turn' : `${myTeam.rateLimitTurns} turns`}.
        </div>
      )}
      {view.turn?.rateLimited && view.turn.teamId === me?.id && (
        <div className="side-note" role="status">API Rate Limit: you cannot buy this turn.</div>
      )}
      {myTeam && myTeam.protectedTurns > 0 && (
        <div className="side-note" role="status">
          Bankruptcy protection: no rent on your next {myTeam.protectedTurns === 1 ? 'turn' : `${myTeam.protectedTurns} turns`}.
        </div>
      )}

      <TeamQuests view={view} />

      {me && (
        <div className="panel sidebar-section">
          <div className="row">
            <h2 style={{ margin: 0 }}>Your properties</h2>
            <span className="sidebar-count">
              {myProperties.length}
              {myPastProperties.length > 0 ? ` · ${myPastProperties.length} traded` : ''}
            </span>
          </div>
          {myProperties.length === 0 && myPastProperties.length === 0 ? (
            <p className="muted sidebar-empty">Land on an unowned component to buy it.</p>
          ) : (
            <div className="owned-list">
              {myProperties.map((property) => {
                const component = componentAt(property.index);
                if (!component) return null;
                const used = property.holdersUsed ?? (property.ownerHistory?.length ?? 1);
                const maxed = used >= maxHolders;
                return (
                  <button
                    key={property.index}
                    type="button"
                    className={`owned-item side-${component.side}${property.mortgaged ? ' is-mortgaged' : ''}`}
                    title={`Inspect or manage ${component.name} (${used}/${maxHolders} holders)`}
                    onClick={() => onSelectTile?.(property.index)}
                  >
                    <span className="owned-logo" aria-hidden="true">
                      <ComponentLogo index={property.index} size={18} />
                    </span>
                    <span className="owned-name">{component.name}</span>
                    {view.room.settings.upgrades === true && (property.level ?? 0) > 0 && (
                      <span className="tier-badge">{upgradeTierName(property.level ?? 0)}</span>
                    )}
                    {property.mortgaged && <span className="owned-mortgaged-tag">Mortgaged</span>}
                    <span className={`tier-badge${maxed ? ' locked-for-trade' : ' trade-count-badge'}`}>
                      {maxed ? `🔒 ${used}/${maxHolders}` : `${used}/${maxHolders}`}
                    </span>
                  </button>
                );
              })}
              {myPastProperties.length > 0 && (
                <div className="owned-past-divider">
                  <span>Previously held (traded away)</span>
                </div>
              )}
              {myPastProperties.map((property) => {
                const component = componentAt(property.index);
                if (!component) return null;
                const used = property.holdersUsed ?? (property.ownerHistory?.length ?? 0);
                const maxed = used >= maxHolders;
                const nextOwner = property.ownerId ? nameOf(view, property.ownerId) : 'Bank';
                return (
                  <button
                    key={`past-${property.index}`}
                    type="button"
                    className={`owned-item side-${component.side} is-past`}
                    title={`Previously held — now owned by ${nextOwner} (${used}/${maxHolders} holders)`}
                    onClick={() => onSelectTile?.(property.index)}
                  >
                    <span className="owned-logo" aria-hidden="true">
                      <ComponentLogo index={property.index} size={18} />
                    </span>
                    <span className="owned-name">{component.name}</span>
                    <span className="owned-past-tag">→ {property.ownerId ? teamInitials(nextOwner) : 'Bank'}</span>
                    <span className={`tier-badge${maxed ? ' locked-for-trade' : ' trade-count-badge'}`}>
                      {used}/{maxHolders}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {me.cards.length > 0 && (
            <p className="muted sidebar-empty">Cards: {me.cards.map(cardLabel).join(', ')}</p>
          )}
        </div>
      )}

      {!me && isHost && (
        <div className="panel sidebar-section host-prop-log">
          <div className="row" style={{ gap: 6 }}>
            <h2 style={{ margin: 0 }}>Property log</h2>
            <button
              type="button"
              style={{ padding: '2px 8px', fontSize: 11 }}
              onClick={() => {
                playUiSelect();
                setShowFullLedger(true);
              }}
            >
              Full ledger
            </button>
          </div>
          {orderedTeams.length === 0 ? (
            <p className="muted sidebar-empty">No active teams yet.</p>
          ) : (
            <>
              <div className="host-log-pills" role="tablist" aria-label="Filter property log by team">
                <button
                  type="button"
                  role="tab"
                  aria-selected={hostLogTeam === 'ALL'}
                  className={`host-log-pill${hostLogTeam === 'ALL' ? ' active' : ''}`}
                  onClick={() => {
                    playUiSelect();
                    setHostLogTeam('ALL');
                  }}
                >
                  All
                </button>
                {orderedTeams.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={hostLogTeam === t.id}
                    className={`host-log-pill${hostLogTeam === t.id ? ' active' : ''}`}
                    onClick={() => {
                      playUiSelect();
                      setHostLogTeam(t.id);
                    }}
                  >
                    <span
                      className="host-log-dot"
                      style={{ background: teamColour(t.order, t.id, t.colour) }}
                      aria-hidden="true"
                    />
                    {t.name}
                  </button>
                ))}
              </div>
              <div className="host-log-body">
                {orderedTeams
                  .filter((t) => hostLogTeam === 'ALL' || hostLogTeam === t.id)
                  .map((team) => {
                    const current = Object.values(view.properties).filter((p) => p.ownerId === team.id);
                    const past = Object.values(view.properties).filter((p) => {
                      if (p.ownerId === team.id) return false;
                      return (p.ownerHistory ?? []).some((h) => h.teamId === team.id);
                    });
                    return (
                      <div key={team.id} className="host-log-team">
                        {hostLogTeam === 'ALL' && (
                          <div className="host-log-team-head">
                            <span className="row" style={{ gap: 5, justifyContent: 'flex-start' }}>
                              <span
                                className="team-badge"
                                style={{ background: teamColour(team.order, team.id, team.colour), width: 17, height: 17, fontSize: 9 }}
                              >
                                {teamInitials(team.name)}
                              </span>
                              <strong>{team.name}</strong>
                            </span>
                            <span className="muted" style={{ fontSize: 10.5 }}>
                              {current.length} held{past.length > 0 ? ` · ${past.length} traded` : ''}
                            </span>
                          </div>
                        )}
                        {current.length === 0 && past.length === 0 ? (
                          <p className="muted" style={{ fontSize: 11.5, margin: '2px 0 4px' }}>
                            No properties held yet.
                          </p>
                        ) : (
                          <div className="owned-list">
                            {current.map((property) => {
                              const component = componentAt(property.index);
                              if (!component) return null;
                              const history = property.ownerHistory ?? [];
                              const used = property.holdersUsed ?? history.length;
                              const maxed = used >= maxHolders;
                              const timesHeld = history.filter((h) => h.teamId === team.id).length;
                              return (
                                <button
                                  key={property.index}
                                  type="button"
                                  className={`owned-item side-${component.side}${property.mortgaged ? ' is-mortgaged' : ''}`}
                                  title={`Inspect ${component.name} (${used}/${maxHolders} holders)`}
                                  onClick={() => onSelectTile?.(property.index)}
                                >
                                  <span className="owned-logo" aria-hidden="true">
                                    <ComponentLogo index={property.index} size={16} />
                                  </span>
                                  <span className="owned-name">{component.name}</span>
                                  {timesHeld > 1 && <span className="tier-badge">{timesHeld}×</span>}
                                  {property.mortgaged && <span className="owned-mortgaged-tag">M</span>}
                                  <span className={`tier-badge${maxed ? ' locked-for-trade' : ' trade-count-badge'}`}>
                                    {maxed ? `🔒 ${used}/${maxHolders}` : `${used}/${maxHolders}`}
                                  </span>
                                </button>
                              );
                            })}
                            {past.length > 0 && (
                              <div className="owned-past-divider">
                                <span>Previously held</span>
                              </div>
                            )}
                            {past.map((property) => {
                              const component = componentAt(property.index);
                              if (!component) return null;
                              const used = property.holdersUsed ?? (property.ownerHistory?.length ?? 0);
                              const maxed = used >= maxHolders;
                              const nextOwner = property.ownerId ? nameOf(view, property.ownerId) : 'Bank';
                              return (
                                <button
                                  key={`past-${team.id}-${property.index}`}
                                  type="button"
                                  className={`owned-item side-${component.side} is-past`}
                                  title={`Previously held by ${team.name} — now ${nextOwner} (${used}/${maxHolders})`}
                                  onClick={() => onSelectTile?.(property.index)}
                                >
                                  <span className="owned-logo" aria-hidden="true">
                                    <ComponentLogo index={property.index} size={16} />
                                  </span>
                                  <span className="owned-name">{component.name}</span>
                                  <span className="owned-past-tag">→ {property.ownerId ? teamInitials(nextOwner) : 'Bank'}</span>
                                  <span className={`tier-badge${maxed ? ' locked-for-trade' : ' trade-count-badge'}`}>
                                    {used}/{maxHolders}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            </>
          )}
        </div>
      )}

      {showFullLedger && (
        <div className="backdrop" onClick={() => setShowFullLedger(false)}>
          <div
            className="modal full-ledger-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Component Ownership Ledger"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="row" style={{ marginBottom: 10 }}>
              <span className="muted" style={{ fontSize: 12 }}>Host view · All teams &amp; all 28 components</span>
              <button type="button" onClick={() => setShowFullLedger(false)}>
                Close
              </button>
            </div>
            <OwnershipPanel view={view} />
          </div>
        </div>
      )}

      <div className="panel sidebar-section">
        <div className="row">
          <h2 style={{ margin: 0 }}>Trades</h2>
          <span className="sidebar-count">{openTrades.length}</span>
        </div>
        {openTrades.length === 0 ? (
          <p className="muted sidebar-empty">No open offers</p>
        ) : (
          <div className="stack" style={{ gap: 6, marginTop: 8 }}>
            {openTrades.map((trade) => {
              const fromTeam = view.teams.find((t) => t.id === trade.fromTeamId);
              const toTeam = trade.toTeamId === 'ALL' ? undefined : view.teams.find((t) => t.id === trade.toTeamId);
              const needsReply = Boolean(
                me &&
                  !trade.broadcast &&
                  (trade.counters % 2 === 1 ? trade.fromTeamId === me.id : trade.toTeamId === me.id),
              );
              return (
                <button
                  key={trade.id}
                  type="button"
                  className={`trade-row${needsReply ? ' needs-reply' : ''}`}
                  onClick={() => onViewTrade(trade.id)}
                >
                  <span className="trade-row-label">
                    {fromTeam && (
                      <span
                        className="trade-team-dot"
                        style={{ background: teamColour(fromTeam.order, fromTeam.id, fromTeam.colour) }}
                        aria-hidden="true"
                      />
                    )}
                    <strong>{nameOf(view, trade.fromTeamId)}</strong>
                    <span className="muted">&rarr;</span>
                    {toTeam && (
                      <span
                        className="trade-team-dot"
                        style={{ background: teamColour(toTeam.order, toTeam.id, toTeam.colour) }}
                        aria-hidden="true"
                      />
                    )}
                    <strong>{trade.toTeamId === 'ALL' ? 'Everyone' : nameOf(view, trade.toTeamId)}</strong>
                    {trade.counters > 0 && <span className="trade-row-badge">#{trade.counters}</span>}
                  </span>
                  <span className={`trade-row-view${needsReply ? ' highlight' : ''}`}>
                    {needsReply ? 'Reply' : 'View'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {me && me.twists.length > 0 && (
        <div className="panel sidebar-section">
          <h2>Client twists</h2>
          {me.twists.map((twist) => (
            <p key={twist} className="muted sidebar-empty">{twist}</p>
          ))}
        </div>
      )}

      <div className="panel sidebar-section">
        <button
          type="button"
          className="row full settings-toggle"
          aria-expanded={settingsOpen}
          onClick={() => {
            playUiClick();
            setSettingsOpen((v) => !v);
          }}
        >
          <span>Settings</span>
          <span className="muted">{settingsOpen ? '▲' : '▼'}</span>
        </button>
        {settingsOpen && (
          <div className="stack" style={{ marginTop: 8, gap: 4 }}>
            <div className="row"><span className="muted">Maximum teams</span><span>{view.room.settings.maxTeams}</span></div>
            <div className="row"><span className="muted">Turn limit</span><span>{view.room.settings.turnLimitSeconds} sec</span></div>
            <div className="row"><span className="muted">Starting coins</span><Coins value={view.room.settings.startingCash} size={12} /></div>
            <div className="row">
              <span className="muted">Max holders / tile</span>
              <span>
                {effectiveMaxHolders(view.room.settings)}
                {view.room.settings.maxComponentHolders === undefined ? ' (n-2)' : ''}
              </span>
            </div>
            <div className="row"><span className="muted">Market shift</span><span>{view.marketShifted ? 'Applied' : 'After half time'}</span></div>
            <UpgradeModeRow view={view} role={role} />
            <EdgePinsRow view={view} role={role} />
            <div className="row" style={{ marginTop: 4 }}>
              <span className="muted">Table colour</span>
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
                      playUiSelect();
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
                  // Turning sound back on confirms itself so the level is audible.
                  if (next) playUiSelect();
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
                    // A tick at the new level previews what the change sounds like.
                    playUiClick();
                  }}
                />
              </div>
            )}
          </div>
        )}
      </div>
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
function TeamsPanel({
  view,
  ownedCounts,
  highlightedTeamId,
  onLocateTeam,
}: {
  view: ClientView;
  ownedCounts: Map<string, number>;
  highlightedTeamId?: string | null;
  onLocateTeam?: (teamId: string) => void;
}): JSX.Element {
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

  // Fixed circular turn order (1 -> 2 -> 3 -> 1 -> 2 -> 3), never reshuffling mid-game.
  const orderIndex = new Map(view.turnOrder.map((id, i) => [id, i]));
  const activeTeams = [...view.teams]
    .filter((t) => t.status !== 'removed')
    .sort((a, b) => (orderIndex.get(a.id) ?? a.order) - (orderIndex.get(b.id) ?? b.order) || a.order - b.order);

  return (
    <div className="panel">
      <div className="row" style={{ marginBottom: 4 }}>
        <h2 style={{ margin: 0 }}>Standings</h2>
        <span className="muted" style={{ fontSize: 10, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
          Turn order
        </span>
      </div>
      <div className="stack teams-stack" style={{ gap: 2 }}>
        {activeTeams.map((team) => {
          const delta = deltas[team.id];
          const burst = bursts[team.id];
          const flashClass = burst ? (burst.positive ? ' cash-gain' : ' cash-loss') : '';
          const isLocated = highlightedTeamId === team.id;
          return (
            <div
              key={team.id}
              ref={(el) => {
                if (el) rowRefs.current.set(team.id, el);
                else rowRefs.current.delete(team.id);
              }}
              role={onLocateTeam ? 'button' : undefined}
              tabIndex={onLocateTeam ? 0 : undefined}
              title={onLocateTeam ? `Locate ${team.name} on board` : undefined}
              aria-pressed={onLocateTeam ? isLocated : undefined}
              onClick={onLocateTeam ? () => onLocateTeam(team.id) : undefined}
              onKeyDown={
                onLocateTeam
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onLocateTeam(team.id);
                      }
                    }
                  : undefined
              }
              className={`team-row${view.turn?.teamId === team.id ? ' active' : ''}${isLocated ? ' located' : ''}${onLocateTeam ? ' clickable' : ''}${flashClass}`}
            >
              <span className="team-rank">{activeTeams.indexOf(team) + 1}</span>
              <span className="team-badge" style={{ background: teamColour(team.order, team.id, team.colour) }}>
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
              <span className="team-props-pill" title="Components owned">
                {ownedCounts.get(team.id) ?? 0} owned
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

export function cardDescription(card: string): string {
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

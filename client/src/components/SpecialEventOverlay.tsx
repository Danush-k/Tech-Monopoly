import { useEffect, useRef, useState } from 'react';
import { BOARD_SIZE, CHANCE_DECK, componentAt, tileAt, type MissionId, type TileIndex } from '@tm/shared';
import { MISSION_TEXT } from '@tm/shared';
import {
  playBlackMarketSlide,
  playChanceFlip,
  playGlitchDisrupt,
  playGlitchInterference,
  playGlitchRecover,
  playHackerAlert,
  playMissionConfirm,
  playMissionOrbLand,
  playMissionReveal,
  playMissionSmokeIn,
  playMysteryBoxLand,
  playMysteryReveal,
  playTaxAudit,
  playTreasureActivate,
  playTreasureOpen,
  playTreasureReveal,
  playTwistReveal,
  playUiClick,
} from '../sound.js';
import { Coins } from './CoinIcon.js';
import { ComponentLogo, CornerLogo, MysteryLogo, SecretMissionOrb } from './ComponentLogo.js';
import { cardDescription, cardLabel } from './Panels.js';

export type SpecialEventItem =
  | { id: number; kind: 'treasure'; card: string }
  | { id: number; kind: 'secret_mission'; mission: string | null; isReminder?: boolean }
  | { id: number; kind: 'hacker_attack' }
  | { id: number; kind: 'server_glitch'; to: TileIndex }
  | { id: number; kind: 'chance'; cardId: string }
  | { id: number; kind: 'client_twist'; twist: string }
  | { id: number; kind: 'mystery_result'; mystery: string; detail: string }
  | { id: number; kind: 'tax_audit'; amount: number };

type Stage = 'intro' | 'open' | 'revealed';

const GOLD_MOTES = [
  { left: '26%', delay: '0ms', dx: '-18px' },
  { left: '38%', delay: '90ms', dx: '-8px' },
  { left: '50%', delay: '40ms', dx: '4px' },
  { left: '61%', delay: '140ms', dx: '12px' },
  { left: '72%', delay: '60ms', dx: '18px' },
  { left: '44%', delay: '180ms', dx: '-12px' },
];

/**
 * Dedicated 3-act Hero Showcase reveal overlay for special board tiles.
 * Act 1: spotlight & atmosphere build -> Act 2: real emblem lands on pedestal
 * -> Act 3: crisp card unfolds with synchronized Web Audio.
 * Pure presentation: never alters multiplayer state, timers, or rewards.
 */
export function SpecialEventOverlay({
  item,
  liveMission,
  onDone,
}: {
  item: SpecialEventItem;
  /** Live fallback from view.me.mission in case the event arrived before state. */
  liveMission?: string | null;
  onDone: () => void;
}): JSX.Element {
  const [stage, setStage] = useState<Stage>('intro');
  const [exiting, setExiting] = useState(false);
  const [scrubTile, setScrubTile] = useState<number>(32);
  const timersRef = useRef<number[]>([]);
  const scrubRef = useRef<number | null>(null);

  const clearTimers = (): void => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
    if (scrubRef.current !== null) {
      window.clearInterval(scrubRef.current);
      scrubRef.current = null;
    }
  };

  const skipToReveal = (): void => {
    clearTimers();
    setStage('revealed');
    if (item.kind === 'server_glitch') setScrubTile(item.to);
  };

  const dismiss = (confirmSound?: () => void): void => {
    if (exiting) return;
    if (confirmSound) confirmSound();
    else playUiClick();
    clearTimers();
    setExiting(true);
    window.setTimeout(onDone, 240);
  };

  const handleBackdropClick = (): void => {
    if (stage !== 'revealed') {
      skipToReveal();
      return;
    }
    dismiss(item.kind === 'secret_mission' ? playMissionConfirm : playUiClick);
  };

  // Choreograph stage timing + synchronized audio per special event type.
  useEffect(() => {
    clearTimers();
    setStage('intro');
    setExiting(false);
    const timers: number[] = [];
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reduced) {
      setStage('revealed');
      if (item.kind === 'server_glitch') setScrubTile(item.to);
      return;
    }

    if (item.kind === 'treasure') {
      playTreasureActivate();
      timers.push(window.setTimeout(() => { setStage('open'); playTreasureOpen(); }, 460));
      timers.push(window.setTimeout(() => { setStage('revealed'); playTreasureReveal(); }, 1040));
    } else if (item.kind === 'secret_mission') {
      playMissionSmokeIn();
      timers.push(window.setTimeout(() => { setStage('open'); playMissionOrbLand(); }, 420));
      timers.push(window.setTimeout(() => { playMissionReveal(); }, 790));
      timers.push(window.setTimeout(() => { setStage('revealed'); }, 1040));
    } else if (item.kind === 'server_glitch') {
      setScrubTile(32);
      playGlitchDisrupt();
      timers.push(
        window.setTimeout(() => {
          setStage('open');
          playGlitchInterference();
          let step = 0;
          scrubRef.current = window.setInterval(() => {
            step++;
            if (step >= 9) {
              setScrubTile(item.to);
              if (scrubRef.current !== null) {
                window.clearInterval(scrubRef.current);
                scrubRef.current = null;
              }
            } else {
              setScrubTile((32 + step * 7) % BOARD_SIZE);
            }
          }, 68);
        }, 420),
      );
      timers.push(
        window.setTimeout(() => {
          if (scrubRef.current !== null) {
            window.clearInterval(scrubRef.current);
            scrubRef.current = null;
          }
          setScrubTile(item.to);
          setStage('revealed');
          playGlitchRecover();
        }, 1120),
      );
    } else if (item.kind === 'chance') {
      const card = CHANCE_DECK.find((c) => c.id === item.cardId);
      const amount = card?.amount ?? 0;
      const tone: 'pos' | 'neg' | 'neu' = amount > 0 ? 'pos' : amount < 0 ? 'neg' : 'neu';
      timers.push(window.setTimeout(() => { setStage('revealed'); playChanceFlip(tone); }, 380));
    } else if (item.kind === 'client_twist') {
      playTwistReveal();
      timers.push(window.setTimeout(() => setStage('open'), 240));
      timers.push(window.setTimeout(() => setStage('revealed'), 460));
    } else if (item.kind === 'hacker_attack') {
      playHackerAlert();
      timers.push(window.setTimeout(() => setStage('open'), 380));
      timers.push(window.setTimeout(() => setStage('revealed'), 760));
    } else if (item.kind === 'mystery_result') {
      const positive = !/nothing|empty|no luck/i.test(item.detail);
      if (item.mystery === 'black_market') playBlackMarketSlide();
      else playMysteryBoxLand();
      timers.push(
        window.setTimeout(() => {
          setStage('open');
          playMysteryReveal(positive);
        }, 420),
      );
      timers.push(window.setTimeout(() => setStage('revealed'), 860));
    } else if (item.kind === 'tax_audit') {
      playTaxAudit();
      timers.push(window.setTimeout(() => setStage('revealed'), 380));
    }

    timersRef.current = timers;
    return clearTimers;
  }, [item.id, item.kind]);

  // Keyboard: first press skips to revealed; next press dismisses.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        if (stage !== 'revealed') {
          skipToReveal();
        } else {
          dismiss(item.kind === 'secret_mission' ? playMissionConfirm : playUiClick);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exiting, stage, item.kind]);

  const backdropMod =
    item.kind === 'server_glitch'
      ? ' is-glitch'
      : item.kind === 'secret_mission'
        ? ' is-mission'
        : item.kind === 'hacker_attack'
          ? ' is-hacker'
          : item.kind === 'treasure'
            ? ' is-treasure'
            : item.kind === 'mystery_result' && item.mystery === 'black_market'
              ? ' is-noir'
              : item.kind === 'mystery_result'
                ? ' is-treasure'
                : '';
  const cls = `special-backdrop${exiting ? ' is-exiting' : ''}${backdropMod}`;

  /* -------------------------------------------------------------------------
   * 1. SECRET MISSION — Crystal Ball Landing + Volumetric Smoke + Dossier
   * ----------------------------------------------------------------------- */
  if (item.kind === 'secret_mission') {
    const resolvedMission = item.mission ?? liveMission ?? null;
    const objective =
      resolvedMission && resolvedMission in MISSION_TEXT
        ? MISSION_TEXT[resolvedMission as MissionId]
        : (resolvedMission ?? 'Complete your secret objective before PLAY ends.');
    return (
      <div className={cls} onClick={handleBackdropClick}>
        {/* Ambient obsidian-violet spotlight & drifting room mist */}
        <div className="sm-atmosphere" data-stage={stage} aria-hidden="true">
          <div className="sm-spotlight" />
          <span className="sm-smoke-bg sm-smoke-bg-l" />
          <span className="sm-smoke-bg sm-smoke-bg-r" />
        </div>

        <div
          className="se-mission-stage"
          data-stage={stage}
          role="dialog"
          aria-modal="true"
          aria-label="Secret Mission assigned"
          onClick={(e) => {
            e.stopPropagation();
            if (stage !== 'revealed') skipToReveal();
          }}
        >
          {/* Hero Crystal Ball emblem + layered curling smoke plumes & SVG wisps */}
          <div className="sm-hero-wrap" aria-hidden="true">
            <div className="sm-pedestal-ring" />
            <div className="sm-smoke-ring" />
            {/* Soft billowing volumetric smoke clouds behind & around the pedestal */}
            <span className="sm-smoke-plume p1" />
            <span className="sm-smoke-plume p2" />
            <span className="sm-smoke-plume p3" />
            <span className="sm-smoke-plume p4" />
            <span className="sm-smoke-plume p5" />
            <span className="sm-smoke-plume p6" />
            <span className="sm-smoke-plume p7" />
            <span className="sm-smoke-plume p8" />
            {/* Sculpted curling mist trails drifting across the landing zone */}
            <svg className="sm-smoke-wisps" viewBox="0 0 360 180" fill="none">
              <defs>
                <filter id="sm-wisp-blur" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="5.5" />
                </filter>
                <linearGradient id="sm-wisp-l" x1="1" y1="0.8" x2="0" y2="0.1">
                  <stop offset="0%" stopColor="#f5e9ff" stopOpacity="0.85" />
                  <stop offset="48%" stopColor="#d8b4fe" stopOpacity="0.52" />
                  <stop offset="100%" stopColor="#7e22ce" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="sm-wisp-r" x1="0" y1="0.8" x2="1" y2="0.1">
                  <stop offset="0%" stopColor="#f5e9ff" stopOpacity="0.85" />
                  <stop offset="48%" stopColor="#c4b5fd" stopOpacity="0.5" />
                  <stop offset="100%" stopColor="#6b21a8" stopOpacity="0" />
                </linearGradient>
              </defs>
              <g filter="url(#sm-wisp-blur)">
                <path
                  className="sm-wisp-path wl"
                  d="M180 142 C142 138, 122 108, 92 114 C64 120, 44 96, 18 78"
                  stroke="url(#sm-wisp-l)"
                  strokeWidth="22"
                  strokeLinecap="round"
                />
                <path
                  className="sm-wisp-path wr"
                  d="M180 142 C218 136, 238 106, 268 112 C296 118, 316 94, 342 74"
                  stroke="url(#sm-wisp-r)"
                  strokeWidth="22"
                  strokeLinecap="round"
                />
                <path
                  className="sm-wisp-path wcl"
                  d="M172 136 C128 116, 108 68, 72 44"
                  stroke="url(#sm-wisp-l)"
                  strokeWidth="12"
                  strokeLinecap="round"
                />
                <path
                  className="sm-wisp-path wcr"
                  d="M188 136 C232 116, 252 68, 288 44"
                  stroke="url(#sm-wisp-r)"
                  strokeWidth="12"
                  strokeLinecap="round"
                />
              </g>
            </svg>
            <div className="sm-orb-drop">
              <div className="sm-orb-shadow" />
              <SecretMissionOrb size={118} />
            </div>
            {/* Foreground wisps curling across the golden pedestal collar */}
            <span className="sm-smoke-front sf-l" />
            <span className="sm-smoke-front sf-r" />
          </div>

          {/* Classified Manila Dossier card unfolds as smoke parts */}
          <div className="special-card se-mission" data-stage={stage}>
            <span className="se-kicker">{item.isReminder ? 'Secret Mission · Reminder' : 'Secret Mission'}</span>
            <h3 className="se-title">{item.isReminder ? 'Active Assignment' : 'Classified Assignment'}</h3>
            <p className="se-sub">
              {item.isReminder
                ? 'You already hold this secret mission — finish it before PLAY ends.'
                : 'For your team’s eyes only — keep it hidden from rivals.'}
            </p>

            <div className="dossier-sheet">
              <span className="dossier-clip" aria-hidden="true" />
              <span className="dossier-stamp" aria-hidden="true">Classified</span>
              <div className="dossier-label">Primary Objective</div>
              <p className="dossier-objective">{objective}</p>
              <p className="dossier-note">Verified automatically when PLAY finishes. Complete it for bonus standing.</p>
            </div>

            <div className="se-actions">
              <button
                type="button"
                className="se-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  dismiss(playMissionConfirm);
                }}
              >
                Accept mission
              </button>
            </div>
            <div className="se-foot">Saved in your team dossier &middot; Press Enter to continue</div>
          </div>
        </div>
      </div>
    );
  }

  /* -------------------------------------------------------------------------
   * 2. TREASURE — Weighted Chest Landing + Light Beam + Power Card
   * ----------------------------------------------------------------------- */
  if (item.kind === 'treasure') {
    const label = cardLabel(item.card);
    const desc = cardDescription(item.card);
    return (
      <div className={cls} onClick={handleBackdropClick}>
        <div
          className="special-card se-treasure"
          data-stage={stage}
          role="dialog"
          aria-modal="true"
          aria-label="Treasure discovered"
          onClick={(e) => {
            e.stopPropagation();
            if (stage !== 'revealed') skipToReveal();
          }}
        >
          <span className="se-kicker">Treasure · Tile 5</span>
          <h3 className="se-title">Treasure Discovered</h3>

          <div className="treasure-stage" aria-hidden="true">
            <div className="treasure-beam" />
            <div className="treasure-dust-ring" />
            <div className="treasure-motes">
              {GOLD_MOTES.map((m, i) => (
                <span
                  key={i}
                  className="treasure-mote"
                  style={{ left: m.left, animationDelay: m.delay, ['--dx' as string]: m.dx }}
                />
              ))}
            </div>
            <div className="treasure-chest-drop">
              <svg className="treasure-svg" viewBox="0 0 180 132" fill="none">
                <defs>
                  <linearGradient id="tr-wood" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8c542e" />
                    <stop offset="100%" stopColor="#3c2212" />
                  </linearGradient>
                  <linearGradient id="tr-lid" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ad6b3a" />
                    <stop offset="100%" stopColor="#4f2c17" />
                  </linearGradient>
                  <linearGradient id="tr-gold" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#fef08a" />
                    <stop offset="50%" stopColor="#e5ab34" />
                    <stop offset="100%" stopColor="#9c6610" />
                  </linearGradient>
                </defs>
                {/* Interior golden core */}
                <rect x="28" y="58" width="124" height="24" rx="3" fill="#1d120b" />
                <ellipse className="treasure-core-glow" cx="90" cy="64" rx="54" ry="11" fill="rgba(253, 224, 71, 0.72)" />
                {/* Lower mahogany body */}
                <rect x="24" y="64" width="132" height="54" rx="8" fill="url(#tr-wood)" stroke="url(#tr-gold)" strokeWidth="4" />
                <rect x="52" y="64" width="10" height="54" fill="url(#tr-gold)" />
                <rect x="118" y="64" width="10" height="54" fill="url(#tr-gold)" />
                <circle cx="57" cy="76" r="2" fill="#fef08a" />
                <circle cx="123" cy="76" r="2" fill="#fef08a" />
                <circle cx="57" cy="106" r="2" fill="#fef08a" />
                <circle cx="123" cy="106" r="2" fill="#fef08a" />
                {/* Hinged curved lid */}
                <g className="treasure-lid">
                  <path
                    d="M22 66 C22 36 38 22 90 22 C142 22 158 36 158 66 Z"
                    fill="url(#tr-lid)"
                    stroke="url(#tr-gold)"
                    strokeWidth="4"
                  />
                  <path d="M52 24 H62 V66 H52 Z" fill="url(#tr-gold)" />
                  <path d="M118 24 H128 V66 H118 Z" fill="url(#tr-gold)" />
                </g>
                {/* Center brass clasp */}
                <rect className="treasure-clasp" x="78" y="55" width="24" height="24" rx="5" fill="url(#tr-gold)" stroke="#3c2212" strokeWidth="2" />
                <circle cx="90" cy="65" r="3.2" fill="#2c190d" />
                <rect x="88.5" y="67" width="3" height="6" rx="1" fill="#2c190d" />
              </svg>
            </div>
          </div>

          <div className="treasure-reward-card">
            <span className="treasure-reward-badge">Power Card Unlocked</span>
            <h4 className="treasure-reward-title">{label}</h4>
            {desc && <p className="treasure-reward-desc">{desc}</p>}
          </div>

          <div className="se-actions">
            <button
              type="button"
              className="se-btn"
              onClick={(e) => {
                e.stopPropagation();
                dismiss();
              }}
            >
              Collect card
            </button>
          </div>
          <div className="se-foot">Added to your inventory &middot; Press Enter to continue</div>
        </div>
      </div>
    );
  }

  /* -------------------------------------------------------------------------
   * 3. SERVER GLITCH — Lightning Strike + Scanlines + Coordinate Scrubber
   * ----------------------------------------------------------------------- */
  if (item.kind === 'server_glitch') {
    const dest = tileAt(item.to);
    const comp = componentAt(item.to);
    const displayTileNum = stage === 'revealed' ? item.to : scrubTile;
    return (
      <div className={cls} onClick={handleBackdropClick}>
        <div className="special-scanlines" aria-hidden="true" />
        <div
          className="special-card se-glitch"
          data-stage={stage}
          role="dialog"
          aria-modal="true"
          aria-label="Server Glitch"
          onClick={(e) => {
            e.stopPropagation();
            if (stage !== 'revealed') skipToReveal();
          }}
        >
          <div className="glitch-hero-stage" aria-hidden="true">
            <div className="glitch-spark-ring" />
            <div className="glitch-bolt-drop">
              <MysteryLogo mystery="server_glitch" />
            </div>
          </div>

          <span className="se-kicker">Server Glitch</span>
          <h3 className="se-title">System Disruption</h3>
          <p className="se-sub">An unexpected outage rerouted your token across the board.</p>

          <div className="glitch-status-bar">
            <span>
              <span className="glitch-status-dot" aria-hidden="true" />
              {stage === 'revealed' ? 'System recovered' : stage === 'open' ? 'Rerouting token…' : 'Signal lost'}
            </span>
            <span className="glitch-coord">
              {stage === 'revealed' ? `LOCKED · TILE ${item.to}` : `SCAN · TILE ${displayTileNum}`}
            </span>
          </div>

          <div className="glitch-dest-card">
            <div className="glitch-dest-icon" aria-hidden="true">
              {stage === 'revealed' ? (
                comp ? (
                  <ComponentLogo index={comp.index} size={28} />
                ) : dest.kind === 'mystery' ? (
                  <MysteryLogo mystery={dest.mystery} />
                ) : dest.kind === 'corner' ? (
                  <CornerLogo corner={dest.corner} />
                ) : null
              ) : (
                <span className="glitch-dest-num">{String(displayTileNum).padStart(2, '0')}</span>
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="glitch-dest-label">
                {stage === 'revealed' ? `Relocated to · Tile ${item.to}` : 'Searching destination…'}
              </div>
              <div className="glitch-dest-name">
                {stage === 'revealed' ? dest.name : `Tile ${String(displayTileNum).padStart(2, '0')}`}
              </div>
            </div>
          </div>

          <div className="se-actions">
            <button
              type="button"
              className="se-btn"
              onClick={(e) => {
                e.stopPropagation();
                dismiss();
              }}
            >
              Continue
            </button>
          </div>
          <div className="se-foot">No Start bonus is awarded on a glitch jump</div>
        </div>
      </div>
    );
  }

  /* -------------------------------------------------------------------------
   * 4. CHANCE — Royal Playing Card Drop & 3D Flip
   * ----------------------------------------------------------------------- */
  if (item.kind === 'chance') {
    const card = CHANCE_DECK.find((c) => c.id === item.cardId);
    const amount = card?.amount ?? 0;
    const tone = amount > 0 ? 'pos' : amount < 0 ? 'neg' : 'neu';
    return (
      <div className={cls} onClick={handleBackdropClick}>
        <div
          className="se-chance-wrap"
          onClick={(e) => {
            e.stopPropagation();
            if (stage !== 'revealed') skipToReveal();
          }}
        >
          <div className={`se-chance-inner${stage === 'revealed' ? ' is-flipped' : ''}`}>
            <div className="se-chance-face se-chance-back" aria-hidden={stage === 'revealed'}>
              <span className="se-chance-halo" aria-hidden="true" />
              <span className="se-kicker" style={{ background: 'rgba(242,180,65,0.14)', color: '#f5c96b', border: '1px solid rgba(242,180,65,0.35)' }}>
                Chance · Tile 2
              </span>
              <div className="se-chance-emblem">
                <MysteryLogo mystery="chance" />
              </div>
            </div>
            <div
              className="se-chance-face se-chance-front"
              role="dialog"
              aria-modal="true"
              aria-label={`Chance: ${card?.label ?? 'Card drawn'}`}
            >
              <div className="se-front-crest" aria-hidden="true">
                <MysteryLogo mystery="chance" />
              </div>
              <span className="se-kicker">Chance · Tile 2</span>
              <h3 className="se-title" style={{ color: '#1f1712' }}>{card?.label ?? 'Chance Card'}</h3>
              <p className="se-sub" style={{ color: '#4c3d30', opacity: 1 }}>{card?.text ?? ''}</p>
              <div className={`se-amount-pill ${tone}`}>
                {amount > 0 ? (
                  <>+ <Coins value={amount} size={14} /></>
                ) : amount < 0 ? (
                  <>− <Coins value={Math.abs(amount)} size={14} /></>
                ) : (
                  'Special Effect'
                )}
              </div>
              <div className="se-actions">
                <button
                  type="button"
                  className="se-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    dismiss();
                  }}
                >
                  Continue
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* -------------------------------------------------------------------------
   * 5. CLIENT TWIST — Swirl Arc Landing & Scope Memo Unfold
   * ----------------------------------------------------------------------- */
  if (item.kind === 'client_twist') {
    return (
      <div className={cls} onClick={handleBackdropClick}>
        <div
          className="special-card se-twist"
          data-stage={stage}
          role="dialog"
          aria-modal="true"
          aria-label="Client Twist"
          onClick={(e) => {
            e.stopPropagation();
            if (stage !== 'revealed') skipToReveal();
          }}
        >
          <div className="se-hero-medallion twist" aria-hidden="true">
            <span className="se-medallion-ring" />
            <span className="se-twist-swirl">
              <MysteryLogo mystery="client_twist" />
            </span>
          </div>
          <span className="se-kicker">Client Twist · Tile 22</span>
          <h3 className="se-title">New Requirement</h3>
          <div className="se-twist-body">{item.twist}</div>
          <div className="se-actions">
            <button
              type="button"
              className="se-btn"
              onClick={(e) => {
                e.stopPropagation();
                dismiss();
              }}
            >
              Got it
            </button>
          </div>
          <div className="se-foot">A judge will verify this requirement during Demo</div>
        </div>
      </div>
    );
  }

  /* -------------------------------------------------------------------------
   * 6. HACKER ATTACK — Security Breach Shield Slam & Laser Scan
   * ----------------------------------------------------------------------- */
  if (item.kind === 'hacker_attack') {
    return (
      <div className={cls} onClick={handleBackdropClick}>
        <div className="special-scanlines" aria-hidden="true" />
        <div className="hb-vignette-pulse" data-stage={stage} aria-hidden="true" />
        <div
          className="special-card se-hacker"
          data-stage={stage}
          role="dialog"
          aria-modal="true"
          aria-label="Hacker Attack"
          onClick={(e) => {
            e.stopPropagation();
            if (stage !== 'revealed') skipToReveal();
          }}
        >
          <div className="hb-laser" aria-hidden="true" />
          <div className="hb-hero-stage" aria-hidden="true">
            <span className="hb-shock-ring" />
            <span className="hb-shock-ring hb-shock-ring-2" />
            <div className="hb-shield-slam">
              <MysteryLogo mystery="hacker_attack" />
            </div>
          </div>

          <span className="se-kicker">Security Breach · Tile 25</span>
          <h3 className="se-title">Hacker Attack!</h3>
          <p className="se-sub">
            An intruder breached your firewall. Answer the security challenge to block the penalty.
          </p>

          <div className="hb-terminal">
            <span>
              <span className="hb-dot" aria-hidden="true" />
              {stage === 'revealed'
                ? 'FIREWALL CHALLENGE READY'
                : stage === 'open'
                  ? 'ISOLATING INTRUSION…'
                  : 'BREACH DETECTED'}
            </span>
            <span className="hb-code">ALERT 403</span>
          </div>

          <div className="se-actions">
            <button
              type="button"
              className="se-btn"
              onClick={(e) => {
                e.stopPropagation();
                dismiss();
              }}
            >
              Defend now
            </button>
          </div>
          <div className="se-foot">Press Enter to jump straight to the question</div>
        </div>
      </div>
    );
  }

  /* -------------------------------------------------------------------------
   * 7. MYSTERY BOX / BLACK MARKET OUTCOME — Animated Box Lid, Coins or Smoke
   * ----------------------------------------------------------------------- */
  if (item.kind === 'mystery_result') {
    const isBlack = item.mystery === 'black_market';
    const label = isBlack ? 'Black Market' : 'Mystery Box';
    const isEmpty = /nothing|empty|no luck/i.test(item.detail);
    const isPowerCard = /power card/i.test(item.detail);
    const cashMatch = item.detail.match(/\+?\s*(\d+)/);
    const prizeCash = !isEmpty && !isPowerCard && cashMatch ? Number(cashMatch[1]) : null;
    return (
      <div className={cls} onClick={handleBackdropClick}>
        <div
          className={`special-card se-mystery-res${isBlack ? ' is-noir' : isEmpty ? ' is-empty' : isPowerCard ? ' is-card-win' : ' is-win'}`}
          data-stage={stage}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          onClick={(e) => {
            e.stopPropagation();
            if (stage !== 'revealed') skipToReveal();
          }}
        >
          {isBlack && <div className="se-noir-sweep" aria-hidden="true" />}

          {!isBlack ? (
            <div className="mb-stage" aria-hidden="true">
              {!isEmpty && <div className="mb-rays" />}
              {isEmpty ? (
                <>
                  <span className="mb-smoke mb-smoke-l" />
                  <span className="mb-smoke mb-smoke-c" />
                  <span className="mb-smoke mb-smoke-r" />
                </>
              ) : (
                <div className="treasure-motes">
                  {GOLD_MOTES.map((m, i) => (
                    <span
                      key={i}
                      className={isPowerCard ? 'mb-spark-violet' : 'treasure-mote'}
                      style={{ left: m.left, animationDelay: m.delay, ['--dx' as string]: m.dx }}
                    />
                  ))}
                </div>
              )}
              <div className="mb-box-drop">
                <svg className="mb-svg" viewBox="0 0 160 130" fill="none">
                  <defs>
                    <linearGradient id="mb-top" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#fef08a" />
                      <stop offset="100%" stopColor="#d97706" />
                    </linearGradient>
                    <linearGradient id="mb-left" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f59e0b" />
                      <stop offset="100%" stopColor="#92400e" />
                    </linearGradient>
                    <linearGradient id="mb-right" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#b45309" />
                      <stop offset="100%" stopColor="#5c2808" />
                    </linearGradient>
                  </defs>
                  {/* Box base */}
                  <polygon points="34,62 80,86 80,118 34,94" fill="url(#mb-left)" stroke="#451a03" strokeWidth="2" />
                  <polygon points="126,62 80,86 80,118 126,94" fill="url(#mb-right)" stroke="#451a03" strokeWidth="2" />
                  <ellipse
                    className="mb-core-glow"
                    cx="80"
                    cy="62"
                    rx="38"
                    ry="14"
                    fill={isEmpty ? 'rgba(148,163,184,0.38)' : isPowerCard ? 'rgba(192,132,252,0.75)' : 'rgba(253,224,71,0.85)'}
                  />
                  {/* Pop-off hinged lid */}
                  <g className="mb-lid">
                    <polygon points="80,28 130,54 80,80 30,54" fill="url(#mb-top)" stroke="#78350f" strokeWidth="2" />
                    <path d="M55 41 L105 67 M105 41 L55 67" stroke="#fef9c3" strokeOpacity="0.6" strokeWidth="3.5" />
                  </g>
                  <text
                    className="mb-q"
                    x="80"
                    y="100"
                    textAnchor="middle"
                    fill="#fef9c3"
                    fontSize="24"
                    fontWeight="800"
                    fontFamily="system-ui, sans-serif"
                  >
                    ?
                  </text>
                </svg>
              </div>
            </div>
          ) : (
            <div className="se-hero-medallion noir" aria-hidden="true">
              <span className="se-medallion-ring" />
              <span className="se-mystery-emblem">
                <MysteryLogo mystery={item.mystery} />
              </span>
            </div>
          )}

          <span className="se-kicker">{label} · Tile 12</span>
          <h3 className="se-title">
            {isEmpty ? 'Empty Box!' : isPowerCard ? 'Power Card Unlocked!' : prizeCash ? 'Jackpot!' : 'Outcome Revealed'}
          </h3>

          {prizeCash !== null ? (
            <div className="mb-prize-pill">
              + <Coins value={prizeCash} size={18} />
            </div>
          ) : isPowerCard ? (
            <div className="mb-prize-pill is-card">Bonus Power Card Inside</div>
          ) : isEmpty ? (
            <p className="se-sub" style={{ fontSize: 14.5, color: '#cbd5e1', opacity: 1 }}>
              Nothing inside this time — better luck on your next roll!
            </p>
          ) : (
            <p className="se-sub" style={{ fontSize: 15, color: isBlack ? '#e2e8f0' : '#f3e7c9', opacity: 1 }}>
              {item.detail}
            </p>
          )}

          <div className="se-actions">
            <button
              type="button"
              className="se-btn"
              onClick={(e) => {
                e.stopPropagation();
                dismiss();
              }}
            >
              {isPowerCard ? 'Reveal card' : 'Continue'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* -------------------------------------------------------------------------
   * 7. TAX AUDIT — Receipt Slide & Crimson AUDIT Stamp
   * ----------------------------------------------------------------------- */
  return (
    <div className={cls} onClick={handleBackdropClick}>
      <div
        className="special-card se-audit"
        data-stage={stage}
        role="dialog"
        aria-modal="true"
        aria-label="Tax Audit"
        onClick={(e) => {
          e.stopPropagation();
          if (stage !== 'revealed') skipToReveal();
        }}
      >
        <div className="audit-hero-wrap" aria-hidden="true">
          <div className="audit-receipt-drop">
            <CornerLogo corner="tax_audit" />
          </div>
        </div>
        <span className="audit-stamp" aria-hidden="true">Audit</span>
        <span className="se-kicker">Tax Audit · Tile 30</span>
        <h3 className="se-title" style={{ color: '#211912' }}>Treasury Assessment</h3>
        <p className="se-sub" style={{ color: '#554538', opacity: 1 }}>
          Mandatory audit fee deducted from your team’s balance.
        </p>
        <div className="se-amount-pill neg" style={{ fontSize: 17 }}>
          − <Coins value={Math.abs(item.amount)} size={15} />
        </div>
        <div className="se-actions">
          <button
            type="button"
            className="se-btn"
            onClick={(e) => {
              e.stopPropagation();
              dismiss();
            }}
          >
            Acknowledge
          </button>
        </div>
      </div>
    </div>
  );
}

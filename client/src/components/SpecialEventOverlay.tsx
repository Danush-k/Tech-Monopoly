import { useEffect, useState } from 'react';
import { CHANCE_DECK, componentAt, tileAt, type MissionId, type TileIndex } from '@tm/shared';
import { MISSION_TEXT } from '@tm/shared';
import {
  playChanceFlip,
  playGlitchDisrupt,
  playGlitchInterference,
  playGlitchRecover,
  playMissionActivate,
  playMissionConfirm,
  playMissionReveal,
  playMysteryReveal,
  playTaxAudit,
  playTreasureActivate,
  playTreasureOpen,
  playTreasureReveal,
  playTwistReveal,
  playUiClick,
} from '../sound.js';
import { Coins } from './CoinIcon.js';
import { ComponentLogo, CornerLogo, MysteryLogo } from './ComponentLogo.js';
import { cardDescription, cardLabel } from './Panels.js';

export type SpecialEventItem =
  | { id: number; kind: 'treasure'; card: string }
  | { id: number; kind: 'secret_mission'; mission: string | null }
  | { id: number; kind: 'server_glitch'; to: TileIndex }
  | { id: number; kind: 'chance'; cardId: string }
  | { id: number; kind: 'client_twist'; twist: string }
  | { id: number; kind: 'mystery_result'; mystery: string; detail: string }
  | { id: number; kind: 'tax_audit'; amount: number };

type Stage = 'intro' | 'open' | 'revealed';

/**
 * Dedicated, choreographed reveal overlay for special board tiles.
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

  const dismiss = (confirmSound?: () => void): void => {
    if (exiting) return;
    if (confirmSound) confirmSound();
    else playUiClick();
    setExiting(true);
    window.setTimeout(onDone, 220);
  };

  // Choreograph stage timing + synchronized audio per special event type.
  useEffect(() => {
    setStage('intro');
    setExiting(false);
    const timers: number[] = [];

    if (item.kind === 'treasure') {
      playTreasureActivate();
      timers.push(window.setTimeout(() => { setStage('open'); playTreasureOpen(); }, 420));
      timers.push(window.setTimeout(() => { setStage('revealed'); playTreasureReveal(); }, 920));
    } else if (item.kind === 'secret_mission') {
      playMissionActivate();
      timers.push(window.setTimeout(() => { setStage('open'); playMissionReveal(); }, 440));
      timers.push(window.setTimeout(() => setStage('revealed'), 860));
    } else if (item.kind === 'server_glitch') {
      playGlitchDisrupt();
      timers.push(window.setTimeout(() => { setStage('open'); playGlitchInterference(); }, 440));
      timers.push(window.setTimeout(() => { setStage('revealed'); playGlitchRecover(); }, 920));
    } else if (item.kind === 'chance') {
      timers.push(window.setTimeout(() => { setStage('revealed'); playChanceFlip(); }, 280));
    } else if (item.kind === 'client_twist') {
      playTwistReveal();
      timers.push(window.setTimeout(() => setStage('revealed'), 320));
    } else if (item.kind === 'mystery_result') {
      const positive = !/nothing|empty|no luck/i.test(item.detail);
      playMysteryReveal(positive);
      timers.push(window.setTimeout(() => setStage('revealed'), 240));
    } else if (item.kind === 'tax_audit') {
      playTaxAudit();
      timers.push(window.setTimeout(() => setStage('revealed'), 240));
    }

    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [item.id, item.kind]);

  // Keyboard close (Escape or Enter) for snappy, effortless dismissal.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        dismiss(item.kind === 'secret_mission' ? playMissionConfirm : playUiClick);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exiting, item.kind]);

  const cls = `special-backdrop${exiting ? ' is-exiting' : ''}${item.kind === 'server_glitch' ? ' is-glitch' : ''}`;

  if (item.kind === 'treasure') {
    const label = cardLabel(item.card);
    const desc = cardDescription(item.card);
    return (
      <div className={cls} onClick={() => dismiss()}>
        <div
          className="special-card se-treasure"
          data-stage={stage}
          role="dialog"
          aria-modal="true"
          aria-label="Treasure discovered"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="se-kicker">Treasure · Tile 5</span>
          <h3 className="se-title">Treasure Discovered</h3>

          <div className="treasure-stage" aria-hidden="true">
            <div className="treasure-beam" />
            <svg className="treasure-svg" viewBox="0 0 180 132" fill="none">
              <defs>
                <linearGradient id="tr-wood" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#7a4928" />
                  <stop offset="100%" stopColor="#3c2212" />
                </linearGradient>
                <linearGradient id="tr-lid" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#9c6034" />
                  <stop offset="100%" stopColor="#4f2c17" />
                </linearGradient>
                <linearGradient id="tr-gold" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#fde68a" />
                  <stop offset="55%" stopColor="#e3a934" />
                  <stop offset="100%" stopColor="#a16b12" />
                </linearGradient>
              </defs>
              {/* Chest interior glow */}
              <rect x="28" y="60" width="124" height="22" rx="3" fill="#1d120b" />
              <ellipse cx="90" cy="64" rx="52" ry="9" fill="rgba(246, 200, 96, 0.55)" />
              {/* Lower body */}
              <rect x="24" y="64" width="132" height="54" rx="8" fill="url(#tr-wood)" stroke="url(#tr-gold)" strokeWidth="4" />
              <rect x="52" y="64" width="10" height="54" fill="url(#tr-gold)" />
              <rect x="118" y="64" width="10" height="54" fill="url(#tr-gold)" />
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
              <rect x="78" y="56" width="24" height="24" rx="5" fill="url(#tr-gold)" stroke="#3c2212" strokeWidth="2" />
              <circle cx="90" cy="66" r="3.2" fill="#2c190d" />
              <rect x="88.5" y="68" width="3" height="6" rx="1" fill="#2c190d" />
            </svg>
          </div>

          <div className="treasure-reward-card">
            <span className="treasure-reward-badge">Power Card Unlocked</span>
            <h4 className="treasure-reward-title">{label}</h4>
            {desc && <p className="treasure-reward-desc">{desc}</p>}
          </div>

          <div className="se-actions">
            <button type="button" className="se-btn" onClick={() => dismiss()}>
              Collect card
            </button>
          </div>
          <div className="se-foot">Added to your inventory &middot; Press Enter to continue</div>
        </div>
      </div>
    );
  }

  if (item.kind === 'secret_mission') {
    const resolvedMission = item.mission ?? liveMission ?? null;
    const objective =
      resolvedMission && resolvedMission in MISSION_TEXT
        ? MISSION_TEXT[resolvedMission as MissionId]
        : (resolvedMission ?? 'Complete your secret objective before PLAY ends.');
    return (
      <div className={cls} onClick={() => dismiss(playMissionConfirm)}>
        <div
          className="special-card se-mission"
          data-stage={stage}
          role="dialog"
          aria-modal="true"
          aria-label="Secret Mission assigned"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="se-kicker">Secret Mission · Tile 35</span>
          <h3 className="se-title">Classified Assignment</h3>
          <p className="se-sub">For your team’s eyes only — keep it hidden from rivals.</p>

          <div className="dossier-sheet">
            <span className="dossier-clip" aria-hidden="true" />
            <span className="dossier-stamp" aria-hidden="true">Classified</span>
            <div className="dossier-label">Primary Objective</div>
            <p className="dossier-objective">{objective}</p>
            <p className="dossier-note">Verified automatically when PLAY finishes. Complete it for bonus standing.</p>
          </div>

          <div className="se-actions">
            <button type="button" className="se-btn" onClick={() => dismiss(playMissionConfirm)}>
              Accept mission
            </button>
          </div>
          <div className="se-foot">Saved in your team dossier</div>
        </div>
      </div>
    );
  }

  if (item.kind === 'server_glitch') {
    const dest = tileAt(item.to);
    const comp = componentAt(item.to);
    return (
      <div className={cls} onClick={() => dismiss()}>
        <div className="special-scanlines" aria-hidden="true" />
        <div
          className="special-card se-glitch"
          data-stage={stage}
          role="dialog"
          aria-modal="true"
          aria-label="Server Glitch"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="se-kicker">Server Glitch · Tile 32</span>
          <h3 className="se-title">System Disruption</h3>
          <p className="se-sub">An unexpected outage rerouted your token across the board.</p>

          <div className="glitch-status-bar">
            <span>
              <span className="glitch-status-dot" aria-hidden="true" />
              {stage === 'revealed' ? 'System recovered' : stage === 'open' ? 'Rerouting token…' : 'Signal lost'}
            </span>
            <span>CODE 503</span>
          </div>

          <div className="glitch-dest-card">
            <div className="glitch-dest-icon" aria-hidden="true">
              {comp ? (
                <ComponentLogo index={comp.index} size={28} />
              ) : dest.kind === 'mystery' ? (
                <MysteryLogo mystery={dest.mystery} />
              ) : dest.kind === 'corner' ? (
                <CornerLogo corner={dest.corner} />
              ) : null}
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="glitch-dest-label">Relocated to · Tile {item.to}</div>
              <div className="glitch-dest-name">{dest.name}</div>
            </div>
          </div>

          <div className="se-actions">
            <button type="button" className="se-btn" onClick={() => dismiss()}>
              Continue
            </button>
          </div>
          <div className="se-foot">No Start bonus is awarded on a glitch jump</div>
        </div>
      </div>
    );
  }

  if (item.kind === 'chance') {
    const card = CHANCE_DECK.find((c) => c.id === item.cardId);
    const amount = card?.amount ?? 0;
    const tone = amount > 0 ? 'pos' : amount < 0 ? 'neg' : 'neu';
    return (
      <div className={cls} onClick={() => dismiss()}>
        <div className="se-chance-wrap" onClick={(e) => e.stopPropagation()}>
          <div className={`se-chance-inner${stage === 'revealed' ? ' is-flipped' : ''}`}>
            <div className="se-chance-face se-chance-back" aria-hidden={stage === 'revealed'}>
              <span className="se-kicker" style={{ background: 'rgba(242,180,65,0.14)', color: '#f5c96b', border: '1px solid rgba(242,180,65,0.35)' }}>
                Chance
              </span>
              <div style={{ fontSize: 52, fontWeight: 800, lineHeight: 1 }}>?</div>
            </div>
            <div
              className="se-chance-face se-chance-front"
              role="dialog"
              aria-modal="true"
              aria-label={`Chance: ${card?.label ?? 'Card drawn'}`}
            >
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
                <button type="button" className="se-btn" onClick={() => dismiss()}>
                  Continue
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (item.kind === 'client_twist') {
    return (
      <div className={cls} onClick={() => dismiss()}>
        <div
          className="special-card se-twist"
          data-stage={stage}
          role="dialog"
          aria-modal="true"
          aria-label="Client Twist"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="se-kicker">Client Twist · Tile 22</span>
          <h3 className="se-title">New Requirement</h3>
          <div className="se-twist-body">{item.twist}</div>
          <div className="se-actions">
            <button type="button" className="se-btn" onClick={() => dismiss()}>
              Got it
            </button>
          </div>
          <div className="se-foot">A judge will verify this requirement during Demo</div>
        </div>
      </div>
    );
  }

  if (item.kind === 'mystery_result') {
    const label = item.mystery === 'black_market' ? 'Black Market' : 'Mystery Box';
    return (
      <div className={cls} onClick={() => dismiss()}>
        <div
          className="special-card se-mystery-res"
          data-stage={stage}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          onClick={(e) => e.stopPropagation()}
        >
          <span className="se-kicker">{label}</span>
          <div style={{ display: 'flex', justifyContent: 'center', margin: '10px 0 8px' }}>
            <MysteryLogo mystery={item.mystery} />
          </div>
          <h3 className="se-title">Outcome Revealed</h3>
          <p className="se-sub" style={{ fontSize: 15, color: '#f3e7c9', opacity: 1 }}>{item.detail}</p>
          <div className="se-actions">
            <button type="button" className="se-btn" onClick={() => dismiss()}>
              Continue
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Tax Audit (Tile 30)
  return (
    <div className={cls} onClick={() => dismiss()}>
      <div
        className="special-card se-audit"
        data-stage={stage}
        role="dialog"
        aria-modal="true"
        aria-label="Tax Audit"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="se-kicker">Tax Audit · Tile 30</span>
        <h3 className="se-title" style={{ color: '#211912' }}>Treasury Assessment</h3>
        <p className="se-sub" style={{ color: '#554538', opacity: 1 }}>
          Mandatory audit fee deducted from your team’s balance.
        </p>
        <div className="se-amount-pill neg" style={{ fontSize: 17 }}>
          − <Coins value={Math.abs(item.amount)} size={15} />
        </div>
        <div className="se-actions">
          <button type="button" className="se-btn" onClick={() => dismiss()}>
            Acknowledge
          </button>
        </div>
      </div>
    </div>
  );
}

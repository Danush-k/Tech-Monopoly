import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AUCTION_BID_INCREMENT,
  MYSTERY_BOX_COST,
  PHASE_SECONDS,
  componentAt,
  tileAt,
  type PowerCard,
} from '@tm/shared';
import { DOCK_HOME, anchoredBox, clampDockOffset, isDockHome, type Box, type Offset } from '../dockPosition.js';
import { send } from '../socket.js';
import {
  playAuctionTick,
  playBlackMarketSlide,
  playCoinBid,
  playDebugJailDrop,
  playError,
  playHackerAlert,
  playMysteryBoxLand,
  playPowerCard,
  playTimeUp,
  playUiClick,
  playUiClose,
  playUiOpen,
  playWarning,
  playWrongAnswer,
} from '../sound.js';
import { useFocusTrap } from '../useFocusTrap.js';
import type { ClientView } from '../useGame.js';
import { teamColour, teamInitials } from './Board.js';
import { Coins } from './CoinIcon.js';
import { ComponentLogo, CornerLogo, MysteryLogo } from './ComponentLogo.js';
import { cardLabel, nameOf } from './Panels.js';
import { PropertyCard } from './PropertyCard.js';

function secondsLeft(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** Ticks over the last five seconds and sounds the buzzer at zero. */
function useCountdownSounds(left: number): void {
  const lastTickRef = useRef<number | null>(null);
  useEffect(() => {
    if (left >= 1 && left <= 5 && lastTickRef.current !== left) {
      lastTickRef.current = left;
      playAuctionTick(left);
    } else if (left === 0 && lastTickRef.current !== 0) {
      lastTickRef.current = 0;
      playTimeUp();
    }
  }, [left]);
}

export function Countdown({ deadline, now, total }: { deadline: number; now: number; total: number }): JSX.Element {
  const left = secondsLeft(deadline, now);
  const fraction = total > 0 ? Math.min(1, Math.max(0, (deadline - now) / (total * 1000))) : 0;
  useCountdownSounds(left);

  return (
    <div>
      <div className="row">
        <span className="muted">Time left</span>
        <span className="countdown">{left}s</span>
      </div>
      <div className="bar" aria-hidden="true">
        <div style={{ width: `${fraction * 100}%` }} />
      </div>
    </div>
  );
}

/**
 * The size of the frame that `position: fixed` measures against. Probing it is
 * exact where window sizes are not: a classic scrollbar or a page wider than a
 * phone screen both make innerWidth and clientWidth disagree with it.
 */
function fixedFrame(): { width: number; height: number } {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);
  const { width, height } = probe.getBoundingClientRect();
  probe.remove();
  return { width, height };
}

/** Where the player last left the question dock. It lasts for the page session. */
let savedDockOffset: Offset = DOCK_HOME;

/**
 * A highlighted panel pinned to the corner of the screen. Unlike a modal it
 * has no backdrop and traps nothing, so the board, the tile cards and the
 * standings stay clickable while a team reads and decides. A Hide button
 * folds it down to its title bar when it is in the way. A movable dock can
 * also be dragged by its title bar to wherever it is least in the way.
 */
function TurnDock({
  label,
  tone = 'question',
  deadline,
  now,
  total,
  resetKey,
  showTimer = true,
  movable = false,
  skin,
  children,
}: {
  label: string;
  tone?: 'question' | 'buy';
  deadline: number;
  now: number;
  total: number;
  /** False while a verdict is held on screen and there is nothing left to time. */
  showTimer?: boolean;
  /** Lets the player drag the dock by its title bar. */
  movable?: boolean;
  /** Recolours the dock for the Hacker Attack and Debug Jail penalty questions. */
  skin?: 'hacker' | 'jail';
  /** Changing this opens a folded dock again (a new question, a new tile). */
  resetKey: string | number | null;
  children: React.ReactNode;
}): JSX.Element {
  const [folded, setFolded] = useState(false);
  const left = secondsLeft(deadline, now);
  const fraction = total > 0 ? Math.min(1, Math.max(0, (deadline - now) / (total * 1000))) : 0;
  useCountdownSounds(showTimer ? left : -1);

  const dockRef = useRef<HTMLElement>(null);
  const [offset, setOffset] = useState<Offset>(() => (movable ? savedDockOffset : DOCK_HOME));
  const offsetRef = useRef(offset);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; origin: Offset; rest: Box } | null>(null);

  /** The dock's box with no offset applied, from its CSS insets and layout size. */
  const restBox = (): Box | null => {
    const el = dockRef.current;
    if (!el) return null;
    const css = getComputedStyle(el);
    return anchoredBox(
      fixedFrame(),
      { right: parseFloat(css.right) || 0, bottom: parseFloat(css.bottom) || 0 },
      { width: el.offsetWidth, height: el.offsetHeight },
    );
  };

  /** Moves the dock to a wanted offset, held inside the screen. */
  const moveTo = (want: Offset, rest = restBox()): void => {
    const next = rest ? clampDockOffset(rest, want, fixedFrame()) : want;
    offsetRef.current = next;
    setOffset(next);
    if (movable) savedDockOffset = next;
  };

  // A saved spot may not fit this screen, and folding the dock changes its size.
  useLayoutEffect(() => {
    if (!movable) return;
    const refit = (): void => moveTo(offsetRef.current);
    refit();
    window.addEventListener('resize', refit);
    return () => window.removeEventListener('resize', refit);
  }, [movable, folded]);

  // R puts a moved dock back in its corner. Only a movable dock listens, and
  // it exists only while a question is open, so the key does nothing between
  // questions. Typing in a field, or a combo such as Ctrl+R, is left alone.
  useEffect(() => {
    if (!movable) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'r' && event.key !== 'R') return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      if (isDockHome(offsetRef.current)) return;
      event.preventDefault();
      moveTo(DOCK_HOME);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [movable]);

  const onHeadPointerDown = (event: React.PointerEvent<HTMLElement>): void => {
    if (!movable || event.button !== 0) return;
    // The Hide button is still just a button.
    if ((event.target as HTMLElement).closest('button')) return;
    const rest = restBox();
    if (!rest) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { startX: event.clientX, startY: event.clientY, origin: offsetRef.current, rest };
    setDragging(true);
  };

  const onHeadPointerMove = (event: React.PointerEvent<HTMLElement>): void => {
    const drag = dragRef.current;
    if (!drag) return;
    moveTo(
      { x: drag.origin.x + event.clientX - drag.startX, y: drag.origin.y + event.clientY - drag.startY },
      drag.rest,
    );
  };

  const endDrag = (event: React.PointerEvent<HTMLElement>): void => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  useEffect(() => {
    setFolded(false);
    playUiOpen();
  }, [resetKey]);

  return (
    <aside
      ref={dockRef}
      className={`turn-dock turn-dock-${tone}${skin ? ` turn-dock-skin-${skin}` : ''}${folded ? ' folded' : ''}${showTimer && left <= 10 ? ' urgent' : ''}${dragging ? ' dragging' : ''}`}
      role="region"
      aria-label={label}
      aria-live="polite"
      style={movable ? { translate: `${offset.x}px ${offset.y}px` } : undefined}
    >
      <header
        className={`turn-dock-head${movable ? ' movable' : ''}`}
        onPointerDown={movable ? onHeadPointerDown : undefined}
        onPointerMove={movable ? onHeadPointerMove : undefined}
        onPointerUp={movable ? endDrag : undefined}
        onPointerCancel={movable ? endDrag : undefined}
      >
        <span className="turn-dock-label">{label}</span>
        {showTimer && <span className="turn-dock-timer" aria-label={`${left} seconds left`}>{left}s</span>}
        {movable && !isDockHome(offset) && (
          <button
            type="button"
            className="turn-dock-fold"
            title="Put it back in the corner (R)"
            onClick={() => moveTo(DOCK_HOME)}
          >
            Reset
          </button>
        )}
        <button
          type="button"
          className="turn-dock-fold"
          aria-expanded={!folded}
          onClick={() => {
            if (folded) playUiOpen();
            else playUiClose();
            setFolded((f) => !f);
          }}
        >
          {folded ? 'Show' : 'Hide'}
        </button>
      </header>
      {!folded && <div className="turn-dock-body">{children}</div>}
      {showTimer && (
        <div className="turn-dock-bar" aria-hidden="true">
          <div style={{ width: `${fraction * 100}%` }} />
        </div>
      )}
    </aside>
  );
}

interface ModalProps {
  view: ClientView;
  now: number;
  lastAnswer?: { id: number; correct: boolean; text: string } | null;
  /** Open the Properties screen (mortgage) and the trade composer from the buy dock. */
  onOpenManage?: () => void;
  onOpenTrade?: () => void;
}

interface HeldQuestionResult {
  question: NonNullable<ClientView['question']>;
  resolveKind: string | null;
  resolveIndex: number | null;
  picked: number;
  correct: boolean;
}

/** Picks whichever modal the current state calls for, if any. */
export function ActiveModal({ view, now, lastAnswer, onOpenManage, onOpenTrade }: ModalProps): JSX.Element | null {
  const trapRef = useRef<HTMLDivElement | null>(null);
  const pickedOptionRef = useRef<number | null>(null);
  const [heldResult, setHeldResult] = useState<HeldQuestionResult | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const lastQuestionRef = useRef<{
    question: NonNullable<ClientView['question']>;
    resolveKind: string | null;
    resolveIndex: number | null;
  } | null>(null);
  const lastHandledAnswerId = useRef<number>(0);

  const isTurnQuestion =
    view.turn?.phase === 'RESOLVE' &&
    (view.turn.resolveKind === 'buy_question' ||
      view.turn.resolveKind === 'duel_question' ||
      view.turn.resolveKind === 'penalty_question') &&
    view.turn.teamId === view.me?.id &&
    Boolean(view.question);

  useEffect(() => {
    if (isTurnQuestion && view.question && view.turn) {
      if (lastQuestionRef.current?.question.id !== view.question.id) {
        pickedOptionRef.current = null;
      }
      lastQuestionRef.current = {
        question: view.question,
        resolveKind: view.turn.resolveKind,
        resolveIndex: view.turn.resolveIndex,
      };
    }
  }, [isTurnQuestion, view.question, view.turn]);

  useEffect(() => {
    if (!lastAnswer || lastAnswer.id === lastHandledAnswerId.current) return;
    lastHandledAnswerId.current = lastAnswer.id;
    const snap = lastQuestionRef.current;
    const picked = pickedOptionRef.current;
    if (!snap) return;
    lastQuestionRef.current = null;
    pickedOptionRef.current = null;
    setHeldResult({
      question: snap.question,
      resolveKind: snap.resolveKind,
      resolveIndex: snap.resolveIndex,
      picked: picked ?? -1,
      correct: lastAnswer.correct,
    });
    if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      setHeldResult(null);
    }, 1400);
  }, [lastAnswer]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  const dismissHold = (): void => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHeldResult(null);
  };

  const modal = heldResult ? (
    <QuestionModal
      view={view}
      now={now}
      heldResult={heldResult}
      onDismissHold={dismissHold}
    />
  ) : (
    pickActiveModal(
      view,
      now,
      (idx) => {
        pickedOptionRef.current = idx;
      },
      onOpenManage,
      onOpenTrade,
    )
  );
  useFocusTrap(trapRef);
  if (!modal) return null;
  return <div ref={trapRef}>{modal}</div>;
}

function pickActiveModal(
  view: ClientView,
  now: number,
  onPickQuestionOption: (idx: number) => void,
  onOpenManage?: () => void,
  onOpenTrade?: () => void,
): JSX.Element | null {
  const me = view.me;
  const turn = view.turn;

  if (view.auction && me && me.id !== view.auction.excludedTeamId) {
    return <AuctionModal view={view} now={now} />;
  }
  if (!me || !turn) return null;

  if (turn.phase === 'CARD_DISCARD' && turn.teamId === me.id) {
    return <DiscardModal view={view} now={now} />;
  }
  if (turn.phase === 'REROLL_PROMPT' && turn.teamId === me.id) {
    return <RerollModal view={view} now={now} />;
  }
  if (turn.phase !== 'RESOLVE') return null;

  switch (turn.resolveKind) {
    case 'buy_question':
    case 'duel_question':
    case 'penalty_question':
      return turn.teamId === me.id ? (
        <QuestionModal view={view} now={now} onPickOption={onPickQuestionOption} />
      ) : null;
    case 'hackathon':
      return <HackathonModal view={view} now={now} />;
    case 'buy_or_pass':
      return turn.teamId === me.id ? (
        <BuyDock view={view} now={now} onOpenManage={onOpenManage} onOpenTrade={onOpenTrade} />
      ) : null;
    case 'rent_choice':
      return turn.teamId === me.id ? <RentModal view={view} now={now} /> : null;
    case 'mystery_choice':
      return turn.teamId === me.id ? <MysteryModal view={view} now={now} /> : null;
    default:
      return null;
  }
}

function QuestionModal({
  view,
  now,
  onPickOption,
  heldResult,
  onDismissHold,
}: ModalProps & {
  onPickOption?: (idx: number) => void;
  heldResult?: HeldQuestionResult;
  onDismissHold?: () => void;
}): JSX.Element | null {
  const question = heldResult?.question ?? view.question;
  const me = view.me;
  const turn = view.turn;
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    setPicked(null);
  }, [question?.id]);

  // Fast atmospheric cue for Hacker Attack / Debug Jail penalty questions.
  const activeKind = heldResult ? heldResult.resolveKind : (turn?.resolveKind ?? null);
  const activeIdx = heldResult ? heldResult.resolveIndex : (turn?.resolveIndex ?? null);
  useEffect(() => {
    if (heldResult || activeKind !== 'penalty_question' || activeIdx === null) return;
    const t = tileAt(activeIdx);
    if (t.kind === 'mystery' && t.mystery === 'hacker_attack') {
      playHackerAlert();
    } else if (t.kind === 'corner' && t.corner === 'debug_jail') {
      playDebugJailDrop();
    }
  }, [question?.id, activeKind, activeIdx, heldResult]);

  const submitAnswer = async (idx: number): Promise<void> => {
    if (!me || picked !== null || heldResult) return;
    playUiClick();
    setPicked(idx);
    onPickOption?.(idx);
    await send({ type: 'ANSWER', teamId: me.id, option: idx });
  };

  useEffect(() => {
    if (!question || !me || heldResult) return;
    const onKey = (event: KeyboardEvent): void => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!/^[1-9]$/.test(event.key)) return;
      const idx = Number(event.key) - 1;
      if (idx < 0 || idx >= question.options.length) return;
      if (question.hiddenOptions.includes(idx)) return;
      void submitAnswer(idx);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [question, me, picked, heldResult]);

  if (!question || !me || (!turn && !heldResult)) return null;
  const resolveKind = heldResult ? heldResult.resolveKind : (turn?.resolveKind ?? null);
  const resolveIndex = heldResult ? heldResult.resolveIndex : (turn?.resolveIndex ?? null);
  const canHint = !heldResult && resolveKind === 'buy_question' && me.cards.includes('hint');
  const canJailPass = !heldResult && resolveKind === 'penalty_question' && me.cards.includes('jail_pass');
  const total = resolveKind === 'buy_question' ? PHASE_SECONDS.buyQuestion : PHASE_SECONDS.duelQuestion;

  const deadline = turn?.deadline ?? now;
  const resolveTile = resolveIndex !== null ? tileAt(resolveIndex) : null;
  const isHackerPenalty =
    resolveKind === 'penalty_question' &&
    resolveTile?.kind === 'mystery' &&
    resolveTile.mystery === 'hacker_attack';
  const isJailPenalty =
    resolveKind === 'penalty_question' &&
    resolveTile?.kind === 'corner' &&
    resolveTile.corner === 'debug_jail';

  return (
    <TurnDock
      label={heldResult ? (heldResult.correct ? 'Correct' : 'Wrong') : 'Your question'}
      deadline={deadline}
      now={now}
      total={total}
      resetKey={question.id}
      showTimer={!heldResult}
      movable
      skin={isHackerPenalty ? 'hacker' : isJailPenalty ? 'jail' : undefined}
    >
      {isHackerPenalty ? (
        <div className="property-modal-head">
          <span className="property-modal-icon" aria-hidden="true">
            <span className="se-modal-icon-slam">
              <MysteryLogo mystery="hacker_attack" />
            </span>
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <span className="pill" style={{ background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5' }}>
              SECURITY BREACH · TILE 25
            </span>
            <h3 className="turn-dock-title">{titleFor(resolveKind, view, resolveIndex)}</h3>
          </div>
        </div>
      ) : isJailPenalty ? (
        <div className="property-modal-head">
          <span className="property-modal-icon" aria-hidden="true">
            <span className="se-modal-icon-anim">
              <CornerLogo corner="debug_jail" />
            </span>
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <span className="pill" style={{ background: 'rgba(148, 163, 184, 0.18)', color: '#cbd5e1' }}>
              CORNER PENALTY · TILE 10
            </span>
            <h3 className="turn-dock-title">{titleFor(resolveKind, view, resolveIndex)}</h3>
          </div>
        </div>
      ) : (
        <>
          {resolveKind === 'buy_question' && resolveIndex !== null && (
            <PropertyCard view={view} index={resolveIndex} compact />
          )}
          <h3 className="turn-dock-title">{titleFor(resolveKind, view, resolveIndex)}</h3>
        </>
      )}
      <p className="turn-dock-question">{question.text}</p>
      <div className="options">
        {question.options.map((option, position) => {
          const removed = question.hiddenOptions.includes(position);
          const isHeldPick = heldResult && heldResult.picked === position;
          const resultClass = isHeldPick
            ? heldResult.correct
              ? ' option-correct'
              : ' option-wrong'
            : !heldResult && picked === position
              ? ' option-pending'
              : '';
          return (
            <button
              key={`${question.id}-${position}`}
              type="button"
              className={`option${removed ? ' removed' : ''}${resultClass}`}
              disabled={removed || picked !== null || Boolean(heldResult)}
              onClick={() => void submitAnswer(position)}
            >
              <strong style={{ color: 'var(--accent)', marginRight: 8 }}>{position + 1}.</strong>
              {option}
            </button>
          );
        })}
      </div>
      {heldResult ? (
        <div className="row" style={{ marginTop: 10, justifyContent: 'space-between', alignItems: 'center' }}>
          <p className={`answer-inline-status ${heldResult.correct ? 'correct' : 'wrong'}`} style={{ margin: 0 }}>
            {heldResult.correct ? '✓ Correct answer!' : '✕ Wrong answer!'}
          </p>
          {onDismissHold && (
            <button
              type="button"
              className="compact-btn"
              onClick={() => {
                playUiClose();
                onDismissHold();
              }}
            >
              Continue
            </button>
          )}
        </div>
      ) : (
        <>
          {(canHint || canJailPass) && (
            <div className="row" style={{ marginTop: 10 }}>
              {canHint && (
                <button
                  type="button"
                  onClick={() => {
                    playPowerCard();
                    void send({ type: 'USE_HINT', teamId: me.id });
                  }}
                >
                  Use Hint
                </button>
              )}
              {canJailPass && (
                <button
                  type="button"
                  onClick={() => {
                    playPowerCard();
                    void send({ type: 'USE_JAIL_PASS', teamId: me.id });
                  }}
                >
                  Use Jail Pass
                </button>
              )}
            </div>
          )}
          <p className="muted turn-dock-note">
            The board stays open: tap any tile to check its value. Drag the title bar to move this, and press R to put it back. No answer in time counts as wrong.
          </p>
        </>
      )}
    </TurnDock>
  );
}

function titleFor(kind: string | null, view: ClientView, overrideIndex?: number | null): string {
  const idx = overrideIndex !== undefined ? overrideIndex : view.turn?.resolveIndex;
  const name = idx !== null && idx !== undefined ? componentAt(idx)?.name : undefined;
  switch (kind) {
    case 'buy_question': return `Answer to buy ${name ?? 'this component'}`;
    case 'duel_question': return 'Duel: answer to avoid rent';
    case 'penalty_question': return 'Answer or pay the penalty';
    default: return 'Question';
  }
}

function BuyDock({
  view,
  now,
  onOpenManage,
  onOpenTrade,
}: ModalProps): JSX.Element | null {
  const me = view.me;
  const turn = view.turn;
  const index = turn?.resolveIndex;
  const component = index !== null && index !== undefined ? componentAt(index) : null;

  if (!me || !turn || !component) return null;
  const myCash = view.teams.find((t) => t.id === me.id)?.cash ?? 0;
  const inDebt = Boolean(view.debts[me.id]);
  const canAfford = !inDebt && myCash >= component.price;
  const shortBy = Math.max(0, component.price - myCash);
  const hasProperty = Object.values(view.properties).some((p) => p.ownerId === me.id && !p.mortgaged);

  return (
    <TurnDock
      label="Buy this component?"
      tone="buy"
      deadline={turn.deadline}
      now={now}
      total={PHASE_SECONDS.buyOrPass}
      resetKey={component.index}
    >
      <PropertyCard view={view} index={component.index} compact />
      <div className="turn-dock-price">
        <span>Price <Coins value={component.price} size={13} /></span>
        <span>Rent <Coins value={component.rent} size={13} /></span>
        <span>You have <Coins value={myCash} size={13} /></span>
      </div>

      {canAfford ? (
        <>
          <p className="turn-dock-hint">
            Right answer! Buy it, or pass it to auction (every team can bid, you too).
          </p>
          <div className="turn-dock-actions">
            <button
              type="button"
              className="primary"
              onClick={() => {
                playUiClick();
                void send({ type: 'BUY', teamId: me.id });
              }}
            >
              Buy for <Coins value={component.price} size={13} />
            </button>
            <button
              type="button"
              onClick={() => {
                playUiClick();
                void send({ type: 'PASS_BUY', teamId: me.id });
              }}
            >
              Pass to auction
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="turn-dock-hint warn">
            {inDebt
              ? 'You have an open debt, so you cannot buy yet. Clear it first, or end your turn (no auction).'
              : <>Right answer, but you are <Coins value={shortBy} size={12} /> short. Mortgage or trade to raise cash, then buy — or end your turn directly with no auction.</>}
          </p>
          <div className="turn-dock-actions">
            <button
              type="button"
              onClick={() => {
                playUiOpen();
                onOpenManage?.();
              }}
              disabled={!hasProperty && !inDebt}
              title={hasProperty || inDebt ? undefined : 'You have nothing to mortgage'}
            >
              Mortgage
            </button>
            <button
              type="button"
              onClick={() => {
                playUiOpen();
                onOpenTrade?.();
              }}
            >
              Trade
            </button>
            <button
              type="button"
              style={{ gridColumn: '1 / -1' }}
              onClick={() => {
                playUiClick();
                void send({ type: 'PASS_BUY', teamId: me.id });
              }}
            >
              End turn (no auction)
            </button>
          </div>
        </>
      )}
    </TurnDock>
  );
}

function RentModal({ view, now }: ModalProps): JSX.Element | null {
  const me = view.me;
  const turn = view.turn;
  const index = turn?.resolveIndex;
  const component = index !== null && index !== undefined ? componentAt(index) : null;

  if (!me || !turn || !component) return null;
  const ownerId = view.properties[component.index]?.ownerId;
  const ownerTeam = ownerId ? view.teams.find((t) => t.id === ownerId) : undefined;
  const ownerColour = ownerTeam ? teamColour(ownerTeam.order, ownerTeam.id, ownerTeam.colour) : 'var(--accent)';
  const amount = turn.rentAmount ?? component.rent;

  return (
    <div className="backdrop">
      <div className="modal property-modal">
        <div className="property-modal-head">
          <span className={`property-modal-icon side-${component.side}`} aria-hidden="true">
            <ComponentLogo index={component.index} size={26} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <span className={`pill pill-${component.side}`}>{component.side}</span>
              {ownerTeam && (
                <span className="row" style={{ gap: 5, fontSize: 12 }}>
                  <span className="team-badge" style={{ background: ownerColour, width: 18, height: 18, fontSize: 9 }}>
                    {teamInitials(ownerTeam.name)}
                  </span>
                  <strong>Owned by {ownerTeam.name}</strong>
                </span>
              )}
            </div>
            <h3 style={{ marginTop: 4 }}>Rent on {component.name}</h3>
          </div>
        </div>

        <p className="muted" style={{ marginBottom: 10 }}>
          Transfer <strong style={{ color: '#fff' }}><Coins value={amount} size={13} /></strong> rent to {ownerId ? nameOf(view, ownerId) : 'the owner'}.
        </p>

        <div className="options">
          <button type="button" className="option primary" onClick={() => {
              playUiClick();
              void send({ type: 'RENT_CHOICE', teamId: me.id, choice: 'pay' });
            }}>
            Pay <Coins value={amount} size={13} /> &mdash; transfer rent
          </button>
          <button type="button" className="option" onClick={() => {
              playUiClick();
              void send({ type: 'RENT_CHOICE', teamId: me.id, choice: 'duel' });
            }}>
            Duel &mdash; answer a question; wrong doubles the rent
          </button>
          <button
            type="button"
            className="option"
            disabled={!me.cards.includes('shield')}
            onClick={() => {
              playUiClick();
              void send({ type: 'RENT_CHOICE', teamId: me.id, choice: 'shield' });
            }}
          >
            Shield &mdash; skip this rent{me.cards.includes('shield') ? '' : ' (you hold none)'}
          </button>
        </div>
        <Countdown deadline={turn.deadline} now={now} total={PHASE_SECONDS.rentChoice} />
        <p className="muted">No choice in time pays the rent.</p>
      </div>
    </div>
  );
}

const AUCTION_STEPS = [10, 30, 50, 100] as const;

function AuctionModal({ view, now }: ModalProps): JSX.Element | null {
  const auction = view.auction;
  const me = view.me;
  const [pendingBid, setPendingBid] = useState<number | null>(null);
  const [bidError, setBidError] = useState<string | null>(null);

  useEffect(() => {
    setBidError(null);
  }, [auction?.highestBid]);

  if (!auction || !me) return null;
  const minimum =
    auction.highestBid === null ? auction.openingBid : auction.highestBid + AUCTION_BID_INCREMENT;
  const base = auction.highestBid ?? auction.openingBid;
  const component = componentAt(auction.index);
  const myCash = view.teams.find((t) => t.id === me.id)?.cash ?? 0;
  const leaderTeam = auction.highestBidderId
    ? view.teams.find((t) => t.id === auction.highestBidderId)
    : undefined;
  const leaderColour = leaderTeam ? teamColour(leaderTeam.order, leaderTeam.id, leaderTeam.colour) : 'var(--accent)';
  const isLeader = auction.highestBidderId === me.id;

  const placeBid = async (target: number): Promise<void> => {
    if (pendingBid !== null || target < minimum || target > myCash) return;
    playCoinBid();
    setBidError(null);
    setPendingBid(target);
    try {
      const ack = await send({ type: 'BID', teamId: me.id, amount: target });
      if (!ack.ok) {
        playError();
        setBidError(ack.error?.message ?? 'Bid rejected');
      }
    } finally {
      setPendingBid(null);
    }
  };

  return (
    <div className="backdrop">
      <div
        className="modal property-modal auction-modal"
        role="dialog"
        aria-modal="true"
        aria-label={component ? `Auction for ${component.name}` : 'Auction'}
      >
        {component && (
          <div className="property-modal-head">
            <span className={`property-modal-icon side-${component.side}`} aria-hidden="true">
              <ComponentLogo index={component.index} size={26} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-start' }}>
                <span className={`pill pill-${component.side}`}>{component.side}</span>
                <span className="pill auction-live-pill">LIVE AUCTION</span>
                <span className="pill" style={{ background: 'rgba(255, 255, 255, 0.06)', color: 'var(--muted)' }}>
                  Value <Coins value={component.price} size={11} />
                </span>
              </div>
              <h3 style={{ marginTop: 4 }}>{component.name}</h3>
            </div>
          </div>
        )}

        <div className="property-stats-grid auction-stats" style={{ marginBottom: 14 }}>
          <div className="prop-stat">
            <span className="muted">Opening bid</span>
            <strong><Coins value={auction.openingBid} size={13} /></strong>
          </div>
          <div className="prop-stat">
            <span className="muted">Highest bid</span>
            {leaderTeam ? (
              <strong className="row" style={{ gap: 6, justifyContent: 'flex-start' }}>
                <span className="team-badge" style={{ background: leaderColour, width: 18, height: 18, fontSize: 9 }}>
                  {teamInitials(leaderTeam.name)}
                </span>
                <Coins value={auction.highestBid} size={13} />
              </strong>
            ) : (
              <strong className="muted">No bids yet</strong>
            )}
          </div>
        </div>

        <div className="auction-quick-grid">
          {auction.highestBid === null && (
            <button
              type="button"
              className="auction-open-btn"
              disabled={pendingBid !== null || myCash < auction.openingBid}
              onClick={() => void placeBid(auction.openingBid)}
            >
              <span>Open bid at</span>
              <Coins value={auction.openingBid} size={14} />
            </button>
          )}
          {AUCTION_STEPS.map((step) => {
            const target = base + step;
            const disabled = pendingBid !== null || target > myCash;
            return (
              <button
                key={step}
                type="button"
                className="auction-step-btn"
                disabled={disabled}
                onClick={() => void placeBid(target)}
              >
                <span className="auction-step-delta">+{step}</span>
                <span className="auction-step-total">
                  <Coins value={target} size={13} />
                </span>
              </button>
            );
          })}
        </div>

        {bidError && (
          <p className="muted" style={{ color: 'var(--danger)', marginTop: 6 }}>{bidError}</p>
        )}
        <div className="auction-status-row">
          {isLeader ? (
            <span className="auction-status-pill leading">You hold the highest bid</span>
          ) : myCash < minimum ? (
            <span className="auction-status-pill short">
              Need <Coins value={minimum} size={12} /> to bid &middot; you hold <Coins value={myCash} size={12} />
            </span>
          ) : (
            <span className="muted" style={{ fontSize: 12.5 }}>
              Tap a chip to bid &middot; Balance: <Coins value={myCash} size={12} />
            </span>
          )}
        </div>
        <Countdown deadline={auction.deadline} now={now} total={PHASE_SECONDS.auction} />
      </div>
    </div>
  );
}

function MysteryModal({ view, now }: ModalProps): JSX.Element | null {
  const me = view.me;
  const turn = view.turn;
  const mysteryIndex = turn?.resolveIndex ?? null;
  const tile = mysteryIndex !== null ? tileAt(mysteryIndex) : null;

  useEffect(() => {
    if (!me || !turn || mysteryIndex === null) return;
    playMysteryBoxLand();
  }, [mysteryIndex]);

  if (!me || !turn || mysteryIndex === null || !tile) return null;
  const mysteryKind = tile.kind === 'mystery' ? tile.mystery : 'mystery_box';
  const cost = MYSTERY_BOX_COST;
  const myCash = view.teams.find((t) => t.id === me.id)?.cash ?? 0;

  return (
    <div className="backdrop">
      <div className="modal property-modal se-modal-box mb-choice-modal">
        <div className="mb-choice-stage" aria-hidden="true">
          <div className="mb-choice-halo" />
          <span className="se-modal-icon-shake mb-choice-cube">
            <MysteryLogo mystery={mysteryKind} />
          </span>
        </div>
        <span className="se-kicker mb-choice-kicker">Mystery Box · Tile 12</span>
        <h3 className="mb-choice-title">Open the Mystery Box?</h3>
        <p className="muted mb-choice-sub">
          Spend <Coins value={cost} size={12} /> to break the seal and reveal what is inside.
        </p>
        <div className="mb-odds-row" aria-label="Possible outcomes">
          <span className="mb-odd empty">Empty</span>
          <span className="mb-odd cash">+150</span>
          <span className="mb-odd cash">+300</span>
          <span className="mb-odd card">Power Card</span>
        </div>
        <div className="row" style={{ marginTop: 14, justifyContent: 'center' }}>
          <button
            type="button"
            className="primary mb-open-btn"
            disabled={myCash < cost}
            onClick={() => {
              playUiClick();
              void send({ type: 'MYSTERY_CHOICE', teamId: me.id, accept: true });
            }}
          >
            Open Box · <Coins value={cost} size={13} />
          </button>
          <button
            type="button"
            onClick={() => {
              playUiClose();
              void send({ type: 'MYSTERY_CHOICE', teamId: me.id, accept: false });
            }}
          >
            Walk away
          </button>
        </div>
        {myCash < cost && (
          <p className="muted" style={{ color: 'var(--danger)', textAlign: 'center' }}>
            You need <Coins value={cost} size={12} /> (you hold <Coins value={myCash} size={12} />).
          </p>
        )}
        <Countdown deadline={turn.deadline} now={now} total={PHASE_SECONDS.mysteryChoice} />
      </div>
    </div>
  );
}

function DiscardModal({ view, now }: ModalProps): JSX.Element | null {
  const me = view.me;
  const turn = view.turn;

  useEffect(() => {
    playUiOpen();
  }, []);

  if (!me || !turn) return null;
  return (
    <div className="backdrop">
      <div className="modal property-modal">
        <div className="property-modal-head">
          <span className="property-modal-icon" aria-hidden="true">
            <MysteryLogo mystery="treasure" />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <span className="pill" style={{ background: 'rgba(232, 112, 90, 0.16)', color: 'var(--danger)' }}>
              CARD LIMIT
            </span>
            <h3 style={{ marginTop: 4 }}>Choose a card to discard</h3>
          </div>
        </div>
        <p className="muted">A team may hold two power cards. Pick the one to let go.</p>
        <div className="options">
          {me.cards.map((card, i) => (
            <button
              key={`${card}-${i}`}
              type="button"
              className="option"
              onClick={() => {
                playUiClick();
                void send({ type: 'DISCARD_CARD', teamId: me.id, card: card as PowerCard });
              }}
            >
              {cardLabel(card)}
            </button>
          ))}
        </div>
        <Countdown deadline={turn.deadline} now={now} total={PHASE_SECONDS.cardDiscard} />
        <p className="muted">No choice in time discards the new card.</p>
      </div>
    </div>
  );
}

function RerollModal({ view, now }: ModalProps): JSX.Element | null {
  const me = view.me;
  const turn = view.turn;

  useEffect(() => {
    playPowerCard();
  }, []);

  if (!me || !turn) return null;
  return (
    <div className="backdrop">
      <div className="modal property-modal">
        <div className="property-modal-head">
          <span className="property-modal-icon" aria-hidden="true">
            <MysteryLogo mystery="treasure" />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <span className="pill" style={{ background: 'rgba(108, 200, 240, 0.16)', color: 'var(--access)' }}>
              POWER CARD
            </span>
            <h3 style={{ marginTop: 4 }}>Roll again?</h3>
          </div>
        </div>
        <p className="muted">
          You rolled {turn.dice?.[0]} and {turn.dice?.[1]}. A Re-roll replaces it, and the second result is final.
        </p>
        <div className="row" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="primary"
            onClick={() => {
              playUiClick();
              void send({ type: 'USE_REROLL', teamId: me.id });
            }}
          >
            Use Re-roll
          </button>
          <button
            type="button"
            onClick={() => {
              playUiClick();
              void send({ type: 'KEEP_ROLL', teamId: me.id });
            }}
          >
            Keep this roll
          </button>
        </div>
        <Countdown deadline={turn.deadline} now={now} total={PHASE_SECONDS.rerollPrompt} />
      </div>
    </div>
  );
}

function HackathonModal({ view, now }: ModalProps): JSX.Element | null {
  const me = view.me;
  const question = view.question;
  const hackathon = view.hackathon;
  const [minimized, setMinimized] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const wrongPlayedRef = useRef(false);

  useEffect(() => {
    setMinimized(false);
    setPicked(null);
    wrongPlayedRef.current = false;
  }, [hackathon?.deadline]);

  const alreadyTried = Boolean(me && hackathon?.attempted.includes(me.id));
  const wonByMe = Boolean(me && hackathon?.winnerId === me.id);

  useEffect(() => {
    if (alreadyTried && hackathon && hackathon.winnerId !== me?.id && !wrongPlayedRef.current) {
      wrongPlayedRef.current = true;
      playWrongAnswer();
    }
  }, [alreadyTried, hackathon, me?.id]);

  if (!me || !question || !hackathon) return null;
  const canDismiss = alreadyTried || hackathon.winnerId !== null;
  if (minimized && canDismiss) return null;

  const activeCount = view.teams.filter((t) => t.status !== 'removed' && t.status !== 'bankrupt').length;
  const waitingOn = Math.max(0, activeCount - hackathon.attempted.length);

  return (
    <div className="backdrop" onClick={canDismiss ? () => setMinimized(true) : undefined}>
      <div className="modal property-modal se-modal-hackathon" onClick={(event) => event.stopPropagation()}>
        <div className="property-modal-head">
          <span className="property-modal-icon" aria-hidden="true">
            <span className="se-modal-icon-anim">
              <CornerLogo corner="hackathon" />
            </span>
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <span className="pill" style={{ background: 'rgba(56, 189, 248, 0.16)', color: '#38bdf8' }}>
              ALL TEAMS PLAY
            </span>
            <h3 style={{ marginTop: 4 }}>Hackathon Challenge</h3>
          </div>
          {canDismiss && (
            <button
              type="button"
              className="compact-btn"
              onClick={() => {
                playUiClose();
                setMinimized(true);
              }}
              aria-label="Minimize hackathon challenge"
            >
              Hide
            </button>
          )}
        </div>
        <p className="muted">
          First correct answer wins <Coins value={200} size={12} />. One attempt each.
          {hackathon.winnerId && ` ${nameOf(view, hackathon.winnerId)} got there first.`}
        </p>
        <p>{question.text}</p>
        <div className="options">
          {question.options.map((option, position) => {
            const isPicked = picked === position;
            const stateClass =
              isPicked && alreadyTried
                ? wonByMe
                  ? ' option-correct'
                  : ' option-wrong'
                : '';
            return (
              <button
                key={position}
                type="button"
                className={`option${stateClass}`}
                disabled={alreadyTried || hackathon.winnerId !== null}
                onClick={() => {
                  playUiClick();
                  setPicked(position);
                  void send({ type: 'HACKATHON_ANSWER', teamId: me.id, option: position });
                }}
              >
                {option}
              </button>
            );
          })}
        </div>
        {alreadyTried && (
          <p className={`answer-inline-status ${wonByMe ? 'correct' : 'wrong'}`}>
            {wonByMe
              ? '✓ Correct! You won 200 coins!'
              : `✕ Wrong answer.${waitingOn > 0 ? ` Waiting on ${waitingOn} other team${waitingOn === 1 ? '' : 's'}…` : ' Closing…'}`}
          </p>
        )}
        <Countdown deadline={hackathon.deadline} now={now} total={120} />
      </div>
    </div>
  );
}

/** Shown to a team with an open debt, wherever it is on the board. */
export function DebtBanner({
  view,
  now,
  onOpenTrade,
}: ModalProps & { onOpenTrade?: () => void }): JSX.Element | null {
  const me = view.me;
  if (!me) return null;
  const debt = view.debts[me.id];
  if (!debt) return null;
  return (
    <div className="panel" style={{ borderColor: 'var(--danger)' }}>
      <h2>You owe <Coins value={debt.amount} size={15} /></h2>
      <p className="muted">
        Click any property in <strong>Your properties</strong> to Mortgage it, create a Trade, or declare bankruptcy
        before time runs out.
      </p>
      <div className="row" style={{ gap: 8, marginBottom: 10 }}>
        {onOpenTrade && (
          <button
            type="button"
            className="primary"
            onClick={() => {
              playUiOpen();
              onOpenTrade();
            }}
          >
            Create Trade
          </button>
        )}
        <button
          type="button"
          className="danger"
          onClick={() => {
            playWarning();
            void send({ type: 'DECLARE_BANKRUPTCY', teamId: me.id });
          }}
        >
          Declare Bankruptcy
        </button>
      </div>
      <Countdown deadline={debt.deadline} now={now} total={60} />
    </div>
  );
}

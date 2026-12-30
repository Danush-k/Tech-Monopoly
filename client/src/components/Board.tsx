import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BOARD,
  BOARD_SIZE,
  PASS_START_BONUS,
  effectiveMaxHolders,
  gridPosition,
  upgradeTierName,
  upgradedRent,
  type Tile,
} from '@tm/shared';
import { playTokenLand, playTokenStep } from '../sound.js';
import type { ClientView } from '../useGame.js';
import { TileCard, type TilePopoverAnchor } from './TileCard.js';
import { CoinIcon } from './CoinIcon.js';
import { ComponentLogo, CornerLogo, MysteryLogo } from './ComponentLogo.js';

const TEAM_COLOURS = ['#6cc8f0', '#f2b441', '#7fd99a', '#f59a72', '#c9a7f0', '#f08ca0'];

export const APPEARANCE_PALETTE = [
  '#a3e635', '#facc15', '#fb923c', '#ef4444',
  '#60a5fa', '#38bdf8', '#14b8a6', '#4ade80',
  '#a87654', '#c026d3', '#f472b6', '#6366f1',
] as const;

const APPEARANCE_KEY = 'tm.appearance';

export function getSavedAppearance(teamId: string): string | null {
  try {
    const raw = localStorage.getItem(APPEARANCE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[teamId] ?? null;
  } catch {
    return null;
  }
}

export function saveAppearance(teamId: string, colour: string): void {
  try {
    const raw = localStorage.getItem(APPEARANCE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[teamId] = colour;
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function teamColour(order: number, teamId?: string, serverColour?: string): string {
  if (serverColour) return serverColour;
  if (teamId) {
    const saved = getSavedAppearance(teamId);
    if (saved) return saved;
  }
  return TEAM_COLOURS[order % TEAM_COLOURS.length] ?? '#6cc8f0';
}

export function teamInitials(name: string): string {
  const trimmed = name.trim();
  const teamMatch = /^team\s+(.+)$/i.exec(trimmed);
  if (teamMatch?.[1]) return teamMatch[1].slice(0, 2).toUpperCase();
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}

interface BoardProps {
  view: ClientView;
  selectedTile?: number | null;
  onSelectTile: (index: number) => void;
  onCloseTile?: () => void;
  onMovingChange?: (moving: boolean) => void;
  diceRolling?: boolean;
  selectedColour?: string | null;
  highlightedTeamId?: string | null;
  children: React.ReactNode;
}

/** Formation offset (px) when multiple tokens share the same tile. */
function slotOffset(
  slot: number,
  total: number,
  edge: 'corner' | 'top' | 'right' | 'bottom' | 'left',
  edgePinsInside = false,
): [number, number] {
  if (total <= 1) return [0, 0];
  if (edgePinsInside && edge !== 'corner') {
    const step = total <= 3 ? 21 : 17;
    const offset = (slot - (total - 1) / 2) * step;
    return edge === 'top' || edge === 'bottom' ? [offset, 0] : [0, offset];
  }
  const horizontal = edge === 'top' || edge === 'bottom' || edge === 'corner';
  if (total === 2) {
    return horizontal
      ? [slot === 0 ? -14 : 0, 0]
      : [0, slot === 0 ? 0 : 14];
  }
  const radius = total <= 4 ? 9 : 11;
  const angle = (slot / total) * Math.PI * 2 - Math.PI / 2;
  return [Math.cos(angle) * radius - (horizontal ? 6 : 0), Math.sin(angle) * radius];
}

interface TileAnchor {
  x: number;
  y: number;
  restX: number;
  restY: number;
  edge: 'corner' | 'top' | 'right' | 'bottom' | 'left';
}

function computeRestOffset(
  row: number,
  col: number,
  w: number,
  h: number,
  edgePinsInside: boolean,
): { dx: number; dy: number; edge: 'corner' | 'top' | 'right' | 'bottom' | 'left' } {
  const edge = edgeOf(row, col);
  if (edge === 'corner') {
    // Debug Jail (top-right) label sits along the bottom; park the pin in the open top-left quadrant.
    if (row === 1 && col === 11) {
      return { dx: -w * 0.31, dy: -h * 0.28, edge };
    }
    const dx = col === 1 ? w * 0.27 : -w * 0.27;
    const dy = row === 1 ? h * 0.27 : -h * 0.27;
    return { dx, dy, edge };
  }
  if (edgePinsInside) {
    const rimGap = 23;
    if (edge === 'top') return { dx: 0, dy: h * 0.5 + rimGap, edge };
    if (edge === 'bottom') return { dx: 0, dy: -(h * 0.5 + rimGap), edge };
    if (edge === 'left') return { dx: w * 0.5 + rimGap, dy: 0, edge };
    return { dx: -(w * 0.5 + rimGap), dy: 0, edge };
  }
  if (edge === 'top') return { dx: w * 0.24, dy: h * 0.28, edge };
  if (edge === 'bottom') return { dx: w * 0.24, dy: -h * 0.28, edge };
  if (edge === 'left') return { dx: w * 0.28, dy: -h * 0.22, edge };
  return { dx: -w * 0.28, dy: -h * 0.22, edge };
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

const DICE_WAIT_MS = 3100; // 2.2s dice roll + 0.9s read beat before token starts hopping
const HOP_MS = 520;
const STEP_PAUSE_MS = 60;
const LAND_HOLD_MS = 1400;
const LAND_HIGHLIGHT_MS = 3200;

interface TokenMotion {
  settledPos: number;
  queue: number[];
  hop: { from: number; to: number; fromRest: boolean; start: number; duration: number } | null;
  nextHopAt?: number;
  stepFromRest?: boolean;
}

export const Board = memo(function Board({
  view,
  selectedTile = null,
  onSelectTile,
  onCloseTile,
  onMovingChange,
  diceRolling = false,
  highlightedTeamId = null,
  children,
}: BoardProps): JSX.Element {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pieceRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const shadowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const tileCentersRef = useRef<TileAnchor[]>([]);
  const motionRef = useRef<Record<string, TokenMotion>>({});
  const wasMovingRef = useRef(false);
  const landHoldUntilRef = useRef(0);
  const diceHoldUntilRef = useRef(0);
  const prevDiceKeyRef = useRef<string | null>(null);
  const onMovingChangeRef = useRef(onMovingChange);
  onMovingChangeRef.current = onMovingChange;
  const diceRollingRef = useRef(diceRolling);
  diceRollingRef.current = diceRolling;

  // Latch the dice hold synchronously on the very first render that receives a new roll
  // so the rAF loop can never start hopping a frame before React finishes effects.
  const currentDiceKey = view.turn?.dice
    ? `${view.turn.round}-${view.turn.teamId}-${view.turn.bonusRollUsed ? 1 : 0}-${view.turn.dice[0]}-${view.turn.dice[1]}`
    : '';
  if (prevDiceKeyRef.current === null) {
    prevDiceKeyRef.current = currentDiceKey;
  } else if (currentDiceKey && currentDiceKey !== prevDiceKeyRef.current) {
    prevDiceKeyRef.current = currentDiceKey;
    diceHoldUntilRef.current = performance.now() + DICE_WAIT_MS;
  } else {
    prevDiceKeyRef.current = currentDiceKey;
  }
  const prevOwnersRef = useRef<Record<number, string | null>>({});
  const mountedAtRef = useRef<number>(Date.now());
  const [landedTile, setLandedTile] = useState<number | null>(null);
  const [newlyPurchasedTile, setNewlyPurchasedTile] = useState<number | null>(null);
  const [activeMovingTiles, setActiveMovingTiles] = useState<Record<string, number>>({});

  const activeTeams = useMemo(
    () => view.teams.filter((t) => t.status !== 'removed'),
    [view.teams],
  );
  const activeTeamsRef = useRef(activeTeams);
  activeTeamsRef.current = activeTeams;
  const highlightedTeam = highlightedTeamId
    ? activeTeams.find((t) => t.id === highlightedTeamId)
    : undefined;
  const locatedTileIndex = highlightedTeam
    ? (activeMovingTiles[highlightedTeam.id] ?? highlightedTeam.position)
    : null;
  const locatedColour = highlightedTeam
    ? teamColour(highlightedTeam.order, highlightedTeam.id, highlightedTeam.colour)
    : undefined;
  const posKey = activeTeams.map((t) => `${t.id}:${t.position}`).join('|');
  const edgePinsInside = view.room.settings.edgePinsInside !== false;
  const edgePinsInsideRef = useRef(edgePinsInside);
  edgePinsInsideRef.current = edgePinsInside;

  // Measure tile centers and snap tokens directly to their resting docks before first paint
  // so reloading or opening the game never flashes at (0,0) or slowly hops into place.
  useLayoutEffect(() => {
    const placeTokensImmediately = (): void => {
      const centers = tileCentersRef.current;
      if (centers.length !== BOARD_SIZE) return;
      const teamsNow = activeTeamsRef.current;
      const byTile = new Map<number, string[]>();
      for (const team of teamsNow) {
        const m = motionRef.current[team.id];
        const tile = m ? (m.hop ? m.hop.to : m.settledPos) : team.position;
        const list = byTile.get(tile);
        if (list) list.push(team.id);
        else byTile.set(tile, [team.id]);
      }
      for (const team of teamsNow) {
        const m = motionRef.current[team.id];
        if (m?.hop) continue;
        const pos = m ? m.settledPos : team.position;
        const c = centers[pos];
        if (!c) continue;
        const group = byTile.get(pos) ?? [team.id];
        const [ox, oy] = slotOffset(group.indexOf(team.id), group.length, c.edge, edgePinsInside);
        const x = c.restX + ox;
        const y = c.restY + oy;
        const pieceEl = pieceRefs.current[team.id];
        if (pieceEl) {
          pieceEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
          const nextAttr = edgePinsInside && c.edge !== 'corner' ? c.edge : '';
          if (nextAttr) pieceEl.dataset.pointer = nextAttr;
          else delete pieceEl.dataset.pointer;
        }
        const shadowEl = shadowRefs.current[team.id];
        if (shadowEl) {
          shadowEl.style.transform = `translate3d(${x.toFixed(1)}px, ${(y + 10).toFixed(1)}px, 0) translate(-50%, -50%)`;
          shadowEl.style.opacity = '0.48';
        }
      }
    };

    const measure = (): void => {
      const anchors: TileAnchor[] = [];
      for (let i = 0; i < BOARD_SIZE; i++) {
        const el = tileRefs.current[i];
        if (el) {
          const cx = el.offsetLeft + el.offsetWidth / 2;
          const cy = el.offsetTop + el.offsetHeight / 2;
          const { row, col } = gridPosition(i);
          const { dx, dy, edge } = computeRestOffset(row, col, el.offsetWidth, el.offsetHeight, edgePinsInside);
          anchors[i] = {
            x: cx,
            y: cy,
            restX: cx + dx,
            restY: cy + dy,
            edge,
          };
        }
      }
      tileCentersRef.current = anchors;
      placeTokensImmediately();
    };
    measure();
    const boardEl = boardRef.current;
    if (!boardEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(boardEl);
    return () => ro.disconnect();
  }, [edgePinsInside]);

  // Enqueue sequential tile-by-tile hops whenever a team's authoritative position changes.
  useEffect(() => {
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const hydrating = Date.now() - mountedAtRef.current < 350;
    for (const team of activeTeams) {
      const existing = motionRef.current[team.id];
      if (!existing || hydrating) {
        motionRef.current[team.id] = {
          settledPos: team.position,
          queue: [],
          hop: null,
          stepFromRest: true,
          nextHopAt: 0,
        };
        continue;
      }
      const lastPlanned = existing.queue.length > 0
        ? existing.queue[existing.queue.length - 1]!
        : existing.hop
          ? existing.hop.to
          : existing.settledPos;
      if (lastPlanned === team.position) continue;

      const dist = (team.position - lastPlanned + BOARD_SIZE) % BOARD_SIZE;
      if (reduced || dist === 0 || dist > 12) {
        existing.settledPos = team.position;
        existing.queue = [];
        existing.hop = null;
        existing.stepFromRest = true;
        existing.nextHopAt = 0;
        setLandedTile(team.position);
        setTimeout(() => setLandedTile((cur) => (cur === team.position ? null : cur)), LAND_HIGHLIGHT_MS);
      } else {
        for (let step = 1; step <= dist; step++) {
          existing.queue.push((lastPlanned + step) % BOARD_SIZE);
        }
        if (!wasMovingRef.current) {
          wasMovingRef.current = true;
          onMovingChangeRef.current?.(true);
        }
      }
    }
  }, [posKey]);

  // Detect newly purchased properties to play a subtle ownership confirmation pulse.
  useEffect(() => {
    const prev = prevOwnersRef.current;
    const hasPrev = Object.keys(prev).length > 0;
    let boughtIndex: number | null = null;
    for (const [k, prop] of Object.entries(view.properties)) {
      const idx = Number(k);
      if (hasPrev && prev[idx] === null && prop.ownerId !== null) {
        boughtIndex = idx;
      }
      prev[idx] = prop.ownerId;
    }
    if (boughtIndex !== null) {
      setNewlyPurchasedTile(boughtIndex);
      const id = setTimeout(() => setNewlyPurchasedTile((cur) => (cur === boughtIndex ? null : cur)), 900);
      return () => clearTimeout(id);
    }
  }, [view.properties]);

  // 60 FPS rAF loop driving GPU transforms directly without React re-renders.
  useEffect(() => {
    let raf = 0;

    const frame = (now: number): void => {
      const centers = tileCentersRef.current;
      if (centers.length === BOARD_SIZE) {
        const waitingForDice = diceRollingRef.current || now < diceHoldUntilRef.current;
        // Compute resting slots per tile for non-overlapping formation.
        const byTile = new Map<number, string[]>();
        for (const team of activeTeams) {
          const m = motionRef.current[team.id];
          const tile = m ? (m.hop ? m.hop.to : m.settledPos) : team.position;
          const list = byTile.get(tile);
          if (list) list.push(team.id);
          else byTile.set(tile, [team.id]);
        }

        for (const team of activeTeams) {
          let m = motionRef.current[team.id];
          if (!m) {
            m = { settledPos: team.position, queue: [], hop: null, stepFromRest: true, nextHopAt: 0 };
            motionRef.current[team.id] = m;
          }

          if (!m.hop && m.queue.length > 0 && !waitingForDice && now >= (m.nextHopAt ?? 0)) {
            const nextTile = m.queue.shift()!;
            const fromRest = m.stepFromRest ?? true;
            m.hop = { from: m.settledPos, to: nextTile, fromRest, start: now, duration: HOP_MS };
            m.stepFromRest = false;
          }

          let x = 0;
          let y = 0;
          let arcY = 0;
          let tiltDeg = 0;
          let shadowScale = 1;
          let shadowOpacity = 0.48;

          if (m.hop) {
            const rawT = Math.min(1, (now - m.hop.start) / m.hop.duration);
            const t = easeInOut(rawT);
            const cFrom = centers[m.hop.from] ?? { x: 0, y: 0, restX: 0, restY: 0, edge: 'corner' as const };
            const cTo = centers[m.hop.to] ?? cFrom;
            const startX = m.hop.fromRest ? cFrom.restX : cFrom.x;
            const startY = m.hop.fromRest ? cFrom.restY : cFrom.y;
            const isFinalHop = m.queue.length === 0;
            const slotGroup = byTile.get(m.hop.to) ?? [team.id];
            const [ox, oy] = isFinalHop
              ? slotOffset(slotGroup.indexOf(team.id), slotGroup.length, cTo.edge, edgePinsInsideRef.current)
              : [0, 0];
            const endX = isFinalHop ? cTo.restX + ox : cTo.x;
            const endY = isFinalHop ? cTo.restY + oy : cTo.y;

            x = startX + (endX - startX) * t;
            y = startY + (endY - startY) * t;
            const arc = Math.sin(rawT * Math.PI);
            arcY = -arc * 15;
            const dx = endX - startX;
            tiltDeg = arc * (dx >= 0 ? 8 : -8);
            shadowScale = 1 - arc * 0.3;
            shadowOpacity = 0.48 - arc * 0.24;

            if (rawT >= 1) {
              m.settledPos = m.hop.to;
              m.hop = null;
              if (m.queue.length > 0) {
                playTokenStep();
                m.nextHopAt = now + STEP_PAUSE_MS;
              } else {
                playTokenLand();
                m.stepFromRest = true;
                m.nextHopAt = 0;
                const landed = m.settledPos;
                landHoldUntilRef.current = now + LAND_HOLD_MS;
                setActiveMovingTiles((prev) =>
                  prev[team.id] === landed ? prev : { ...prev, [team.id]: landed },
                );
                setLandedTile(landed);
                setTimeout(() => setLandedTile((cur) => (cur === landed ? null : cur)), LAND_HIGHLIGHT_MS);
              }
            }
          } else {
            const c = centers[m.settledPos] ?? { x: 0, y: 0, restX: 0, restY: 0, edge: 'corner' as const };
            const slotGroup = byTile.get(m.settledPos) ?? [team.id];
            const [ox, oy] = slotOffset(slotGroup.indexOf(team.id), slotGroup.length, c.edge, edgePinsInsideRef.current);
            if (!m.stepFromRest && m.queue.length > 0) {
              x = c.x;
              y = c.y;
            } else {
              x = c.restX + ox;
              y = c.restY + oy;
            }
          }

          const pieceEl = pieceRefs.current[team.id];
          if (pieceEl) {
            pieceEl.style.transform = `translate3d(${x.toFixed(1)}px, ${(y + arcY).toFixed(1)}px, 0) translate(-50%, -50%) rotate(${tiltDeg.toFixed(1)}deg)`;
            const settledEdge = !m.hop && m.queue.length === 0 && edgePinsInsideRef.current ? (centers[m.settledPos]?.edge ?? 'corner') : 'corner';
            const nextAttr = settledEdge === 'corner' ? '' : settledEdge;
            if (pieceEl.dataset.pointer !== nextAttr) {
              if (nextAttr) pieceEl.dataset.pointer = nextAttr;
              else delete pieceEl.dataset.pointer;
            }
          }
          const shadowEl = shadowRefs.current[team.id];
          if (shadowEl) {
            shadowEl.style.transform = `translate3d(${x.toFixed(1)}px, ${(y + 10).toFixed(1)}px, 0) translate(-50%, -50%) scale(${shadowScale.toFixed(2)})`;
            shadowEl.style.opacity = shadowOpacity.toFixed(2);
          }
        }
        const anyMoving =
          activeTeams.some((t) => {
            const m = motionRef.current[t.id];
            return Boolean(m && (m.hop !== null || m.queue.length > 0));
          }) ||
          now < landHoldUntilRef.current ||
          now < diceHoldUntilRef.current;
        if (anyMoving !== wasMovingRef.current) {
          wasMovingRef.current = anyMoving;
          onMovingChangeRef.current?.(anyMoving);
        }
      }
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [activeTeams]);

  // Also sync immediately when reduced-motion snaps tokens directly without hopping.
  useEffect(() => {
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const hydrating = Date.now() - mountedAtRef.current < 350;
    if (reduced || hydrating) {
      setActiveMovingTiles(Object.fromEntries(activeTeams.map((t) => [t.id, t.position])));
    } else {
      // Ensure newly joined teams appear in the map without spoiling in-flight destination tiles.
      setActiveMovingTiles((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const t of activeTeams) {
          if (next[t.id] === undefined) {
            next[t.id] = motionRef.current[t.id]?.settledPos ?? t.position;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }
  }, [posKey, activeTeams.length]);

  // Never spoil the destination tile highlight while the dice are still rolling or the token is moving.
  const activeTurnMotion = view.turn?.teamId ? motionRef.current[view.turn.teamId] : undefined;
  const activeTurnInFlight =
    diceRolling ||
    performance.now() < diceHoldUntilRef.current ||
    Boolean(activeTurnMotion && (activeTurnMotion.hop !== null || activeTurnMotion.queue.length > 0));

  const { byId, fullSides } = useMemo(() => {
    const idMap = new Map(view.teams.map((t) => [t.id, t]));
    const sideOwners = new Map<string, Set<string>>();
    for (const tile of BOARD) {
      if (tile.kind !== 'component') continue;
      const ownerId = view.properties[tile.index]?.ownerId ?? '__none__';
      const set = sideOwners.get(tile.side);
      if (set) set.add(ownerId);
      else sideOwners.set(tile.side, new Set([ownerId]));
    }
    const full = new Set<string>();
    for (const [side, owners] of sideOwners) {
      if (owners.size === 1 && !owners.has('__none__')) full.add(side);
    }
    return { byId: idMap, fullSides: full };
  }, [view.teams, view.properties]);

  return (
    <div className="board-wrap">
      <div className="board" ref={boardRef}>
        {BOARD.map((tile) => (
          <TileCell
            key={tile.index}
            refCallback={(el) => {
              tileRefs.current[tile.index] = el;
            }}
            tile={tile}
            view={view}
            hasActiveToken={Boolean(view.turn?.teamId && activeMovingTiles[view.turn.teamId] === tile.index)}
            byIndex={byId}
            fullSide={tile.kind === 'component' && fullSides.has(tile.side)}
            justLanded={landedTile === tile.index}
            justPurchased={newlyPurchasedTile === tile.index}
            inAuction={view.auction?.index === tile.index}
            inFocus={!activeTurnInFlight && view.turn?.resolveIndex === tile.index}
            isLocated={locatedTileIndex === tile.index}
            locatedColour={locatedColour}
            onSelect={onSelectTile}
          />
        ))}
        <div className={`board-centre${edgePinsInside ? ' pins-inside-rim' : ''}`}>{children}</div>
        <div className="board-tokens-layer" aria-hidden="true">
          {activeTeams.map((team) => (
            <div key={team.id}>
              <div
                ref={(el) => {
                  shadowRefs.current[team.id] = el;
                }}
                className="piece-shadow"
              />
              <div
                ref={(el) => {
                  pieceRefs.current[team.id] = el;
                }}
                className={`board-piece${view.turn?.teamId === team.id ? ' active-turn' : ''}${highlightedTeamId === team.id ? ' located' : ''}`}
                style={{ '--piece-color': teamColour(team.order, team.id, team.colour) } as React.CSSProperties}
                title={team.name}
              >
                <svg className="piece-pin-svg" viewBox="0 0 36 44" aria-hidden="true">
                  <defs>
                    <radialGradient id={`pin-gloss-${team.id}`} cx="36%" cy="28%" r="65%">
                      <stop offset="0%" stopColor="rgba(255,255,255,0.52)" />
                      <stop offset="48%" stopColor="rgba(255,255,255,0)" />
                      <stop offset="100%" stopColor="rgba(0,0,0,0.34)" />
                    </radialGradient>
                  </defs>
                  <path
                    className="pin-body"
                    d="M18 2 C27.2 2 34 8.8 34 17.5 C34 26.2 25.4 33.8 18 41.5 C10.6 33.8 2 26.2 2 17.5 C2 8.8 8.8 2 18 2 Z"
                    style={{ fill: teamColour(team.order, team.id, team.colour) }}
                  />
                  <path
                    className="pin-gloss"
                    d="M18 2 C27.2 2 34 8.8 34 17.5 C34 26.2 25.4 33.8 18 41.5 C10.6 33.8 2 26.2 2 17.5 C2 8.8 8.8 2 18 2 Z"
                    fill={`url(#pin-gloss-${team.id})`}
                  />
                </svg>
                {highlightedTeamId === team.id && <span className="piece-locate-ring" aria-hidden="true" />}
                <span className="piece-cap">{teamInitials(team.name)}</span>
              </div>
            </div>
          ))}
        </div>
        {selectedTile !== null && onCloseTile && (() => {
          const anchor = computePopoverAnchor(
            selectedTile,
            tileRefs.current[selectedTile] ?? null,
            boardRef.current,
            tileRefs.current[0] ?? null,
            tileRefs.current[20] ?? null,
          );
          return anchor ? (
            <TileCard view={view} index={selectedTile} anchor={anchor} onClose={onCloseTile} />
          ) : null;
        })()}
      </div>
    </div>
  );
});

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function computePopoverAnchor(
  index: number,
  tileEl: HTMLButtonElement | null,
  boardEl: HTMLDivElement | null,
  topLeftCorner: HTMLButtonElement | null,
  bottomRightCorner: HTMLButtonElement | null,
): TilePopoverAnchor | null {
  if (!tileEl || !boardEl) return null;
  const bw = boardEl.clientWidth;
  const bh = boardEl.clientHeight;
  const pad = 10;
  // Measure the exact inner perimeter inside the four rows of board tiles.
  const innerLeft = topLeftCorner ? topLeftCorner.offsetLeft + topLeftCorner.offsetWidth + pad : pad;
  const innerTop = topLeftCorner ? topLeftCorner.offsetTop + topLeftCorner.offsetHeight + pad : pad;
  const innerRight = bottomRightCorner ? bottomRightCorner.offsetLeft - pad : bw - pad;
  const innerBottom = bottomRightCorner ? bottomRightCorner.offsetTop - pad : bh - pad;

  const innerW = Math.max(240, innerRight - innerLeft);
  const innerH = Math.max(260, innerBottom - innerTop);
  const halfCard = Math.min(114, innerW / 2);
  const halfTall = Math.min(165, innerH / 2);
  const maxCardH = Math.max(220, innerBottom - innerTop);

  const cx = tileEl.offsetLeft + tileEl.offsetWidth / 2;
  const cy = tileEl.offsetTop + tileEl.offsetHeight / 2;
  const { row, col } = gridPosition(index);
  const edge = edgeOf(row, col);

  // Corner tiles tuck strictly inside their matching inner corner with a 45° corner caret.
  if (edge === 'corner') {
    if (row === 1 && col === 1) {
      return {
        style: { left: innerLeft + 4, top: innerTop + 4, maxHeight: maxCardH, transform: 'none' },
        caretSide: 'tl',
        caretPos: 0,
      };
    }
    if (row === 1 && col === 11) {
      return {
        style: { left: innerRight - 4, top: innerTop + 4, maxHeight: maxCardH, transform: 'translate(-100%, 0)' },
        caretSide: 'tr',
        caretPos: 0,
      };
    }
    if (row === 11 && col === 11) {
      return {
        style: { left: innerRight - 4, top: innerBottom - 4, maxHeight: maxCardH, transform: 'translate(-100%, -100%)' },
        caretSide: 'br',
        caretPos: 0,
      };
    }
    return {
      style: { left: innerLeft + 4, top: innerBottom - 4, maxHeight: maxCardH, transform: 'translate(0, -100%)' },
      caretSide: 'bl',
      caretPos: 0,
    };
  }

  if (row === 1) {
    const x = clamp(cx, innerLeft + halfCard, innerRight - halfCard);
    return {
      style: { left: x, top: innerTop, maxHeight: maxCardH, transform: 'translate(-50%, 0)' },
      caretSide: 'top',
      caretPos: clamp(cx - x, -(halfCard - 24), halfCard - 24),
    };
  }
  if (row === 11) {
    const x = clamp(cx, innerLeft + halfCard, innerRight - halfCard);
    return {
      style: { left: x, top: innerBottom, maxHeight: maxCardH, transform: 'translate(-50%, -100%)' },
      caretSide: 'bottom',
      caretPos: clamp(cx - x, -(halfCard - 24), halfCard - 24),
    };
  }
  if (col === 1) {
    // Flush to innerTop/innerBottom near corners so the card sits directly beside its tile.
    if (row === 2) {
      const top = innerTop;
      const caretY = clamp(cy - top, 24, 220);
      return {
        style: { left: innerLeft, top, maxHeight: maxCardH, transform: 'none' },
        caretSide: 'left',
        caretPos: caretY - 9999, // sentinel replaced dynamically by exact offsetTop via data-caret-px
        caretOffsetPx: cy - top,
      };
    }
    if (row === 10) {
      const bottom = innerBottom;
      return {
        style: { left: innerLeft, top: bottom, maxHeight: maxCardH, transform: 'translate(0, -100%)' },
        caretSide: 'left',
        caretPos: 0,
        caretOffsetFromBottomPx: bottom - cy,
      };
    }
    const y = clamp(cy, innerTop + halfTall, innerBottom - halfTall);
    return {
      style: { left: innerLeft, top: y, maxHeight: maxCardH, transform: 'translate(0, -50%)' },
      caretSide: 'left',
      caretPos: 0,
    };
  }
  if (row === 2) {
    const top = innerTop;
    return {
      style: { left: innerRight, top, maxHeight: maxCardH, transform: 'translate(-100%, 0)' },
      caretSide: 'right',
      caretPos: 0,
      caretOffsetPx: cy - top,
    };
  }
  if (row === 10) {
    const bottom = innerBottom;
    return {
      style: { left: innerRight, top: bottom, maxHeight: maxCardH, transform: 'translate(-100%, -100%)' },
      caretSide: 'right',
      caretPos: 0,
      caretOffsetFromBottomPx: bottom - cy,
    };
  }
  const y = clamp(cy, innerTop + halfTall, innerBottom - halfTall);
  return {
    style: { left: innerRight, top: y, maxHeight: maxCardH, transform: 'translate(-100%, -50%)' },
    caretSide: 'right',
    caretPos: 0,
  };
}

interface TileCellProps {
  refCallback: (el: HTMLButtonElement | null) => void;
  tile: Tile;
  view: ClientView;
  hasActiveToken: boolean;
  byIndex: Map<string, ClientView['teams'][number]>;
  fullSide: boolean;
  justLanded: boolean;
  justPurchased: boolean;
  inAuction: boolean;
  inFocus: boolean;
  isLocated?: boolean;
  locatedColour?: string;
  onSelect: (index: number) => void;
}

function edgeOf(row: number, col: number): 'corner' | 'top' | 'right' | 'bottom' | 'left' {
  if ((row === 1 || row === 11) && (col === 1 || col === 11)) return 'corner';
  if (row === 1) return 'top';
  if (col === 11) return 'right';
  if (row === 11) return 'bottom';
  return 'left';
}

function TileCell({
  refCallback,
  tile,
  view,
  hasActiveToken,
  byIndex,
  fullSide,
  justLanded,
  justPurchased,
  inAuction,
  inFocus,
  isLocated = false,
  locatedColour,
  onSelect,
}: TileCellProps): JSX.Element {
  const { row, col } = gridPosition(tile.index);
  const edge = edgeOf(row, col);
  const property = view.properties[tile.index];
  const owner = property?.ownerId ? byIndex.get(property.ownerId) : undefined;
  const isComponent = tile.kind === 'component';

  const classes = ['tile', `edge-${edge}`];
  if (tile.kind === 'corner') classes.push('corner', `corner-${tile.corner}`);
  if (tile.kind === 'mystery') classes.push('mystery');
  if (isComponent) classes.push(`side-${tile.side}`);
  if (isComponent && !owner) classes.push('unowned');
  if (owner) classes.push('owned');
  if (hasActiveToken) classes.push('current-spot');
  if (inFocus) classes.push('in-focus');
  if (inAuction) classes.push('in-auction');
  if (justLanded) classes.push('just-landed');
  if (justPurchased) classes.push('just-purchased');
  if (isLocated) classes.push('team-located');
  if (property?.mortgaged) classes.push('mortgaged');
  if (property?.locked) classes.push('locked');
  // Upgrade mode: the tier a component sits on, readable across the room.
  const upgrades = view.room.settings.upgrades === true;
  const level = upgrades && isComponent ? (property?.level ?? 0) : 0;
  if (level > 0) classes.push('upgraded', `lvl-${level}`);

  const ownerColour = owner ? teamColour(owner.order, owner.id, owner.colour) : undefined;
  const maxHolders = effectiveMaxHolders(view.room.settings);
  const holdersUsed = property?.holdersUsed ?? 0;
  const tradeMaxed = isComponent && holdersUsed >= maxHolders;
  const tileStyle: React.CSSProperties = {
    gridRow: row,
    gridColumn: col,
    ...(ownerColour ? ({ '--owner-color': ownerColour } as React.CSSProperties) : {}),
    ...(isLocated && locatedColour ? ({ '--locate-color': locatedColour } as React.CSSProperties) : {}),
  };

  return (
    <button
      ref={refCallback}
      type="button"
      className={classes.join(' ')}
      style={tileStyle}
      onClick={() => onSelect(tile.index)}
      aria-label={`${tile.name}${
        owner
          ? `, owned by ${owner.name}`
          : isComponent
            ? tradeMaxed
              ? ', off market (holder limit reached)'
              : ', available for purchase'
            : ''
      }${isComponent && holdersUsed > 0 ? `, ${holdersUsed} of ${maxHolders} holders` : ''}${
        level > 0 ? `, upgraded to ${upgradeTierName(level)}` : ''
      }`}
    >
      {isComponent && (
        <span className="outer-strip" aria-hidden="true">
          {owner
            ? property?.mortgaged
              ? `🔒 ${teamInitials(owner.name)}`
              : `${teamInitials(owner.name)} · ${upgrades ? upgradedRent(tile.rent, level) : tile.rent}${
                  level > 0 ? ` ${'\u25B4'.repeat(level)}` : !upgrades && fullSide ? ' × 2' : ''
                }${tradeMaxed ? ' · 🔒' : ''}`
            : inAuction
              ? 'AUCTION'
              : tradeMaxed
                ? 'RETIRED'
                : (
                  <span className="coins-amount">
                    <CoinIcon size={10} />
                    <span>{tile.price}</span>
                  </span>
                )}
        </span>
      )}

      <span className="tile-body">
        {tile.kind === 'corner' ? (
          tile.corner === 'start' ? (
            <>
              <span className="start-wordmark">START</span>
              <CornerLogo corner="start" />
            </>
          ) : (
            <>
              <span className="corner-icon-wrap" aria-hidden="true">
                <CornerLogo corner={tile.corner} />
              </span>
              <span className="name">{tile.name}</span>
            </>
          )
        ) : tile.kind === 'component' ? (
          <>
            <span className="name">{tile.name}</span>
            <span className="emoji" aria-hidden="true">
              <ComponentLogo index={tile.index} size={42} />
            </span>
          </>
        ) : (
          <>
            <span className={`name mystery-title mystery-${tile.mystery}`}>{tile.name}</span>
            {MysteryLogo({ mystery: tile.mystery }) ? (
              <span className="mystery-icon-wrap" aria-hidden="true">
                <MysteryLogo mystery={tile.mystery} />
              </span>
            ) : (
              <span className="emoji" aria-hidden="true">{tile.emoji}</span>
            )}
          </>
        )}
      </span>
    </button>
  );
}

function subtitle(tile: Tile): string {
  if (tile.kind === 'corner') {
    switch (tile.corner) {
      case 'start': return `Collect ${PASS_START_BONUS} cr`;
      case 'debug_jail': return 'Fix a bug or pay 100';
      case 'hackathon': return 'All teams play';
      case 'tax_audit': return 'Pay 100 cr';
      default: return '';
    }
  }
  if (tile.kind === 'mystery') {
    switch (tile.mystery) {
      case 'chance': return 'Gain or lose';
      case 'treasure': return 'Free power card';
      case 'mystery_box': return 'Pay 50 to open';
      case 'hacker_attack': return 'Answer or pay 100';
      case 'server_glitch': return 'Random jump';
      case 'secret_mission': return 'Hidden goal';
      default: return '';
    }
  }
  return '';
}

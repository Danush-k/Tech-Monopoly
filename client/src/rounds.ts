import type { ClientView } from './useGame.js';

/** "round 2 of 3" in a capped room, otherwise "round 14 · 23 min left" on the play clock. */
export function roundLabel(round: number, view: ClientView, now: number): string {
  const cap = view.room.settings.maxRounds;
  if (cap) return `round ${round} of ${cap}`;
  const by = view.room.lastRoundBy;
  if (by === null) return `round ${round}`;
  const minutes = Math.ceil((by - now) / 60_000);
  return minutes > 0 ? `round ${round} · ${minutes} min left` : `round ${round} · final round`;
}

export function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

import { BOARD, gridPosition, type Tile } from '@tm/shared';
import type { ClientView } from '../useGame.js';

const TEAM_COLOURS = ['#6cc8f0', '#f2b441', '#7fd99a', '#f59a72', '#c9a7f0', '#f08ca0'];

export function teamColour(order: number): string {
  return TEAM_COLOURS[order % TEAM_COLOURS.length] ?? '#6cc8f0';
}

function stars(weight: number): string {
  return '★'.repeat(weight);
}

interface BoardProps {
  view: ClientView;
  onSelectTile: (index: number) => void;
  children: React.ReactNode;
}

export function Board({ view, onSelectTile, children }: BoardProps): JSX.Element {
  const byIndex = new Map(view.teams.map((t) => [t.id, t]));

  return (
    <div className="board-wrap">
      <div className="board">
        {BOARD.map((tile) => (
          <TileCell
            key={tile.index}
            tile={tile}
            view={view}
            teams={view.teams.filter((t) => t.position === tile.index && t.status !== 'removed')}
            byIndex={byIndex}
            onSelect={onSelectTile}
          />
        ))}
        <div className="board-centre">{children}</div>
      </div>
    </div>
  );
}

interface TileCellProps {
  tile: Tile;
  view: ClientView;
  teams: ClientView['teams'];
  byIndex: Map<string, ClientView['teams'][number]>;
  onSelect: (index: number) => void;
}

function TileCell({ tile, view, teams, byIndex, onSelect }: TileCellProps): JSX.Element {
  const { row, col } = gridPosition(tile.index);
  const property = view.properties[tile.index];
  const owner = property?.ownerId ? byIndex.get(property.ownerId) : undefined;
  const isComponent = tile.kind === 'component';

  const classes = ['tile'];
  if (tile.kind === 'corner') classes.push('corner');
  if (isComponent) classes.push('has-band');
  if (property?.mortgaged) classes.push('mortgaged');
  if (property?.locked) classes.push('locked');

  return (
    <button
      type="button"
      className={classes.join(' ')}
      style={{ gridRow: row, gridColumn: col }}
      onClick={() => onSelect(tile.index)}
      aria-label={`${tile.name}${owner ? `, owned by ${owner.name}` : ''}`}
    >
      {isComponent && (
        <span className={`band ${tile.side}`}>
          {tile.side} {stars(tile.weight)}
        </span>
      )}
      <span className="emoji" aria-hidden="true">
        {tile.emoji}
      </span>
      <span className="name">{tile.name}</span>
      {isComponent ? (
        <span className="price">
          {tile.price} &middot; rent {tile.rent}
        </span>
      ) : (
        <span className="price">{subtitle(tile)}</span>
      )}
      {owner && <span className="owner-dot">{owner.name.slice(0, 2).toUpperCase()}</span>}
      {teams.length > 0 && (
        <span className="tokens">
          {teams.map((t) => (
            <span key={t.id} className="token" style={{ background: teamColour(t.order) }} title={t.name}>
              {t.name.slice(0, 1).toUpperCase()}
            </span>
          ))}
        </span>
      )}
    </button>
  );
}

function subtitle(tile: Tile): string {
  if (tile.kind === 'corner') {
    switch (tile.corner) {
      case 'start': return 'Collect 200 cr';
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
      case 'black_market': return 'Card for 100';
      case 'client_twist': return 'New need +10';
      case 'hacker_attack': return 'Answer or pay 100';
      case 'server_glitch': return 'Random jump';
      case 'secret_mission': return 'Hidden goal';
      default: return '';
    }
  }
  return '';
}

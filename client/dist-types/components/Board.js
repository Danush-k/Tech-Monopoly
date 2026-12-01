import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { BOARD, gridPosition } from '@tm/shared';
const TEAM_COLOURS = ['#6cc8f0', '#f2b441', '#7fd99a', '#f59a72', '#c9a7f0', '#f08ca0'];
export function teamColour(order) {
    return TEAM_COLOURS[order % TEAM_COLOURS.length] ?? '#6cc8f0';
}
function stars(weight) {
    return '★'.repeat(weight);
}
export function Board({ view, onSelectTile, children }) {
    const byIndex = new Map(view.teams.map((t) => [t.id, t]));
    return (_jsx("div", { className: "board-wrap", children: _jsxs("div", { className: "board", children: [BOARD.map((tile) => (_jsx(TileCell, { tile: tile, view: view, teams: view.teams.filter((t) => t.position === tile.index && t.status !== 'removed'), byIndex: byIndex, onSelect: onSelectTile }, tile.index))), _jsx("div", { className: "board-centre", children: children })] }) }));
}
function TileCell({ tile, view, teams, byIndex, onSelect }) {
    const { row, col } = gridPosition(tile.index);
    const property = view.properties[tile.index];
    const owner = property?.ownerId ? byIndex.get(property.ownerId) : undefined;
    const isComponent = tile.kind === 'component';
    const classes = ['tile'];
    if (tile.kind === 'corner')
        classes.push('corner');
    if (isComponent)
        classes.push('has-band');
    if (property?.mortgaged)
        classes.push('mortgaged');
    if (property?.locked)
        classes.push('locked');
    return (_jsxs("button", { type: "button", className: classes.join(' '), style: { gridRow: row, gridColumn: col }, onClick: () => onSelect(tile.index), "aria-label": `${tile.name}${owner ? `, owned by ${owner.name}` : ''}`, children: [isComponent && (_jsxs("span", { className: `band ${tile.side}`, children: [tile.side, " ", stars(tile.weight)] })), _jsx("span", { className: "emoji", "aria-hidden": "true", children: tile.emoji }), _jsx("span", { className: "name", children: tile.name }), isComponent ? (_jsxs("span", { className: "price", children: [tile.price, " \u00B7 rent ", tile.rent] })) : (_jsx("span", { className: "price", children: subtitle(tile) })), owner && _jsx("span", { className: "owner-dot", children: owner.name.slice(0, 2).toUpperCase() }), teams.length > 0 && (_jsx("span", { className: "tokens", children: teams.map((t) => (_jsx("span", { className: "token", style: { background: teamColour(t.order) }, title: t.name, children: t.name.slice(0, 1).toUpperCase() }, t.id))) }))] }));
}
function subtitle(tile) {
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
//# sourceMappingURL=Board.js.map
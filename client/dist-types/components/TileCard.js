import { jsxs as _jsxs, jsx as _jsx, Fragment as _Fragment } from "react/jsx-runtime";
import { componentAt, licencePrice, tileAt } from '@tm/shared';
import { send } from '../socket.js';
import { nameOf } from './Panels.js';
/** The detail card shown when a tile is clicked. */
export function TileCard({ view, index, onClose, }) {
    const tile = tileAt(index);
    const component = componentAt(index);
    const property = view.properties[index];
    const me = view.me;
    const haveBuildRight = property?.ownerId === me?.id || view.licences.some((l) => l.teamId === me?.id && l.index === index);
    const canBuyLicence = component !== null &&
        me !== null &&
        view.turn?.teamId === me?.id &&
        view.turn?.phase === 'TURN_END' &&
        !haveBuildRight &&
        !view.debts[me.id];
    return (_jsx("div", { className: "backdrop", onClick: onClose, children: _jsxs("div", { className: "modal", onClick: (event) => event.stopPropagation(), children: [_jsxs("div", { className: "row", children: [_jsxs("h3", { style: { margin: 0 }, children: [tile.emoji, " ", tile.name] }), _jsx("button", { type: "button", onClick: onClose, children: "Close" })] }), component ? (_jsxs(_Fragment, { children: [_jsxs("p", { className: "muted", children: [component.side, " \u00B7 weight ", component.weight, " \u00B7 price ", component.price, " cr \u00B7 rent ", component.rent, " cr"] }), _jsxs("p", { children: [_jsx("strong", { children: "Pass test:" }), " ", component.passTest] }), _jsxs("p", { className: "muted", children: ["Owner: ", property?.ownerId ? nameOf(view, property.ownerId) : 'nobody yet', property?.mortgaged ? ' (mortgaged)' : ''] }), _jsxs("p", { className: "muted", children: ["Market multiplier on ", component.side, ": ", view.market[component.side] ?? 1, "x"] }), canBuyLicence && (_jsxs("button", { type: "button", className: "primary full", onClick: () => {
                                void send({ type: 'BUY_LICENCE', teamId: me.id, index });
                                onClose();
                            }, children: ["Buy a bank licence for ", licencePrice(component.price), " cr"] })), haveBuildRight && _jsx("p", { className: "muted", children: "You may build this component." })] })) : (_jsx("p", { className: "muted", children: describeTile(tile.kind === 'corner' ? tile.corner : tile.kind === 'mystery' ? tile.mystery : '') }))] }) }));
}
function describeTile(kind) {
    switch (kind) {
        case 'start': return 'Pass or land here by dice movement and collect 200 credits.';
        case 'debug_jail': return 'Answer a bug question. Wrong costs 100 credits. A Jail Pass skips it. Nobody is ever held here.';
        case 'hackathon': return 'Every team in the room gets the same task for two minutes. The first correct answer wins 200 credits.';
        case 'tax_audit': return 'Pay 100 credits.';
        case 'chance': return 'Draw from a deck of eight: credits in, credits out, or a bug bounty worth 150.';
        case 'treasure': return 'One random power card, free.';
        case 'mystery_box': return 'Pay 50 credits to open. Often nothing, sometimes credits or a card.';
        case 'black_market': return 'Pay 100 credits for one power card, hidden until you buy it.';
        case 'client_twist': return 'A new app requirement. A judge verifying it is worth 10 marks. Two per team at most.';
        case 'hacker_attack': return 'A security question. Wrong costs 100 credits.';
        case 'server_glitch': return 'Jump to a random tile and resolve it. No Start bonus on the way.';
        case 'secret_mission': return 'One hidden goal per team, worth 10 marks if it is true when PLAY ends.';
        default: return '';
    }
}
//# sourceMappingURL=TileCard.js.map
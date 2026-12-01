import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useRef } from 'react';
import { componentAt, licencePrice, tileAt } from '@tm/shared';
import { send } from '../socket.js';
import { ComponentLogo } from './ComponentLogo.js';
import { nameOf } from './Panels.js';
/** The anchored property info popover shown when a tile is clicked. */
export function TileCard({ view, index, anchor, onClose, }) {
    const cardRef = useRef(null);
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
    useEffect(() => {
        const onPointerDown = (event) => {
            const target = event.target;
            if (!target)
                return;
            if (cardRef.current?.contains(target))
                return;
            if (target.closest('.tile'))
                return;
            onClose();
        };
        document.addEventListener('pointerdown', onPointerDown);
        return () => document.removeEventListener('pointerdown', onPointerDown);
    }, [onClose]);
    const marketMult = component ? (view.market[component.side] ?? 1) : 1;
    const ownerTeam = property?.ownerId ? view.teams.find((t) => t.id === property.ownerId) : undefined;
    const caretStyle = anchor.caretSide === 'top' || anchor.caretSide === 'bottom'
        ? { left: `calc(50% + ${anchor.caretPos}px)` }
        : { top: `calc(50% + ${anchor.caretPos}px)` };
    return (_jsxs("div", { ref: cardRef, className: `tile-popover caret-${anchor.caretSide}`, style: anchor.style, role: "dialog", "aria-label": `${tile.name} details`, children: [_jsx("span", { className: "tile-popover-caret", style: caretStyle, "aria-hidden": "true" }), _jsxs("div", { className: "tile-popover-head", children: [_jsx("div", { className: `tile-popover-icon${component ? ` side-${component.side}` : ''}`, "aria-hidden": "true", children: component ? _jsx(ComponentLogo, { index: component.index, size: 24 }) : tile.emoji }), _jsx("h3", { children: tile.name }), component && (_jsxs("div", { className: "row", style: { justifyContent: 'center', gap: 6, marginTop: 4 }, children: [_jsx("span", { className: `pill pill-${component.side}`, children: component.side }), _jsx("span", { className: `pill ${ownerTeam ? '' : 'avail-pill'}`, children: ownerTeam
                                    ? property?.mortgaged
                                        ? `${nameOf(view, ownerTeam.id)} (Mortgaged)`
                                        : `Owned · ${nameOf(view, ownerTeam.id)}`
                                    : 'AVAILABLE' })] }))] }), component ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "tile-popover-table", children: [_jsxs("div", { className: "tile-popover-th", children: [_jsx("span", { children: "when" }), _jsx("span", { children: "get" })] }), _jsxs("div", { className: "tile-popover-tr", children: [_jsx("span", { children: "Base rent" }), _jsxs("strong", { children: [component.rent, " cr"] })] }), _jsxs("div", { className: "tile-popover-tr", children: [_jsxs("span", { children: ["Full ", component.side, " side"] }), _jsxs("strong", { children: [component.rent * 2, " cr"] })] }), _jsxs("div", { className: "tile-popover-tr", children: [_jsxs("span", { children: ["Market (", marketMult, "x)"] }), _jsxs("strong", { children: [Math.round(component.rent * marketMult), " cr"] })] }), _jsxs("div", { className: "tile-popover-tr", children: [_jsx("span", { children: "Build weight" }), _jsx("strong", { children: '★'.repeat(component.weight) })] })] }), _jsxs("div", { className: "tile-popover-price", children: [_jsx("span", { className: "muted", children: "Price" }), _jsxs("strong", { children: [component.price, " cr"] })] }), _jsxs("p", { className: "tile-popover-test", children: [_jsx("strong", { children: "Pass test:" }), " ", component.passTest] }), canBuyLicence && (_jsxs("button", { type: "button", className: "primary full", style: { marginTop: 10 }, onClick: () => {
                            void send({ type: 'BUY_LICENCE', teamId: me.id, index });
                            onClose();
                        }, children: ["Buy bank licence \u00B7 ", licencePrice(component.price), " cr"] })), haveBuildRight && (_jsx("p", { className: "muted", style: { textAlign: 'center', margin: '8px 0 0' }, children: "You may build this component." }))] })) : (_jsx("p", { className: "muted", style: { textAlign: 'center', margin: '6px 0 0', lineHeight: 1.5 }, children: describeTile(tile.kind === 'corner' ? tile.corner : tile.kind === 'mystery' ? tile.mystery : '') }))] }));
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
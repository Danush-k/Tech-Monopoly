import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMemo, useState } from 'react';
import { TRADE_NOTE_MAX_LENGTH, componentAt } from '@tm/shared';
import { send } from '../socket.js';
import { cardLabel, nameOf } from './Panels.js';
const empty = () => ({ cash: 0, components: [], cards: [] });
export function TradeComposer({ view, threadId, onClose, }) {
    const me = view.me;
    const others = view.teams.filter((t) => t.id !== me?.id && t.status !== 'removed');
    const existing = threadId ? view.trades.find((t) => t.id === threadId) : undefined;
    const [partner, setPartner] = useState(existing ? counterpartOf(existing, me?.id) : (others[0]?.id ?? ''));
    const [mine, setMine] = useState(empty());
    const [theirs, setTheirs] = useState(empty());
    const [note, setNote] = useState('');
    const [error, setError] = useState(null);
    const myCash = view.teams.find((t) => t.id === me?.id)?.cash ?? 0;
    const theirCash = view.teams.find((t) => t.id === partner)?.cash ?? 0;
    const myComponents = useMemo(() => Object.values(view.properties).filter((p) => p.ownerId === me?.id && !p.mortgaged && !p.locked), [view.properties, me?.id]);
    const theirComponents = useMemo(() => Object.values(view.properties).filter((p) => p.ownerId === partner && !p.mortgaged && !p.locked), [view.properties, partner]);
    if (!me)
        return null;
    const submit = async () => {
        const ack = await send({
            type: 'SEND_TRADE',
            teamId: me.id,
            toTeamId: partner,
            from: mine,
            to: theirs,
            note,
        });
        if (ack.ok)
            onClose();
        else
            setError(ack.error?.message ?? 'The server refused that offer');
    };
    return (_jsx("div", { className: "backdrop", children: _jsxs("div", { className: "modal", style: { width: 'min(760px, 100%)' }, children: [_jsxs("div", { className: "row", children: [_jsx("h3", { style: { margin: 0 }, children: "Create a trade" }), _jsx("button", { type: "button", onClick: onClose, children: "Close" })] }), _jsx("label", { className: "muted", htmlFor: "trade-partner", children: "Trade with" }), _jsx("select", { id: "trade-partner", value: partner, onChange: (event) => setPartner(event.target.value), children: others.map((team) => (_jsx("option", { value: team.id, children: team.name }, team.id))) }), _jsxs("div", { className: "trade-columns", children: [_jsx(SideEditor, { title: "You give", side: mine, setSide: setMine, maxCash: myCash, components: myComponents.map((p) => p.index), cards: me.cards, disableCash: theirs.cash > 0 }), _jsx(SideEditor, { title: `${nameOf(view, partner)} gives`, side: theirs, setSide: setTheirs, maxCash: theirCash, components: theirComponents.map((p) => p.index), cards: [], disableCash: mine.cash > 0 })] }), _jsx("label", { className: "muted", htmlFor: "trade-note", style: { marginTop: 10, display: 'block' }, children: "Note (optional)" }), _jsx("input", { id: "trade-note", value: note, maxLength: TRADE_NOTE_MAX_LENGTH, onChange: (event) => setNote(event.target.value) }), error && _jsx("p", { style: { color: 'var(--danger)' }, children: error }), _jsx("p", { className: "muted", children: "Each side must give something, cash may sit on one side only, and the larger side may not be worth more than 1.5 times the smaller. A power card counts as 100 cr." }), _jsx("button", { type: "button", className: "primary full", onClick: () => void submit(), children: "Send trade" })] }) }));
}
function counterpartOf(trade, myId) {
    return trade.fromTeamId === myId ? trade.toTeamId : trade.fromTeamId;
}
function SideEditor({ title, side, setSide, maxCash, components, cards, disableCash, }) {
    const toggle = (index) => {
        setSide({
            ...side,
            components: side.components.includes(index)
                ? side.components.filter((i) => i !== index)
                : [...side.components, index],
        });
    };
    const toggleCard = (card) => {
        setSide({
            ...side,
            cards: side.cards.includes(card) ? side.cards.filter((c) => c !== card) : [...side.cards, card],
        });
    };
    return (_jsxs("div", { className: "trade-col", children: [_jsx("h4", { style: { margin: '0 0 8px' }, children: title }), _jsxs("label", { className: "muted", children: ["Cash: ", side.cash, " cr"] }), _jsx("input", { type: "range", min: 0, max: maxCash, step: 10, value: side.cash, disabled: disableCash, onChange: (event) => setSide({ ...side, cash: Number(event.target.value) }) }), disableCash && _jsx("p", { className: "muted", children: "Cash is already on the other side." }), _jsx("p", { className: "muted", style: { margin: '8px 0 4px' }, children: "Components" }), _jsxs("div", { className: "checklist", children: [components.length === 0 && _jsx("span", { className: "muted", children: "None available" }), components.map((index) => (_jsxs("label", { children: [_jsx("input", { type: "checkbox", checked: side.components.includes(index), onChange: () => toggle(index) }), componentAt(index)?.name, " (", componentAt(index)?.price, " cr)"] }, index)))] }), _jsx("p", { className: "muted", style: { margin: '8px 0 4px' }, children: "Power cards" }), _jsxs("div", { className: "checklist", children: [cards.length === 0 && _jsx("span", { className: "muted", children: "None shown" }), cards.map((card, i) => (_jsxs("label", { children: [_jsx("input", { type: "checkbox", checked: side.cards.includes(card), onChange: () => toggleCard(card) }), cardLabel(card), " (100 cr)"] }, `${card}-${i}`)))] })] }));
}
export function TradeInbox({ view, onClose }) {
    const me = view.me;
    if (!me)
        return null;
    const live = view.trades.filter((t) => t.status === 'open' || t.status === 'countered');
    return (_jsx("div", { className: "backdrop", children: _jsxs("div", { className: "modal", style: { width: 'min(680px, 100%)' }, children: [_jsxs("div", { className: "row", children: [_jsx("h3", { style: { margin: 0 }, children: "Open trades" }), _jsx("button", { type: "button", onClick: onClose, children: "Close" })] }), live.length === 0 && _jsx("p", { className: "muted", children: "Nothing on the table." }), live.map((trade) => {
                    const iRespond = (trade.status === 'open' && trade.toTeamId === me.id) ||
                        (trade.status === 'countered' && trade.fromTeamId === me.id);
                    return (_jsxs("div", { className: "trade-col", style: { marginTop: 10 }, children: [_jsxs("div", { className: "row", children: [_jsxs("strong", { children: [nameOf(view, trade.fromTeamId), " \u2192", ' ', trade.toTeamId === 'ALL' ? 'everyone' : nameOf(view, trade.toTeamId)] }), _jsx("span", { className: "tag", children: trade.status })] }), _jsxs("p", { className: "muted", children: [describe(trade.from), " for ", describe(trade.to)] }), trade.note && _jsxs("p", { className: "muted", children: ["\u201C", trade.note, "\u201D"] }), _jsxs("div", { className: "row", children: [iRespond && !trade.broadcast && (_jsxs(_Fragment, { children: [_jsx("button", { type: "button", className: "primary", onClick: () => void send({ type: 'ACCEPT_TRADE', teamId: me.id, threadId: trade.id }), children: "Accept" }), _jsx("button", { type: "button", onClick: () => void send({ type: 'REJECT_TRADE', teamId: me.id, threadId: trade.id }), children: "Reject" })] })), trade.broadcast && trade.fromTeamId !== me.id && (_jsxs("button", { type: "button", className: "primary", onClick: () => void send({ type: 'BROADCAST_RESPOND', teamId: me.id, threadId: trade.id, cash: trade.to.cash, accepted: true }), children: ["Offer ", trade.to.cash, " cr"] })), trade.fromTeamId === me.id && (_jsx("button", { type: "button", onClick: () => void send({ type: 'CANCEL_TRADE', teamId: me.id, threadId: trade.id }), children: "Cancel" }))] }), trade.broadcast && trade.fromTeamId === me.id && trade.responses.length > 0 && (_jsx("div", { className: "stack", style: { marginTop: 8 }, children: trade.responses.map((response) => (_jsxs("div", { className: "row", children: [_jsxs("span", { children: [nameOf(view, response.teamId), " offers ", response.cash, " cr"] }), _jsx("button", { type: "button", onClick: () => void send({ type: 'BROADCAST_PICK', teamId: me.id, threadId: trade.id, responderId: response.teamId }), children: "Take it" })] }, response.teamId))) }))] }, trade.id));
                })] }) }));
}
function describe(side) {
    const parts = [];
    if (side.cash > 0)
        parts.push(`${side.cash} cr`);
    for (const index of side.components)
        parts.push(componentAt(index)?.name ?? `tile ${index}`);
    for (const card of side.cards)
        parts.push(cardLabel(card));
    return parts.length > 0 ? parts.join(', ') : 'nothing';
}
//# sourceMappingURL=Trade.js.map
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMemo, useState } from 'react';
import { TRADE_NOTE_MAX_LENGTH, componentAt, valueProblem, } from '@tm/shared';
import { send } from '../socket.js';
import { teamColour, teamInitials } from './Board.js';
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
    const [showNote, setShowNote] = useState(false);
    const [error, setError] = useState(null);
    const myTeam = view.teams.find((t) => t.id === me?.id);
    const theirTeam = view.teams.find((t) => t.id === partner);
    const myCash = myTeam?.cash ?? 0;
    const theirCash = theirTeam?.cash ?? 0;
    const myComponents = useMemo(() => Object.values(view.properties).filter((p) => p.ownerId === me?.id && !p.mortgaged && !p.locked), [view.properties, me?.id]);
    const theirComponents = useMemo(() => Object.values(view.properties).filter((p) => p.ownerId === partner && !p.mortgaged && !p.locked), [view.properties, partner]);
    if (!me)
        return null;
    const liveIssue = valueProblem(mine, theirs);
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
    return (_jsx("div", { className: "backdrop", onClick: onClose, children: _jsxs("div", { className: "modal trade-modal", onClick: (event) => event.stopPropagation(), children: [_jsx("button", { type: "button", className: "trade-close", "aria-label": "Close", onClick: onClose, children: "\u00D7" }), _jsx("h3", { style: { textAlign: 'center', margin: '0 0 18px' }, children: "Create a trade" }), _jsxs("div", { className: "trade-grid", children: [_jsx(SideEditor, { header: _jsxs("div", { className: "trade-player-head", children: [myTeam && (_jsx("span", { className: "team-badge", style: { background: teamColour(myTeam.order, myTeam.id) }, children: teamInitials(myTeam.name) })), _jsx("strong", { children: myTeam?.name ?? me.id })] }), side: mine, setSide: setMine, maxCash: myCash, components: myComponents.map((p) => p.index), cards: me.cards, disableCash: theirs.cash > 0 }), _jsx("div", { className: "trade-divider", "aria-hidden": "true", children: _jsx("span", { children: "\u2194" }) }), _jsx(SideEditor, { header: _jsxs("div", { className: "trade-player-head", children: [theirTeam && (_jsx("span", { className: "team-badge", style: { background: teamColour(theirTeam.order, theirTeam.id) }, children: teamInitials(theirTeam.name) })), _jsx("select", { "aria-label": "Trade partner", className: "trade-partner-select", value: partner, onChange: (event) => {
                                            setPartner(event.target.value);
                                            setTheirs(empty());
                                        }, children: others.map((team) => (_jsx("option", { value: team.id, children: team.name }, team.id))) })] }), side: theirs, setSide: setTheirs, maxCash: theirCash, components: theirComponents.map((p) => p.index), cards: [], disableCash: mine.cash > 0 })] }), showNote && (_jsx("input", { "aria-label": "Trade note", placeholder: "Add a note (optional)", value: note, maxLength: TRADE_NOTE_MAX_LENGTH, onChange: (event) => setNote(event.target.value), style: { marginTop: 12 } })), (error || liveIssue) && (_jsx("p", { className: "muted", style: { textAlign: 'center', color: error ? 'var(--danger)' : 'var(--muted)', margin: '12px 0 0' }, children: error ?? liveIssue })), _jsxs("div", { className: "trade-footer", children: [_jsx("button", { type: "button", className: `trade-note-btn${showNote ? ' active' : ''}`, title: "Add a note", "aria-label": "Toggle trade note", onClick: () => setShowNote((v) => !v), children: "\uD83D\uDCAC" }), _jsx("button", { type: "button", className: "buy-btn cta-btn", disabled: Boolean(liveIssue) || !partner, onClick: () => void submit(), children: "\u2708 Send trade" })] })] }) }));
}
function counterpartOf(trade, myId) {
    return trade.fromTeamId === myId ? trade.toTeamId : trade.fromTeamId;
}
function SideEditor({ header, side, setSide, maxCash, components, cards, disableCash, }) {
    const toggle = (index) => {
        setSide({
            ...side,
            components: side.components.includes(index)
                ? side.components.filter((i) => i !== index)
                : [...side.components, index],
        });
    };
    const toggleCard = (card, checked) => {
        if (checked) {
            const idx = side.cards.indexOf(card);
            if (idx !== -1) {
                const next = [...side.cards];
                next.splice(idx, 1);
                setSide({ ...side, cards: next });
            }
        }
        else {
            setSide({ ...side, cards: [...side.cards, card] });
        }
    };
    return (_jsxs("div", { className: "trade-side", children: [header, _jsx("input", { type: "range", className: "trade-slider", min: 0, max: maxCash, step: 10, value: side.cash, disabled: disableCash, "aria-label": "Cash amount", onChange: (event) => setSide({ ...side, cash: Number(event.target.value) }) }), _jsxs("div", { className: "row muted", style: { fontSize: 11 }, children: [_jsx("span", { children: "0" }), _jsx("span", { children: maxCash })] }), _jsxs("div", { className: "trade-cash-pill", children: [side.cash, " cr"] }), _jsxs("div", { className: "trade-items", children: [components.length === 0 && cards.length === 0 && (_jsx("span", { className: "muted", style: { textAlign: 'center' }, children: "No items available" })), components.map((index) => {
                        const comp = componentAt(index);
                        const selected = side.components.includes(index);
                        return (_jsxs("button", { type: "button", className: `trade-item-pill${selected ? ' selected' : ''}`, onClick: () => toggle(index), children: [_jsxs("span", { children: [comp?.emoji, " ", comp?.name] }), _jsxs("span", { children: [comp?.price, " cr"] })] }, index));
                    }), cards.map((card, i) => {
                        const occurrence = cards.slice(0, i + 1).filter((c) => c === card).length;
                        const selectedCount = side.cards.filter((c) => c === card).length;
                        const isChecked = selectedCount >= occurrence;
                        return (_jsxs("button", { type: "button", className: `trade-item-pill${isChecked ? ' selected' : ''}`, onClick: () => toggleCard(card, isChecked), children: [_jsxs("span", { children: ["\uD83C\uDCCF ", cardLabel(card)] }), _jsx("span", { children: "100 cr" })] }, `${card}-${i}`));
                    })] })] }));
}
export function TradeInbox({ view, onClose }) {
    const me = view.me;
    if (!me)
        return null;
    const live = view.trades.filter((t) => t.status === 'open' || t.status === 'countered');
    return (_jsx("div", { className: "backdrop", onClick: onClose, children: _jsxs("div", { className: "modal", style: { width: 'min(680px, 100%)' }, onClick: (event) => event.stopPropagation(), children: [_jsxs("div", { className: "row", children: [_jsx("h3", { style: { margin: 0 }, children: "Open trades" }), _jsx("button", { type: "button", onClick: onClose, children: "Close" })] }), live.length === 0 && _jsx("p", { className: "muted", children: "Nothing on the table." }), live.map((trade) => {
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
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { componentAt, licencePrice, redeemCost } from '@tm/shared';
import { emit, send } from '../socket.js';
import { teamColour } from './Board.js';
export function LeftPanel({ view, onOpenTrades }) {
    const inviteLink = `${window.location.origin}/?room=${view.room.id}`;
    const [copied, setCopied] = useState(false);
    const [draft, setDraft] = useState('');
    const [chatError, setChatError] = useState(null);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(inviteLink);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        }
        catch {
            setCopied(false);
        }
    };
    const say = async () => {
        const text = draft.trim();
        if (text.length === 0)
            return;
        const reply = await emit('chat', { text });
        if (reply?.ok) {
            setDraft('');
            setChatError(null);
        }
        else {
            setChatError(reply?.error ?? 'Could not send');
        }
    };
    return (_jsxs("div", { className: "scroll", children: [_jsxs("div", { className: "panel", children: [_jsxs("h1", { className: "logo", children: ["Tech ", _jsx("em", { children: "Monopoly" })] }), _jsxs("p", { className: "muted", style: { margin: '4px 0 0' }, children: ["Campus Event Hub \u00B7 ", view.room.name] })] }), _jsxs("div", { className: "panel", children: [_jsx("h2", { children: "Invite teams" }), _jsx("input", { readOnly: true, value: inviteLink, "aria-label": "Invite link" }), _jsx("button", { type: "button", className: "primary full", style: { marginTop: 8 }, onClick: () => void copy(), children: copied ? 'Copied' : 'Copy link' })] }), _jsxs("div", { className: "panel", children: [_jsx("h2", { children: "Chat" }), _jsx("div", { className: "chat-log", children: view.chat.length === 0 ? (_jsx("p", { className: "chat-empty", children: "No messages yet" })) : (view.chat.map((message) => (_jsxs("div", { className: "chat-msg", children: [_jsx("strong", { children: message.authorName }), " ", message.text] }, message.id)))) }), chatError && _jsx("p", { className: "muted", children: chatError }), _jsx("input", { value: draft, maxLength: 200, placeholder: "Type a message", onChange: (event) => setDraft(event.target.value), onKeyDown: (event) => {
                            if (event.key === 'Enter')
                                void say();
                        }, style: { marginTop: 8 } })] }), _jsx("div", { className: "panel", children: _jsx("button", { type: "button", className: "full", onClick: onOpenTrades, children: "Open trades" }) })] }));
}
export function RightPanel({ view, onCreateTrade, onViewTrade, }) {
    const me = view.me;
    const myTeam = me ? view.teams.find((t) => t.id === me.id) : undefined;
    const myProperties = Object.values(view.properties).filter((p) => p.ownerId === me?.id);
    const myLicences = view.licences.filter((l) => l.teamId === me?.id);
    const openTrades = view.trades.filter((t) => t.status === 'open' || t.status === 'countered');
    const canManage = view.turn?.teamId === me?.id && view.turn?.phase === 'TURN_END';
    return (_jsxs("div", { className: "scroll", children: [_jsxs("div", { className: "panel", children: [_jsx("h2", { children: "Teams" }), _jsx("div", { className: "stack", style: { gap: 2 }, children: [...view.teams]
                            .filter((t) => t.status !== 'removed')
                            .sort((a, b) => a.order - b.order)
                            .map((team) => (_jsxs("div", { className: `team-row${view.turn?.teamId === team.id ? ' active' : ''}`, children: [_jsx("span", { className: "team-badge", style: { background: teamColour(team.order) }, children: team.name.slice(0, 1).toUpperCase() }), _jsx("span", { children: team.name }), team.status === 'bankrupt' && _jsx("span", { className: "tag bankrupt", children: "bankrupt" }), view.debts[team.id] && _jsx("span", { className: "tag debt", children: "in debt" }), !team.connected && _jsx("span", { className: "tag", children: "offline" }), _jsxs("span", { className: "cash", children: [team.cash, " cr"] })] }, team.id))) })] }), me && (_jsxs("div", { className: "panel", children: [_jsx("button", { type: "button", className: "danger full", disabled: view.auction?.highestBidderId === me.id, onClick: () => {
                            if (window.confirm('Declare bankruptcy? Everything you own will be mortgaged and your cash set to 0.')) {
                                void send({ type: 'DECLARE_BANKRUPTCY', teamId: me.id });
                            }
                        }, children: "Declare bankruptcy" }), view.auction?.highestBidderId === me.id && (_jsx("p", { className: "muted", children: "You hold the highest bid, so this is disabled." }))] })), _jsxs("div", { className: "panel", children: [_jsxs("div", { className: "row", children: [_jsx("h2", { style: { margin: 0 }, children: "Trades" }), _jsx("button", { type: "button", onClick: onCreateTrade, disabled: !me, children: "+ Create" })] }), openTrades.length === 0 ? (_jsx("p", { className: "muted", children: "No open offers" })) : (openTrades.map((trade) => (_jsxs("div", { className: "row", style: { marginTop: 6 }, children: [_jsxs("span", { className: "muted", children: [nameOf(view, trade.fromTeamId), " \u2192 ", trade.toTeamId === 'ALL' ? 'everyone' : nameOf(view, trade.toTeamId)] }), _jsx("button", { type: "button", onClick: () => onViewTrade(trade.id), children: "View" })] }, trade.id))))] }), me && (_jsxs("div", { className: "panel", children: [_jsxs("h2", { children: ["My properties (", myProperties.length, ")"] }), myProperties.length === 0 && _jsx("p", { className: "muted", children: "None yet" }), myProperties.map((property) => {
                        const component = componentAt(property.index);
                        if (!component)
                            return null;
                        return (_jsxs("div", { className: "row", style: { marginTop: 6 }, children: [_jsxs("span", { children: [component.name, property.mortgaged && _jsx("span", { className: "tag", style: { marginLeft: 6 }, children: "mortgaged" })] }), property.mortgaged ? (_jsxs("button", { type: "button", disabled: !canManage || (myTeam?.cash ?? 0) < redeemCost(component.price), onClick: () => void send({ type: 'REDEEM', teamId: me.id, index: property.index }), children: ["Redeem ", redeemCost(component.price)] })) : (_jsx("button", { type: "button", disabled: (!canManage && !view.debts[me.id]) || property.locked, onClick: () => void send({ type: 'MORTGAGE', teamId: me.id, index: property.index }), children: "Mortgage" }))] }, property.index));
                    })] })), me && (_jsxs("div", { className: "panel", children: [_jsxs("h2", { children: ["My licences (", myLicences.length, ")"] }), myLicences.length === 0 ? (_jsx("p", { className: "muted", children: "None yet" })) : (myLicences.map((licence) => (_jsx("div", { className: "muted", children: componentAt(licence.index)?.name }, licence.index)))), _jsxs("p", { className: "muted", style: { marginTop: 6 }, children: ["A bank licence costs ", licencePrice(150), "\u2013", licencePrice(350), " cr during your turn."] })] })), me && (_jsxs("div", { className: "panel", children: [_jsxs("h2", { children: ["My power cards (", me.cards.length, " of 2)"] }), me.cards.length === 0 ? (_jsx("p", { className: "muted", children: "None yet" })) : (_jsx("div", { className: "stack", children: me.cards.map((card, i) => (_jsxs("div", { className: "row", children: [_jsx("span", { children: cardLabel(card) }), card === 'double_rent' && (_jsx("button", { type: "button", disabled: myTeam?.armedDouble, onClick: () => void send({ type: 'ARM_DOUBLE_RENT', teamId: me.id }), children: "Arm" }))] }, `${card}-${i}`))) })), myTeam?.armedDouble && _jsx("p", { className: "muted", children: "Double Rent is armed for your next rent." })] })), me && me.twists.length > 0 && (_jsxs("div", { className: "panel", children: [_jsx("h2", { children: "Client twists" }), me.twists.map((twist) => (_jsx("p", { className: "muted", children: twist }, twist)))] })), _jsxs("div", { className: "panel", children: [_jsx("h2", { children: "Game settings" }), _jsxs("div", { className: "row", children: [_jsx("span", { className: "muted", children: "Maximum teams" }), _jsx("span", { children: view.room.settings.maxTeams })] }), _jsxs("div", { className: "row", children: [_jsx("span", { className: "muted", children: "Private room" }), _jsx("span", { children: view.room.settings.privateRoom ? 'On' : 'Off' })] }), _jsxs("div", { className: "row", children: [_jsx("span", { className: "muted", children: "Turn limit" }), _jsxs("span", { children: [view.room.settings.turnLimitSeconds, " sec"] })] }), _jsxs("div", { className: "row", children: [_jsx("span", { className: "muted", children: "Starting cash" }), _jsxs("span", { children: [view.room.settings.startingCash, " cr"] })] }), _jsxs("div", { className: "row", children: [_jsx("span", { className: "muted", children: "Market shift" }), _jsx("span", { children: view.marketShifted ? 'Applied' : 'Round 7' })] })] })] }));
}
export function nameOf(view, teamId) {
    return view.teams.find((t) => t.id === teamId)?.name ?? teamId;
}
export function cardLabel(card) {
    switch (card) {
        case 'shield': return 'Shield';
        case 'double_rent': return 'Double Rent';
        case 'jail_pass': return 'Jail Pass';
        case 'hint': return 'Hint';
        case 'reroll': return 'Re-roll';
        default: return card;
    }
}
//# sourceMappingURL=Panels.js.map
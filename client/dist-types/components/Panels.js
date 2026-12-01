import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useRef, useState } from 'react';
import { componentAt, mortgageReceive, redeemCost } from '@tm/shared';
import { emit, send } from '../socket.js';
import { getVolume, isSoundEnabled, setSoundEnabled, setVolume } from '../sound.js';
import { BG_THEMES, applyBgTheme, getSavedBgTheme } from '../themes.js';
import { teamColour, teamInitials } from './Board.js';
import { ComponentLogo } from './ComponentLogo.js';
export function LeftPanel({ view, onOpenTrades }) {
    const inviteLink = `${window.location.origin}/?room=${view.room.id}`;
    const [copied, setCopied] = useState(false);
    const [draft, setDraft] = useState('');
    const [chatError, setChatError] = useState(null);
    const chatRef = useRef(null);
    useEffect(() => {
        if (chatRef.current) {
            chatRef.current.scrollTop = chatRef.current.scrollHeight;
        }
    }, [view.chat.length]);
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
    const openTradeCount = view.trades.filter((t) => t.status === 'open' || t.status === 'countered').length;
    return (_jsxs("div", { className: "scroll left-rail", children: [_jsxs("div", { className: "panel", children: [_jsxs("h1", { className: "logo", children: ["Tech ", _jsx("em", { children: "Monopoly" })] }), _jsxs("p", { className: "muted", style: { margin: '4px 0 0' }, children: ["Campus Event Hub \u00B7 ", view.room.name] })] }), _jsxs("div", { className: "panel", children: [_jsx("h2", { children: "\uD83D\uDD17 Invite teams" }), _jsxs("div", { className: "row", style: { gap: 6 }, children: [_jsx("input", { readOnly: true, value: inviteLink, "aria-label": "Invite link" }), _jsx("button", { type: "button", className: "primary", style: { flexShrink: 0 }, onClick: () => void copy(), children: copied ? 'Copied' : 'Copy link' })] })] }), _jsxs("div", { className: "panel chat-panel", children: [_jsx("h2", { children: "\uD83D\uDCAC Chat" }), _jsx("div", { className: "chat-log", ref: chatRef, children: view.chat.length === 0 ? (_jsx("p", { className: "chat-empty", children: "No messages yet" })) : (view.chat.map((message) => (_jsxs("div", { className: "chat-msg", children: [_jsxs("div", { className: "row", children: [_jsx("strong", { children: message.authorName }), _jsx("span", { className: "muted", style: { fontSize: 10 }, children: new Date(message.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })] }), _jsx("span", { children: message.text })] }, message.id)))) }), chatError && _jsx("p", { className: "muted", children: chatError }), _jsxs("div", { className: "row", style: { marginTop: 8, gap: 6 }, children: [_jsx("input", { value: draft, maxLength: 200, placeholder: "Type a message", onChange: (event) => setDraft(event.target.value), onKeyDown: (event) => {
                                    if (event.key === 'Enter')
                                        void say();
                                } }), _jsx("button", { type: "button", "aria-label": "Send message", style: { flexShrink: 0 }, onClick: () => void say(), children: "\u203A" })] })] }), _jsx("div", { className: "panel", children: _jsxs("button", { type: "button", className: "full", onClick: onOpenTrades, children: ["Open trades", openTradeCount > 0 ? ` (${openTradeCount})` : ''] }) })] }));
}
export function RightPanel({ view, onCreateTrade, onViewTrade, }) {
    const me = view.me;
    const myTeam = me ? view.teams.find((t) => t.id === me.id) : undefined;
    const myProperties = Object.values(view.properties).filter((p) => p.ownerId === me?.id);
    const myLicences = view.licences.filter((l) => l.teamId === me?.id);
    const openTrades = view.trades.filter((t) => t.status === 'open' || t.status === 'countered');
    const canManage = view.turn?.teamId === me?.id && view.turn?.phase === 'TURN_END';
    const [soundOn, setSoundOn] = useState(isSoundEnabled);
    const [volume, setVolumeState] = useState(getVolume);
    const [bgTheme, setBgTheme] = useState(getSavedBgTheme);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [bankruptOpen, setBankruptOpen] = useState(false);
    const ownedCounts = new Map();
    for (const prop of Object.values(view.properties)) {
        if (prop.ownerId) {
            ownedCounts.set(prop.ownerId, (ownedCounts.get(prop.ownerId) ?? 0) + 1);
        }
    }
    const openTradeCount = view.trades.filter((t) => t.status === 'open' || t.status === 'countered').length;
    return (_jsxs("div", { className: "scroll", children: [_jsxs("div", { className: "panel", children: [_jsx("h2", { children: "Teams" }), _jsx("div", { className: "stack", style: { gap: 2 }, children: [...view.teams]
                            .filter((t) => t.status !== 'removed')
                            .sort((a, b) => a.order - b.order)
                            .map((team) => (_jsxs("div", { className: `team-row${view.turn?.teamId === team.id ? ' active' : ''}`, children: [_jsx("span", { className: "team-badge", style: { background: teamColour(team.order, team.id) }, children: teamInitials(team.name) }), _jsx("span", { className: "team-name", children: team.name }), _jsx("span", { className: team.connected ? 'online-dot' : 'offline-dot', title: team.connected ? 'Online' : 'Offline', "aria-label": team.connected ? 'Online' : 'Offline' }), team.status === 'bankrupt' && _jsx("span", { className: "tag bankrupt", children: "bankrupt" }), view.debts[team.id] && _jsx("span", { className: "tag debt", children: "debt" }), _jsxs("span", { className: "team-props-pill", title: "Properties owned", children: [ownedCounts.get(team.id) ?? 0, "p"] }), _jsxs("span", { className: "cash", children: [_jsx(AnimatedCash, { value: team.cash }), " cr"] })] }, team.id))) })] }), me && (_jsxs("div", { className: "bankrupt-bar", children: [view.auction?.highestBidderId === me.id && (_jsx("span", { className: "muted", style: { fontSize: 11 }, children: "Highest bidder" })), _jsxs("button", { type: "button", className: "bankrupt-pill", disabled: view.auction?.highestBidderId === me.id, onClick: () => setBankruptOpen(true), title: view.auction?.highestBidderId === me.id
                            ? 'Disabled while you hold the highest auction bid'
                            : 'Declare bankruptcy', children: [_jsx("svg", { width: "13", height: "13", viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: _jsx("path", { d: "M3 2a.75.75 0 0 1 .75.75V3h8.5a.75.75 0 0 1 .6 1.2L11 6.75l1.85 2.55a.75.75 0 0 1-.6 1.2H3.75v3.75a.75.75 0 0 1-1.5 0V2.75A.75.75 0 0 1 3 2Z" }) }), "Bankrupt"] })] })), me && bankruptOpen && (_jsx("div", { className: "backdrop", onClick: () => setBankruptOpen(false), children: _jsxs("div", { className: "modal bankrupt-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "bankrupt-title", onClick: (e) => e.stopPropagation(), children: [_jsx("button", { type: "button", className: "modal-close-x", "aria-label": "Close", onClick: () => setBankruptOpen(false), children: "\u00D7" }), _jsx("h3", { id: "bankrupt-title", children: "File your bankruptcy" }), _jsxs("p", { children: ["Are you sure you want to bankrupt?", _jsx("br", {}), "You will lose all your money and purchased properties!"] }), _jsx("p", { className: "bankrupt-warn", children: "This cannot be undone." }), _jsxs("div", { className: "bankrupt-actions", children: [_jsx("button", { type: "button", className: "bankrupt-confirm-btn", onClick: () => {
                                        setBankruptOpen(false);
                                        void send({ type: 'DECLARE_BANKRUPTCY', teamId: me.id });
                                    }, children: "Bankrupt" }), _jsx("button", { type: "button", className: "bankrupt-cancel-btn", onClick: () => setBankruptOpen(false), children: "Cancel" })] })] }) })), _jsxs("div", { className: "panel sidebar-section", children: [_jsxs("div", { className: "row", children: [_jsx("h2", { style: { margin: 0 }, children: "Trades" }), _jsx("button", { type: "button", className: "sidebar-create-btn", onClick: onCreateTrade, disabled: !me, children: "+ Create" })] }), openTrades.length === 0 ? (_jsx("p", { className: "muted sidebar-empty", children: "No open trade offers" })) : (_jsx("div", { className: "stack", style: { gap: 6, marginTop: 8 }, children: openTrades.map((trade) => (_jsxs("div", { className: "trade-row", children: [_jsxs("span", { className: "trade-row-label", children: [nameOf(view, trade.fromTeamId), " \u2192 ", trade.toTeamId === 'ALL' ? 'All' : nameOf(view, trade.toTeamId)] }), _jsx("button", { type: "button", className: "compact-btn", onClick: () => onViewTrade(trade.id), children: "View" })] }, trade.id))) }))] }), me && (_jsxs("div", { className: "panel sidebar-section", children: [_jsxs("div", { className: "row", style: { marginBottom: myProperties.length > 0 ? 8 : 2 }, children: [_jsx("h2", { style: { margin: 0 }, children: "My properties" }), _jsx("span", { className: "sidebar-count", children: myProperties.length })] }), myProperties.length === 0 ? (_jsx("p", { className: "muted sidebar-empty", children: "Click any unowned property you land on to buy it." })) : (_jsx("div", { className: "prop-list", children: myProperties.map((property) => {
                            const component = componentAt(property.index);
                            if (!component)
                                return null;
                            const mVal = mortgageReceive(component.price);
                            const rCost = redeemCost(component.price);
                            return (_jsxs("div", { className: `prop-row side-accent-${component.side}${property.mortgaged ? ' is-mortgaged' : ''}`, children: [_jsx("span", { className: "prop-row-icon", "aria-hidden": "true", children: _jsx(ComponentLogo, { index: property.index, size: 20 }) }), _jsxs("div", { className: "prop-row-info", children: [_jsx("span", { className: "prop-row-name", children: component.name }), _jsx("span", { className: "prop-row-meta", children: property.mortgaged ? 'Mortgaged' : `Rent ${component.rent} cr` })] }), property.mortgaged ? (_jsxs("button", { type: "button", className: "prop-action-btn redeem", disabled: !canManage || (myTeam?.cash ?? 0) < rCost, onClick: () => void send({ type: 'REDEEM', teamId: me.id, index: property.index }), title: `Redeem for ${rCost} cr`, children: ["Redeem ", rCost] })) : (_jsxs("button", { type: "button", className: "prop-action-btn", disabled: (!canManage && !view.debts[me.id]) || property.locked, onClick: () => {
                                            if (window.confirm(`Mortgage ${component.name} for ${mVal} cr? Rent is paused until redeemed for ${rCost} cr.`)) {
                                                void send({ type: 'MORTGAGE', teamId: me.id, index: property.index });
                                            }
                                        }, title: `Mortgage for +${mVal} cr`, children: ["+", mVal] }))] }, property.index));
                        }) }))] })), me && (_jsxs("div", { className: "panel sidebar-section", children: [_jsxs("div", { className: "row", style: { marginBottom: 6 }, children: [_jsx("h2", { style: { margin: 0 }, children: "Cards & licences" }), _jsxs("span", { className: "sidebar-count", children: [me.cards.length, "/2 \u00B7 ", myLicences.length] })] }), me.cards.length === 0 && myLicences.length === 0 ? (_jsx("p", { className: "muted sidebar-empty", children: "No power cards or build licences yet" })) : (_jsxs("div", { className: "stack", style: { gap: 6 }, children: [me.cards.map((card, i) => (_jsxs("div", { className: "prop-row", children: [_jsxs("div", { className: "prop-row-info", children: [_jsx("span", { className: "prop-row-name", children: cardLabel(card) }), _jsx("span", { className: "prop-row-meta", children: cardDescription(card) })] }), card === 'double_rent' && (_jsx("button", { type: "button", className: "prop-action-btn redeem", disabled: myTeam?.armedDouble, onClick: () => {
                                            if (window.confirm('Arm Double Rent for your next opponent rent collection?')) {
                                                void send({ type: 'ARM_DOUBLE_RENT', teamId: me.id });
                                            }
                                        }, children: myTeam?.armedDouble ? 'Armed' : 'Arm' }))] }, `${card}-${i}`))), myLicences.length > 0 && (_jsx("div", { className: "licence-chips", children: myLicences.map((licence) => (_jsx("span", { className: "licence-chip", children: componentAt(licence.index)?.name }, licence.index))) }))] }))] })), me && me.twists.length > 0 && (_jsxs("div", { className: "panel", children: [_jsx("h2", { children: "Client twists" }), me.twists.map((twist) => (_jsx("p", { className: "muted", children: twist }, twist)))] })), _jsxs("div", { className: "panel", children: [_jsxs("button", { type: "button", className: "row full settings-toggle", "aria-expanded": settingsOpen, onClick: () => setSettingsOpen((v) => !v), children: [_jsx("span", { children: "\u2699\uFE0F Game settings" }), _jsx("span", { className: "muted", children: settingsOpen ? '▲' : '▼' })] }), settingsOpen && (_jsxs("div", { className: "stack", style: { marginTop: 8, gap: 4 }, children: [_jsxs("div", { className: "row", children: [_jsx("span", { className: "muted", children: "Maximum teams" }), _jsx("span", { children: view.room.settings.maxTeams })] }), _jsxs("div", { className: "row", children: [_jsx("span", { className: "muted", children: "Private room" }), _jsx("span", { children: view.room.settings.privateRoom ? 'On' : 'Off' })] }), _jsxs("div", { className: "row", children: [_jsx("span", { className: "muted", children: "Turn limit" }), _jsxs("span", { children: [view.room.settings.turnLimitSeconds, " sec"] })] }), _jsxs("div", { className: "row", children: [_jsx("span", { className: "muted", children: "Starting cash" }), _jsxs("span", { children: [view.room.settings.startingCash, " cr"] })] }), _jsxs("div", { className: "row", children: [_jsx("span", { className: "muted", children: "Market shift" }), _jsx("span", { children: view.marketShifted ? 'Applied' : 'Round 7' })] }), _jsxs("div", { className: "row", style: { marginTop: 4 }, children: [_jsx("span", { className: "muted", children: "Board theme" }), _jsx("div", { className: "theme-swatches", role: "group", "aria-label": "Background theme", children: BG_THEMES.map((t) => (_jsx("button", { type: "button", className: `theme-swatch${bgTheme === t.id ? ' active' : ''}`, style: { background: t.swatch }, title: `${t.label} — ${t.hint}`, "aria-label": t.label, "aria-pressed": bgTheme === t.id, onClick: () => {
                                                applyBgTheme(t.id);
                                                setBgTheme(t.id);
                                            } }, t.id))) })] }), _jsxs("div", { className: "row", style: { marginTop: 4 }, children: [_jsx("span", { className: "muted", children: "Sound effects" }), _jsx("button", { type: "button", style: { padding: '2px 10px', fontSize: 12 }, onClick: () => {
                                            const next = !soundOn;
                                            setSoundEnabled(next);
                                            setSoundOn(next);
                                        }, children: soundOn ? 'On' : 'Off' })] }), soundOn && (_jsxs("div", { className: "row", style: { marginTop: 2 }, children: [_jsx("span", { className: "muted", children: "Volume" }), _jsx("input", { type: "range", "aria-label": "Sound volume", min: 0, max: 1, step: 0.1, value: volume, style: { width: 110, padding: 0 }, onChange: (event) => {
                                            const next = Number(event.target.value);
                                            setVolume(next);
                                            setVolumeState(next);
                                        } })] }))] }))] })] }));
}
function AnimatedCash({ value }) {
    const [shown, setShown] = useState(value);
    const shownRef = useRef(value);
    useEffect(() => {
        const start = shownRef.current;
        const diff = value - start;
        if (diff === 0)
            return;
        const startTime = performance.now();
        const duration = 380;
        let raf = 0;
        const tick = (now) => {
            const t = Math.min(1, (now - startTime) / duration);
            const eased = 1 - (1 - t) * (1 - t);
            const next = Math.round(start + diff * eased);
            shownRef.current = next;
            setShown(next);
            if (t < 1)
                raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [value]);
    return _jsx(_Fragment, { children: shown });
}
function cardDescription(card) {
    switch (card) {
        case 'shield': return 'Skip one rent payment when landing on an owned tile.';
        case 'double_rent': return 'Double the next rent payment you collect.';
        case 'jail_pass': return 'Skip the Debug Jail bug question with no penalty.';
        case 'hint': return 'Remove two wrong options on a buy question.';
        case 'reroll': return 'Replace your dice roll before moving.';
        default: return '';
    }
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
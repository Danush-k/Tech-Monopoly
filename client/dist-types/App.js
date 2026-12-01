import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { PHASE_SECONDS, TURN_BUDGET_SECONDS } from '@tm/shared';
import { Board } from './components/Board.js';
import { Dice } from './components/Dice.js';
import { EventLog } from './components/EventLog.js';
import { Join } from './components/Join.js';
import { ActiveModal, Countdown, DebtBanner } from './components/Modals.js';
import { LeftPanel, RightPanel, nameOf } from './components/Panels.js';
import { TileCard } from './components/TileCard.js';
import { TradeComposer, TradeInbox } from './components/Trade.js';
import { send } from './socket.js';
import { useGame, useTicker } from './useGame.js';
export function App() {
    const { session, view, log, connected, error, signIn, signOut, serverNow } = useGame();
    useTicker(250);
    const now = serverNow();
    const [selectedTile, setSelectedTile] = useState(null);
    const [showComposer, setShowComposer] = useState(false);
    const [showInbox, setShowInbox] = useState(false);
    // Escape closes whatever is open on top.
    useEffect(() => {
        const onKey = (event) => {
            if (event.key !== 'Escape')
                return;
            setSelectedTile(null);
            setShowComposer(false);
            setShowInbox(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);
    if (!session)
        return _jsx(Join, { onSignIn: signIn, error: error });
    if (!view) {
        return (_jsx("div", { style: { display: 'grid', placeItems: 'center', height: '100%' }, children: _jsxs("div", { className: "panel", children: [_jsx("p", { children: connected ? 'Loading the room...' : 'Reconnecting...' }), _jsx("button", { type: "button", onClick: signOut, children: "Sign out" })] }) }));
    }
    const me = view.me;
    const turn = view.turn;
    const myTurn = turn?.teamId === me?.id;
    const canRoll = myTurn && turn?.phase === 'ROLL' && !view.room.paused;
    const canEndTurn = myTurn && turn?.phase === 'TURN_END';
    return (_jsxs("div", { className: "app", children: [_jsx(LeftPanel, { view: view, onOpenTrades: () => setShowInbox(true) }), _jsxs(Board, { view: view, onSelectTile: setSelectedTile, children: [view.room.paused && (_jsx("div", { className: "turn-banner", style: { borderColor: 'var(--danger)' }, children: "Paused by the host \u2014 every timer is frozen" })), turn ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: `turn-banner${myTurn ? ' mine' : ''}`, children: [nameOf(view, turn.teamId), "\u2019s turn \u00B7 ", phaseLabel(turn.phase), " \u00B7 round", ' ', turn.round, " of 9"] }), _jsx(Dice, { dice: turn.dice }), canRoll && (_jsx("button", { type: "button", className: "primary", onClick: () => void send({ type: 'ROLL', teamId: me.id }), children: "Roll dice" })), canEndTurn && (_jsx("button", { type: "button", onClick: () => void send({ type: 'END_TURN', teamId: me.id }), children: "End turn" })), _jsx("div", { style: { width: 260 }, children: _jsx(Countdown, { deadline: turn.deadline, now: now, total: budgetFor(turn.phase) }) })] })) : (_jsx("div", { className: "turn-banner", children: view.room.stage === 'LOBBY' ? 'Waiting for the host to start' : `Stage: ${view.room.stage}` })), me && _jsx(DebtBanner, { view: view, now: now }), _jsx(EventLog, { log: log, view: view })] }), _jsx(RightPanel, { view: view, onCreateTrade: () => setShowComposer(true), onViewTrade: () => setShowInbox(true) }), _jsx(ActiveModal, { view: view, now: now }), selectedTile !== null && (_jsx(TileCard, { view: view, index: selectedTile, onClose: () => setSelectedTile(null) })), showComposer && _jsx(TradeComposer, { view: view, onClose: () => setShowComposer(false) }), showInbox && _jsx(TradeInbox, { view: view, onClose: () => setShowInbox(false) })] }));
}
function phaseLabel(phase) {
    switch (phase) {
        case 'ROLL': return 'rolling';
        case 'REROLL_PROMPT': return 'deciding on a re-roll';
        case 'MOVE': return 'moving';
        case 'RESOLVE': return 'resolving the tile';
        case 'CARD_DISCARD': return 'discarding a card';
        case 'TURN_END': return 'wrapping up';
        default: return phase.toLowerCase();
    }
}
function budgetFor(phase) {
    switch (phase) {
        case 'ROLL': return PHASE_SECONDS.roll;
        case 'REROLL_PROMPT': return PHASE_SECONDS.rerollPrompt;
        case 'TURN_END': return PHASE_SECONDS.turnEnd;
        case 'CARD_DISCARD': return PHASE_SECONDS.cardDiscard;
        default: return TURN_BUDGET_SECONDS;
    }
}
//# sourceMappingURL=App.js.map
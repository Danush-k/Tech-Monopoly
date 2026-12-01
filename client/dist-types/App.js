import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useRef, useState } from 'react';
import { MIN_TEAMS_TO_START, PHASE_SECONDS, TURN_BUDGET_SECONDS, componentAt } from '@tm/shared';
import { APPEARANCE_PALETTE, Board, getSavedAppearance, saveAppearance, teamColour, teamInitials, } from './components/Board.js';
import { BuildScreen } from './components/BuildScreen.js';
import { HostScreen } from './components/HostScreen.js';
import { JudgeScreen } from './components/JudgeScreen.js';
import { Results } from './components/Results.js';
import { Dice } from './components/Dice.js';
import { describeEvent, EventLog } from './components/EventLog.js';
import { playPurchase, playRentPaid, playTurnStart } from './sound.js';
import { Join } from './components/Join.js';
import { ActiveModal, DebtBanner } from './components/Modals.js';
import { LeftPanel, RightPanel, nameOf } from './components/Panels.js';
import { TradeComposer, TradeInbox } from './components/Trade.js';
import { send } from './socket.js';
import { applyBgTheme, getSavedBgTheme } from './themes.js';
import { useGame, useTicker } from './useGame.js';
export function App() {
    const { session, view, log, connected, error, signIn, signOut, serverNow } = useGame();
    useTicker(250);
    const now = serverNow();
    useEffect(() => {
        applyBgTheme(getSavedBgTheme());
    }, []);
    const [tab, setTab] = useState('game');
    const [selectedTile, setSelectedTile] = useState(null);
    const [showComposer, setShowComposer] = useState(false);
    const [showInbox, setShowInbox] = useState(false);
    const [actionBusy, setActionBusy] = useState(false);
    const [actionError, setActionError] = useState(null);
    const [pausedAt, setPausedAt] = useState(null);
    const [myColour, setMyColour] = useState(() => session?.teamId ? getSavedAppearance(session.teamId) : null);
    const [colourConfirmed, setColourConfirmed] = useState(() => {
        if (!session?.teamId)
            return true;
        try {
            return localStorage.getItem(`tm.colourConfirmed.${session.teamId}`) === '1';
        }
        catch {
            return false;
        }
    });
    const [toast, setToast] = useState(null);
    const seenLogRef = useRef(0);
    const [rollSeq, setRollSeq] = useState(0);
    const [diceRolling, setDiceRolling] = useState(false);
    const [tokenMoving, setTokenMoving] = useState(false);
    const interactionBlocked = diceRolling || tokenMoving;
    const [enteringGame, setEnteringGame] = useState(false);
    const hadSessionRef = useRef(Boolean(session));
    const [tipIndex] = useState(() => Math.floor(Math.random() * GAME_TIPS.length));
    useEffect(() => {
        if (!hadSessionRef.current && session) {
            setEnteringGame(true);
            const id = setTimeout(() => setEnteringGame(false), 750);
            hadSessionRef.current = true;
            return () => clearTimeout(id);
        }
        if (!session) {
            hadSessionRef.current = false;
            setEnteringGame(false);
        }
    }, [session]);
    useEffect(() => {
        if (rollSeq === 0)
            return;
        setDiceRolling(true);
        const id = setTimeout(() => setDiceRolling(false), 700);
        return () => clearTimeout(id);
    }, [rollSeq]);
    useEffect(() => {
        if (!view || log.length <= seenLogRef.current) {
            seenLogRef.current = log.length;
            return;
        }
        const fresh = log.slice(seenLogRef.current);
        seenLogRef.current = log.length;
        if (fresh.some((e) => e.type === 'DICE_ROLLED')) {
            setRollSeq((n) => n + 1);
        }
        const important = fresh.find((e) => ['TURN_STARTED', 'BOUGHT', 'RENT_PAID', 'TRADE_ACCEPTED', 'BANKRUPT', 'HACKATHON_WON'].includes(e.type));
        if (!important)
            return;
        if (important.type === 'BOUGHT' || important.type === 'TRADE_ACCEPTED') {
            playPurchase();
        }
        else if (important.type === 'RENT_PAID') {
            playRentPaid();
        }
        else if (important.type === 'TURN_STARTED') {
            playTurnStart();
        }
        const msg = important.type === 'TURN_STARTED'
            ? `${nameOf(view, important.teamId).toUpperCase()}'S TURN`
            : describeEvent(important, view);
        if (!msg)
            return;
        setToast(msg);
        const id = setTimeout(() => setToast(null), 2600);
        return () => clearTimeout(id);
    }, [log, view]);
    const isPaused = view?.room.paused ?? false;
    useEffect(() => {
        if (isPaused) {
            setPausedAt((prev) => prev ?? serverNow());
        }
        else {
            setPausedAt(null);
        }
    }, [isPaused, serverNow]);
    const effectiveNow = isPaused && pausedAt !== null ? pausedAt : now;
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
    const me = view?.me ?? null;
    const turn = view?.turn ?? null;
    const myTurn = Boolean(me && turn?.teamId === me.id);
    const canRoll = Boolean(myTurn && turn?.phase === 'ROLL' && !view?.room.paused);
    const canRollAgain = Boolean(myTurn &&
        turn?.phase === 'TURN_END' &&
        turn.dice &&
        turn.dice[0] === turn.dice[1] &&
        !turn.bonusRollUsed &&
        !view?.room.paused);
    const canBuyInline = Boolean(myTurn &&
        turn?.phase === 'RESOLVE' &&
        turn.resolveKind === 'buy_or_pass' &&
        turn.resolveIndex !== null &&
        !view?.room.paused);
    const canEndTurn = Boolean(myTurn && turn?.phase === 'TURN_END');
    const runAction = useCallback(async (command) => {
        setActionBusy(true);
        setActionError(null);
        const ack = await send(command);
        setActionBusy(false);
        if (!ack.ok && ack.error?.message) {
            setActionError(ack.error.message);
        }
    }, []);
    // Spacebar rolls dice or ends turn when no modal or input is focused.
    useEffect(() => {
        const onKey = (event) => {
            if (event.code !== 'Space')
                return;
            const tag = event.target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON')
                return;
            if (selectedTile !== null || showComposer || showInbox)
                return;
            if (!me)
                return;
            if ((canRoll || canRollAgain) && !actionBusy) {
                event.preventDefault();
                void runAction({ type: 'ROLL', teamId: me.id });
            }
            else if (canEndTurn && !actionBusy) {
                event.preventDefault();
                void runAction({ type: 'END_TURN', teamId: me.id });
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [canRoll, canRollAgain, canEndTurn, actionBusy, me, selectedTile, showComposer, showInbox, runAction]);
    const handleSelectTile = useCallback((index) => setSelectedTile((prev) => (prev === index ? null : index)), []);
    if (!session)
        return _jsx(Join, { onSignIn: signIn, error: error });
    if (!view || enteringGame) {
        return (_jsx(LoadingScreen, { title: connected ? 'Loading game...' : 'Reconnecting...', tip: GAME_TIPS[tipIndex] ?? GAME_TIPS[0], onSignOut: signOut }));
    }
    const role = session.role;
    const tabs = [
        { id: 'game', label: 'Game' },
        ...(role === 'team' ? [{ id: 'build', label: 'Build' }] : []),
        ...(role === 'judge' ? [{ id: 'judge', label: 'Judge' }] : []),
        ...(role === 'host' || role === 'organiser' ? [{ id: 'host', label: 'Host' }] : []),
        { id: 'results', label: 'Results' },
    ];
    if (tab === 'judge' || tab === 'host' || tab === 'results') {
        return (_jsxs("div", { style: { padding: 12, height: '100%', overflowY: 'auto' }, children: [_jsx(Tabs, { tabs: tabs, current: tab, onChange: setTab, onSignOut: signOut }), tab === 'judge' && _jsx(JudgeScreen, { view: view, judgeId: session.token.slice(0, 8) }), tab === 'host' && _jsx(HostScreen, { view: view, role: role, onSignOut: signOut }), tab === 'results' && _jsx(Results, { view: view })] }));
    }
    return (_jsxs(_Fragment, { children: [role === 'team' && (_jsxs("div", { style: { display: tab === 'build' ? 'block' : 'none', padding: 12, height: '100%', overflowY: 'auto' }, children: [_jsx(Tabs, { tabs: tabs, current: tab, onChange: setTab, onSignOut: signOut }), _jsx(BuildScreen, { view: view })] })), _jsxs("div", { className: "app", style: { display: tab === 'game' ? undefined : 'none' }, children: [_jsx(LeftPanel, { view: view, onOpenTrades: () => setShowInbox(true) }), _jsxs(Board, { view: view, selectedTile: selectedTile, onSelectTile: handleSelectTile, onCloseTile: () => setSelectedTile(null), onMovingChange: setTokenMoving, selectedColour: myColour, children: [_jsxs("div", { className: "centre-topbar", children: [_jsx(Tabs, { tabs: tabs, current: tab, onChange: setTab, onSignOut: signOut }), _jsxs("div", { className: "row", style: { gap: 6 }, children: [_jsx("span", { className: "role-pill", children: me ? `Playing as ${nameOf(view, me.id)}` : `Viewing as ${role}` }), !me && (_jsx("button", { type: "button", className: "host-signout-btn", onClick: signOut, children: "Sign out" }))] })] }), toast && (_jsx("div", { className: "game-toast", role: "status", "aria-live": "polite", children: toast })), view.room.paused && (_jsx("div", { className: "turn-banner", style: { borderColor: 'var(--danger)' }, children: "Paused by the host \u2014 every timer is frozen" })), view.auction && (!me || me.id === view.auction.excludedTeamId) && (_jsxs("div", { className: "auction-banner", children: [_jsxs("strong", { children: ["Auction: ", componentAt(view.auction.index)?.name] }), ' · ', view.auction.highestBidderId
                                        ? `${view.auction.highestBid} cr by ${nameOf(view, view.auction.highestBidderId)}`
                                        : `Opening bid ${view.auction.openingBid} cr`] })), _jsxs("div", { className: "centre-brand", children: [_jsxs("div", { className: "centre-title", children: ["TECH ", _jsx("em", { children: "MONOPOLY" })] }), _jsx("div", { className: "centre-sub", children: "CAMPUS EVENT HUB" })] }), turn ? (_jsxs(_Fragment, { children: [_jsx(Dice, { dice: turn.dice, rollKey: `${turn.round}-${turn.teamId}-${turn.bonusRollUsed ? 1 : 0}-${rollSeq}-${turn.dice?.[0] ?? 0}-${turn.dice?.[1] ?? 0}`, isMine: myTurn }), (() => {
                                        const s = Math.max(0, Math.ceil((turn.deadline - effectiveNow) / 1000));
                                        const mins = Math.floor(s / 60);
                                        const secs = String(s % 60).padStart(2, '0');
                                        const total = budgetFor(turn.phase, view.room.settings.turnLimitSeconds);
                                        const fraction = total > 0 ? Math.min(1, Math.max(0, (turn.deadline - effectiveNow) / (total * 1000))) : 0;
                                        const active = view.teams.find((t) => t.id === turn.teamId);
                                        const activeColour = active ? teamColour(active.order, active.id) : 'var(--accent)';
                                        return (_jsx("div", { className: "turn-card-wrap", children: _jsxs("div", { className: `turn-card${myTurn ? ' mine' : ''}`, style: { borderColor: activeColour }, children: [_jsxs("div", { className: "row", children: [_jsxs("span", { className: "row", style: { gap: 8 }, children: [active && (_jsx("span", { className: "team-badge", style: { background: activeColour }, children: teamInitials(active.name) })), _jsxs("strong", { children: [nameOf(view, turn.teamId), " is ", phaseLabel(turn.phase), "..."] })] }), _jsxs("span", { className: "countdown", children: [mins, ":", secs] })] }), _jsx("div", { className: "bar", style: { marginTop: 8 }, "aria-hidden": "true", children: _jsx("div", { style: { width: `${fraction * 100}%` } }) }), _jsxs("div", { className: "muted", style: { fontSize: 11, marginTop: 5 }, children: ["Round ", turn.round, " of 9"] })] }) }));
                                    })(), _jsxs("div", { className: "centre-actions", children: [canRoll && (_jsx("button", { type: "button", className: "primary cta-btn", disabled: actionBusy, onClick: () => void runAction({ type: 'ROLL', teamId: me.id }), children: actionBusy ? 'Rolling...' : '🎲 Roll dice' })), canRollAgain && (_jsx("button", { type: "button", className: "roll-again-btn cta-btn", disabled: actionBusy, onClick: () => void runAction({ type: 'ROLL', teamId: me.id }), children: actionBusy ? 'Rolling...' : '🎲 Roll again' })), !interactionBlocked && canBuyInline && (() => {
                                                const comp = turn.resolveIndex !== null ? componentAt(turn.resolveIndex) : null;
                                                const myCash = view.teams.find((t) => t.id === me?.id)?.cash ?? 0;
                                                if (!comp)
                                                    return null;
                                                return (_jsxs(_Fragment, { children: [_jsxs("button", { type: "button", className: "buy-btn cta-btn", disabled: actionBusy || myCash < comp.price, onClick: () => void runAction({ type: 'BUY', teamId: me.id }), children: ["\uD83D\uDED2 Buy for ", comp.price, " cr"] }), _jsx("button", { type: "button", className: "cta-btn", disabled: actionBusy, onClick: () => void runAction({ type: 'PASS_BUY', teamId: me.id }), children: "Pass" })] }));
                                            })(), !interactionBlocked && canEndTurn && (_jsx("button", { type: "button", className: "cta-btn", disabled: actionBusy, onClick: () => void runAction({ type: 'END_TURN', teamId: me.id }), children: "End turn" }))] }), !interactionBlocked && myTurn && turn.phase === 'TURN_END' && turn.dice && (() => {
                                        const myTeam = view.teams.find((t) => t.id === me?.id);
                                        const landedComp = myTeam ? componentAt(myTeam.position) : undefined;
                                        const landedProp = landedComp ? view.properties[landedComp.index] : undefined;
                                        if (!landedComp || landedProp?.ownerId !== me?.id)
                                            return null;
                                        return (_jsxs("div", { className: "own-property-banner", role: "status", children: [_jsx("span", { className: "own-prop-badge", children: "YOU OWN THIS PROPERTY" }), _jsxs("div", { className: "own-prop-title", children: [_jsx("span", { children: landedComp.emoji }), _jsx("strong", { children: landedComp.name }), _jsx("span", { className: `pill pill-${landedComp.side}`, children: landedComp.side })] }), _jsxs("span", { className: "muted", style: { fontSize: 11 }, children: ["No rent charged \u00B7 Rent value ", landedComp.rent, " cr"] })] }));
                                    })(), actionError && _jsx("p", { className: "muted", style: { color: 'var(--danger)', margin: 0 }, children: actionError })] })) : (_jsxs(_Fragment, { children: [_jsx(Dice, { dice: [1, 6] }), (role === 'host' || role === 'organiser') && (_jsx("button", { type: "button", className: "primary", disabled: actionBusy || view.teams.filter((t) => t.status !== 'removed').length < MIN_TEAMS_TO_START, onClick: () => void runAction({ type: 'START_PLAY' }), children: actionBusy ? 'Starting...' : '▶ Start Game' })), _jsx("div", { className: "turn-banner", children: view.room.stage === 'LOBBY' ? 'Waiting for the host to start' : `Stage: ${view.room.stage}` }), me && view.room.stage === 'LOBBY' && !colourConfirmed && (() => {
                                        const takenColours = new Set(view.teams
                                            .filter((t) => t.id !== me.id && t.status !== 'removed')
                                            .map((t) => teamColour(t.order, t.id)));
                                        const activeTeam = view.teams.find((t) => t.id === me.id);
                                        const current = myColour ?? (activeTeam ? teamColour(activeTeam.order, me.id) : APPEARANCE_PALETTE[0]);
                                        const isTaken = takenColours.has(current);
                                        return (_jsxs("div", { className: "appearance-box", children: [_jsx("span", { className: "muted", children: "Choose your unique player color:" }), _jsx("div", { className: "appearance-grid", children: APPEARANCE_PALETTE.map((colour) => {
                                                        const usedByOther = takenColours.has(colour);
                                                        return (_jsx("button", { type: "button", disabled: usedByOther, title: usedByOther ? 'Already chosen by another team' : 'Select this color', "aria-label": usedByOther ? `Color ${colour} taken` : `Select color ${colour}`, className: `swatch${current === colour ? ' selected' : ''}${usedByOther ? ' taken' : ''}`, style: { background: colour }, onClick: () => {
                                                                saveAppearance(me.id, colour);
                                                                setMyColour(colour);
                                                            }, children: _jsx("span", { className: "token-eyes", "aria-hidden": "true" }) }, colour));
                                                    }) }), _jsx("button", { type: "button", className: "primary", disabled: isTaken, onClick: () => {
                                                        saveAppearance(me.id, current);
                                                        setMyColour(current);
                                                        setColourConfirmed(true);
                                                        try {
                                                            localStorage.setItem(`tm.colourConfirmed.${me.id}`, '1');
                                                        }
                                                        catch {
                                                            // ignore
                                                        }
                                                    }, children: isTaken ? 'Pick an unused color' : 'Confirm color' })] }));
                                    })(), me && view.room.stage === 'LOBBY' && colourConfirmed && (_jsxs("div", { className: "row", style: { gap: 8 }, children: [_jsx("span", { className: "muted", children: "Color locked in" }), _jsx("button", { type: "button", style: { padding: '2px 8px', fontSize: 11 }, onClick: () => {
                                                    setColourConfirmed(false);
                                                    try {
                                                        localStorage.removeItem(`tm.colourConfirmed.${me.id}`);
                                                    }
                                                    catch {
                                                        // ignore
                                                    }
                                                }, children: "Change" })] }))] })), me && _jsx(DebtBanner, { view: view, now: effectiveNow }), _jsx(EventLog, { log: log, view: view }), _jsxs("div", { className: "dot-legend", "aria-hidden": "true", children: [_jsxs("span", { children: [_jsx("i", { style: { background: 'var(--access)' } }), "ACCESS"] }), _jsxs("span", { children: [_jsx("i", { style: { background: 'var(--core)' } }), "CORE"] }), _jsxs("span", { children: [_jsx("i", { style: { background: 'var(--engage)' } }), "ENGAGE"] }), _jsxs("span", { children: [_jsx("i", { style: { background: 'var(--insight)' } }), "INSIGHT"] })] })] }), _jsx(RightPanel, { view: view, onCreateTrade: () => setShowComposer(true), onViewTrade: () => setShowInbox(true) }), !interactionBlocked && _jsx(ActiveModal, { view: view, now: effectiveNow }), showComposer && _jsx(TradeComposer, { view: view, onClose: () => setShowComposer(false) }), showInbox && _jsx(TradeInbox, { view: view, onClose: () => setShowInbox(false) })] })] }));
}
function Tabs({ tabs, current, onChange, onSignOut, }) {
    return (_jsxs("div", { className: "tabs", children: [tabs.map((entry) => (_jsx("button", { type: "button", className: `tab${current === entry.id ? ' active' : ''}`, onClick: () => onChange(entry.id), children: entry.label }, entry.id))), _jsx("button", { type: "button", className: "tab", onClick: onSignOut, children: "Sign out" })] }));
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
function budgetFor(phase, turnLimitSeconds = TURN_BUDGET_SECONDS) {
    switch (phase) {
        case 'ROLL': return PHASE_SECONDS.roll;
        case 'REROLL_PROMPT': return PHASE_SECONDS.rerollPrompt;
        case 'TURN_END': return PHASE_SECONDS.turnEnd;
        case 'CARD_DISCARD': return PHASE_SECONDS.cardDiscard;
        default: return turnLimitSeconds;
    }
}
const GAME_TIPS = [
    'Own every component on one side to double their rent!',
    'Declined properties go straight to an open auction.',
    'Click any board tile to inspect its rent, price, and pass test.',
    'Mortgage properties to raise emergency cash without selling.',
    'Trade with other teams to complete a full side bonus.',
];
function LoadingScreen({ title, tip, onSignOut, }) {
    return (_jsxs("div", { className: "loading-screen", role: "status", "aria-live": "polite", children: [_jsx("div", { className: "loading-die", "aria-hidden": "true", children: _jsxs("svg", { width: "46", height: "46", viewBox: "0 0 48 48", fill: "none", children: [_jsx("rect", { x: "6", y: "6", width: "36", height: "36", rx: "9", stroke: "currentColor", strokeWidth: "3.2" }), _jsx("circle", { cx: "17", cy: "17", r: "2.6", fill: "currentColor" }), _jsx("circle", { cx: "31", cy: "17", r: "2.6", fill: "currentColor" }), _jsx("circle", { cx: "17", cy: "31", r: "2.6", fill: "currentColor" }), _jsx("circle", { cx: "31", cy: "31", r: "2.6", fill: "currentColor" })] }) }), _jsx("h2", { className: "loading-title", children: title }), _jsxs("p", { className: "loading-tip", children: [_jsx("span", { "aria-hidden": "true", children: "\uD83D\uDCA1" }), " Tip | ", tip] }), _jsx("button", { type: "button", className: "loading-signout", onClick: onSignOut, children: "Sign out" })] }));
}
//# sourceMappingURL=App.js.map
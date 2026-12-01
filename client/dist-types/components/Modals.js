import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { AUCTION_BID_INCREMENT, PHASE_SECONDS, componentAt, } from '@tm/shared';
import { send } from '../socket.js';
import { cardLabel, nameOf } from './Panels.js';
function secondsLeft(deadline, now) {
    return Math.max(0, Math.ceil((deadline - now) / 1000));
}
export function Countdown({ deadline, now, total }) {
    const left = secondsLeft(deadline, now);
    const fraction = total > 0 ? Math.min(1, Math.max(0, (deadline - now) / (total * 1000))) : 0;
    return (_jsxs("div", { children: [_jsxs("div", { className: "row", children: [_jsx("span", { className: "muted", children: "Time left" }), _jsxs("span", { className: "countdown", children: [left, "s"] })] }), _jsx("div", { className: "bar", "aria-hidden": "true", children: _jsx("div", { style: { width: `${fraction * 100}%` } }) })] }));
}
/** Picks whichever modal the current state calls for, if any. */
export function ActiveModal({ view, now }) {
    const me = view.me;
    const turn = view.turn;
    if (view.auction && me && me.id !== view.auction.excludedTeamId) {
        return _jsx(AuctionModal, { view: view, now: now });
    }
    if (!me || !turn)
        return null;
    if (turn.phase === 'CARD_DISCARD' && turn.teamId === me.id) {
        return _jsx(DiscardModal, { view: view, now: now });
    }
    if (turn.phase === 'REROLL_PROMPT' && turn.teamId === me.id) {
        return _jsx(RerollModal, { view: view, now: now });
    }
    if (turn.phase !== 'RESOLVE')
        return null;
    switch (turn.resolveKind) {
        case 'buy_question':
        case 'duel_question':
        case 'penalty_question':
            return turn.teamId === me.id ? _jsx(QuestionModal, { view: view, now: now }) : null;
        case 'hackathon':
            return _jsx(HackathonModal, { view: view, now: now });
        case 'buy_or_pass':
            return turn.teamId === me.id ? _jsx(BuyModal, { view: view, now: now }) : null;
        case 'rent_choice':
            return turn.teamId === me.id ? _jsx(RentModal, { view: view, now: now }) : null;
        case 'mystery_choice':
            return turn.teamId === me.id ? _jsx(MysteryModal, { view: view, now: now }) : null;
        default:
            return null;
    }
}
function QuestionModal({ view, now }) {
    const question = view.question;
    const me = view.me;
    const turn = view.turn;
    if (!question || !me || !turn)
        return null;
    const canHint = turn.resolveKind === 'buy_question' && me.cards.includes('hint');
    const canJailPass = turn.resolveKind === 'penalty_question' && me.cards.includes('jail_pass');
    const total = turn.resolveKind === 'buy_question' ? PHASE_SECONDS.buyQuestion : PHASE_SECONDS.duelQuestion;
    return (_jsx("div", { className: "backdrop", children: _jsxs("div", { className: "modal", children: [_jsx("h3", { children: titleFor(turn.resolveKind, view) }), _jsx("p", { className: "muted", children: question.text }), _jsx("div", { className: "options", children: question.options.map((option, position) => {
                        const removed = question.hiddenOptions.includes(position);
                        return (_jsx("button", { type: "button", className: `option${removed ? ' removed' : ''}`, disabled: removed, onClick: () => void send({ type: 'ANSWER', teamId: me.id, option: position }), children: option }, `${question.id}-${position}`));
                    }) }), _jsxs("div", { className: "row", style: { marginTop: 12 }, children: [canHint && (_jsx("button", { type: "button", onClick: () => void send({ type: 'USE_HINT', teamId: me.id }), children: "Use Hint" })), canJailPass && (_jsx("button", { type: "button", onClick: () => void send({ type: 'USE_JAIL_PASS', teamId: me.id }), children: "Use Jail Pass" }))] }), _jsx(Countdown, { deadline: turn.deadline, now: now, total: total }), _jsx("p", { className: "muted", children: "No answer in time counts as wrong." })] }) }));
}
function titleFor(kind, view) {
    const name = view.turn?.resolveIndex !== null && view.turn?.resolveIndex !== undefined
        ? componentAt(view.turn.resolveIndex)?.name
        : undefined;
    switch (kind) {
        case 'buy_question': return `Answer to buy ${name ?? 'this component'}`;
        case 'duel_question': return 'Duel: answer to avoid rent';
        case 'penalty_question': return 'Answer or pay the penalty';
        default: return 'Question';
    }
}
function BuyModal({ view, now }) {
    const me = view.me;
    const turn = view.turn;
    const index = turn?.resolveIndex;
    const component = index !== null && index !== undefined ? componentAt(index) : null;
    if (!me || !turn || !component)
        return null;
    const myCash = view.teams.find((t) => t.id === me.id)?.cash ?? 0;
    return (_jsx("div", { className: "backdrop", children: _jsxs("div", { className: "modal", children: [_jsxs("h3", { children: ["Correct. Buy ", component.name, "?"] }), _jsxs("p", { className: "muted", children: ["Price ", component.price, " cr \u00B7 rent ", component.rent, " cr \u00B7 you hold ", myCash, " cr"] }), _jsxs("p", { className: "muted", children: ["Pass test: ", component.passTest] }), _jsxs("div", { className: "row", style: { marginTop: 12 }, children: [_jsxs("button", { type: "button", className: "primary", disabled: myCash < component.price, onClick: () => void send({ type: 'BUY', teamId: me.id }), children: ["Buy for ", component.price, " cr"] }), _jsx("button", { type: "button", onClick: () => void send({ type: 'PASS_BUY', teamId: me.id }), children: "Pass to auction" })] }), _jsx(Countdown, { deadline: turn.deadline, now: now, total: PHASE_SECONDS.buyOrPass })] }) }));
}
function RentModal({ view, now }) {
    const me = view.me;
    const turn = view.turn;
    const index = turn?.resolveIndex;
    const component = index !== null && index !== undefined ? componentAt(index) : null;
    if (!me || !turn || !component)
        return null;
    const owner = view.properties[component.index]?.ownerId;
    const amount = turn.rentAmount ?? component.rent;
    return (_jsx("div", { className: "backdrop", children: _jsxs("div", { className: "modal", children: [_jsxs("h3", { children: ["Rent on ", component.name] }), _jsxs("p", { className: "muted", children: [owner ? nameOf(view, owner) : 'The owner', " is owed ", amount, " cr."] }), _jsxs("div", { className: "options", children: [_jsxs("button", { type: "button", className: "option primary", onClick: () => void send({ type: 'RENT_CHOICE', teamId: me.id, choice: 'pay' }), children: ["Pay ", amount, " cr \u2014 you also receive a licence to build it"] }), _jsx("button", { type: "button", className: "option", onClick: () => void send({ type: 'RENT_CHOICE', teamId: me.id, choice: 'duel' }), children: "Duel \u2014 answer a question; wrong doubles the rent" }), _jsxs("button", { type: "button", className: "option", disabled: !me.cards.includes('shield'), onClick: () => void send({ type: 'RENT_CHOICE', teamId: me.id, choice: 'shield' }), children: ["Shield \u2014 skip this rent", me.cards.includes('shield') ? '' : ' (you hold none)'] })] }), _jsx(Countdown, { deadline: turn.deadline, now: now, total: PHASE_SECONDS.rentChoice }), _jsx("p", { className: "muted", children: "No choice in time pays the rent." })] }) }));
}
function AuctionModal({ view, now }) {
    const auction = view.auction;
    const me = view.me;
    if (!auction || !me)
        return null;
    const component = componentAt(auction.index);
    const minimum = auction.highestBid === null ? auction.openingBid : auction.highestBid + AUCTION_BID_INCREMENT;
    const myCash = view.teams.find((t) => t.id === me.id)?.cash ?? 0;
    const [amount, setAmount] = useState(minimum);
    useEffect(() => {
        setAmount(minimum);
    }, [minimum]);
    return (_jsx("div", { className: "backdrop", children: _jsxs("div", { className: "modal", children: [_jsxs("h3", { children: ["Auction: ", component?.name] }), _jsxs("p", { className: "muted", children: ["Opening bid ", auction.openingBid, " cr \u00B7 each bid rises by at least ", AUCTION_BID_INCREMENT, " cr"] }), _jsx("p", { children: auction.highestBidderId
                        ? `Highest: ${auction.highestBid} cr from ${nameOf(view, auction.highestBidderId)}`
                        : 'No bids yet' }), _jsxs("div", { className: "row", style: { marginTop: 10 }, children: [_jsx("input", { type: "number", min: minimum, max: myCash, value: amount, onChange: (event) => setAmount(Number(event.target.value)) }), _jsx("button", { type: "button", className: "primary", disabled: amount < minimum || amount > myCash, onClick: () => void send({ type: 'BID', teamId: me.id, amount }), children: "Bid" })] }), _jsxs("p", { className: "muted", children: ["You hold ", myCash, " cr. A bid is reserved until the auction closes."] }), _jsx(Countdown, { deadline: auction.deadline, now: now, total: PHASE_SECONDS.auction })] }) }));
}
function MysteryModal({ view, now }) {
    const me = view.me;
    const turn = view.turn;
    if (!me || !turn || turn.resolveIndex === null)
        return null;
    const isBlackMarket = turn.resolveIndex === 15;
    const cost = isBlackMarket ? 100 : 50;
    return (_jsx("div", { className: "backdrop", children: _jsxs("div", { className: "modal", children: [_jsx("h3", { children: isBlackMarket ? 'Black Market' : 'Mystery Box' }), _jsx("p", { className: "muted", children: isBlackMarket
                        ? `Pay ${cost} cr for one power card, hidden until you buy it.`
                        : `Pay ${cost} cr to open: often nothing, sometimes credits, sometimes a power card.` }), _jsxs("div", { className: "row", style: { marginTop: 12 }, children: [_jsxs("button", { type: "button", className: "primary", onClick: () => void send({ type: 'MYSTERY_CHOICE', teamId: me.id, accept: true }), children: ["Pay ", cost, " cr"] }), _jsx("button", { type: "button", onClick: () => void send({ type: 'MYSTERY_CHOICE', teamId: me.id, accept: false }), children: "Walk away" })] }), _jsx(Countdown, { deadline: turn.deadline, now: now, total: PHASE_SECONDS.mysteryChoice })] }) }));
}
function DiscardModal({ view, now }) {
    const me = view.me;
    const turn = view.turn;
    if (!me || !turn)
        return null;
    return (_jsx("div", { className: "backdrop", children: _jsxs("div", { className: "modal", children: [_jsx("h3", { children: "Choose a card to discard" }), _jsx("p", { className: "muted", children: "A team may hold two power cards. Pick the one to let go." }), _jsx("div", { className: "options", children: me.cards.map((card, i) => (_jsx("button", { type: "button", className: "option", onClick: () => void send({ type: 'DISCARD_CARD', teamId: me.id, card: card }), children: cardLabel(card) }, `${card}-${i}`))) }), _jsx(Countdown, { deadline: turn.deadline, now: now, total: PHASE_SECONDS.cardDiscard }), _jsx("p", { className: "muted", children: "No choice in time discards the new card." })] }) }));
}
function RerollModal({ view, now }) {
    const me = view.me;
    const turn = view.turn;
    if (!me || !turn)
        return null;
    return (_jsx("div", { className: "backdrop", children: _jsxs("div", { className: "modal", children: [_jsx("h3", { children: "Roll again?" }), _jsxs("p", { className: "muted", children: ["You rolled ", turn.dice?.[0], " and ", turn.dice?.[1], ". A Re-roll replaces it, and the second result is final."] }), _jsxs("div", { className: "row", style: { marginTop: 12 }, children: [_jsx("button", { type: "button", className: "primary", onClick: () => void send({ type: 'USE_REROLL', teamId: me.id }), children: "Use Re-roll" }), _jsx("button", { type: "button", onClick: () => void send({ type: 'KEEP_ROLL', teamId: me.id }), children: "Keep this roll" })] }), _jsx(Countdown, { deadline: turn.deadline, now: now, total: PHASE_SECONDS.rerollPrompt })] }) }));
}
function HackathonModal({ view, now }) {
    const me = view.me;
    const question = view.question;
    const hackathon = view.hackathon;
    if (!me || !question || !hackathon)
        return null;
    const alreadyTried = hackathon.attempted.includes(me.id);
    return (_jsx("div", { className: "backdrop", children: _jsxs("div", { className: "modal", children: [_jsx("h3", { children: "Hackathon: every team plays" }), _jsxs("p", { className: "muted", children: ["First correct answer wins 200 cr. One attempt each.", hackathon.winnerId && ` ${nameOf(view, hackathon.winnerId)} got there first.`] }), _jsx("p", { children: question.text }), _jsx("div", { className: "options", children: question.options.map((option, position) => (_jsx("button", { type: "button", className: "option", disabled: alreadyTried || hackathon.winnerId !== null, onClick: () => void send({ type: 'HACKATHON_ANSWER', teamId: me.id, option: position }), children: option }, position))) }), alreadyTried && _jsx("p", { className: "muted", children: "You have used your attempt." }), _jsx(Countdown, { deadline: hackathon.deadline, now: now, total: 120 })] }) }));
}
/** Shown to a team with an open debt, wherever it is on the board. */
export function DebtBanner({ view, now }) {
    const me = view.me;
    if (!me)
        return null;
    const debt = view.debts[me.id];
    if (!debt)
        return null;
    return (_jsxs("div", { className: "panel", style: { borderColor: 'var(--danger)' }, children: [_jsxs("h2", { children: ["You owe ", debt.amount, " cr"] }), _jsx("p", { className: "muted", children: "Mortgage, trade or declare bankruptcy before the window closes. At the deadline your cheapest components are mortgaged automatically." }), _jsx(Countdown, { deadline: debt.deadline, now: now, total: 60 })] }));
}
//# sourceMappingURL=Modals.js.map
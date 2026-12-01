import { jsxs as _jsxs, jsx as _jsx } from "react/jsx-runtime";
import { useState } from 'react';
import { DEFAULT_CHANGE_REQUEST, MIN_TEAMS_TO_START, STAGE_MINUTES } from '@tm/shared';
import { emit, send } from '../socket.js';
import { nameOf } from './Panels.js';
const STAGES = ['BRIEFING', 'PLANNING', 'CHANGE', 'DEMO', 'RESULTS'];
export function HostScreen({ view, role, onSignOut, }) {
    const [teamId, setTeamId] = useState('');
    const [teamName, setTeamName] = useState('');
    const [teamPin, setTeamPin] = useState('');
    const [pinNote, setPinNote] = useState(null);
    const [delta, setDelta] = useState(0);
    const [target, setTarget] = useState('');
    const [detail, setDetail] = useState('');
    const [changeText, setChangeText] = useState(view.room.changeRequest ?? DEFAULT_CHANGE_REQUEST);
    const isOrganiser = role === 'organiser';
    const playing = view.teams.filter((t) => t.status !== 'removed').length;
    return (_jsxs("div", { children: [_jsxs("div", { className: "panel", children: [_jsxs("div", { className: "row", children: [_jsxs("h2", { style: { margin: 0 }, children: ["Room ", view.room.id, " \u2014 ", view.room.stage] }), _jsx("button", { type: "button", onClick: onSignOut, children: "Sign out" })] }), _jsxs("p", { className: "muted", children: [playing, " teams in the room. A room needs at least ", MIN_TEAMS_TO_START, " to start. Timers show the target; you advance each stage yourself."] }), _jsxs("div", { className: "row", style: { flexWrap: 'wrap' }, children: [_jsx("button", { type: "button", className: "primary", disabled: view.room.stage === 'PLAY' || playing < MIN_TEAMS_TO_START, onClick: () => void send({ type: 'START_PLAY' }), children: "Start play" }), view.room.paused ? (_jsx("button", { type: "button", onClick: () => void send({ type: 'RESUME' }), children: "Resume" })) : (_jsx("button", { type: "button", onClick: () => void send({ type: 'PAUSE' }), children: "Pause everything" })), _jsx("button", { type: "button", className: "danger", disabled: view.room.stage !== 'PLAY', onClick: () => {
                                    if (window.confirm('End PLAY now? Debts settle, trades cancel and net worth freezes.')) {
                                        void send({ type: 'END_PLAY' });
                                    }
                                }, children: "End play" })] })] }), isOrganiser && (_jsxs("div", { className: "panel", children: [_jsx("h2", { children: "Stages" }), _jsx("div", { className: "tabs", children: STAGES.map((stage) => (_jsxs("button", { type: "button", className: `tab${view.room.stage === stage ? ' active' : ''}`, onClick: () => void send({ type: 'SET_STAGE', stage }), children: [stage, " (", STAGE_MINUTES[stage], " min)"] }, stage))) }), _jsx("h2", { style: { marginTop: 12 }, children: "Change request" }), _jsx("input", { value: changeText, onChange: (event) => setChangeText(event.target.value) }), _jsx("button", { type: "button", className: "primary full", style: { marginTop: 6 }, onClick: () => void send({ type: 'SET_CHANGE_REQUEST', text: changeText }), children: "Publish to every team" })] })), _jsxs("div", { className: "panel", children: [_jsx("h2", { children: "Teams" }), _jsxs("div", { className: "row", children: [_jsx("input", { placeholder: "Team id", value: teamId, onChange: (event) => setTeamId(event.target.value) }), _jsx("input", { placeholder: "Team name", value: teamName, onChange: (event) => setTeamName(event.target.value) }), _jsx("input", { placeholder: "Team PIN", value: teamPin, onChange: (event) => setTeamPin(event.target.value) }), _jsx("button", { type: "button", disabled: teamId.trim() === '' || teamPin.trim().length < 4 || view.room.stage !== 'LOBBY', onClick: () => {
                                    void (async () => {
                                        const id = teamId.trim();
                                        const ack = await send({ type: 'ADD_TEAM', teamId: id, name: teamName.trim() || id });
                                        if (!ack.ok) {
                                            setPinNote(ack.error?.message ?? 'Could not add that team');
                                            return;
                                        }
                                        const pinned = await emit('team:pin', { teamId: id, pin: teamPin.trim() });
                                        setPinNote(pinned.ok ? `${id} can sign in with that PIN.` : (pinned.error ?? 'PIN not set'));
                                        setTeamId('');
                                        setTeamName('');
                                        setTeamPin('');
                                    })();
                                }, children: "Add" })] }), pinNote && _jsx("p", { className: "muted", children: pinNote }), view.teams.map((team) => (_jsxs("div", { className: "row", style: { marginTop: 6 }, children: [_jsxs("span", { children: [team.name, " \u00B7 ", team.cash, " cr", team.status !== 'active' && _jsx("span", { className: "tag", style: { marginLeft: 6 }, children: team.status })] }), team.status === 'removed' ? (_jsx("button", { type: "button", onClick: () => void send({ type: 'READMIT_TEAM', teamId: team.id }), children: "Re-admit" })) : (_jsx("button", { type: "button", className: "danger", onClick: () => {
                                    if (window.confirm(`Remove ${team.name}? Its components return to the bank and its turns are skipped.`)) {
                                        void send({ type: 'REMOVE_TEAM', teamId: team.id });
                                    }
                                }, children: "Remove" }))] }, team.id))), _jsx("p", { className: "muted", children: "Re-admitting restores nothing automatically. Put anything right with a logged correction." })] }), _jsxs("div", { className: "panel", children: [_jsx("h2", { children: "Logged correction" }), _jsxs("div", { className: "row", children: [_jsxs("select", { value: target, onChange: (event) => setTarget(event.target.value), children: [_jsx("option", { value: "", children: "Pick a team" }), view.teams.map((team) => (_jsx("option", { value: team.id, children: team.name }, team.id)))] }), _jsx("input", { type: "number", value: delta, onChange: (event) => setDelta(Number(event.target.value)) })] }), _jsx("input", { placeholder: "Why", value: detail, onChange: (event) => setDetail(event.target.value), style: { marginTop: 6 } }), _jsx("button", { type: "button", className: "full", style: { marginTop: 6 }, disabled: target === '' || detail.trim() === '', onClick: () => void send({ type: 'HOST_ADJUST_CASH', teamId: target, delta, detail }), children: "Apply and record in the ledger" })] }), _jsxs("div", { className: "panel", children: [_jsx("h2", { children: "Recent ledger" }), view.ledgerTail.slice(-15).reverse().map((entry) => (_jsxs("div", { className: "row", children: [_jsxs("span", { className: "muted", children: [nameOf(view, entry.teamId), " \u00B7 ", entry.reason.replace(/_/g, ' ')] }), _jsxs("span", { style: { color: entry.delta < 0 ? 'var(--danger)' : 'var(--ok)' }, children: [entry.delta > 0 ? '+' : '', entry.delta] })] }, entry.seq)))] })] }));
}
//# sourceMappingURL=HostScreen.js.map
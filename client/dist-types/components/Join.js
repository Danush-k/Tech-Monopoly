import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { Die } from './Dice.js';
export function Join({ onSignIn, error, }) {
    const params = new URLSearchParams(window.location.search);
    const [role, setRole] = useState('team');
    const [roomId, setRoomId] = useState((params.get('room') ?? 'A').toUpperCase());
    const [teamId, setTeamId] = useState('');
    const [secret, setSecret] = useState('');
    const [busy, setBusy] = useState(false);
    const submit = async (event) => {
        event.preventDefault();
        setBusy(true);
        await onSignIn({
            role,
            roomId,
            ...(role === 'team' ? { teamId } : {}),
            secret,
        });
        setBusy(false);
    };
    return (_jsxs("div", { className: "join-page", children: [_jsxs("div", { className: "join-hero", children: [_jsx("div", { className: "join-die-float", "aria-hidden": "true", children: _jsx(Die, { value: 5 }) }), _jsxs("h1", { className: "join-title", children: ["TECH ", _jsx("em", { children: "MONOPOLY" })] }), _jsx("p", { className: "join-sub", children: "Build the Campus Event Hub \u00B7 Roll, Trade & Ship" })] }), _jsxs("form", { className: "join-card", onSubmit: (event) => void submit(event), children: [role !== 'organiser' && (_jsxs("div", { className: "join-rooms", role: "group", "aria-label": "Room", children: [['A', 'B'].map((code) => (_jsxs("button", { type: "button", className: `room-pill${roomId === code ? ' active' : ''}`, onClick: () => setRoomId(code), children: ["Room ", code] }, code))), _jsx("input", { id: "join-room", "aria-label": "Custom room code", className: "room-custom", value: roomId, maxLength: 8, onChange: (event) => setRoomId(event.target.value.toUpperCase()), placeholder: "Room" })] })), role === 'team' && (_jsx("input", { id: "join-team", "aria-label": "Team ID", className: "join-input", value: teamId, onChange: (event) => setTeamId(event.target.value), placeholder: "Team ID (e.g. T1)", autoFocus: true })), role !== 'spectator' && (_jsx("input", { id: "join-secret", "aria-label": role === 'team' ? 'Team PIN' : 'Passcode', className: "join-input", type: "password", value: secret, onChange: (event) => setSecret(event.target.value), placeholder: role === 'team' ? 'Team PIN' : `${role[0].toUpperCase()}${role.slice(1)} passcode` })), error && _jsx("p", { className: "join-error", children: error }), _jsx("button", { type: "submit", className: "join-play-btn", disabled: busy, children: busy ? 'Joining...' : role === 'team' ? '» Play' : `» Join as ${role}` }), _jsx("div", { className: "join-roles", role: "group", "aria-label": "Role", children: [
                            ['team', 'Player'],
                            ['spectator', 'Spectator'],
                            ['judge', 'Judge'],
                            ['host', 'Host'],
                            ['organiser', 'Organiser'],
                        ].map(([value, label]) => (_jsx("button", { type: "button", className: `role-chip${role === value ? ' active' : ''}`, onClick: () => setRole(value), children: label }, value))) })] }), _jsxs("div", { className: "join-ambient", "aria-hidden": "true", children: [_jsx("span", { children: "\uD83D\uDE80" }), _jsx("span", { children: "\uD83C\uDF81" }), _jsx("span", { children: "\u2753" }), _jsx("span", { children: "\u26A1" }), _jsx("span", { children: "\uD83D\uDCB3" }), _jsx("span", { children: "\uD83D\uDEE1\uFE0F" })] })] }));
}
//# sourceMappingURL=Join.js.map
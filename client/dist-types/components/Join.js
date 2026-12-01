import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useState } from 'react';
export function Join({ onSignIn, error, }) {
    const params = new URLSearchParams(window.location.search);
    const [role, setRole] = useState('team');
    const [roomId, setRoomId] = useState(params.get('room') ?? 'A');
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
    return (_jsx("div", { style: { display: 'grid', placeItems: 'center', height: '100%', padding: 16 }, children: _jsxs("form", { className: "panel", style: { width: 'min(420px, 100%)' }, onSubmit: (event) => void submit(event), children: [_jsxs("h1", { className: "logo", children: ["Tech ", _jsx("em", { children: "Monopoly" })] }), _jsx("p", { className: "muted", children: "Campus Event Hub \u2014 sign in to your room." }), _jsx("label", { className: "muted", htmlFor: "join-role", children: "I am a" }), _jsxs("select", { id: "join-role", value: role, onChange: (event) => setRole(event.target.value), children: [_jsx("option", { value: "team", children: "Team" }), _jsx("option", { value: "spectator", children: "Spectator" }), _jsx("option", { value: "judge", children: "Judge" }), _jsx("option", { value: "host", children: "Host" }), _jsx("option", { value: "organiser", children: "Organiser" })] }), role !== 'organiser' && (_jsxs(_Fragment, { children: [_jsx("label", { className: "muted", htmlFor: "join-room", style: { marginTop: 8, display: 'block' }, children: "Room code" }), _jsx("input", { id: "join-room", value: roomId, onChange: (event) => setRoomId(event.target.value.toUpperCase()) })] })), role === 'team' && (_jsxs(_Fragment, { children: [_jsx("label", { className: "muted", htmlFor: "join-team", style: { marginTop: 8, display: 'block' }, children: "Team name" }), _jsx("input", { id: "join-team", value: teamId, onChange: (event) => setTeamId(event.target.value), placeholder: "e.g. T1" })] })), role !== 'spectator' && (_jsxs(_Fragment, { children: [_jsx("label", { className: "muted", htmlFor: "join-secret", style: { marginTop: 8, display: 'block' }, children: role === 'team' ? 'Team PIN' : 'Passcode' }), _jsx("input", { id: "join-secret", type: "password", value: secret, onChange: (event) => setSecret(event.target.value) })] })), error && _jsx("p", { style: { color: 'var(--danger)' }, children: error }), _jsx("button", { type: "submit", className: "primary full", style: { marginTop: 12 }, disabled: busy, children: busy ? 'Signing in...' : 'Join' })] }) }));
}
//# sourceMappingURL=Join.js.map
import { io } from 'socket.io-client';
const SERVER = import.meta.env['VITE_TM_SERVER'] ?? '';
const TOKEN_KEY = 'tm.session';
let socket = null;
let counter = 0;
export function connect() {
    socket ??= io(SERVER, { transports: ['websocket', 'polling'] });
    return socket;
}
export function storedSession() {
    try {
        const raw = localStorage.getItem(TOKEN_KEY);
        return raw ? JSON.parse(raw) : null;
    }
    catch {
        return null;
    }
}
export function rememberSession(session) {
    try {
        localStorage.setItem(TOKEN_KEY, JSON.stringify(session));
    }
    catch {
        // Private windows block storage; the session simply will not survive a reload.
    }
}
export function forgetSession() {
    try {
        localStorage.removeItem(TOKEN_KEY);
    }
    catch {
        // Nothing to do.
    }
}
/** Every command carries a fresh id, so a retry after a dropped socket is safe. */
export function nextCommandId() {
    counter += 1;
    return `${Date.now().toString(36)}-${counter}`;
}
export function send(command) {
    return new Promise((resolve) => {
        connect().emit('command', { commandId: nextCommandId(), command }, (ack) => {
            resolve(ack ?? { ok: false, error: { code: 'NO_ACK', message: 'No reply from the server' } });
        });
    });
}
export function emit(event, payload) {
    return new Promise((resolve) => {
        connect().emit(event, payload, (reply) => resolve(reply));
    });
}
//# sourceMappingURL=socket.js.map
import { useCallback, useEffect, useRef, useState } from 'react';
import { connect, emit, forgetSession, rememberSession, storedSession } from './socket.js';
const MAX_LOG = 60;
export function useGame() {
    const [session, setSession] = useState(storedSession());
    const [view, setView] = useState(null);
    const [log, setLog] = useState([]);
    const [connected, setConnected] = useState(false);
    const [error, setError] = useState(null);
    /** Difference between the server clock and this browser's, in milliseconds. */
    const skew = useRef(0);
    useEffect(() => {
        const socket = connect();
        const onConnect = () => {
            setConnected(true);
            const saved = storedSession();
            if (saved) {
                void emit('resume', { token: saved.token }).then((reply) => {
                    if (!reply?.ok) {
                        forgetSession();
                        setSession(null);
                    }
                });
            }
        };
        const onDisconnect = () => setConnected(false);
        const onState = (next) => {
            skew.current = next.room.serverTime - Date.now();
            setView(next);
        };
        const onEvents = (events) => {
            setLog((previous) => [...previous, ...events].slice(-MAX_LOG));
        };
        socket.on('connect', onConnect);
        socket.on('disconnect', onDisconnect);
        socket.on('state', onState);
        socket.on('events', onEvents);
        if (socket.connected)
            onConnect();
        return () => {
            socket.off('connect', onConnect);
            socket.off('disconnect', onDisconnect);
            socket.off('state', onState);
            socket.off('events', onEvents);
        };
    }, []);
    const signIn = useCallback(async (payload) => {
        const reply = await emit('login', payload);
        if (!reply?.ok) {
            setError(reply?.error ?? 'Could not sign in');
            return false;
        }
        const next = {
            token: reply.token,
            role: reply.role,
            ...(reply.roomId ? { roomId: reply.roomId } : {}),
            ...(reply.teamId ? { teamId: reply.teamId } : {}),
        };
        rememberSession(next);
        setSession(next);
        setError(null);
        return true;
    }, []);
    const signOut = useCallback(() => {
        forgetSession();
        setSession(null);
        setView(null);
    }, []);
    /** Server time, so every countdown on every screen agrees. */
    const serverNow = useCallback(() => Date.now() + skew.current, []);
    return { session, view, log, connected, error, setError, signIn, signOut, serverNow };
}
/** Re-renders a few times a second so countdowns tick smoothly. */
export function useTicker(intervalMs = 250) {
    const [, setTick] = useState(0);
    useEffect(() => {
        const id = setInterval(() => setTick((n) => n + 1), intervalMs);
        return () => clearInterval(id);
    }, [intervalMs]);
    return Date.now();
}
//# sourceMappingURL=useGame.js.map
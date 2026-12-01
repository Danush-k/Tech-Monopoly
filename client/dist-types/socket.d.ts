import { type Socket } from 'socket.io-client';
import type { Command } from '@tm/shared';
export interface Session {
    token: string;
    role: string;
    roomId?: string;
    teamId?: string;
}
export interface CommandAck {
    ok: boolean;
    duplicate?: boolean;
    error?: {
        code: string;
        message: string;
    };
}
export declare function connect(): Socket;
export declare function storedSession(): Session | null;
export declare function rememberSession(session: Session): void;
export declare function forgetSession(): void;
/** Every command carries a fresh id, so a retry after a dropped socket is safe. */
export declare function nextCommandId(): string;
export declare function send(command: Command): Promise<CommandAck>;
export declare function emit<T>(event: string, payload: unknown): Promise<T>;
//# sourceMappingURL=socket.d.ts.map
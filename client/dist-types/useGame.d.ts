import type { GameEvent } from '@tm/shared';
import { type Session } from './socket.js';
/** The shape the server sends; mirrored from the server's view module. */
export interface ClientView {
    room: {
        id: string;
        name: string;
        stage: string;
        settings: {
            maxTeams: number;
            privateRoom: boolean;
            turnLimitSeconds: number;
            startingCash: number;
        };
        paused: boolean;
        serverTime: number;
        playStartedAt: number | null;
        changeRequest: string | null;
    };
    teams: {
        id: string;
        name: string;
        members: string[];
        cash: number;
        position: number;
        status: string;
        order: number;
        connected: boolean;
        cardCount: number;
        armedDouble: boolean;
        twistCount: number;
        hasMission: boolean;
        duelsWon: number;
        tradesCompleted: number;
    }[];
    turnOrder: string[];
    properties: Record<number, {
        index: number;
        ownerId: string | null;
        mortgaged: boolean;
        locked: boolean;
    }>;
    licences: {
        teamId: string;
        index: number;
    }[];
    turn: {
        round: number;
        teamId: string;
        phase: string;
        deadline: number;
        dice: [number, number] | null;
        bonusRollUsed?: boolean;
        resolveKind: string | null;
        resolveIndex: number | null;
        rentAmount: number | null;
    } | null;
    auction: {
        index: number;
        excludedTeamId: string;
        openingBid: number;
        highestBid: number | null;
        highestBidderId: string | null;
        deadline: number;
    } | null;
    debts: Record<string, {
        teamId: string;
        amount: number;
        deadline: number;
        creditorId: string | null;
    }>;
    trades: {
        id: string;
        fromTeamId: string;
        toTeamId: string;
        status: string;
        deadline: number;
        note: string;
        counters: number;
        broadcast: boolean;
        from: {
            cash: number;
            components: number[];
            cards: string[];
        };
        to: {
            cash: number;
            components: number[];
            cards: string[];
        };
        responses: {
            teamId: string;
            cash: number;
            accepted: boolean;
            at: number;
        }[];
    }[];
    market: Record<string, number>;
    marketShifted: boolean;
    chat: {
        id: string;
        teamId: string | null;
        authorName: string;
        text: string;
        at: number;
        deleted: boolean;
    }[];
    hackathon: {
        deadline: number;
        attempted: string[];
        winnerId: string | null;
    } | null;
    netWorthFrozen: Record<string, number> | null;
    question: {
        id: string;
        type: string;
        text: string;
        options: string[];
        hiddenOptions: number[];
        deadline: number;
    } | null;
    me: {
        id: string;
        cards: string[];
        mission: string | null;
        twists: string[];
        correctAnswers: number;
    } | null;
    ledgerTail: {
        seq: number;
        teamId: string;
        delta: number;
        reason: string;
        detail: string;
        at: number;
    }[];
    submissions: ClientSubmission[];
    scoring: Record<string, {
        changeMarks: number;
        twistsVerified: number;
        combosConfirmed: string[];
        demoMarks: number;
    }>;
    standings: {
        teamId: string;
        provisional: number;
        final: number;
        passedFeatures: number;
        netWorth: number;
        tied: boolean;
    }[];
}
export interface ClientSubmission {
    teamId: string;
    index: number;
    status: string;
    plan: string;
    design: string;
    buildLink: string;
    buildPrompts: string;
    testNormal: string;
    testFailure: string;
    explainMemberId: string | null;
    submittedAt: number | null;
    approvedAt: number | null;
    autoApproved: boolean;
    judgeComment: string;
    marks: Record<string, number>;
    passTestYes: boolean;
    scoredByJudgeId: string | null;
    history: {
        at: number;
        judgeId: string;
        action: string;
        detail: string;
    }[];
}
export declare function useGame(): {
    session: Session | null;
    view: ClientView | null;
    log: GameEvent[];
    connected: boolean;
    error: string | null;
    setError: import("react").Dispatch<import("react").SetStateAction<string | null>>;
    signIn: (payload: {
        role: string;
        roomId?: string;
        teamId?: string;
        secret: string;
    }) => Promise<boolean>;
    signOut: () => void;
    serverNow: () => number;
};
/** Re-renders a few times a second so countdowns tick smoothly. */
export declare function useTicker(intervalMs?: number): number;
//# sourceMappingURL=useGame.d.ts.map
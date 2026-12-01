import type { ClientView } from '../useGame.js';
export declare function LeftPanel({ view, onOpenTrades }: {
    view: ClientView;
    onOpenTrades: () => void;
}): JSX.Element;
export declare function RightPanel({ view, onCreateTrade, onViewTrade, }: {
    view: ClientView;
    onCreateTrade: () => void;
    onViewTrade: (threadId: string) => void;
}): JSX.Element;
export declare function nameOf(view: ClientView, teamId: string): string;
export declare function cardLabel(card: string): string;
//# sourceMappingURL=Panels.d.ts.map
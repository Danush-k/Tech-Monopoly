import type { ClientView } from '../useGame.js';
export declare const APPEARANCE_PALETTE: readonly ["#a3e635", "#facc15", "#fb923c", "#ef4444", "#60a5fa", "#38bdf8", "#14b8a6", "#4ade80", "#a87654", "#c026d3", "#f472b6", "#6366f1"];
export declare function getSavedAppearance(teamId: string): string | null;
export declare function saveAppearance(teamId: string, colour: string): void;
export declare function teamColour(order: number, teamId?: string): string;
export declare function teamInitials(name: string): string;
interface BoardProps {
    view: ClientView;
    selectedTile?: number | null;
    onSelectTile: (index: number) => void;
    onCloseTile?: () => void;
    onMovingChange?: (moving: boolean) => void;
    selectedColour?: string | null;
    children: React.ReactNode;
}
export declare const Board: import("react").NamedExoticComponent<BoardProps>;
export {};
//# sourceMappingURL=Board.d.ts.map
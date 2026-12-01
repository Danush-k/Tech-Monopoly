import type { ClientView } from '../useGame.js';
export declare function teamColour(order: number): string;
interface BoardProps {
    view: ClientView;
    onSelectTile: (index: number) => void;
    children: React.ReactNode;
}
export declare function Board({ view, onSelectTile, children }: BoardProps): JSX.Element;
export {};
//# sourceMappingURL=Board.d.ts.map
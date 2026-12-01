import type { ClientView } from '../useGame.js';
export interface TilePopoverAnchor {
    style: React.CSSProperties;
    caretSide: 'top' | 'bottom' | 'left' | 'right';
    caretPos: number;
}
/** The anchored property info popover shown when a tile is clicked. */
export declare function TileCard({ view, index, anchor, onClose, }: {
    view: ClientView;
    index: number;
    anchor: TilePopoverAnchor;
    onClose: () => void;
}): JSX.Element;
//# sourceMappingURL=TileCard.d.ts.map
import type { TileIndex } from '@tm/shared';
/** Unique, role-accurate multi-color game-art SVG logo for each of the 24 components. */
export declare function ComponentLogo({ index, size, }: {
    index: TileIndex;
    size?: number;
}): JSX.Element;
/** Custom SVG emblem for the 4 board corner tiles. */
export declare function CornerLogo({ corner }: {
    corner: string;
}): JSX.Element;
/** Custom glossy game-art icons for mystery tiles (Secret Mission keeps its crystal ball). */
export declare function MysteryLogo({ mystery }: {
    mystery: string;
}): JSX.Element | null;
//# sourceMappingURL=ComponentLogo.d.ts.map
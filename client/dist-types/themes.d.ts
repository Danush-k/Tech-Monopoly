export interface BgTheme {
    id: string;
    label: string;
    hint: string;
    swatch: string;
    vars: {
        bg: string;
        glow: string;
        panel: string;
        centre: string;
        tile: string;
        line: string;
        text?: string;
        muted?: string;
    };
}
export declare const BG_THEMES: readonly BgTheme[];
export declare function getSavedBgTheme(): string;
export declare function applyBgTheme(id: string): void;
//# sourceMappingURL=themes.d.ts.map
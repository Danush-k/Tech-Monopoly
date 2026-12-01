export const BG_THEMES = [
    {
        id: 'pcb_teal',
        label: 'PCB Teal',
        hint: 'Cool silicon undertones reduce eye strain',
        swatch: '#0e1b1f',
        vars: {
            bg: '#0e1b1f',
            glow: '#153138',
            panel: '#16292f',
            centre: '#0f2127',
            tile: '#17323a',
            line: '#24424a',
        },
    },
    {
        id: 'cyber_navy',
        label: 'Cyber Navy',
        hint: 'Deep IoT navy for focus & crisp contrast',
        swatch: '#0a1120',
        vars: {
            bg: '#0a1120',
            glow: '#13223d',
            panel: '#121b2e',
            centre: '#0c1527',
            tile: '#18243b',
            line: '#253554',
        },
    },
    {
        id: 'circuit_slate',
        label: 'Circuit Slate',
        hint: 'Neutral graphite with zero color bias',
        swatch: '#0f141c',
        vars: {
            bg: '#0f141c',
            glow: '#1b2433',
            panel: '#171d27',
            centre: '#121821',
            tile: '#1d2532',
            line: '#2b3648',
        },
    },
    {
        id: 'strategy_indigo',
        label: 'Strategy Indigo',
        hint: 'Royal indigo for competitive board energy',
        swatch: '#100e24',
        vars: {
            bg: '#100e24',
            glow: '#1d1942',
            panel: '#191636',
            centre: '#14112c',
            tile: '#211d45',
            line: '#312b61',
        },
    },
    {
        id: 'emerald_felt',
        label: 'Emerald Felt',
        hint: 'Classic tabletop green for long-session comfort',
        swatch: '#0a1c14',
        vars: {
            bg: '#091811',
            glow: '#133325',
            panel: '#10241b',
            centre: '#0c1f17',
            tile: '#153024',
            line: '#224a38',
        },
    },
    {
        id: 'obsidian_plum',
        label: 'Obsidian Plum',
        hint: 'Warm dark espresso-plum for rich contrast',
        swatch: '#18101a',
        vars: {
            bg: '#140e16',
            glow: '#2b1b30',
            panel: '#1e1522',
            centre: '#17101a',
            tile: '#271c2c',
            line: '#3b2b42',
        },
    },
    {
        id: 'oceanic_cobalt',
        label: 'Oceanic Cobalt',
        hint: 'Deep maritime cobalt for calm clarity',
        swatch: '#0a1c36',
        vars: {
            bg: '#081426',
            glow: '#11294d',
            panel: '#0e203b',
            centre: '#0b1a30',
            tile: '#142a4c',
            line: '#22406e',
        },
    },
    {
        id: 'carbon_titanium',
        label: 'Carbon Matte',
        hint: 'Pure matte carbon so colors read 100% true',
        swatch: '#16161a',
        vars: {
            bg: '#111114',
            glow: '#222229',
            panel: '#19191e',
            centre: '#141418',
            tile: '#202027',
            line: '#31313c',
        },
    },
    {
        id: 'crimson_velvet',
        label: 'Crimson Velvet',
        hint: 'Deep burgundy tabletop for high drama',
        swatch: '#29121a',
        vars: {
            bg: '#1a0d12',
            glow: '#361823',
            panel: '#241219',
            centre: '#1f0f15',
            tile: '#2e1821',
            line: '#472533',
        },
    },
    {
        id: 'amber_bronze',
        label: 'Amber Bronze',
        hint: 'Warm dark espresso-bronze studio feel',
        swatch: '#261d12',
        vars: {
            bg: '#17120b',
            glow: '#2e2416',
            panel: '#211a10',
            centre: '#1c160e',
            tile: '#2b2215',
            line: '#423421',
        },
    },
    {
        id: 'arctic_cyan',
        label: 'Arctic Cyan',
        hint: 'Crisp deep-ice cyan for sharp readability',
        swatch: '#0d2530',
        vars: {
            bg: '#08171f',
            glow: '#113040',
            panel: '#0f232e',
            centre: '#0b1c26',
            tile: '#142e3c',
            line: '#214659',
        },
    },
    {
        id: 'forest_pine',
        label: 'Forest Pine',
        hint: 'Deep Nordic pine for relaxed focus',
        swatch: '#102418',
        vars: {
            bg: '#0b1610',
            glow: '#163022',
            panel: '#122118',
            centre: '#0e1b14',
            tile: '#182b20',
            line: '#264232',
        },
    },
];
const THEME_KEY = 'tm.bgTheme';
export function getSavedBgTheme() {
    try {
        const saved = localStorage.getItem(THEME_KEY);
        if (saved && BG_THEMES.some((t) => t.id === saved))
            return saved;
    }
    catch {
        // ignore storage errors
    }
    return 'pcb_teal';
}
export function applyBgTheme(id) {
    const theme = BG_THEMES.find((t) => t.id === id) ?? BG_THEMES[0];
    if (typeof document !== 'undefined') {
        const root = document.documentElement.style;
        root.setProperty('--bg', theme.vars.bg);
        root.setProperty('--glow', theme.vars.glow);
        root.setProperty('--panel', theme.vars.panel);
        root.setProperty('--centre', theme.vars.centre);
        root.setProperty('--tile', theme.vars.tile);
        root.setProperty('--line', theme.vars.line);
        root.setProperty('--text', theme.vars.text ?? '#eaf4f2');
        root.setProperty('--muted', theme.vars.muted ?? '#9ab4b8');
    }
    try {
        localStorage.setItem(THEME_KEY, theme.id);
    }
    catch {
        // ignore storage errors
    }
}
//# sourceMappingURL=themes.js.map
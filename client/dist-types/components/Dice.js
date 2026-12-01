import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
const PIPS = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
};
export function Die({ value }) {
    const pips = PIPS[value] ?? [];
    return (_jsx("div", { className: "die", role: "img", "aria-label": `Die showing ${value}`, children: Array.from({ length: 9 }, (_, cell) => (_jsx("span", { children: pips.includes(cell) ? _jsx("span", { className: "pip" }) : null }, cell))) }));
}
export function Dice({ dice }) {
    const pair = dice ?? [1, 1];
    return (_jsxs("div", { className: "dice", children: [_jsx(Die, { value: pair[0] }), _jsx(Die, { value: pair[1] })] }));
}
//# sourceMappingURL=Dice.js.map
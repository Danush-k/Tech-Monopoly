import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { DEMO_FINALISTS } from '@tm/shared';
import { teamColour, teamInitials } from './Board.js';
import { nameOf } from './Panels.js';
/** Standings, shown to two decimals and compared unrounded on the server. */
export function Results({ view }) {
    const standings = view.standings;
    const finalists = standings.slice(0, DEMO_FINALISTS);
    const leader = standings[0];
    const leaderTeam = leader ? view.teams.find((t) => t.id === leader.teamId) : undefined;
    const propCounts = new Map();
    for (const prop of Object.values(view.properties)) {
        if (prop.ownerId)
            propCounts.set(prop.ownerId, (propCounts.get(prop.ownerId) ?? 0) + 1);
    }
    const licenceCounts = new Map();
    for (const lic of view.licences) {
        licenceCounts.set(lic.teamId, (licenceCounts.get(lic.teamId) ?? 0) + 1);
    }
    return (_jsxs("div", { className: "stack", children: [leader && leaderTeam && (_jsx("div", { className: "panel winner-banner", children: _jsxs("div", { className: "row", children: [_jsxs("div", { className: "row", style: { gap: 10 }, children: [_jsx("span", { className: "team-badge", style: { background: teamColour(leaderTeam.order, leaderTeam.id), width: 32, height: 32, fontSize: 14 }, children: teamInitials(leaderTeam.name) }), _jsxs("div", { children: [_jsxs("div", { style: { fontWeight: 800, fontSize: 16 }, children: ["\uD83C\uDFC6 Leading: ", leaderTeam.name] }), _jsxs("div", { className: "muted", children: ["Final score ", leader.final.toFixed(2), " \u00B7 ", leader.passedFeatures, " passed features \u00B7 ", leader.netWorth, " cr net worth"] })] })] }), _jsx("span", { className: "tag", style: { borderColor: 'var(--accent)', color: 'var(--accent)' }, children: view.room.stage })] }) })), _jsxs("div", { className: "panel", children: [_jsxs("h2", { children: ["Standings \u2014 ", view.room.name] }), _jsxs("p", { className: "muted", children: ["Provisional = 0.7 \u00D7 build + 0.3 \u00D7 wealth. The top ", DEMO_FINALISTS, " across both rooms demo; demo marks are added to their provisional score."] }), _jsxs("table", { style: { width: '100%', borderCollapse: 'collapse' }, children: [_jsx("thead", { children: _jsxs("tr", { style: { textAlign: 'left', color: 'var(--muted)', fontSize: 12 }, children: [_jsx("th", { children: "#" }), _jsx("th", { children: "Team" }), _jsx("th", { children: "Provisional" }), _jsx("th", { children: "Final" }), _jsx("th", { children: "Properties" }), _jsx("th", { children: "Licences" }), _jsx("th", { children: "Passed" }), _jsx("th", { children: "Net worth" })] }) }), _jsx("tbody", { children: standings.map((row, i) => {
                                    const team = view.teams.find((t) => t.id === row.teamId);
                                    return (_jsxs("tr", { style: { borderTop: '1px solid var(--line)' }, children: [_jsx("td", { children: i + 1 }), _jsx("td", { children: _jsxs("span", { className: "row", style: { justifyContent: 'flex-start', gap: 6 }, children: [team && (_jsx("span", { className: "team-badge", style: { background: teamColour(team.order, team.id) }, children: teamInitials(team.name) })), _jsx("span", { children: nameOf(view, row.teamId) }), finalists.includes(row) && _jsx("span", { className: "tag", children: "finalist" }), row.tied && _jsx("span", { className: "tag", children: "tied" })] }) }), _jsx("td", { children: row.provisional.toFixed(2) }), _jsx("td", { children: _jsx("strong", { children: row.final.toFixed(2) }) }), _jsx("td", { children: propCounts.get(row.teamId) ?? 0 }), _jsx("td", { children: licenceCounts.get(row.teamId) ?? 0 }), _jsx("td", { children: row.passedFeatures }), _jsxs("td", { children: [row.netWorth, " cr"] })] }, row.teamId));
                                }) })] }), standings.some((row) => row.tied) && (_jsx("p", { className: "muted", children: "A tie survived every tie-break. The organiser runs a sudden-death question." }))] })] }));
}
//# sourceMappingURL=Results.js.map
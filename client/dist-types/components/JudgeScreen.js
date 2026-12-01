import { jsxs as _jsxs, jsx as _jsx } from "react/jsx-runtime";
import { useState } from 'react';
import { COMBOS, STEP_MARKS, componentAt } from '@tm/shared';
import { send } from '../socket.js';
import { nameOf } from './Panels.js';
const STEPS = Object.keys(STEP_MARKS);
/** The judge queue: oldest first, with the pass test always in view. */
export function JudgeScreen({ view, judgeId }) {
    const waiting = view.submissions
        .filter((s) => s.status === 'PLAN_DESIGN_SENT')
        .sort((a, b) => (a.submittedAt ?? 0) - (b.submittedAt ?? 0));
    const toScore = view.submissions
        .filter((s) => s.status === 'BUILD_SENT' || s.status === 'APPROVED' || s.status === 'SCORED')
        .sort((a, b) => (a.submittedAt ?? 0) - (b.submittedAt ?? 0));
    return (_jsxs("div", { children: [_jsxs("div", { className: "panel", children: [_jsxs("h2", { children: ["Waiting for approval (", waiting.length, ")"] }), _jsx("p", { className: "muted", children: "Oldest first. Anything left for three minutes approves itself; marks still come later." }), waiting.length === 0 && _jsx("p", { className: "muted", children: "Nothing waiting." }), waiting.map((submission) => (_jsx(ApprovalRow, { view: view, submission: submission, judgeId: judgeId }, `${submission.teamId}:${submission.index}`)))] }), _jsxs("div", { className: "panel", children: [_jsxs("h2", { children: ["Scoring (", toScore.length, ")"] }), _jsx("div", { className: "cards-grid", children: toScore.map((submission) => (_jsx(ScoreCard, { view: view, submission: submission, judgeId: judgeId }, `${submission.teamId}:${submission.index}`))) })] }), _jsx(TeamMarks, { view: view, judgeId: judgeId })] }));
}
function ApprovalRow({ view, submission, judgeId, }) {
    const [comment, setComment] = useState('');
    const component = componentAt(submission.index);
    return (_jsxs("div", { className: "trade-col", style: { marginTop: 8 }, children: [_jsxs("strong", { children: [nameOf(view, submission.teamId), " \u2014 ", component?.name] }), _jsxs("p", { className: "muted", children: ["Pass test: ", component?.passTest] }), _jsxs("p", { children: [_jsx("strong", { children: "Plan:" }), " ", submission.plan] }), _jsxs("p", { children: [_jsx("strong", { children: "Design:" }), " ", submission.design] }), _jsxs("div", { className: "row", children: [_jsx("button", { type: "button", className: "primary", onClick: () => void send({ type: 'JUDGE_APPROVE', judgeId, teamId: submission.teamId, index: submission.index }), children: "Approve" }), _jsx("input", { value: comment, placeholder: "What to change", onChange: (event) => setComment(event.target.value) }), _jsx("button", { type: "button", disabled: comment.trim().length === 0, onClick: () => void send({ type: 'JUDGE_RETURN', judgeId, teamId: submission.teamId, index: submission.index, comment }), children: "Return" })] })] }));
}
function ScoreCard({ view, submission, judgeId, }) {
    const component = componentAt(submission.index);
    const [marks, setMarks] = useState(() => ({ ...submission.marks }));
    const [passed, setPassed] = useState(submission.passTestYes);
    const total = STEPS.reduce((sum, step) => sum + Math.min(marks[step] ?? 0, STEP_MARKS[step]), 0);
    return (_jsxs("div", { className: "trade-col", children: [_jsxs("div", { className: "row", children: [_jsxs("strong", { children: [nameOf(view, submission.teamId), " \u2014 ", component?.name] }), _jsx("span", { className: `status ${submission.status}`, children: submission.status.toLowerCase() })] }), _jsxs("p", { className: "muted", children: ["Pass test: ", component?.passTest] }), submission.buildLink && (_jsxs("p", { children: ["Demo: ", _jsx("a", { href: submission.buildLink, target: "_blank", rel: "noreferrer noopener", children: submission.buildLink })] })), _jsxs("p", { className: "muted", children: [_jsx("strong", { children: "Normal case:" }), " ", submission.testNormal || 'not given'] }), _jsxs("p", { className: "muted", children: [_jsx("strong", { children: "Failure case:" }), " ", submission.testFailure || 'not given'] }), _jsxs("p", { className: "muted", children: [_jsx("strong", { children: "Prompts:" }), " ", submission.buildPrompts || 'not given'] }), STEPS.map((step) => (_jsxs("div", { className: "row", children: [_jsxs("label", { className: "muted", htmlFor: `${submission.teamId}-${submission.index}-${step}`, children: [step, " (max ", STEP_MARKS[step], ")"] }), _jsx("input", { id: `${submission.teamId}-${submission.index}-${step}`, type: "number", min: 0, max: STEP_MARKS[step], style: { width: 80 }, value: marks[step] ?? 0, onChange: (event) => setMarks({ ...marks, [step]: Number(event.target.value) }) })] }, step))), _jsxs("label", { className: "row", style: { marginTop: 8 }, children: [_jsx("span", { children: "Pass test met" }), _jsx("input", { type: "checkbox", style: { width: 'auto' }, checked: passed, onChange: (event) => setPassed(event.target.checked) })] }), _jsxs("div", { className: "row", style: { marginTop: 8 }, children: [_jsxs("span", { className: "muted", children: ["Total ", total, " / 100"] }), _jsx("button", { type: "button", className: "primary", onClick: () => void send({
                            type: 'JUDGE_SCORE',
                            judgeId,
                            teamId: submission.teamId,
                            index: submission.index,
                            marks: marks,
                            passTestYes: passed,
                        }), children: "Save marks" })] }), submission.scoredByJudgeId && (_jsxs("p", { className: "muted", children: ["Last scored by ", submission.scoredByJudgeId, submission.history.length > 1 ? ` (${submission.history.length} edits)` : ''] }))] }));
}
function TeamMarks({ view, judgeId }) {
    return (_jsxs("div", { className: "panel", children: [_jsx("h2", { children: "Team marks" }), _jsx("p", { className: "muted", children: "Change request, client twists, combos and the demo." }), view.teams
                .filter((team) => team.status !== 'removed')
                .map((team) => {
                const scoring = view.scoring[team.id];
                return (_jsxs("div", { className: "trade-col", style: { marginTop: 8 }, children: [_jsx("strong", { children: team.name }), _jsxs("div", { className: "row", children: [_jsx("label", { className: "muted", children: "Change request (0-20)" }), _jsx("input", { type: "number", min: 0, max: 20, style: { width: 80 }, defaultValue: scoring?.changeMarks ?? 0, onBlur: (event) => void send({ type: 'JUDGE_CHANGE_SCORE', judgeId, teamId: team.id, marks: Number(event.target.value) }) })] }), _jsxs("div", { className: "row", children: [_jsxs("label", { className: "muted", children: ["Twists verified (0-", team.twistCount, ")"] }), _jsx("input", { type: "number", min: 0, max: team.twistCount, style: { width: 80 }, defaultValue: scoring?.twistsVerified ?? 0, onBlur: (event) => void send({ type: 'JUDGE_VERIFY_TWIST', judgeId, teamId: team.id, count: Number(event.target.value) }) })] }), _jsxs("div", { className: "row", children: [_jsx("label", { className: "muted", children: "Demo (0-10)" }), _jsx("input", { type: "number", min: 0, max: 10, style: { width: 80 }, defaultValue: scoring?.demoMarks ?? 0, onBlur: (event) => void send({ type: 'JUDGE_DEMO_SCORE', judgeId, teamId: team.id, marks: Number(event.target.value) }) })] }), _jsx("p", { className: "muted", style: { margin: '8px 0 4px' }, children: "Combos working as one flow (15 each, two count)" }), COMBOS.map((combo) => (_jsxs("label", { className: "row", children: [_jsxs("span", { children: [combo.name, " \u2014 ", combo.components.map((i) => componentAt(i)?.name).join(', ')] }), _jsx("input", { type: "checkbox", style: { width: 'auto' }, checked: scoring?.combosConfirmed.includes(combo.id) ?? false, onChange: (event) => void send({
                                        type: 'JUDGE_CONFIRM_COMBO',
                                        judgeId,
                                        teamId: team.id,
                                        comboId: combo.id,
                                        confirmed: event.target.checked,
                                    }) })] }, combo.id)))] }, team.id));
            })] }));
}
//# sourceMappingURL=JudgeScreen.js.map
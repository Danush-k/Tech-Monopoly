import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { COMPONENTS, componentAt } from '@tm/shared';
import { send } from '../socket.js';
/** The team's own build tab: one card per component it may build. */
export function BuildScreen({ view }) {
    const me = view.me;
    if (!me)
        return _jsx("p", { className: "muted", children: "Sign in as a team to submit work." });
    const buildable = COMPONENTS.filter((c) => view.properties[c.index]?.ownerId === me.id ||
        view.licences.some((l) => l.teamId === me.id && l.index === c.index));
    return (_jsxs("div", { className: "panel", children: [_jsx("h2", { children: "Build" }), _jsx("p", { className: "muted", children: "You may submit work for anything you own or hold a licence for. Work stays valid if the component is later traded." }), view.room.changeRequest && (_jsxs("div", { className: "panel", style: { borderColor: 'var(--accent)' }, children: [_jsx("h2", { children: "Change request" }), _jsx("p", { children: view.room.changeRequest })] })), buildable.length === 0 && _jsx("p", { className: "muted", children: "Nothing yet. Win a component or buy a licence." }), _jsx("div", { className: "cards-grid", children: buildable.map((component) => (_jsx(SubmissionCard, { view: view, index: component.index, submission: view.submissions.find((s) => s.teamId === me.id && s.index === component.index) }, component.index))) })] }));
}
function SubmissionCard({ view, index, submission, }) {
    const component = componentAt(index);
    const me = view.me;
    const status = submission?.status ?? 'NOT_STARTED';
    const [plan, setPlan] = useState(submission?.plan ?? '');
    const [design, setDesign] = useState(submission?.design ?? '');
    const [buildLink, setBuildLink] = useState(submission?.buildLink ?? '');
    const [buildPrompts, setBuildPrompts] = useState(submission?.buildPrompts ?? '');
    const [testNormal, setTestNormal] = useState(submission?.testNormal ?? '');
    const [testFailure, setTestFailure] = useState(submission?.testFailure ?? '');
    const [error, setError] = useState(null);
    useEffect(() => {
        if (!submission)
            return;
        setPlan((prev) => prev || submission.plan);
        setDesign((prev) => prev || submission.design);
        setBuildLink((prev) => prev || submission.buildLink);
        setBuildPrompts((prev) => prev || submission.buildPrompts);
        setTestNormal((prev) => prev || submission.testNormal);
        setTestFailure((prev) => prev || submission.testFailure);
    }, [submission?.approvedAt]);
    if (!component || !me)
        return null;
    const approved = status === 'APPROVED' || status === 'BUILD_SENT' || status === 'SCORED';
    const sendPlanDesign = async () => {
        const ack = await send({ type: 'SUBMIT_PLAN_DESIGN', teamId: me.id, index, plan, design });
        setError(ack.ok ? null : (ack.error?.message ?? 'Refused'));
    };
    const sendBuild = async () => {
        const ack = await send({
            type: 'SUBMIT_BUILD',
            teamId: me.id,
            index,
            buildLink,
            buildPrompts,
            testNormal,
            testFailure,
        });
        setError(ack.ok ? null : (ack.error?.message ?? 'Refused'));
    };
    return (_jsxs("div", { className: "trade-col", children: [_jsxs("div", { className: "row", children: [_jsx("strong", { children: component.name }), _jsx("span", { className: `status ${status}`, children: status.replace(/_/g, ' ').toLowerCase() })] }), _jsxs("p", { className: "muted", children: ["Pass test: ", component.passTest] }), submission?.judgeComment && (_jsxs("p", { style: { color: 'var(--danger)' }, children: ["Judge: ", submission.judgeComment] })), _jsx("label", { className: "muted", children: "1 Plan \u2014 user need, inputs, outputs (20 marks)" }), _jsx("textarea", { rows: 2, value: plan, onChange: (event) => setPlan(event.target.value) }), _jsx("label", { className: "muted", children: "2 Design \u2014 flow and data fields (20 marks)" }), _jsx("textarea", { rows: 2, value: design, onChange: (event) => setDesign(event.target.value) }), _jsx("button", { type: "button", className: "full", style: { marginTop: 6 }, onClick: () => void sendPlanDesign(), children: "Send plan and design" }), _jsxs("fieldset", { disabled: !approved, style: { border: 0, padding: 0, margin: '10px 0 0' }, children: [_jsx("label", { className: "muted", children: "3 Build \u2014 demo link, https only (25 marks)" }), _jsx("input", { value: buildLink, placeholder: "https://", onChange: (event) => setBuildLink(event.target.value) }), _jsx("label", { className: "muted", children: "Main prompts used" }), _jsx("textarea", { rows: 2, value: buildPrompts, onChange: (event) => setBuildPrompts(event.target.value) }), _jsx("label", { className: "muted", children: "4 Test \u2014 one normal case (20 marks)" }), _jsx("input", { value: testNormal, onChange: (event) => setTestNormal(event.target.value) }), _jsx("label", { className: "muted", children: "One failure case" }), _jsx("input", { value: testFailure, onChange: (event) => setTestFailure(event.target.value) }), _jsx("button", { type: "button", className: "primary full", style: { marginTop: 6 }, onClick: () => void sendBuild(), children: "Send build and tests" }), !approved && _jsx("p", { className: "muted", children: "A judge approves the plan and design first." })] }), error && _jsx("p", { style: { color: 'var(--danger)' }, children: error }), submission?.passTestYes && _jsx("p", { style: { color: 'var(--ok)' }, children: "Pass test: yes" })] }));
}
//# sourceMappingURL=BuildScreen.js.map
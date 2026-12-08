import { useEffect, useState } from 'react';
import { COMPONENTS, PRODUCT_PLAN_MAX_LENGTH, componentAt } from '@tm/shared';
import { send } from '../socket.js';
import { playError, playSend } from '../sound.js';
import type { ClientSubmission, ClientView } from '../useGame.js';
import { ComponentLogo } from './ComponentLogo.js';

/** The team's own build tab: one card per component it may build. */
export function BuildScreen({ view }: { view: ClientView }): JSX.Element {
  const me = view.me;
  if (!me) return <p className="muted">Sign in as a team to submit work.</p>;

  const buildable = COMPONENTS.filter(
    (c) =>
      view.properties[c.index]?.ownerId === me.id ||
      view.licences.some((l) => l.teamId === me.id && l.index === c.index),
  );

  return (
    <>
    <ProductPlanPanel view={view} />
    <div className="panel">
      <h2>Build</h2>
      <p className="muted">
        You may submit work for anything you own or hold a licence for. Work stays valid if the
        component is later traded.
      </p>
      {view.room.changeRequest && (
        <div className="panel" style={{ borderColor: 'var(--accent)' }}>
          <h2>Change request</h2>
          <p>{view.room.changeRequest}</p>
        </div>
      )}
      {buildable.length === 0 && <p className="muted">Nothing yet. Win a component or buy a licence.</p>}
      <div className="cards-grid">
        {buildable.map((component) => (
          <SubmissionCard
            key={component.index}
            view={view}
            index={component.index}
            submission={view.submissions.find((s) => s.teamId === me.id && s.index === component.index)}
          />
        ))}
      </div>
    </div>
    </>
  );
}

/** PLANNING: the team's one overall plan for the app. Required, not scored. */
function ProductPlanPanel({ view }: { view: ClientView }): JSX.Element | null {
  const me = view.me;
  const saved = me?.productPlan ?? null;
  const [text, setText] = useState(saved ?? '');
  const [note, setNote] = useState<string | null>(null);
  const planning = view.room.stage === 'PLANNING';
  if (!me || (!planning && saved === null)) return null;

  const submit = async (): Promise<void> => {
    const reply = await send({ type: 'SUBMIT_PRODUCT_PLAN', teamId: me.id, plan: text });
    if (reply.ok) playSend();
    else playError();
    setNote(reply.ok ? 'Plan sent. You can edit and send again until PLANNING ends.' : (reply.error?.message ?? 'Plan not sent'));
  };

  return (
    <div className="panel" style={planning ? { borderColor: 'var(--accent)' } : undefined}>
      <h2>Product plan</h2>
      {planning ? (
        <>
          <p className="muted">
            One overall plan for your Campus Event Hub: who it is for, the features you will aim for,
            and how they fit together. Required before play, not scored.
          </p>
          <textarea
            rows={6}
            value={text}
            maxLength={PRODUCT_PLAN_MAX_LENGTH}
            onChange={(event) => setText(event.target.value)}
            aria-label="Product plan"
          />
          <div className="row">
            <span className="muted">
              {text.length}/{PRODUCT_PLAN_MAX_LENGTH} {saved !== null && '· sent'}
            </span>
            <button type="button" className="primary" disabled={text.trim() === ''} onClick={() => void submit()}>
              {saved === null ? 'Send plan' : 'Update plan'}
            </button>
          </div>
          {note && <p className="muted">{note}</p>}
        </>
      ) : (
        <p style={{ whiteSpace: 'pre-wrap' }}>{saved}</p>
      )}
    </div>
  );
}

function SubmissionCard({
  view,
  index,
  submission,
}: {
  view: ClientView;
  index: number;
  submission: ClientSubmission | undefined;
}): JSX.Element | null {
  const component = componentAt(index);
  const me = view.me;
  const status = submission?.status ?? 'NOT_STARTED';
  const [plan, setPlan] = useState(submission?.plan ?? '');
  const [design, setDesign] = useState(submission?.design ?? '');
  const [buildLink, setBuildLink] = useState(submission?.buildLink ?? '');
  const [buildPrompts, setBuildPrompts] = useState(submission?.buildPrompts ?? '');
  const [testNormal, setTestNormal] = useState(submission?.testNormal ?? '');
  const [testFailure, setTestFailure] = useState(submission?.testFailure ?? '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!submission) return;
    setPlan((prev) => prev || submission.plan);
    setDesign((prev) => prev || submission.design);
    setBuildLink((prev) => prev || submission.buildLink);
    setBuildPrompts((prev) => prev || submission.buildPrompts);
    setTestNormal((prev) => prev || submission.testNormal);
    setTestFailure((prev) => prev || submission.testFailure);
  }, [submission?.approvedAt]);

  if (!component || !me) return null;
  const approved = status === 'APPROVED' || status === 'BUILD_SENT' || status === 'SCORED';

  const sendPlanDesign = async (): Promise<void> => {
    const ack = await send({ type: 'SUBMIT_PLAN_DESIGN', teamId: me.id, index, plan, design });
    if (ack.ok) playSend();
    else playError();
    setError(ack.ok ? null : (ack.error?.message ?? 'Refused'));
  };

  const sendBuild = async (): Promise<void> => {
    const ack = await send({
      type: 'SUBMIT_BUILD',
      teamId: me.id,
      index,
      buildLink,
      buildPrompts,
      testNormal,
      testFailure,
    });
    if (ack.ok) playSend();
    else playError();
    setError(ack.ok ? null : (ack.error?.message ?? 'Refused'));
  };

  return (
    <div className="trade-col">
      <div className="row">
        <span className="row" style={{ gap: 8 }}>
          <ComponentLogo index={component.index} size={22} />
          <strong>{component.name}</strong>
          <span className={`pill pill-${component.side}`}>{component.side}</span>
        </span>
        <span className={`status ${status}`}>{status.replace(/_/g, ' ').toLowerCase()}</span>
      </div>
      <p className="muted">Pass test: {component.passTest}</p>
      {submission?.judgeComment && (
        <p style={{ color: 'var(--danger)' }}>Judge: {submission.judgeComment}</p>
      )}

      <label className="muted">1 Plan &mdash; user need, inputs, outputs (20 marks)</label>
      <textarea rows={2} value={plan} onChange={(event) => setPlan(event.target.value)} />
      <label className="muted">2 Design &mdash; flow and data fields (20 marks)</label>
      <textarea rows={2} value={design} onChange={(event) => setDesign(event.target.value)} />
      <button type="button" className="full" style={{ marginTop: 6 }} onClick={() => void sendPlanDesign()}>
        Send plan and design
      </button>

      <fieldset disabled={!approved} style={{ border: 0, padding: 0, margin: '10px 0 0' }}>
        <label className="muted">3 Build &mdash; demo link, https only (25 marks)</label>
        <input value={buildLink} placeholder="https://" onChange={(event) => setBuildLink(event.target.value)} />
        <label className="muted">Main prompts used</label>
        <textarea rows={2} value={buildPrompts} onChange={(event) => setBuildPrompts(event.target.value)} />
        <label className="muted">4 Test &mdash; one normal case (20 marks)</label>
        <input value={testNormal} onChange={(event) => setTestNormal(event.target.value)} />
        <label className="muted">One failure case</label>
        <input value={testFailure} onChange={(event) => setTestFailure(event.target.value)} />
        <button type="button" className="primary full" style={{ marginTop: 6 }} onClick={() => void sendBuild()}>
          Send build and tests
        </button>
        {!approved && <p className="muted">A judge approves the plan and design first.</p>}
      </fieldset>

      {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
      {submission?.passTestYes && <p style={{ color: 'var(--ok)' }}>Pass test: yes</p>}
    </div>
  );
}

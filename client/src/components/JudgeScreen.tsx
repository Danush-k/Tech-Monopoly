import { useState } from 'react';
import { COMBOS, STEP_MARKS, componentAt } from '@tm/shared';
import { send } from '../socket.js';
import { playJudgeStamp, playReturned, playStamp, playUiClick } from '../sound.js';
import type { ClientSubmission, ClientView } from '../useGame.js';
import { ComponentLogo } from './ComponentLogo.js';
import { nameOf } from './Panels.js';

const STEPS = Object.keys(STEP_MARKS) as (keyof typeof STEP_MARKS)[];

/** The judge queue: oldest first, with the pass test always in view. */
export function JudgeScreen({ view, judgeId }: { view: ClientView; judgeId: string }): JSX.Element {
  const waiting = view.submissions
    .filter((s) => s.status === 'PLAN_DESIGN_SENT')
    .sort((a, b) => (a.submittedAt ?? 0) - (b.submittedAt ?? 0));
  const toScore = view.submissions
    .filter((s) => s.status === 'BUILD_SENT' || s.status === 'APPROVED' || s.status === 'SCORED')
    .sort((a, b) => (a.submittedAt ?? 0) - (b.submittedAt ?? 0));

  return (
    <div>
      <div className="panel">
        <h2>Waiting for approval ({waiting.length})</h2>
        <p className="muted">
          Oldest first. Anything left for three minutes approves itself; marks still come later.
        </p>
        {waiting.length === 0 && <p className="muted">Nothing waiting.</p>}
        {waiting.map((submission) => (
          <ApprovalRow key={`${submission.teamId}:${submission.index}`} view={view} submission={submission} judgeId={judgeId} />
        ))}
      </div>

      <div className="panel">
        <h2>Scoring ({toScore.length})</h2>
        <div className="cards-grid">
          {toScore.map((submission) => (
            <ScoreCard key={`${submission.teamId}:${submission.index}`} view={view} submission={submission} judgeId={judgeId} />
          ))}
        </div>
      </div>

      <TeamMarks view={view} judgeId={judgeId} />

      <ProductPlans view={view} />
    </div>
  );
}

/** Each team's PLANNING-stage plan, so judges can check builds against what was promised. */
export function ProductPlans({ view }: { view: ClientView }): JSX.Element {
  const teams = view.teams.filter((t) => t.status !== 'removed');
  return (
    <div className="panel">
      <h2>Product plans</h2>
      <p className="muted">Sent during PLANNING. Required, not scored.</p>
      {teams.map((team) => (
        <div key={team.id} style={{ marginTop: 8 }}>
          <strong>{team.name}</strong>
          {view.productPlans[team.id] ? (
            <p style={{ whiteSpace: 'pre-wrap', margin: '4px 0 0' }}>{view.productPlans[team.id]}</p>
          ) : (
            <p className="muted" style={{ margin: '4px 0 0' }}>Not sent yet.</p>
          )}
        </div>
      ))}
    </div>
  );
}

function ApprovalRow({
  view,
  submission,
  judgeId,
}: {
  view: ClientView;
  submission: ClientSubmission;
  judgeId: string;
}): JSX.Element {
  const [comment, setComment] = useState('');
  const component = componentAt(submission.index);
  return (
    <div className="trade-col" style={{ marginTop: 8 }}>
      <div className="row" style={{ justifyContent: 'flex-start', gap: 8 }}>
        {component && <ComponentLogo index={component.index} size={20} />}
        <strong>
          {nameOf(view, submission.teamId)} &mdash; {component?.name}
        </strong>
        {component && <span className={`pill pill-${component.side}`}>{component.side}</span>}
      </div>
      <p className="muted">Pass test: {component?.passTest}</p>
      <p><strong>Plan:</strong> {submission.plan}</p>
      <p><strong>Design:</strong> {submission.design}</p>
      <div className="row">
        <button
          type="button"
          className="primary"
          onClick={() => {
            playJudgeStamp();
            void send({ type: 'JUDGE_APPROVE', judgeId, teamId: submission.teamId, index: submission.index });
          }}
        >
          Approve
        </button>
        <input
          value={comment}
          placeholder="What to change"
          onChange={(event) => setComment(event.target.value)}
        />
        <button
          type="button"
          disabled={comment.trim().length === 0}
          onClick={() => {
            playReturned();
            void send({ type: 'JUDGE_RETURN', judgeId, teamId: submission.teamId, index: submission.index, comment });
          }}
        >
          Return
        </button>
      </div>
    </div>
  );
}

function ScoreCard({
  view,
  submission,
  judgeId,
}: {
  view: ClientView;
  submission: ClientSubmission;
  judgeId: string;
}): JSX.Element {
  const component = componentAt(submission.index);
  const [marks, setMarks] = useState<Record<string, number>>(() => ({ ...submission.marks }));
  const [passed, setPassed] = useState(submission.passTestYes);
  const total = STEPS.reduce((sum, step) => sum + Math.min(marks[step] ?? 0, STEP_MARKS[step]), 0);

  return (
    <div className="trade-col">
      <div className="row">
        <span className="row" style={{ gap: 8 }}>
          {component && <ComponentLogo index={component.index} size={20} />}
          <strong>{nameOf(view, submission.teamId)} &mdash; {component?.name}</strong>
          {component && <span className={`pill pill-${component.side}`}>{component.side}</span>}
        </span>
        <span className={`status ${submission.status}`}>{submission.status.toLowerCase()}</span>
      </div>
      <p className="muted">Pass test: {component?.passTest}</p>
      {submission.buildLink && (
        <p>
          Demo: <a href={submission.buildLink} target="_blank" rel="noreferrer noopener">{submission.buildLink}</a>
        </p>
      )}
      <p className="muted"><strong>Normal case:</strong> {submission.testNormal || 'not given'}</p>
      <p className="muted"><strong>Failure case:</strong> {submission.testFailure || 'not given'}</p>
      <p className="muted"><strong>Prompts:</strong> {submission.buildPrompts || 'not given'}</p>

      {STEPS.map((step) => (
        <div className="row" key={step}>
          <label className="muted" htmlFor={`${submission.teamId}-${submission.index}-${step}`}>
            {step} (max {STEP_MARKS[step]})
          </label>
          <input
            id={`${submission.teamId}-${submission.index}-${step}`}
            type="number"
            min={0}
            max={STEP_MARKS[step]}
            style={{ width: 80 }}
            value={marks[step] ?? 0}
            onChange={(event) => setMarks({ ...marks, [step]: Number(event.target.value) })}
          />
        </div>
      ))}

      <label className="row" style={{ marginTop: 8 }}>
        <span>Pass test met</span>
        <input type="checkbox" style={{ width: 'auto' }} checked={passed} onChange={(event) => setPassed(event.target.checked)} />
      </label>

      <div className="row" style={{ marginTop: 8 }}>
        <span className="muted">Total {total} / 100</span>
        <button
          type="button"
          className="primary"
          onClick={() => {
            playStamp();
            void send({
              type: 'JUDGE_SCORE',
              judgeId,
              teamId: submission.teamId,
              index: submission.index,
              marks: marks as never,
              passTestYes: passed,
            });
          }}
        >
          Save marks
        </button>
      </div>
      {submission.scoredByJudgeId && (
        <p className="muted">
          Last scored by {submission.scoredByJudgeId}
          {submission.history.length > 1 ? ` (${submission.history.length} edits)` : ''}
        </p>
      )}
    </div>
  );
}

function TeamMarks({ view, judgeId }: { view: ClientView; judgeId: string }): JSX.Element {
  return (
    <div className="panel">
      <h2>Team marks</h2>
      <p className="muted">Change request, client twists, combos and the demo.</p>
      {view.teams
        .filter((team) => team.status !== 'removed')
        .map((team) => {
          const scoring = view.scoring[team.id];
          return (
            <div key={team.id} className="trade-col" style={{ marginTop: 8 }}>
              <strong>{team.name}</strong>
              <div className="row">
                <label className="muted">Change request (0-20)</label>
                <input
                  type="number" min={0} max={20} style={{ width: 80 }}
                  defaultValue={scoring?.changeMarks ?? 0}
                  onBlur={(event) => {
                    playUiClick();
                    void send({ type: 'JUDGE_CHANGE_SCORE', judgeId, teamId: team.id, marks: Number(event.target.value) });
                  }}
                />
              </div>
              <div className="row">
                <label className="muted">Twists verified (0-{team.twistCount})</label>
                <input
                  type="number" min={0} max={team.twistCount} style={{ width: 80 }}
                  defaultValue={scoring?.twistsVerified ?? 0}
                  onBlur={(event) => {
                    playUiClick();
                    void send({ type: 'JUDGE_VERIFY_TWIST', judgeId, teamId: team.id, count: Number(event.target.value) });
                  }}
                />
              </div>
              <div className="row">
                <label className="muted">Demo (0-10)</label>
                <input
                  type="number" min={0} max={10} style={{ width: 80 }}
                  defaultValue={scoring?.demoMarks ?? 0}
                  onBlur={(event) => {
                    playUiClick();
                    void send({ type: 'JUDGE_DEMO_SCORE', judgeId, teamId: team.id, marks: Number(event.target.value) });
                  }}
                />
              </div>
              <p className="muted" style={{ margin: '8px 0 4px' }}>Combos working as one flow (15 each, two count)</p>
              {COMBOS.map((combo) => (
                <label className="row" key={combo.id}>
                  <span>
                    {combo.name} &mdash; {combo.components.map((i) => componentAt(i)?.name).join(', ')}
                  </span>
                  <input
                    type="checkbox"
                    style={{ width: 'auto' }}
                    checked={scoring?.combosConfirmed.includes(combo.id) ?? false}
                    onChange={(event) => {
                      if (event.target.checked) playStamp();
                      else playUiClick();
                      void send({
                        type: 'JUDGE_CONFIRM_COMBO',
                        judgeId,
                        teamId: team.id,
                        comboId: combo.id,
                        confirmed: event.target.checked,
                      });
                    }}
                  />
                </label>
              ))}
            </div>
          );
        })}
    </div>
  );
}

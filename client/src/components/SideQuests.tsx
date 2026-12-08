import { useState } from 'react';
import { SIDE_QUEST_MAX_OPEN, SIDE_QUEST_MAX_REWARD, SIDE_QUEST_MIN_REWARD, SIDE_QUEST_TEXT_MAX_LENGTH } from '@tm/shared';
import { send } from '../socket.js';
import { playCancel, playError, playQuestPosted, playSend, playStamp } from '../sound.js';
import type { ClientView, SideQuest } from '../useGame.js';
import { Coins } from './CoinIcon.js';
import { nameOf } from './Panels.js';

const openQuests = (view: ClientView): SideQuest[] => view.sideQuests.filter((q) => q.status === 'open');

/** A team's view: open quests with a Claim button. Hidden when there are none. */
export function TeamQuests({ view }: { view: ClientView }): JSX.Element | null {
  const me = view.me;
  const [note, setNote] = useState<string | null>(null);
  const open = openQuests(view);
  if (open.length === 0) return null;
  return (
    <div className="panel quest-panel">
      <h2>Side quests</h2>
      {open.map((quest) => {
        const claimed = me ? quest.claims.includes(me.id) : false;
        return (
          <div key={quest.id} className="quest-row">
            <div className="quest-text">{quest.text}</div>
            <div className="row">
              <span className="quest-reward"><Coins value={quest.reward} size={12} /></span>
              {me && (
                <button
                  type="button"
                  className={claimed ? '' : 'primary'}
                  disabled={claimed}
                  onClick={() =>
                    void send({ type: 'CLAIM_QUEST', teamId: me.id, questId: quest.id }).then((ack) => {
                      if (ack.ok) playSend();
                      else playError();
                      setNote(ack.ok ? 'Claim sent. The host will check it.' : (ack.error?.message ?? 'Could not claim'));
                    })
                  }
                >
                  {claimed ? 'Waiting for host' : 'We did it'}
                </button>
              )}
            </div>
          </div>
        );
      })}
      {note && <p className="muted" style={{ margin: '4px 0 0', fontSize: 11 }}>{note}</p>}
    </div>
  );
}

/** The host's panel: post quests, approve or reject claims, award or cancel. */
export function HostQuests({ view }: { view: ClientView }): JSX.Element {
  const [text, setText] = useState('');
  const [reward, setReward] = useState(100);
  const [error, setError] = useState<string | null>(null);
  const [awardTo, setAwardTo] = useState<Record<string, string>>({});
  const playing = view.room.stage === 'PLAY';
  const open = openQuests(view);
  const closed = view.sideQuests.filter((q) => q.status !== 'open').slice(-5).reverse();
  const teams = view.teams.filter((t) => t.status !== 'removed');

  const run = (command: Parameters<typeof send>[0]): void => {
    setError(null);
    void send(command).then((ack) => {
      if (!ack.ok) setError(ack.error?.message ?? 'That did not work');
    });
  };

  return (
    <div className="panel">
      <h2>Side quests</h2>
      <p className="muted">
        Post a quick challenge during play, such as &ldquo;first team to show a working login&rdquo;.
        Teams claim it, you check and pay the reward. Open quests close when play ends.
      </p>
      <div className="row" style={{ gap: 6 }}>
        <input
          placeholder="Challenge"
          value={text}
          maxLength={SIDE_QUEST_TEXT_MAX_LENGTH}
          onChange={(event) => setText(event.target.value)}
        />
        <input
          type="number"
          aria-label="Reward"
          style={{ width: 90 }}
          min={SIDE_QUEST_MIN_REWARD}
          max={SIDE_QUEST_MAX_REWARD}
          step={10}
          value={reward}
          onChange={(event) => setReward(Number(event.target.value))}
        />
        <button
          type="button"
          className="primary"
          disabled={!playing || text.trim() === '' || open.length >= SIDE_QUEST_MAX_OPEN}
          title={playing ? undefined : 'Side quests run during PLAY'}
          onClick={() => {
            playQuestPosted();
            run({ type: 'POST_QUEST', text, reward });
            setText('');
          }}
        >
          Post
        </button>
      </div>
      <p className="muted" style={{ fontSize: 11 }}>
        Reward {SIDE_QUEST_MIN_REWARD}&ndash;{SIDE_QUEST_MAX_REWARD} coins. Up to {SIDE_QUEST_MAX_OPEN} open at once.
      </p>
      {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}

      {open.map((quest) => (
        <div key={quest.id} className="quest-row">
          <div className="row">
            <strong>{quest.text}</strong>
            <span className="quest-reward"><Coins value={quest.reward} size={12} /></span>
          </div>
          {quest.claims.length === 0 ? (
            <span className="muted" style={{ fontSize: 12 }}>No claims yet.</span>
          ) : (
            quest.claims.map((teamId) => (
              <div key={teamId} className="row" style={{ gap: 6 }}>
                <span>{nameOf(view, teamId)} says they did it</span>
                <span className="row" style={{ gap: 4 }}>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      playStamp();
                      run({ type: 'AWARD_QUEST', questId: quest.id, teamId });
                    }}
                  >
                    Award
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playCancel();
                      run({ type: 'REJECT_QUEST_CLAIM', questId: quest.id, teamId });
                    }}
                  >
                    Not yet
                  </button>
                </span>
              </div>
            ))
          )}
          <div className="row" style={{ gap: 6, marginTop: 4 }}>
            <select
              aria-label="Award to team"
              value={awardTo[quest.id] ?? ''}
              onChange={(event) => setAwardTo({ ...awardTo, [quest.id]: event.target.value })}
            >
              <option value="">Award directly to…</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={!awardTo[quest.id]}
              onClick={() => {
                playStamp();
                run({ type: 'AWARD_QUEST', questId: quest.id, teamId: awardTo[quest.id]! });
              }}
            >
              Award
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => {
                playCancel();
                run({ type: 'CANCEL_QUEST', questId: quest.id });
              }}
            >
              Cancel quest
            </button>
          </div>
        </div>
      ))}

      {closed.length > 0 && (
        <div style={{ marginTop: 8 }}>
          {closed.map((quest) => (
            <div key={quest.id} className="muted" style={{ fontSize: 12 }}>
              {quest.status === 'done' && quest.winnerId
                ? `✓ ${quest.text}: ${nameOf(view, quest.winnerId)} won ${quest.reward}`
                : `✗ ${quest.text}: cancelled`}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Big, read-only list for the projector. */
export function ProjectorQuests({ view }: { view: ClientView }): JSX.Element | null {
  const open = openQuests(view);
  const lastDone = [...view.sideQuests].reverse().find((q) => q.status === 'done');
  if (open.length === 0 && !lastDone) return null;
  return (
    <div className="proj-card">
      <div className="proj-card-title">Side quests</div>
      {open.map((quest) => (
        <div key={quest.id} className="proj-quest">
          <span>{quest.text}</span>
          <span className="quest-reward"><Coins value={quest.reward} size={16} /></span>
        </div>
      ))}
      {lastDone?.winnerId && (
        <div className="proj-quest done">
          <span>✓ {lastDone.text}</span>
          <span>{nameOf(view, lastDone.winnerId)}</span>
        </div>
      )}
    </div>
  );
}

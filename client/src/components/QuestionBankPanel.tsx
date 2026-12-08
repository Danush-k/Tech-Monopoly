import { useState } from 'react';
import type { Question } from '@tm/shared';
import { send } from '../socket.js';
import { playError, playStamp } from '../sound.js';
import type { ClientView } from '../useGame.js';

/**
 * The organiser loads a room's question bank from a JSON file (the same
 * format as shared/data/questions.json). The server checks every question
 * before it replaces anything; the board must not be in PLAY.
 */
export function QuestionBankPanel({ view }: { view: ClientView }): JSX.Element | null {
  const bank = view.questionBank;
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!bank) return null;
  const playing = view.room.stage === 'PLAY';

  const load = async (file: File): Promise<void> => {
    setNote(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      playError();
      setNote({ ok: false, text: `${file.name} is not valid JSON.` });
      return;
    }
    setBusy(true);
    const ack = await send({ type: 'LOAD_QUESTIONS', questions: parsed as Question[] });
    setBusy(false);
    if (ack.ok) playStamp();
    else playError();
    setNote(
      ack.ok
        ? { ok: true, text: `Loaded ${Array.isArray(parsed) ? parsed.length : 0} questions from ${file.name}.` }
        : { ok: false, text: ack.error?.message ?? 'The bank was not loaded.' },
    );
  };

  return (
    <div className="panel">
      <h2>Question bank &mdash; {view.room.name}</h2>
      <p className="muted">
        In use: {bank.buy} buy, {bank.bug} bug, {bank.security} security and {bank.hackathon} hackathon questions.
      </p>
      {bank.warnings.length === 0 ? (
        <p className="muted" style={{ color: 'var(--ok)' }}>Meets every event minimum.</p>
      ) : (
        <details>
          <summary style={{ color: 'var(--danger)', cursor: 'pointer' }}>
            {bank.warnings.length} gap{bank.warnings.length === 1 ? '' : 's'} against the event minimums
          </summary>
          <ul className="muted" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {bank.warnings.slice(0, 12).map((w) => <li key={w}>{w}</li>)}
            {bank.warnings.length > 12 && <li>and {bank.warnings.length - 12} more</li>}
          </ul>
        </details>
      )}
      <label className="row" style={{ justifyContent: 'flex-start', gap: 8, marginTop: 10 }}>
        <span className="muted">Replace with a JSON file:</span>
        <input
          type="file"
          accept="application/json,.json"
          disabled={playing || busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void load(file);
          }}
        />
      </label>
      {playing && <p className="muted">The board game is running. Load questions before play starts or after it ends.</p>}
      {note && <p style={{ color: note.ok ? 'var(--ok)' : 'var(--danger)', marginBottom: 0 }}>{note.text}</p>}
    </div>
  );
}

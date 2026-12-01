import { useState } from 'react';

export function Join({
  onSignIn,
  error,
}: {
  onSignIn: (payload: { role: string; roomId?: string; teamId?: string; secret: string }) => Promise<boolean>;
  error: string | null;
}): JSX.Element {
  const params = new URLSearchParams(window.location.search);
  const [role, setRole] = useState('team');
  const [roomId, setRoomId] = useState(params.get('room') ?? 'A');
  const [teamId, setTeamId] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    await onSignIn({
      role,
      roomId,
      ...(role === 'team' ? { teamId } : {}),
      secret,
    });
    setBusy(false);
  };

  return (
    <div style={{ display: 'grid', placeItems: 'center', height: '100%', padding: 16 }}>
      <form className="panel" style={{ width: 'min(420px, 100%)' }} onSubmit={(event) => void submit(event)}>
        <h1 className="logo">
          Tech <em>Monopoly</em>
        </h1>
        <p className="muted">Campus Event Hub &mdash; sign in to your room.</p>

        <label className="muted" htmlFor="join-role">I am a</label>
        <select id="join-role" value={role} onChange={(event) => setRole(event.target.value)}>
          <option value="team">Team</option>
          <option value="spectator">Spectator</option>
          <option value="judge">Judge</option>
          <option value="host">Host</option>
          <option value="organiser">Organiser</option>
        </select>

        {role !== 'organiser' && (
          <>
            <label className="muted" htmlFor="join-room" style={{ marginTop: 8, display: 'block' }}>Room code</label>
            <input id="join-room" value={roomId} onChange={(event) => setRoomId(event.target.value.toUpperCase())} />
          </>
        )}

        {role === 'team' && (
          <>
            <label className="muted" htmlFor="join-team" style={{ marginTop: 8, display: 'block' }}>Team name</label>
            <input id="join-team" value={teamId} onChange={(event) => setTeamId(event.target.value)} placeholder="e.g. T1" />
          </>
        )}

        {role !== 'spectator' && (
          <>
            <label className="muted" htmlFor="join-secret" style={{ marginTop: 8, display: 'block' }}>
              {role === 'team' ? 'Team PIN' : 'Passcode'}
            </label>
            <input id="join-secret" type="password" value={secret} onChange={(event) => setSecret(event.target.value)} />
          </>
        )}

        {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}

        <button type="submit" className="primary full" style={{ marginTop: 12 }} disabled={busy}>
          {busy ? 'Signing in...' : 'Join'}
        </button>
      </form>
    </div>
  );
}

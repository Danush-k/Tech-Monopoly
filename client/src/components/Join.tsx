import { useState } from 'react';
import { Die } from './DieSvg.js';

type Role = 'team' | 'spectator' | 'judge' | 'host' | 'organiser';

export function Join({
  onSignIn,
  error,
}: {
  onSignIn: (payload: { role: string; roomId?: string; teamId?: string; secret: string }) => Promise<boolean>;
  error: string | null;
}): JSX.Element {
  const params = new URLSearchParams(window.location.search);
  const [role, setRole] = useState<Role>('team');
  const [roomId, setRoomId] = useState((params.get('room') ?? 'A').toUpperCase());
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
    <div className="join-page">
      <div className="join-hero">
        <div className="join-die-float" aria-hidden="true">
          <Die value={5} />
        </div>
        <h1 className="join-title">
          TECH <em>MONOPOLY</em>
        </h1>
        <p className="join-sub">Build the Campus Event Hub &middot; Roll, Trade &amp; Ship</p>
      </div>

      <form className="join-card" onSubmit={(event) => void submit(event)}>
        {role !== 'organiser' && (
          <div className="join-rooms" role="group" aria-label="Room">
            {(['A', 'B'] as const).map((code) => (
              <button
                key={code}
                type="button"
                className={`room-pill${roomId === code ? ' active' : ''}`}
                onClick={() => setRoomId(code)}
              >
                Room {code}
              </button>
            ))}
            <input
              id="join-room"
              aria-label="Custom room code"
              className="room-custom"
              value={roomId}
              maxLength={8}
              onChange={(event) => setRoomId(event.target.value.toUpperCase())}
              placeholder="Room"
            />
          </div>
        )}

        {role === 'team' && (
          <input
            id="join-team"
            aria-label="Team ID"
            className="join-input"
            value={teamId}
            onChange={(event) => setTeamId(event.target.value)}
            placeholder="Team ID (e.g. T1)"
            autoFocus
          />
        )}

        {role !== 'spectator' && (
          <input
            id="join-secret"
            aria-label={role === 'team' ? 'Team PIN' : 'Passcode'}
            className="join-input"
            type="password"
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
            placeholder={role === 'team' ? 'Team PIN' : `${role[0]!.toUpperCase()}${role.slice(1)} passcode`}
          />
        )}

        {error && <p className="join-error">{error}</p>}

        <button type="submit" className="join-play-btn" disabled={busy}>
          {busy ? 'Joining...' : role === 'team' ? '» Play' : `» Join as ${role}`}
        </button>

        <div className="join-roles" role="group" aria-label="Role">
          {([
            ['team', 'Player'],
            ['spectator', 'Spectator'],
            ['judge', 'Judge'],
            ['host', 'Host'],
            ['organiser', 'Organiser'],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`role-chip${role === value ? ' active' : ''}`}
              onClick={() => setRole(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </form>

      <div className="join-ambient" aria-hidden="true">
        <span>🚀</span>
        <span>🎁</span>
        <span>❓</span>
        <span>⚡</span>
        <span>💳</span>
        <span>🛡️</span>
      </div>
    </div>
  );
}

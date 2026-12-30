import { useEffect, useState } from 'react';
import { emit } from '../socket.js';
import { playError, playTeamJoined, playUiSelect, unlockAudio } from '../sound.js';
import { ComponentLogo, CornerLogo, MysteryLogo } from './ComponentLogo.js';
import { Die } from './DieSvg.js';

type Role = 'team' | 'spectator' | 'judge' | 'host';

export function Join({
  onSignIn,
  error,
}: {
  onSignIn: (payload: { role: string; roomId?: string; teamId?: string; secret: string; name?: string }) => Promise<boolean>;
  error: string | null;
}): JSX.Element {
  const params = new URLSearchParams(window.location.search);
  const [role, setRole] = useState<Role>('team');
  const [roomId, setRoomId] = useState((params.get('room') ?? 'A').toUpperCase());
  const [teamId, setTeamId] = useState('');
  const [secret, setSecret] = useState('');
  const [judgeName, setJudgeName] = useState('');
  const [busy, setBusy] = useState(false);
  const [roomList, setRoomList] = useState<{ id: string; name: string; practice: boolean }[]>([
    { id: 'A', name: 'Room A', practice: false },
    { id: 'B', name: 'Room B', practice: false },
  ]);

  useEffect(() => {
    void emit<{ id: string; name: string; practice: boolean }[]>('rooms', {})
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setRoomList(list);
      })
      .catch(() => {
        // Keep default Room A / Room B pills if listing fails temporarily.
      });
  }, []);

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    // The sign-in press is the first gesture, so it is where audio unlocks.
    unlockAudio();
    setBusy(true);
    try {
      const ok = await onSignIn({
        role,
        roomId,
        ...(role === 'team' ? { teamId } : {}),
        ...(role === 'judge' ? { name: judgeName } : {}),
        secret,
      });
      if (ok) playTeamJoined();
      else playError();
    } catch {
      playError();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="join-page">
      <div className="join-floaters" aria-hidden="true">
        <div className="join-floater f1"><ComponentLogo index={6} size={46} /></div>
        <div className="join-floater f2"><MysteryLogo mystery="treasure" /></div>
        <div className="join-floater f3"><ComponentLogo index={29} size={44} /></div>
        <div className="join-floater f4"><MysteryLogo mystery="chance" /></div>
        <div className="join-floater f5"><ComponentLogo index={37} size={46} /></div>
        <div className="join-floater f6"><CornerLogo corner="hackathon" /></div>
      </div>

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
        {(
          <div className="join-rooms" role="group" aria-label="Room">
            {roomList.map((room) => (
              <button
                key={room.id}
                type="button"
                className={`room-pill${roomId === room.id ? ' active' : ''}${room.practice ? ' practice' : ''}`}
                title={room.practice ? 'A short practice game that never counts in the results' : undefined}
                onClick={() => {
                  playUiSelect();
                  setRoomId(room.id);
                }}
              >
                {room.practice ? 'Practice' : `Room ${room.id}`}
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

        {role === 'judge' && (
          <input
            id="join-judge-name"
            aria-label="Your name"
            className="join-input"
            value={judgeName}
            maxLength={40}
            onChange={(event) => setJudgeName(event.target.value)}
            placeholder="Your name (marks are recorded under it)"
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
          {busy ? 'Joining...' : role === 'team' ? '» Play' : role === 'spectator' ? '» Open projector view' : `» Join as ${role}`}
        </button>

        <div className="join-roles" role="group" aria-label="Role">
          {([
            ['team', 'Player'],
            ['spectator', 'Spectator'],
            ['judge', 'Judge'],
            ['host', 'Host'],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`role-chip${role === value ? ' active' : ''}`}
              onClick={() => {
                playUiSelect();
                setRole(value);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </form>

      <div className="join-ambient" aria-hidden="true">
        <MysteryLogo mystery="treasure" />
        <MysteryLogo mystery="chance" />
        <MysteryLogo mystery="server_glitch" />
        <ComponentLogo index={29} size={22} />
        <ComponentLogo index={8} size={22} />
      </div>
    </div>
  );
}

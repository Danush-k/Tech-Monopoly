import { useEffect, useState } from 'react';
import { emit } from '../socket.js';
import { ComponentLogo, CornerLogo, MysteryLogo } from './ComponentLogo.js';
import { Die } from './DieSvg.js';

type Role = 'team' | 'spectator' | 'judge' | 'host' | 'organiser';

interface RoomOption {
  id: string;
  name: string;
  practice: boolean;
  teamCount?: number;
  maxTeams?: number;
  stage?: string;
  hasPin?: boolean;
  teams?: { id: string; name: string }[];
}

export function Join({
  onSignIn,
  error,
}: {
  onSignIn: (payload: {
    role: string;
    roomId?: string;
    teamId?: string;
    teamName?: string;
    roomPin?: string;
    action?: 'create' | 'join' | 'create_room';
    secret: string;
    name?: string;
  }) => Promise<boolean>;
  error: string | null;
}): JSX.Element {
  const params = new URLSearchParams(window.location.search);
  const [role, setRole] = useState<Role>('team');
  const [roomId, setRoomId] = useState((params.get('room') ?? 'A').toUpperCase());
  const [teamMode, setTeamMode] = useState<'create' | 'join'>('create');
  const [hostMode, setHostMode] = useState<'open' | 'create_room'>('open');
  const [teamId, setTeamId] = useState('');
  const [teamName, setTeamName] = useState('');
  const [roomPin, setRoomPin] = useState('');
  const [newRoomId, setNewRoomId] = useState('');
  const [newRoomPin, setNewRoomPin] = useState('');
  const [secret, setSecret] = useState('');
  const [judgeName, setJudgeName] = useState('');
  const [busy, setBusy] = useState(false);
  const [roomList, setRoomList] = useState<RoomOption[]>([
    { id: 'A', name: 'Room A', practice: false, teamCount: 0, maxTeams: 6, stage: 'LOBBY', hasPin: false, teams: [] },
    { id: 'B', name: 'Room B', practice: false, teamCount: 0, maxTeams: 6, stage: 'LOBBY', hasPin: false, teams: [] },
  ]);

  useEffect(() => {
    let active = true;
    const loadRooms = (): void => {
      void emit<RoomOption[]>('rooms', {}).then((list) => {
        if (active && Array.isArray(list) && list.length > 0) setRoomList(list);
      });
    };
    loadRooms();
    const timer = window.setInterval(loadRooms, 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const selectedRoom = roomList.find((r) => r.id === roomId);
  const existingTeams = selectedRoom?.teams ?? [];

  useEffect(() => {
    if (existingTeams.length > 0 && !existingTeams.some((t) => t.id === teamId)) {
      setTeamId(existingTeams[0]!.id);
    }
  }, [roomId, existingTeams, teamId]);

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    if (role === 'host' && hostMode === 'create_room') {
      await onSignIn({
        role: 'host',
        roomId: newRoomId,
        roomPin: newRoomPin,
        action: 'create_room',
        secret,
      });
    } else if (role === 'team') {
      await onSignIn({
        role,
        roomId,
        action: teamMode,
        ...(teamMode === 'create' ? { teamName, roomPin } : { teamId }),
        secret,
      });
    } else {
      await onSignIn({
        role,
        roomId,
        ...(role === 'judge' ? { name: judgeName } : {}),
        secret,
      });
    }
    setBusy(false);
  };

  const roomFull = (selectedRoom?.teamCount ?? 0) >= Math.min(6, selectedRoom?.maxTeams ?? 6);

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
        {!(role === 'host' && hostMode === 'create_room') && (
          <div className="join-rooms" role="group" aria-label="Available Rooms">
            {roomList.map((room) => (
              <button
                key={room.id}
                type="button"
                className={`room-pill${roomId === room.id ? ' active' : ''}${room.practice ? ' practice' : ''}`}
                title={room.practice ? 'A short practice game that never counts in the results' : undefined}
                onClick={() => setRoomId(room.id)}
              >
                <span>{room.practice ? 'Practice' : room.name || `Room ${room.id}`}</span>
                {typeof room.teamCount === 'number' && (
                  <span className="room-meta">{room.teamCount}/{Math.min(6, room.maxTeams ?? 6)}</span>
                )}
              </button>
            ))}
            <input
              id="join-room"
              aria-label="Custom room code"
              className="room-custom"
              value={roomId}
              maxLength={12}
              onChange={(event) => setRoomId(event.target.value.toUpperCase())}
              placeholder="Room"
            />
          </div>
        )}

        {role === 'team' && (
          <>
            <div className="join-subtabs" role="group" aria-label="Team action">
              <button
                type="button"
                className={`subtab-btn${teamMode === 'create' ? ' active' : ''}`}
                onClick={() => setTeamMode('create')}
              >
                + Create Team
              </button>
              <button
                type="button"
                className={`subtab-btn${teamMode === 'join' ? ' active' : ''}`}
                onClick={() => setTeamMode('join')}
              >
                Join Team{existingTeams.length > 0 ? ` (${existingTeams.length})` : ''}
              </button>
            </div>

            {teamMode === 'create' ? (
              <>
                {selectedRoom?.hasPin && (
                  <input
                    id="join-room-pin"
                    aria-label="Room PIN"
                    className="join-input"
                    value={roomPin}
                    onChange={(event) => setRoomPin(event.target.value)}
                    placeholder="Room PIN (from Host)"
                  />
                )}
                <input
                  id="join-team-name"
                  aria-label="Team name"
                  className="join-input"
                  value={teamName}
                  maxLength={24}
                  onChange={(event) => setTeamName(event.target.value)}
                  placeholder={roomFull ? 'Room is full (max 6 teams)' : 'New Team Name (e.g. CodeBreakers)'}
                  disabled={roomFull}
                  autoFocus
                />
              </>
            ) : existingTeams.length > 0 ? (
              <select
                id="join-team-select"
                aria-label="Select team"
                className="join-input join-select"
                value={teamId}
                onChange={(event) => setTeamId(event.target.value)}
              >
                {existingTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.id} &middot; {t.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="join-team"
                aria-label="Team ID"
                className="join-input"
                value={teamId}
                onChange={(event) => setTeamId(event.target.value.toUpperCase())}
                placeholder="Team ID (e.g. T1)"
              />
            )}
          </>
        )}

        {role === 'host' && (
          <>
            <div className="join-subtabs" role="group" aria-label="Host action">
              <button
                type="button"
                className={`subtab-btn${hostMode === 'open' ? ' active' : ''}`}
                onClick={() => setHostMode('open')}
              >
                Open Room
              </button>
              <button
                type="button"
                className={`subtab-btn${hostMode === 'create_room' ? ' active' : ''}`}
                onClick={() => setHostMode('create_room')}
              >
                + Create Room
              </button>
            </div>

            {hostMode === 'create_room' && (
              <>
                <input
                  id="new-room-id"
                  aria-label="New room code"
                  className="join-input"
                  value={newRoomId}
                  maxLength={12}
                  onChange={(event) => setNewRoomId(event.target.value.toUpperCase())}
                  placeholder="Room Code (e.g. HALL-A)"
                  autoFocus
                />
                <input
                  id="new-room-pin"
                  aria-label="Room PIN"
                  className="join-input"
                  value={newRoomPin}
                  maxLength={12}
                  onChange={(event) => setNewRoomPin(event.target.value)}
                  placeholder="Room PIN for players (optional, 4+ chars)"
                />
              </>
            )}
          </>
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
            placeholder={
              role === 'team'
                ? teamMode === 'create'
                  ? 'Create a Team PIN (4+ chars)'
                  : 'Enter Team PIN'
                : role === 'host'
                  ? 'Host password'
                  : `${role[0]!.toUpperCase()}${role.slice(1)} passcode`
            }
          />
        )}

        {error && <p className="join-error">{error}</p>}

        <button
          type="submit"
          className="join-play-btn"
          disabled={busy || (role === 'team' && teamMode === 'create' && roomFull)}
        >
          {busy
            ? 'Connecting...'
            : role === 'team'
              ? teamMode === 'create'
                ? '» Create Team & Play'
                : '» Join Team & Play'
              : role === 'host' && hostMode === 'create_room'
                ? '» Create & Host Room'
                : role === 'spectator'
                  ? '» Open projector view'
                  : `» Join as ${role}`}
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
        <MysteryLogo mystery="treasure" />
        <MysteryLogo mystery="chance" />
        <MysteryLogo mystery="server_glitch" />
        <ComponentLogo index={29} size={22} />
        <ComponentLogo index={8} size={22} />
      </div>
    </div>
  );
}

import type { GameEvent } from '@tm/shared';

const SOUND_KEY = 'tm.sound';
const VOLUME_KEY = 'tm.volume';

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function ctx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    audioCtx = new AudioCtor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

/** Unlocks Web Audio on the first user gesture so remote events are always audible. */
export function unlockAudio(): void {
  if (!isSoundEnabled()) return;
  const c = ctx();
  if (c && c.state === 'suspended') {
    void c.resume();
  }
}

function getNoiseBuffer(c: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === c.sampleRate) return noiseBuffer;
  const length = Math.floor(c.sampleRate * 0.25);
  const buf = c.createBuffer(1, length, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buf;
  return buf;
}

export function isSoundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, enabled ? 'on' : 'off');
  } catch {
    // ignore storage errors
  }
}

export function getVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    if (raw === null) return 0.7;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.7;
  } catch {
    return 0.7;
  }
}

export function setVolume(vol: number): void {
  try {
    localStorage.setItem(VOLUME_KEY, String(Math.min(1, Math.max(0, vol))));
  } catch {
    // ignore storage errors
  }
}

function tone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.06,
  delay = 0,
  freqEnd?: number,
): void {
  if (!isSoundEnabled()) return;
  const vol = getVolume();
  if (vol <= 0) return;
  const c = ctx();
  if (!c) return;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const filter = c.createBiquadFilter();
  const gain = c.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
  }

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2800, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak * vol, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(c.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function noiseBurst(
  duration: number,
  filterFreq: number,
  q: number,
  gainPeak: number,
  delay = 0,
): void {
  if (!isSoundEnabled()) return;
  const vol = getVolume();
  if (vol <= 0) return;
  const c = ctx();
  if (!c) return;
  const now = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = getNoiseBuffer(c);

  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, now);
  filter.Q.setValueAtTime(q, now);

  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak * vol, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(c.destination);
  src.start(now);
  src.stop(now + duration + 0.015);
}

/** Realistic ceramic/wood dice rattle while dice are tumbling. */
export function playDiceShake(): void {
  if (!isSoundEnabled()) return;
  const pattern = [
    { d: 0, f: 1350, t: 280 },
    { d: 0.065, f: 1680, t: 340 },
    { d: 0.14, f: 1220, t: 250 },
    { d: 0.22, f: 1840, t: 370 },
    { d: 0.31, f: 1450, t: 300 },
    { d: 0.41, f: 1620, t: 320 },
  ];
  for (const p of pattern) {
    noiseBurst(0.032, p.f, 2.8, 0.075, p.d);
    tone(p.t, 0.038, 'triangle', 0.032, p.d, p.t * 0.7);
  }
}

/** Tactile felt-table thud with a light secondary bounce when dice settle. */
export function playDiceLand(): void {
  if (!isSoundEnabled()) return;
  tone(150, 0.095, 'sine', 0.12, 0, 56);
  noiseBurst(0.04, 680, 1.4, 0.07, 0);
  tone(185, 0.055, 'triangle', 0.055, 0.085, 82);
  noiseBurst(0.025, 820, 1.6, 0.035, 0.085);
}

/** Clean marimba-like confirmation chime for roll result. */
export function playConfirm(): void {
  if (!isSoundEnabled()) return;
  tone(523.25, 0.13, 'sine', 0.055, 0);
  tone(659.25, 0.18, 'sine', 0.055, 0.075);
}

/** Warm 3-note chordal chime when buying a property or accepting a trade. */
export function playPurchase(): void {
  if (!isSoundEnabled()) return;
  tone(587.33, 0.14, 'triangle', 0.055, 0);
  tone(739.99, 0.16, 'sine', 0.05, 0.055);
  tone(880, 0.24, 'sine', 0.065, 0.11);
}

/** Crisp coin/credit chime when rent is paid. */
export function playRentPaid(): void {
  if (!isSoundEnabled()) return;
  tone(987.77, 0.09, 'sine', 0.04, 0);
  tone(1318.51, 0.16, 'sine', 0.045, 0.055);
}

/** Gentle two-note cue when a new turn begins. */
export function playTurnStart(): void {
  if (!isSoundEnabled()) return;
  tone(392.0, 0.1, 'sine', 0.038, 0);
  tone(587.33, 0.16, 'sine', 0.042, 0.065);
}

/** Soft wooden pawn hop tap on each intermediate tile. */
export function playTokenStep(): void {
  if (!isSoundEnabled()) return;
  tone(380, 0.036, 'sine', 0.032, 0, 210);
  noiseBurst(0.018, 1200, 2.2, 0.022, 0);
}

/** Tactile settled placement tap when a token lands on its destination tile. */
export function playTokenLand(): void {
  if (!isSoundEnabled()) return;
  tone(260, 0.075, 'triangle', 0.055, 0, 130);
  tone(520, 0.05, 'sine', 0.028, 0.02);
  noiseBurst(0.025, 920, 1.8, 0.035, 0);
}

/** Crisp metallic coin double-clink when a bid is placed. */
export function playCoinBid(): void {
  if (!isSoundEnabled()) return;
  tone(1567.98, 0.065, 'sine', 0.05, 0);
  tone(2093.0, 0.12, 'sine', 0.055, 0.045);
}

/** Subtle coin chip click for +10/+50/+100 bid increment buttons. */
export function playCoinStep(): void {
  if (!isSoundEnabled()) return;
  tone(1318.51, 0.04, 'triangle', 0.032, 0);
}

/** Gavel tap + ascending coin cascade when an auction is won. */
export function playAuctionWon(): void {
  if (!isSoundEnabled()) return;
  tone(190, 0.08, 'triangle', 0.09, 0, 95);
  noiseBurst(0.025, 900, 1.6, 0.04, 0);
  tone(523.25, 0.09, 'sine', 0.045, 0.07);
  tone(659.25, 0.09, 'sine', 0.045, 0.13);
  tone(783.99, 0.11, 'sine', 0.05, 0.19);
  tone(1046.5, 0.2, 'sine', 0.06, 0.25);
}

/** Bright coin shimmer when receiving coins (Start bonus, rent collected, hackathon, mortgage). */
export function playCoinGain(): void {
  if (!isSoundEnabled()) return;
  tone(1046.5, 0.075, 'sine', 0.052, 0);
  tone(1318.51, 0.08, 'sine', 0.052, 0.05);
  tone(1567.98, 0.16, 'sine', 0.058, 0.1);
}

/** Soft descending coin drop when spending or losing coins. */
export function playCoinLoss(): void {
  if (!isSoundEnabled()) return;
  tone(440, 0.085, 'triangle', 0.048, 0, 330);
  tone(293.66, 0.14, 'sine', 0.048, 0.06, 210);
}

/** Gentle notification bell when a trade offer or submission arrives. */
export function playTradePing(): void {
  if (!isSoundEnabled()) return;
  tone(880, 0.09, 'sine', 0.045, 0);
  tone(1174.66, 0.17, 'sine', 0.05, 0.07);
}

/** Playful sparkle arpeggio for Mystery Box, Chance, and Side Quests. */
export function playMystery(): void {
  if (!isSoundEnabled()) return;
  tone(523.25, 0.08, 'sine', 0.04, 0);
  tone(659.25, 0.08, 'sine', 0.04, 0.055);
  tone(783.99, 0.08, 'sine', 0.042, 0.11);
  tone(1046.5, 0.15, 'sine', 0.048, 0.165);
}

/** Low warning tone for debt, bankruptcy, glitch, or rate limit. */
export function playWarning(): void {
  if (!isSoundEnabled()) return;
  tone(220, 0.13, 'sawtooth', 0.038, 0, 165);
  tone(165, 0.18, 'triangle', 0.048, 0.09, 130);
}

/** Clean confirmation stamp chime for Judge approvals and scoring. */
export function playJudgeStamp(): void {
  if (!isSoundEnabled()) return;
  tone(523.25, 0.08, 'triangle', 0.048, 0);
  tone(783.99, 0.15, 'sine', 0.052, 0.06);
}

/** Bright ascending chime when answering a question correctly. */
export function playCorrectAnswer(): void {
  if (!isSoundEnabled()) return;
  tone(587.33, 0.08, 'sine', 0.055, 0);
  tone(880.0, 0.09, 'sine', 0.06, 0.065);
  tone(1174.66, 0.18, 'sine', 0.065, 0.13);
}

/** Distinct low game-show buzzer when answering a question wrong. */
export function playWrongAnswer(): void {
  if (!isSoundEnabled()) return;
  tone(220, 0.14, 'sawtooth', 0.045, 0, 165);
  tone(165, 0.22, 'sawtooth', 0.048, 0.1, 125);
}

/** Crisp urgent countdown tick during the final 3 seconds of an auction. */
export function playAuctionTick(secondsLeft: number): void {
  if (!isSoundEnabled()) return;
  const freq = secondsLeft <= 1 ? 1174.66 : 880;
  tone(freq, 0.055, 'triangle', 0.045, 0);
}

/** Soft wooden gavel tap when an auction closes with no buyer. */
export function playAuctionPassed(): void {
  if (!isSoundEnabled()) return;
  tone(180, 0.09, 'triangle', 0.075, 0, 95);
  noiseBurst(0.025, 820, 1.5, 0.035, 0);
}

/** Shimmering cue when a power card or shield is activated. */
export function playPowerCard(): void {
  if (!isSoundEnabled()) return;
  tone(659.25, 0.08, 'sine', 0.045, 0);
  tone(987.77, 0.14, 'triangle', 0.05, 0.05);
}

/** Soft muted tap when a trade is rejected or cancelled. */
export function playCancel(): void {
  if (!isSoundEnabled()) return;
  tone(280, 0.09, 'triangle', 0.038, 0, 200);
}

/** Celebratory chordal fanfare when PLAY ends. */
export function playFanfare(): void {
  if (!isSoundEnabled()) return;
  tone(523.25, 0.14, 'triangle', 0.05, 0);
  tone(659.25, 0.14, 'sine', 0.05, 0.08);
  tone(783.99, 0.16, 'sine', 0.055, 0.16);
  tone(1046.5, 0.32, 'sine', 0.065, 0.24);
}

/** Plays the appropriate sound effect for a game event based on the viewer's role. */
export function playEventSound(event: GameEvent, role: string, myTeamId?: string): void {
  if (!isSoundEnabled()) return;

  if (role === 'judge') {
    if (event.type === 'SUBMISSION_SENT' || event.type === 'PRODUCT_PLAN_SENT') playTradePing();
    else if (event.type === 'SUBMISSION_APPROVED' || event.type === 'SUBMISSION_SCORED') playJudgeStamp();
    return;
  }

  if (role === 'host' || role === 'organiser') {
    if (event.type === 'AUCTION_WON') playAuctionWon();
    else if (event.type === 'HACKATHON_STARTED') playMystery();
    else if (event.type === 'HACKATHON_WON') playCoinGain();
    else if (event.type === 'PLAY_ENDED') playFanfare();
    else if (event.type === 'BANKRUPT') playWarning();
    return;
  }

  // Player ('team') and Spectator ('spectator')
  switch (event.type) {
    case 'BID_PLACED':
      playCoinBid();
      return;
    case 'ANSWERED':
      if (event.correct) playCorrectAnswer();
      else playWrongAnswer();
      return;
    case 'AUCTION_WON':
      playAuctionWon();
      return;
    case 'AUCTION_PASSED':
      playAuctionPassed();
      return;
    case 'BOUGHT':
    case 'LICENCE_BOUGHT':
    case 'TRADE_ACCEPTED':
    case 'REDEEMED':
      playPurchase();
      return;
    case 'CASH_CHANGED':
      if (role === 'team' && myTeamId) {
        if (event.teamId === myTeamId) {
          if (event.delta > 0) playCoinGain();
          else if (event.delta < 0) playCoinLoss();
        }
      } else if (role === 'spectator') {
        if (event.delta > 0) playCoinGain();
        else if (event.delta < 0) playCoinLoss();
      }
      return;
    case 'RENT_PAID':
      if (role === 'team' && myTeamId && event.teamId !== myTeamId && event.creditorId !== myTeamId) {
        playRentPaid();
      } else if (role === 'spectator') {
        playRentPaid();
      }
      return;
    case 'HACKATHON_WON':
    case 'QUEST_COMPLETED':
      if (role === 'spectator' || event.teamId !== myTeamId) playCoinGain();
      return;
    case 'TRADE_SENT':
      if (role === 'team' && myTeamId && (event.toTeamId === myTeamId || event.toTeamId === 'ALL')) {
        playTradePing();
      }
      return;
    case 'TRADE_COUNTERED':
      if (role === 'team' && myTeamId && event.teamId !== myTeamId) playTradePing();
      return;
    case 'TRADE_REJECTED':
    case 'TRADE_CANCELLED':
      playCancel();
      return;
    case 'CARD_USED':
    case 'DOUBLE_RENT_ARMED':
    case 'SHIELD_USED':
      playPowerCard();
      return;
    case 'CHANCE_DRAWN':
    case 'MYSTERY_RESULT':
    case 'QUEST_POSTED':
    case 'HACKATHON_STARTED':
    case 'CARD_DRAWN':
    case 'TWIST_RECEIVED':
    case 'MISSION_ASSIGNED':
    case 'OPEN_SOURCE_PAID':
    case 'PREMIUM_PLAN_PAID':
      playMystery();
      return;
    case 'DEBT_OPENED':
    case 'BANKRUPT':
    case 'GLITCH_JUMP':
    case 'RATE_LIMITED':
    case 'PROMPT_INJECTION':
      playWarning();
      return;
    case 'PLAY_ENDED':
      playFanfare();
      return;
    case 'TURN_STARTED':
      if (role === 'team' && event.teamId === myTeamId) playTurnStart();
      else if (role === 'spectator') playTurnStart();
      return;
    default:
      return;
  }
}

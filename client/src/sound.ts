import type { GameEvent } from '@tm/shared';

const SOUND_KEY = 'tm.sound';
const VOLUME_KEY = 'tm.volume';
/** Global loudness multiplier (~+11 dB) routed through a compressor to prevent clipping. */
const MASTER_GAIN = 3.6;

let audioCtx: AudioContext | null = null;
let masterBus: AudioNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

function ctx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    audioCtx = new AudioCtor();
    masterBus = null;
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

function getMasterBus(c: AudioContext): AudioNode {
  if (masterBus) return masterBus;
  if (typeof c.createDynamicsCompressor === 'function') {
    const comp = c.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-12, c.currentTime);
    comp.knee.setValueAtTime(12, c.currentTime);
    comp.ratio.setValueAtTime(8, c.currentTime);
    comp.attack.setValueAtTime(0.003, c.currentTime);
    comp.release.setValueAtTime(0.15, c.currentTime);
    comp.connect(c.destination);
    masterBus = comp;
    return comp;
  }
  masterBus = c.destination;
  return masterBus;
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
  filter.frequency.setValueAtTime(4600, now);

  const peak = Math.min(0.95, gainPeak * MASTER_GAIN * vol);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(getMasterBus(c));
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
  const peak = Math.min(0.95, gainPeak * MASTER_GAIN * vol);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(getMasterBus(c));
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
  // Crisp gavel tap followed by a bright celebratory coin cascade.
  tone(190, 0.08, 'triangle', 0.085, 0, 95);
  noiseBurst(0.025, 920, 1.6, 0.04, 0);
  tone(1046.5, 0.075, 'triangle', 0.055, 0.065);
  tone(1318.51, 0.08, 'sine', 0.058, 0.12);
  tone(1567.98, 0.095, 'triangle', 0.062, 0.175);
  tone(2093.0, 0.18, 'sine', 0.068, 0.23);
  tone(2637.02, 0.22, 'sine', 0.04, 0.27);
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

/** Clear notification bell when a trade offer or counter arrives. */
export function playTradePing(): void {
  if (!isSoundEnabled()) return;
  tone(880, 0.1, 'triangle', 0.055, 0);
  tone(1174.66, 0.2, 'sine', 0.065, 0.075);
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


// ---------------------------------------------------------------------------
// Interface feedback
// ---------------------------------------------------------------------------

/** Soft neutral tap for any ordinary button press or option selection. */
export function playUiClick(): void {
  if (!isSoundEnabled()) return;
  tone(880, 0.032, 'triangle', 0.028, 0, 720);
  noiseBurst(0.014, 2400, 2.6, 0.012, 0);
}

/** Brighter pick cue for selecting an item in a list (trade items, colours, tabs). */
export function playUiSelect(): void {
  if (!isSoundEnabled()) return;
  tone(1046.5, 0.045, 'sine', 0.034, 0);
  tone(1396.91, 0.055, 'sine', 0.026, 0.035);
}

/** Short rising swoosh when a modal, drawer or panel opens. */
export function playUiOpen(): void {
  if (!isSoundEnabled()) return;
  noiseBurst(0.1, 1100, 0.9, 0.028, 0);
  tone(392, 0.095, 'sine', 0.03, 0, 659.25);
}

/** Tactile card-flip snap when clicking a board tile or property deed. */
export function playCardInspect(): void {
  if (!isSoundEnabled()) return;
  noiseBurst(0.018, 2400, 1.3, 0.035, 0);
  tone(587.33, 0.045, 'triangle', 0.045, 0, 740);
  tone(880, 0.075, 'sine', 0.038, 0.035);
}

/** Soft matching card-tuck tap when closing a board tile or property deed. */
export function playCardClose(): void {
  if (!isSoundEnabled()) return;
  tone(740, 0.04, 'triangle', 0.038, 0, 587.33);
  tone(587.33, 0.065, 'sine', 0.032, 0.025);
}

/** Short falling swoosh when a modal, drawer or panel closes. */
export function playUiClose(): void {
  if (!isSoundEnabled()) return;
  noiseBurst(0.085, 900, 0.9, 0.024, 0);
  tone(587.33, 0.085, 'sine', 0.028, 0, 349.23);
}

/** Flat double buzz when an action is refused by the server or is not allowed. */
export function playError(): void {
  if (!isSoundEnabled()) return;
  tone(196, 0.075, 'square', 0.03, 0);
  tone(185, 0.09, 'square', 0.03, 0.09);
}

/** Soft chat notification ping. */
export function playChatMessage(): void {
  if (!isSoundEnabled()) return;
  tone(1174.66, 0.055, 'sine', 0.034, 0);
  tone(1567.98, 0.1, 'sine', 0.03, 0.045);
}

/** Paper-and-ink stamp for an approval or saved marks. */
export function playStamp(): void {
  if (!isSoundEnabled()) return;
  noiseBurst(0.045, 480, 1.1, 0.075, 0);
  tone(130, 0.07, 'triangle', 0.07, 0, 90);
  tone(1046.5, 0.08, 'sine', 0.03, 0.055);
}

// ---------------------------------------------------------------------------
// Turn and phase cues
// ---------------------------------------------------------------------------

/** Tense attention cue when a quiz question appears on screen. */
export function playQuestionAlert(): void {
  if (!isSoundEnabled()) return;
  tone(659.25, 0.07, 'triangle', 0.045, 0);
  tone(880, 0.07, 'triangle', 0.045, 0.06);
  tone(1174.66, 0.13, 'sine', 0.05, 0.12);
}

/** Cash-register style alert when rent falls due on the current team. */
export function playRentDue(): void {
  if (!isSoundEnabled()) return;
  noiseBurst(0.03, 1500, 2.4, 0.05, 0);
  tone(392, 0.1, 'triangle', 0.055, 0, 294);
  tone(233.08, 0.17, 'sine', 0.05, 0.09);
}

/** Gavel double tap announcing that an auction has opened. */
export function playAuctionStart(): void {
  if (!isSoundEnabled()) return;
  tone(175, 0.075, 'triangle', 0.085, 0, 92);
  noiseBurst(0.028, 860, 1.5, 0.045, 0);
  tone(175, 0.075, 'triangle', 0.075, 0.12, 92);
  noiseBurst(0.028, 860, 1.5, 0.04, 0.12);
  tone(659.25, 0.16, 'sine', 0.045, 0.22);
}

/** Urgent two-tone alarm when the all-team hackathon opens. */
export function playHackathonAlarm(): void {
  if (!isSoundEnabled()) return;
  tone(784, 0.11, 'triangle', 0.055, 0);
  tone(1046.5, 0.11, 'triangle', 0.055, 0.1);
  tone(784, 0.11, 'triangle', 0.05, 0.2);
  tone(1046.5, 0.18, 'triangle', 0.055, 0.3);
}

/** Soft closing cue as a team's turn wraps up. */
export function playTurnEnd(): void {
  if (!isSoundEnabled()) return;
  tone(440, 0.07, 'sine', 0.03, 0);
  tone(293.66, 0.12, 'sine', 0.032, 0.06);
}

/** Gentle two-note chime notifying the active player they are in the Turn End window. */
export function playWrapUpReady(): void {
  if (!isSoundEnabled()) return;
  tone(523.25, 0.08, 'sine', 0.035, 0);
  tone(659.25, 0.14, 'sine', 0.04, 0.07);
}

/** Round bell at the start of each new round. */
export function playRoundStart(): void {
  if (!isSoundEnabled()) return;
  tone(1318.51, 0.3, 'sine', 0.05, 0);
  tone(1975.53, 0.26, 'sine', 0.022, 0.015);
  tone(659.25, 0.34, 'sine', 0.03, 0.03);
}

/** Crisp, professional game-show timeout chime when a timer runs out. */
export function playTimeUp(): void {
  if (!isSoundEnabled()) return;
  tone(392.0, 0.14, 'triangle', 0.065, 0);
  tone(783.99, 0.11, 'sine', 0.028, 0);
  tone(293.66, 0.28, 'triangle', 0.07, 0.12, 261.63);
  tone(587.33, 0.22, 'sine', 0.03, 0.12);
}

// ---------------------------------------------------------------------------
// Economy cues
// ---------------------------------------------------------------------------

/** Paper-and-coin cue when a component is mortgaged for cash. */
export function playMortgage(): void {
  if (!isSoundEnabled()) return;
  noiseBurst(0.075, 2200, 0.8, 0.03, 0);
  tone(349.23, 0.09, 'triangle', 0.045, 0.04, 262);
  tone(1046.5, 0.14, 'sine', 0.04, 0.1);
}

/** Relief chime when a debt is cleared. */
export function playDebtSettled(): void {
  if (!isSoundEnabled()) return;
  tone(349.23, 0.09, 'sine', 0.04, 0);
  tone(523.25, 0.1, 'sine', 0.045, 0.07);
  tone(698.46, 0.2, 'sine', 0.05, 0.14);
}

/** Heavy descending collapse when a team goes bankrupt. */
export function playBankrupt(): void {
  if (!isSoundEnabled()) return;
  tone(220, 0.22, 'sawtooth', 0.05, 0, 110);
  tone(165, 0.3, 'triangle', 0.055, 0.14, 70);
  noiseBurst(0.18, 260, 0.8, 0.035, 0.14);
}

/** Sliding two-tone sweep when the market shifts sides. */
export function playMarketShift(): void {
  if (!isSoundEnabled()) return;
  tone(330, 0.22, 'sine', 0.045, 0, 740);
  tone(740, 0.26, 'sine', 0.04, 0.16, 294);
}

/** Protective shimmer when a shield blocks a payment. */
export function playShield(): void {
  if (!isSoundEnabled()) return;
  tone(523.25, 0.07, 'sine', 0.035, 0);
  tone(1046.5, 0.12, 'sine', 0.045, 0.045);
  noiseBurst(0.12, 3200, 1.2, 0.02, 0.045);
}

// ---------------------------------------------------------------------------
// Trading, judging and lifecycle
// ---------------------------------------------------------------------------

/** Outgoing whoosh when a trade offer or submission is sent. */
export function playSend(): void {
  if (!isSoundEnabled()) return;
  noiseBurst(0.13, 1600, 0.7, 0.03, 0);
  tone(523.25, 0.12, 'sine', 0.03, 0, 1046.5);
}

/** Soft "needs work" cue when a judge returns a submission. */
export function playReturned(): void {
  if (!isSoundEnabled()) return;
  tone(392, 0.1, 'triangle', 0.04, 0);
  tone(311.13, 0.16, 'triangle', 0.042, 0.08);
}

/** Bright reward chime when a mission or quest target is achieved. */
export function playMissionComplete(): void {
  if (!isSoundEnabled()) return;
  tone(659.25, 0.07, 'sine', 0.045, 0);
  tone(880, 0.07, 'sine', 0.045, 0.055);
  tone(1174.66, 0.07, 'sine', 0.048, 0.11);
  tone(1760, 0.2, 'sine', 0.05, 0.165);
}

/** Notification for a freshly posted side quest. */
export function playQuestPosted(): void {
  if (!isSoundEnabled()) return;
  tone(784, 0.07, 'triangle', 0.04, 0);
  tone(1046.5, 0.07, 'triangle', 0.04, 0.055);
  tone(1318.51, 0.14, 'sine', 0.045, 0.11);
}

/** Welcoming rise when a team joins the room. */
export function playTeamJoined(): void {
  if (!isSoundEnabled()) return;
  tone(523.25, 0.08, 'sine', 0.04, 0);
  tone(698.46, 0.14, 'sine', 0.045, 0.06);
}

/** Short fall when a team is removed from the room. */
export function playTeamLeft(): void {
  if (!isSoundEnabled()) return;
  tone(587.33, 0.08, 'triangle', 0.038, 0);
  tone(392, 0.14, 'triangle', 0.04, 0.06, 294);
}

/** Rising build-up fanfare when play starts. */
export function playGameStart(): void {
  if (!isSoundEnabled()) return;
  tone(392, 0.1, 'triangle', 0.045, 0);
  tone(523.25, 0.1, 'triangle', 0.048, 0.085);
  tone(659.25, 0.1, 'sine', 0.05, 0.17);
  tone(783.99, 0.14, 'sine', 0.055, 0.255);
  tone(1046.5, 0.3, 'sine', 0.065, 0.34);
}

/** Descending pair when the host freezes the room. */
export function playPause(): void {
  if (!isSoundEnabled()) return;
  tone(523.25, 0.1, 'sine', 0.04, 0);
  tone(349.23, 0.18, 'sine', 0.042, 0.08);
}

/** Ascending pair when the host unfreezes the room. */
export function playResume(): void {
  if (!isSoundEnabled()) return;
  tone(349.23, 0.1, 'sine', 0.04, 0);
  tone(587.33, 0.18, 'sine', 0.042, 0.08);
}

/** Wipe-and-reshuffle cue when the room is reset for a new game. */
export function playRoomReset(): void {
  if (!isSoundEnabled()) return;
  noiseBurst(0.22, 1300, 0.6, 0.035, 0);
  tone(880, 0.18, 'sine', 0.035, 0, 262);
  tone(523.25, 0.2, 'sine', 0.04, 0.2);
}

// ---------------------------------------------------------------------------
// Event routing
// ---------------------------------------------------------------------------

/** Every cue the event router can choose, keyed by name. */
const CUES = {
  coinBid: playCoinBid,
  coinStep: playCoinStep,
  coinGain: playCoinGain,
  coinLoss: playCoinLoss,
  correct: playCorrectAnswer,
  wrong: playWrongAnswer,
  purchase: playPurchase,
  rentPaid: playRentPaid,
  rentDue: playRentDue,
  auctionStart: playAuctionStart,
  auctionWon: playAuctionWon,
  auctionPassed: playAuctionPassed,
  mystery: playMystery,
  powerCard: playPowerCard,
  shield: playShield,
  warning: playWarning,
  error: playError,
  cancel: playCancel,
  tradePing: playTradePing,
  send: playSend,
  stamp: playStamp,
  judgeStamp: playJudgeStamp,
  returned: playReturned,
  fanfare: playFanfare,
  turnStart: playTurnStart,
  turnEnd: playTurnEnd,
  roundStart: playRoundStart,
  questionAlert: playQuestionAlert,
  hackathonAlarm: playHackathonAlarm,
  mortgage: playMortgage,
  debtSettled: playDebtSettled,
  bankrupt: playBankrupt,
  marketShift: playMarketShift,
  missionComplete: playMissionComplete,
  questPosted: playQuestPosted,
  teamJoined: playTeamJoined,
  teamLeft: playTeamLeft,
  gameStart: playGameStart,
  pause: playPause,
  resume: playResume,
  roomReset: playRoomReset,
  uiClick: playUiClick,
  timeUp: playTimeUp,
} as const;

export type CueName = keyof typeof CUES;

/**
 * Loudness ranking used when several events land in the same batch: only the
 * few most meaningful cues are played, so a busy turn never turns into noise.
 */
const CUE_PRIORITY: Record<CueName, number> = {
  fanfare: 100,
  bankrupt: 95,
  gameStart: 94,
  auctionWon: 90,
  hackathonAlarm: 88,
  roomReset: 86,
  correct: 85,
  wrong: 85,
  questionAlert: 84,
  auctionStart: 82,
  purchase: 80,
  rentDue: 78,
  missionComplete: 76,
  marketShift: 74,
  mystery: 72,
  roundStart: 70,
  auctionPassed: 68,
  powerCard: 66,
  shield: 66,
  warning: 65,
  debtSettled: 64,
  mortgage: 62,
  tradePing: 60,
  questPosted: 58,
  stamp: 56,
  judgeStamp: 56,
  returned: 54,
  send: 52,
  coinBid: 50,
  rentPaid: 48,
  coinGain: 46,
  coinLoss: 44,
  teamJoined: 42,
  teamLeft: 42,
  pause: 40,
  resume: 40,
  turnStart: 38,
  error: 36,
  cancel: 34,
  timeUp: 33,
  turnEnd: 30,
  coinStep: 20,
  uiClick: 10,
};

/** How many cues at most are played for one batch of events. */
const MAX_CUES_PER_BATCH = 3;
/** Spacing between stacked cues so they read as a sequence, not a chord. */
const CUE_STAGGER_MS = 110;

function cueForJudge(event: GameEvent): CueName | null {
  switch (event.type) {
    case 'SUBMISSION_SENT':
    case 'PRODUCT_PLAN_SENT':
      return 'tradePing';
    case 'SUBMISSION_APPROVED':
    case 'SUBMISSION_SCORED':
      return 'judgeStamp';
    case 'SUBMISSION_RETURNED':
      return 'returned';
    case 'CHANGE_REQUEST_SET':
      return 'questPosted';
    case 'PLAY_STARTED':
      return 'gameStart';
    case 'PLAY_ENDED':
      return 'fanfare';
    case 'ROUND_STARTED':
      return 'roundStart';
    case 'STAGE_CHANGED':
      return 'stamp';
    case 'PAUSED':
      return 'pause';
    case 'RESUMED':
      return 'resume';
    case 'ROOM_RESET':
      return 'roomReset';
    default:
      return null;
  }
}

function cueForHost(event: GameEvent): CueName | null {
  switch (event.type) {
    case 'TEAM_ADDED':
    case 'TEAM_READMITTED':
      return 'teamJoined';
    case 'TEAM_REMOVED':
      return 'teamLeft';
    case 'PLAY_STARTED':
      return 'gameStart';
    case 'PLAY_ENDED':
      return 'fanfare';
    case 'ROUND_STARTED':
      return 'roundStart';
    case 'STAGE_CHANGED':
      return 'stamp';
    case 'PAUSED':
      return 'pause';
    case 'RESUMED':
      return 'resume';
    case 'ROOM_RESET':
      return 'roomReset';
    case 'AUCTION_STARTED':
      return 'auctionStart';
    case 'AUCTION_WON':
      return 'auctionWon';
    case 'AUCTION_PASSED':
      return 'auctionPassed';
    case 'HACKATHON_STARTED':
      return 'hackathonAlarm';
    case 'HACKATHON_WON':
      return 'coinGain';
    case 'BANKRUPT':
      return 'bankrupt';
    case 'DEBT_OPENED':
      return 'warning';
    case 'MARKET_SHIFTED':
      return 'marketShift';
    case 'QUEST_POSTED':
      return 'questPosted';
    case 'QUEST_CLAIMED':
      return 'tradePing';
    case 'QUEST_COMPLETED':
      return 'missionComplete';
    case 'QUEST_CANCELLED':
    case 'QUEST_CLAIM_REJECTED':
      return 'cancel';
    case 'SUBMISSION_SENT':
    case 'PRODUCT_PLAN_SENT':
      return 'tradePing';
    case 'SUBMISSION_SCORED':
    case 'JUDGE_MARKS_SET':
      return 'judgeStamp';
    case 'HOST_CORRECTION':
      return 'stamp';
    case 'QUESTIONS_LOADED':
    case 'MAX_TEAMS_SET':
    case 'CHANGE_REQUEST_SET':
      return 'stamp';
    default:
      return null;
  }
}

function cueForPlayer(event: GameEvent, role: string, myTeamId?: string): CueName | null {
  const mine = (teamId: string): boolean => role === 'team' && myTeamId !== undefined && teamId === myTeamId;
  const watching = role === 'spectator';

  switch (event.type) {
    // --- Turn flow ---
    case 'TURN_STARTED':
      return mine(event.teamId) || watching ? 'turnStart' : null;
    case 'TURN_ENDED':
      return mine(event.teamId) || watching ? 'turnEnd' : null;
    case 'ROUND_STARTED':
      return 'roundStart';
    case 'PLAY_STARTED':
      return 'gameStart';
    case 'PLAY_ENDED':
      return 'fanfare';
    case 'STAGE_CHANGED':
      return 'stamp';
    case 'PAUSED':
      return 'pause';
    case 'RESUMED':
      return 'resume';
    case 'ROOM_RESET':
      return 'roomReset';
    case 'TEAM_ADDED':
    case 'TEAM_READMITTED':
      return mine(event.teamId) ? null : 'teamJoined';
    case 'TEAM_REMOVED':
      return 'teamLeft';

    // --- Questions ---
    case 'QUESTION_ASKED':
      return mine(event.teamId) || watching ? 'questionAlert' : null;
    case 'ANSWERED':
      return event.correct ? 'correct' : 'wrong';
    case 'HINT_USED':
      return mine(event.teamId) ? 'powerCard' : null;
    case 'DUEL_RESULT':
      return event.won ? 'correct' : 'wrong';

    // --- Buying, auctions, rent ---
    case 'BOUGHT':
    case 'TRADE_ACCEPTED':
    case 'REDEEMED':
      return 'purchase';
    case 'MORTGAGED':
      return mine(event.teamId) || watching ? 'mortgage' : null;
    case 'UPGRADED':
      return 'purchase';
    case 'DOWNGRADED':
      return mine(event.teamId) || watching ? 'mortgage' : null;
    case 'AUCTION_STARTED':
      return 'auctionStart';
    case 'BID_PLACED':
      return 'coinBid';
    case 'AUCTION_WON':
      return 'auctionWon';
    case 'AUCTION_PASSED':
      return 'auctionPassed';
    case 'BUY_SKIPPED':
      return mine(event.teamId) ? 'cancel' : null;
    case 'RENT_DUE':
      return mine(event.teamId) || watching ? 'rentDue' : null;
    case 'RENT_PAID':
      if (role === 'team' && myTeamId && event.teamId !== myTeamId && event.creditorId !== myTeamId) {
        return 'rentPaid';
      }
      return watching ? 'rentPaid' : null;
    case 'RENT_WAIVED':
      return mine(event.teamId) || watching ? 'shield' : null;
    case 'SHIELD_USED':
      return 'shield';

    // --- Cash ---
    case 'CASH_CHANGED':
      if (role === 'team' && myTeamId) {
        if (event.teamId !== myTeamId) return null;
        return event.delta > 0 ? 'coinGain' : event.delta < 0 ? 'coinLoss' : null;
      }
      if (watching) return event.delta > 0 ? 'coinGain' : event.delta < 0 ? 'coinLoss' : null;
      return null;
    case 'HOST_CORRECTION':
      return mine(event.teamId) || watching ? 'stamp' : null;
    case 'DEBT_OPENED':
      return 'warning';
    case 'DEBT_SETTLED':
      return mine(event.teamId) || watching ? 'debtSettled' : null;
    case 'BANKRUPT':
      return 'bankrupt';

    // --- Cards, mysteries, twists ---
    case 'CARD_USED':
    case 'DOUBLE_RENT_ARMED':
      return 'powerCard';
    case 'CARD_DISCARDED':
      return mine(event.teamId) ? 'cancel' : null;
    case 'CHANCE_DRAWN':
    case 'MYSTERY_RESULT':
    case 'CARD_DRAWN':
    case 'TWIST_RECEIVED':
    case 'MISSION_ASSIGNED':
    case 'OPEN_SOURCE_PAID':
    case 'PREMIUM_PLAN_PAID':
      return 'mystery';
    case 'GLITCH_JUMP':
    case 'RATE_LIMITED':
    case 'PROMPT_INJECTION':
      return 'warning';
    case 'RATE_LIMIT_BLOCKED':
      return mine(event.teamId) || watching ? 'error' : null;
    case 'MISSION_CHECKED':
      if (!event.achieved) return null;
      return mine(event.teamId) || watching ? 'missionComplete' : null;
    case 'MARKET_SHIFTED':
      return 'marketShift';
    case 'NET_WORTH_FROZEN':
      return 'stamp';

    // --- Hackathon ---
    case 'HACKATHON_STARTED':
      return 'hackathonAlarm';
    case 'HACKATHON_WON':
      return mine(event.teamId) ? null : 'coinGain';
    case 'HACKATHON_ENDED':
      return event.winnerId === null ? 'timeUp' : null;

    // --- Trading ---
    case 'TRADE_SENT':
    case 'TRADE_COUNTERED':
      return null; // Handled directly via view.trades watcher in App.tsx so every incoming offer/counter pings reliably.
    case 'TRADE_REJECTED':
    case 'TRADE_CANCELLED':
      return 'cancel';
    case 'TRADE_EXPIRED':
      return 'timeUp';
    case 'BROADCAST_RESPONDED':
      return mine(event.teamId) ? null : 'tradePing';

    // --- Side quests ---
    case 'QUEST_POSTED':
      return 'questPosted';
    case 'QUEST_CLAIMED':
      return mine(event.teamId) ? 'send' : null;
    case 'QUEST_COMPLETED':
      return mine(event.teamId) ? 'missionComplete' : 'coinGain';
    case 'QUEST_CLAIM_REJECTED':
      return mine(event.teamId) ? 'returned' : null;
    case 'QUEST_CANCELLED':
      return 'cancel';

    // --- Build and judging ---
    case 'SUBMISSION_SENT':
      return mine(event.teamId) ? 'send' : null;
    case 'PRODUCT_PLAN_SENT':
      return mine(event.teamId) ? 'send' : null;
    case 'SUBMISSION_APPROVED':
      return mine(event.teamId) || watching ? 'judgeStamp' : null;
    case 'SUBMISSION_RETURNED':
      return mine(event.teamId) ? 'returned' : null;
    case 'SUBMISSION_SCORED':
      return mine(event.teamId) || watching ? 'judgeStamp' : null;
    case 'JUDGE_MARKS_SET':
      return mine(event.teamId) ? 'judgeStamp' : null;
    case 'CHANGE_REQUEST_SET':
      return 'questPosted';

    default:
      return null;
  }
}

/** Picks the cue a single event deserves for this viewer, or null for silence. */
export function cueForEvent(event: GameEvent, role: string, myTeamId?: string): CueName | null {
  if (role === 'judge') return cueForJudge(event);
  if (role === 'host') return cueForHost(event);
  return cueForPlayer(event, role, myTeamId);
}

/** Plays one named cue. Safe to call with an unknown name. */
export function playCue(name: CueName): void {
  CUES[name]?.();
}

/** Plays the appropriate sound effect for a game event based on the viewer's role. */
export function playEventSound(event: GameEvent, role: string, myTeamId?: string): void {
  if (!isSoundEnabled()) return;
  const cue = cueForEvent(event, role, myTeamId);
  if (cue) playCue(cue);
}

/**
 * Plays the sounds for a whole batch of events at once. Duplicate cues collapse,
 * only the most meaningful few survive, and they are staggered so a single busy
 * turn (buy + cash + turn end) reads as a short phrase.
 */
export function playEventSounds(events: readonly GameEvent[], role: string, myTeamId?: string): void {
  if (!isSoundEnabled()) return;
  const seen = new Set<CueName>();
  for (const event of events) {
    const cue = cueForEvent(event, role, myTeamId);
    if (cue) seen.add(cue);
  }
  if (seen.size === 0) return;
  const ordered = [...seen].sort((a, b) => CUE_PRIORITY[b] - CUE_PRIORITY[a]).slice(0, MAX_CUES_PER_BATCH);
  const canStagger = typeof window !== 'undefined' && typeof window.setTimeout === 'function';
  ordered.forEach((cue, i) => {
    if (i === 0 || !canStagger) playCue(cue);
    else window.setTimeout(() => playCue(cue), i * CUE_STAGGER_MS);
  });
}

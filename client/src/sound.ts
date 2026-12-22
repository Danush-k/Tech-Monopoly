import type { GameEvent } from '@tm/shared';

const SOUND_KEY = 'tm.sound';
const VOLUME_KEY = 'tm.volume';

/**
 * Calibrated master gain feeding a warm parlor ambience bus and gentle peak
 * limiter so every cue sits naturally at the same perceived loudness without
 * digital pumping or harsh clipping.
 */
const MASTER_GAIN = 1.9;

let audioCtx: AudioContext | null = null;
let dryBus: GainNode | null = null;
let wetSend: GainNode | null = null;
let masterBus: AudioNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let pinkNoiseBuffer: AudioBuffer | null = null;
let lastPlayedAt = new Map<string, number>();

function ctx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    audioCtx = new AudioCtor();
    dryBus = null;
    wetSend = null;
    masterBus = null;
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

/**
 * Synthesizes a subtle, short wooden-room early-reflection impulse response
 * (~0.36s) so acoustic strikes feel placed in a real tabletop room instead of
 * flat dry oscillator beeps.
 */
function createRoomImpulse(c: AudioContext): AudioBuffer | null {
  if (typeof c.createConvolver !== 'function') return null;
  const duration = 0.36;
  const length = Math.max(1, Math.floor(c.sampleRate * duration));
  const impulse = c.createBuffer(2, length, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, 3.2);
      // Slight soft low-pass smoothing mimics warm oak/felt absorption.
      const white = (Math.random() * 2 - 1) * env;
      lp = lp * 0.62 + white * 0.38;
      // Gentle discrete early reflections in first 40ms.
      let refl = 0;
      if (i === Math.floor(c.sampleRate * (0.011 + ch * 0.002))) refl = 0.38;
      if (i === Math.floor(c.sampleRate * (0.023 + ch * 0.003))) refl = -0.24;
      if (i === Math.floor(c.sampleRate * (0.037 + ch * 0.002))) refl = 0.16;
      data[i] = (lp * 0.52 + refl * 0.28);
    }
  }
  return impulse;
}

function getBuses(c: AudioContext): { dry: AudioNode; wet: AudioNode } {
  if (dryBus && wetSend && masterBus) return { dry: dryBus, wet: wetSend };

  // Master gentle peak limiter + subtle warmth rolloff.
  let out: AudioNode = c.destination;
  if (typeof c.createDynamicsCompressor === 'function') {
    const comp = c.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-10, c.currentTime);
    comp.knee.setValueAtTime(18, c.currentTime);
    comp.ratio.setValueAtTime(4, c.currentTime);
    comp.attack.setValueAtTime(0.008, c.currentTime);
    comp.release.setValueAtTime(0.22, c.currentTime);
    comp.connect(c.destination);
    out = comp;
  }

  const warmth = c.createBiquadFilter();
  warmth.type = 'lowpass';
  warmth.frequency.setValueAtTime(6800, c.currentTime);
  warmth.Q.setValueAtTime(0.55, c.currentTime);
  warmth.connect(out);
  masterBus = warmth;

  const dry = c.createGain();
  dry.gain.setValueAtTime(1, c.currentTime);
  dry.connect(warmth);
  dryBus = dry;

  const wet = c.createGain();
  wet.gain.setValueAtTime(0.18, c.currentTime);
  const impulse = createRoomImpulse(c);
  if (impulse && typeof c.createConvolver === 'function') {
    const conv = c.createConvolver();
    conv.buffer = impulse;
    wet.connect(conv);
    conv.connect(warmth);
  } else {
    wet.connect(warmth);
  }
  wetSend = wet;

  return { dry, wet };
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
  const length = Math.floor(c.sampleRate * 0.35);
  const buf = c.createBuffer(1, length, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buf;
  return buf;
}

/** Pink-weighted noise buffer for warmer paper, parchment, and felt sounds. */
function getPinkNoiseBuffer(c: AudioContext): AudioBuffer {
  if (pinkNoiseBuffer && pinkNoiseBuffer.sampleRate === c.sampleRate) return pinkNoiseBuffer;
  const length = Math.floor(c.sampleRate * 0.35);
  const buf = c.createBuffer(1, length, c.sampleRate);
  const data = buf.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.950 * b2 + white * 0.048;
    data[i] = (b0 + b1 + b2 + white * 0.18) * 1.45;
  }
  pinkNoiseBuffer = buf;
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

function ready(): { c: AudioContext; vol: number; dry: AudioNode; wet: AudioNode } | null {
  if (!isSoundEnabled()) return null;
  const vol = getVolume();
  if (vol <= 0) return null;
  const c = ctx();
  if (!c) return null;
  const { dry, wet } = getBuses(c);
  return { c, vol, dry, wet };
}

function connectOut(
  node: AudioNode,
  dry: AudioNode,
  wet: AudioNode,
  roomAmt = 0.45,
): void {
  node.connect(dry);
  if (roomAmt > 0) {
    const send = (node as AudioNode & { context: AudioContext }).context.createGain();
    send.gain.setValueAtTime(roomAmt, (node as AudioNode & { context: AudioContext }).context.currentTime);
    node.connect(send);
    send.connect(wet);
  }
}

/**
 * Low-level shaped oscillator primitive routed through the warm parlor bus.
 */
function tone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.06,
  delay = 0,
  freqEnd?: number,
  options?: { attack?: number; cutoff?: number; room?: number },
): void {
  const r = ready();
  if (!r) return;
  const { c, vol, dry, wet } = r;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const filter = c.createBiquadFilter();
  const gain = c.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freq), now);
  if (freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
  }

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(options?.cutoff ?? 3600, now);

  const attack = options?.attack ?? 0.008;
  const peak = Math.min(0.85, gainPeak * MASTER_GAIN * vol);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(Math.max(0.0002, peak), now + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(filter);
  filter.connect(gain);
  connectOut(gain, dry, wet, options?.room ?? 0.45);
  osc.start(now);
  osc.stop(now + duration + 0.03);
}

/**
 * Band-passed noise transient for wood knocks, felt bounces, parchment slides,
 * and coin attack clicks.
 */
function noiseBurst(
  duration: number,
  filterFreq: number,
  q: number,
  gainPeak: number,
  delay = 0,
  options?: { pink?: boolean; attack?: number; room?: number; filterEnd?: number },
): void {
  const r = ready();
  if (!r) return;
  const { c, vol, dry, wet } = r;
  const now = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = options?.pink ? getPinkNoiseBuffer(c) : getNoiseBuffer(c);

  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, now);
  if (options?.filterEnd !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, options.filterEnd), now + duration);
  }
  filter.Q.setValueAtTime(q, now);

  const gain = c.createGain();
  const attack = options?.attack ?? 0.003;
  const peak = Math.min(0.85, gainPeak * MASTER_GAIN * vol);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(Math.max(0.0002, peak), now + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  connectOut(gain, dry, wet, options?.room ?? 0.35);
  src.start(now);
  src.stop(now + duration + 0.02);
}

// ---------------------------------------------------------------------------
// Acoustic tabletop instrument primitives (walnut, felt, brass, parchment)
// ---------------------------------------------------------------------------

/** Silky looping pink-noise mist swell for smoke, fog, and atmospheric reveals. */
function ambientMist(
  duration: number,
  freqStart: number,
  freqEnd: number,
  gainPeak = 0.04,
  delay = 0,
  options?: { q?: number; attack?: number; room?: number },
): void {
  const r = ready();
  if (!r) return;
  const { c, vol, dry, wet } = r;
  const now = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = getPinkNoiseBuffer(c);
  src.loop = true;

  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(Math.max(80, freqStart), now);
  filter.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), now + duration);
  filter.Q.setValueAtTime(options?.q ?? 1.1, now);

  const gain = c.createGain();
  const attack = Math.min(duration * 0.45, options?.attack ?? duration * 0.32);
  const peak = Math.min(0.85, gainPeak * MASTER_GAIN * vol);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(Math.max(0.0002, peak), now + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  connectOut(gain, dry, wet, options?.room ?? 0.85);
  src.start(now);
  src.stop(now + duration + 0.04);
}

/** Resonant crystalline glass-sphere harmonic for the Secret Mission orb landing. */
function crystalOrb(freq: number, duration: number, gainPeak = 0.048, delay = 0): void {
  tone(freq, duration, 'sine', gainPeak, delay, undefined, { attack: 0.012, cutoff: 5200, room: 0.9 });
  tone(freq * 1.003, duration * 0.88, 'sine', gainPeak * 0.55, delay, undefined, { attack: 0.018, cutoff: 5200, room: 0.9 });
  tone(freq * 2.002, duration * 0.52, 'sine', gainPeak * 0.24, delay + 0.01, undefined, { attack: 0.01, cutoff: 6000, room: 0.88 });
  tone(freq * 3.01, duration * 0.26, 'sine', gainPeak * 0.1, delay + 0.02, undefined, { attack: 0.008, cutoff: 6500, room: 0.8 });
}

/** Warm vibraphone / brass desk-bell note with soft overtone decay & micro mallet attack. */
function warmChime(freq: number, duration: number, gainPeak = 0.075, delay = 0): void {
  tone(freq, duration, 'sine', gainPeak, delay, undefined, { attack: 0.005, cutoff: 3800, room: 0.72 });
  tone(freq * 2, duration * 0.42, 'sine', gainPeak * 0.24, delay, undefined, { attack: 0.004, cutoff: 4200, room: 0.65 });
  tone(freq * 3.005, duration * 0.16, 'sine', gainPeak * 0.09, delay, undefined, { attack: 0.003, cutoff: 5200, room: 0.55 });
  noiseBurst(0.012, Math.min(4200, freq * 2.4), 2.4, gainPeak * 0.2, delay, { attack: 0.001, room: 0.25 });
}

/** Rosewood marimba / wooden xylophone bar note with authentic woody 4x transient. */
function feltMallet(freq: number, duration: number, gainPeak = 0.085, delay = 0): void {
  tone(freq, duration, 'triangle', gainPeak, delay, undefined, { attack: 0.004, cutoff: 2100, room: 0.5 });
  tone(freq, duration * 0.85, 'sine', gainPeak * 0.45, delay, undefined, { attack: 0.004, cutoff: 1800, room: 0.5 });
  tone(freq * 3.98, Math.min(0.05, duration * 0.2), 'sine', gainPeak * 0.16, delay, undefined, { attack: 0.002, cutoff: 3600, room: 0.3 });
  noiseBurst(0.014, Math.min(2800, freq * 3.1), 2.2, gainPeak * 0.22, delay, { attack: 0.001, room: 0.22 });
}

/** Turned-hardwood tap (pawn, gavel, oak table knock). */
function woodTap(pitch: number, duration: number, gainPeak = 0.095, delay = 0): void {
  tone(pitch, duration, 'sine', gainPeak, delay, pitch * 0.48, { attack: 0.002, cutoff: 1600, room: 0.3 });
  tone(pitch * 1.48, duration * 0.45, 'triangle', gainPeak * 0.32, delay, pitch * 0.9, { attack: 0.002, cutoff: 2200, room: 0.25 });
  noiseBurst(Math.min(0.04, duration * 0.65), Math.max(480, pitch * 3.2), 2.0, gainPeak * 0.52, delay, { attack: 0.001, room: 0.22 });
}

/** Authentic metallic brass coin clink using inharmonic circular-plate partials. */
function brassCoin(freq = 2350, duration = 0.22, gainPeak = 0.046, delay = 0): void {
  tone(freq, duration, 'sine', gainPeak, delay, undefined, { attack: 0.002, cutoff: 6400, room: 0.55 });
  tone(freq * 1.58, duration * 0.65, 'sine', gainPeak * 0.48, delay, undefined, { attack: 0.001, cutoff: 6800, room: 0.55 });
  tone(freq * 2.76, duration * 0.28, 'sine', gainPeak * 0.24, delay, undefined, { attack: 0.001, cutoff: 6800, room: 0.45 });
  noiseBurst(0.009, 5200, 3.0, gainPeak * 0.45, delay, { attack: 0.001, room: 0.25 });
}

/** Soft paper/parchment slide for deed cards, mortgages, and drawers. */
function parchment(duration: number, centerFreq = 1550, gainPeak = 0.055, delay = 0, freqEnd?: number): void {
  noiseBurst(duration, centerFreq, 0.85, gainPeak, delay, {
    pink: true,
    attack: Math.min(0.018, duration * 0.28),
    room: 0.28,
    filterEnd: freqEnd,
  });
}

/** Warm muted low brass / cello tone (replaces harsh sawtooth and square buzzers). */
function lowBrass(freq: number, duration: number, gainPeak = 0.09, delay = 0, freqEnd?: number): void {
  tone(freq, duration, 'triangle', gainPeak, delay, freqEnd, { attack: 0.016, cutoff: 780, room: 0.45 });
  tone(freq * 0.5, duration * 0.9, 'sine', gainPeak * 0.55, delay, freqEnd ? freqEnd * 0.5 : undefined, { attack: 0.018, cutoff: 520, room: 0.4 });
  tone(freq * 2, duration * 0.45, 'triangle', gainPeak * 0.16, delay, freqEnd ? freqEnd * 2 : undefined, { attack: 0.02, cutoff: 980, room: 0.35 });
}

/** Soft cooldown check to stop duplicate triggers from rapid re-renders or double hooks. */
function canPlayKey(key: string, cooldownMs = 140): boolean {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const prev = lastPlayedAt.get(key) ?? -Infinity;
  if (now - prev < cooldownMs) return false;
  lastPlayedAt.set(key, now);
  return true;
}

// ---------------------------------------------------------------------------
// Core tabletop actions: dice, tokens, turns
// ---------------------------------------------------------------------------

/** Instant tactile leather-cup pickup & first ivory tap on Roll button press. */
export function playDicePickup(): void {
  if (!isSoundEnabled()) return;
  unlockAudio();
  parchment(0.065, 920, 0.042, 0, 1450);
  woodTap(310, 0.04, 0.062, 0.025);
  woodTap(385, 0.036, 0.048, 0.075);
}

/**
 * Full 2.0s organic leather-cup & ivory dice tumble spanning the entire 3D
 * throw, tapering cleanly into the felt landing thud at 2.20s.
 */
export function playDiceShake(): void {
  if (!isSoundEnabled()) return;
  const pattern = [
    // Initial throw rattle (vigorous)
    { d: 0.0, p: 295, g: 0.072 },
    { d: 0.058, p: 368, g: 0.066 },
    { d: 0.128, p: 258, g: 0.076 },
    { d: 0.195, p: 412, g: 0.062 },
    // Mid-air tumble & first table strike
    { d: 0.305, p: 332, g: 0.072 },
    { d: 0.415, p: 282, g: 0.064 },
    { d: 0.545, p: 392, g: 0.058 },
    // Rolling & slowing bounces across baize felt
    { d: 0.72, p: 296, g: 0.054 },
    { d: 0.91, p: 356, g: 0.048 },
    { d: 1.13, p: 274, g: 0.042 },
    { d: 1.38, p: 338, g: 0.035 },
    { d: 1.66, p: 264, g: 0.028 },
    { d: 1.92, p: 312, g: 0.022 },
  ];
  for (const hit of pattern) {
    woodTap(hit.p, 0.042, hit.g, hit.d);
  }
  parchment(0.18, 920, 0.03, 0.01, 1380);
  parchment(0.28, 760, 0.02, 0.68, 520);
}

/** Tactile baize-felt table thud with two realistic decaying micro-bounces. */
export function playDiceLand(): void {
  if (!isSoundEnabled() || !canPlayKey('diceLand', 160)) return;
  tone(132, 0.11, 'sine', 0.145, 0, 52, { attack: 0.002, cutoff: 420, room: 0.35 });
  noiseBurst(0.048, 560, 1.2, 0.085, 0, { pink: true, attack: 0.001, room: 0.25 });
  woodTap(215, 0.042, 0.055, 0.092);
  tone(162, 0.052, 'sine', 0.055, 0.175, 76, { attack: 0.002, cutoff: 380, room: 0.28 });
}

/** Subtle rosewood confirmation nod as roll total settles. */
export function playConfirm(): void {
  if (!isSoundEnabled() || !canPlayKey('confirm', 160)) return;
  feltMallet(587.33, 0.13, 0.052, 0); // D5
  feltMallet(739.99, 0.17, 0.048, 0.065); // F#5
}

/** Warm, dignified brass desk-bell fifth (D4 -> A4) unmistakably announcing YOUR turn. */
export function playTurnStart(): void {
  if (!isSoundEnabled() || !canPlayKey('turnStart', 550)) return;
  warmChime(293.66, 0.28, 0.072, 0); // D4
  warmChime(440.0, 0.42, 0.078, 0.11); // A4
}

/** Quiet descending wood nod as a turn concludes. */
export function playTurnEnd(): void {
  if (!isSoundEnabled() || !canPlayKey('turnEnd', 260)) return;
  feltMallet(440.0, 0.11, 0.042, 0); // A4
  feltMallet(293.66, 0.16, 0.044, 0.075); // D4
}

/** Polite gentle rosewood prompt when the Turn End wrap-up button unlocks. */
export function playWrapUpReady(): void {
  if (!isSoundEnabled() || !canPlayKey('wrapUpReady', 350)) return;
  feltMallet(369.99, 0.12, 0.045, 0); // F#4
  feltMallet(440.0, 0.19, 0.048, 0.08); // A4
}

/** Bright, refined ascending bell flourish signalling doubles — you roll again! */
export function playDoubles(): void {
  if (!isSoundEnabled() || !canPlayKey('doubles', 600)) return;
  warmChime(440.0, 0.2, 0.065, 0); // A4
  warmChime(587.33, 0.24, 0.068, 0.085); // D5
  brassCoin(2349.32, 0.22, 0.036, 0.15); // D7 sparkle
}

/** Soft turned-wood pawn hop tap on each intermediate board square. */
export function playTokenStep(): void {
  if (!isSoundEnabled()) return;
  const jitter = 0.96 + Math.random() * 0.08;
  woodTap(330 * jitter, 0.042, 0.052, 0);
}

/** Confident hardwood placement tap when a token arrives on its destination tile. */
export function playTokenLand(): void {
  if (!isSoundEnabled() || !canPlayKey('tokenLand', 140)) return;
  woodTap(210, 0.085, 0.095, 0);
  tone(118, 0.08, 'sine', 0.065, 0.005, 62, { attack: 0.002, cutoff: 340, room: 0.3 });
}

// ---------------------------------------------------------------------------
// Money & rent (clearly differentiated: receiving vs paying vs collecting)
// ---------------------------------------------------------------------------

/** Gratifying rent collection cue when ANOTHER player pays YOU rent. */
export function playRentCollected(): void {
  if (!isSoundEnabled() || !canPlayKey('rentCollected', 320)) return;
  brassCoin(2093.0, 0.22, 0.046, 0);
  brassCoin(2637.02, 0.28, 0.044, 0.075);
  warmChime(587.33, 0.3, 0.062, 0.05); // D5
  warmChime(880.0, 0.42, 0.064, 0.135); // A5
}

/** Dignified, understated coin payout cue when YOU pay rent to another owner. */
export function playRentPaid(): void {
  if (!isSoundEnabled() || !canPlayKey('rentPaid', 320)) return;
  parchment(0.065, 1900, 0.036, 0, 1150);
  brassCoin(1760.0, 0.13, 0.028, 0.02);
  feltMallet(329.63, 0.14, 0.055, 0.04); // E4
  feltMallet(220.0, 0.24, 0.058, 0.125); // A3
}

/** Polite cash-drawer tap & muted chime when rent falls due on your turn. */
export function playRentDue(): void {
  if (!isSoundEnabled() || !canPlayKey('rentDue', 280)) return;
  woodTap(280, 0.055, 0.06, 0);
  brassCoin(1567.98, 0.12, 0.026, 0.02);
  lowBrass(293.66, 0.18, 0.065, 0.055, 246.94); // D4 -> B3
}

/** Classic uplifting pass-Start (GO) marimba rise with subtle brass coin sparkle. */
export function playPassStart(): void {
  if (!isSoundEnabled() || !canPlayKey('passStart', 450)) return;
  feltMallet(293.66, 0.15, 0.062, 0); // D4
  feltMallet(369.99, 0.15, 0.062, 0.075); // F#4
  feltMallet(440.0, 0.18, 0.066, 0.15); // A4
  warmChime(587.33, 0.36, 0.07, 0.225); // D5
  brassCoin(2349.32, 0.24, 0.034, 0.25);
}

/** Crisp double silver coin clink when receiving money / bonuses. */
export function playCoinGain(): void {
  if (!isSoundEnabled() || !canPlayKey('coinGain', 180)) return;
  brassCoin(2217.46, 0.19, 0.042, 0); // C#7-ish shimmer
  brassCoin(2793.83, 0.26, 0.04, 0.075);
  feltMallet(587.33, 0.14, 0.042, 0.02);
}

/** Soft muted wood-and-coin drop when spending or paying a penalty. */
export function playCoinLoss(): void {
  if (!isSoundEnabled() || !canPlayKey('coinLoss', 180)) return;
  feltMallet(329.63, 0.13, 0.052, 0); // E4
  feltMallet(261.63, 0.19, 0.052, 0.075); // C4
  brassCoin(1480.0, 0.09, 0.018, 0.02);
}

// ---------------------------------------------------------------------------
// Property management & auctions
// ---------------------------------------------------------------------------

/** Deed parchment snap + warm brass/wood triad when purchasing a component. */
export function playPurchase(): void {
  if (!isSoundEnabled() || !canPlayKey('purchase', 220)) return;
  parchment(0.06, 1750, 0.048, 0, 1200);
  warmChime(293.66, 0.22, 0.062, 0.02); // D4
  warmChime(369.99, 0.26, 0.058, 0.085); // F#4
  warmChime(440.0, 0.36, 0.068, 0.15); // A4
}

/** Warm confident upward step when upgrading a component tier. */
export function playUpgrade(): void {
  if (!isSoundEnabled() || !canPlayKey('upgrade', 220)) return;
  woodTap(240, 0.055, 0.06, 0);
  warmChime(440.0, 0.22, 0.062, 0.03); // A4
  warmChime(587.33, 0.34, 0.068, 0.11); // D5
  brassCoin(2637.02, 0.2, 0.026, 0.14);
}

/** Restoring brass chord when redeeming a mortgaged component. */
export function playRedeem(): void {
  if (!isSoundEnabled() || !canPlayKey('redeem', 220)) return;
  parchment(0.07, 1500, 0.04, 0, 2100);
  warmChime(293.66, 0.2, 0.055, 0.03); // D4
  warmChime(440.0, 0.26, 0.058, 0.095); // A4
  warmChime(587.33, 0.32, 0.062, 0.16); // D5
}

/** Paper fold + subdued coin pair when mortgaging or downgrading for cash. */
export function playMortgage(): void {
  if (!isSoundEnabled() || !canPlayKey('mortgage', 220)) return;
  parchment(0.085, 1900, 0.05, 0, 950);
  feltMallet(349.23, 0.13, 0.05, 0.045); // F4
  brassCoin(1975.53, 0.16, 0.032, 0.09);
}

/** Confident mahogany gavel double-knock announcing an open auction. */
export function playAuctionStart(): void {
  if (!isSoundEnabled() || !canPlayKey('auctionStart', 400)) return;
  woodTap(165, 0.09, 0.115, 0);
  woodTap(165, 0.09, 0.105, 0.145);
  warmChime(440.0, 0.26, 0.048, 0.26);
}

/** Single crisp ivory/casino chip clink when a bid is placed. */
export function playCoinBid(): void {
  if (!isSoundEnabled() || !canPlayKey('coinBid', 90)) return;
  woodTap(520, 0.028, 0.042, 0);
  brassCoin(2489.02, 0.14, 0.038, 0.012);
}

/** Subtle wood chip tick for bid increment buttons (+10/+50/+100). */
export function playCoinStep(): void {
  if (!isSoundEnabled()) return;
  woodTap(620, 0.024, 0.034, 0);
}

/** Authoritative gavel strike + celebratory warm chord & coin shimmer on auction win. */
export function playAuctionWon(): void {
  if (!isSoundEnabled() || !canPlayKey('auctionWon', 350)) return;
  woodTap(155, 0.1, 0.125, 0);
  warmChime(440.0, 0.22, 0.06, 0.1); // A4
  warmChime(587.33, 0.28, 0.065, 0.175); // D5
  warmChime(739.99, 0.36, 0.068, 0.25); // F#5
  brassCoin(2349.32, 0.22, 0.034, 0.29);
  brassCoin(2959.96, 0.26, 0.03, 0.35);
}

/** Single muted gavel knock when an auction closes with no buyer. */
export function playAuctionPassed(): void {
  if (!isSoundEnabled() || !canPlayKey('auctionPassed', 300)) return;
  woodTap(160, 0.095, 0.09, 0);
}

/** Subtle wooden pocket-watch escapement tick during final countdown seconds. */
export function playAuctionTick(secondsLeft: number): void {
  if (!isSoundEnabled() || !canPlayKey(`tick-${secondsLeft}`, 250)) return;
  const pitch = secondsLeft <= 1 ? 660 : 520;
  woodTap(pitch, 0.026, 0.042, 0);
}

/** Classic brass carriage-clock double chime when a timer runs out. */
export function playTimeUp(): void {
  if (!isSoundEnabled() || !canPlayKey('timeUp', 450)) return;
  warmChime(440.0, 0.24, 0.062, 0); // A4
  warmChime(293.66, 0.38, 0.068, 0.16); // D4
}

// ---------------------------------------------------------------------------
// Challenges, mystery cards, warnings & game lifecycle
// ---------------------------------------------------------------------------

/** Subtle ivory-bell double chime when a challenge question opens for YOU. */
export function playQuestionAlert(): void {
  if (!isSoundEnabled() || !canPlayKey('questionAlert', 320)) return;
  warmChime(440.0, 0.2, 0.056, 0); // A4
  warmChime(587.33, 0.28, 0.062, 0.095); // D5
}

/** Crisp warm marimba rising triad on a correct answer. */
export function playCorrectAnswer(): void {
  if (!isSoundEnabled() || !canPlayKey('correct', 240)) return;
  feltMallet(440.0, 0.14, 0.068, 0); // A4
  feltMallet(587.33, 0.16, 0.072, 0.075); // D5
  warmChime(739.99, 0.3, 0.066, 0.15); // F#5
}

/** Tactful muted low-wood/cello descent on a wrong answer (zero harsh buzzer). */
export function playWrongAnswer(): void {
  if (!isSoundEnabled() || !canPlayKey('wrong', 240)) return;
  lowBrass(246.94, 0.17, 0.075, 0, 220.0); // B3 -> A3
  lowBrass(196.0, 0.28, 0.082, 0.125, 174.61); // G3 -> F3
}

/** Elegant card-draw parchment rustle + celesta-like broken chord for Mystery / Chance. */
export function playMystery(): void {
  if (!isSoundEnabled() || !canPlayKey('mystery', 280)) return;
  parchment(0.085, 1850, 0.044, 0, 1250);
  warmChime(440.0, 0.18, 0.048, 0.04); // A4
  warmChime(554.37, 0.2, 0.05, 0.105); // C#5
  warmChime(659.25, 0.28, 0.052, 0.17); // E5
}

/** Crisp card flick + protective brass harmonic when using a power card. */
export function playPowerCard(): void {
  if (!isSoundEnabled() || !canPlayKey('powerCard', 200)) return;
  parchment(0.055, 2200, 0.04, 0, 1500);
  warmChime(587.33, 0.22, 0.052, 0.03); // D5
  warmChime(880.0, 0.3, 0.05, 0.095); // A5
}

/** Warm glass/brass protective chord when a Shield waives rent. */
export function playShield(): void {
  if (!isSoundEnabled() || !canPlayKey('shield', 280)) return;
  warmChime(440.0, 0.22, 0.055, 0);
  warmChime(659.25, 0.32, 0.055, 0.06);
  parchment(0.11, 3000, 0.022, 0.05, 2200);
}

/** Serious muted low-horn pair for debt, rate limit, or glitch warning. */
export function playWarning(): void {
  if (!isSoundEnabled() || !canPlayKey('warning', 280)) return;
  lowBrass(220.0, 0.19, 0.078, 0, 196.0);
  lowBrass(164.81, 0.28, 0.082, 0.13, 146.83);
}

/** Soft relieved chord when a debt is cleared. */
export function playDebtSettled(): void {
  if (!isSoundEnabled() || !canPlayKey('debtSettled', 280)) return;
  warmChime(293.66, 0.22, 0.052, 0); // D4
  warmChime(392.0, 0.25, 0.056, 0.085); // G4
  warmChime(493.88, 0.34, 0.06, 0.17); // B4
}

/** Dignified, somber low-wood & muted bell descent on bankruptcy. */
export function playBankrupt(): void {
  if (!isSoundEnabled() || !canPlayKey('bankrupt', 800)) return;
  lowBrass(196.0, 0.26, 0.088, 0, 164.81);
  lowBrass(146.83, 0.36, 0.092, 0.19, 110.0);
  woodTap(120, 0.16, 0.07, 0.2);
}

/** Warm horn swell announcing a market shift between sides. */
export function playMarketShift(): void {
  if (!isSoundEnabled() || !canPlayKey('marketShift', 500)) return;
  lowBrass(220.0, 0.28, 0.062, 0, 329.63);
  warmChime(440.0, 0.32, 0.048, 0.18);
  warmChime(329.63, 0.36, 0.045, 0.28);
}

/** Classy brass double-chime announcing an all-team hackathon challenge. */
export function playHackathonAlarm(): void {
  if (!isSoundEnabled() || !canPlayKey('hackathonAlarm', 600)) return;
  warmChime(587.33, 0.22, 0.062, 0); // D5
  warmChime(739.99, 0.24, 0.062, 0.12); // F#5
  warmChime(880.0, 0.38, 0.068, 0.24); // A5
}

/** Timeless classic major-9th brass & vibraphone fanfare when play completes / victory. */
export function playFanfare(): void {
  if (!isSoundEnabled() || !canPlayKey('fanfare', 2000)) return;
  feltMallet(293.66, 0.22, 0.06, 0); // D4
  feltMallet(369.99, 0.22, 0.06, 0.1); // F#4
  warmChime(440.0, 0.36, 0.065, 0.2); // A4
  warmChime(587.33, 0.56, 0.072, 0.3); // D5
  warmChime(659.25, 0.52, 0.045, 0.38); // E5 warm maj9 color
  brassCoin(2349.32, 0.3, 0.028, 0.35);
}

/** Dignified, understated closing cadence for non-winning teams at game end. */
export function playDefeat(): void {
  if (!isSoundEnabled() || !canPlayKey('defeat', 2000)) return;
  warmChime(329.63, 0.28, 0.052, 0); // E4
  warmChime(293.66, 0.34, 0.052, 0.14); // D4
  warmChime(220.0, 0.52, 0.058, 0.28); // A3
}

// ---------------------------------------------------------------------------
// Trading, judging & room lifecycle
// ---------------------------------------------------------------------------

/** Refined silver desk-bell ping when a trade offer or counter arrives for YOU. */
export function playTradePing(): void {
  if (!isSoundEnabled() || !canPlayKey('tradePing', 320)) return;
  warmChime(739.99, 0.22, 0.058, 0); // F#5
  warmChime(880.0, 0.34, 0.062, 0.095); // A5
}

/** Handshake wood tap + warm confirming chord when a trade closes successfully. */
export function playTradeAccepted(): void {
  if (!isSoundEnabled() || !canPlayKey('tradeAccepted', 300)) return;
  woodTap(260, 0.06, 0.055, 0);
  warmChime(369.99, 0.24, 0.06, 0.03); // F#4
  warmChime(440.0, 0.28, 0.06, 0.105); // A4
  warmChime(587.33, 0.38, 0.066, 0.18); // D5
}

/** Polite muted wood tap when an offer is declined or cancelled. */
export function playCancel(): void {
  if (!isSoundEnabled() || !canPlayKey('cancel', 160)) return;
  woodTap(245, 0.065, 0.052, 0);
  feltMallet(220.0, 0.12, 0.036, 0.045);
}

/** Soft paper slide when sending a trade offer or build submission. */
export function playSend(): void {
  if (!isSoundEnabled() || !canPlayKey('send', 160)) return;
  parchment(0.11, 1450, 0.044, 0, 2200);
  feltMallet(440.0, 0.1, 0.036, 0.03);
}

/** Soft "needs another look" cue when a judge returns a submission. */
export function playReturned(): void {
  if (!isSoundEnabled() || !canPlayKey('returned', 220)) return;
  feltMallet(392.0, 0.13, 0.052, 0);
  feltMallet(311.13, 0.2, 0.052, 0.095);
}

/** Warm celebratory chime when a secret mission or side quest completes. */
export function playMissionComplete(): void {
  if (!isSoundEnabled() || !canPlayKey('missionComplete', 350)) return;
  feltMallet(440.0, 0.13, 0.055, 0);
  feltMallet(587.33, 0.14, 0.058, 0.075);
  warmChime(739.99, 0.24, 0.06, 0.15);
  warmChime(880.0, 0.36, 0.064, 0.225);
}

/** Crisp refined notice when a host posts a side quest or change request. */
export function playQuestPosted(): void {
  if (!isSoundEnabled() || !canPlayKey('questPosted', 350)) return;
  warmChime(587.33, 0.18, 0.05, 0);
  warmChime(739.99, 0.26, 0.054, 0.095);
}

/** Welcoming warm two-note interval when a team joins the room. */
export function playTeamJoined(): void {
  if (!isSoundEnabled() || !canPlayKey('teamJoined', 220)) return;
  feltMallet(392.0, 0.12, 0.048, 0);
  warmChime(587.33, 0.22, 0.05, 0.075);
}

/** Quiet descending note when a team leaves or is removed. */
export function playTeamLeft(): void {
  if (!isSoundEnabled() || !canPlayKey('teamLeft', 220)) return;
  feltMallet(392.0, 0.12, 0.045, 0);
  feltMallet(293.66, 0.2, 0.046, 0.08);
}

/** Classic ascending opening cadence when play begins. */
export function playGameStart(): void {
  if (!isSoundEnabled() || !canPlayKey('gameStart', 1000)) return;
  feltMallet(293.66, 0.16, 0.058, 0); // D4
  feltMallet(369.99, 0.16, 0.06, 0.095); // F#4
  feltMallet(440.0, 0.18, 0.064, 0.19); // A4
  warmChime(587.33, 0.44, 0.07, 0.285); // D5
}

/** Elegant single grandfather-clock brass bell at the start of each new round. */
export function playRoundStart(): void {
  if (!isSoundEnabled() || !canPlayKey('roundStart', 500)) return;
  warmChime(440.0, 0.42, 0.055, 0); // A4
}

/** Calm descending wood pair when the host pauses the game. */
export function playPause(): void {
  if (!isSoundEnabled() || !canPlayKey('pause', 300)) return;
  feltMallet(440.0, 0.14, 0.05, 0);
  feltMallet(329.63, 0.22, 0.052, 0.095);
}

/** Calm ascending wood pair when the host resumes play. */
export function playResume(): void {
  if (!isSoundEnabled() || !canPlayKey('resume', 300)) return;
  feltMallet(329.63, 0.14, 0.05, 0);
  feltMallet(440.0, 0.22, 0.052, 0.095);
}

/** Soft deck-reshuffle brush when resetting a room for a fresh game. */
export function playRoomReset(): void {
  if (!isSoundEnabled() || !canPlayKey('roomReset', 600)) return;
  parchment(0.18, 1250, 0.052, 0, 1700);
  warmChime(293.66, 0.24, 0.048, 0.14);
}

// ---------------------------------------------------------------------------
// Interface feedback (tactile, subtle, never shrill)
// ---------------------------------------------------------------------------

/** Soft muted walnut click for ordinary button presses. */
export function playUiClick(): void {
  if (!isSoundEnabled()) return;
  woodTap(560, 0.028, 0.036, 0);
}

/** Subtle refined marimba pip for switching tabs, filters, or items. */
export function playUiSelect(): void {
  if (!isSoundEnabled()) return;
  feltMallet(659.25, 0.065, 0.038, 0);
}

/** Soft linen/drawer swoosh when opening a modal or panel. */
export function playUiOpen(): void {
  if (!isSoundEnabled() || !canPlayKey('uiOpen', 90)) return;
  parchment(0.09, 1050, 0.032, 0, 1650);
  feltMallet(369.99, 0.09, 0.028, 0.015);
}

/** Soft closing linen swoosh when dismissing a modal or panel. */
export function playUiClose(): void {
  if (!isSoundEnabled() || !canPlayKey('uiClose', 90)) return;
  parchment(0.08, 1450, 0.028, 0, 880);
  feltMallet(293.66, 0.08, 0.024, 0.015);
}

/** Tactile cardstock snap when inspecting a board tile or deed card. */
export function playCardInspect(): void {
  if (!isSoundEnabled()) return;
  parchment(0.036, 2100, 0.04, 0, 1300);
  feltMallet(523.25, 0.075, 0.042, 0.012);
}

/** Soft cardstock tuck when closing a deed popover. */
export function playCardClose(): void {
  if (!isSoundEnabled()) return;
  parchment(0.032, 1400, 0.028, 0, 900);
  feltMallet(392.0, 0.065, 0.034, 0.01);
}

/** Tactful dull wooden knock when an action is refused (zero harsh square beep). */
export function playError(): void {
  if (!isSoundEnabled() || !canPlayKey('error', 180)) return;
  lowBrass(185.0, 0.1, 0.06, 0, 165.0);
  lowBrass(155.56, 0.14, 0.06, 0.095, 138.59);
}

/** Gentle subtle chat bell notification. */
export function playChatMessage(): void {
  if (!isSoundEnabled() || !canPlayKey('chat', 300)) return;
  warmChime(880.0, 0.16, 0.034, 0);
}

/** Ink-and-rubber desk stamp for approvals, saved settings, or host corrections. */
export function playStamp(): void {
  if (!isSoundEnabled() || !canPlayKey('stamp', 150)) return;
  woodTap(148, 0.08, 0.088, 0);
  parchment(0.04, 620, 0.04, 0, 420);
  warmChime(587.33, 0.14, 0.032, 0.055);
}

/** Clean confirmation chime for judge approvals and saved scores. */
export function playJudgeStamp(): void {
  if (!isSoundEnabled() || !canPlayKey('judgeStamp', 150)) return;
  feltMallet(440.0, 0.11, 0.048, 0);
  warmChime(587.33, 0.22, 0.052, 0.065);
}

// ---------------------------------------------------------------------------
// Dedicated special board component sound signatures
// ---------------------------------------------------------------------------

/** Treasure stage 1: antique brass latch unlock + velvet anticipation. */
export function playTreasureActivate(): void {
  if (!isSoundEnabled() || !canPlayKey('treasureActivate', 400)) return;
  woodTap(420, 0.032, 0.055, 0);
  brassCoin(1864.66, 0.16, 0.034, 0.015);
  warmChime(293.66, 0.24, 0.045, 0.06); // D4
}

/** Treasure stage 2: heavy oak lid hinging open into warm golden light. */
export function playTreasureOpen(): void {
  if (!isSoundEnabled() || !canPlayKey('treasureOpen', 400)) return;
  parchment(0.24, 620, 0.042, 0, 1280);
  tone(220, 0.22, 'triangle', 0.042, 0.02, 340, { attack: 0.03, cutoff: 1100, room: 0.5 });
  warmChime(440.0, 0.34, 0.052, 0.09); // A4
  warmChime(554.37, 0.34, 0.044, 0.15); // C#5
}

/** Treasure stage 3: reward card rising with refined gold coin cascade. */
export function playTreasureReveal(): void {
  if (!isSoundEnabled() || !canPlayKey('treasureReveal', 400)) return;
  brassCoin(2093.0, 0.24, 0.044, 0);
  brassCoin(2637.02, 0.28, 0.042, 0.075);
  brassCoin(3135.96, 0.32, 0.032, 0.15);
  warmChime(587.33, 0.32, 0.062, 0.04); // D5
  warmChime(739.99, 0.38, 0.06, 0.12); // F#5
  warmChime(880.0, 0.5, 0.066, 0.2); // A5
}

/** Secret Mission stage 1: swirling mist swell rising around the empty pedestal. */
export function playMissionSmokeIn(): void {
  if (!isSoundEnabled() || !canPlayKey('missionSmokeIn', 500)) return;
  ambientMist(0.88, 220, 620, 0.068, 0, { q: 1.0, attack: 0.34, room: 0.92 });
  ambientMist(0.75, 420, 260, 0.036, 0.16, { q: 1.6, attack: 0.22, room: 0.92 });
  lowBrass(110.0, 0.65, 0.044, 0.02, 103.83); // Deep hushed A2 -> Ab2 suspense
}

/** Secret Mission stage 2: crystal ball landing on pedestal + glass harmonic resonance. */
export function playMissionOrbLand(): void {
  if (!isSoundEnabled() || !canPlayKey('missionOrbLand', 400)) return;
  woodTap(128, 0.095, 0.082, 0); // Soft velvet pedestal impact
  ambientMist(0.62, 560, 1180, 0.048, 0, { q: 1.2, attack: 0.05, room: 0.9 }); // Smoke shock-ring whoosh
  crystalOrb(587.33, 1.15, 0.046, 0.015); // D5 quartz sphere ring
  crystalOrb(880.0, 0.95, 0.032, 0.08); // A5 fifth halo
}

/** Secret Mission stage 1 (legacy alias): heavy classified manila folder sliding onto desk. */
export function playMissionActivate(): void {
  playMissionSmokeIn();
}

/** Secret Mission stage 3: wax seal crack, CLASSIFIED stamp & hushed reveal chord. */
export function playMissionReveal(): void {
  if (!isSoundEnabled() || !canPlayKey('missionReveal', 400)) return;
  woodTap(152, 0.085, 0.095, 0); // Rubber stamp impact
  parchment(0.065, 1950, 0.048, 0.005, 920); // Wax/paper crisp
  warmChime(329.63, 0.3, 0.048, 0.08); // E4
  warmChime(392.0, 0.34, 0.048, 0.17); // G4
  warmChime(493.88, 0.48, 0.052, 0.26); // B4
}

/** Secret Mission stage 4: poised wood-and-bell nod confirming acceptance. */
export function playMissionConfirm(): void {
  if (!isSoundEnabled() || !canPlayKey('missionConfirm', 250)) return;
  woodTap(280, 0.05, 0.06, 0);
  warmChime(493.88, 0.22, 0.05, 0.04); // B4
  warmChime(739.99, 0.34, 0.054, 0.11); // F#5
}

/** Mystery Box intro: weighty cube drop + brief suspenseful wooden rattle. */
export function playMysteryBoxLand(): void {
  if (!isSoundEnabled() || !canPlayKey('mysteryBoxLand', 350)) return;
  woodTap(158, 0.085, 0.092, 0);
  noiseBurst(0.09, 680, 1.4, 0.026, 0.01, { pink: true, attack: 0.006, room: 0.5 });
  woodTap(310, 0.036, 0.04, 0.18);
  woodTap(340, 0.036, 0.036, 0.25);
  warmChime(440.0, 0.26, 0.038, 0.22);
}

/** Black Market intro: noir shadowed brush sweep + hushed brass fifth. */
export function playBlackMarketSlide(): void {
  if (!isSoundEnabled() || !canPlayKey('blackMarketSlide', 350)) return;
  ambientMist(0.42, 340, 920, 0.04, 0, { q: 1.5, attack: 0.06, room: 0.68 });
  lowBrass(146.83, 0.34, 0.052, 0.05, 138.59);
  woodTap(195, 0.055, 0.048, 0.18);
}

/** Hacker Attack intro: metallic shield lock thud + restrained two-note alert. */
export function playHackerAlert(): void {
  if (!isSoundEnabled() || !canPlayKey('hackerAlert', 350)) return;
  woodTap(122, 0.095, 0.105, 0);
  noiseBurst(0.075, 2200, 2.4, 0.038, 0, { attack: 0.002, room: 0.35, filterEnd: 900 });
  lowBrass(220.0, 0.18, 0.062, 0.06, 196.0);
  warmChime(523.25, 0.2, 0.042, 0.08); // C5 alert glint
  warmChime(392.0, 0.26, 0.042, 0.18); // G4
}

/** Debug Jail intro: somber slate lock tap + quiet descending wood tone. */
export function playDebugJailDrop(): void {
  if (!isSoundEnabled() || !canPlayKey('debugJailDrop', 350)) return;
  woodTap(140, 0.09, 0.088, 0);
  lowBrass(196.0, 0.22, 0.052, 0.04, 174.61);
  warmChime(293.66, 0.26, 0.038, 0.1);
}

/** Server Glitch stage 1: tasteful analog tape-stutter & controlled interference. */
export function playGlitchDisrupt(): void {
  if (!isSoundEnabled() || !canPlayKey('glitchDisrupt', 400)) return;
  const stutters = [0, 0.065, 0.135, 0.21];
  for (let i = 0; i < stutters.length; i++) {
    const d = stutters[i]!;
    noiseBurst(0.042, 1900 - i * 260, 2.8, 0.048 - i * 0.006, d, { attack: 0.002, room: 0.18 });
    lowBrass(246.94 - i * 26, 0.058, 0.058, d, 185 - i * 20);
  }
}

/** Server Glitch stage 2: quiet relay clicks while coordinates reroute. */
export function playGlitchInterference(): void {
  if (!isSoundEnabled() || !canPlayKey('glitchInterference', 300)) return;
  woodTap(680, 0.022, 0.042, 0);
  woodTap(520, 0.022, 0.038, 0.07);
  woodTap(740, 0.022, 0.036, 0.14);
  noiseBurst(0.07, 1300, 1.8, 0.028, 0.03, { attack: 0.005, room: 0.2, filterEnd: 2400 });
}

/** Server Glitch stage 3: clean warm chord restoring the system after reroute. */
export function playGlitchRecover(): void {
  if (!isSoundEnabled() || !canPlayKey('glitchRecover', 400)) return;
  feltMallet(293.66, 0.16, 0.052, 0); // D4
  warmChime(440.0, 0.26, 0.055, 0.08); // A4
  warmChime(587.33, 0.34, 0.058, 0.16); // D5
}

/** Chance card-flip flick + tone-aware marimba reveal. */
export function playChanceFlip(toneKind: 'pos' | 'neg' | 'neu' = 'neu'): void {
  if (!isSoundEnabled() || !canPlayKey('chanceFlip', 300)) return;
  parchment(0.095, 2250, 0.054, 0, 1050);
  if (toneKind === 'pos') {
    feltMallet(440.0, 0.13, 0.058, 0.06);
    warmChime(587.33, 0.22, 0.058, 0.12);
    warmChime(739.99, 0.32, 0.06, 0.19);
    brassCoin(2637.02, 0.2, 0.032, 0.22);
  } else if (toneKind === 'neg') {
    feltMallet(392.0, 0.14, 0.052, 0.06);
    lowBrass(246.94, 0.24, 0.058, 0.12, 207.65);
  } else {
    feltMallet(440.0, 0.13, 0.055, 0.065);
    warmChime(659.25, 0.24, 0.056, 0.13);
  }
}

/** Client Twist scope-memo unfold + warm inquisitive bell interval. */
export function playTwistReveal(): void {
  if (!isSoundEnabled() || !canPlayKey('twistReveal', 300)) return;
  parchment(0.11, 1450, 0.048, 0, 2100);
  warmChime(392.0, 0.2, 0.05, 0.05); // G4
  warmChime(466.16, 0.28, 0.052, 0.14); // Bb4
}

/** Mystery Box / Black Market outcome reveal (warm chime for reward, wood tap for empty). */
export function playMysteryReveal(positive = true): void {
  if (!isSoundEnabled() || !canPlayKey('mysteryReveal', 300)) return;
  parchment(0.08, 1750, 0.042, 0, 1200);
  if (positive) {
    brassCoin(2217.46, 0.2, 0.036, 0.06);
    warmChime(587.33, 0.26, 0.056, 0.08);
    warmChime(880.0, 0.34, 0.058, 0.16);
  } else {
    woodTap(230, 0.08, 0.062, 0.05);
    lowBrass(220.0, 0.22, 0.055, 0.1, 185.0);
  }
}

/** Tax Audit formal ledger stamp + muted treasury coin deduction. */
export function playTaxAudit(): void {
  if (!isSoundEnabled() || !canPlayKey('taxAudit', 400)) return;
  woodTap(155, 0.09, 0.092, 0);
  lowBrass(246.94, 0.22, 0.062, 0.06, 220.0);
  brassCoin(1480.0, 0.12, 0.022, 0.08);
}

// ---------------------------------------------------------------------------
// Event routing & smart scoping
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
  upgrade: playUpgrade,
  redeem: playRedeem,
  rentCollected: playRentCollected,
  rentPaid: playRentPaid,
  rentDue: playRentDue,
  passStart: playPassStart,
  doubles: playDoubles,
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
  tradeAccepted: playTradeAccepted,
  send: playSend,
  stamp: playStamp,
  judgeStamp: playJudgeStamp,
  returned: playReturned,
  fanfare: playFanfare,
  defeat: playDefeat,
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
 * Priority ranking used when several events arrive in the same batch: only the
 * most meaningful cues play, staggered into a tasteful short phrase.
 */
const CUE_PRIORITY: Record<CueName, number> = {
  fanfare: 100,
  defeat: 100,
  bankrupt: 96,
  gameStart: 94,
  auctionWon: 90,
  hackathonAlarm: 88,
  roomReset: 86,
  rentCollected: 85,
  correct: 85,
  wrong: 85,
  questionAlert: 84,
  auctionStart: 82,
  rentPaid: 81,
  purchase: 80,
  tradeAccepted: 80,
  upgrade: 79,
  redeem: 79,
  rentDue: 78,
  passStart: 77,
  missionComplete: 76,
  doubles: 75,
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

/** Events that already carry their own specific audio cue (suppresses generic CASH_CHANGED). */
const SPECIFIC_CASH_EVENTS = new Set<GameEvent['type']>([
  'RENT_PAID',
  'BOUGHT',
  'AUCTION_WON',
  'REDEEMED',
  'UPGRADED',
  'DOWNGRADED',
  'MORTGAGED',
  'HACKATHON_WON',
  'OPEN_SOURCE_PAID',
  'PREMIUM_PLAN_PAID',
]);

/** Cues that should play as the token LANDS rather than while the dice are still rolling. */
export const LANDING_CUES = new Set<CueName>([
  'passStart',
  'rentDue',
  'rentPaid',
  'rentCollected',
  'questionAlert',
  'mystery',
  'warning',
  'auctionStart',
  'hackathonAlarm',
  'shield',
  'coinGain',
  'coinLoss',
  'bankrupt',
  'debtSettled',
  'turnEnd',
]);

const MAX_CUES_PER_BATCH = 2;
const CUE_STAGGER_MS = 165;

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

    // --- Movement & Dice ---
    case 'MOVED':
      if (!event.passedStart) return null;
      return mine(event.teamId) || watching ? 'passStart' : null;

    // --- Questions & Duels (scoped to involved teams) ---
    case 'QUESTION_ASKED':
      return mine(event.teamId) || watching ? 'questionAlert' : null;
    case 'ANSWERED':
      return mine(event.teamId) || watching ? (event.correct ? 'correct' : 'wrong') : null;
    case 'HINT_USED':
      return mine(event.teamId) ? 'powerCard' : null;
    case 'DUEL_RESULT':
      return mine(event.teamId) || watching ? (event.won ? 'correct' : 'wrong') : null;

    // --- Buying, trading, upgrades, mortgages ---
    case 'BOUGHT':
      return mine(event.teamId) || watching ? 'purchase' : null;
    case 'TRADE_ACCEPTED':
      return 'tradeAccepted';
    case 'REDEEMED':
      return mine(event.teamId) || watching ? 'redeem' : null;
    case 'MORTGAGED':
      return mine(event.teamId) || watching ? 'mortgage' : null;
    case 'UPGRADED':
      return mine(event.teamId) || watching ? 'upgrade' : null;
    case 'DOWNGRADED':
      return mine(event.teamId) || watching ? 'mortgage' : null;
    case 'AUCTION_STARTED':
      return 'auctionStart';
    case 'BID_PLACED':
      return mine(event.teamId) ? null : 'coinBid'; // Own bid already plays via BidModal click.
    case 'AUCTION_WON':
      return 'auctionWon';
    case 'AUCTION_PASSED':
      return 'auctionPassed';

    // --- Rent (strictly differentiated: COLLECTING vs PAYING vs unrelated) ---
    case 'RENT_DUE':
      return mine(event.teamId) || watching ? 'rentDue' : null;
    case 'RENT_PAID':
      if (mine(event.creditorId)) return 'rentCollected';
      if (mine(event.teamId)) return 'rentPaid';
      return watching ? 'rentPaid' : null;
    case 'RENT_WAIVED':
      return mine(event.teamId) || mine(event.creditorId) || watching ? 'shield' : null;
    case 'SHIELD_USED':
      return mine(event.teamId) || watching ? 'shield' : null;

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
      return mine(event.teamId) || mine(event.creditorId ?? '') || watching ? 'warning' : null;
    case 'DEBT_SETTLED':
      return mine(event.teamId) || watching ? 'debtSettled' : null;
    case 'BANKRUPT':
      return 'bankrupt';

    // --- Cards, mysteries, twists (scoped to affected team) ---
    case 'CARD_USED':
    case 'DOUBLE_RENT_ARMED':
      return mine(event.teamId) || watching ? 'powerCard' : null;
    case 'CARD_DISCARDED':
      return mine(event.teamId) ? 'cancel' : null;
    case 'CHANCE_DRAWN':
    case 'MYSTERY_RESULT':
    case 'CARD_DRAWN':
    case 'TWIST_RECEIVED':
    case 'MISSION_ASSIGNED':
    case 'OPEN_SOURCE_PAID':
    case 'PREMIUM_PLAN_PAID':
      return mine(event.teamId) || watching ? 'mystery' : null;
    case 'GLITCH_JUMP':
    case 'RATE_LIMITED':
      return mine(event.teamId) || watching ? 'warning' : null;
    case 'PROMPT_INJECTION':
      return mine(event.teamId) || mine(event.attackerId) || watching ? 'warning' : null;
    case 'RATE_LIMIT_BLOCKED':
      return mine(event.teamId) || watching ? 'error' : null;
    case 'COMPONENT_RETIRED':
      return mine(event.teamId) || watching ? 'cancel' : null;
    case 'MISSION_CHECKED':
      if (!event.achieved) return null;
      return mine(event.teamId) || watching ? 'missionComplete' : null;
    case 'MARKET_SHIFTED':
      return 'marketShift';
    case 'NET_WORTH_FROZEN':
      return null; // Accompanies PLAY_ENDED fanfare; avoid double sound.

    // --- Hackathon ---
    case 'HACKATHON_STARTED':
      return 'hackathonAlarm';
    case 'HACKATHON_WON':
      return mine(event.teamId) ? 'coinGain' : watching ? 'coinGain' : null;
    case 'HACKATHON_ENDED':
      return event.winnerId === null ? 'timeUp' : null;

    // --- Trading ---
    case 'TRADE_SENT':
    case 'TRADE_COUNTERED':
      return null; // Handled reliably via view.trades watcher in App.tsx.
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
      return mine(event.teamId) ? 'missionComplete' : watching ? 'coinGain' : null;
    case 'QUEST_CLAIM_REJECTED':
      return mine(event.teamId) ? 'returned' : null;
    case 'QUEST_CANCELLED':
      return 'cancel';

    // --- Build and judging ---
    case 'SUBMISSION_SENT':
    case 'PRODUCT_PLAN_SENT':
      return mine(event.teamId) ? 'send' : null;
    case 'SUBMISSION_APPROVED':
    case 'SUBMISSION_SCORED':
      return mine(event.teamId) || watching ? 'judgeStamp' : null;
    case 'SUBMISSION_RETURNED':
      return mine(event.teamId) ? 'returned' : null;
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

/** Collects deduplicated, prioritized cues for a batch of events. */
export function collectEventCues(
  events: readonly GameEvent[],
  role: string,
  myTeamId?: string,
): CueName[] {
  const hasSpecificCash = events.some((e) => SPECIFIC_CASH_EVENTS.has(e.type));
  const hasPassedStart = events.some((e) => e.type === 'MOVED' && e.passedStart);
  const seen = new Set<CueName>();

  for (const event of events) {
    // Suppress generic CASH_CHANGED when a richer semantic cue is already in this batch.
    if (event.type === 'CASH_CHANGED' && (hasSpecificCash || (hasPassedStart && event.reason === 'start_bonus'))) {
      continue;
    }
    const cue = cueForEvent(event, role, myTeamId);
    if (cue) seen.add(cue);
  }

  return [...seen]
    .sort((a, b) => CUE_PRIORITY[b] - CUE_PRIORITY[a])
    .slice(0, MAX_CUES_PER_BATCH);
}

/** Plays a staggered list of cues. */
export function playCueSequence(cues: readonly CueName[]): void {
  if (!isSoundEnabled() || cues.length === 0) return;
  const canStagger = typeof window !== 'undefined' && typeof window.setTimeout === 'function';
  cues.forEach((cue, i) => {
    if (i === 0 || !canStagger) playCue(cue);
    else window.setTimeout(() => playCue(cue), i * CUE_STAGGER_MS);
  });
}

/** Plays the appropriate sound effect for a single game event based on the viewer's role. */
export function playEventSound(event: GameEvent, role: string, myTeamId?: string): void {
  if (!isSoundEnabled()) return;
  const cue = cueForEvent(event, role, myTeamId);
  if (cue) playCue(cue);
}

/**
 * Plays the sounds for a whole batch of events at once. Duplicate cues collapse,
 * generic cash ticks yield to specific cues (rent collected/paid, pass Start,
 * purchase), and cues stagger cleanly so a busy turn reads as one refined phrase.
 */
export function playEventSounds(events: readonly GameEvent[], role: string, myTeamId?: string): void {
  if (!isSoundEnabled()) return;
  playCueSequence(collectEventCues(events, role, myTeamId));
}

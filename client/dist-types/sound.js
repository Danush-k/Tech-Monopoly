const SOUND_KEY = 'tm.sound';
const VOLUME_KEY = 'tm.volume';
let audioCtx = null;
let noiseBuffer = null;
function ctx() {
    if (typeof window === 'undefined')
        return null;
    if (!audioCtx) {
        const AudioCtor = window.AudioContext ?? window.webkitAudioContext;
        if (!AudioCtor)
            return null;
        audioCtx = new AudioCtor();
    }
    if (audioCtx.state === 'suspended') {
        void audioCtx.resume();
    }
    return audioCtx;
}
function getNoiseBuffer(c) {
    if (noiseBuffer && noiseBuffer.sampleRate === c.sampleRate)
        return noiseBuffer;
    const length = Math.floor(c.sampleRate * 0.25);
    const buf = c.createBuffer(1, length, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buf;
    return buf;
}
export function isSoundEnabled() {
    try {
        return localStorage.getItem(SOUND_KEY) !== 'off';
    }
    catch {
        return true;
    }
}
export function setSoundEnabled(enabled) {
    try {
        localStorage.setItem(SOUND_KEY, enabled ? 'on' : 'off');
    }
    catch {
        // ignore storage errors
    }
}
export function getVolume() {
    try {
        const raw = localStorage.getItem(VOLUME_KEY);
        if (raw === null)
            return 0.7;
        const n = Number(raw);
        return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.7;
    }
    catch {
        return 0.7;
    }
}
export function setVolume(vol) {
    try {
        localStorage.setItem(VOLUME_KEY, String(Math.min(1, Math.max(0, vol))));
    }
    catch {
        // ignore storage errors
    }
}
function tone(freq, duration, type = 'sine', gainPeak = 0.06, delay = 0, freqEnd) {
    if (!isSoundEnabled())
        return;
    const vol = getVolume();
    if (vol <= 0)
        return;
    const c = ctx();
    if (!c)
        return;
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
function noiseBurst(duration, filterFreq, q, gainPeak, delay = 0) {
    if (!isSoundEnabled())
        return;
    const vol = getVolume();
    if (vol <= 0)
        return;
    const c = ctx();
    if (!c)
        return;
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
export function playDiceShake() {
    if (!isSoundEnabled())
        return;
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
export function playDiceLand() {
    if (!isSoundEnabled())
        return;
    tone(150, 0.095, 'sine', 0.12, 0, 56);
    noiseBurst(0.04, 680, 1.4, 0.07, 0);
    tone(185, 0.055, 'triangle', 0.055, 0.085, 82);
    noiseBurst(0.025, 820, 1.6, 0.035, 0.085);
}
/** Clean marimba-like confirmation chime for roll result. */
export function playConfirm() {
    if (!isSoundEnabled())
        return;
    tone(523.25, 0.13, 'sine', 0.055, 0);
    tone(659.25, 0.18, 'sine', 0.055, 0.075);
}
/** Warm 3-note chordal chime when buying a property or accepting a trade. */
export function playPurchase() {
    if (!isSoundEnabled())
        return;
    tone(587.33, 0.14, 'triangle', 0.055, 0);
    tone(739.99, 0.16, 'sine', 0.05, 0.055);
    tone(880, 0.24, 'sine', 0.065, 0.11);
}
/** Crisp coin/credit chime when rent is paid. */
export function playRentPaid() {
    if (!isSoundEnabled())
        return;
    tone(987.77, 0.09, 'sine', 0.04, 0);
    tone(1318.51, 0.16, 'sine', 0.045, 0.055);
}
/** Gentle two-note cue when a new turn begins. */
export function playTurnStart() {
    if (!isSoundEnabled())
        return;
    tone(392.0, 0.1, 'sine', 0.038, 0);
    tone(587.33, 0.16, 'sine', 0.042, 0.065);
}
/** Soft wooden pawn hop tap on each intermediate tile. */
export function playTokenStep() {
    if (!isSoundEnabled())
        return;
    tone(380, 0.036, 'sine', 0.032, 0, 210);
    noiseBurst(0.018, 1200, 2.2, 0.022, 0);
}
/** Tactile settled placement tap when a token lands on its destination tile. */
export function playTokenLand() {
    if (!isSoundEnabled())
        return;
    tone(260, 0.075, 'triangle', 0.055, 0, 130);
    tone(520, 0.05, 'sine', 0.028, 0.02);
    noiseBurst(0.025, 920, 1.8, 0.035, 0);
}
//# sourceMappingURL=sound.js.map
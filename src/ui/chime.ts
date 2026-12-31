import { audioContext } from '../core/audio';

/**
 * Tiny WebAudio blips for the shops.
 *
 * Deliberately not an audio system — build step 9 is where music and effects
 * get one. This is three oscillators and an envelope, inline, so that buying
 * something makes a happy noise today without adding a single asset or a single
 * decision the real sound designer would have to unpick later.
 *
 * The context is the park's one shared `AudioContext` (`core/audio.ts`), built
 * at boot and unlocked on the first tap or key press.
 */

/** One soft sine note. `at` is an offset in seconds from now. */
function note(frequency: number, at: number, duration: number, gain: number): void {
  const ctx = audioContext();
  if (!ctx) return;
  const start = ctx.currentTime + at;

  const oscillator = ctx.createOscillator();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, start);

  const envelope = ctx.createGain();
  // Gentle: a six-year-old is holding this tablet about 30 cm from their face.
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(gain, start + 0.02);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  oscillator.connect(envelope);
  envelope.connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.05);
}

/** The "bought it!" chime: a bright major arpeggio. */
export function playPurchaseChime(): void {
  note(659.25, 0, 0.18, 0.07); // E5
  note(783.99, 0.075, 0.2, 0.06); // G5
  note(1046.5, 0.15, 0.32, 0.055); // C6
}

/** The surprise-egg reveal: higher, sparklier, four notes. */
export function playSurpriseChime(): void {
  note(880, 0, 0.14, 0.055); // A5
  note(1108.7, 0.07, 0.14, 0.05); // C#6
  note(1318.5, 0.14, 0.16, 0.05); // E6
  note(1760, 0.22, 0.4, 0.045); // A6
}

/** A soft blip for opening a shop or a panel. */
export function playOpenChime(): void {
  note(523.25, 0, 0.12, 0.04); // C5
  note(698.46, 0.06, 0.16, 0.035); // F5
}

/**
 * The lift's doors. Two descending notes, because that is the noise every lift
 * in the world makes and a six-year-old already knows what it means.
 */
export function playLiftDing(): void {
  note(1046.5, 0, 0.16, 0.05); // C6
  note(783.99, 0.13, 0.34, 0.045); // G5
}

// ------------------------------------------------------------------ the library

/**
 * The secret bookcase starting to move (#719): one low, long note — a creak,
 * as the gold book slides out and the whole case begins to swing away.
 */
export function playSecretDoor(): void {
  note(130.81, 0, 0.55, 0.05); // C3
}

/** …and landing open against the den wall: a short, lower thunk. */
export function playSecretThunk(): void {
  note(98, 0, 0.2, 0.06); // G2
}

/**
 * The library cat purring when she is petted (#719): three low notes a few
 * hertz apart, started a beat apart, so they beat against each other into the
 * rumble a purr is — no noise buffer needed.
 */
export function playPurr(): void {
  note(88, 0, 1.4, 0.04);
  note(92, 0.05, 1.4, 0.035);
  note(97, 0.1, 1.3, 0.03);
}

// ------------------------------------------------------------------ eating

/** Three bites in a row, as Keeb-Kerb's dinner film has them: how long they take, and when each is. */
export const EAT_SECONDS = 2.2;
export const EAT_BITES = 3;

/** The moment bite `n` (0-based) is taken, in seconds from the start. */
export function biteAt(n: number): number {
  return (n * EAT_SECONDS) / EAT_BITES;
}

/**
 * One bite: a soft crunch, made the same way the water sounds are — a band of
 * noise with a fast attack and a very short tail. Low and round rather than
 * bright and snappy, because this is ice cream and candy floss, not crisps.
 */
function crunch(at: number, gain: number): void {
  const ctx = audioContext();
  if (!ctx) return;
  const start = ctx.currentTime + at;

  const source = ctx.createBufferSource();
  source.buffer = ensureNoise(ctx);
  source.loop = true;

  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 1.4;
  band.frequency.setValueAtTime(1100, start);
  band.frequency.exponentialRampToValueAtTime(300, start + 0.11);

  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(gain, start + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);

  source.connect(band);
  band.connect(envelope);
  envelope.connect(ctx.destination);
  source.start(start, Math.random() * 1.5);
  source.stop(start + 0.2);
}

/** Three happy little bites, then a satisfied "mmm!", all scheduled at once: for a film whose bites are {@link biteAt}. */
export function playEatingSound(): void {
  for (let n = 0; n < EAT_BITES; n += 1) crunch(biteAt(n), 0.06 - n * 0.008);
  yum(biteAt(EAT_BITES - 1) + 0.34);
}

/** One bite, now. */
export function playBite(): void {
  crunch(0, 0.055);
}

/** The "mmm!", now: it is all gone. */
export function playYum(): void {
  yum(0);
}

/** Two notes rising. */
function yum(at: number): void {
  note(587.33, at, 0.16, 0.045); // D5
  note(880, at + 0.11, 0.3, 0.04); // A5
}

// ------------------------------------------------------------------ water

/**
 * A couple of seconds of white noise, made once and shared.
 *
 * Running water is noise through a filter, and that is the whole trick behind
 * both sounds below. One buffer is enough: every playback gets its own
 * `BufferSource`, and starting them at different offsets keeps two flushes from
 * sounding identical.
 */
let noiseBuffer: AudioBuffer | null = null;

function ensureNoise(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const length = Math.floor(ctx.sampleRate * 2);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  noiseBuffer = buffer;
  return buffer;
}

interface WaterOptions {
  readonly at: number;
  readonly duration: number;
  readonly gain: number;
  /** Bandpass centre at the start and at the end, in hertz. */
  readonly fromHz: number;
  readonly toHz: number;
  readonly q: number;
  /** Fraction of the sound spent fading in. The rest is the tail. */
  readonly attack: number;
}

/** Filtered noise with a swept band — the shape of any water sound. */
function water(options: WaterOptions): void {
  const ctx = audioContext();
  if (!ctx) return;
  const start = ctx.currentTime + options.at;

  const source = ctx.createBufferSource();
  source.buffer = ensureNoise(ctx);
  source.loop = true;
  // Start somewhere random in the buffer so no two flushes are the same sound.
  const offset = Math.random() * 1.5;

  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = options.q;
  band.frequency.setValueAtTime(options.fromHz, start);
  band.frequency.exponentialRampToValueAtTime(options.toHz, start + options.duration);

  // A gentle low-pass on top keeps the hiss off the top end. A six-year-old is
  // holding this tablet about 30 cm from their face.
  const soften = ctx.createBiquadFilter();
  soften.type = 'lowpass';
  soften.frequency.value = 2600;

  const envelope = ctx.createGain();
  const attack = options.duration * options.attack;
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(options.gain, start + attack);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + options.duration);

  source.connect(band);
  band.connect(soften);
  soften.connect(envelope);
  envelope.connect(ctx.destination);
  source.start(start, offset);
  source.stop(start + options.duration + 0.05);
}

/**
 * The flush.
 *
 * A short gulp, then a swirling rush whose band sweeps downwards as the water
 * goes round and away, finished off by the cistern refilling — which is the bit
 * that makes it read as a toilet rather than as a tap.
 */
export function playFlush(): void {
  // The handle, and the first gulp.
  note(220, 0, 0.08, 0.03);
  water({ at: 0.02, duration: 0.28, gain: 0.075, fromHz: 900, toHz: 320, q: 1.1, attack: 0.12 });
  // The swirl: louder, longer, sweeping down as it drains away.
  water({ at: 0.16, duration: 1.05, gain: 0.09, fromHz: 1400, toHz: 260, q: 0.9, attack: 0.18 });
  // The cistern refilling: quiet, and its band climbs as the tank fills up.
  water({ at: 0.85, duration: 0.75, gain: 0.035, fromHz: 500, toHz: 1500, q: 2.4, attack: 0.3 });
}

/**
 * Washing your hands: the tap runs, splashes off two palms, and stops.
 *
 * Deliberately quieter and steadier than the flush — it is the polite little
 * coda to the joke, not the punchline.
 */
export function playHandwash(): void {
  // The tap itself: a steady, bright, unwavering band.
  water({ at: 0, duration: 1.2, gain: 0.055, fromHz: 1700, toHz: 1500, q: 1.6, attack: 0.1 });
  // Two splashes as hands go under it and come back out.
  water({ at: 0.28, duration: 0.22, gain: 0.045, fromHz: 2300, toHz: 900, q: 0.8, attack: 0.15 });
  water({ at: 0.68, duration: 0.24, gain: 0.04, fromHz: 2100, toHz: 800, q: 0.8, attack: 0.15 });
  // A tiny squeak as the tap is turned off. Good manners deserve a flourish.
  note(1244.5, 1.18, 0.09, 0.025); // D#6
  note(1661.2, 1.24, 0.12, 0.02); // G#6
}

/** Something she had already, into her book. */
export function playIntoBook(): void {
  note(784, 0, 0.09, 0.045); // G5
  note(1174.7, 0.07, 0.16, 0.045); // D6
}

/** …and something new: up two more. */
export function playFound(): void {
  playIntoBook();
  note(1568, 0.15, 0.16, 0.045); // G6
  note(2093, 0.23, 0.34, 0.04); // C7
}

/** A salt shaker, shaken twice. */
export function playShake(): void {
  for (const at of [0, 0.14]) water({ at, duration: 0.09, gain: 0.028, fromHz: 5200 + Math.random() * 900, toHz: 6800, q: 1.4, attack: 0.3 });
}

/** A burst of steam. */
export function playHiss(): void {
  water({ at: 0, duration: 0.34, gain: 0.03, fromHz: 2200, toHz: 3400, q: 0.8, attack: 0.12 });
}

/** A squeezy bottle, squeezed. */
export function playSquirt(): void {
  water({ at: 0, duration: 0.3, gain: 0.05, fromHz: 500 + Math.random() * 250, toHz: 190, q: 3.5, attack: 0.25 });
}

/** A camera's shutter: two quick, soft clicks. */
export function playShutter(): void {
  note(2093, 0, 0.05, 0.035); // C7
  note(1396.9, 0.09, 0.07, 0.035); // F6
}

// ------------------------------------------------------------------ dinner at Keeb-Kerb's

/** A breath in: air rushing past, higher and higher. */
export function playBreathIn(seconds: number): void {
  water({ at: 0, duration: seconds, gain: 0.05, fromHz: 420, toHz: 1500, q: 1.1, attack: 0.5 });
}

/** One swallow, each a little higher than the last. */
export function playGulp(n: number): void {
  const pitch = 300 * Math.pow(2, n / 12);
  note(pitch, 0, 0.09, 0.05);
  note(pitch * 1.5, 0.06, 0.12, 0.045);
}

/** A round, polite sort of burp. */
export function playBurp(): void {
  const ctx = audioContext();
  if (!ctx) return;
  const start = ctx.currentTime;
  const voice = ctx.createOscillator();
  voice.type = 'sawtooth';
  voice.frequency.setValueAtTime(96, start);
  voice.frequency.linearRampToValueAtTime(128, start + 0.16);
  voice.frequency.linearRampToValueAtTime(74, start + 0.6);
  // The gargle in it.
  const wobble = ctx.createOscillator();
  wobble.frequency.value = 23;
  const depth = ctx.createGain();
  depth.gain.value = 16;
  wobble.connect(depth);
  depth.connect(voice.frequency);
  const mouth = ctx.createBiquadFilter();
  mouth.type = 'lowpass';
  mouth.frequency.value = 620;
  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(0.09, start + 0.04);
  envelope.gain.setValueAtTime(0.09, start + 0.4);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + 0.66);
  voice.connect(mouth);
  mouth.connect(envelope);
  envelope.connect(ctx.destination);
  for (const one of [voice, wobble]) {
    one.start(start);
    one.stop(start + 0.7);
  }
}

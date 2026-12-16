import { audioContext } from '../../core/audio';

/**
 * **A child's laugh**: "ha-ha-ha-ha-haa", made on the park's one
 * `AudioContext` (`core/audio.ts`) the way every other sound here is made —
 * an oscillator, a couple of filters and an envelope, no audio asset.
 *
 * Jim, 16 December 2026: *"NPCs should also kick the balls and run into the
 * ball pit when near it, and laugh when they do"*. There was no laugh in the
 * game before this one.
 *
 * The voice is a buzz (a sawtooth at a child's pitch) shaped by two
 * resonances of an open mouth into an "ah", with a breath of noise before
 * each syllable for the "h". Five syllables, each a little lower than the
 * last, the last held — a giggle running down.
 */

/** How far off a laugh is still heard, metres: past this, nothing. */
export const LAUGH_HEARD_WITHIN = 30;

/** How loud a laugh `distance` metres from her is, 0..1: fading out evenly to nothing at {@link LAUGH_HEARD_WITHIN}. */
export function laughVolumeAt(distance: number): number {
  return Math.max(0, 1 - distance / LAUGH_HEARD_WITHIN);
}

/** Quieter than this, a laugh is not played at all. */
const QUIETEST = 0.01;

/**
 * The whole laugh's gain at volume 1: it peaks at 0.07, the shop chime's
 * loudest note (rendered offline and measured, both, 16 Dec 2026). No
 * louder: a child is holding the tablet near her face.
 */
const LAUGH_GAIN = 0.15;
/** Syllables in a laugh. */
const SYLLABLES = 5;
/** Seconds from one "ha" to the next. */
const STEP = 0.125;
/** How long each "ha" is voiced, seconds; the last is held longer. */
const SYLLABLE = 0.08;
const LAST_SYLLABLE = 0.17;
/** The first syllable's pitch, Hz, for a voice of 1; each one after is {@link PITCH_DROP} lower. */
const PITCH = 540;
const PITCH_DROP = 22;
/** The "h": how long the breath before each syllable lasts, seconds, and how loud it is against the voice. */
const BREATH = 0.035;
const BREATH_LEVEL = 0.35;

/** One second of white noise, made once: the breath of every laugh. */
let noise: AudioBuffer | null = null;

function noiseFor(ctx: BaseAudioContext): AudioBuffer {
  if (noise && noise.sampleRate === ctx.sampleRate) return noise;
  const length = Math.max(1, Math.round(ctx.sampleRate));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // A fixed sequence (an LCG), not `Math.random`: the same breath every run.
  let state = 0x2545f491;
  for (let i = 0; i < length; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    data[i] = state / 2147483648 - 1;
  }
  noise = buffer;
  return buffer;
}

/**
 * **A laugh, now.** `voice` scales its pitch — each child her own, about
 * 0.9-1.15 — and `volume` (0..1, {@link laughVolumeAt}) how loud it is.
 * Silent where the browser has no Web Audio, or before her first tap.
 */
export function playLaugh(voice: number, volume: number): void {
  if (volume < QUIETEST) return;
  const ctx = audioContext();
  if (!ctx) return;
  scheduleLaugh(ctx, ctx.destination, ctx.currentTime + 0.02, voice, volume);
}

/**
 * Lays one laugh into `ctx` from `at`, into `destination`. Its own function
 * so a check can render it into an `OfflineAudioContext` and measure it.
 * Returns when it ends, in the context's seconds.
 */
export function scheduleLaugh(
  ctx: BaseAudioContext,
  destination: AudioNode,
  at: number,
  voice: number,
  volume: number,
): number {
  const end = at + (SYLLABLES - 1) * STEP + LAST_SYLLABLE + 0.03;

  const master = ctx.createGain();
  master.gain.value = LAUGH_GAIN * volume;
  master.connect(destination);

  // The voice: a buzz, through the mouth's two resonances ("ah") and a low
  // pass of its own for the warmth under them.
  const buzz = ctx.createOscillator();
  buzz.type = 'sawtooth';
  const voiced = ctx.createGain();
  voiced.gain.setValueAtTime(0, at);
  voiced.connect(master);
  for (const [type, frequency, q, level] of [
    ['bandpass', 1100, 5, 1],
    ['bandpass', 1900, 7, 0.6],
    ['lowpass', 750, 0.7, 0.5],
  ] as const) {
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = level;
    buzz.connect(filter);
    filter.connect(gain);
    gain.connect(voiced);
  }

  // The breath: noise, through a high band, before each syllable.
  const breath = ctx.createBufferSource();
  breath.buffer = noiseFor(ctx);
  breath.loop = true;
  const hiss = ctx.createBiquadFilter();
  hiss.type = 'bandpass';
  hiss.frequency.value = 2600;
  hiss.Q.value = 0.8;
  const breathed = ctx.createGain();
  breathed.gain.setValueAtTime(0, at);
  breath.connect(hiss);
  hiss.connect(breathed);
  breathed.connect(master);

  for (let k = 0; k < SYLLABLES; k += 1) {
    const s = at + k * STEP;
    const length = k === SYLLABLES - 1 ? LAST_SYLLABLE : SYLLABLE;
    const pitch = voice * (PITCH - k * PITCH_DROP);
    // Each "ha" starts up high and falls.
    buzz.frequency.setValueAtTime(pitch * 1.15, s);
    buzz.frequency.exponentialRampToValueAtTime(pitch * 0.9, s + length);
    // The "h", then the "a" on top of its tail.
    breathed.gain.setValueAtTime(0, s);
    breathed.gain.linearRampToValueAtTime(BREATH_LEVEL, s + 0.01);
    breathed.gain.linearRampToValueAtTime(0, s + BREATH);
    voiced.gain.setValueAtTime(0, s + 0.012);
    voiced.gain.linearRampToValueAtTime(1, s + 0.03);
    voiced.gain.linearRampToValueAtTime(0.7, s + length * 0.7);
    voiced.gain.linearRampToValueAtTime(0, s + length);
  }

  buzz.start(at);
  buzz.stop(end);
  breath.start(at);
  breath.stop(end);
  return end;
}

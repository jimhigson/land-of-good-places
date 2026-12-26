import { audioContext } from '../../core/audio';

/**
 * **The ball pit's sounds**: a soft "boff" when somebody kicks the balls, and
 * a light plastic "pok" when one lands on or hits something. Made on the
 * park's one `AudioContext` (`core/audio.ts`) the way the crowd's laugh is
 * (`entities/npc/laugh.ts`): oscillators, a filter and an envelope, no asset.
 *
 * Jim, 17 December 2026: *"we need a sound effect on the balls being kicked
 * or landing/hitting something"*.
 *
 * **A heap does not roar.** A kick sends a hundred balls flying and every one
 * of them lands; `BallPit.update` sends at most {@link BOPS_PER_FRAME} of a
 * frame's hits here, the hardest, and {@link playBallBop} plays none closer
 * than {@link BOP_GAP} to the last, whatever the frame rate — a patter, not a
 * roar.
 */

/** How far off a ball is still heard, metres: past this, nothing. */
export const BALL_HEARD_WITHIN = 25;

/** How loud a ball sound `distance` metres from her is, 0..1: fading out evenly to nothing at {@link BALL_HEARD_WITHIN}. */
export function ballVolumeAt(distance: number): number {
  return Math.max(0, 1 - distance / BALL_HEARD_WITHIN);
}

/** At most this many of one frame's hits are heard: the hardest. */
export const BOPS_PER_FRAME = 2;
/** Seconds: no frame's hits are heard sooner than this after the last ones, so a fast frame rate is no louder. */
const BOP_GAP = 0.06;
/** Quieter than this, a sound is not played at all. */
const QUIETEST = 0.01;

/**
 * A kick's gain at volume 1: it peaks at about 0.060 (rendered offline,
 * `scripts/physics/npc-ball-pit.mts`), under the laugh's and the shop chime's
 * 0.070, so the laugh carries over it.
 */
const KICK_GAIN = 0.06;
/** A hit's gain at full strength and volume 1: it peaks at about 0.040, one ball being small. */
const BOP_GAIN = 0.04;

/** How many kicks and hits have been played, for whoever measures. */
export const ballPitSounds = { kicks: 0, hits: 0 };

/** When a frame's hits last sounded, in the context's seconds. */
let lastBopAt = Number.NEGATIVE_INFINITY;

/** A short burst of noise, made once: the scuff of a kick, the tick of a hit, and leaves brushed through (`world/leafSound.ts`). */
let noise: AudioBuffer | null = null;

export function noiseFor(ctx: BaseAudioContext): AudioBuffer {
  if (noise && noise.sampleRate === ctx.sampleRate) return noise;
  const length = Math.max(1, Math.round(ctx.sampleRate * 0.25));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // A fixed sequence (an LCG), not `Math.random`: the same sound every run.
  let state = 0x51ed270b;
  for (let i = 0; i < length; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    data[i] = state / 2147483648 - 1;
  }
  noise = buffer;
  return buffer;
}

/** **A kick, now**, `volume` 0..1 ({@link ballVolumeAt}). Silent where there is no Web Audio, or before her first tap. */
export function playBallKick(volume: number): void {
  if (volume < QUIETEST) return;
  const ctx = audioContext();
  if (!ctx) return;
  scheduleBallKick(ctx, ctx.destination, ctx.currentTime + 0.01, volume);
  ballPitSounds.kicks += 1;
}

/**
 * **A frame's hits, now**: each `pitch` (about 0.8-1.25, the ball's own) at
 * `volume` 0..1 (how hard, times how near), the first {@link BOPS_PER_FRAME}
 * of them, a few milliseconds apart — or none, if the last ones were less
 * than {@link BOP_GAP} ago.
 */
export function playBallBops(pitches: readonly number[], volumes: readonly number[], count: number): void {
  const ctx = audioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  if (now - lastBopAt < BOP_GAP) return;
  let played = 0;
  for (let k = 0; k < count && played < BOPS_PER_FRAME; k += 1) {
    const volume = volumes[k]!;
    if (volume < QUIETEST) continue;
    scheduleBallBop(ctx, ctx.destination, now + 0.01 + played * 0.018, pitches[k]!, volume);
    played += 1;
  }
  if (played > 0) lastBopAt = now;
  ballPitSounds.hits += played;
}

/**
 * Lays one kick into `ctx` from `at`: a soft low thump ("boff") under a
 * brush of noise, the foot going into the balls. Its own function so a check
 * can render it offline and measure it. Returns when it ends.
 */
export function scheduleBallKick(ctx: BaseAudioContext, destination: AudioNode, at: number, volume: number): number {
  const end = at + 0.2;
  const master = ctx.createGain();
  master.gain.value = KICK_GAIN * volume;
  master.connect(destination);

  // The thump: a sine falling from a soft "b" to a "ff".
  const thump = ctx.createOscillator();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(240, at);
  thump.frequency.exponentialRampToValueAtTime(110, at + 0.12);
  const thumpGain = ctx.createGain();
  thumpGain.gain.setValueAtTime(0, at);
  thumpGain.gain.linearRampToValueAtTime(1, at + 0.006);
  thumpGain.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
  thump.connect(thumpGain);
  thumpGain.connect(master);

  // The brush: noise through a low pass that closes as the foot stops.
  const brush = ctx.createBufferSource();
  brush.buffer = noiseFor(ctx);
  const muffle = ctx.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.setValueAtTime(1800, at);
  muffle.frequency.exponentialRampToValueAtTime(300, at + 0.15);
  const brushGain = ctx.createGain();
  brushGain.gain.setValueAtTime(0, at);
  brushGain.gain.linearRampToValueAtTime(0.6, at + 0.01);
  brushGain.gain.exponentialRampToValueAtTime(0.001, at + 0.17);
  brush.connect(muffle);
  muffle.connect(brushGain);
  brushGain.connect(master);

  thump.start(at);
  thump.stop(end);
  brush.start(at);
  brush.stop(end);
  return end;
}

/**
 * Lays one hit into `ctx` from `at`: a hollow plastic "pok", a sine that
 * drops quickly with a tick of noise on its front. Returns when it ends.
 */
export function scheduleBallBop(
  ctx: BaseAudioContext,
  destination: AudioNode,
  at: number,
  pitch: number,
  volume: number,
): number {
  const end = at + 0.1;
  const master = ctx.createGain();
  master.gain.value = BOP_GAIN * volume;
  master.connect(destination);

  const pok = ctx.createOscillator();
  pok.type = 'sine';
  pok.frequency.setValueAtTime(1150 * pitch, at);
  pok.frequency.exponentialRampToValueAtTime(560 * pitch, at + 0.05);
  const pokGain = ctx.createGain();
  pokGain.gain.setValueAtTime(0, at);
  pokGain.gain.linearRampToValueAtTime(1, at + 0.003);
  pokGain.gain.exponentialRampToValueAtTime(0.001, at + 0.09);
  pok.connect(pokGain);
  pokGain.connect(master);

  const tick = ctx.createBufferSource();
  tick.buffer = noiseFor(ctx);
  const bright = ctx.createBiquadFilter();
  bright.type = 'bandpass';
  bright.frequency.value = 3200 * pitch;
  bright.Q.value = 1.2;
  const tickGain = ctx.createGain();
  tickGain.gain.setValueAtTime(0.35, at);
  tickGain.gain.exponentialRampToValueAtTime(0.001, at + 0.015);
  tick.connect(bright);
  bright.connect(tickGain);
  tickGain.connect(master);

  pok.start(at);
  pok.stop(end);
  tick.start(at);
  tick.stop(at + 0.02);
  return end;
}

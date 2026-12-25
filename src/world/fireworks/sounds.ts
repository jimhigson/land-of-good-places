import { audioContext } from '../../core/audio';
import { playLaugh } from '../../entities/npc/laugh';
import type { Shell } from './programme';

/**
 * **What the fireworks sound like**: a whistle up, a soft boom, a crackle, and
 * the children's "ooh" and cheer — made on the park's one `AudioContext`
 * (`core/audio.ts`) as every other sound here is, with no audio file.
 *
 * Quiet for what it is: a child is holding the tablet near her face, so a boom
 * is a low thump rather than a bang, and everything goes through one limiter
 * so the finale is no louder than two shells at once.
 */

const LEVEL = 0.5;

export class FireworksSounds {
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;

  /** The show's own way out, faded shut by {@link hush} when she leaves. */
  private way(ctx: AudioContext): GainNode {
    if (this.out) return this.out;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -26;
    limiter.ratio.value = 12;
    limiter.connect(ctx.destination);
    const out = ctx.createGain();
    out.gain.value = LEVEL;
    out.connect(limiter);
    this.out = out;
    return out;
  }

  begin(): void {
    const ctx = audioContext();
    if (!ctx) return;
    const { gain } = this.way(ctx);
    gain.cancelScheduledValues(ctx.currentTime);
    gain.setValueAtTime(LEVEL, ctx.currentTime);
  }

  hush(): void {
    const ctx = audioContext();
    if (!ctx || !this.out) return;
    this.out.gain.cancelScheduledValues(ctx.currentTime);
    this.out.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
  }

  private hiss(ctx: AudioContext): AudioBuffer {
    if (this.noise) return this.noise;
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // A fixed sequence, not `Math.random`, as the laugh's breath is.
    let state = 0x1043f1fe;
    for (let i = 0; i < data.length; i += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      data[i] = state / 2147483648 - 1;
    }
    this.noise = buffer;
    return buffer;
  }

  /** A burst of filtered noise from `at`, dying away over `seconds`. */
  private puff(ctx: AudioContext, at: number, seconds: number, level: number, from: number, to: number, type: BiquadFilterType, offset: number): void {
    const source = ctx.createBufferSource();
    source.buffer = this.hiss(ctx);
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + seconds);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0005, at + seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.way(ctx));
    source.start(at, offset);
    source.stop(at + seconds + 0.02);
  }

  /** A rocket going up, over `seconds`. */
  whistle(seconds: number, index: number): void {
    const ctx = audioContext();
    if (!ctx) return;
    const at = ctx.currentTime + 0.01;
    const tone = ctx.createOscillator();
    const high = 1250 + (index % 5) * 130;
    tone.frequency.setValueAtTime(high * 0.62, at);
    tone.frequency.exponentialRampToValueAtTime(high, at + seconds * 0.8);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.028, at + 0.12);
    gain.gain.linearRampToValueAtTime(0, at + seconds * 0.95);
    tone.connect(gain);
    gain.connect(this.way(ctx));
    tone.start(at);
    tone.stop(at + seconds);
    this.puff(ctx, at, seconds * 0.9, 0.03, 900, 2400, 'bandpass', (index * 0.13) % 0.9);
  }

  /** A shell opening. */
  burst(shell: Shell, index: number): void {
    const ctx = audioContext();
    if (!ctx) return;
    const at = ctx.currentTime + 0.01;
    const big = shell.size / 14;
    const thump = ctx.createOscillator();
    thump.frequency.setValueAtTime(118 - (index % 4) * 9, at);
    thump.frequency.exponentialRampToValueAtTime(42, at + 0.3);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.42 * big, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0005, at + 0.42);
    thump.connect(gain);
    gain.connect(this.way(ctx));
    thump.start(at);
    thump.stop(at + 0.45);
    this.puff(ctx, at, 0.75, 0.3 * big, 900, 140, 'lowpass', (index * 0.17) % 0.9);
    if (shell.kind === 'crackle' || shell.kind === 'willow') {
      for (let k = 0; k < 16; k += 1) {
        this.puff(ctx, at + 0.7 + k * 0.07 + ((k * 7) % 5) * 0.012, 0.045, 0.07, 3800, 2600, 'bandpass', (k * 0.061 + index * 0.03) % 0.95);
      }
    }
  }

  /** The children, all together: "ooh", sliding up for a cheer and down for an ooh. */
  private chorus(kind: 'ooh' | 'cheer'): void {
    const ctx = audioContext();
    if (!ctx) return;
    const at = ctx.currentTime + 0.02;
    const seconds = kind === 'ooh' ? 1.3 : 1.5;
    const mouth = kind === 'ooh' ? [430, 900] : [950, 1500];
    const all = ctx.createGain();
    all.gain.setValueAtTime(0, at);
    all.gain.linearRampToValueAtTime(kind === 'ooh' ? 0.16 : 0.13, at + 0.22);
    all.gain.linearRampToValueAtTime(0, at + seconds);
    all.connect(this.way(ctx));
    const filters = mouth.map((frequency, i) => {
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = frequency;
      filter.Q.value = 4 + i * 2;
      filter.connect(all);
      return filter;
    });
    for (let voice = 0; voice < 6; voice += 1) {
      const buzz = ctx.createOscillator();
      buzz.type = 'sawtooth';
      const pitch = 330 + voice * 31 + (voice % 2) * 14;
      const start = at + voice * 0.035;
      buzz.frequency.setValueAtTime(pitch, start);
      buzz.frequency.linearRampToValueAtTime(pitch * (kind === 'ooh' ? 1.18 : 1.35), start + 0.35);
      buzz.frequency.linearRampToValueAtTime(pitch * (kind === 'ooh' ? 0.86 : 1.2), start + seconds - 0.25);
      const level = ctx.createGain();
      level.gain.value = 0.16;
      buzz.connect(level);
      for (const filter of filters) level.connect(filter);
      buzz.start(start);
      buzz.stop(at + seconds);
    }
  }

  ooh(): void {
    this.chorus('ooh');
  }

  cheer(): void {
    this.chorus('cheer');
    playLaugh(1.02, 0.5);
    playLaugh(1.14, 0.35);
  }
}

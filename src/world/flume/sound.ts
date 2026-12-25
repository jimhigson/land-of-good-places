import { audioContext } from '../../core/audio';
import { RideWind } from '../thrillRide/wind';

/**
 * **What she hears on the flume**: water lapping along the log, the lift's
 * clack under it, the rush of the drop (the big rides' own wind) and one big
 * splash. Made on the park's one `AudioContext`, as every sound here is.
 */
const LAP = 0.05;
/** Seconds between the lift's clacks. */
const CLACK = 0.34;

export class FlumeSound {
  private readonly wind = new RideWind();
  private water: AudioBufferSourceNode | null = null;
  private level: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private sinceClack = 0;
  /** Is her log on the lift? The ride says, each frame. */
  onLift = false;

  start(): void {
    this.wind.start();
    const ctx = audioContext();
    if (!ctx || this.water) return;
    const source = ctx.createBufferSource();
    source.buffer = this.hiss(ctx);
    source.loop = true;
    source.playbackRate.value = 0.5;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 620;
    band.Q.value = 0.8;
    // Lapping: the level rises and falls by itself.
    const lap = ctx.createOscillator();
    lap.frequency.value = 0.7;
    const depth = ctx.createGain();
    depth.gain.value = LAP * 0.45;
    const level = ctx.createGain();
    level.gain.value = LAP;
    lap.connect(depth).connect(level.gain);
    source.connect(band).connect(level).connect(ctx.destination);
    source.onended = () => lap.stop();
    lap.start();
    source.start();
    this.water = source;
    this.level = level;
  }

  private hiss(ctx: AudioContext): AudioBuffer {
    if (this.noise) return this.noise;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // A fixed sequence, not `Math.random`, as the wind's is.
    let state = 0x2f6e2b1;
    for (let i = 0; i < data.length; i += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      data[i] = state / 2147483648 - 1;
    }
    this.noise = buffer;
    return buffer;
  }

  update(speed: number, dt: number): void {
    this.wind.update(speed);
    this.sinceClack += dt;
    if (!this.onLift || this.sinceClack < CLACK) return;
    this.sinceClack = 0;
    this.burst(0.06, 0.07, 1500, 700, 3);
  }

  /** The log hits the pool. `near` is 1 for hers, less for one she only sees. */
  splash(near: number): void {
    this.burst(1.5, 0.34 * near, 1500, 260, 0.5);
    this.burst(0.35, 0.26 * near, 240, 70, 0.8);
  }

  private burst(seconds: number, loud: number, from: number, to: number, q: number): void {
    const ctx = audioContext();
    if (!ctx || loud < 0.005) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.hiss(ctx);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = q;
    band.frequency.setValueAtTime(from, now);
    band.frequency.exponentialRampToValueAtTime(to, now + seconds);
    const level = ctx.createGain();
    level.gain.setValueAtTime(0.0001, now);
    level.gain.exponentialRampToValueAtTime(loud, now + Math.min(0.05, seconds * 0.2));
    level.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    source.connect(band).connect(level).connect(ctx.destination);
    source.start(now);
    source.stop(now + seconds + 0.05);
  }

  stop(): void {
    this.wind.stop();
    this.onLift = false;
    const ctx = audioContext();
    const { water, level } = this;
    this.water = null;
    this.level = null;
    if (!ctx || !water || !level) return;
    level.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    water.stop(ctx.currentTime + 0.6);
  }
}

import { audioContext } from '../../core/audio';

/**
 * **The wind in her ears and the wheels under her**, rising with speed: one
 * looped hiss through two filters, made on the park's one `AudioContext` as
 * every sound here is. Quiet at a crawl, so the lift hill is nearly silent and
 * the drop roars.
 */
const LEVEL = 0.34;
const FULL_SPEED = 21;

export class RideWind {
  private out: GainNode | null = null;
  private wind: BiquadFilterNode | null = null;
  private source: AudioBufferSourceNode | null = null;

  start(): void {
    const ctx = audioContext();
    if (!ctx || this.source) return;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // A fixed sequence, not `Math.random`, as the fireworks' hiss is.
    let state = 0x10731ea5;
    for (let i = 0; i < data.length; i += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      data[i] = state / 2147483648 - 1;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const wind = ctx.createBiquadFilter();
    wind.type = 'bandpass';
    wind.Q.value = 0.6;
    wind.frequency.value = 250;
    const out = ctx.createGain();
    out.gain.value = 0;
    source.connect(wind).connect(out).connect(ctx.destination);
    source.start();
    this.source = source;
    this.wind = wind;
    this.out = out;
  }

  update(speed: number): void {
    const ctx = audioContext();
    if (!ctx || !this.out || !this.wind) return;
    const k = Math.min(1, speed / FULL_SPEED);
    this.out.gain.setTargetAtTime(LEVEL * k * k, ctx.currentTime, 0.12);
    this.wind.frequency.setTargetAtTime(250 + 1100 * k, ctx.currentTime, 0.12);
  }

  stop(): void {
    const ctx = audioContext();
    const { out, source } = this;
    this.out = null;
    this.wind = null;
    this.source = null;
    if (!ctx || !out || !source) return;
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    source.stop(ctx.currentTime + 0.6);
  }
}

import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three';

/**
 * **The water in the fountain's pool, moving as water does.** The surface is a
 * grid of heights; each step, every square is pulled towards its neighbours
 * and carries on past, which is all a ripple is. The wall and the column have
 * no square beyond them, so a wave that reaches them comes back.
 *
 * On the CPU, for it is small: {@link SIDE}² squares cost some hundredths of a
 * millisecond a step, and one small picture is sent to the GPU, with no
 * targets to keep there. The numbers are in the pull request that added it.
 */

/** Squares along one side of the grid. */
export const SIDE = 96;
const STEP = 1 / 60;
/** How fast a ripple runs, metres a second. */
const SPEED = 1.9;
/** Share of its movement left after a second, and how much sooner the finest ripples go. */
const LASTS = 0.3;
const FINE = 0.006;
/** The steepest slope the picture can hold. */
export const STEEPEST = 0.8;
/** Below this it is flat, metres. */
const STILL = 2e-4;

export class PoolWaves {
  /** Red and green: the slope along x and z, half being level, over {@link STEEPEST}. */
  readonly texture: DataTexture;
  /** Set while nothing moves: a step then costs nothing. */
  still = true;

  private readonly bytes = new Uint8Array(SIDE * SIDE * 4).fill(128);
  private readonly height = new Float32Array(SIDE * SIDE);
  private readonly speed = new Float32Array(SIDE * SIDE);
  private readonly settle = new Float32Array(SIDE * SIDE);
  /** Each square of water, then its four neighbours; a wall gives back the square itself. */
  private readonly squares: Uint16Array;
  private readonly radius: number;
  private readonly size: number;
  private readonly pull: number;
  private readonly keep = LASTS ** STEP;
  private owed = 0;

  /** Water from `inner` to `radius` metres out. */
  constructor(radius: number, inner: number) {
    this.radius = radius;
    this.size = (2 * radius) / SIDE;
    this.pull = ((SPEED * STEP) / this.size) ** 2;
    const wet = (i: number, j: number): boolean => {
      const out = Math.hypot(this.at(i), this.at(j));
      return i >= 0 && j >= 0 && i < SIDE && j < SIDE && out < radius && out > inner;
    };
    const squares: number[] = [];
    for (let j = 0; j < SIDE; j += 1) {
      for (let i = 0; i < SIDE; i += 1) {
        if (!wet(i, j)) continue;
        const here = j * SIDE + i;
        squares.push(here, wet(i - 1, j) ? here - 1 : here, wet(i + 1, j) ? here + 1 : here, wet(i, j - 1) ? here - SIDE : here, wet(i, j + 1) ? here + SIDE : here);
      }
    }
    this.squares = new Uint16Array(squares);
    this.texture = new DataTexture(this.bytes, SIDE, SIDE, RGBAFormat, UnsignedByteType);
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
    this.texture.needsUpdate = true;
  }

  private at(i: number): number {
    return (i + 0.5) * this.size - this.radius;
  }

  /**
   * Pushes the water down `depth` metres round a spot, and up in a ring about
   * it: it goes somewhere, so there is as much of it as before. Less than
   * nothing pushes it up in the middle.
   */
  push(x: number, z: number, wide: number, depth: number): void {
    const reach = wide * 2.6;
    const from = (v: number): number => Math.max(0, Math.floor((v - reach + this.radius) / this.size));
    const to = (v: number): number => Math.min(SIDE - 1, Math.ceil((v + reach + this.radius) / this.size));
    for (let j = from(z); j <= to(z); j += 1) {
      for (let i = from(x); i <= to(x); i += 1) {
        const d2 = ((this.at(i) - x) ** 2 + (this.at(j) - z) ** 2) / (wide * wide);
        this.height[j * SIDE + i]! -= depth * (1 - d2) * Math.exp(-d2);
      }
    }
    this.still = false;
  }

  /** One drawn frame. */
  update(dt: number): void {
    if (this.still) return;
    this.owed = Math.min(this.owed + dt, 3 * STEP);
    if (this.owed < STEP) return;
    for (; this.owed >= STEP; this.owed -= STEP) this.step();
    this.paint();
  }

  /** Flat again at once: nobody is looking. */
  calm(): void {
    if (this.still) return;
    this.height.fill(0);
    this.speed.fill(0);
    this.paint();
  }

  private step(): void {
    const { squares, height, speed, settle, pull, keep } = this;
    for (let k = 0; k < squares.length; k += 5) {
      const here = squares[k]!;
      const bend = height[squares[k + 1]!]! + height[squares[k + 2]!]! + height[squares[k + 3]!]! + height[squares[k + 4]!]! - 4 * height[here]!;
      const now = (speed[here]! + pull * bend) * keep;
      speed[here] = now;
      settle[here] = now + FINE * bend;
    }
    for (let k = 0; k < squares.length; k += 5) height[squares[k]!]! += settle[squares[k]!]!;
  }

  private paint(): void {
    const { squares, height, bytes } = this;
    const scale = 127 / (2 * this.size * STEEPEST);
    let most = 0;
    for (let k = 0; k < squares.length; k += 5) {
      const here = squares[k]!;
      const alongX = (height[squares[k + 2]!]! - height[squares[k + 1]!]!) * scale;
      const alongZ = (height[squares[k + 4]!]! - height[squares[k + 3]!]!) * scale;
      bytes[here * 4] = alongX < -127 ? 1 : alongX > 127 ? 255 : (alongX + 128.5) | 0;
      bytes[here * 4 + 1] = alongZ < -127 ? 1 : alongZ > 127 ? 255 : (alongZ + 128.5) | 0;
      const high = Math.abs(height[here]!) + 4 * Math.abs(this.speed[here]!);
      if (high > most) most = high;
    }
    if (most < STILL) {
      height.fill(0);
      this.speed.fill(0);
      this.still = true;
    }
    this.texture.needsUpdate = true;
  }

  /** The most any of it is out of level now, metres, and all of it added up: for the checks. */
  measure(): { readonly most: number; readonly sum: number } {
    let [most, sum] = [0, 0];
    for (const h of this.height) {
      most = Math.max(most, Math.abs(h));
      sum += h;
    }
    return { most, sum };
  }

  dispose(): void {
    this.texture.dispose();
  }
}


import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three';

/**
 * **The water in a pool, moving as water does.** The surface is a grid of
 * heights; each step, every square is pulled towards its neighbours and
 * carries on past, which is all a ripple is. A wall has no square beyond it,
 * so a wave that reaches it comes back.
 *
 * On the CPU, for it is small: some eight thousand squares cost some
 * hundredths of a millisecond a step, and one small picture is sent to the
 * GPU, with no targets to keep there. The numbers are in pull request 1216.
 */

/** Where a pool's water is: about its middle, metres. */
export interface PoolShape {
  /** The furthest it goes to each side, and one square of the grid over it. */
  readonly halfX: number;
  readonly halfZ: number;
  readonly square: number;
  /** Is there water at (x, z)? */
  has(x: number, z: number): boolean;
  /** Its edge, in order round it. */
  readonly outline: readonly (readonly [number, number])[];
}

/** A round pool with a column in it, its water from `inner` to `radius` metres out. */
export function roundPool(radius: number, inner: number, across = 96): PoolShape {
  return {
    halfX: radius,
    halfZ: radius,
    square: (2 * radius) / across,
    has: (x, z) => {
      const out = Math.hypot(x, z);
      return out < radius && out > inner;
    },
    outline: Array.from({ length: 16 }, (_, k) => [Math.cos((k / 8) * Math.PI) * radius * 1.02, Math.sin((k / 8) * Math.PI) * radius * 1.02] as const),
  };
}

const STEP = 1 / 60;
/** How fast a ripple runs, metres a second, if the pool does not say. */
const SPEED = 1.9;
/** Share of its movement left after a second, and how much sooner the finest ripples go. */
const LASTS = 0.5;
const FINE = 0.003;
/** The steepest slope the picture can hold. */
export const STEEPEST = 0.8;
/** Below this it is flat, metres. */
const STILL = 2e-4;

export class PoolWaves {
  /** Red and green: the slope along x and z, half being level, over {@link STEEPEST}. */
  readonly texture: DataTexture;
  /** Set while nothing moves: a step then costs nothing. */
  still = true;

  private readonly bytes: Uint8Array<ArrayBuffer>;
  private readonly height: Float32Array;
  private readonly speed: Float32Array;
  private readonly settle: Float32Array;
  /** Each square of water, then its four neighbours; a wall gives back the square itself. */
  private readonly squares: Uint16Array;
  private readonly shape: PoolShape;
  /** Squares across, and down. */
  private readonly wide: number;
  private readonly deep: number;
  private readonly sizeX: number;
  private readonly sizeZ: number;
  private readonly pull: number;
  private readonly keep = Math.pow(LASTS, STEP);
  private owed = 0;

  constructor(shape: PoolShape, speed = SPEED) {
    this.shape = shape;
    const wide = (this.wide = Math.round((2 * shape.halfX) / shape.square));
    const deep = (this.deep = Math.round((2 * shape.halfZ) / shape.square));
    this.sizeX = (2 * shape.halfX) / wide;
    this.sizeZ = (2 * shape.halfZ) / deep;
    this.pull = ((speed * STEP) / shape.square) ** 2;
    const all = wide * deep;
    if (all > 65535 || this.pull > 0.5) throw new Error(`a pool of ${wide} by ${deep} squares, ripples at ${speed} m/s: too fine a grid`);
    this.bytes = new Uint8Array(all * 4).fill(128);
    this.height = new Float32Array(all);
    this.speed = new Float32Array(all);
    this.settle = new Float32Array(all);
    const wet = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < wide && j < deep && shape.has(this.x(i), this.z(j));
    const squares: number[] = [];
    for (let j = 0; j < deep; j += 1) {
      for (let i = 0; i < wide; i += 1) {
        if (!wet(i, j)) continue;
        const here = j * wide + i;
        squares.push(here, wet(i - 1, j) ? here - 1 : here, wet(i + 1, j) ? here + 1 : here, wet(i, j - 1) ? here - wide : here, wet(i, j + 1) ? here + wide : here);
      }
    }
    this.squares = new Uint16Array(squares);
    this.texture = new DataTexture(this.bytes, wide, deep, RGBAFormat, UnsignedByteType);
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
    this.texture.needsUpdate = true;
  }

  private x(i: number): number {
    return (i + 0.5) * this.sizeX - this.shape.halfX;
  }
  private z(j: number): number {
    return (j + 0.5) * this.sizeZ - this.shape.halfZ;
  }

  /**
   * Pushes the water down `depth` metres round a spot, and up in a ring about
   * it: it goes somewhere, so there is as much of it as before. Less than
   * nothing pushes it up in the middle.
   */
  push(x: number, z: number, wide: number, depth: number): void {
    const reach = wide * 2.6;
    const { shape, sizeX, sizeZ } = this;
    const toX = Math.min(this.wide - 1, Math.ceil((x + reach + shape.halfX) / sizeX));
    const toZ = Math.min(this.deep - 1, Math.ceil((z + reach + shape.halfZ) / sizeZ));
    const fromX = Math.max(0, Math.floor((x - reach + shape.halfX) / sizeX));
    for (let j = Math.max(0, Math.floor((z - reach + shape.halfZ) / sizeZ)); j <= toZ; j += 1) {
      for (let i = fromX; i <= toX; i += 1) {
        const d2 = ((this.x(i) - x) ** 2 + (this.z(j) - z) ** 2) / (wide * wide);
        this.height[j * this.wide + i]! -= depth * (1 - d2) * Math.exp(-d2);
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
    const scale = 127 / (2 * this.shape.square * STEEPEST);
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


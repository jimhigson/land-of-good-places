import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { CARTON, CHIPS } from './chipsPlan';
import { SAUCE_COLOURS } from './chipStallStyles';
import type { Squeezes } from './saucePlan';

/**
 * **The sauce on a carton of chips**: a wiggly line for each squeeze, laid
 * over the chips and over the lines before it, in the carton's own frame.
 *
 * However many she makes, no more than {@link LINES} are drawn: the ones under
 * those are buried. The heap gets thicker, and from {@link DRIPS_FROM} on some
 * runs down over the rim.
 */

/** The most lines drawn, and points along each. */
export const LINES = 7;
const POINTS = 20;
/** Half a cross-section, from one side over the top to the other. */
const ACROSS = 4;
/** The first squeeze that runs over, and where along the rim each drip does: its x, or its z on the sides. */
const DRIPS_FROM = 4;
const RIM: readonly { readonly side: 'front' | 'left' | 'right'; readonly along: number; readonly long: number }[] = [
  { side: 'front', along: 0.032, long: 0.075 },
  { side: 'left', along: 0.018, long: 0.095 },
  { side: 'front', along: -0.058, long: 0.11 },
  { side: 'right', along: 0.01, long: 0.08 },
  { side: 'front', along: 0.074, long: 0.12 },
  { side: 'front', along: -0.014, long: 0.09 },
];
const DRIP_POINTS = 6;

const LINE_CORNERS = POINTS * ACROSS;
const LINE_INDEX = (POINTS - 1) * (ACROSS - 1) * 6;
const DRIP_CORNERS = DRIP_POINTS * ACROSS;
const DRIP_INDEX = (DRIP_POINTS - 1) * (ACROSS - 1) * 6;
const CORNERS = RIM.length * DRIP_CORNERS + LINES * LINE_CORNERS;

export interface Laid {
  /** How much of the last line is out of the bottle, 0 to 1. */
  readonly last?: number;
  /** How far each drip has run, by its place on the rim, metres. Omitted: all the way. */
  readonly runs?: readonly number[];
  /** Chips that are gone, and the sauce on them. */
  readonly taken?: number;
}

/** Which place on the rim the squeeze numbered `i` runs over at, or -1. */
export function dripOf(i: number): number {
  return i < DRIPS_FROM ? -1 : (i - DRIPS_FROM) % RIM.length;
}
export const DRIPS = RIM.length;
export const dripLength = (place: number): number => RIM[place]!.long;

const point = new Vector3();
const next = new Vector3();
const along = new Vector3();
const side = new Vector3();
const over = new Vector3();
const out = new Vector3();
const soft = new Vector3();
const tint = new Color();
const SOFT = 2.2;

/** The top of the chips there, and which of them it is. */
function heap(x: number, z: number): { readonly y: number; readonly chip: number } {
  let y = -Infinity;
  let chip = 0;
  CHIPS.forEach(({ at }, i) => {
    const top = at[1] + 0.004 - Math.max(0, Math.hypot(at[0] - x, at[2] - z) - 0.022) * 0.45; // flat-ok: the carton's own frame
    if (top > y) [y, chip] = [top, i];
  });
  return { y, chip };
}

/** Where the squeeze numbered `i` is at `t` along itself, `layer` lines up. */
export function sauceAt(i: number, t: number, layer: number, into: Vector3): number {
  // No two lines the same way: each turned round from the last.
  const turn = i * 2.4 + 0.3;
  const wiggle = Math.sin(t * Math.PI * 5 + i * 1.7) * 0.036;
  const run = (t - 0.5) * 0.15;
  const across = Math.abs(Math.cos(turn));
  const x = (Math.cos(turn) * run - Math.sin(turn) * wiggle) * (0.75 + 0.25 * across);
  const z = (Math.sin(turn) * run + Math.cos(turn) * wiggle) * (0.55 + 0.25 * across);
  const { y, chip } = heap(x, z);
  into.set(x, y + layer * 0.0085, z);
  return chip;
}

export class SauceShape {
  readonly geometry = new BufferGeometry();
  private readonly position = new BufferAttribute(new Float32Array(CORNERS * 3), 3);
  private readonly normal = new BufferAttribute(new Float32Array(CORNERS * 3), 3);
  private readonly colour = new BufferAttribute(new Float32Array(CORNERS * 3), 3);
  private readonly index = new BufferAttribute(new Uint16Array(RIM.length * DRIP_INDEX + LINES * LINE_INDEX), 1);
  private corners = 0;
  private drawn = 0;

  constructor() {
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('normal', this.normal);
    this.geometry.setAttribute('color', this.colour);
    this.geometry.setIndex(this.index);
    this.geometry.setDrawRange(0, 0);
    // All of it is round the carton, whatever is laid.
    this.geometry.computeBoundingSphere();
    this.geometry.boundingSphere!.center.set(0, CARTON.high, 0);
    this.geometry.boundingSphere!.radius = 0.35;
  }

  get triangles(): number {
    return this.drawn / 3;
  }

  lay(squeezes: Squeezes, { last = 1, runs, taken = 0 }: Laid = {}): void {
    this.corners = this.drawn = 0;
    const n = squeezes.length;
    // The newest at each place on the rim.
    for (let i = Math.max(DRIPS_FROM, n - RIM.length); i < n; i += 1) {
      const place = dripOf(i);
      const run = runs ? runs[place]! : RIM[place]!.long;
      if (run > 0.004) this.drip(place, run, SAUCE_COLOURS[squeezes[i]!]);
    }
    const from = Math.max(0, n - LINES);
    const thick = 0.0125 + Math.min(n, 24) * 0.00025;
    for (let i = from; i < n; i += 1) this.line(i, i - from, thick, i === n - 1 ? last : 1, taken, SAUCE_COLOURS[squeezes[i]!]);
    for (const attribute of [this.position, this.normal, this.colour, this.index]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, attribute === this.index ? this.drawn : this.corners * 3);
      attribute.needsUpdate = true;
    }
    this.geometry.setDrawRange(0, this.drawn);
  }

  /** What is drawn of it, corner by corner, to be joined to something else. */
  loose(): BufferGeometry {
    const shape = new BufferGeometry();
    for (const [name, from] of [['position', this.position], ['normal', this.normal], ['color', this.colour]] as const) {
      const to = new Float32Array(this.drawn * 3);
      for (let i = 0; i < this.drawn; i += 1) for (let k = 0; k < 3; k += 1) to[i * 3 + k] = from.array[this.index.array[i]! * 3 + k]!;
      shape.setAttribute(name, new BufferAttribute(to, 3));
    }
    return shape;
  }

  private line(i: number, layer: number, thick: number, share: number, taken: number, colour: number): void {
    const all = Math.max(2, Math.ceil(share * (POINTS - 1)) + 1);
    if (share <= 0) return;
    const first = this.corners;
    const on: boolean[] = [];
    for (let j = 0; j < all; j += 1) {
      const t = Math.min(share, j / (POINTS - 1));
      const chip = sauceAt(i, t, layer, point);
      on.push(chip >= taken);
      sauceAt(i, Math.min(1, t + 0.02), layer, next);
      if (t >= 0.98) {
        sauceAt(i, t - 0.02, layer, along);
        along.subVectors(point, along);
      } else along.subVectors(next, point);
      // A blob where it starts, and a tail where it leaves off.
      const end = j === 0 ? 0.75 : j === all - 1 ? 0.35 : 1;
      this.arch(point, along.normalize(), over.set(0, 1, 0), thick * end, colour);
    }
    for (let j = 0; j + 1 < all; j += 1) if (on[j] && on[j + 1]) this.join(first + j * ACROSS);
  }

  private drip(place: number, run: number, colour: number): void {
    const { side: where, along: aside } = RIM[place]!;
    const [sx, sz] = where === 'front' ? [0, 1] : where === 'left' ? [-1, 0] : [1, 0];
    out.set(sx, 0, sz);
    const first = this.corners;
    // From inside, over the rim, and down the outside of the carton as it slopes.
    const put = (y: number, off: number, wide: number, dx: number, dy: number): void => {
      const share = Math.min(1, y / CARTON.high);
      const reach = sx === 0 ? CARTON.foot.z + (CARTON.rim.z - CARTON.foot.z) * share : CARTON.foot.x + (CARTON.rim.x - CARTON.foot.x) * share;
      point.set(sx * (reach + off) + (sx === 0 ? aside : 0), y, sz * (reach + off) + (sx === 0 ? 0 : aside));
      along.set(0, dy, 0).addScaledVector(out, dx).normalize();
      over.set(0, Math.max(0, dx), 0).addScaledVector(out, Math.max(0, -dy) + 0.01).normalize();
      this.arch(point, along, over, wide, colour);
    };
    const { high } = CARTON;
    put(high - 0.01, -0.014, 0.012, 0.2, 1);
    put(high + 0.002, -0.004, 0.017, 1, 0.1);
    put(high - 0.006, 0.003, 0.016, 0.3, -1);
    put(high - run * 0.6, 0.002, 0.0095, 0, -1);
    // The fat end of it, going down first.
    put(high - run * 0.92, 0.002, 0.0155, 0, -1);
    put(high - run - 0.01, 0.002, 0.005, 0, -1);
    for (let j = 0; j + 1 < DRIP_POINTS; j += 1) this.join(first + j * ACROSS);
  }

  /** One cross-section: `up` is away from what it lies on. */
  private arch(at: Readonly<Vector3>, way: Readonly<Vector3>, up: Readonly<Vector3>, wide: number, colour: number): void {
    side.crossVectors(way, up).normalize();
    const lift = next.crossVectors(side, way).normalize();
    tint.set(colour);
    for (let k = 0; k < ACROSS; k += 1) {
      const angle = -0.35 + ((Math.PI + 0.7) * k) / (ACROSS - 1);
      const [s, u] = [Math.cos(angle), Math.sin(angle)];
      const i = this.corners;
      this.corners += 1;
      this.position.setXYZ(i, at.x + (side.x * s + lift.x * u) * wide, at.y + (side.y * s + lift.y * u) * wide, at.z + (side.z * s + lift.z * u) * wide);
      // Mostly straight out, so that what is inked is its edge and not every fold in it.
      soft.set(side.x * s + lift.x * (u + SOFT), side.y * s + lift.y * (u + SOFT), side.z * s + lift.z * (u + SOFT)).normalize();
      this.normal.setXYZ(i, soft.x, soft.y, soft.z);
      this.colour.setXYZ(i, tint.r, tint.g, tint.b);
    }
  }

  private join(corner: number): void {
    for (let k = 0; k + 1 < ACROSS; k += 1) {
      const [a, b, c, d] = [corner + k, corner + k + 1, corner + ACROSS + k, corner + ACROSS + k + 1];
      for (const one of [a, b, c, b, d, c]) this.index.array[this.drawn++] = one;
    }
  }
}

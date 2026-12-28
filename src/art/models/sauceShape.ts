import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { CARTON, CHIP } from './chipsPlan';
import { SALT_COLOUR, SAUCE_COLOURS } from './chipStallStyles';
import type { Sauce, Squeezes } from './saucePlan';
import { GRAINS, grainOf, LINES, onTheFront, POINTS, ROPE, ropeOf, SHAKES } from './saucePile';

/**
 * **The sauce on a carton of chips**: a wiggly rope for each squeeze, where
 * `saucePile.ts` has it lie, in the carton's own frame.
 *
 * However many she makes, no more than `LINES` are drawn: the ones under
 * those are hidden by them. The heap gets thicker, and from {@link DRIPS_FROM} on some
 * runs down over the rim. Salt is grains, lying on whatever was there when they fell.
 */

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
/** One more, for what is left of the one the last goes over. */
const ROPES = LINES + 1;
/** A grain of salt: three sides to a point. Half its width, and its height, metres. */
const GRAIN = 0.0085;
const GRAIN_HIGH = 0.012;
const GRAIN_CORNERS = 9;
/** They come down from here, one after another. */
const FALLS_FROM = 0.12;
const CORNERS = RIM.length * DRIP_CORNERS + ROPES * LINE_CORNERS + SHAKES * GRAINS * GRAIN_CORNERS;

export interface Laid {
  /** How much of the last is out of its bottle, 0 to 1. */
  readonly last?: number;
  /** How far each drip has run, by its place on the rim, metres. Omitted: all the way. */
  readonly runs?: readonly number[];
  /** Chips that are gone, and the sauce on them. */
  readonly taken?: number;
  /** In her hands, where the salt is {@link saltedChip}'s. */
  readonly inHand?: boolean;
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
const SOFT = 0.9;

/** Where the squeeze numbered `i` is at `t` along itself; `sunk`, 0 to 1, down on the chips through what was under it. */
export function sauceAt(i: number, t: number, into: Vector3, sunk = 0): Vector3 {
  const { at, alone } = ropeOf(i);
  const along = t * (POINTS - 1);
  const j = Math.min(POINTS - 2, Math.floor(along)) * 3;
  const share = along - j / 3;
  const y = at[j + 1]! + (at[j + 4]! - at[j + 1]!) * share;
  const low = alone[j / 3]! + (alone[j / 3 + 1]! - alone[j / 3]!) * share;
  return into.set(at[j]! + (at[j + 3]! - at[j]!) * share, y + (low - y) * sunk, at[j + 2]! + (at[j + 5]! - at[j + 2]!) * share);
}

const saucesOf = (all: Squeezes): Sauce[] => all.filter((one): one is Sauce => one !== 'salt');

export class SauceShape {
  readonly geometry = new BufferGeometry();
  private readonly position = new BufferAttribute(new Float32Array(CORNERS * 3), 3);
  private readonly normal = new BufferAttribute(new Float32Array(CORNERS * 3), 3);
  private readonly colour = new BufferAttribute(new Float32Array(CORNERS * 3), 3);
  private readonly index = new BufferAttribute(new Uint16Array(RIM.length * DRIP_INDEX + ROPES * LINE_INDEX + SHAKES * GRAINS * GRAIN_CORNERS), 1);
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

  lay(all: Squeezes, { last: coming = 1, runs, taken = 0, inHand = false }: Laid = {}): void {
    this.corners = this.drawn = 0;
    const squeezes = saucesOf(all);
    const n = squeezes.length;
    const last = all.at(-1) === 'salt' ? 1 : coming;
    if (!inHand) this.salt(all, coming, taken);
    // The newest at each place on the rim.
    for (let i = Math.max(DRIPS_FROM, n - RIM.length); i < n; i += 1) {
      const place = dripOf(i);
      const run = runs ? runs[place]! : RIM[place]!.long;
      if (run > 0.004) this.drip(place, run, SAUCE_COLOURS[squeezes[i]!]);
    }
    const from = Math.max(0, n - LINES);
    const thick = ROPE * (1 + Math.min(n, 24) * 0.012);
    // The one the last is going over, where that has not come yet.
    if (last < 1 && n > LINES) this.line(n - 1 - LINES, thick, last, 1, taken, SAUCE_COLOURS[squeezes[n - 1 - LINES]!]);
    for (let i = from; i < n; i += 1) this.line(i, thick, 0, i === n - 1 ? last : 1, taken, SAUCE_COLOURS[squeezes[i]!]);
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

  private salt(all: Squeezes, coming: number, taken: number): void {
    const shakes = all.reduce((many, one) => many + (one === 'salt' ? 1 : 0), 0);
    if (shakes === 0) return;
    tint.set(SALT_COLOUR);
    let ropes = 0;
    let shake = 0;
    for (const [at, one] of all.entries()) {
      if (one !== 'salt') {
        ropes += 1;
        continue;
      }
      const fallen = at === all.length - 1 ? coming : 1;
      // The newest in each place.
      const gone = shakes - (fallen < 1 ? 1 : 0) - SHAKES;
      if (shake >= gone) this.shaken(shake, ropes, fallen, taken);
      shake += 1;
    }
  }

  private shaken(shake: number, ropes: number, fallen: number, taken: number): void {
    for (let i = 0; i < GRAINS; i += 1) {
      const chip = grainOf(shake, i, ropes, taken > 0 ? 0.8 : 0, point);
      const t = Math.min(1, fallen * 1.8 - (0.8 * i) / GRAINS);
      if (chip < taken || t <= 0) continue;
      point.y += FALLS_FROM * (1 - t * t);
      const caught = onTheFront(i);
      if (caught) point.z += GRAIN * 0.35;
      this.grain(point, i * 1.7, caught);
    }
  }

  private grain(at: Readonly<Vector3>, turn: number, caught: boolean): void {
    for (let side = 0; side < 3; side += 1) {
      const [a, b] = [turn + (side * Math.PI * 2) / 3, turn + ((side + 1) * Math.PI * 2) / 3];
      const middle = (a + b) / 2;
      for (const [x, y, z] of [[Math.cos(b) * GRAIN, -0.001, -Math.sin(b) * GRAIN], [Math.cos(a) * GRAIN, -0.001, -Math.sin(a) * GRAIN], [0, GRAIN_HIGH, 0]] as const) {
        const i = this.corners;
        this.corners += 1;
        this.position.setXYZ(i, at.x + x, at.y + y, at.z + z);
        // The way what it lies on faces, or nearly: a grain is too small for lines of its own.
        if (caught) this.normal.setXYZ(i, 0, 0.12, 0.99);
        else this.normal.setXYZ(i, Math.cos(middle) * 0.2, 0.96, -Math.sin(middle) * 0.2);
        this.colour.setXYZ(i, tint.r, tint.g, tint.b);
        this.index.array[this.drawn++] = i;
      }
    }
  }

  /** One rope of it from `from` to `to` along itself, 0 to 1. */
  private line(i: number, thick: number, from: number, to: number, taken: number, colour: number): void {
    const steps = Math.ceil((to - from) * (POINTS - 1));
    if (steps <= 0) return;
    const { chip } = ropeOf(i);
    // Chips are gone from under it: it settles on those that are left.
    const sunk = taken > 0 ? 0.8 : 0;
    const first = this.corners;
    const on: boolean[] = [];
    for (let j = 0; j <= steps; j += 1) {
      const t = from + ((to - from) * j) / steps;
      on.push(chip[Math.round(t * (POINTS - 1))]! >= taken);
      sauceAt(i, t, point, sunk);
      sauceAt(i, Math.max(0, t - 0.02), along, sunk);
      sauceAt(i, Math.min(1, t + 0.02), next, sunk);
      // A blob where it starts, and a tail where it leaves off.
      const end = t === 0 || j === steps ? 0.3 : j === 1 && from === 0 ? 1.15 : 1;
      this.arch(point, along.subVectors(next, along).normalize(), over.set(0, 1, 0), thick * end, colour); // flat-ok: the carton's own frame
    }
    for (let j = 0; j < steps; j += 1) if (on[j] && on[j + 1]) this.join(first + j * ACROSS);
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
      over.set(0, dx, 0).addScaledVector(out, -dy).normalize();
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
      for (const one of [a, c, b, b, c, d]) this.index.array[this.drawn++] = one;
    }
  }
}

/** Crystals on one side of a chip in her hands: sideways, in its thicknesses, and how far up it, metres. */
const CRYSTALS = [[-0.24, 0.285], [0.25, 0.262], [-0.18, 0.236], [0.22, 0.212], [-0.24, 0.19], [0.2, 0.168]] as const;
const CRYSTAL = { wide: 0.0075, high: 0.0105 };
/**
 * Salt on one chip in her hands, in the chip's own frame, on all its four
 * sides: a grain as it is on the counter is less than a pixel of a phone there.
 */
export function saltedChip(shakes: number): BufferGeometry {
  const [at, facing]: [number[], number[]] = [[], []];
  const off = CHIP.thick / 2 + 0.0085;
  for (let turn = 0; turn < 4; turn += 1) {
    const [sin, cos] = [[0, 1, 0, -1][turn]!, [1, 0, -1, 0][turn]!];
    for (const [aside, up] of CRYSTALS.slice(0, 2 + shakes)) {
      for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [-1, 0], [0, -1], [1, 0]] as const) {
        const along = aside * CHIP.thick + x * CRYSTAL.wide;
        at.push(along * cos + off * sin, up + y * CRYSTAL.high, off * cos - along * sin);
        facing.push(sin, 0, cos);
      }
    }
  }
  const shape = new BufferGeometry();
  tint.set(SALT_COLOUR);
  for (const [name, values] of [['position', at], ['normal', facing], ['color', at.flatMap((_, i) => (i % 3 === 0 ? tint.toArray() : []))]] as const) shape.setAttribute(name, new BufferAttribute(new Float32Array(values), 3));
  return shape;
}

/**
 * **A parachute's canopy as cloth** — Jim, 25 Dec 2026: *"Model the parachute
 * as a surface so that on landing it falls realistically on top of the
 * player"*.
 *
 * A coarse round grid of points: {@link ChuteClothShape.segments} round by
 * {@link ChuteClothShape.rings} out from the crown, moved by Verlet steps and
 * held together by links that will not stretch but fold easily, as cloth does.
 * Two states:
 *
 * - **held** ({@link step} with `open` over 0): the air in it pulls every point
 *   towards the open dome, with ripples running over it, so it billows;
 * - **let go** (`open` null): nothing but its weight, the air it falls through
 *   (a sheet falls slowly face-on and fast edge-on), the ground and whoever is
 *   under it. It comes down over her and lies where it falls.
 *
 * **One fixed step**, {@link CLOTH_STEP}, however long a frame is, so it does
 * the same at any frame rate; the ripples are a function of its own clock.
 * Everything is in the canopy's own frame, up being +Y: `Chute.ts` stands that
 * frame on the planet. No allocation after construction.
 */

/** The step, seconds. */
export const CLOTH_STEP = 1 / 120;
/** The most steps one frame may take: past this the cloth runs slow rather than the frame. */
const MOST_STEPS = 6;
/** Passes over the links a step. */
const PASSES = 4;
const GRAVITY = 9.8;
/** The air's hold on the cloth, per second: across its face, and along it. */
const FACE_DRAG = 4.4;
const EDGE_DRAG = 0.7;
/** How hard the air in it holds the open dome, and damps it. */
const FILL = 130;
const FILL_DAMP = 9;
/** The ripples: how deep, as a share of the radius. */
const RIPPLE = 0.045;
/** A link pushed shorter than this share of its length resists, softly: cloth crumples, it does not vanish. */
const CRUMPLE = 0.88;
/** The cloth is held this far off what it lies on, metres: more than a triangle's sag between its corners. */
const SKIN = 0.05;
/** What is left of a sideways slide after a step touching something. */
const GRIP = 0.8;

/** The dome: its depth, and how far its skirt dips under its rim, as shares of the radius. */
export const DOME = 0.55;

export interface ChuteClothShape {
  readonly radius: number;
  /** From where its strings are tied up to its rim, metres. */
  readonly lineLength: number;
  readonly segments: number;
  readonly rings: number;
}

/** A ball the cloth lies on rather than goes through, in the cloth's frame. */
export interface ClothBall {
  x: number;
  y: number;
  z: number;
  r: number;
}

export class ChuteCloth {
  readonly shape: ChuteClothShape;
  readonly count: number;
  /** Every point, x y z: the crown first, then each ring from the inside out. */
  readonly at: Float32Array;
  /** The way each point faces, outwards. */
  readonly facing: Float32Array;
  /** The ground under each point, up the frame's Y; read only once it is let go. */
  readonly ground: Float32Array;
  /** Points round each triangle. */
  readonly triangles: Uint16Array;
  private readonly was: Float32Array;
  private readonly dome: Float32Array;
  private readonly links: Uint16Array;
  private readonly lengths: Float32Array;
  private readonly tied: Uint16Array;
  private spare = 0;
  private clock = 0;

  /** `tiedAt`: the ring points the strings are tied to, as segments of the rim. */
  constructor(shape: ChuteClothShape, tiedAt: readonly number[]) {
    this.shape = shape;
    const { segments, rings, radius, lineLength } = shape;
    this.count = 1 + segments * rings;
    const n = this.count;
    this.at = new Float32Array(n * 3);
    this.was = new Float32Array(n * 3);
    this.dome = new Float32Array(n * 3);
    this.facing = new Float32Array(n * 3);
    this.ground = new Float32Array(n);
    this.dome[1] = lineLength + radius * DOME;
    for (let ring = 1; ring <= rings; ring += 1) {
      const down = (ring / rings) * (Math.PI / 2);
      for (let s = 0; s < segments; s += 1) {
        const a = (s / segments) * 2 * Math.PI;
        const i = this.point(ring, s) * 3;
        this.dome[i] = Math.sin(a) * Math.sin(down) * radius;
        this.dome[i + 1] = lineLength + Math.cos(down) * radius * DOME;
        this.dome[i + 2] = Math.cos(a) * Math.sin(down) * radius;
      }
    }
    const triangles: number[] = [];
    const links: number[] = [];
    for (let s = 0; s < segments; s += 1) {
      triangles.push(0, this.point(1, s), this.point(1, s + 1));
      links.push(0, this.point(1, s));
      links.push(this.point(1, s), this.point(1, s + segments / 2));
      for (let ring = 1; ring <= rings; ring += 1) {
        const here = this.point(ring, s);
        const round = this.point(ring, s + 1);
        links.push(here, round);
        if (ring === rings) continue;
        const out = this.point(ring + 1, s);
        const across = this.point(ring + 1, s + 1);
        triangles.push(here, out, across, here, across, round);
        links.push(here, out, here, across, round, out);
      }
    }
    this.triangles = Uint16Array.from(triangles);
    this.links = Uint16Array.from(links);
    this.lengths = new Float32Array(links.length / 2);
    for (let k = 0; k < this.lengths.length; k += 1) {
      const a = links[k * 2]! * 3;
      const b = links[k * 2 + 1]! * 3;
      this.lengths[k] = Math.hypot(this.dome[a]! - this.dome[b]!, this.dome[a + 1]! - this.dome[b + 1]!, this.dome[a + 2]! - this.dome[b + 2]!);
    }
    this.tied = Uint16Array.from(tiedAt.map((s) => this.point(rings, s)));
    this.pack();
  }

  /** The point `segment` round the ring `ring` (1 is next the crown). */
  point(ring: number, segment: number): number {
    const { segments } = this.shape;
    return 1 + (ring - 1) * segments + (((segment % segments) + segments) % segments);
  }

  /** Bundled up where its strings meet, ready to open. */
  pack(): void {
    for (let i = 0; i < this.at.length; i += 1) this.at[i] = this.dome[i]! * 0.06;
    this.was.set(this.at);
    this.spare = 0;
    this.clock = 0;
    this.face();
  }

  /**
   * On by `dt` seconds, in whole steps. `open` is how far the air has filled it,
   * 0 to a little past 1; null once it is let go. `balls` is who is under it.
   */
  step(dt: number, open: number | null, balls: readonly ClothBall[]): void {
    this.spare = Math.min(this.spare + dt, MOST_STEPS * CLOTH_STEP);
    let moved = false;
    while (this.spare >= CLOTH_STEP - 1e-9) {
      this.spare -= CLOTH_STEP;
      this.clock += CLOTH_STEP;
      this.move(open);
      moved = true;
      if (open !== null) continue;
      this.hold(balls);
      // Every step, not once a frame: the air's hold on it is by the way it faces.
      this.face();
    }
    if (moved && open !== null) this.face();
  }

  private move(open: number | null): void {
    const { at, was, dome, facing } = this;
    const h = CLOTH_STEP;
    const { radius, segments } = this.shape;
    for (let p = 0; p < this.count; p += 1) {
      const i = p * 3;
      const x = at[i]!;
      const y = at[i + 1]!;
      const z = at[i + 2]!;
      let vx = (x - was[i]!) / h;
      let vy = (y - was[i + 1]!) / h;
      let vz = (z - was[i + 2]!) / h;
      const nx = facing[i]!;
      const ny = facing[i + 1]!;
      const nz = facing[i + 2]!;
      if (open === null) {
        const face = (vx * nx + vy * ny + vz * nz) * (FACE_DRAG - EDGE_DRAG);
        vx -= (vx * EDGE_DRAG + nx * face) * h;
        vy -= (GRAVITY + vy * EDGE_DRAG + ny * face) * h;
        vz -= (vz * EDGE_DRAG + nz * face) * h;
      } else {
        const ring = p === 0 ? 0 : 1 + Math.floor((p - 1) / segments);
        const round = p === 0 ? 0 : (((p - 1) % segments) / segments) * 2 * Math.PI;
        const t = this.clock;
        const wave = (Math.sin(3 * round + 5.2 * t) + Math.sin(2 * round - 3.7 * t + ring)) * 0.5 + 0.6 * Math.sin(2.3 * t);
        const swell = open + wave * RIPPLE * (0.35 + 0.65 * (ring / this.shape.rings)) * Math.min(1, open);
        const lift = Math.min(1, open);
        const height = 0.06 + 0.94 * lift;
        const gx = dome[i]! * (0.06 + 0.94 * swell);
        const gy = dome[i + 1]! * height + wave * RIPPLE * 0.4 * radius * lift;
        const gz = dome[i + 2]! * (0.06 + 0.94 * swell);
        vx += (FILL * (gx - x) - FILL_DAMP * vx) * h;
        vy += (FILL * (gy - y) - FILL_DAMP * vy) * h;
        vz += (FILL * (gz - z) - FILL_DAMP * vz) * h;
      }
      was[i] = x;
      was[i + 1] = y;
      was[i + 2] = z;
      at[i] = x + vx * h;
      at[i + 1] = y + vy * h;
      at[i + 2] = z + vz * h;
    }
  }

  /** The links, and off everything it lies on. */
  private hold(balls: readonly ClothBall[]): void {
    const { at, links, lengths } = this;
    for (let pass = 0; pass < PASSES; pass += 1) {
      for (let k = 0; k < lengths.length; k += 1) {
        const a = links[k * 2]! * 3;
        const b = links[k * 2 + 1]! * 3;
        const dx = at[b]! - at[a]!;
        const dy = at[b + 1]! - at[a + 1]!;
        const dz = at[b + 2]! - at[a + 2]!;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const full = lengths[k]!;
        const least = full * CRUMPLE;
        const off = d > full ? (d - full) * 0.5 : d < least ? (d - least) * 0.3 : 0;
        if (off === 0) continue;
        const s = off / d;
        at[a] = at[a]! + dx * s;
        at[a + 1] = at[a + 1]! + dy * s;
        at[a + 2] = at[a + 2]! + dz * s;
        at[b] = at[b]! - dx * s;
        at[b + 1] = at[b + 1]! - dy * s;
        at[b + 2] = at[b + 2]! - dz * s;
      }
      this.keepOut(balls, pass === PASSES - 1);
    }
  }

  private keepOut(balls: readonly ClothBall[], last: boolean): void {
    const { at, was, ground } = this;
    for (let p = 0; p < this.count; p += 1) {
      const i = p * 3;
      let touching = false;
      for (let k = 0; k < balls.length; k += 1) {
        const ball = balls[k]!;
        const dx = at[i]! - ball.x;
        const dy = at[i + 1]! - ball.y;
        const dz = at[i + 2]! - ball.z;
        const r = ball.r + SKIN;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= r * r) continue;
        const d = Math.sqrt(d2);
        if (d < 1e-5) {
          at[i + 1] = ball.y + r;
        } else {
          at[i] = ball.x + (dx / d) * r;
          at[i + 1] = ball.y + (dy / d) * r;
          at[i + 2] = ball.z + (dz / d) * r;
        }
        touching = true;
      }
      const floor = ground[p]! + SKIN * 0.6;
      if (at[i + 1]! < floor) {
        at[i + 1] = floor;
        touching = true;
      }
      if (last && touching) {
        was[i] = at[i]! - (at[i]! - was[i]!) * GRIP;
        was[i + 1] = at[i + 1]! - (at[i + 1]! - was[i + 1]!) * GRIP;
        was[i + 2] = at[i + 2]! - (at[i + 2]! - was[i + 2]!) * GRIP;
      }
    }
  }

  /** Which way each point faces: its triangles' own, added up. */
  private face(): void {
    const { at, facing, triangles } = this;
    facing.fill(0);
    for (let k = 0; k < triangles.length; k += 3) {
      const a = triangles[k]! * 3;
      const b = triangles[k + 1]! * 3;
      const c = triangles[k + 2]! * 3;
      const ux = at[b]! - at[a]!;
      const uy = at[b + 1]! - at[a + 1]!;
      const uz = at[b + 2]! - at[a + 2]!;
      const vx = at[c]! - at[a]!;
      const vy = at[c + 1]! - at[a + 1]!;
      const vz = at[c + 2]! - at[a + 2]!;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      for (let corner = 0; corner < 3; corner += 1) {
        const i = triangles[k + corner]! * 3;
        facing[i] = facing[i]! + nx;
        facing[i + 1] = facing[i + 1]! + ny;
        facing[i + 2] = facing[i + 2]! + nz;
      }
    }
    for (let i = 0; i < facing.length; i += 3) {
      const d = Math.hypot(facing[i]!, facing[i + 1]!, facing[i + 2]!) || 1;
      facing[i] = facing[i]! / d;
      facing[i + 1] = facing[i + 1]! / d;
      facing[i + 2] = facing[i + 2]! / d;
    }
  }

  /** The point the `k`-th string is tied to, as an index into {@link at}. */
  tiedPoint(k: number): number {
    return this.tied[k]! * 3;
  }
}

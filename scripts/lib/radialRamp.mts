/**
 * **A ramp of known grade on the planet**, for the checks and tests that walk a
 * child up, down and off a slope on a bare world (#891): a closed slab of
 * triangles — a deck as a bridge's is built, `solids.ts`'s `'mesh'` — in the
 * plane `z = 0` through the planet's centre, its top a logarithmic spiral about
 * that centre so it **rises `rise` along the planet's up for every metre along
 * it, everywhere on it**, at the middle of the park or out at the rim.
 *
 * Angles are `atan2(x, y)` about the centre, so +x is increasing angle. The
 * ramp starts (its foot) at plan `x0`, `clearance` over the terrain there, and
 * runs `length` metres of ground in `direction` (+1 towards +x, −1 towards −x);
 * a negative `rise` falls away. Optionally a gap (`hole`, metres) half way.
 *
 * One owner: `measure-deck-fallthrough.mts` and `test/collision/hopDownhill`
 * both build their slopes here.
 */
import { Vector3 } from 'three';
import type { Collider, Physics } from '../../src/physics/Physics.ts';
import { GROUND_SPHERE_RADIUS } from '../../src/core/constants.ts';
import { terrainHeight } from '../../src/world/terrain.ts';

export interface RampSpec {
  readonly x0: number;
  readonly rise: number;
  readonly length: number;
  readonly clearance: number;
  readonly halfWidth: number;
  readonly thickness: number;
  readonly direction?: 1 | -1;
  /** A gap half way along, metres of ground; 0 for none. */
  readonly hole?: number;
  /** How finely the curve is drawn, metres of ground a segment. */
  readonly segment?: number;
}

/** The planet's centre. */
export const PLANET_CENTRE = /* @__PURE__ */ new Vector3(0, -GROUND_SPHERE_RADIUS, 0);

export class RadialRamp {
  /** The foot's angle, and the far end's. */
  readonly a0: number;
  readonly a1: number;
  /** The foot's radius from the planet's centre. */
  readonly r0: number;
  readonly spec: RampSpec;
  readonly direction: 1 | -1;
  /** The angles the hole spans, low to high, if any. */
  readonly hole: readonly [number, number] | null;

  constructor(spec: RampSpec) {
    this.spec = spec;
    this.direction = spec.direction ?? 1;
    const foot = new Vector3(spec.x0, terrainHeight(spec.x0, 0), 0).sub(PLANET_CENTRE);
    this.r0 = foot.length() + spec.clearance;
    this.a0 = Math.atan2(foot.x, foot.y);
    this.a1 = this.a0 + (this.direction * spec.length) / this.r0;
    const hole = spec.hole ?? 0;
    if (hole > 0) {
      const at = this.a0 + (this.direction * spec.length * 0.5) / this.r0;
      const to = at + (this.direction * hole) / this.radiusAt(at);
      this.hole = [Math.min(at, to), Math.max(at, to)];
    } else {
      this.hole = null;
    }
  }

  /** Its top's radius from the planet's centre at angle `a`. */
  radiusAt(a: number): number {
    return this.r0 * Math.exp(this.spec.rise * this.direction * (a - this.a0));
  }

  /** How far along it from its foot angle `a` is, metres of its foot's ground (negative before the foot). */
  along(a: number): number {
    return this.direction * (a - this.a0) * this.r0;
  }

  /** The angle `metres` along it from its foot. */
  angleAlong(metres: number): number {
    return this.a0 + (this.direction * metres) / this.r0;
  }

  /** The point on its top at angle `a`, `z` across, `under` metres below the top (negative: above). */
  surface(a: number, z: number, under = 0): Vector3 {
    const r = this.radiusAt(a) - under;
    return new Vector3(Math.sin(a) * r, Math.cos(a) * r, z).add(PLANET_CENTRE);
  }

  /** Where `p` is against it: its angle, its height over the top (radially), and whether it is over the top or its hole. */
  measure(p: Vector3): { a: number; over: boolean; inHole: boolean; height: number } {
    const dx = p.x - PLANET_CENTRE.x;
    const dy = p.y - PLANET_CENTRE.y; // flat-ok: the offset of a point from the planet's centre, the radial frame this ramp is made in — not a height
    const a = Math.atan2(dx, dy);
    const height = Math.hypot(dx, dy) - this.radiusAt(a);
    const lo = Math.min(this.a0, this.a1);
    const hi = Math.max(this.a0, this.a1);
    const over = a >= lo && a <= hi && Math.abs(p.z) <= this.spec.halfWidth;
    const inHole = this.hole !== null && a >= this.hole[0] && a <= this.hole[1];
    return { a, over, inHole, height };
  }

  /**
   * Builds the slab (two, round a hole) into the physics world as triangle
   * meshes; its colliders. Takes the physics world itself, or anything that
   * holds one (the park's `CollisionWorld`, while it is still the host).
   */
  build(host: Physics | { readonly physics: Physics }, what = 'ramp'): Collider[] {
    const physics = 'physics' in host ? host.physics : host;
    const lo = Math.min(this.a0, this.a1);
    const hi = Math.max(this.a0, this.a1);
    const spans: [number, number][] = this.hole ? [[lo, this.hole[0]], [this.hole[1], hi]] : [[lo, hi]];
    const colliders = spans.map(([from, to]) => this.slab(physics, from, to, what));
    physics.stepWorld();
    return colliders;
  }

  private slab(physics: Physics, from: number, to: number, what: string): Collider {
    const { halfWidth, thickness } = this.spec;
    const n = Math.max(1, Math.ceil(((to - from) * this.r0) / (this.spec.segment ?? 0.25)));
    const vertices: number[] = [];
    // Four corners a section: top −z, top +z, bottom −z, bottom +z.
    for (let i = 0; i <= n; i += 1) {
      const a = from + ((to - from) * i) / n;
      for (const [under, z] of [[0, -halfWidth], [0, halfWidth], [thickness, -halfWidth], [thickness, halfWidth]] as const) {
        const p = this.surface(a, z, under);
        vertices.push(p.x, p.y, p.z);
      }
    }
    const indices: number[] = [];
    const quad = (a: number, b: number, c: number, d: number): void => {
      indices.push(a, b, c, a, c, d);
    };
    for (let i = 0; i < n; i += 1) {
      const s = i * 4;
      const t = s + 4;
      quad(s, t, t + 1, s + 1); // top
      quad(s + 2, s + 3, t + 3, t + 2); // bottom
      quad(s, s + 2, t + 2, t); // side −z
      quad(s + 1, t + 1, t + 3, s + 3); // side +z
    }
    quad(0, 1, 3, 2); // low end
    const e = n * 4;
    quad(e, e + 2, e + 3, e + 1); // high end
    return physics.addStatic(physics.R.ColliderDesc.trimesh(new Float32Array(vertices), new Uint32Array(indices)), what);
  }
}

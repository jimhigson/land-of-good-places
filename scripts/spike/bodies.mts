/**
 * SPIKE: the two engines behind one face, and one instrument that measures both.
 *
 * - `TodayBody` is `SimPlayer` (`playerSim.mts`), the checks' own copy of
 *   `Player`'s movement, on the real `CollisionWorld` and the real walk
 *   sampler, with her auto-hop.
 * - `RapierBody` is `KinematicMover` on a `KinematicWorld` built from the same
 *   solids and walk layers.
 *
 * Both get the same stick, the same acceleration (`Player`'s `approach`, a game
 * rule) and the same jump. The instrument, `bodyDepth`, asks the solids as
 * `CollisionWorld` holds them — never the engine under test — how far her body
 * is inside one below its top, with each engine's own body shape (today's is
 * an upright cylinder; Rapier's a capsule, round at both ends).
 */
import { Vector3 } from 'three';
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { SimPlayer, playerHopProbe, type GroundSampler } from '../playerSim.mts';
import type { CollisionWorld, SolidView } from '../../src/world/Collision.ts';
import { KinematicMover } from '../../src/physics/kinematicMover.ts';
import type { UpField } from '../../src/entities/movement/gravity.ts';
import { upFor } from '../../src/world/up.ts';
import { GRAVITY, JUMP_SPEED, PLAYER_ACCELERATION, PLAYER_DECELERATION, PLAYER_MAX_SPEED, PLAYER_RADIUS, PLAYER_SPRINT_MULTIPLIER } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';

export interface Body {
  readonly name: string;
  /** Her body's half-width at `h` metres over her feet. */
  readonly profile: (h: number) => number;
  place(x: number, y: number, z: number, airborne?: boolean): void;
  step(dt: number, dirX: number, dirZ: number, sprint: boolean, jump: boolean): void;
  readonly x: number;
  readonly z: number;
  /** Her feet's height (the surface she stands on, or her height in the air). */
  readonly feet: number;
  /** Where she is drawn: today's damps onto the surface; Rapier's is her feet. */
  readonly drawn: number;
  readonly airborne: boolean;
  /** Her body's axis, feet to head. Today's is upright in the footprint chart; Rapier's leans with the planet. */
  readonly axis: { readonly x: number; readonly y: number; readonly z: number };
}

const UPRIGHT = { x: 0, y: 1, z: 0 } as const;
const AUTOSTEP_FROM_ENV = typeof process === 'undefined' ? 0 : Number(process.env.SPIKE_AUTOSTEP ?? 0);

export class TodayBody implements Body {
  readonly name = 'today';
  readonly profile = (): number => PLAYER_RADIUS;
  readonly sim: SimPlayer;
  private fire = false;
  private readonly sample: GroundSampler;

  /** `sample` omitted: the flat world at y = 0, plain +Y up (SimPlayer's own). */
  constructor(collision: CollisionWorld, sample: GroundSampler | null, options: { autoHop?: boolean } = {}) {
    this.sample = sample ?? (() => 0);
    const auto = options.autoHop === false ? () => false : playerHopProbe(collision);
    this.sim = new SimPlayer(collision, {
      ...(sample ? { ground: sample } : {}),
      hopProbe: (probe, feet, feetAt) => {
        if (this.fire) {
          this.fire = false;
          return true;
        }
        return auto(probe, feet, feetAt);
      },
    });
  }

  place(x: number, y: number, z: number, airborne = false): void {
    const s = this.sim;
    s.position.set(x, y, z);
    s.previousPosition.copy(s.position);
    s.velocity.set(0, 0, 0);
    s.verticalVelocity = 0;
    s.hopClearance = 0;
    if (airborne) {
      const g = this.sample(x, z, y);
      s.groundHeight = g;
      s.groundY = g;
      s.airborne = true;
      s.hopClearance = Math.max(0, y - g);
    } else {
      s.groundHeight = y;
      s.groundY = y;
      s.airborne = false;
    }
  }

  step(dt: number, dirX: number, dirZ: number, sprint: boolean, jump: boolean): void {
    // SimPlayer's hop fires through the hop probe, asked only while she moves.
    this.fire = jump;
    this.sim.step(dt, dirX, dirZ, sprint);
    this.fire = false;
  }

  get x(): number {
    return this.sim.position.x;
  }
  get z(): number {
    return this.sim.position.z;
  }
  get feet(): number {
    return this.sim.airborne ? this.sim.position.y : this.sim.groundHeight;
  }
  get drawn(): number {
    return this.sim.position.y;
  }
  get airborne(): boolean {
    return this.sim.airborne;
  }
  get axis(): typeof UPRIGHT {
    return UPRIGHT;
  }
}

/** `Player.ts`'s `approach`, in 3-D. */
function approach(current: Vector3, target: Vector3, maxDelta: number): void {
  const dx = target.x - current.x;
  const dy = target.y - current.y;
  const dz = target.z - current.z;
  const distance = Math.hypot(dx, dy, dz);
  if (distance <= maxDelta || distance < 1e-6) {
    current.copy(target);
    return;
  }
  const scale = maxDelta / distance;
  current.x += dx * scale;
  current.y += dy * scale;
  current.z += dz * scale;
}

export interface RapierBodyOptions {
  readonly autostep?: number;
  readonly snap?: number;
  readonly maxClimbDeg?: number;
  readonly up?: UpField;
}

export class RapierBody implements Body {
  readonly name: string;
  readonly mover: KinematicMover;
  private readonly velocity = new Vector3();
  private readonly desired = new Vector3();
  readonly profile: (h: number) => number;

  constructor(R: typeof RAPIER_NS, world: RAPIER_NS.World, options: RapierBodyOptions = {}, name = 'rapier') {
    this.name = name;
    this.mover = new KinematicMover(R, world, {
      radius: PLAYER_RADIUS,
      height: KID_HEIGHT,
      gravity: GRAVITY,
      jumpSpeed: JUMP_SPEED,
      // `SPIKE_AUTOSTEP=0.62`: step up onto anything as high as today's step-up, without a jump.
      ...(AUTOSTEP_FROM_ENV ? { autostep: AUTOSTEP_FROM_ENV } : {}),
      ...options,
    });
    const r = PLAYER_RADIUS;
    const H = KID_HEIGHT;
    this.profile = (h) => {
      const fromEnd = Math.min(h, H - h);
      if (fromEnd >= r) return r;
      if (fromEnd <= 0) return 0;
      const dy = r - fromEnd;
      return Math.sqrt(r * r - dy * dy);
    };
  }

  place(x: number, y: number, z: number): void {
    this.mover.place(x, y, z);
    this.velocity.set(0, 0, 0);
  }

  step(dt: number, dirX: number, dirZ: number, sprint: boolean, jump: boolean): void {
    const input = Math.hypot(dirX, dirZ);
    const speed = PLAYER_MAX_SPEED * (sprint ? PLAYER_SPRINT_MULTIPLIER : 1);
    if (input > 1e-4) this.mover.layOnGround(dirX, dirZ, speed * Math.min(1, input), this.desired);
    else this.desired.set(0, 0, 0);
    approach(this.velocity, this.desired, (input > 1e-4 ? PLAYER_ACCELERATION : PLAYER_DECELERATION) * dt);
    this.mover.step(dt, this.velocity, jump);
  }

  get x(): number {
    return this.mover.feet.x;
  }
  get z(): number {
    return this.mover.feet.z;
  }
  get feet(): number {
    return this.mover.feet.y;
  }
  get drawn(): number {
    return this.mover.feet.y;
  }
  get airborne(): boolean {
    return !this.mover.grounded;
  }
  get axis(): Vector3 {
    return this.mover.up;
  }
  private gone = false;
  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    this.mover.dispose();
  }
}

/**
 * A maker that takes the last body it made out of the world first. A Rapier
 * body is a collider in the world, so a body left behind is an obstacle for
 * the next run — a second child standing where the first one stopped.
 */
export function oneAtATime(make: () => RapierBody): () => RapierBody {
  let last: RapierBody | undefined;
  return () => {
    last?.dispose();
    last = make();
    return last;
  };
}

export interface Depth {
  depth: number;
  what: string;
}

/**
 * **How deep her body is inside any solid, below its top** — the engine-
 * neutral instrument. Every solid near her, as `CollisionWorld` holds it: its
 * footprint's depth at her middle plus her body's half-width at the heights
 * where the two overlap. Standing on a top is no overlap (the top is at or
 * under her feet). `view` is the solids to ask — a `CollisionWorld.near`
 * view round where she is (made once per run: a fresh one per frame scans the
 * whole park). `only`: count solids of this kind alone.
 */
export function bodyDepth(view: CollisionWorld, body: Pick<Body, 'x' | 'z' | 'feet' | 'profile'> & { readonly axis?: Body['axis'] }, only?: SolidView['kind']): Depth {
  const near = view;
  const axis = body.axis ?? UPRIGHT;
  let best: Depth = { depth: -Infinity, what: '' };
  near.forEachSolid((s) => {
    if (only !== undefined && s.kind !== only) return;
    if (s.depthAt(body.x, body.z) + 0.7 + KID_HEIGHT * Math.hypot(axis.x, axis.z) < 0) return;
    // Her body as slices along its axis, each a disc of her half-width there;
    // a slice counts where it is between the solid's base and top.
    for (let k = 0; k <= SLICES; k += 1) {
      const t = (KID_HEIGHT * k) / SLICES;
      const px = body.x + axis.x * t;
      const py = body.feet + axis.y * t;
      const pz = body.z + axis.z * t;
      const top = s.topAt(px, pz);
      const base = s.baseAt(px, pz);
      if (py <= base + 0.02 || py >= top - 0.02) continue;
      const depth = s.depthAt(px, pz, py) + body.profile(t);
      if (depth > best.depth) best = { depth, what: `${s.kind || s.shape} top ${top.toFixed(2)} (feet ${body.feet.toFixed(2)})` };
    }
  });
  return best;
}

const SLICES = 16;

/** Wedged is deeper than this, metres (`standing.ts`'s `WEDGE_DEPTH`). */
export const IN_SOMETHING = 0.05;

/**
 * **Is she at rest?** Fed her position every frame of a hands-off window, it
 * tells a back-and-forth (jitter: far more path than progress) from a slow
 * slide that is still going somewhere (path and progress alike).
 */
export class Restless {
  private n = 0;
  private sx = 0;
  private sy = 0;
  private sz = 0;
  private px = 0;
  private py = 0;
  private pz = 0;
  path = 0;
  see(body: Pick<Body, 'x' | 'z' | 'feet'>): void {
    if (this.n === 0) {
      this.sx = body.x;
      this.sy = body.feet;
      this.sz = body.z;
    } else this.path += Math.hypot(body.x - this.px, body.feet - this.py, body.z - this.pz);
    this.px = body.x;
    this.py = body.feet;
    this.pz = body.z;
    this.n += 1;
  }
  get net(): number {
    return Math.hypot(this.px - this.sx, this.py - this.sy, this.pz - this.sz);
  }
  /** Moving back and forth: over 2 cm of path, more than twice the progress. */
  get jitter(): boolean {
    return this.path > 0.02 && this.path > 2 * this.net;
  }
  /** Still going somewhere: over 2 cm of progress. */
  get sliding(): boolean {
    return !this.jitter && this.net > 0.02;
  }
  toString(): string {
    return `path ${this.path.toFixed(3)} m, net ${this.net.toFixed(3)} m`;
  }
}

const CAPSULE_PROFILE = (h: number): number => {
  const r = PLAYER_RADIUS;
  const fromEnd = Math.min(h, KID_HEIGHT - h);
  if (fromEnd >= r) return r;
  if (fromEnd <= 0) return 0;
  const dy = r - fromEnd;
  return Math.sqrt(r * r - dy * dy);
};

/**
 * **A start both bodies can stand at** — clear for today's upright cylinder
 * and for Rapier's capsule leaning with the planet. Neither engine pushes a
 * body out of a solid it was put inside (Rapier's controller does not try), so
 * a start inside either shape measures the start, not the engine.
 */
export function clearStart(view: CollisionWorld, x: number, z: number, feet: number): boolean {
  const up = new Vector3();
  upFor(x, feet, z, up);
  if (bodyDepth(view, { x, z, feet, profile: () => PLAYER_RADIUS }).depth > 0) return false;
  return bodyDepth(view, { x, z, feet, profile: CAPSULE_PROFILE, axis: up }).depth <= 0;
}

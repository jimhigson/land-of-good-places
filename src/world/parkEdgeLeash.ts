import { Matrix4, Quaternion, Vector3 } from 'three';
import { GROUND_SPHERE_RADIUS } from './parkSize';
import type { Collider, Physics } from '../physics/Physics';
import { PARK_FLY_CEILING } from '../core/constants';
import { PARK_BOUNDARY } from './boundary';
import { terrainHeight } from './terrain';
import { upFor } from './up';

/**
 * **What the park's edge is called in the physics world** — the solid that
 * holds her in, all the way round and across the gate (`parkEdgeLeash`). The
 * one thing a walk *into* the park is meant to cross: the cat bus's children
 * come in through it, scripted (`ArrivalSequence`). Where the edge is opened
 * for a floor that runs out over it ({@link openParkEdge}), the walls that
 * hold her on that floor are the park's edge too, and carry this name.
 */
export const PARK_EDGE_SOLID = 'park edge (not drawn)';
/**
 * How far the park's edge holds her in above the ground there, metres: twice what she flies to over whatever is
 * under her ({@link PARK_FLY_CEILING}), so over the tallest thing in the park too (`check:fly-high`).
 */
export const LEASH_HEIGHT = PARK_FLY_CEILING * 2;
/**
 * How much of that the balloon goes over, metres over the ground at the edge (`balloon/obstacles.ts`). The rest is only
 * there for her: nothing is drawn of it, and nothing but she is held by it.
 */
export const EDGE_IN_THE_BALLOONS_WAY = 24;
/** …and below it, so nothing slips under where the ground dips between two posts. */
const LEASH_BELOW = 3;
const LEASH_THICKNESS = 0.5;
const _leashUp = new Vector3();
const _leashAlong = new Vector3();
const _leashOut = new Vector3();
const _leashBasis = new Matrix4();
const _leashTurn = new Quaternion();

/** One stretch of the leash, between two points of the edge line in plan, and its solid. */
interface LeashPiece {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly collider: Collider;
}

/** Every world's leash, piece by piece, so {@link openParkEdge} can find what it opens. */
const leashes = new WeakMap<Physics, LeashPiece[]>();

/**
 * One stretch of the leash from `a` to `b` on the edge line, standing from
 * {@link LEASH_BELOW} under the ground to `top` over it, its inner face on the
 * line. Overlaps its neighbours by half its thickness at each end.
 */
function leashPiece(physics: Physics, ax: number, az: number, bx: number, bz: number, top: number): Collider | null {
  const R = physics.R;
  const a = new Vector3(ax, terrainHeight(ax, az), az);
  const b = new Vector3(bx, terrainHeight(bx, bz), bz);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  upFor(mid.x, mid.y, mid.z, _leashUp);
  _leashAlong.subVectors(b, a).addScaledVector(_leashUp, -b.clone().sub(a).dot(_leashUp));
  const length = _leashAlong.length();
  if (length < 1e-6) return null;
  _leashAlong.multiplyScalar(1 / length);
  // Out of the park: away from its middle, which is the origin it is drawn about.
  _leashOut.crossVectors(_leashAlong, _leashUp);
  if (_leashOut.x * mid.x + _leashOut.z * mid.z < 0) {
    _leashAlong.negate();
    _leashOut.negate();
  }
  _leashBasis.makeBasis(_leashAlong, _leashUp, _leashOut);
  _leashTurn.setFromRotationMatrix(_leashBasis);
  const centre = mid.addScaledVector(_leashUp, (top - LEASH_BELOW) / 2).addScaledVector(_leashOut, LEASH_THICKNESS / 2);
  return physics.addStatic(
    R.ColliderDesc.cuboid(length / 2 + LEASH_THICKNESS / 2, (top + LEASH_BELOW) / 2, LEASH_THICKNESS / 2)
      .setTranslation(centre.x, centre.y, centre.z)
      .setRotation(_leashTurn),
    PARK_EDGE_SOLID,
  );
}

/**
 * **The park's edge holds her in, however high she is**: a sheer, undrawn
 * face standing on the edge line all the way round, from under the ground to
 * well over the height she flies to, its inner face on the line.
 *
 * Not a new rule — the park has always had it: she can never be outside the
 * edge (`GARDEN_PLAY_BOUNDARY`, the leash `Collision.resolve` pulled her back
 * by, whatever her height). Made physical, because what the drawn wall alone
 * left open was measured (`scripts/physics/edge-walks.mts`, seed 5): the
 * entrance arch, 7 of 360 bearings, and 13 more where the railway fence beside
 * the wall is a stair onto its top (291-312°).
 *
 * The one place she may stand outside it is a floor built out over it, which
 * opens it and holds her in itself ({@link openParkEdge}): the Rail Race
 * station's platform, out to the ride's track.
 */
export function parkEdgeLeash(physics: Physics): void {
  const outline = PARK_BOUNDARY.outline();
  const pieces: LeashPiece[] = [];
  for (let i = 0; i < outline.length; i += 1) {
    const [ax, az] = outline[i]!;
    const [bx, bz] = outline[(i + 1) % outline.length]!;
    const collider = leashPiece(physics, ax, az, bx, bz, LEASH_HEIGHT);
    if (collider) pieces.push({ ax, az, bx, bz, collider });
  }
  leashes.set(physics, pieces);
}

/**
 * **Where a floor runs out over the park's edge**: a strip across the edge
 * line, and how high the leash still stands in it.
 */
export interface EdgeOpening {
  /** A point on the strip's middle line, in plan, near where it crosses the edge. */
  readonly x: number;
  readonly z: number;
  /** The unit direction across the strip, in plan. */
  readonly acrossX: number;
  readonly acrossZ: number;
  /** Half the strip's width, metres: the leash is opened across this, and stands full height beyond it. */
  readonly halfWidth: number;
  /** How far along the strip from (x, z) a stretch of the edge may be and still be opened, metres. */
  readonly reach: number;
  /**
   * The point the leash still stands up to, at a point of the edge line in the
   * strip: the floor's own slab there, so she can neither pass over the leash
   * nor under the floor.
   */
  readonly sillAt: (x: number, z: number) => Vector3;
}

/**
 * **Opens the park's edge where a floor runs out over it** — the stretches of
 * the leash across `opening` are taken out and stood again up to the floor's
 * slab only, and beyond the strip at their full height. Whoever opens it holds
 * her in on the floor outside with walls of their own, named
 * {@link PARK_EDGE_SOLID}. Returns how many stretches it opened.
 */
export function openParkEdge(physics: Physics, opening: EdgeOpening): number {
  const pieces = leashes.get(physics);
  if (!pieces) throw new Error('openParkEdge: this physics world has no park edge leash to open');
  const across = (x: number, z: number): number => (x - opening.x) * opening.acrossX + (z - opening.z) * opening.acrossZ;
  const along = (x: number, z: number): number => (x - opening.x) * opening.acrossZ - (z - opening.z) * opening.acrossX;
  const half = opening.halfWidth;
  const planet = new Vector3(0, -GROUND_SPHERE_RADIUS, 0);
  let opened = 0;
  for (let i = 0; i < pieces.length; i += 1) {
    const piece = pieces[i]!;
    const sa = across(piece.ax, piece.az);
    const sb = across(piece.bx, piece.bz);
    const midAlong = along((piece.ax + piece.bx) / 2, (piece.az + piece.bz) / 2);
    if (Math.abs(midAlong) > opening.reach) continue;
    if (Math.max(sa, sb) < -half || Math.min(sa, sb) > half) continue;
    physics.remove(piece.collider);
    opened += 1;
    // Cut at the strip's sides, where the piece crosses them.
    const at = (t: number): [number, number] => [piece.ax + (piece.bx - piece.ax) * t, piece.az + (piece.bz - piece.az) * t];
    const cuts = [0, 1];
    for (const side of [-half, half]) {
      const t = (side - sa) / (sb - sa);
      if (Number.isFinite(t) && t > 0 && t < 1) cuts.push(t);
    }
    cuts.sort((p, q) => p - q);
    const kept: LeashPiece[] = [];
    for (let k = 0; k + 1 < cuts.length; k += 1) {
      const [ax, az] = at(cuts[k]!);
      const [bx, bz] = at(cuts[k + 1]!);
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      let top = LEASH_HEIGHT;
      if (Math.abs(across(mx, mz)) < half) {
        // Up to the floor's slab, measured along up from the ground at the
        // stretch's middle, where `leashPiece` stands it.
        const ground = new Vector3(mx, terrainHeight(mx, mz), mz);
        top = opening.sillAt(mx, mz).distanceTo(planet) - ground.distanceTo(planet);
      }
      const collider = leashPiece(physics, ax, az, bx, bz, top);
      if (collider) kept.push({ ax, az, bx, bz, collider });
    }
    pieces.splice(i, 1, ...kept);
    i += kept.length - 1;
  }
  return opened;
}

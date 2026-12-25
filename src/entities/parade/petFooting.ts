/**
 * **Where a companion's feet can go**: the floor beside it, a straight walk, a
 * stroll across the ground — asked of the physics world for its own body, on
 * the plane square to its own up, never of a height on a map. The park is a
 * planet. One owner for getting out of her way and for wandering.
 */
import { Vector3 } from 'three';
import { clamp01 } from '../../core/mathUtils';
import { upFor } from '../../world/up';
import type { CrowdBody } from '../npc/crowdBody';

/** The most a spot to step aside to may be above or below its own feet, metres: the same floor, a slope, never a drop or a seat. */
export const ASIDE_STEP = 0.3;
/**
 * …but it may hop down this far: off another pet's back, where it has landed
 * or been shoved, or off a low seat. Every spot round a pet up there read as
 * "no floor", so it sat in her way for good (#1028; 25 Dec 2026: a snake 0.42 m
 * up in the hotel lobby stood in front of her for 8 s).
 */
const HOP_DOWN = 0.65;

const _asideUp = /* @__PURE__ */ new Vector3();
const _asideRise = /* @__PURE__ */ new Vector3();
const _from = /* @__PURE__ */ new Vector3();

/**
 * **Its own floor at `(x, z)`, a few strides from its feet**, or null: within
 * {@link ASIDE_STEP} above its feet along its own up and {@link HOP_DOWN} below,
 * so never off an edge or up onto the furniture.
 *
 * Asked from the plane through its feet square to its own up, not from its
 * feet's height: the park is a planet, and off its middle the ground leans
 * (21.5 degrees at (-67.7, 43.8), 80 m out), so a spot 1.3 m across a slope is 0.44 m above
 * or below its feet in plain `y` while lying on that plane to within a few
 * millimetres. Asked at its feet's `y` instead, every spot across a slope had
 * "no floor" — measured 21 Dec 2026 at (-67.7, 43.8) on seed 5: all four
 * spots of every pet refused, and each went into her backpack rather than
 * stepping aside.
 */
export function floorBeside(body: CrowdBody, x: number, z: number): { x: number; y: number; z: number } | null {
  const me = body.feet;
  const up = upFor(me.x, me.y, me.z, _asideUp);
  // On the plane through its feet: (spot − feet) · up = 0.
  const y = me.y - (up.x * (x - me.x) + up.z * (z - me.z)) / up.y;
  // The floor is the world's, not whoever stands there: a spot in her line is
  // spaced so its neighbours' bodies touch it, and a cast started inside one
  // finds "nothing" (whether anybody is in the way is asked separately).
  const feet = body.physics.floorBelow(body.shape, x + up.x * ASIDE_STEP, y + up.y * ASIDE_STEP, z + up.z * ASIDE_STEP, ASIDE_STEP + HOP_DOWN, {
    exclude: body.body.collider,
    people: false,
  });
  if (!feet) return null;
  const rise = _asideRise.set(feet.x, feet.y, feet.z).sub(me).dot(up);
  if (rise > ASIDE_STEP || rise < -HOP_DOWN) return null;
  return feet;
}

/**
 * **Can its body walk straight from its feet to `feet`**, over nothing taller
 * than a step: its own width swept a step up, clear of every solid. People do
 * not count (they move; the follow spring and the solid bodies settle that).
 */
export function walksStraight(body: CrowdBody, feet: { x: number; y: number; z: number }): boolean {
  const me = body.feet;
  const up = upFor(me.x, me.y, me.z, _asideUp);
  const radius = body.body.shape.radius;
  const lift = radius + ASIDE_STEP;
  return body.physics.sweepClear(
    radius,
    me.x + up.x * lift,
    me.y + up.y * lift,
    me.z + up.z * lift,
    feet.x + up.x * lift,
    feet.y + up.y * lift,
    feet.z + up.z * lift,
    { exclude: body.body.collider, people: false },
  );
}

/** How far apart a stroll looks for its floor, metres: about a stride. */
const STROLL_STEP = 0.7;

/**
 * **Can it stroll from its feet to `(x, z)` in a straight line?** Floor under
 * every stride of it within a step of the last (never off an edge, up onto a
 * bench or into the fountain), nothing solid across it, and none of it on
 * ground it must keep off (`keepOff`: the railway). Where its feet end up,
 * into `out`. People do not count: they move.
 */
export function strollsTo(body: CrowdBody, x: number, z: number, keepOff: ((x: number, y: number, z: number, radius: number) => boolean) | null, out: Vector3): boolean {
  const me = body.feet;
  const radius = body.body.shape.radius;
  const lift = radius + ASIDE_STEP;
  const strides = Math.max(1, Math.ceil(Math.hypot(x - me.x, z - me.z) / STROLL_STEP));
  const asking = { exclude: body.body.collider, people: false };
  _from.copy(me);
  for (let i = 1; i <= strides; i += 1) {
    const nx = me.x + ((x - me.x) * i) / strides;
    const nz = me.z + ((z - me.z) * i) / strides;
    const up = upFor(_from.x, _from.y, _from.z, _asideUp);
    // On the plane through the last stride square to its up, as `floorBeside`.
    const ny = _from.y - (up.x * (nx - _from.x) + up.z * (nz - _from.z)) / up.y;
    const floor = body.physics.floorBelow(body.shape, nx + up.x * ASIDE_STEP, ny + up.y * ASIDE_STEP, nz + up.z * ASIDE_STEP, ASIDE_STEP + (i === 1 ? HOP_DOWN : ASIDE_STEP), asking);
    if (!floor || keepOff?.(floor.x, floor.y, floor.z, radius)) return false;
    if (!body.physics.sweepClear(radius, _from.x + up.x * lift, _from.y + up.y * lift, _from.z + up.z * lift, floor.x + up.x * lift, floor.y + up.y * lift, floor.z + up.z * lift, asking)) return false;
    _from.set(floor.x, floor.y, floor.z);
  }
  out.copy(_from);
  return true;
}

/** The distance in plan from `(px, pz)` to the segment from `(ax, az)` to `(bx, bz)`. */
export function segmentDistance(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const length2 = dx * dx + dz * dz;
  const t = length2 < 1e-12 ? 0 : clamp01(((px - ax) * dx + (pz - az) * dz) / length2);
  return Math.hypot(ax + dx * t - px, az + dz * t - pz);
}

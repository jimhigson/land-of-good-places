import { Quaternion, Vector3, type Object3D } from 'three';
import { GROUND_SPHERE_RADIUS, TERRAIN_HEIGHT_SCALE } from '../core/constants';
import { bendOntoSphere, unwarpFromSphere, warpToSphere } from './geo/warp';

/**
 * The shape of the ground, as a pure function.
 *
 * Everything that needs to sit on the grass — the player's feet, tree trunks,
 * fence posts, path ribbons — calls {@link terrainHeight} rather than
 * ray-casting against the mesh. It is a handful of sine waves, so it is cheap
 * enough to call thousands of times per frame and, being deterministic, the
 * world looks identical on every reload.
 *
 * Amplitude is deliberately tiny: the design calls for a "big flat-ish garden",
 * and steep ground would fight the fixed isometric camera.
 */
export function terrainHeight(x: number, z: number): number {
  const base = groundWaves(x, z);

  // **The ground is a piece of a very large sphere (#511)** — tangent to
  // horizontal at the park's centre, curving away on every bearing.
  //
  // What was here before was a `smoothstep` rim: flat inside the boundary, then
  // a 17 m cliff just outside it, which put the park on a hilltop. Jim asked for
  // that to go — *"just not make the park on a hill. Let the land spread out in
  // all directions for a long way"* — and, when a flat apron was proposed as the
  // fix for the road-versus-ride contention outside the wall, ruled that out
  // too: *"there should be no 'flat ground' it is a sphere"*.
  //
  // **Why a sphere rather than simply deleting the rim.** The rim was not
  // decoration; it was the only thing letting any sky be seen at ground level,
  // because an orthographic camera pitched 38° never sees a horizon over a
  // plane — sky appears only where the ground *runs out*. Deleting it alone
  // gives a flat disc ending in a cut edge at eye level. A sphere restores a
  // real horizon instead of a cliff, and it is the shape a child would draw for
  // "the world". It only *reads* as a horizon under a perspective camera, which
  // is why #511's ground work and the projection change are one piece of work
  // and not two — see HANDOFF-no-hill-511.md.
  //
  // Exact spherical cap rather than the `d²/2R` paraboloid everyone writes: at
  // these distances they differ by centimetres, but the exact form cannot
  // quietly stop being a sphere far out, and one `sqrt` is nothing against the
  // three trigonometric calls above it.
  //
  // `Math.max(0, …)` guards the horizon itself: past `GROUND_SPHERE_RADIUS` the
  // cap has curved through vertical and there is no real square root. No ground
  // is authored within two orders of magnitude of that, but a NaN leaking into
  // `terrainHeight` would put every prop in the park at `NaN` height, and this
  // is one line.
  const distanceSquared = x * x + z * z;
  const rise = Math.sqrt(
    Math.max(0, GROUND_SPHERE_RADIUS * GROUND_SPHERE_RADIUS - distanceSquared),
  );
  const fall = GROUND_SPHERE_RADIUS - rise;

  // **The waves ride on the sphere's surface, not on a flat plane under it.**
  // Jim, 12 September 2026: *"that's fine, apply the sine waves on the surface
  // of the sphere."*
  //
  // What that means geometrically: the wave is a displacement of `base` metres
  // along the **local surface normal** — which on a sphere is the radial
  // direction, the same "up" the rest of the outdoor world now uses. Its
  // vertical component is therefore `base * cos(tilt)`, and `cos(tilt)` is
  // `rise / R`. At the park's centre that is 1 and nothing changes; out at the
  // road's reach the wave leans with the ground instead of standing stubbornly
  // vertical over it.
  //
  // This is not cosmetic. Stacked the old way, the wave's gradient and the
  // cap's gradient were both measured in the same vertical axis and simply
  // added — which is why the ground's worst measured slope ran two to three
  // points steeper than the cap alone. Displaced along the normal, the wave's
  // slope is the slope a child feels **relative to her own up**, and it no
  // longer inherits the cap's tilt. See HANDOFF-ground-gradient.md for the
  // before-measurements.
  return base * (rise / GROUND_SPHERE_RADIUS) - fall;
}

/**
 * The rolling sine waves, in metres of displacement **along the local surface
 * normal** — not in metres of world Y.
 *
 * Split out from {@link terrainHeight} so there is exactly one owner of the
 * wave field. `terrainHeight` leans it onto the sphere; anything that wants to
 * know how bumpy the ground is *in its own frame* (the gradient a child or the
 * cat bus feels, which is what `BUS_MAX_GRADE` is really about now) asks this
 * rather than differencing world heights and having the cap's tilt come back
 * in with the answer.
 */
/**
 * The sphere on its own — the ground with the rolling waves switched off.
 *
 * `terrainHeight` is this plus {@link groundWaves} leant onto it, and the split
 * matters to anything that **flies at a constant height**. A ride's rails are
 * not laid on the grass; they are held a fixed distance above the world, and
 * "the world" here is the sphere, not the bumps. A ring that followed
 * `terrainHeight` would ripple with every hummock under it; one held at a
 * constant world `y` — which is what the rail race did while the park was
 * nearly flat — varies its clearance by **11 m** round its own circumference
 * once the sphere is 400 m, because the boundary it follows runs anywhere from
 * 58 m to 110 m out. This is the middle answer, and the only one that means
 * "the same height above the world all the way round".
 */
export function capHeight(x: number, z: number): number {
  const distanceSquared = x * x + z * z;
  return (
    Math.sqrt(Math.max(0, GROUND_SPHERE_RADIUS * GROUND_SPHERE_RADIUS - distanceSquared)) -
    GROUND_SPHERE_RADIUS
  );
}

/**
 * **The planet's cap over a rectangle, as a triangle mesh** — every vertex at
 * {@link capHeight}, `pitch` metres apart, `margin` metres past each side.
 * The ground of a world that has no terrain yet: the park layout's probe
 * worlds, and a check that wants open ground with nothing on it. At 4 m the
 * cap is within 5 mm of its chords anywhere in the park.
 */
export function capMesh(
  extent: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number },
  pitch: number,
  margin: number,
): { readonly vertices: Float32Array; readonly indices: Uint32Array } {
  const fromX = extent.minX - margin;
  const fromZ = extent.minZ - margin;
  const across = Math.ceil((extent.maxX - extent.minX + 2 * margin) / pitch) + 1;
  const down = Math.ceil((extent.maxZ - extent.minZ + 2 * margin) / pitch) + 1;
  const vertices = new Float32Array(across * down * 3);
  for (let r = 0; r < down; r += 1) {
    for (let c = 0; c < across; c += 1) {
      const x = fromX + c * pitch;
      const z = fromZ + r * pitch;
      const at = (r * across + c) * 3;
      vertices[at] = x;
      vertices[at + 1] = capHeight(x, z);
      vertices[at + 2] = z;
    }
  }
  const indices = new Uint32Array((across - 1) * (down - 1) * 6);
  let k = 0;
  for (let r = 0; r + 1 < down; r += 1) {
    for (let c = 0; c + 1 < across; c += 1) {
      const a = r * across + c;
      const d = a + across;
      indices[k++] = a;
      indices[k++] = d;
      indices[k++] = a + 1;
      indices[k++] = a + 1;
      indices[k++] = d;
      indices[k++] = d + 1;
    }
  }
  return { vertices, indices };
}

export function groundWaves(x: number, z: number): number {
  const broad = Math.sin(x * 0.055) * Math.cos(z * 0.048) * 0.62;
  const medium = Math.sin(x * 0.108 + 1.7) * Math.sin(z * 0.094 - 0.6) * 0.3;
  const fine = Math.cos((x + z) * 0.031) * 0.34;
  return (broad + medium + fine) * TERRAIN_HEIGHT_SCALE;
}

/**
 * **"Up", outdoors: away from the centre of the ground sphere.**
 *
 * Jim, 12 September 2026: *"I want 'up' everywhere to mean away from the centre
 * of the sphere. Indoors can still use plain 'up'."*
 *
 * The cap is tangent to horizontal at the park's origin, so its centre sits at
 * `(0, -GROUND_SPHERE_RADIUS, 0)` and the local up at any world point is simply
 * the direction from there to the point. At the origin that is exactly `+Y`, so
 * nothing at the middle of the park moves; a hundred metres out it leans by
 * `asin(d / R)` — about 14° at the road's reach on a 400 m sphere.
 *
 * **Pass the real `y`.** It is small next to `R` and it is tempting to drop it,
 * but a child forty metres up a ferris wheel is forty metres further from the
 * centre than her feet are, and on a small sphere that is a measurable
 * difference in where "up" points. The cost is one add.
 *
 * **This is the outdoor answer only.** Interiors are disjoint spaces hundreds
 * of metres from the park's origin, where this formula would lean everything
 * wildly; they keep plain `+Y`. See {@link INDOOR_UP} and `world/spaces.ts`.
 */
export function upAt(x: number, y: number, z: number, target = new Vector3()): Vector3 {
  return target.set(x, y + GROUND_SPHERE_RADIUS, z).normalize();
}

/**
 * **How far the lawn round a point dips under, and rises over, that point's
 * own level**: along its up ({@link upAt}), on 48 bearings at every 0.1 m of
 * an annulus `from` to `to` metres out in the plane square to that up. Both
 * are metres and never negative.
 *
 * For a thing built square to the planet and sunk into the lawn — the ball
 * pit, whose floor must stay under the lawn round its wall and whose kerb must
 * stay over it (#906). The lawn round it rises and falls against its plane
 * with the ground's waves and with the planet's own curve, which alone drops
 * it `r² / 2R` (0.16 m eight metres out), so a wider pit sits on a deeper dish.
 */
export function lawnOffLevel(x: number, z: number, from: number, to: number): { readonly under: number; readonly over: number } {
  const y = terrainHeight(x, z);
  const up = upAt(x, y, z, _lawnUp);
  // Two directions across the up: world +X with its up part taken out, and up × that.
  const e1 = _lawnAcross.set(1, 0, 0).addScaledVector(up, -up.x).normalize();
  const e2x = up.y * e1.z - up.z * e1.y;
  const e2y = up.z * e1.x - up.x * e1.z;
  const e2z = up.x * e1.y - up.y * e1.x;
  let under = 0;
  let over = 0;
  for (let r = from; r <= to + 1e-9; r += 0.1) {
    for (let b = 0; b < 48; b += 1) {
      const a = (b / 48) * Math.PI * 2;
      const c = Math.cos(a) * r;
      const s = Math.sin(a) * r;
      const px = x + e1.x * c + e2x * s;
      const py = y + e1.y * c + e2y * s;
      const pz = z + e1.z * c + e2z * s;
      // Along the up from there to the lawn: the lawn is nearly square to it, so three steps land on it.
      let along = 0;
      for (let k = 0; k < 3; k += 1) {
        const qx = px + up.x * along;
        const qz = pz + up.z * along;
        along += (terrainHeight(qx, qz) - (py + up.y * along)) / up.y;
      }
      under = Math.max(under, -along);
      over = Math.max(over, along);
    }
  }
  return { under, over };
}
const _lawnUp = /* @__PURE__ */ new Vector3();
const _lawnAcross = /* @__PURE__ */ new Vector3();

/** Plain `+Y`, for interiors. A named constant so the choice is legible at the call site. */
export const INDOOR_UP = /* @__PURE__ */ new Vector3(0, 1, 0);

/**
 * Surface normal at a point, from finite differences.
 *
 * Still the *true* normal of the drawn ground, tilt and all — it is what a
 * shadow, a decal or a ramp wants. It is **not** the same thing as
 * {@link upAt}: this one includes the waves, that one is the sphere's own
 * radial. On a flat park they were the same vector, which is why a good deal
 * of code used them interchangeably.
 */
export function terrainNormal(x: number, z: number, target = new Vector3()): Vector3 {
  const e = 0.6;
  const dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return target.set(-dx, 2 * e, -dz).normalize();
}

/** Convenience: writes the ground position for an (x, z) into `target`. */
export function groundPoint(x: number, z: number, target = new Vector3()): Vector3 {
  return target.set(x, terrainHeight(x, z), z);
}

/**
 * **How far this world point is from the centre of the planet.**
 *
 * The cap is tangent to horizontal at the park's origin, so the centre sits at
 * `(0, -GROUND_SPHERE_RADIUS, 0)` — the same centre {@link upAt} measures its
 * direction from, and the same one this file's whole vocabulary is built on.
 *
 * On its own it is one `hypot`. What it is *for* is {@link altitudeAt}, and
 * that is the one to read the docblock of.
 */
export function planetRadiusAt(x: number, y: number, z: number): number {
  return Math.hypot(x, y + GROUND_SPHERE_RADIUS, z);
}

/** The same, for the ground in this column — {@link altitudeAt}'s datum. */
export function groundRadiusAt(x: number, z: number): number {
  return planetRadiusAt(x, terrainHeight(x, z), z);
}

/**
 * **How high this point actually is above the ground — measured from the centre
 * of the planet, not along world `+Y`.**
 *
 * Jim, 14 September 2026, on the arrival camera going through the grass:
 * *"EVERYWHERE that uses altitude now needs to use it relative from the centre
 * of the planet, not absolute, including cameras."* This is that quantity, and
 * it is the one owner of it.
 *
 * **What it replaces, and why the thing it replaces is now wrong.** The whole
 * park is written in the idiom `y - terrainHeight(x, z)` — "how far above the
 * grass is this". That was exactly right while the ground was flat, because
 * world `+Y` and the ground's own normal were the same direction. They are not
 * any more. At the park's reach — 157 m out on a {@link GROUND_SPHERE_RADIUS}
 * of 220 — the ground leans **44 degrees**, so a subtraction along `+Y`
 * over-reads a real clearance by a factor of `1 / cos(44°)` ≈ 1.39 and, worse,
 * compares a point against ground it is not actually over: step 6 m towards the
 * park's centre out there and the terrain climbs nearly 6 m, so "the highest
 * ground within a few metres" — a perfectly sensible question on a flat park —
 * answers with a number that has nothing to do with what is under you.
 *
 * That second failure is the arrival-camera bug in one sentence. Measured on
 * seed 428 before the fix: the door shot's focus was shoved **10 m** into the
 * air by ground it was nowhere near, and the eye still dipped **0.18 m below
 * the grass** at the worst frame — over-lifted and clipping at once, which is
 * the signature of a height measured in the wrong frame rather than a height
 * that is merely wrong.
 *
 * **Both terms are radii from the same centre**, so the tilt cancels exactly
 * and the answer is the clearance a child would feel under her feet. At the
 * park's origin it is identical to `y - terrainHeight(x, z)` to the last
 * decimal, which is why converting a call site can never make a centre-of-park
 * measurement worse.
 *
 * **Outdoors only.** Interiors are real coordinates hundreds of metres away
 * where this formula is meaningless — use plain `y - floorY` there, exactly as
 * `world/up.ts` keeps plain `+Y` for them. This file knows nothing about rooms;
 * ask `isOutdoors` first if the call site can be either.
 */
export function altitudeAt(x: number, y: number, z: number): number {
  return planetRadiusAt(x, y, z) - groundRadiusAt(x, z);
}

/**
 * **How far apart the ground in two columns is, in metres along the planet** —
 * the distance a child walks between them, and the distance in a thing's own
 * metres (a plot, a station, the castle: each is bent onto the planet about its
 * own origin, `geo/warp.ts`, so its metres run along the ground). The one owner
 * of "how far apart are these, really" for anything laid out by plan column.
 *
 * Never less than the plan `hypot` of the two columns, which is the ground seen
 * from straight above and foreshortens the radial part by the lean's cosine —
 * 6 % at 70 m out on the 198 m planet, 15 % at 110 m. So a plan reading is
 * always the short one: a "keep at least this far apart" rule checked in plan is
 * cautious, and a "be no further than this" rule checked in plan is not, which
 * is why the second kind must ask this. Measured on the sphere, not the waves
 * (a few centimetres).
 */
export function groundArc(ax: number, az: number, bx: number, bz: number): number {
  const r = GROUND_SPHERE_RADIUS;
  const ay = Math.sqrt(Math.max(0, r * r - ax * ax - az * az));
  const by = Math.sqrt(Math.max(0, r * r - bx * bx - bz * bz));
  const cx = ay * bz - az * by;
  const cy = az * bx - ax * bz;
  const cz = ax * by - ay * bx;
  return r * Math.atan2(Math.hypot(cx, cy, cz), ax * bx + ay * by + az * bz);
}

/**
 * **The world `y` in column `(x, z)` of the sphere `radius` from the planet's
 * centre** — for a height that belongs to something other than the ground under
 * this column: a rigid thing leaned on the sphere at its own centre (the
 * fountain's rim, a station's platform) holds one radius across its whole
 * footprint, whatever the terrain under each part of it does. `-Infinity` past
 * the horizon, where no column reaches that radius.
 */
export function yAtRadius(x: number, z: number, radius: number): number {
  const above = radius * radius - x * x - z * z;
  return above > 0 ? Math.sqrt(above) - GROUND_SPHERE_RADIUS : -Infinity;
}

/**
 * **The world `y` at which a point in this column stands `altitude` metres above
 * the ground** — the inverse of {@link altitudeAt} that keeps `(x, z)` fixed.
 *
 * The other inverse, {@link liftFromGround}, moves along the local up and so
 * slides `x` and `z` outwards by `altitude · sin(tilt)`. That is exactly right
 * for *placing* something — a prop lifted off the grass leans with the grass —
 * and exactly wrong for anything that has already decided which column it is in
 * and only wants its height back. The camera's follow is the latter: its `x` and
 * `z` are a damped chase of the player and must not be quietly dragged outwards
 * by a lift.
 *
 * `altitudeAt(x, yAtAltitude(x, z, a), z) === a` exactly, for any `a`, because
 * both sides are radii in the same column.
 *
 * The `max(0, …)` is the horizon guard {@link terrainHeight} carries for the
 * same reason: past the sphere's own radius there is no real square root, and a
 * `NaN` leaking into a camera position is how a frame ends up drawing nothing.
 */
export function yAtAltitude(x: number, z: number, altitude: number): number {
  const wanted = groundRadiusAt(x, z) + altitude;
  return Math.sqrt(Math.max(0, wanted * wanted - x * x - z * z)) - GROUND_SPHERE_RADIUS;
}

const _up = /* @__PURE__ */ new Vector3();

/**
 * **The world point `height` metres above the ground at `(x, z)`, measured
 * along the local up** — the inverse of {@link altitudeAt}, and the position
 * half of {@link placeOnSphere} without the rotation.
 *
 * Write `liftFromGround(x, z, 1.4, v)` wherever you would have written
 * `v.set(x, terrainHeight(x, z) + 1.4, z)`. The two agree exactly at the park's
 * centre and diverge with the lean; out at the boundary the old form puts the
 * point 1.4 m up a vertical that the ground no longer agrees with, which both
 * shortens its real clearance to `1.4 · cos(tilt)` and slides it sideways
 * relative to the thing it was supposed to be standing on.
 *
 * **The round trip is exact on the sphere and approximate on the waves**, and
 * the difference is worth knowing before you use it as an equality.
 * `planetRadiusAt(liftFromGround(x, z, h))` is exactly `groundRadiusAt(x, z) + h`
 * by construction — the lift runs along the radial, so the radii simply add.
 * But the lift also moves the point `h · sin(tilt)` sideways, and
 * {@link altitudeAt} takes its datum from the ground in the *new* column. The
 * cap contributes nothing to that (every column of a sphere has the same ground
 * radius), so the whole discrepancy is the **wave field's** change over that
 * sideways step: bounded by `groundWaves`'s own amplitude, a few centimetres at
 * the heights anything here is lifted to. `check:altitude-frame` asserts the
 * round trip against that bound rather than against zero, and prints the worst
 * it found, so the claim cannot quietly become untrue if the waves are retuned.
 */
export function liftFromGround(
  x: number,
  z: number,
  height: number,
  target = new Vector3(),
): Vector3 {
  const ground = terrainHeight(x, z);
  upAt(x, ground, z, _up);
  return target.set(x + _up.x * height, ground + _up.y * height, z + _up.z * height);
}

/**
 * The rotation that takes a thing built the old way — standing along `+Y` — and
 * stands it along the outdoor "up" at a world point instead.
 *
 * Use it as a **pre**-multiply, never a replacement: a prop's own yaw is still
 * a rotation about its own up axis, and `tilt * yaw` keeps that meaning while
 * `yaw * tilt` does not.
 *
 * ```ts
 * mesh.position.set(x, terrainHeight(x, z), z);
 * mesh.rotation.y = bearing;
 * standOnSphere(mesh);
 * ```
 */
export function tiltToSphere(
  x: number,
  y: number,
  z: number,
  target = new Quaternion(),
): Quaternion {
  return target.setFromUnitVectors(INDOOR_UP, upAt(x, y, z, _up));
}

const _tilt = /* @__PURE__ */ new Quaternion();

/**
 * Lean an already-positioned, already-yawed outdoor object onto the sphere.
 *
 * Reads the object's own `position`, so **set the position first**. It is the
 * one-line form of {@link tiltToSphere} and is what almost every call site
 * wants; reach for the quaternion directly only when you are composing a
 * transform by hand.
 *
 * **Build time only — once per object, never per frame.** It pre-multiplies,
 * and three.js writes the result straight back into `object.rotation`, so the
 * next `rotation.y = yaw` inherits this tilt as if it had been asked for and
 * leans again on top of it. `world/up.ts`'s `faceOnGround` is the per-frame
 * form; it takes the yaw and never reads what is already there.
 *
 * **And it bends what is under it onto the planet** (`geo/warp.ts`'s
 * `bendOntoSphere`): the one tilt is right for the object's own vertical, and
 * anything further than 2.10 m from it is warped so that every part stands on
 * its own local up and meets the ground there. Only what is already under the
 * object is bent, so assemble it first and stand it last.
 */
export function standOnSphere(object: Object3D): void {
  const { x, y, z } = object.position;
  object.quaternion.premultiply(tiltToSphere(x, y, z, _tilt));
  bendOntoSphere(object);
}

/**
 * **The one map from the flat frame everything in this park was authored in,
 * onto the sphere.**
 *
 * Nearly every prop here is placed as "an (x, z), and a height above the ground
 * at that (x, z)" — `position.set(x, terrainHeight(x, z) + 1.4, z)` is the
 * commonest line in the whole codebase. That description is still exactly what
 * the author meant; what has changed is that "above" now leans. This turns the
 * one into the other:
 *
 * - the foot stays put, on the ground, at the (x, z) it was given;
 * - the height is re-measured **along the local up** instead of along world Y,
 *   so the thing leans away from the park's centre;
 * - the yaw it was given is still a turn about its own up.
 *
 * **Why the foot and not the centre.** A tree's canopy and its trunk are
 * separate instances with separate world positions, and rotating each about its
 * own centre would pull the tree apart — the trunk would lean and the ball
 * would stay. Measuring both from the ground under them keeps the tree rigid,
 * because a rigid lean *is* what "same foot, height along the same up" means.
 *
 * Writes into `position` and `quaternion`; reads `flat` without touching it, so
 * it is safe to pass a stored authoring position and call this every rebuild.
 */
export function placeOnSphere(
  flat: { x: number; y: number; z: number },
  yaw: number,
  position: Vector3,
  quaternion: Quaternion,
): void {
  const ground = terrainHeight(flat.x, flat.z);
  upAt(flat.x, ground, flat.z, _up);
  const height = flat.y - ground;
  position.set(
    flat.x + _up.x * height,
    ground + _up.y * height,
    flat.z + _up.z * height,
  );
  quaternion
    .setFromAxisAngle(INDOOR_UP, yaw)
    .premultiply(_tilt.setFromUnitVectors(INDOOR_UP, _up));
}


/**
 * **The inverse of {@link placeOnSphere}: where a drawn point was authored.**
 *
 * `placeOnSphere` takes an `(x, z)` and a height above the ground there, and
 * leans the height along the local up. So a drawn point lies on the ray from the
 * planet's centre through its own foot, and the foot is where that ray meets the
 * ground. This finds the foot and hands back `(foot.x, ground + altitude,
 * foot.z)` — the flat-frame point every ride planner in this park solves in.
 *
 * It exists for measurement. A built mesh is drawn leant; the plan it was built
 * from is flat. Comparing the one against the other's `(x, z)` reads the lean
 * itself as an error — `height · sin(tilt)`, several metres at a ride's height
 * out at the boundary — and that one mix accounted for most of a day's red
 * procgen invariants. Unlean the drawn point, then compare like with like.
 *
 * Exact at convergence: `placeOnSphere(unplaceFromSphere(p))` returns `p`. The
 * foot is solved by the same fixed point `geo/ground.ts`'s `groundRadiusToward`
 * uses (only the waves move between steps, so it contracts fast).
 */
export function unplaceFromSphere(
  drawn: { readonly x: number; readonly y: number; readonly z: number },
  target = new Vector3(),
): Vector3 {
  const cy = drawn.y + GROUND_SPHERE_RADIUS;
  const radius = Math.hypot(drawn.x, cy, drawn.z);
  const dx = drawn.x / radius;
  const dz = drawn.z / radius;
  let ground = GROUND_SPHERE_RADIUS;
  for (let step = 0; step < 6; step += 1) {
    const x = dx * ground;
    const z = dz * ground;
    ground = Math.hypot(x, terrainHeight(x, z) + GROUND_SPHERE_RADIUS, z);
  }
  const footX = dx * ground;
  const footZ = dz * ground;
  return target.set(footX, terrainHeight(footX, footZ) + (radius - ground), footZ);
}

/**
 * **Where a thing stood on the sphere at its own origin draws a point authored
 * round that origin, and back** — the one map behind `standOnSphere` and
 * `standInPlot`: the whole thing leans to the local up at its origin, and every
 * vertex is bent about that origin onto the planet (`geo/warp.ts`'s
 * `warpToSphere`). So `drawn = origin + tilt · warp(flat − origin)`, the yaw
 * dropping out because the warp is symmetric about the origin's vertical.
 *
 * **Why it matters to anything measured in plan.** The park's flat frame puts a
 * point at the plan column it names (`placeOnSphere`), but a building authored
 * round its plot's centre is bent: its local metres run *along the sphere*,
 * which leans away under the plot, so a point 9 m out on the plot's downhill
 * side is drawn 9·cos(lean) out in plan — 0.3-0.4 m short at the bigger park's
 * 17-20 deg. Paving laid to a door's flat front stopped that much short of the
 * 1 m in under the drawn door (`drawnPavingReachesEveryDoor`, seeds 0, 4, 10 of
 * 20 Dec: castle, library, hotel). Ask here, and get the drawing.
 */
export class SphereFrame {
  private readonly origin: Vector3;
  private readonly tilt: Quaternion;
  private readonly untilt: Quaternion;
  private readonly scratch = new Vector3();
  private readonly ground = new Vector3();
  /** How far below the origin, in the thing's own up, its ground level is authored — 0 for a thing stood on its foot. */
  private readonly groundBelow: number;

  /**
   * For a thing whose origin is drawn at `(x, y, z)` — its foot, or its base
   * over it, in which case `groundBelow` is how far under the origin its own
   * ground level is authored (the castle's base stands on a plinth).
   */
  constructor(x: number, y: number, z: number, groundBelow = 0) {
    this.origin = new Vector3(x, y, z);
    this.tilt = tiltToSphere(x, y, z, new Quaternion());
    this.untilt = this.tilt.clone().invert();
    this.groundBelow = groundBelow;
  }

  /** A thing stood on its foot on the ground at plan column `(x, z)` — a plot, a booth, a station. */
  static onGround(x: number, z: number): SphereFrame {
    return new SphereFrame(x, terrainHeight(x, z), z);
  }

  /** Where the thing is stood: the origin's plan column. */
  get x(): number {
    return this.origin.x;
  }
  get z(): number {
    return this.origin.z;
  }

  /**
   * **Where the thing's own ground at offset `(dx, dz)` from its origin is
   * drawn** — a door's front, a doormat, a footprint's edge, given in the
   * thing's own metres (which run along the planet: `geo/warp.ts`), returned as
   * the drawn point, whose `x`/`z` are the plan column a path or a check asks.
   */
  groundAt(dx: number, dz: number, into: Vector3): Vector3 {
    this.drawn({ x: this.origin.x + dx, y: this.origin.y - this.groundBelow, z: this.origin.z + dz }, this.ground);
    // Down its own radial onto the ground as it is (the waves included): the
    // thing's level is a sphere through its origin, and the ground under that
    // point is along the local up from it, not along world y — so the column
    // returned is the one whose ground {@link offsetOf} maps straight back.
    const foot = unplaceFromSphere(this.ground, into);
    return foot.set(foot.x, terrainHeight(foot.x, foot.z), foot.z);
  }

  /**
   * **Where in the thing's own metres the ground drawn at plan column
   * `(x, z)` lies**: `into.x`/`into.z` are its offset from the origin, so any
   * footprint authored round the origin is asked of the drawing, not of the
   * plan; `into.y` is how far that ground stands over the thing's own ground
   * level (the planet's sag, and the waves). The exact inverse of
   * {@link groundAt} on the ground.
   */
  offsetOf(x: number, z: number, into: Vector3): Vector3 {
    this.flat(this.ground.set(x, terrainHeight(x, z), z), into);
    return into.set(into.x - this.origin.x, into.y - this.origin.y + this.groundBelow, into.z - this.origin.z);
  }

  /** Where a point authored in the flat placement is drawn. */
  drawn(flat: { readonly x: number; readonly y: number; readonly z: number }, into: Vector3): Vector3 {
    // flat-ok: an offset in the thing's own flat frame, which warpToSphere then bends onto the planet
    this.scratch.set(flat.x - this.origin.x, flat.y - this.origin.y, flat.z - this.origin.z);
    warpToSphere(this.scratch, into);
    return into.applyQuaternion(this.tilt).add(this.origin);
  }

  /** The flat placement's point that is drawn at `drawn` — the exact inverse of {@link drawn}. */
  flat(drawn: { readonly x: number; readonly y: number; readonly z: number }, into: Vector3): Vector3 {
    // flat-ok: the drawn offset from the origin, untilted and unwarped on the next line
    this.scratch.set(drawn.x - this.origin.x, drawn.y - this.origin.y, drawn.z - this.origin.z).applyQuaternion(this.untilt);
    return unwarpFromSphere(this.scratch, into).add(this.origin);
  }
}

const _frameTilt = /* @__PURE__ */ new Quaternion();
const _framePoint = /* @__PURE__ */ new Vector3();

/** Where a solid built into a leaned frame goes in the world — see {@link solidInFrame}. */
export interface FramedSolid {
  /** The world column its middle is drawn in. */
  readonly x: number;
  readonly z: number;
  /** Its top's world `y` in that column: where she lands on it. */
  readonly top: number;
}

/**
 * **Where a solid standing in a leaned frame really is: the column it is drawn
 * in, and its real top there.** The one owner of turning a rigid group's own
 * numbers into a collider, so a solid stands where its mesh does.
 *
 * The frame is any group stood on the sphere at its own ground point — an
 * anchor plot (`AnchorPlots`), the bus shelter — so its origin is the ground at
 * `(frameX, frameZ)` and its `+Y` the local up there ({@link standOnSphere}).
 * Colliders in such frames have always been registered at `frame + local`,
 * which is where the mesh would be if the frame did not lean — and it does, by
 * the sphere's tilt there. Measured on seed 5: a point 10 m from a plot's
 * centre is drawn **0.64 m** from `frame + local` at the dodgems, 0.70 m at the
 * ferris wheel, 0.71 m at the water fight. Once a solid's top is somewhere she
 * can land, that is the difference between standing on a rail and standing on
 * the air beside it — so the footprint goes in the column the solid's middle
 * (half-way up it) is drawn in.
 *
 * The top is the drawn top's own radius from the planet's centre,
 * `hypot(R + top, localX, localZ)` with `R` the frame's ground radius — exact,
 * because the frame is rigid — read back as a world `y` in that column.
 *
 * `x`, `z` are the `frame + local` position such a group already computes;
 * `base` and `top` are heights in the frame's own up.
 */
export function solidInFrame(
  frameX: number,
  frameZ: number,
  x: number,
  z: number,
  base: number,
  top: number,
): FramedSolid {
  const ground = terrainHeight(frameX, frameZ);
  const localX = x - frameX;
  const localZ = z - frameZ;
  tiltToSphere(frameX, ground, frameZ, _frameTilt);
  _framePoint.set(localX, (base + top) / 2, localZ).applyQuaternion(_frameTilt);
  const worldX = frameX + _framePoint.x;
  const worldZ = frameZ + _framePoint.z;
  const radius = Math.hypot(groundRadiusAt(frameX, frameZ) + top, localX, localZ);
  return { x: worldX, z: worldZ, top: yAtRadius(worldX, worldZ, radius) };
}

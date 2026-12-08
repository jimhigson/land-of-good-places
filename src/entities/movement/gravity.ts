import { Vector3 } from 'three';
import { planetRadiusAt, yAtRadius } from '../../world/terrain';
import { upFor } from '../../world/up';

/**
 * **How a mover leaves the ground and comes back to it, and how a step over the
 * real ground becomes a step on the chart — for every NPC (`NpcCharacter`).**
 *
 * Not hers any more (#891): she stands on her body (`physics/CharacterBody`),
 * whose controller lays her walk on the ground and integrates her jump along
 * her own up, so nothing here moves her. It stays, whole, while the crowd
 * walks on the old engine; it goes when they move onto bodies (phase 2), and
 * where the text below says "she" or "her", read the NPC it now serves.
 *
 * Re-ported from #621 onto the park as it stands after #643, #826 and #834.
 *
 * ## The two things a sphere changes about a jump
 *
 * On a flat park a hop is `position.y += verticalVelocity * dt`, and both of
 * the quantities in it mean what they say. On a ball neither does.
 *
 * 1. **Her height above the ground is not a `y` difference.** At the park's
 *    reach the ground leans 45 degrees, so a metre of world `+Y` between her
 *    feet and the grass is `cos θ` = 0.70 m of the height a child would feel.
 *    Run the jump in `y` and the apex shrinks with every metre she walks
 *    outward: 30 % of her hop spent on being far from the middle of the park.
 *    {@link altitudeAbove} is the honest quantity: a difference of two radii
 *    from the planet's centre, so the sphere's own fall cancels exactly.
 *
 * 2. **A jump is not vertical. It is radial**, and the two are the same thing
 *    only at the park's origin. She pushes off along the ground's own up, which
 *    out in the park leans outwards, so the hop carries her `apex · sin θ`
 *    across the ground and brings her back. Moved in `y` alone she lurches that
 *    far towards the middle of the park in her own frame, every hop — and a
 *    solid drawn leaning with the planet (#832) meets her side as she falls
 *    straight down past it, and shoves her off it.
 *
 * ## How the hop is integrated, and why in these pieces
 *
 * A frame of flight moves her `d = verticalVelocity · dt` along the local up.
 * It is applied as two moves, in this order, and the order is the point:
 *
 * 1. **Up, in her own column** — {@link riseInColumn}: the `y` that puts her
 *    `d` further from the planet's centre without moving `x` or `z`, with her
 *    head stopped at an underside as it always was (`riseUnder`).
 * 2. **Then sideways, through the frame's one collision step** —
 *    {@link flightSideways}: `up.xz` times the radius the rise actually
 *    travelled, added to the walk's own step in its one `resolveMovement`
 *    call. Nothing moves a mover in `x` or `z` except that solver, and a frame
 *    gets one bounded call of it (#820's carry guard). In the air her height
 *    rides that step at its distance from the planet's centre
 *    (`carryReference`, #643), so the sideways half restores the bearing of the
 *    column she rose in and changes nothing else; and the same call is handed
 *    the rise as `deltaY` (#834), so a solid drawn leaning with the planet has
 *    its section swept past her in the same pieces she moves sideways in. For
 *    a solid whose up is the planet's the two cancel, and nothing is pushed.
 *
 * So a frame already in the air does its vertical work *before* its collision
 * step, and everything the frame asks afterwards — a crack floor, the landing,
 * the fall test, the drawn pose — sees her on the radial line. Two moments
 * hold their sideways half for the *next* frame's step instead: the frame she
 * leaves the ground, which rises after its step exactly as it always did (so
 * a jump takes off on the frame it is pressed), and a landing on a surface
 * higher than the one the fall was stopped at, whose clamp back up onto it
 * gives back the overshoot's sideways part. Any other fall never overshoots at
 * all: {@link fallStoppedAt} stops it at the surface, along the up.
 *
 * Unblocked, the two land exactly on `position + up · d`. The rise is **not**
 * `up.y · d`: the carry over the sideways move lowers her `y` by
 * `d · sin²θ / cos θ`, and `up.y · d` after it would gain only `d · cos²θ` of
 * radius — half the hop at the rim.
 *
 * **Never a position re-derived from an altitude.** `position = foot + up ·
 * altitude` was tried on `eng/radial-collide` and is a runaway: lateral
 * position becomes a function of altitude, so a surface dropping away
 * teleports the mover sideways, which raises the altitude further
 * (`check:deck-fallthrough`: 401 of 1280 runs lost the surface). Here the
 * sideways half is an integrated impulse and the radius is integrated too;
 * altitude is only ever *read*. There is no path from altitude to `x` or `z`.
 *
 * ## Indoors, and the flat simulation
 *
 * Interiors are real coordinates hundreds of metres from the origin, where the
 * sphere's up leans 56 degrees. Every function here asks an {@link UpField},
 * by default `upFor`, which hands back plain `+Y` in any room; `playerSim.mts`'s
 * flat world (no ground sampler, no planet) passes {@link FLAT_UP}. With `+Y`
 * every function collapses to exactly the flat arithmetic it replaces, to the
 * last decimal, which is why an interior can never change an answer.
 */

/** Which way is up at a point, written into `target`. */
export type UpField = (x: number, y: number, z: number, target: Vector3) => Vector3;

/** Plain `+Y` everywhere: a world with no planet (`playerSim.mts` given no ground). */
export const FLAT_UP: UpField = (_x, _y, _z, target) => target.set(0, 1, 0); // flat-ok: the flat world has no planet; this is its whole up

const _up = /* @__PURE__ */ new Vector3();

/** True when `up` (as written by an {@link UpField}) is plain `+Y`: indoors, the flat world, or the origin. */
function isPlumb(up: Vector3): boolean {
  return up.x === 0 && up.z === 0;
}

/**
 * **How high she is above the surface under her**, in the metres a child would
 * feel — never a `y` difference.
 *
 * Outdoors the difference of two radii from the planet's centre: her own, and
 * that of `groundY` in her column. Indoors, and in the flat world, `y -
 * groundY`, because there that *is* the clearance.
 *
 * `groundY` is the world height of the surface she stands on or falls towards,
 * in her own column: whatever her sampler said, terrain or deck or a solid's
 * top.
 */
export function altitudeAbove(x: number, y: number, z: number, groundY: number, up: UpField = upFor): number {
  if (isPlumb(up(x, y, z, _up))) return y - groundY;
  return planetRadiusAt(x, y, z) - planetRadiusAt(x, groundY, z);
}

/**
 * **The change of world `y` that takes a point `metres` further from the
 * planet's centre without leaving its column** — the vertical half of a
 * frame's flight; {@link flightSideways} is the other.
 *
 * Indoors and in the flat world it is `metres`. Outdoors it is `d / cos θ` to
 * first order: a column is not the radial, and rising along it at the rim buys
 * radius at `cos θ` per metre. At the origin the two agree.
 *
 * Past the horizon, where no column reaches the asked radius, it falls back to
 * `metres` rather than return a non-number.
 */
export function riseInColumn(x: number, y: number, z: number, metres: number, up: UpField = upFor): number {
  if (metres === 0 || isPlumb(up(x, y, z, _up))) return metres;
  const to = yAtRadius(x, z, planetRadiusAt(x, y, z) + metres);
  return Number.isFinite(to) ? to - y : metres;
}

/**
 * How far past the surface a fall stopped by {@link fallStoppedAt} still goes:
 * a hair, so the landing's own test (`y <= groundY`) sees her on it.
 */
export const LANDING_OVERSHOOT = 1e-6;

/**
 * **A frame's travel along the up, its fall stopped at the surface it is
 * falling to** — `metres` itself when rising, or when that surface is further
 * down than the frame falls.
 *
 * The landing used to let the last part-frame of a fall overshoot the surface
 * and clamp her back up her *column*, its sideways half given back on the
 * next step. A column is not the radial, so for that one frame she stood
 * `overshoot · tan θ` off her radial line, and beside a solid drawn leaning
 * with the planet (#832) that is inside it: 0.1475 m into a downhill face at
 * the rim at `MAX_FRAME_DELTA` (12 fps), 0.0618 m at 30 fps, both past
 * `WEDGE_DEPTH` (`test/collision/radialFallBesideLean.test.ts`). Stopped here,
 * the fall reaches the surface along the up and there is no overshoot to put
 * right.
 *
 * **The surface is the lower of two**: `groundHere`, under her as the frame
 * begins (the last frame's answer), and `groundAhead`, under where this
 * frame's step is taking her ({@link aheadOf}, asked with the mover's own
 * sampler). Stopped at `groundHere` alone, a hop that came down while she
 * walked downhill was held each frame at the height of the ground she had
 * just left and never landed: `check:exits` caught the hover rescue lifting
 * her out of that glide four times on ordinary walks. Stopped at
 * `groundAhead` alone, a step a wall blocks would hold her at the height of
 * whatever it was taking her onto. The lower of the two is never above where
 * the step leaves her, on any slope, so she always comes down to it.
 *
 * **Both are heights in her own column.** The mover hands `groundAhead` back
 * carried from the column it was sampled in to hers, at the same distance
 * from the planet's centre (`carryReference`). Compared in world `y` across
 * the two columns, the same radial ground one step further out read
 * `s · tan θ` lower, so a hop landing while she ran outward was not stopped
 * at it, overshot, and was clamped back up her column: 0.0261, 0.0523 and
 * 0.1075 m inside her radial line at 60, 30 and 12 fps, sprinting 26° out.
 *
 * Where she then lands is still the landing's to judge, after the step, from
 * the surface under where the step put her: a surface higher there stands
 * her on it as it always did.
 */
export function fallStoppedAt(x: number, y: number, z: number, metres: number, groundHere: number, groundAhead: number, up: UpField = upFor): number {
  if (metres >= 0) return metres;
  return Math.max(metres, -(Math.max(0, altitudeAbove(x, y, z, Math.min(groundHere, groundAhead), up)) + LANDING_OVERSHOOT));
}

/**
 * **Has the frame's fall put her down on `groundY`?** At or under it, as
 * always — or over it by no more than `unspent`, the part of the fall the
 * frame asked for that {@link fallStoppedAt} held back.
 *
 * A fall stopped a hair past the surface it is falling to can still end the
 * frame a little over the surface under where the step put her. The surface
 * ahead is asked where the step would take her on the **whole** fall she was
 * asked to make ({@link aheadOf}). But off the origin, a fall along her up
 * also moves her in towards the middle of the park, so the part of the fall
 * held back is sideways travel she never makes, and the step ends that much
 * further out than the place that was asked. Over ground falling away
 * outward, she is then over lower ground than the ground her fall was
 * stopped at. A push back off a wall moves her too.
 *
 * Asked `y <= groundY` alone, she then hangs there in the air, frame after
 * frame, her speed growing and never spent:
 * - Walking off a gradient-1 ramp 35 m out at 12 fps, the frame her fall is
 *   stopped holds back 0.350 m. She ends 0.048 m further out than the place
 *   asked, and 0.048 m over the ramp.
 * - From there she never lands for the rest of the ramp
 *   (`hopDownhill.test.ts`, `check:deck-fallthrough`).
 * - Before the ground ahead was asked in her own column (#842), the same
 *   hang showed over a flat station platform as she walked inward. It was
 *   2 mm, and `check:exits` saw the hover rescue fire three times.
 *
 * Within the fall she was asked to make, the ground is one she reaches this
 * frame.
 */
export function landsOn(x: number, y: number, z: number, groundY: number, unspent: number, up: UpField = upFor): boolean {
  return y <= groundY || altitudeAbove(x, y, z, groundY, up) <= unspent;
}

/**
 * **Where this frame's step will carry her, before it runs** — unblocked, it
 * ends exactly here: her walk (`walk`, already in chart metres, from
 * {@link chartStep}), what the step carries that is not walking (`held`), and
 * the sideways half of the `metres` of flight she is asked to travel
 * ({@link flightSideways}). For asking the ground there, the other half of
 * {@link fallStoppedAt}'s surface. `y` of the result is hers.
 */
export function aheadOf(x: number, y: number, z: number, walk: Vector3, held: Vector3, metres: number, target: Vector3, up: UpField = upFor): Vector3 {
  flightSideways(x, y, z, y + riseInColumn(x, y, z, metres, up), metres, target, up);
  return target.set(x + walk.x + held.x + target.x, y, z + walk.z + held.z + target.z);
}

/**
 * **The sideways half of a frame's flight**, for a collision step to carry:
 * `up.xz` at her column, before the frame's vertical work, times the radius
 * that work actually travelled ({@link radialTravel}).
 *
 * `yBefore` and `yAfter` are her heights in column `(x, z)` either side of the
 * vertical work being measured; `intended` is what she was asked to travel.
 * The travel is measured, then held between 0 and `intended`:
 *
 * - **Measured, because a ceiling stops a rising head**, and a head that rose
 *   less went sideways less.
 * - **Held to `intended`, because a landing may put her *up* onto a top**
 *   (`crackFloor`, `liftOutOfSqueeze`). That stands her on it in her column,
 *   as it always has: placing, not flight, with no sideways half.
 *
 * A landing asks this too, for what to give back: from her height before the
 * clamp to the surface, with `intended` the negative of what the frame's rise
 * travelled. A fall that meets a surface the frame did not begin over (a top
 * it came down onto across the step) overshoots it, and its sideways half has
 * already been carried; #621 measured 0.0319 m of outward drift per hop at the
 * rim without the give-back, growing with radius, when every landing
 * overshot.
 *
 * `y` of the result is always 0. Indoors, in the flat world and at the origin
 * the result is zero and nothing moves.
 */
export function flightSideways(
  x: number,
  yBefore: number,
  z: number,
  yAfter: number,
  intended: number,
  target: Vector3,
  up: UpField = upFor,
): Vector3 {
  up(x, yBefore, z, _up);
  if (isPlumb(_up)) return target.set(0, 0, 0);
  const travel = radialTravel(x, yBefore, z, yAfter, intended, up);
  return target.set(_up.x * travel, 0, _up.z * travel);
}

/**
 * **How far along the up a frame's vertical work carried her**, held between
 * 0 and `intended` — {@link flightSideways}'s measure, for a caller that must
 * remember it (the landing gives back what the frame's sideways half took, and
 * no more). A radius difference outdoors, a `y` difference indoors and flat.
 */
export function radialTravel(x: number, yBefore: number, z: number, yAfter: number, intended: number, up: UpField = upFor): number {
  const travelled = isPlumb(up(x, yBefore, z, _up)) ? yAfter - yBefore : planetRadiusAt(x, yAfter, z) - planetRadiusAt(x, yBefore, z);
  return Math.min(Math.max(travelled, Math.min(0, intended)), Math.max(0, intended));
}

/**
 * **A step over the real ground, in the chart metres `CollisionWorld` takes.**
 *
 * Every speed in this game is metres per second of ground a child covers.
 * `CollisionWorld.resolveMovement` takes **chart** metres — deliberately: it
 * is a chart-space solver end to end, and its anti-tunnelling guarantee is a
 * statement about chart distance against chart-registered bands. On a flat
 * park the two were the same number; on a ball they are not, and nothing
 * converted between them, so a child walked outward near the rim about 1.5x
 * the speed she walked sideways.
 *
 * > **chart delta = real arc × cos θ**, radially; tangentially, the same.
 *
 * On the cap a surface point's chart coordinate is `R sin θ` and its arc from
 * the pole `R θ`, so `d(chart)/d(arc) = cos θ`. Tangentially the chart is
 * undistorted. The radial direction is the horizontal part of the local up, so
 * indoors (plain `+Y`) the step comes back unchanged.
 *
 * **The step keeps the bearing she was told, and only its length changes.**
 * A plan direction `u` (radial part `a`, tangential `b`, `a² + b² = 1`) covers
 * `√(b² + (a / cos θ)²)` metres of real ground per chart metre, so the chart
 * step is the real step over that. The direction is the stick's, in the
 * camera's own ground axes (GAME_DESIGN.md's CONTROL RULE: press a way, go that
 * way). Squeezing the radial component alone gave the same length but turned
 * the step towards the tangent: by `0.4°` at 39 m out, and by up to about 4°
 * at the rim on a diagonal. That turn also took her off the straight line
 * every face is judged along (`CollisionWorld.faceMeetAhead`, `hopsOver`). A
 * child pressing straight at a garden wall 0.59 m high met it 6 mm to one
 * side, where it stood 0.1 mm higher, and was hopped over a step
 * (`check:solids`' clause 9, seeds 3 and 8). Purely radial and purely
 * tangential steps come out the same either way.
 *
 * **For a step along the ground only.** A hop's sideways half is a
 * displacement, not an arc, and must not go through this.
 */
export function chartStep(x: number, y: number, z: number, dx: number, dz: number, target: Vector3, up: UpField = upFor): Vector3 {
  return scaleRadial(x, y, z, dx, dz, target, true, up);
}

/**
 * **The inverse of {@link chartStep}: how much real ground a resolved chart
 * step carried her over.**
 *
 * Not optional tidiness. `Player.update` and `NpcCharacter.move` read their
 * velocity back off the resolved position ("trust the resolved position over
 * the intended one"), and that velocity is a **real** speed `chartStep` will
 * compress again next frame. Read a chart delta back as a real velocity and
 * her speed decays by `cos θ` a frame: #621's mutation took the covered/asked
 * ratio at the rim to 0.3366 — a child crawling, which reads as the walk
 * sticking rather than as a units bug.
 */
export function realStep(x: number, y: number, z: number, dx: number, dz: number, target: Vector3, up: UpField = upFor): Vector3 {
  return scaleRadial(x, y, z, dx, dz, target, false, up);
}

/** The shared body of {@link chartStep} and {@link realStep}; `compress` picks the direction. */
function scaleRadial(
  x: number,
  y: number,
  z: number,
  dx: number,
  dz: number,
  target: Vector3,
  compress: boolean,
  up: UpField,
): Vector3 {
  up(x, y, z, _up);
  const horizontal = Math.hypot(_up.x, _up.z);
  const length = Math.hypot(dx, dz);
  // No lean — the exact origin, indoors, the flat world: the chart is the
  // ground. Returning early rather than dividing by a vanishing `horizontal`
  // is the difference between "no correction" and every component NaN; and a
  // step of no length has no bearing to keep.
  if (horizontal < 1e-9 || _up.y <= 1e-6 || length < 1e-12) return target.set(dx, 0, dz); // flat-ok: a component of the local up (its horizon guard), not a height
  // The bearing's radial and tangential parts, as fractions of the step.
  const out = (dx * _up.x + dz * _up.z) / (horizontal * length);
  const across = (dx * _up.z - dz * _up.x) / (horizontal * length);
  // Real metres per chart metre along this bearing: `cos θ` is `_up.y`.
  const stretch = Math.sqrt(across * across + (out * out) / (_up.y * _up.y)); // flat-ok: a component of the local up (cos θ), not a height
  const scale = compress ? 1 / stretch : stretch;
  return target.set(dx * scale, 0, dz * scale);
}

import type { GroundSampler } from '../entities/Player';
import type { RouteConnector } from './NavGrid';
import type { Asking, BodyShape, Physics } from '../physics/Physics';
import { BUILDING_STEP_UP } from '../core/constants';
import { upFor } from './up';
import { Vector3 } from 'three';

/**
 * **Where she may be put down — the one owner, for every way the game places
 * her.**
 *
 * Jim, 17 October 2026: *"at leaving breakfast on the ground floor of the hotel,
 * it is possible to get soft-locked so that the player is stuck between the
 * breakfast table and the wall"* — and then, of the fix: *"in general, when we
 * choose a point to put the player down, we need to check the reachability of
 * the location, not make it breakfast-specific."*
 *
 * So no caller puts her down itself. **`Player` does, inside the three ways she
 * is ever placed** — `endRide` (every ride, seat, nap, set piece and cinematic
 * gives her back through it, and must say where), and `teleportTo` /
 * `teleport` (every change of space, every deep link, a restored save, the
 * "Next day" bed) whenever they leave her on her own feet. Nothing else in the
 * game writes her position (`check:exits` proves it, by reading the source).
 *
 * ## The rule
 *
 * The way most games find a spot to put a character down: **drop her body onto
 * the floor there, and see whether it fits.** A spot is somewhere she may be
 * put down when
 *
 * 1. **there is a floor under it, the one the exit names** — her body,
 *    dropped from a step above the exit, lands within a step of it (a ride
 *    that hands her back moving may let her go higher: {@link FLING_MAX_LIFT});
 *    a solid's top is a floor like any other, so a crate she stood on when the
 *    game was saved is where she wakes; and
 * 2. **her body fits there** — standing on that floor, it is clear of
 *    everything solid by most of the character controller's skin
 *    (`Physics.standsClear`); and
 * 3. **she can walk away from it** — her body, stepped across the floor a
 *    {@link RING_STEP} at a time, up a step or down any drop, gets
 *    {@link WALK_AWAY} m from it ({@link walksAway}). A body that fits is
 *    inside nothing, but it can be inside a pocket: the ring search passes
 *    through walls, and found room inside a booth between its back wall and
 *    counter and in crevices of the hotel's and the Reptile House's own
 *    triangles, where she could walk no more than 1.4 m (check:exits, #895);
 *    and
 * 4. **it is not inside a hollow drawn solid** — a body that fits and can
 *    walk away can still be standing inside a shell: the hotel's crystal
 *    spires and the Reptile House's head are surfaces round a hollow, the
 *    ring search passes through them, and nothing pushes a body out of a
 *    mesh it is inside. On #906's park 5 the rule found room inside both: in
 *    a spire she walked 1.50 m, in the head 0.11 m, and either way never got
 *    out (check:exits' off-the-lattice sweep). A point inside a closed
 *    surface is the one every ray from it leaves an odd number of times
 *    (`Physics.shellRound`), and the rule asks that of her middle.
 *
 * The spot asked for is tried first, and **handed back unchanged when it
 * fits** — every exit and arrival that was already sound puts her exactly where
 * it always did. Otherwise rings of {@link RING_STEP} around it, out to
 * {@link SEARCH_REACH}, nearest first, and the first spot that fits
 * (`Physics.standingSpot`) and that she can walk away from.
 *
 * ## Reachability
 *
 * Her body steps up anything knee-high and jumps 1.28 m, so the strip behind
 * the café's tables that started this is no longer a pocket: she climbs a
 * chair onto a table and over. What a put-down must never do is leave her
 * inside something, and a body that fits is inside nothing. `check:exits`
 * drives her body out of every put-down it makes, walking and jumping, and
 * fails on one she cannot leave.
 */

/**
 * **Where a ride, a seat or a set piece means to hand her back** — its
 * designated exit, world metres. Every `Player.endRide` takes one.
 */
export interface RideExit {
  readonly x: number;
  readonly z: number;
  /**
   * The floor she gets off onto, world Y — the floor, never the seat. For a ride
   * that hands her back moving (`velocity`), the height she is let go at, which
   * may stand a little above that floor (the slide's drop into the balls).
   */
  readonly y: number;
  /** Which way she faces once down, radians as `Player.facing`. Omitted: as she is. */
  readonly facing?: number;
  /** Handed back moving — the slide's delivery into the balls, the tortoise's hop off. */
  readonly velocity?: { readonly x: number; readonly y: number; readonly z: number };
}

/** Where {@link putDown} put her. */
export interface PutDown {
  readonly x: number;
  readonly z: number;
  /** The height to let her go at: her feet on the floor there, plus whatever lift a moving exit asked for. */
  readonly y: number;
  /** Her feet on the floor there — where she stands once she lands. */
  readonly floor: number;
  /** How far the rule moved her from the exit she was given, across the ground, metres; 0 when it fitted. */
  readonly moved: number;
  /** False when nothing within reach fitted that she can walk away from — she is put at the exit regardless, loudly. */
  readonly found: boolean;
}

/** How far from its exit the rule may move her, metres. */
export const SEARCH_REACH = 4;

/** Ring spacing of the search, metres — fine enough to find a gap beside a chair. */
const RING_STEP = 0.25;

/**
 * **Where in its square {@link walksAway} looks when the square's own point
 * does not fit**: a 4 by 4 grid across the square, nearest its point first.
 * A strip her middle can walk may be narrower than the walk's lattice and
 * run across it — between a Reptile House enclosure and its kerb, her body
 * walks in and out, and a walk asked only at the lattice's points got 0.56 m
 * (check:exits' router agreement, once the route lattice found the strip).
 * The squares a strip crosses are neighbours, so a walk that looks anywhere
 * in each follows it; two spots her body fits at, in neighbouring squares,
 * are too close together for a wall between them that she would not touch at
 * one of them.
 */
const IN_SQUARE: readonly (readonly [number, number])[] = [-3, -1, 1, 3]
  .flatMap((i) => [-3, -1, 1, 3].map((j) => [(i / 8) * RING_STEP, (j / 8) * RING_STEP] as const))
  .sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));

/**
 * How far above its floor a ride that hands her back **moving** may let her
 * go, metres: the slide's `LANDING_DROP` (0.85 m) over the balls, and the pit's
 * floor half a metre under them, is the tallest. An exit standing still names
 * its floor to within a step.
 */
const FLING_MAX_LIFT = 2;

/** A put-down this close to the spot asked, across the ground, is that spot: rounding, metres. */
const SAME_SPOT = 0.001;

/** Overlap that still counts as clear: float noise, a body resting in exact contact. */
export const CLEAR_TOLERANCE = 1e-3;

/** How far she must be able to walk from anywhere she is put down, metres (`check:exits` holds her body to it). */
export const WALK_AWAY = 1.5;

/** The deepest drop {@link walksAway} steps down, metres: off a crate, a ledge, a counter. */
const WALK_AWAY_DROP = 6;

const _up = /* @__PURE__ */ new Vector3();

/**
 * **The one rule** — see this file's header. `body` is the size of who is put
 * down (`Player`'s `PLAYER_PUT_DOWN`), and `asking` leaves her own body out of
 * its own way (`Player` passes its collider). `searchReach` is how far from the exit
 * the rings go: {@link SEARCH_REACH} for every exit, wider only for a restored
 * save whose spot the new build's geometry has buried (`Game.restorePlace`).
 */
export function putDown(physics: Physics, exit: RideExit, body: BodyShape, asking: Asking = {}, searchReach = SEARCH_REACH): PutDown {
  const step = BUILDING_STEP_UP;
  const reach = exit.velocity ? FLING_MAX_LIFT : step;
  const shape = { radius: body.radius, height: body.height };
  // The floor the exit names: her body dropped onto it from a step above,
  // along up. Out on the planet up leans (16° at the Library's doormat on seed
  // 5): a step above along the world's y is 0.17 m to one side of the exit
  // there, and that floor's height, asked for back at the exit, put her 1.7 cm
  // across the ground from where she was asked to stand (#891).
  upFor(exit.x, exit.y, exit.z, _up);
  const under = physics.floorBelow(shape, exit.x + _up.x * step, exit.y + _up.y * step, exit.z + _up.z * step, step + reach, asking);
  const at = under ?? exit;
  const floor = at.y;
  // Let go above it only when handed back moving: a put-down standing still is
  // a placing, not a drop.
  // flat-ok: the drop's offset in y, added back to the spot's y below: the same pair of columns, in the same units
  const lift = exit.velocity ? Math.max(0, exit.y - floor) : 0;
  const spot = physics.standingSpot(shape, at.x, at.y, at.z, searchReach, asking, RING_STEP, (fits) => !inAShell(physics, shape, fits) && walksAway(physics, shape, fits, asking));
  if (spot) return { x: spot.x, z: spot.z, y: spot.y + lift, floor: spot.y, moved: acrossGround(exit, spot), found: true };
  // Nowhere within reach fits. Say so loudly — a silent teleport nobody can
  // find in QA is worse — and hand back the exit: it is still the best guess,
  // and there is nowhere else to put her. `check:exits` fails on any put-down
  // the game makes that lands here.
  console.warn(
    `put-down: nowhere her body fits, and walks ${WALK_AWAY} m from, within ${searchReach} m of ` +
      `(${exit.x.toFixed(2)}, ${exit.y.toFixed(2)}, ${exit.z.toFixed(2)})`,
  );
  return { x: exit.x, z: exit.z, y: exit.y, floor, moved: 0, found: false };
}

/**
 * **Is her body, standing at `feet`, inside a hollow drawn solid?** Asked at
 * her middle (`Physics.shellRound`). A body there touches nothing, and can
 * even walk {@link WALK_AWAY} m round the inside of a big enough shell, so
 * neither of the rule's other questions can see it.
 */
function inAShell(physics: Physics, shape: BodyShape, feet: { readonly x: number; readonly y: number; readonly z: number }): boolean {
  upFor(feet.x, feet.y, feet.z, _up);
  const half = shape.height / 2;
  return physics.shellRound(feet.x + _up.x * half, feet.y + _up.y * half, feet.z + _up.z * half) !== null;
}

/**
 * **Can she walk {@link WALK_AWAY} m from where her body stands at `from`?**
 * Her body stepped across the floor on a {@link RING_STEP} lattice, nearest
 * the edge of that reach first: each step onto a floor within a step above
 * hers or any drop below it, where her body fits — at the lattice's point, or
 * anywhere else in its square ({@link IN_SQUARE}). Walking, not jumping: a
 * spot she could leave only by a jump is not one to be put down on.
 */
function walksAway(physics: Physics, shape: BodyShape, from: { readonly x: number; readonly y: number; readonly z: number }, asking: Asking): boolean {
  const reached = new Set<string>(['0,0']);
  const open: { i: number; j: number; y: number }[] = [{ i: 0, j: 0, y: from.y }];
  while (open.length > 0) {
    // Farthest out first: on open floor she walks straight out, a handful of steps.
    let best = 0;
    for (let k = 1; k < open.length; k += 1) if (open[k]!.i ** 2 + open[k]!.j ** 2 > open[best]!.i ** 2 + open[best]!.j ** 2) best = k;
    const cell = open.splice(best, 1)[0]!;
    for (let di = -1; di <= 1; di += 1) {
      for (let dj = -1; dj <= 1; dj += 1) {
        const i = cell.i + di;
        const j = cell.j + dj;
        const key = `${i},${j}`;
        if (reached.has(key)) continue;
        const x = from.x + i * RING_STEP;
        const z = from.z + j * RING_STEP;
        let fits = stepTo(physics, shape, x, cell.y, z, asking);
        for (let k = 0; k < IN_SQUARE.length && !fits; k += 1) {
          fits = stepTo(physics, shape, x + IN_SQUARE[k]![0], cell.y, z + IN_SQUARE[k]![1], asking);
        }
        if (!fits) continue;
        if (Math.hypot(i, j) * RING_STEP >= WALK_AWAY) return true;
        reached.add(key);
        open.push({ i, j, y: fits.y });
      }
    }
  }
  return false;
}

/** Where her body stands at `(x, z)`, stepped there from feet at height `y`: a floor within a step above or any drop below, where she fits. */
function stepTo(physics: Physics, shape: BodyShape, x: number, y: number, z: number, asking: Asking): { x: number; y: number; z: number } | null {
  const step = BUILDING_STEP_UP;
  upFor(x, y, z, _up);
  const floor = physics.floorBelow(shape, x + _up.x * step, y + _up.y * step, z + _up.z * step, step + WALK_AWAY_DROP, asking);
  return floor && physics.standingSpot(shape, floor.x, floor.y, floor.z, 0, asking);
}

/** How far `to` is from `from` across the ground: dropping her onto the floor along a leaning up is no move at all. */
function acrossGround(from: RideExit, to: { readonly x: number; readonly y: number; readonly z: number }): number {
  upFor(to.x, to.y, to.z, _up);
  const dx = to.x - from.x;
  // flat-ok: one component of a 3-D offset, laid onto the ground plane below
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const along = dx * _up.x + dy * _up.y + dz * _up.z;
  const moved = Math.hypot(dx - along * _up.x, dy - along * _up.y, dz - along * _up.z);
  return moved < SAME_SPOT ? 0 : moved;
}

/**
 * **A point of a space's open area** — where the space's own design says a
 * child stands: its arrival, its way out, a designed stand spot (`keepOutsFor`,
 * `libraryStandSpots`, a hotel room's entry). World metres.
 */
export interface OpenAreaPoint {
  readonly x: number;
  readonly z: number;
}

/**
 * **What `World` says of the space she is in, for her route lattice** — its
 * open area round a point ({@link OpenAreaPoint}), the declared ways between
 * levels, and every railway bridge's deck: the same inputs `Game` builds her
 * router with (`World.routeConnectors`, `World.routeBridgeCovers`).
 *
 * Transitional (#891): the put-down no longer asks any of it (her body is
 * dropped onto the floor), and it goes when `World` stops handing it to her.
 */
export interface PutDownSpace {
  readonly openArea: (x: number, z: number) => readonly OpenAreaPoint[];
  readonly connectors: () => readonly RouteConnector[];
  readonly bridgeCovers: (x: number, z: number) => boolean;
}

/** Nothing beyond the physics world: no open area, no stairs, no bridges. */
export const BARE_SPACE: PutDownSpace = {
  openArea: () => [],
  connectors: () => [],
  bridgeCovers: () => false,
};

/**
 * The body being put down: her radius and the apex of her hop (the numbers her
 * route lattice is built for), how tall she is, and whether she stands on
 * solids. `Player` owns the one value of it, `PLAYER_PUT_DOWN`.
 */
export interface PutDownMover extends BodyShape {
  readonly hopApex: number;
  readonly standsOnSolids: boolean;
}

/**
 * **{@link putDown}, as the procgen facts still ask it** (`parkFacts.ts`'s
 * `putDownPlayer`): through the collision world's physics, with the walk
 * sampler and the space it used to take. Transitional (#891): it goes when
 * the facts ask {@link putDown} itself.
 */
export function putDownSpot(
  physics: Physics,
  _sample: GroundSampler,
  exit: RideExit,
  mover: PutDownMover,
  _space: PutDownSpace = BARE_SPACE,
): PutDown {
  return putDown(physics, exit, mover);
}

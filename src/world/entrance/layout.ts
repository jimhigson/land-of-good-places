import { GARDEN_HALF_SIZE } from '../../core/constants';

/**
 * Where the park entrance sits, geometrically.
 *
 * Chosen from the existing path/boundary geometry rather than guessed: the
 * `fountain-approach` route (`world/paths.ts`) is the one spur that already
 * touches the main loop road and points straight at the plaza along the x=0
 * axis, arriving from `z = -21` (see `ANCHORS`/`ROUTES` — the building and the
 * space ferris wheel mass to the north, negative z). The player's default spawn
 * — `new Vector3(0, 0, 7)`, "just south of the fountain" (`Game.ts`) — already
 * sits on the plaza's paved disc on the *opposite* side, positive z, where the
 * park is otherwise open lawn all the way to the boundary. Continuing that same
 * x=0 axis outward through the boundary wall gives a gate that is symmetric
 * with the existing north approach, lines up with the plaza the player already
 * starts next to, and lands the cat bus on the open (south) side of the ring
 * road rather than ploughing through the building or a ride.
 */
export const ENTRANCE_ANGLE = Math.PI / 2;

/** Matches `Garden.ts`'s `buildBoundaryWall` radius exactly (`GARDEN_HALF_SIZE - 2`). */
export const ENTRANCE_WALL_RADIUS = GARDEN_HALF_SIZE - 2;

/*
 * **`ENTRANCE_GATE_HALF_ANGLE` used to live here, and it is gone** (issue #481).
 *
 * It was 0.073 radians — "a walkway a little under 9 m wide", said its own
 * comment — standing beside {@link ENTRANCE_GATE_HALF_WIDTH}'s 4.3 metres and
 * describing the same opening in units nobody can compare by eye. They agree to
 * 0.08 m at the gate's pinned radius and nowhere else, and the wall is laid by
 * arc length along a spline whose radius varies per seed. Nine of the sixteen
 * pool seeds ended up with masonry standing in the doorway, the canonical seed
 * among them.
 *
 * Everything that asked the angle now asks {@link isInEntranceGateOpening},
 * which is the same question in the same metres the arch is built in. A second
 * definition kept "in case something needs it" is how this class of bug comes
 * back, so there is not one.
 */

/** Centre of the gate opening, right on the boundary wall. */
export const ENTRANCE_GATE_X = Math.cos(ENTRANCE_ANGLE) * ENTRANCE_WALL_RADIUS;
export const ENTRANCE_GATE_Z = Math.sin(ENTRANCE_ANGLE) * ENTRANCE_WALL_RADIUS;

/**
 * **The gate arch itself** — how far apart its posts stand, and how tall they
 * are.
 *
 * Here rather than inside `Entrance.ts`, because the arch is built **twice**:
 * once in the park by `Entrance.ts`, and once at the end of the lane by
 * `BusJourney.ts`, which is the park the bus is seen driving up to. They are the
 * same gate a second apart — the cut between the ride and the arrival lands
 * squarely on it — so a child looking at a gate and a road and nothing else
 * would see any disagreement between them as a jump.
 *
 * `layout.ts` is where they can both reach: it imports two dependency-free core
 * modules and nothing else, whereas `Entrance.ts` pulls in the terrain, the
 * collision world and the park boundary, none of which exist yet while the ride
 * is playing. A comment in the ride promising it matched the park's numbers was
 * written first and deleted: a promise that two numbers agree is not a
 * mechanism, and this repo has paid for that six times in a week.
 */
export const ENTRANCE_GATE_HALF_WIDTH = 4.3;
export const ENTRANCE_GATE_POST_HEIGHT = 3.3;

/**
 * **Is this point standing in the park's front doorway?**
 *
 * The one owner of that question, here because this module owns the gate, and
 * asked from **both** directions of the bridge pipeline (#414, #437):
 * `crossingPlanSolve.ts` will not *plan* a crossing whose ramp reaches the
 * arch, and `bridgeFootprint.ts` will not *build* one — the same shape as
 * `CROSSING_STATION_CLEARANCE`, and for the same reason. Planning it in one
 * place only is not enough: the planner and the builder search with different
 * levers (the builder may shift the deck sideways, narrow it, or fell a tree),
 * so a site the planner proved with a ramp stopping short of the arch was
 * still given a longer ramp by the builder, and the parapet went back into the
 * doorway. Measured on the canonical seed — Jim's own park — the moment the
 * paths moved: `gate-approach` ended at (0.0, 54.0), 0.70 m up on a bridge.
 *
 * **A bridge cannot fit through this gap at any width.** The deck is
 * `2 * SITE_HALF_WIDTH` = 10 m across and its parapets flank it; the arch is
 * `2 * ENTRANCE_GATE_HALF_WIDTH` = 8.6 m. So this is not a clearance to tune —
 * it is a statement that the two are the wrong sizes to overlap, and the
 * bridge is the one that has to move.
 */
export function isInEntranceGateway(x: number, z: number): boolean {
  return Math.hypot(x - ENTRANCE_GATE_X, z - ENTRANCE_GATE_Z) < ENTRANCE_GATE_HALF_WIDTH;
}

/**
 * **How far across the gateway a point stands, in metres**, and how far along
 * the way in — the gate's own frame, positive `along` being *into* the park.
 *
 * Exists because the opening had been written down twice in different units:
 * {@link ENTRANCE_GATE_HALF_WIDTH} is 4.3 **metres**, the arch's own half-width
 * and the number every other consumer reads, while `ENTRANCE_GATE_HALF_ANGLE`
 * was 0.073 **radians**, hand-tuned, and the only thing `Garden.ts` used to
 * decide where to stop laying stone. Two definitions of one thing, in units
 * that cannot be compared by eye. The angle is deleted; this is what replaced
 * it.
 *
 * At the gate's pinned radius the angle happens to be worth 4.38 m — an 0.08 m
 * margin over the arch — but the wall is laid by **arc length along a spline
 * whose radius varies per seed**, so where the last kept segment actually ends
 * is a different number on every park. Measured on `main`, in the 7.00 m clear
 * width 1.0-2.0 m inside the arch, boundary masonry (`halfThickness 0.45`)
 * overlaps a child on **nine of the sixteen pool seeds**: 451 by 0.87 m, 128
 * by 0.76 m, 267 by 0.50, 346 by 0.44, 115 by 0.36, 131 by 0.28, 274 by 0.19,
 * 208 by 0.07, and the canonical seed itself by 0.05.
 */
export function entranceGateFrame(x: number, z: number): { across: number; along: number } {
  const length = Math.hypot(ENTRANCE_GATE_X, ENTRANCE_GATE_Z) || 1;
  const inX = -ENTRANCE_GATE_X / length;
  const inZ = -ENTRANCE_GATE_Z / length;
  const dx = x - ENTRANCE_GATE_X;
  const dz = z - ENTRANCE_GATE_Z;
  return { across: dx * -inZ + dz * inX, along: dx * inX + dz * inZ };
}

/**
 * **How far along the way in the wall's opening runs**, either side of the gate
 * line. Only enough to cut the aperture: the wall is a ring and the rest of it
 * is nowhere near here.
 */
export const ENTRANCE_GATE_OPENING_REACH = 8;

/**
 * **Is this point in the hole the boundary wall must leave for the arch?**
 *
 * The one owner of the aperture, in the same metres the arch is built in.
 * `margin` is whatever the caller's own stone is thick — a collision segment
 * passes {@link BOUNDARY_WALL_COLLISION_HALF}, a drawn block passes its own
 * half-length — so the *edge* of the thing clears the opening rather than its
 * centre line. That distinction is the bug: `Garden.ts` tested a segment's
 * midpoint, and a 2 m segment whose midpoint sits just outside can still reach
 * a metre into the doorway.
 */
export function isInEntranceGateOpening(x: number, z: number, margin = 0): boolean {
  const { across, along } = entranceGateFrame(x, z);
  return (
    Math.abs(across) < ENTRANCE_GATE_HALF_WIDTH + margin &&
    Math.abs(along) < ENTRANCE_GATE_OPENING_REACH
  );
}

/**
 * **How far into the park the walk in from the arch stays clear.**
 *
 * The gate is the one fixed thing in the park; everything else is drawn afresh
 * on every seed. So "the way in" is the one piece of ground that cannot move
 * out of anybody's way, and it needs a stated depth rather than a hope.
 *
 * Issue #481, measured on the built park rather than argued: on pool seed 288
 * the railway's lineside fence ran `(2.64, 57.73) -> (0.01, 57.76) ->
 * (-2.59, 57.41)` — 2.3 m inside the arch, straight across the opening — with
 * its 1.3 m track escort 4 m behind it. On sweep seed 18 the fence ran through
 * the arch itself, `(-1.13, 59.87) -> (1.43, 58.85)`. A child stepping off the
 * bus walked into a pen. (The issue blames the boundary wall; it is not the
 * boundary wall. `Garden.ts` cuts the gap in that correctly on both seeds —
 * its 0.45 m segments stop at `(4.47, 59.65)` and `(-3.48, 60.44)` on 288.)
 *
 * 12 m is the forecourt a six-year-old walks across before the park proper
 * begins: room for the arch, the welcome sign beside it, and turning round to
 * wave the bus off. It is deliberately not the whole walk to the plaza — the
 * railway is *allowed* to ring the park between the gate and the middle, and
 * `crossings.ts` gives that walk a level crossing or a bridge, which is the
 * park working as designed.
 *
 * **This is a depth to be *walkable*, not a depth to be empty**, and the
 * distinction is the whole of `gatewayWalk.ts`: measured across the sixteen
 * pool seeds, every one of them stands a lamp, a bollard or the welcome sign
 * somewhere in this box, and a rule that nothing may is a rule sixteen parks
 * out of sixteen break. What must hold is that a child can get from the arch to
 * here — past the furniture, and through any crossing in between.
 */
export const ENTRANCE_WALK_DEPTH = 12;

/**
 * Where the bus stop itself stands — a little inside the wall, so the player is
 * standing on solid, ordinary park ground the instant they step off the bus.
 *
 * **Measured in from the wall, not out from the middle.** It was a bare 52,
 * which stood 8 m inside a gate at 60, then 10.6 m inside one at 62.6 once the
 * park grew for the Reptile House — and would have been 25 m inside the gate
 * once the park grew by half again (19 December 2026), a long walk across the
 * forecourt before the game begins. The 10.6 m kept here is today's walk in.
 */
export const ENTRANCE_STOP_INSET = 10.6;
export const ENTRANCE_STOP_RADIUS = ENTRANCE_WALL_RADIUS - ENTRANCE_STOP_INSET;
export const ENTRANCE_STOP_X = Math.cos(ENTRANCE_ANGLE) * ENTRANCE_STOP_RADIUS;
export const ENTRANCE_STOP_Z = Math.sin(ENTRANCE_ANGLE) * ENTRANCE_STOP_RADIUS;

/** Where the player ends up standing, right beside the stop, free to walk in. */
export const ENTRANCE_PLAYER_X = ENTRANCE_STOP_X - 1.6;
export const ENTRANCE_PLAYER_Z = ENTRANCE_STOP_Z - 0.4;

/**
 * **Where the bus parks used to be written down, and why it no longer is.**
 *
 * This file held `ENTRANCE_BUS_STOP_Z = ENTRANCE_GATE_Z + 9`, plus
 * `ENTRANCE_BUS_ARRIVE_X` and `ENTRANCE_BUS_VANISH_X`: three coordinates on a
 * straight kerb, each measured by hand against the boundary spline and the
 * hilltop's rim. The road is not a straight kerb any more — it follows the
 * park's own edge, because a straight one cannot both hug the wall and stay out
 * of the park (see `roadRoute.ts` for the measurement) — so an `x` and a `z`
 * cannot name a point on it.
 *
 * All three now come from `entrance/roadRoute.ts`, which owns the road: the stop
 * is `entranceRoadAt(0)`, and the bus arrives and is disposed at the brow. They
 * are **deleted rather than re-derived here**, because a constant kept in this
 * file that merely restated the route's answer is the copy CLAUDE.md warns
 * about, and it would be the copy every consumer reached for first.
 *
 * `roadRoute.ts` imports this file (for `ENTRANCE_ANGLE`), so the dependency
 * only ever runs that way round — do not make this file import it back.
 */

/**
 * **Where the bus's *door* stops: dead in front of the gate.**
 *
 * The bus pulls up **along** the kerb rather than nosing at the gate, which is
 * what a bus at a bus stop does — and here it is also the only thing that fits.
 * Sized to hold twelve children (see `catBus.ts`) the bus is 11 m long, and the
 * flat ground outside the wall is only 12 m deep before the hilltop's rim falls
 * away, so a bus pointed at the gate could not park, let alone drive. Turned
 * along the kerb it needs only its own width across that band, and has ±28 m of
 * level ground to run along — measured on the built terrain.
 *
 * The kerb sits 9 m out rather than hard against the wall, and that distance
 * was **measured, not chosen**. The park boundary is a spline pinned to 60 m at
 * the gate's bearing but bulging to 92 m a few degrees either side (#115), so a
 * straight kerb close to the wall dives back **inside** the park at both ends of
 * its run: at 4.5 m out, an 11 m bus had only a 15 m window it could stand in
 * without part of it being in the park. At 9 m out the window is 41 m of level
 * ground, which is room to drive. The rim starts at z = 73, so this still
 * leaves the bus a comfortable margin.
 *
 * This names where the **door** goes, not where the bus's centre goes, because
 * the door is the thing that has to line up with the gate. `ArrivalSequence`
 * asks the bus where its own door is (`CatBusHandle.doorDrop`) and works back
 * to the centre — so the two cannot drift apart, and a bus of a different
 * length still stops with its door in the right place.
 */
export const ENTRANCE_BUS_DOOR_X = 0;



/** Keeps the tree/bush scatter (`Scenery.ts`) off the stop and the gate plaza. */
export const ENTRANCE_CLEAR_X = ENTRANCE_STOP_X;
export const ENTRANCE_CLEAR_Z = (ENTRANCE_STOP_Z + ENTRANCE_GATE_Z) / 2;
export const ENTRANCE_CLEAR_RADIUS = 10;

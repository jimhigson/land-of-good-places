import { Vector3 } from 'three';
import { GARDEN_PLAY_BOUNDARY, type ParkBoundary } from './boundary';
import { noteAnswer, peekAnswer, readAnswer } from './prebuilt/answers';
import { DEFAULT_RULES } from '../physics/CharacterBody';
import { GRAVITY, JUMP_SPEED, MAIN_LOOP_WIDTH } from '../core/constants';
import type { BodyShape, Physics } from '../physics/Physics';
import { PIECE_CLOSURE, PIECE_SHEET, RouteShapes, distanceToOutline } from '../physics/shapes';
import { heightAlongUp, upFor } from './up';
import { forEachPavedDisc, OFF_PATH_COST_MULTIPLIER, PASSING_COST, PATH_EDGE_COST_MULTIPLIER, PATH_MIDDLE_SHARE } from './paving';
import { forEachLeafyDisc, LEAVES_COST_MULTIPLIER } from './leaves';
import { forEachVisitorNear } from './visitors';
import type { RouteRequest } from './routeScheduler';

/**
 * The park, as something you can find a way across — **on every level of it**.
 *
 * A six-year-old plays this game by tapping where she wants to be. Steering
 * straight at that point — which is all tap-to-move used to do — works right up
 * until a tree, a bench, a stall or a garden wall is in the line, and then it
 * grinds against it until the stuck timer gives up and hands back a character
 * standing in a bush. That is the single most-reported problem with the game.
 *
 * So: a **routed** walk. This is the map it is routed on — the route map her
 * taps, her parade and the park's children all plan on, and the one the park
 * generator asks whether every door can be reached.
 *
 * ## Why a grid, and not the NPC waypoint graph
 *
 * The children already walk `entities/npc/poiGraph.ts`, whose edges are
 * validated against the finished world — so the obvious move is to put the
 * player on it too. It was tried on paper and refused, for three reasons:
 *
 * - **Its nodes are hand-authored** (forty-odd seeds along the ring road and
 *   the plaza) and ARCHITECTURE-DECISIONS Decision 4 replans the entire park
 *   around a railway. Hand-authored routes are days from being thrown away;
 *   *derived* ones are not.
 * - **It is far too coarse for a finger.** A child taps a specific patch of
 *   grass, not a junction. Snapping her destination to the nearest of forty
 *   waypoints, or walking her out to the ring road to get four metres round a
 *   bench, is a different bug wearing the first one's coat.
 * - **It only covers the park.** There are three nodes inside the building.
 *
 * ## Where a body can stand, read from the physics world (#891)
 *
 * Jim, 8 December 2026: *"I want the engine to be a 'normal' physics-based
 * engine with as few special rules as possible."* So this map has no rules of
 * its own about what is a wall, what is a step and what is a floor. It is the
 * physics world (`physics/Physics.ts`), read at half a metre:
 *
 * - **A cell's levels are the floors the physics world has there** — every
 *   face a plumb line through the cell's centre meets that faces up no steeper
 *   than her body climbs (`DEFAULT_RULES.maxClimbDeg`): the ground, a deck, a
 *   stair's tread, a bench's seat, a box's top. Floors within a step of one
 *   another are one level, and the higher one speaks for it — she would be
 *   standing on it.
 * - **A level is somewhere to stand when her body fits anywhere in its
 *   cell**: nothing solid comes within her radius between a step over her
 *   feet and her crown — tried at the centre, then a 3 by 3 grid of samples,
 *   then (between two solids) a finer one, and the node stands at the first
 *   point that fits. A stair landing's turn can leave her middle a band
 *   narrower than a cell; read at centres alone, it was a wall. A step or a
 *   straightened chord through such a cell is walked against the world, a
 *   point at a time, since its centre says nothing about where the solid
 *   that shuts the rest of it stands. Lower
 *   than a step is something she steps up onto, as the character controller
 *   does (`physics/CharacterBody.ts`) — when it has a top to step onto: a
 *   solid with no floor on it at all (a lamp's crystal point) is in her way
 *   from just over her feet, as a closure is; higher than her crown is over
 *   her head.
 *   And no closure (a sensor: the railway's corridor, the ferris cars' deck —
 *   ground the routes keep off) comes within her radius above her feet.
 * - **Neighbouring levels join when the rise between them is within the
 *   controller's step** (`DEFAULT_RULES.stepHeight`), measured along up — the
 *   rule a walking foot obeys, and which lets a ramp's gentle slope join its
 *   levels with no more declaration than being walkable.
 *
 * Every number is the game's own: her body's size (`BodyShape`), the
 * controller's step and steepest slope. Who is left out, and why, is in
 * `physics/shapes.ts`: people, and anything on a body the engine moves (the
 * train, the lifts, the ride decks) — a route is followed for minutes, a
 * mover's pose when the map was laid is wrong a second later, and a body
 * meets a mover when it walks.
 *
 * **Why it reads shapes rather than asking body questions.** A capsule test is
 * ~5 µs and a ray ~2 µs; the park is 92,000 cells, so asking at every one was
 * measured at 4x the old lattice (`scripts/physics/nav-lab.mts`). So the map
 * reads each collider's own shape once — a box's corners, a hull's vertices
 * and faces, a mesh's triangles (`physics/shapes.ts`'s `RouteShapes`) — and
 * answers "does her body fit here?" from them with plain geometry: each piece
 * cut between her step and her crown, and the distance from her middle to the
 * cut's outline. It is the same question the engine would answer, asked of the
 * same shapes.
 *
 * **What changed for a child, against the old engine's lattice:**
 *
 * - **No hops.** The old map let a route cross a wall she could hop
 *   (`autoHoppable`), at a price. There is no auto-hop now: a wall more than a
 *   step tall is a jump, and routes do not plan jumps, so they go round it.
 *   The fountain's water is a jump in and a jump out (its rim crest is 1.27 m
 *   over the basin floor): a tap in the water routes her to the rim.
 * - **Everything is a step to everyone.** The crowd's map used to treat a
 *   knee-high solid as a wall and hers as a floor; now everybody steps up
 *   onto what is within a step, as their bodies do.
 * - **Heights matter.** A deck's edge blocks the floor beside it, not the floor
 *   beneath it; an overhang over her head is no wall at all.
 *
 * ## Connectors: a stair is an edge, declared by its own plan
 *
 * A stair whose flanks are solid — the hotel's mezzanine flights — can be
 * narrower than a lattice pitch once her width is taken off both sides: the
 * free band up the middle is centimetres wide, cells are classified by their
 * centres, and no layering fixes that. The honest answer is the one the rest
 * of this repo keeps arriving at: **the plan that built the stair declares the
 * way up it** ({@link RouteConnector}, derived from the same numbers as the
 * treads — never typed in beside them), and the router consumes it as an
 * ordinary edge between the two levels, its cost the path's real length, its
 * geometry spliced into the route so the walk climbs the actual arc.
 *
 * ## Paving costs less to walk on (issue #416)
 *
 * Jim, 31 August 2026: *"the pathfinding seemingly gives no weighting to paths
 * (for player and NPC) - make it prefer walking on paths, but off them is
 * possible too if you with some reasonable weighting penalty"*. So a cell also
 * carries **whether it is paved**, stamped from the drawn network
 * (`world/paving.ts`, published by `pathGraph.ts`'s `buildPaths`), and a step
 * onto an unpaved cell is charged {@link OFF_PATH_COST_MULTIPLIER}. The
 * multiplier is *one* number in *one* module, and because every mover plans on
 * this class there is no second copy of it anywhere to drift.
 *
 * - **The heuristic stays admissible.** Octile distance is in cell units at
 *   cost 1, and paving is the cheapest thing there is, so it never
 *   overestimates: A* remains optimal.
 * - **Nothing becomes unreachable.** A multiplier is a preference, not a wall.
 * - **Smoothing had to learn about it too**, or the whole thing would be
 *   silently undone — see {@link smooth}.
 *
 * Where no paving has been published — every interior, and any harness that
 * never builds a garden — every cell costs the same
 * {@link OFF_PATH_COST_MULTIPLIER}, which is the same search as any flat price.
 *
 * ## Nothing here happens per frame
 *
 * The lattice is built lazily, on the first route asked for in a space (or a
 * slice a frame behind the cat bus, {@link NavGrid.warm}), and kept until the
 * space changes or the physics world's still solids change
 * (`Physics.revision`), when only the cells a change can have touched are
 * redone. A route is planned **once per tap** and then simply followed.
 *
 * ## When there is no route
 *
 * There is always an answer. A* keeps the reachable node that got closest to
 * the goal — closest planar, with a gentle preference for the goal's own level
 * among near-ties — so an unreachable destination yields a route to the
 * nearest place she *can* stand, and `TapNavigator` walks her there and stops.
 * It returns nothing only when it has no lattice covering where she is
 * standing, which is `TapNavigator`'s cue to fall back to the old
 * straight-line seek.
 */

/**
 * The lattice's cell pitch, in metres — the one owner. Exported for a caller
 * sampling one cell outside a stamp (`parkLayout.ts`) and for instruments that
 * walk the grid.
 *
 * Half a metre against a 0.62 m walker radius: fine enough that the gaps
 * between trees and the doorways between stalls survive. Cells are classified
 * by their **centre**, so the lattice is very slightly optimistic about tight
 * corners — which is the right way to be wrong. An optimistic route clips a
 * corner and her body slides round it; a pessimistic one seals a gap she can
 * plainly see and walks her the long way about.
 */
export const NAV_CELL = 0.5;
/** Ground a path's edge covers, and ground its middle does ({@link NavGrid}'s `stampPaving`); 0 is off the paving. */
const EDGE = 1;
const MIDDLE = 2;
/** What a visitor makes of the ground about her ({@link NavGrid}'s `markVisitors`): where one coming will be met, and where one is. */
const COMING = 1;
const OCCUPIED = 2;
/** How near the start of a walk a visitor is planned round, metres. */
const PASSING_REACH = 12;
/** Slower than this, metres a second, is standing. */
const PASSING_STILL = 0.3;
/** How far either side of the line to somebody coming their ground reaches, metres: past the edges of the widest path. */
const PASSING_ROOM = 3;
/** The ground somebody stands on, metres round: two bodies. */
const PASSING_OCCUPIED = 1.1;
/** How far to either hand the paving's depth is read, cells. */
const PASSING_SIDE_CELLS = 2;
/**
 * **How every lattice in the process has been built** — for the checks, which
 * count rather than time (`check:library`'s NAV REBUILDS). `full` is a whole
 * lattice laid down from nothing; `patched` is one brought up to date by
 * redoing only the cells a change to the still world touched ({@link NavGrid}'s
 * `patch`), and `patchedCells` how many cells those patches redid.
 *
 * `patching` and `verify` are the checks' two levers: `patching = false` puts
 * back the old behaviour (every change rebuilds whole), which is what a check
 * flips to prove itself red; `verify = true` makes every patch build a fresh
 * whole lattice beside it and compare them cell for cell and level for level,
 * recording any difference in `mismatches`. Neither is touched by the game.
 */
export const NAV_GRID_BUILDS = {
  full: 0,
  patched: 0,
  patchedCells: 0,
  /** Wall-clock milliseconds spent in whole builds and in patches, and the longest of each — reported, never asserted. */
  fullMs: 0,
  patchMs: 0,
  worstFullMs: 0,
  worstPatchMs: 0,
  /**
   * Whole lattices laid a slice a frame by {@link NavGrid.warm} rather than in
   * one task — a subset of `full` — with how many slices they took and the
   * longest single one. `forced` counts sliced builds a synchronous question
   * (a tap, a plan) had to finish in one go because it could not wait, and
   * `worstForcedMs` the longest such finish. So "whole lattices built as one
   * long task" is `full - sliced + forced`.
   */
  sliced: 0,
  slices: 0,
  worstSliceMs: 0,
  forced: 0,
  worstForcedMs: 0,
  /** Lattices taken back off the shelf of a grid that follows her, instead of built again — see `NavGrid`'s `shelf`. */
  unshelved: 0,
  patching: true,
  verify: false,
  /** How far past a change's footprint a patch reaches, as a share of the real margin. 1 in the game; a check sets 0 to prove the verifier sees a short patch. */
  reachScale: 1,
  verified: 0,
  mismatches: [] as string[],
};

/**
 * A patch bigger than this share of the lattice's cells is done as a whole
 * rebuild instead — past it, copying the untouched cells' levels saves little.
 */
const PATCH_MAX_SHARE = 0.25;

/**
 * How a sliced build ({@link NavGrid.warm}) cuts each pass, between looks at
 * the clock: rows of the boundary's `contains` sweep, floors or pieces of the
 * physics world read (`Lay`), and cells of nodes written. The budget, not
 * these, decides how many pieces a frame runs; these decide how far past it
 * the last one can run.
 */
const BUILD_BOUNDARY_ROWS = 8;
const BUILD_LAY_ITEMS = 48;
const BUILD_NODE_CELLS = 4096;

/**
 * **Milliseconds of route-finding one frame may spend** — lattice building and
 * search together, her lattice, her companions' routes and the crowd's: the one
 * owner, spent by `RouteScheduler` (`routeScheduler.ts`), which `Game` runs
 * every frame and every frame of the cat-bus ride. About a quarter of the
 * 8.3 ms frame the game is held to.
 */
export const NAV_WARM_BUDGET_MS = 2;

/** Nodes popped per piece of a sliced flood ({@link NavGrid.floodFromSearch}). */
const FLOOD_PIECE = 4096;

/**
 * Expansions a search makes between looks at the clock while it is being run
 * against a deadline ({@link NavGrid.advanceRequest}). An expansion is about
 * half a microsecond on an M4 Pro (measured: 2,000–2,100 a millisecond, Node
 * and Chrome alike) and a few on a phone, so a chunk overshoots a deadline by
 * a fraction of a millisecond at worst, while the clock is read a few dozen
 * times a frame rather than thousands.
 */
const SEARCH_CHUNK = 256;
const CELL = NAV_CELL;
const INVERSE_CELL = 1 / CELL;

/**
 * Metres of lattice built beyond a space's edge. Past the edge only the ground
 * is off the map ({@link NavGrid}'s `stampBoundary`): a deck built out over it
 * is a floor like any other, and the frame has to reach it to lay it. The
 * furthest is the Rail Race station's platform, out over the park wall to the
 * ride's track: up to 6.1 m past the edge with its end wall.
 */
const MARGIN = 7;

/**
 * **Where in a cell her body is tried, as offsets from its centre** — a 3 by 3
 * grid a third of a cell apart, centre first, then the four sides, then the
 * four corners (the order a node's stand point is chosen in: nearest the
 * centre that fits).
 *
 * A level is somewhere to stand when her body fits at **any** of them, not
 * only at the centre. A cell is half a metre and she is 1.24 m across, so the
 * free band her middle can move along between two solids — a stair landing's
 * turn round the end of the rail between two flights, 0.3-0.4 m — is narrower
 * than a cell, and centres alone step straight over it: the band is a way up
 * she walks in play and the map had no road along. Samples a sixth of a metre
 * apart see any band wider than that, wherever it lies against the grid.
 */
const COARSE_X = [0, 1, -1, 0, 0, 1, 1, -1, -1].map((k) => (k * CELL) / 3);
const COARSE_Z = [0, 0, 0, 1, -1, 1, -1, 1, -1].map((k) => (k * CELL) / 3);
const SAMPLES = COARSE_X.length;
/** Every sample shut: the level is not somewhere to stand. */
const SHUT = (1 << SAMPLES) - 1;
/** Marks a level shut outright — so deep in a solid, or off the map, that no point of its cell can be clear: never refined. */
const DEEP = 1 << SAMPLES;
/** Marks a level a closure stands over, on a map that walks closures ({@link NavGridOptions.roam}): somewhere to stand, dearly. */
const CLOSED_LEVEL = 1 << (SAMPLES + 1);
/** The furthest a sample is from its cell's centre, metres. */
const SAMPLE_REACH = (Math.SQRT2 * CELL) / 3;

/**
 * **A finer grid, for a level every one of whose samples is shut by more than
 * one thing** — the 6 by 6 points between the samples, a twelfth of a cell
 * apart from them, nearest the centre first. A band can be narrower than a
 * sample spacing and still wider than nothing: on the Sky Cruiser's landing
 * the gap her middle can move along between the rail's end and the back rail
 * was a tenth of a metre, and she walks it in play. Asked only of a level
 * shut at all nine samples without being deep in anything — between two
 * solids, which is where a band can be — so the whole park pays for it only
 * where it is needed.
 */
const FINE = [-5, -3, -1, 1, 3, 5]
  .flatMap((i) => [-5, -3, -1, 1, 3, 5].map((k) => [(i * CELL) / 12, (k * CELL) / 12] as const))
  .sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]) || a[0] - b[0] || a[1] - b[1]);
/** The furthest a fine point is from its cell's centre, metres. */
const FINE_REACH = (Math.SQRT2 * 5 * CELL) / 12;
/** Every stand point a node can have, by number: the nine samples, then the fine grid. */
const SAMPLE_X = [...COARSE_X, ...FINE.map((p) => p[0])];
const SAMPLE_Z = [...COARSE_Z, ...FINE.map((p) => p[1])];
/** Per mask of shut samples, the first sample left open (the node's stand point), or -1 when all are shut. */
const FIRST_OPEN = Int8Array.from({ length: SHUT + 1 }, (_, mask) => {
  for (let k = 0; k < SAMPLES; k += 1) if ((mask & (1 << k)) === 0) return k;
  return -1;
});

/**
 * What a step onto a node costs over a step onto a whole cell, when her body
 * fits in only part of its cell (its centre is shut, a side or a corner is
 * not). Enough that a route takes such a cell only where it has to — a narrow
 * band with nothing wider beside it — and does not trade the open ground it
 * always walked for one hugging every tree and bench by a sixth of a metre.
 */
const PARTIAL_COST = 2;

/**
 * The biggest rise between neighbouring nodes a route may take, along up: the
 * character controller's own step (`DEFAULT_RULES.stepHeight`), in both
 * directions. Up, because anything taller is a jump and routes do not plan
 * jumps; down, because a bigger drop is a fall, and a route should not
 * casually walk a child off the edge of a deck on the way to somewhere else.
 */
const MAX_STEP = DEFAULT_RULES.stepHeight;

/**
 * **Her hop, as a route plans it** (Jim, 19 December 2026: *"tapping on the
 * fountain water should jump up onto it, routing by jumping — again, the point
 * is fun and discovery"*). A route she asks for herself ({@link NavGrid.findRoute}'s
 * `free`) may cross what her feet cannot by the jump she already has: up onto
 * a top no higher than her jump's apex, over anything lower than it, or down
 * off an edge. Walking is always preferred — a hop costs {@link JUMP_COST} on
 * top of its length — so she hops only where the walk round is long or there
 * is none.
 *
 * - **How high**: her jump's apex, `JUMP_SPEED² / 2·GRAVITY` (1.28 m), her own
 *   numbers. Measured on her body (`scripts/physics/jump-reach.mts`): a running
 *   jump lands her on tops up to 1.3 m, and walking at a block and pressing
 *   jump anywhere from touching it to 1.9 m short carries her over one up to
 *   1.3 m tall, at a walk or at half of one.
 * - **How far**: {@link JUMP_CELLS} cells either side, 2.5 m straight.
 * - **How far down**: {@link JUMP_DROP}. Further is a fall a route never asks
 *   of her; nearer is the castle roof off the top of the slide (3.5 m on seed
 *   5, Jim: *"walk up the slide in this case"*) and the ground off its roof.
 */
const JUMP_RISE = (JUMP_SPEED * JUMP_SPEED) / (2 * GRAVITY);
const JUMP_DROP = 10;
const JUMP_CELLS = 5;
/**
 * What a hop adds to its length, in cells of **grass**: 12.5 m of it walked
 * round rather than hop. Mostly what she would hop is a bush on the grass, so
 * it goes by the grass's price: held at a fixed 40 while grass went from 1.6
 * to 3.2 (#1090), she hopped bushes she used to walk round.
 */
const JUMP_COST = 25;
/** And each metre it drops her, in cell units: a stair down beats jumping off the deck it serves. */
const JUMP_DROP_COST = 8;
/** `cameVia` of a hop ({@link NavGrid.findRoute}'s jumps): not a connector's number, which count from 1 either way. */
const JUMP_VIA = 0x3fffffff;

/**
 * **Ground the routes keep off, on her own map, is somewhere to end up and
 * never a way through** ({@link NavGridOptions.roam}): the railway's corridor
 * and the ferris cars' deck. Jim, 19 December 2026: *"if they tap on the train
 * track, their avatar should just go there."* So her map keeps the closed
 * levels, and two rules keep a route off them unless that is where she asked
 * to be:
 *
 * - **A closure is a sink**: a step, connector or hop out of a closed node to
 *   an open one is no step at all — unless the route (or her flood) began on a
 *   closed node, when the way out is hers. A route across the park never cuts
 *   over the line, where a train comes (`check:tap-dash` on seed 13: a dash
 *   over the fence and along the track, boxed in by a carriage 122 m short).
 * - **And dear**: a step onto a closed node costs this many times its ground,
 *   so the way onto the line is the shortest one.
 */
const CLOSED_COST = 4;
/** A closed node, in `nodeSample` (its stand point's number is below it). */
const CLOSED_NODE = 128;
/** The stand point's number in `nodeSample`, without {@link CLOSED_NODE}. */
const STAND_MASK = CLOSED_NODE - 1;

/**
 * How far apart two levels of one cell may match a height being looked up —
 * the same step, because "the level your feet are on" and "a level you could
 * step to" are the same fact to a walker.
 */
export const MAX_LEVEL_GAP = MAX_STEP;

/**
 * A reference height above everything walkable, for asking "what is the
 * topmost surface here?". The tallest walkable thing in the game is the
 * castle's top deck at ~18 m; nothing legitimate approaches this.
 */
export const TOP_REFERENCE = 500;

/**
 * Most levels one cell can carry. A cell keeps its highest ones when it has
 * more (it is read top down, as the old sampler's lattice was); nothing in
 * the game comes near it.
 */
const MAX_LEVELS_PER_CELL = 12;

/**
 * How far over her feet a closure starts to count, metres. A closure under a
 * bridge stops just beneath the deck (`closures.ts`); a body on the deck is
 * not in it.
 */
const CLOSURE_CLEARANCE = 0.05;

/**
 * How finely a solid's cut is kept for the cells round it, metres of the cut's
 * height: the cells round a prop mostly stand at one height, so its cut is
 * made once per this much and kept (`RouteShapes.cutOf`). Small against a body.
 */
const CUT_BUCKET = 0.05;

/** How far from a connector's end its node may be, metres: about her own width (`NavGrid.connectorEnd`). */
const CONNECTOR_END_REACH = 1;

/** Rings of cells searched for somewhere to stand when the walker is inside something. */
const START_SEARCH_RINGS = 8;
/** What a start node with no step out of it adds to its rank in {@link NavGrid}'s `startNodeNear`: more than any height gap that counts. */
const DEAD_END_RANK = 1000;

/**
 * Ceiling on A* expansions, as insurance rather than as tuning.
 *
 * A reachable goal is found in a few thousand; a hopeless one floods the whole
 * lattice, and this protects against that flood being exceeded by some future,
 * larger space.
 */
const MAX_EXPANSIONS = 160_000;

/**
 * How much a metre of height error counts against a candidate "closest
 * reachable" ending, in cell units. Deliberately gentle: it breaks planar
 * near-ties toward the tapped level (the floor by the stair mouth beats the
 * deck edge directly above the target) without ever dragging a route metres
 * out of its way to end on the right level of the wrong place.
 */
const BEST_HEIGHT_WEIGHT = 0.25 / CELL;

/** How much further off, metres, the ground beside something may be and still be chosen over the top of it ({@link NavGrid.nearestReachable}). */
const TOP_RANK = 3;

/** {@link NavGrid.canReach}'s flood, laid a slice at a time: done when `top` is 0. */
interface ReachFlood {
  readonly generation: number;
  readonly reached: Uint8Array;
  readonly stack: Int32Array;
  top: number;
  /**
   * Every node reached, in order, for its hops to be looked at once the
   * walking has run out (`hopped` of them so far): a hop is only tested where
   * it lands somewhere walking has not already reached, which is almost
   * nowhere — so her flood pays for the hops that matter, not for one at
   * every fence post.
   */
  readonly order: Int32Array;
  count: number;
  hopped: number;
  /** Begun on a closed node, so it may step out of the closures (`NavGrid`'s `CLOSED_COST`). */
  readonly leaves: boolean;
  readonly visit: (neighbour: number) => void;
}

/** A flood with nothing left to do: no walking and no hops to look at. */
function floodDone(flood: ReachFlood): boolean {
  return flood.top === 0 && flood.hopped === flood.count;
}

/** What {@link NavGrid.floodFrom} reached. See there. */
export interface ReachSet {
  /** Can a walker at the flood's start get to `(x, z, y)`? */
  readonly has: (x: number, z: number, y: number) => boolean;
  /** Every lattice cell the flood reached, as its centre, once each. */
  readonly forEachCell: (visit: (x: number, z: number) => void) => void;
}

/**
 * Waypoints a single route may have after smoothing.
 *
 * A route across open park smooths to one; the worst case measured — corner to
 * corner of a park-sized space stuffed with fourteen hundred obstacles — was
 * 28, and a stair connector splices in about a dozen more. This is deliberately
 * several times that, because the overflow behaviour (end the route at the
 * destination regardless, rather than stop somewhere arbitrary) is the one
 * place in here that can put a leg through scenery, and the cost of never
 * reaching it is a 1 KB array.
 */
export const MAX_ROUTE_WAYPOINTS = 128;

/**
 * How far from where it was asked for a waypoint may be moved to find
 * somewhere to stand — the reach {@link NavGrid.nearestStandable} is asked
 * with by `PoiGraph` at boot and by `parkLayout.ts`'s doormat probe at layout
 * time, so both ask the same question. A metre or two turns "that one is
 * inside a bush" into "that one is beside a bush", which is where a child
 * would have stood anyway. Owned here, by the grid that answers it.
 */
export const STAND_SEARCH_REACH = 2.2;

/**
 * How much dearer than the lattice legs it replaces a smoothed chord may be
 * (issue #416).
 *
 * String-pulling used to ask only "is the chord walkable?", which was the whole
 * question when every step cost the same. With paving weighted it is the wrong
 * question: a route that dutifully went round the lawn would be straightened
 * right back across it. So a chord is taken only when it is no dearer, in the
 * router's own currency, than the legs it replaces — plus this, because a
 * curve is a polygon on a lattice and refusing a chord for a few centimetres
 * of grass would emit a waypoint every half metre round the ring road.
 * Because each emitted segment is bounded against the legs beneath it, the
 * smoothed walk is never more than 3% dearer than the weighted route it
 * smooths.
 *
 * It was 8% until a path's middle was priced apart from its edge (#1090): a
 * chord half along an edge is only 10% dearer than the middle it left, so 8%
 * pulled most walks straight back to the edge.
 */
export const SMOOTH_CORNER_TOLERANCE = 0.03;

/**
 * **A declared way between two levels** — a walk path, first point on one
 * level and last on the other, derived from the plan that built the stair
 * (see the file comment). The hotel's mezzanine flights declare theirs.
 */
export interface RouteConnector {
  readonly points: readonly { readonly x: number; readonly y: number; readonly z: number }[];
}


const NEW = 0;
const OPEN = 1;
const CLOSED = 2;

/** Neighbour offsets: four straight, then four diagonal. */
const NEIGHBOUR_X = [1, -1, 0, 0, 1, 1, -1, -1] as const;
const NEIGHBOUR_Z = [0, 0, 1, -1, 1, -1, 1, -1] as const;

/** A connector edge out of a node, resolved against the current lattice. */
interface ConnectorEdge {
  readonly to: number;
  /** Path length in cell units, so it compares with lattice g-scores. */
  readonly cost: number;
  /**
   * Which connector, walked which way: `index + 1` first-to-last,
   * `-(index + 1)` last-to-first. Recorded in `cameVia` so reconstruction can
   * splice the real path back in.
   */
  readonly via: number;
}

/** Where along a wall segment {@link NavGrid}'s step test is asked: both ends and the middle. */
/** A whole lattice put aside by a grid that follows her — see `NavGrid`'s `shelf`. */
interface ShelvedLattice {
  readonly boundary: ParkBoundary;
  readonly revision: number;
  readonly cells: number;
  readonly originX: number;
  readonly originZ: number;
  readonly blocked: Uint8Array<ArrayBuffer>;
  readonly paved: Uint8Array<ArrayBuffer>;
  readonly leafy: Uint8Array<ArrayBuffer>;
  readonly pavedDepth: Uint8Array<ArrayBuffer>;
  readonly flatCost: number;
  readonly levelStart: Int32Array<ArrayBuffer>;
  readonly nodeHeight: Float32Array<ArrayBuffer>;
  readonly nodeUp: Float32Array<ArrayBuffer>;
  readonly nodeCell: Int32Array<ArrayBuffer>;
  readonly nodeSample: Uint8Array<ArrayBuffer>;
  readonly nodeCount: number;
  readonly connectorEdges: Map<number, ConnectorEdge[]>;
  readonly builtConnectors: readonly RouteConnector[];
}

/**
 * **One A\* in flight** — its open list, scores, back-pointers and best
 * fallback ending, and which lattice it was begun on.
 *
 * A search used to keep all of this on the {@link NavGrid} itself, which is
 * fine for a search that always runs to the end in one call. A search that
 * stops between frames needs it somewhere a second search cannot overwrite:
 * the player's grid is shared with her parade's companions, and the checks ask
 * it synchronous questions all the time. So each grid has one of these for
 * {@link NavGrid.findRoute} and one for the request it is answering a slice at
 * a time ({@link NavGrid.advanceRequest}), sized exactly alike.
 */
class SearchContext {
  gScore = new Float32Array(0);
  fScore = new Float32Array(0);
  cameFrom = new Int32Array(0);
  cameVia = new Int32Array(0);
  state = new Uint8Array(0);
  heap = new Int32Array(0);
  heapLength = 0;
  /** The best fallback ending seen so far, and its score. */
  bestNode = -1;
  bestScore = Infinity;
  expansions = 0;
  startNode = -1;
  goalNode = -1;
  goalColumn = 0;
  goalRow = 0;
  goalY = 0;
  /** The node the search ended on; -1 while it is still running. */
  endNode = -1;
  /** Set by `finishRoute`: did it reach the goal, and how high does it end. */
  reachedGoal = false;
  routeEndY = 0;
  /** The lattice generation it was begun on (`NavGrid`'s `generation`). */
  generation = -1;
  /** Her own route ({@link NavGrid.findRoute}'s `free`): hops allowed. */
  free = false;
  /** Leaves room for other visitors, and the cells they are about in, as {@link NavGrid}'s `markVisitors` left them when it began. */
  passing = false;
  busy = new Uint8Array(0);
  readonly busyCells: number[] = [];
  /** Begun on a closed node, so it may step out of the closures ({@link CLOSED_COST}). */
  leaves = false;

  /**
   * Room for a lattice of `nodes` nodes, allocated `capacity` long when it
   * must grow — the rule the grid's own search arrays always followed, so a
   * heap here is exactly as long as the one a whole search would have had.
   */
  fit(nodes: number, capacity: number): void {
    if (this.gScore.length >= nodes) return;
    this.gScore = new Float32Array(capacity);
    this.fScore = new Float32Array(capacity);
    this.cameFrom = new Int32Array(capacity);
    this.cameVia = new Int32Array(capacity);
    this.state = new Uint8Array(capacity);
    this.heap = new Int32Array(capacity);
  }
}

/**
 * One build's working set over a rectangle of the grid's cells (`NavGrid`'s
 * `lay`): the floors each cell's plumb line meets, merged into levels, and
 * which levels a piece of the world shuts. A whole build lays the whole
 * lattice; a patch lays only the cells round a change.
 */
interface Lay {
  readonly fromX: number;
  readonly fromZ: number;
  readonly width: number;
  readonly depth: number;
  /** Which `RouteShapes` epoch its floor and piece numbers are from. */
  readonly epoch: number;
  phase: number;
  cursor: number;
  /** Per cell of the rectangle: its first raw floor height, -1 for none. */
  readonly head: Int32Array;
  rawY: Float64Array;
  rawNext: Int32Array;
  raws: number;
  /** Per cell: where its levels start in `y`; one more for the end. */
  readonly start: Int32Array;
  y: Float32Array;
  up: Float32Array;
  /** Per level: how far a step lifts her off it ({@link NavGrid.liftLevels}), along up. */
  lift: Float32Array;
  /** Per level: which of the cell's samples a piece of the world shuts, a bit each ({@link SAMPLE_X}); {@link SHUT} when all are. */
  shut: Uint16Array;
  /** Per level shut at every sample: the fine point ({@link FINE}) her body fits at, as a stand-point number; 0 for none. */
  stand: Uint8Array;
  /** Per cell of the whole grid: 1 where the space's edge takes the ground off the map (`stampBoundary`). */
  readonly edged: Uint8Array;
  count: number;
  /** The stands as saved with the park, when they are read rather than worked out ({@link SavedLay}). */
  codes: Uint8Array | null;
  readonly floors: number[];
  readonly pieces: number[];
}

/** A cell's raw floor heights, sorted, while its levels are merged. */
let _column = new Float64Array(64);
/** A sheet cut to a band, as `(a, b)` points. */
const _sheet = new Float64Array(16);
/** No cut yet: {@link NavGrid.layPiece}'s starting point before it asks for one. */
const _noCut = new Float32Array(0);

/** How a {@link NavGrid} reads the world, beyond the body it is for. */
export interface NavGridOptions {
  /**
   * **Her own map** (`playerLattice.ts`): a closure (the railway's corridor,
   * the ferris cars' deck) is ground she may stand on and walk, at
   * {@link CLOSED_COST} times its price, instead of ground that is not on the
   * map. Every other map — the crowd's, the park generator's — keeps them shut.
   */
  readonly roam?: boolean;
  /** What walking costs on this map; everybody who walks the park goes by {@link WALKER_PRICES}. */
  readonly prices?: RoutePrices;
  /** The answer this map of the garden is saved under with the park (`prebuilt/answers.ts`). */
  readonly saved?: 'kidsLattice' | 'herLattice';
}

/** What a route is chosen by. A metre down the middle of a path is 1, always: the search's estimate is worked out on it. */
export interface RoutePrices {
  /** A metre on the grass. */
  readonly grass: number;
  /** A metre along a path's edge. */
  readonly edge: number;
  /** A metre through a bush's leaves (`world/leaves.ts`). */
  readonly leaves: number;
  /** How much dearer a straight line may be than the corners it cuts ({@link SMOOTH_CORNER_TOLERANCE}). */
  readonly cornerSlack: number;
}

/** What walking costs her, the children, the pets and everybody else in the park. */
export const WALKER_PRICES: RoutePrices = { grass: OFF_PATH_COST_MULTIPLIER, edge: PATH_EDGE_COST_MULTIPLIER, leaves: LEAVES_COST_MULTIPLIER, cornerSlack: SMOOTH_CORNER_TOLERANCE };

export class NavGrid {
  private cells = 0;
  private originX = 0;
  private originZ = 0;

  /** Per cell: 1 where nothing can stand (off the map, or every level shut). */
  private blocked = new Uint8Array(0);
  /** Per cell, while a whole lattice is laid: 1 where the space's edge takes the ground off the map (`stampBoundary`). */
  private edged = new Uint8Array(0);
  /** What each cell's ground is: 0, {@link EDGE} or {@link MIDDLE}. */
  private paved = new Uint8Array(0);
  /** Per cell: 1 in a bush's leaves, off the paving ({@link stampLeaves}). */
  private leafy = new Uint8Array(0);
  /** How far each paved cell is from unpaved ground, decimetres: which side of a path it is on, asked near other visitors ({@link passingCost}). */
  private pavedDepth = new Uint8Array(0);
  /** The visitors the search in hand leaves room for ({@link markVisitors}); `null` for one that leaves none. */
  private busy: Uint8Array | null = null;
  /** What a metre of each costs, by that number. */
  private readonly prices: readonly number[];
  private readonly leavesPrice: number;
  private readonly cornerSlack: number;
  private readonly jumpCost: number;
  private flatCost: number;
  private levelStart = new Int32Array(0);
  private nodeHeight = new Float32Array(0);
  /** Each node's height along up ({@link heightAlongUp}) at its cell's centre: what a step is measured in. */
  private nodeUp = new Float32Array(0);
  private nodeCell = new Int32Array(0);
  /** Each node's stand point in its cell: which sample ({@link SAMPLE_X}) her body fits at, nearest the centre. 0 is the centre. */
  private nodeSample = new Uint8Array(0);
  private nodeCount = 0;

  private readonly syncSearch = new SearchContext();
  private queuedSearch: SearchContext | null = null;
  private queuedFor: RouteRequest | null = null;
  private queuedSerial = -1;
  private generation = 0;

  private path = new Int32Array(0);
  private pathVia = new Int32Array(0);
  private pointX = new Float32Array(0);
  private pointZ = new Float32Array(0);
  private pointY = new Float32Array(0);
  /** Per smoothing point: 1 for a connector's own walk path, which is emitted as declared and never pulled across. */
  private pointRigid = new Uint8Array(0);
  /** Per smoothing point: 1 where she lands a hop — rigid too, so no chord is pulled across the jump. */
  private pointJump = new Uint8Array(0);
  /** The last route's waypoints: 1 for each she reaches by a hop from the one before ({@link lastRouteJumps}). */
  private readonly routeJumps = new Uint8Array(MAX_ROUTE_WAYPOINTS);
  /** The last route's waypoints' heights ({@link lastRouteHeights}). */
  private readonly routeHeights = new Float32Array(MAX_ROUTE_WAYPOINTS);

  private connectorEdges = new Map<number, ConnectorEdge[]>();
  private builtConnectors: readonly RouteConnector[] = [];

  private built = false;
  private builtBoundary: ParkBoundary | null = null;
  private builtRevision = -1;

  /** The lattice of the space she was last in, kept for coming back (a grid that follows her only). */
  private shelf: ShelvedLattice | null = null;

  private reachedGoal = false;
  private routeEndY = 0;

  private readonly physics: Physics;
  private readonly body: BodyShape;
  private readonly spaceOf: () => ParkBoundary;
  /** True for a grid laid over one space for good; false for one that follows the space she is in. */
  private readonly pinned: boolean;
  private readonly connectors: () => readonly RouteConnector[];
  /** {@link NavGridOptions.roam}: closures are dear ground, not off the map. */
  private readonly roam: boolean;
  private windowAround: { readonly x: number; readonly z: number; readonly half: number } | null = null;

  /**
   * A grid of just the `2 * half + 1` cells square round `(x, z)` — the very
   * cells of the space's own lattice there, so every answer it gives is the
   * one the whole lattice would. For an instrument that asks about one spot
   * and should not pay for the whole park.
   */
  static around(
    physics: Physics,
    body: BodyShape,
    space: ParkBoundary | (() => ParkBoundary),
    connectors: () => readonly RouteConnector[],
    x: number,
    z: number,
    half: number,
  ): NavGrid {
    const grid = new NavGrid(physics, body, space, connectors);
    grid.windowAround = { x, z, half };
    return grid;
  }

  /**
   * @param physics The world whose still solids and floors are the map.
   * @param body The walker the map is for: her radius and height.
   * @param space The space to lay it over — a boundary for good, or a
   *   function for a grid that follows whichever space she is in (her own
   *   grid), which keeps the last space's lattice on a shelf for coming back.
   * @param connectors The declared ways between levels (see the file comment).
   */
  constructor(
    physics: Physics,
    body: BodyShape,
    space: ParkBoundary | (() => ParkBoundary),
    connectors: () => readonly RouteConnector[] = () => [],
    options: NavGridOptions = {},
  ) {
    this.physics = physics;
    this.body = body;
    this.roam = options.roam === true;
    this.saved = options.saved ?? null;
    const { grass, edge, leaves, cornerSlack } = options.prices ?? WALKER_PRICES;
    this.prices = [grass, edge, 1];
    this.leavesPrice = leaves;
    this.cornerSlack = cornerSlack;
    this.jumpCost = JUMP_COST * grass;
    this.flatCost = grass;
    if (typeof space === 'function') {
      this.spaceOf = space;
      this.pinned = false;
    } else {
      this.spaceOf = () => space;
      this.pinned = true;
    }
    this.connectors = connectors;
  }

  /** Whether the most recent {@link findRoute} ended on its goal rather than as near as it could get. */
  get lastRouteReachedGoal(): boolean {
    return this.reachedGoal;
  }

  /** The height the most recent {@link findRoute} ends at. */
  get lastRouteEndY(): number {
    return this.routeEndY;
  }

  /**
   * Per waypoint of the most recent {@link findRoute}: 1 where she gets to it
   * from the waypoint before by a hop — press jump at that one, land on this.
   * Only ever set on a `free` route.
   */
  get lastRouteJumps(): Uint8Array {
    return this.routeJumps;
  }

  /** Per waypoint of the most recent {@link findRoute}: the height of the floor it stands on. */
  get lastRouteHeights(): Float32Array {
    return this.routeHeights;
  }

  /**
   * A route from `(startX, startY, startZ)` to `(goalX, goalY, goalZ)`, written
   * into `out` as `x, z` pairs; returns how many waypoints. The heights pick
   * which level of a cell is meant — the floor she is on, the floor tapped.
   * 0 when there is no lattice covering where she is.
   *
   * `free` is her own route, to a place she tapped: it may hop
   * ({@link JUMP_RISE}), and says where in {@link lastRouteJumps}. Everyone
   * else — her companions, the crowd — walks.
   */
  findRoute(
    startX: number,
    startZ: number,
    startY: number,
    goalX: number,
    goalZ: number,
    goalY: number,
    out: Float32Array,
    free = false,
    passing = false,
  ): number {
    this.reachedGoal = false;
    this.routeEndY = startY;
    this.routeJumps.fill(0);
    if (!this.ensureLattice()) return 0;
    const search = this.syncSearch;
    search.free = free;
    search.passing = passing;
    if (!this.beginRoute(search, startX, startZ, startY, goalX, goalZ, goalY)) return 0;
    this.stepSearch(search, Infinity);
    const count = this.finishRoute(search, startX, startZ, startY, goalX, goalZ, out);
    this.reachedGoal = search.reachedGoal;
    this.routeEndY = search.routeEndY;
    return count;
  }

  /**
   * Moves a queued request (`routeScheduler.ts`) on until `deadline`: the
   * lattice laid a slice at a time first, then the search a chunk at a time.
   * Returns true once the request is answered.
   */
  advanceRequest(request: RouteRequest, deadline: number): boolean {
    // The lattice first: a request is never answered from a half-laid one,
    // and never makes one whole in a single task either.
    if (!this.latticeReady()) {
      const left = deadline - performance.now();
      if (!(left > 0)) return false;
      const ready = this.warm(left);
      if (!ready) {
        // Nothing being laid and nothing laid: a space with no extent, which is
        // `findRoute`'s "no lattice covering the start" — answered as it is.
        if (!this.pendingBuild && !this.built) return this.answer(request, 0, false, request.startY);
        return false;
      }
    }

    let search = this.queuedSearch;
    if (!search) {
      search = new SearchContext();
      search.fit(this.nodeCount, this.nodeHeight.length);
      this.queuedSearch = search;
    }
    if (this.queuedFor !== request || this.queuedSerial !== request.serial || search.generation !== this.generation) {
      search.fit(this.nodeCount, this.nodeHeight.length);
      this.queuedFor = request;
      this.queuedSerial = request.serial;
      search.free = request.free;
      search.passing = request.passing;
      if (!this.beginRoute(search, request.startX, request.startZ, request.startY, request.goalX, request.goalZ, request.goalY)) {
        this.queuedFor = null;
        return this.answer(request, 0, false, request.startY);
      }
      request.begins += 1;
    }
    if (!this.stepSearch(search, deadline)) return false;
    const count = this.finishRoute(search, request.startX, request.startZ, request.startY, request.goalX, request.goalZ, request.out);
    this.queuedFor = null;
    request.jumps.set(this.routeJumps);
    request.heights.set(this.routeHeights);
    request.expansions = search.expansions;
    return this.answer(request, count, search.reachedGoal, search.routeEndY);
  }

  private answer(request: RouteRequest, count: number, reachedGoal: boolean, endY: number): boolean {
    request.count = count;
    request.reachedGoal = reachedGoal;
    request.endY = endY;
    return true;
  }

  /** The physics world's revision, with anything waiting to be built in it built. */
  private revisionNow(): number {
    this.physics.flush();
    return this.physics.revision;
  }

  private latticeReady(): boolean {
    return this.built && this.pendingBuild === null && this.builtBoundary === this.spaceOf() && this.builtRevision === this.revisionNow();
  }

  private beginRoute(
    search: SearchContext,
    startX: number,
    startZ: number,
    startY: number,
    goalX: number,
    goalZ: number,
    goalY: number,
  ): boolean {
    const startCell = this.cellAt(startX, startZ);
    if (startCell < 0) return false;
    // Standing inside something — squeezed against a wall, or dropped in by a
    // ride — or on a level that is not a node: route from the nearest place
    // she could stand at her own height instead; the walk out of the overlap
    // is the character controller's job and it is already doing it.
    const startNode = this.startNodeNear(startCell, startY, search.free);
    if (startNode < 0) return false;

    const goalCell = this.cellAt(goalX, goalZ);
    // A goal off the edge of the lattice is not "unreachable", it is
    // unknowable. Say so, and let the caller fall back.
    if (goalCell < 0) return false;
    const goalNode = this.goalNodeFor(goalCell, goalX, goalZ, goalY, search.free);
    // Searched towards the node it aims for, which may stand in the next cell.
    const aimCell = goalNode >= 0 ? (this.nodeCell[goalNode] ?? goalCell) : goalCell;

    search.leaves = this.isClosed(startNode);
    this.markVisitors(search, startX, startZ, startY);
    this.beginSearch(search, startNode, goalNode, aimCell, goalY);
    return true;
  }

  /**
   * The node a walker at `(cell, y)` starts from: a level of her own cell
   * within {@link MAX_LEVEL_GAP} of her, or failing that the nearest cell
   * that has one; failing that (she is somewhere the map has no floor at her
   * height), the nearest level of the nearest cell anyone can stand in.
   *
   * Off her own cell, a node with no step out of it is passed over while any
   * other in its ring has one: a sliver her body fits at the very edge of
   * the railway's corridor, walled in by it, is somewhere to stand and
   * nowhere to start a walk from (`check:tap-dash`'s park 5 pin, which
   * starts on the track side of the fence, began on one and went nowhere).
   */
  private startNodeNear(cell: number, y: number, free = false): number {
    const cx = cell % this.cells;
    const cz = (cell - cx) / this.cells;
    for (let ring = 0; ring <= START_SEARCH_RINGS; ring += 1) {
      let best = -1;
      let bestGap = Infinity;
      for (let dz = -ring; dz <= ring; dz += 1) {
        const z = cz + dz;
        if (z < 0 || z >= this.cells) continue;
        const edge = Math.abs(dz) === ring;
        for (let dx = -ring; dx <= ring; dx += edge || ring === 0 ? 1 : 2 * ring) {
          const x = cx + dx;
          if (x < 0 || x >= this.cells) continue;
          const candidate = z * this.cells + x;
          if (this.blocked[candidate] === 1) continue;
          const node = this.nodeNearest(candidate, y);
          if (node < 0) continue;
          // A dead end ranks behind every node with a way out of it.
          const gap = Math.abs((this.nodeHeight[node] ?? 0) - y) + (ring > 0 && !this.hasStep(node, free) ? DEAD_END_RANK : 0);
          if (gap - (gap >= DEAD_END_RANK ? DEAD_END_RANK : 0) <= MAX_LEVEL_GAP && gap < bestGap) {
            bestGap = gap;
            best = node;
          }
        }
      }
      if (best >= 0) return best;
    }
    const open = this.blocked[cell] === 1 ? this.nearestFreeCell(cell) : cell;
    return open < 0 ? -1 : this.nodeNearest(open, y);
  }

  private finishRoute(
    search: SearchContext,
    startX: number,
    startZ: number,
    startY: number,
    goalX: number,
    goalZ: number,
    out: Float32Array,
  ): number {
    const endNode = search.endNode;
    const goalNode = search.goalNode;
    // Reaching the goal *node* is reaching the goal when the node stands in
    // the goal's own cell ({@link goalNodeFor}), so the level agreement is
    // already in the choice — a caller who only knows "somewhere on the
    // ground" still gets an honest yes on a hilltop whose one level is the
    // hill. A node beside it, on its floor, is where she stands because her
    // body does not fit on the spot: the route ends there, short of the spot,
    // as a route to a counter always has. Ending on the spot instead walked
    // her into the rail beside it, and every re-plan from there sent her back
    // to the stand point and into the rail again, for good.
    search.reachedGoal = endNode === goalNode && goalNode >= 0 && this.nodeCell[goalNode] === this.cellAt(goalX, goalZ);
    // A node's height is its level at the **cell centre**, up to 0.35 m from
    // the goal itself, and a reached route's last waypoint is the goal, not the
    // centre. On anything but level ground those are different heights (the
    // fountain's tilted basin, a slope). So a reached route reports the floor
    // under the goal nearest the goal node's level: the surface a walker
    // standing on that node meets as she steps across to it.
    const nodeY = this.nodeHeight[endNode] ?? startY;
    search.routeEndY = search.reachedGoal ? this.floorNear(goalX, goalZ, nodeY) : nodeY;

    const pathLength = this.reconstruct(search, search.startNode, endNode);
    this.busy = search.busyCells.length > 0 ? search.busy : null;
    const count = this.smooth(startX, startZ, startY, goalX, goalZ, pathLength, search.reachedGoal, search.routeEndY, out);
    this.busy = null;
    return count;
  }

  /**
   * The floor the physics world has under `(x, z)` nearest to `y`, within a
   * step of it; `y` itself if there is none. Read straight off the floors, not
   * the lattice's cell centres.
   */
  floorNear(x: number, z: number, y: number): number {
    const shapes = RouteShapes.of(this.physics);
    const d = shapes.floor.data;
    let best = y;
    let bestGap = MAX_STEP;
    shapes.forEachFloor(x, z, x, z, (f) => {
      const height = plumbHeight(d, f * 9, x, z);
      if (height === null) return;
      const gap = Math.abs(height - y);
      if (gap <= bestGap) {
        bestGap = gap;
        best = height;
      }
    });
    return best;
  }

  /**
   * The highest floor the physics world has under `(x, z)` no more than a
   * step above `y` — what a walker reached from height `y` would be standing
   * on there — or `-Infinity` if there is none. What a tap is picked against
   * (`pickWalkable.ts`).
   */
  floorBelow(x: number, z: number, y: number): number {
    const shapes = RouteShapes.of(this.physics);
    const d = shapes.floor.data;
    const ceiling = y + MAX_STEP;
    let best = -Infinity;
    shapes.forEachFloor(x, z, x, z, (f) => {
      const height = plumbHeight(d, f * 9, x, z);
      if (height !== null && height <= ceiling && height > best) best = height;
    });
    return best;
  }

  /**
   * Can a walker stand at `(x, z)` on a level within {@link MAX_LEVEL_GAP} of
   * `y`? Asked of the lattice: a cell centre's answer, for the cell holding
   * the point.
   */
  canStandAt(x: number, z: number, y: number): boolean {
    if (!this.ensureLattice()) return false;
    const cell = this.cellAt(x, z);
    if (cell < 0) return false;
    const node = this.standableNodeIn(cell, y);
    return node >= 0 && Math.abs((this.nodeHeight[node] ?? 0) - y) <= MAX_LEVEL_GAP;
  }

  /**
   * Is `(x, z)`, on a level within {@link MAX_LEVEL_GAP} of `y`, somewhere a
   * walker can stand **that a route may pass through** — so not ground a
   * closure keeps routes off, which her own map keeps ({@link CLOSED_COST})?
   */
  isOpenAt(x: number, z: number, y: number): boolean {
    return this.canStandAt(x, z, y) && !this.isClosed(this.standableNodeIn(this.cellAt(x, z), y));
  }

  /**
   * The levels of the cell holding `(x, z)` — every height a walker of this
   * size can stand at there, highest first. Empty off the lattice. For the
   * instruments, which ask what the map says about one spot, and for
   * `PoiGraph`, which stands its seeds on the level the flood reaches.
   */
  levelsAt(x: number, z: number): number[] {
    if (!this.ensureLattice()) return [];
    const cell = this.cellAt(x, z);
    if (cell < 0) return [];
    const levels: number[] = [];
    for (let node = this.levelStart[cell] ?? 0; node < (this.levelStart[cell + 1] ?? 0); node += 1) levels.push(this.nodeHeight[node] ?? 0);
    return levels;
  }

  /**
   * **Can a walker standing at `(fromX, fromZ, fromY)` walk to `(x, z)` on a
   * level within {@link MAX_LEVEL_GAP} of `y`?** — to the node a route there
   * would aim for ({@link goalNodeFor}). One flood from her over the lattice
   * {@link findRoute} searches, kept for as long as the lattice is unchanged
   * and she is somewhere it reached — so a run of taps floods once. What a tap
   * asks of each surface its ray meets (`pickWalkable.ts`): a roof she could
   * stand on is no place a tap sends her if there is no way up to it.
   *
   * The flood is laid ahead of the tap, from {@link reachAnchor}, with the
   * route budget a frame has left ({@link warmReach}); asked before it is done,
   * it is finished here.
   */
  canReach(fromX: number, fromZ: number, fromY: number, x: number, z: number, y: number): boolean {
    if (!this.ensureLattice()) return false;
    const cell = this.cellAt(x, z);
    if (cell < 0) return false;
    const node = this.goalNodeFor(cell, x, z, y, true);
    if (node < 0 || Math.abs((this.nodeHeight[node] ?? 0) - y) > MAX_LEVEL_GAP) return false;
    const flood = this.advanceReach(fromX, fromZ, fromY, Infinity);
    return flood !== null && flood.reached[node] === 1;
  }

  /**
   * **The nearest place to `(x, z)` she can get to and stand**, however far off
   * it is: what a tap on the park map walks her to. The spot itself where there
   * is somewhere to stand in its cell, else the middle of the nearest cell.
   * Never ground a closure keeps routes off (the railway), and not up on
   * something (a slide, a ride's track) when there is ground (`groundAt`) under
   * or beside it ({@link TOP_RANK}), but for a path's bridge. On two floors of
   * one cell, the lower.
   *
   * `'wait'` while the lattice or {@link canReach}'s flood is still being laid
   * and `deadline` has passed — the frames' own budget is laying it
   * ({@link warmReach}), so ask again next frame; `null` when she is nowhere a
   * walk could start.
   */
  nearestReachable(fromX: number, fromZ: number, fromY: number, x: number, z: number, groundAt: (x: number, z: number) => number, deadline = Infinity): { x: number; y: number; z: number } | null | 'wait' {
    if (deadline === Infinity ? !this.ensureLattice() : !this.latticeReady()) return deadline === Infinity ? null : 'wait';
    const fromCell = this.cellAt(fromX, fromZ);
    if (fromCell < 0 || this.startNodeNear(fromCell, fromY, true) < 0) return null;
    const flood = this.advanceReach(fromX, fromZ, fromY, deadline);
    if (!flood) return 'wait';
    const cx = this.columnOf(x);
    const cz = this.rowOf(z);
    let best = -1;
    let bestScore = Infinity;
    for (let ring = 0; ring <= this.cells * 2 && (ring - 1) * CELL <= bestScore; ring += 1) {
      for (let dz = -ring; dz <= ring; dz += 1) {
        const row = cz + dz;
        if (row < 0 || row >= this.cells) continue;
        for (let dx = -ring; dx <= ring; dx += Math.abs(dz) === ring || ring === 0 ? 1 : 2 * ring) {
          const column = cx + dx;
          if (column < 0 || column >= this.cells) continue;
          const cell = row * this.cells + column;
          for (let node = this.levelStart[cell] ?? 0; node < (this.levelStart[cell + 1] ?? 0); node += 1) {
            if (flood.reached[node] !== 1 || this.isClosed(node)) continue;
            const nodeX = this.nodeX(node);
            const nodeZ = this.nodeZ(node);
            const height = this.nodeHeight[node] ?? 0;
            const up = this.paved[cell] === 0 && height - groundAt(nodeX, nodeZ) > MAX_LEVEL_GAP;
            const score = (ring === 0 ? 0 : Math.hypot(nodeX - x, nodeZ - z)) + (up ? TOP_RANK : 0);
            if (score > bestScore || (score === bestScore && height >= (this.nodeHeight[best] ?? 0))) continue;
            best = node;
            bestScore = score;
          }
        }
      }
    }
    if (best < 0) return null;
    const own = this.nodeCell[best] === cz * this.cells + cx;
    return { x: own ? x : this.nodeX(best), y: this.nodeHeight[best] ?? 0, z: own ? z : this.nodeZ(best) };
  }

  /**
   * **The node a route to `(x, z)` at height `y` aims for** — the one owner of
   * that question, for {@link findRoute} and {@link canReach}:
   *
   * 1. the level of the cell holding the point within {@link MAX_LEVEL_GAP} of
   *    `y`, if it has one with a step out of it;
   * 2. failing that, **the stand point beside it on its own floor**
   *    ({@link standPointBeside}) — the lattice is fattened by her body, so a
   *    floor within her radius of a railing has no stand point of its own:
   *    the cell has no level at all, or only the floor under it, or (merged
   *    within a step, highest first) only the rail's top, a sliver with no
   *    step out of it;
   * 3. failing that, the cell's level nearest `y`, whatever its height: a
   *    caller who only knows "somewhere on the ground" still gets an honest
   *    yes on a hilltop whose one level is the hill.
   *
   * Before (2), a spot on the Skyride's entry deck by its inner rail, where the
   * waiting car stands, took (3): the ground three metres under it. A route
   * walked her under the deck to the spot below and called it reached, and a
   * tap there stopped her under the deck (seed 5, 19 Dec 2026). A stand point
   * beside is not the spot: a route to it ends there, short ({@link finishRoute}).
   */
  private goalNodeFor(cell: number, x: number, z: number, y: number, free = false): number {
    const own = this.standableNodeIn(cell, y);
    if (own >= 0 && Math.abs((this.nodeHeight[own] ?? 0) - y) <= MAX_LEVEL_GAP && this.hasStep(own, free)) return own;
    const beside = this.standPointBeside(cell, x, z, y, free);
    return beside >= 0 ? beside : own;
  }

  /**
   * The nearest node to `(x, z)` within her body's reach of it
   * (`body.radius` and a cell), on a level within {@link MAX_LEVEL_GAP} of `y`,
   * that a foot could walk to from the point over floor ({@link floorJoins}),
   * and that has a step out of it: where she stands to be at a spot her body
   * does not fit on. A node with no step out is passed over, as
   * {@link startNodeNear} passes one — a sliver her body fits at a rail's
   * very edge is somewhere to stand and nowhere a walk arrives. -1 for none.
   */
  private standPointBeside(cell: number, x: number, z: number, y: number, free = false): number {
    const reach = this.body.radius + CELL;
    const cx = cell % this.cells;
    const cz = (cell - cx) / this.cells;
    const rings = Math.ceil(reach * INVERSE_CELL);
    let best = -1;
    let bestDistance = reach;
    for (let dz = -rings; dz <= rings; dz += 1) {
      const rz = cz + dz;
      if (rz < 0 || rz >= this.cells) continue;
      for (let dx = -rings; dx <= rings; dx += 1) {
        const rx = cx + dx;
        if (rx < 0 || rx >= this.cells) continue;
        const candidate = rz * this.cells + rx;
        if (this.blocked[candidate] === 1) continue;
        for (let node = this.levelStart[candidate] ?? 0; node < (this.levelStart[candidate + 1] ?? 0); node += 1) {
          const height = this.nodeHeight[node] ?? 0;
          if (Math.abs(height - y) > MAX_LEVEL_GAP) continue;
          const standX = this.nodeX(node);
          const standZ = this.nodeZ(node);
          const distance = Math.hypot(standX - x, standZ - z);
          if (distance > bestDistance) continue;
          if (!this.floorJoins(x, z, y, standX, standZ, height) || !this.hasStep(node, free)) continue;
          best = node;
          bestDistance = distance;
        }
      }
    }
    return best;
  }

  /**
   * Is there floor all the way from `(ax, az)` at height `ay` to `(bx, bz)` at
   * `by` — followed sample by sample, half a cell apart, on the floor nearest
   * the last, never more than a step from it — the floor a foot would walk,
   * ignoring the body over it? So a stand point only stands in for a spot on
   * the same floor ({@link standPointBeside}): a rail's top a metre over the
   * deck is not the deck beside it, nor the ground under a deck the deck.
   * Nearest, not highest: the highest within a step climbs a railing bar by
   * bar and loses the deck it started on.
   */
  private floorJoins(ax: number, az: number, ay: number, bx: number, bz: number, by: number): boolean {
    const shapes = RouteShapes.of(this.physics);
    const d = shapes.floor.data;
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL * 0.5)));
    let height = ay;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      let next = Number.NaN;
      let nearest = MAX_STEP;
      shapes.forEachFloor(x, z, x, z, (f) => {
        const floor = plumbHeight(d, f * 9, x, z);
        if (floor === null) return;
        const gap = Math.abs(floor - height);
        if (gap <= nearest) {
          nearest = gap;
          next = floor;
        }
      });
      if (Number.isNaN(next)) return false;
      height = next;
    }
    return Math.abs(height - by) <= MAX_LEVEL_GAP;
  }

  /**
   * **Who {@link canReach} floods from before anyone asks**: her live position
   * (`TapNavigator`). Unset, the flood waits for the first question.
   */
  reachAnchor: { readonly x: number; readonly y: number; readonly z: number } | null = null;

  /**
   * Floods on from {@link reachAnchor} until `deadline`, for the route
   * scheduler once its queue is answered: a whole park's flood is ~100 ms the
   * first time (every off-centre step walked against the world), far past a
   * frame, so it is laid here in slices rather than in the frame she taps.
   * Nothing to do once the flood of this lattice is finished.
   */
  warmReach(deadline: number): void {
    const anchor = this.reachAnchor;
    if (!anchor || !this.latticeReady()) return;
    const flood = this.reach;
    if (flood && flood.generation === this.generation && floodDone(flood)) return;
    this.advanceReach(anchor.x, anchor.z, anchor.y, deadline);
  }

  /**
   * The flood {@link canReach} reads, moved on until `deadline`: begun afresh
   * when the lattice has changed, or when a finished one does not hold her.
   * Returns it once finished and holding her; null if unfinished, or if there
   * is nowhere to start from.
   */
  private advanceReach(fromX: number, fromZ: number, fromY: number, deadline: number): ReachFlood | null {
    const fromCell = this.cellAt(fromX, fromZ);
    if (fromCell < 0) return null;
    const start = this.startNodeNear(fromCell, fromY, true);
    if (start < 0) return null;
    let flood = this.reach;
    const leaves = this.isClosed(start);
    if (!flood || flood.generation !== this.generation || flood.leaves !== leaves || (floodDone(flood) && flood.reached[start] !== 1)) {
      const reached = new Uint8Array(this.nodeCount);
      const stack = new Int32Array(this.nodeCount);
      const order = new Int32Array(this.nodeCount);
      const fresh: ReachFlood = {
        generation: this.generation,
        reached,
        stack,
        top: 0,
        order,
        count: 0,
        hopped: 0,
        leaves,
        visit: (neighbour) => {
          if (reached[neighbour] === 1) return;
          reached[neighbour] = 1;
          stack[fresh.top++] = neighbour;
          order[fresh.count++] = neighbour;
        },
      };
      fresh.visit(start);
      flood = fresh;
      this.reach = flood;
    }
    // The clock is read after every node: one node's steps walked against the
    // world for the first time can cost a tenth of a millisecond, so a slice
    // of 32 overran the frame's budget by 4 ms (`check:nav-frame`).
    // Walking first, all of it; then, a node at a time, the hops out of what
    // walking reached that land somewhere it did not — and on from there.
    while (!floodDone(flood)) {
      if (flood.top > 0) this.forEachStep(flood.stack[--flood.top] ?? 0, flood.visit, false, flood.leaves);
      else this.hopOnward(flood, flood.order[flood.hopped++] ?? 0);
      if (performance.now() >= deadline) return floodDone(flood) && flood.reached[start] === 1 ? flood : null;
    }
    return flood.reached[start] === 1 ? flood : null;
  }

  /** {@link advanceReach}'s hops out of `node`: each to a node the flood has not reached, if the hop is clear. */
  private hopOnward(flood: ReachFlood, node: number): void {
    const sink = !flood.leaves && this.isClosed(node);
    this.forEachHop(node, (to) => {
      if (sink && !this.isClosed(to)) return;
      if (flood.reached[to] !== 1 && this.hopClearOnce(node, to)) flood.visit(to);
    });
  }

  /** {@link canReach}'s flood of the lattice of {@link ReachFlood.generation}. */
  private reach: ReachFlood | null = null;

  private standableNodeIn(cell: number, y: number): number {
    if (this.blocked[cell] === 1) return -1;
    return this.nodeNearest(cell, y);
  }

  // ------------------------------------------------------------- the lattice

  /**
   * Lays the lattice now, in one task, if it is not already laid — for a
   * caller about to ask many questions at once (the layout's doormat probe,
   * the instruments). Returns false when the space has no extent.
   */
  layNow(boundary?: ParkBoundary): boolean {
    return this.ensureLattice(boundary);
  }

  private ensureLattice(boundary: ParkBoundary = this.spaceOf()): boolean {
    const revision = this.revisionNow();
    // A build {@link warm} left part-laid: this asker cannot wait a frame, so
    // the rest of it is laid now — the remainder only, never a fresh start.
    const pending = this.pendingBuild;
    if (pending) {
      if (pending.boundary === boundary) {
        const began = performance.now();
        this.advanceBuild(pending, Infinity);
        const took = performance.now() - began;
        NAV_GRID_BUILDS.fullMs += took;
        NAV_GRID_BUILDS.forced += 1;
        NAV_GRID_BUILDS.worstForcedMs = Math.max(NAV_GRID_BUILDS.worstForcedMs, took);
      } else {
        this.pendingBuild = null;
      }
    }

    // Back in a space she has been in: its lattice comes off the shelf.
    if (!(this.built && this.builtBoundary === boundary)) this.unshelve(boundary);

    if (this.built && this.builtBoundary === boundary) {
      if (this.builtRevision === revision) return true;
      // A solid came or went since this lattice was laid: redo the cells it
      // touched, never the whole space.
      if (NAV_GRID_BUILDS.patching) {
        const began = performance.now();
        if (this.patch(boundary)) {
          const took = performance.now() - began;
          NAV_GRID_BUILDS.patchMs += took;
          NAV_GRID_BUILDS.worstPatchMs = Math.max(NAV_GRID_BUILDS.worstPatchMs, took);
          if (NAV_GRID_BUILDS.verify) this.verifyAgainstWhole(boundary);
          return true;
        }
      }
    } else {
      // Into a new space: the lattice in hand goes on the shelf first.
      this.shelve();
    }

    const began = performance.now();
    this.rebuild(boundary);
    const took = performance.now() - began;
    NAV_GRID_BUILDS.fullMs += took;
    NAV_GRID_BUILDS.worstFullMs = Math.max(NAV_GRID_BUILDS.worstFullMs, took);
    return this.built;
  }

  /** A whole lattice, laid in one task. */
  private rebuild(boundary: ParkBoundary): void {
    this.pendingBuild = null;
    if (!this.frameLattice(boundary)) return;
    const pending: PendingBuild = { boundary, revision: this.revisionNow(), phase: 0, row: 0, lay: null };
    this.advanceBuild(pending, Infinity);
  }

  private frameLattice(boundary: ParkBoundary): boolean {
    // The arrays below are about to be cleared and refilled: any search paused
    // over them is over a lattice that is going.
    this.generation += 1;
    this.laidFrom = null;
    // Sized and centred on the boundary's own extent rather than on a radius
    // about a centre: the park's edge is neither circular nor, for the castle
    // interior, centred on the origin.
    const { minX, maxX, minZ, maxZ } = boundary.extent;
    const centreX = (minX + maxX) / 2;
    const centreZ = (minZ + maxZ) / 2;
    const reach = Math.max(maxX - minX, maxZ - minZ) / 2;
    let side = Math.ceil(((reach + MARGIN) * 2) / CELL);
    if (side <= 0) {
      this.built = false;
      return false;
    }

    // Cell (0, 0)'s centre, half a cell in from the corner of the square.
    this.originX = centreX - (side * CELL) / 2 + CELL / 2;
    this.originZ = centreZ - (side * CELL) / 2 + CELL / 2;
    // A window ({@link NavGrid.around}): the square of those very cells round
    // the one holding its point — its corner on one of them, so every centre
    // here is a centre of the space's own lattice.
    const around = this.windowAround;
    if (around) {
      this.originX += (Math.round((around.x - this.originX) * INVERSE_CELL) - around.half) * CELL;
      this.originZ += (Math.round((around.z - this.originZ) * INVERSE_CELL) - around.half) * CELL;
      side = 2 * around.half + 1;
    }
    this.cells = side;

    const total = side * side;
    if (this.blocked.length !== total) {
      this.blocked = new Uint8Array(total);
      this.paved = new Uint8Array(total);
      this.leafy = new Uint8Array(total);
      this.pavedDepth = new Uint8Array(total);
      this.levelStart = new Int32Array(total + 1);
    } else {
      this.blocked.fill(0);
      this.paved.fill(0);
      this.leafy.fill(0);
      this.pavedDepth.fill(0);
    }
    if (this.edged.length !== total) this.edged = new Uint8Array(total);
    else this.edged.fill(0);
    return true;
  }

  // ------------------------------------------------------- the sliced build

  /**
   * A whole lattice being laid a slice at a time ({@link warm}): which phase it
   * is in, how far through, and the revision of the physics world it began
   * at — a change after that is patched in once it is finished.
   */
  private pendingBuild: PendingBuild | null = null;
  private readonly saved: 'kidsLattice' | 'herLattice' | null;

  /**
   * Lays this grid's lattice **a slice at a time**, at most about `budgetMs`
   * per call, for a caller that can spare a frame's slice but not a long task
   * — the route scheduler, every frame of the cat bus. Returns true once the
   * lattice for the current space is laid and up to date.
   */
  warm(budgetMs: number): boolean {
    const boundary = this.spaceOf();
    const revision = this.revisionNow();
    // Back in a space she has been in: its lattice comes off the shelf, and a
    // half-laid lattice of the space she has just left is dropped.
    if (!(this.built && this.builtBoundary === boundary) && this.pendingBuild?.boundary !== boundary) this.unshelve(boundary);
    if (this.built && this.builtBoundary === boundary) {
      if (this.builtRevision === revision) return true;
      if (NAV_GRID_BUILDS.patching) {
        const began = performance.now();
        if (this.patch(boundary)) {
          const took = performance.now() - began;
          NAV_GRID_BUILDS.patchMs += took;
          NAV_GRID_BUILDS.worstPatchMs = Math.max(NAV_GRID_BUILDS.worstPatchMs, took);
          if (NAV_GRID_BUILDS.verify) this.verifyAgainstWhole(boundary);
          return true;
        }
      }
    }

    const began = performance.now();
    let pending = this.pendingBuild;
    if (!pending || pending.boundary !== boundary) {
      // Into a new space: the lattice in hand goes on the shelf first.
      if (this.builtBoundary !== boundary) this.shelve();
      this.pendingBuild = null;
      this.built = false;
      // Whoever holds a flood of the old lattice must hear that it is gone.
      this.builtBoundary = null;
      this.builtRevision = -1;
      if (!this.frameLattice(boundary)) return false;
      pending = { boundary, revision, phase: 0, row: 0, lay: null };
      this.pendingBuild = pending;
    }
    const done = this.advanceBuild(pending, began + budgetMs);
    const took = performance.now() - began;
    NAV_GRID_BUILDS.fullMs += took;
    NAV_GRID_BUILDS.slices += 1;
    NAV_GRID_BUILDS.worstSliceMs = Math.max(NAV_GRID_BUILDS.worstSliceMs, took);
    if (done) {
      NAV_GRID_BUILDS.sliced += 1;
      if (NAV_GRID_BUILDS.verify && this.builtRevision === this.revisionNow()) this.verifyAgainstWhole(boundary);
    }
    return done && this.builtRevision === this.revisionNow();
  }

  /**
   * Lays `pending` on until `deadline`; true when it is laid. The phases: the
   * boundary, a few rows at a time; the lay (floors, levels, pieces — see
   * {@link layStep}); the paving; the nodes; the connectors.
   */
  private advanceBuild(pending: PendingBuild, deadline: number): boolean {
    const side = this.cells;
    const last = side - 1;
    const boundary = pending.boundary;
    for (;;) {
      if (pending.phase === 0) {
        const to = Math.min(last, pending.row + BUILD_BOUNDARY_ROWS - 1);
        this.stampBoundary(boundary, 0, last, pending.row, to, this.edged);
        pending.row = to + 1;
        if (pending.row > last) pending.phase = 1;
      } else if (pending.phase === 1) {
        const shapes = RouteShapes.of(this.physics);
        let lay = pending.lay;
        // The shapes were read afresh under it (a whole re-read renumbers
        // every piece): lay again from the start.
        if (lay && lay.epoch !== shapes.epoch) lay = null;
        if (!lay) {
          lay = this.beginLay(shapes, 0, last, 0, last, this.edged);
          pending.lay = lay;
          delete pending.from;
        }
        // Where she can stand on each level is the long half of the lay, and a
        // fact about the park: saved with it, for a garden of these very solids.
        const saved = this.saved !== null && boundary === GARDEN_PLAY_BOUNDARY ? this.saved : null;
        if (saved !== null && pending.from === undefined && this.layStep(lay, shapes, deadline, 2)) {
          const from = layFingerprint(lay, shapes);
          let codes: Uint8Array | null = null;
          readAnswer<SavedLay>(saved, (answer) => answer.from === from && (codes = readStands(saved, answer.stands, (lay as Lay).count)) !== null);
          pending.from = from;
          if (codes !== null) {
            lay.codes = codes;
            lay.phase = 6;
          }
        }
        if (this.layStep(lay, shapes, deadline)) {
          if (saved !== null && lay.codes === null && pending.from !== undefined) {
            const codes = Uint8Array.from({ length: lay.count }, (_, level) => standCode(lay as Lay, level) + 1);
            noteAnswer(saved, { from: pending.from, stands: writeStands(saved, codes) });
          }
          pending.phase = 2;
        }
      } else if (pending.phase === 2) {
        this.flatCost = this.stampPaving() ? 1 : (this.prices[0] ?? 1);
        this.stampLeaves();
        pending.phase = 3;
      } else if (pending.phase === 3) {
        const lay = pending.lay;
        if (lay) this.takeNodes(lay);
        pending.lay = null;
        pending.phase = 4;
      } else {
        this.finishBuild(boundary);
        // Stamped with the revision the build began at: a change since is
        // patched in by the next ask.
        this.builtRevision = pending.revision;
        this.pendingBuild = null;
        this.laidFrom = pending.from ?? null;
        NAV_GRID_BUILDS.full += 1;
        return true;
      }
      if (performance.now() >= deadline) return false;
    }
  }

  private finishBuild(boundary: ParkBoundary): void {
    const nodes = this.nodeCount;
    if (this.path.length < nodes) {
      this.path = new Int32Array(this.nodeHeight.length);
      this.pathVia = new Int32Array(this.nodeHeight.length);
    }
    this.syncSearch.fit(nodes, this.nodeHeight.length);
    this.queuedSearch?.fit(nodes, this.nodeHeight.length);
    this.resolveConnectors();
    this.sizePointBuffers();

    this.built = true;
    this.builtBoundary = boundary;
    this.builtRevision = this.revisionNow();
    this.generation += 1;
  }

  // ------------------------------------------------------------- the lay

  /**
   * A lay over cells `fromX..toX`, `fromZ..toZ` — every floor and piece of
   * the physics world that can reach them, listed now so a sliced build
   * reads the same set throughout. `edged` marks cells (of the whole grid)
   * whose ground the space's edge takes off the map: their lowest level is
   * shut before any piece is cut ({@link mergeLevels}).
   */
  private beginLay(shapes: RouteShapes, fromX: number, toX: number, fromZ: number, toZ: number, edged: Uint8Array): Lay {
    const width = toX - fromX + 1;
    const depth = toZ - fromZ + 1;
    const head = new Int32Array(width * depth).fill(-1);
    const minX = this.originX + fromX * CELL;
    const minZ = this.originZ + fromZ * CELL;
    const maxX = this.originX + toX * CELL;
    const maxZ = this.originZ + toZ * CELL;
    const floors: number[] = [];
    shapes.forEachFloor(minX, minZ, maxX, maxZ, (f) => floors.push(f));
    const reach = this.body.radius + SAMPLE_REACH;
    const pieces: number[] = [];
    shapes.forEachPiece(minX - reach, minZ - reach, maxX + reach, maxZ + reach, (p) => pieces.push(p));
    // Solids and closures before sheets: a level a solid shuts is never cut
    // against the sheets round it. Order changes only the speed.
    const kinds = shapes.kind.data;
    pieces.sort((a, b) => (kinds[a] === PIECE_SHEET ? 1 : 0) - (kinds[b] === PIECE_SHEET ? 1 : 0) || a - b);
    return {
      fromX,
      fromZ,
      width,
      depth,
      epoch: shapes.epoch,
      phase: 0,
      cursor: 0,
      head,
      rawY: new Float64Array(Math.max(64, width * depth + 64)),
      rawNext: new Int32Array(Math.max(64, width * depth + 64)),
      raws: 0,
      start: new Int32Array(width * depth + 1),
      y: new Float32Array(Math.max(64, width * depth + 64)),
      up: new Float32Array(Math.max(64, width * depth + 64)),
      lift: new Float32Array(0),
      shut: new Uint16Array(Math.max(64, width * depth + 64)),
      stand: new Uint8Array(Math.max(64, width * depth + 64)),
      edged,
      count: 0,
      codes: null,
      floors,
      pieces,
    };
  }

  /**
   * Moves a lay on until `deadline`; true when it is done. Five passes:
   *
   * 1. **Floors.** Every floor face is dropped onto the cell centres under it:
   *    each meets the plumb line through a centre at one height.
   * 2. **Levels.** Each cell's heights, highest first, with those within a
   *    step of the last one kept merged into it — the higher one speaks, as
   *    she would be standing on it.
   * 3. **Lifts.** How far a step lifts her off each level: the highest level
   *    within a step above it in the four cells beside it ({@link liftLevels}).
   * 4. **Pieces.** Every piece of the world is cut, in its own frame, between
   *    a step over each level (lifted) and the walker's crown (from just over
   *    the level, for a closure), and a level whose centre comes within the
   *    walker's radius of the cut is shut at its centre.
   * 5. **The rest of the cell.** Only for a level shut at its centre, and
   *    not so deep in something that no sample could be clear: every piece
   *    again, at each of the cell's other samples ({@link COARSE_X}). Asked
   *    only where the centre is shut because a node stands at its centre
   *    whenever it can, so nowhere else can an answer change.
   * 6. **Between the samples.** A level shut at every sample, and deep in
   *    nothing: the finer grid ({@link FINE}), against the pieces round it
   *    ({@link refineLevel}).
   */
  private layStep(lay: Lay, shapes: RouteShapes, deadline: number, until = Infinity): boolean {
    for (;;) {
      if (lay.phase >= until) return true;
      if (lay.phase === 0) {
        const stop = Math.min(lay.floors.length, lay.cursor + BUILD_LAY_ITEMS * 8);
        for (let i = lay.cursor; i < stop; i += 1) this.layFloor(lay, shapes, lay.floors[i] ?? 0);
        lay.cursor = stop;
        if (stop >= lay.floors.length) {
          lay.phase = 1;
          lay.cursor = 0;
        }
      } else if (lay.phase === 1) {
        const total = lay.width * lay.depth;
        const stop = Math.min(total, lay.cursor + BUILD_NODE_CELLS);
        for (let i = lay.cursor; i < stop; i += 1) this.mergeLevels(lay, i);
        lay.cursor = stop;
        if (stop >= total) {
          lay.start[total] = lay.count;
          lay.lift = new Float32Array(lay.count);
          lay.phase = 2;
          lay.cursor = 0;
        }
      } else if (lay.phase === 2) {
        const total = lay.width * lay.depth;
        const stop = Math.min(total, lay.cursor + BUILD_NODE_CELLS);
        for (let i = lay.cursor; i < stop; i += 1) this.liftLevels(lay, i);
        lay.cursor = stop;
        if (stop >= total) {
          lay.phase = 3;
          lay.cursor = 0;
        }
      } else if (lay.phase === 3) {
        const stop = Math.min(lay.pieces.length, lay.cursor + BUILD_LAY_ITEMS);
        for (let i = lay.cursor; i < stop; i += 1) this.layPiece(lay, shapes, lay.pieces[i] ?? 0, false);
        lay.cursor = stop;
        if (stop >= lay.pieces.length) {
          lay.phase = 4;
          lay.cursor = 0;
        }
      } else if (lay.phase === 4) {
        const stop = Math.min(lay.pieces.length, lay.cursor + BUILD_LAY_ITEMS);
        for (let i = lay.cursor; i < stop; i += 1) this.layPiece(lay, shapes, lay.pieces[i] ?? 0, true);
        lay.cursor = stop;
        if (stop >= lay.pieces.length) {
          lay.phase = 5;
          lay.cursor = 0;
        }
      } else if (lay.phase === 5) {
        const total = lay.width * lay.depth;
        const stop = Math.min(total, lay.cursor + BUILD_NODE_CELLS);
        for (let at = lay.cursor; at < stop; at += 1) {
          for (let level = lay.start[at] ?? 0; level < (lay.start[at + 1] ?? 0); level += 1) {
            if (((lay.shut[level] ?? 0) & (SHUT | DEEP)) === SHUT) this.refineLevel(lay, shapes, at, level);
          }
        }
        lay.cursor = stop;
        if (stop >= total) {
          lay.phase = 6;
          return true;
        }
      } else {
        return true;
      }
      if (performance.now() >= deadline) return false;
    }
  }

  private layFloor(lay: Lay, shapes: RouteShapes, f: number): void {
    if (shapes.floorLive.data[f] !== 1) return;
    const plan = shapes.floorPlan.data;
    const fromX = Math.max(lay.fromX, Math.ceil((((plan[f * 4] ?? 0) - this.originX) * INVERSE_CELL) - 1e-9));
    const fromZ = Math.max(lay.fromZ, Math.ceil((((plan[f * 4 + 1] ?? 0) - this.originZ) * INVERSE_CELL) - 1e-9));
    const toX = Math.min(lay.fromX + lay.width - 1, Math.floor((((plan[f * 4 + 2] ?? 0) - this.originX) * INVERSE_CELL) + 1e-9));
    const toZ = Math.min(lay.fromZ + lay.depth - 1, Math.floor((((plan[f * 4 + 3] ?? 0) - this.originZ) * INVERSE_CELL) + 1e-9));
    if (toX < fromX || toZ < fromZ) return;
    // The plumb line's meeting with the face, solved once for the face:
    // barycentric (s, t) and the height are each linear in (x, z).
    const d = shapes.floor.data;
    const o = f * 9;
    const ax = d[o] ?? 0;
    const ay = d[o + 1] ?? 0;
    const az = d[o + 2] ?? 0;
    const e1x = (d[o + 3] ?? 0) - ax;
    const e1y = (d[o + 4] ?? 0) - ay;
    const e1z = (d[o + 5] ?? 0) - az;
    const e2x = (d[o + 6] ?? 0) - ax;
    const e2y = (d[o + 7] ?? 0) - ay;
    const e2z = (d[o + 8] ?? 0) - az;
    const den = e1x * e2z - e2x * e1z;
    if (Math.abs(den) < 1e-12) return;
    const inv = 1 / den;
    for (let cz = fromZ; cz <= toZ; cz += 1) {
      const pz = this.originZ + cz * CELL - az;
      const row = (cz - lay.fromZ) * lay.width - lay.fromX;
      for (let cx = fromX; cx <= toX; cx += 1) {
        const at = row + cx;
        const px = this.originX + cx * CELL - ax;
        const fs = (px * e2z - e2x * pz) * inv;
        const ft = (e1x * pz - px * e1z) * inv;
        if (fs < -1e-9 || ft < -1e-9 || fs + ft > 1 + 1e-9) continue;
        const y = ay + fs * e1y + ft * e2y;
        if (lay.raws >= lay.rawY.length) {
          const grownY = new Float64Array(lay.rawY.length * 2);
          grownY.set(lay.rawY);
          lay.rawY = grownY;
          const grownNext = new Int32Array(lay.rawNext.length * 2);
          grownNext.set(lay.rawNext);
          lay.rawNext = grownNext;
        }
        lay.rawY[lay.raws] = y;
        lay.rawNext[lay.raws] = lay.head[at] ?? -1;
        lay.head[at] = lay.raws;
        lay.raws += 1;
      }
    }
  }

  private mergeLevels(lay: Lay, at: number): void {
    lay.start[at] = lay.count;
    let n = 0;
    for (let raw = lay.head[at] ?? -1; raw >= 0; raw = lay.rawNext[raw] ?? -1) {
      if (n >= _column.length) {
        const grown = new Float64Array(_column.length * 2);
        grown.set(_column);
        _column = grown;
      }
      _column[n] = lay.rawY[raw] ?? 0;
      n += 1;
    }
    if (n === 0) return;
    // Highest first: an insertion sort, as a cell meets a handful of floors.
    const column = _column;
    for (let i = 1; i < n; i += 1) {
      const y = column[i] ?? 0;
      let k = i;
      while (k > 0 && (column[k - 1] ?? 0) < y) {
        column[k] = column[k - 1] ?? 0;
        k -= 1;
      }
      column[k] = y;
    }
    const x = this.originX + ((at % lay.width) + lay.fromX) * CELL;
    const z = this.originZ + (Math.floor(at / lay.width) + lay.fromZ) * CELL;
    if (lay.count + MAX_LEVELS_PER_CELL > lay.y.length) {
      const size = lay.y.length * 2;
      const y = new Float32Array(size);
      y.set(lay.y);
      lay.y = y;
      const up = new Float32Array(size);
      up.set(lay.up);
      lay.up = up;
      const shut = new Uint16Array(size);
      shut.set(lay.shut);
      lay.shut = shut;
      lay.stand = new Uint8Array(size);
    }
    let kept = 0;
    let keptUp = 0;
    for (let i = 0; i < n; i += 1) {
      const y = column[i] ?? 0;
      const up = heightAlongUp(x, y, z);
      if (kept > 0 && keptUp - up <= MAX_STEP) continue;
      lay.y[lay.count] = y;
      lay.up[lay.count] = up;
      lay.count += 1;
      kept += 1;
      keptUp = up;
      if (kept >= MAX_LEVELS_PER_CELL) break;
    }
    // Past the space's edge the ground is off the map: the cell's lowest
    // level. Anything raised over it is a floor like any other.
    const cell = (Math.floor(at / lay.width) + lay.fromZ) * this.cells + (at % lay.width) + lay.fromX;
    if (kept > 0 && lay.edged[cell] === 1) lay.shut[lay.count - 1] = SHUT | DEEP;
  }

  /**
   * **How far a step lifts her off each of a cell's levels.** Her body is
   * round, not a flat-bottomed drum: on a stair she rests on the nosing of
   * the tread ahead as much as on her own, and the controller steps her onto
   * anything within a step. So the band a level is cut against starts a step
   * over the highest floor she can be standing on there — her own level, or
   * a level within a step above it in one of the four cells beside it (their
   * centres, half a metre off, are under her). Without it a flight whose
   * treads rise 0.32 m in 0.5 m (the hotel lobby's) shuts the cell under each
   * nosing two treads below, 0.64 m being just over a step, and the stair has
   * no way up it on the map though she climbs it in play.
   *
   * A cell beside the lay's edge sees only the neighbours inside it: a whole
   * lay's edge is off the map, and a patch is laid a cell wider than it keeps.
   */
  private liftLevels(lay: Lay, at: number): void {
    const start = lay.start;
    const first = start[at] ?? 0;
    const end = start[at + 1] ?? 0;
    if (first === end) return;
    const width = lay.width;
    const cx = at % width;
    const cz = (at - cx) / width;
    const ups = lay.up;
    for (let level = first; level < end; level += 1) {
      const up = ups[level] ?? 0;
      let lift = 0;
      // Never past a floor over her own middle: a floor there, lower than her
      // crown, is through her body however a neighbour lifts her. Levels are
      // highest first, and one more than a step apart, so this is the one
      // above (#891, in her suite: the floor under the beds was a node —
      // the mattress a step up in the next cell lifted the band over the bed's
      // own top, 0.64-0.70 m over the floor her middle stood on — and pets
      // were routed into the bed through it).
      const ceiling = level > first ? (ups[level - 1] ?? 0) - up - MAX_STEP - CLOSURE_CLEARANCE : Infinity;
      for (let k = 0; k < 4; k += 1) {
        const nx = cx + (k === 0 ? -1 : k === 1 ? 1 : 0);
        const nz = cz + (k === 2 ? -1 : k === 3 ? 1 : 0);
        if (nx < 0 || nz < 0 || nx >= width || nz >= lay.depth) continue;
        const beside = nz * width + nx;
        for (let other = start[beside] ?? 0; other < (start[beside + 1] ?? 0); other += 1) {
          const rise = (ups[other] ?? 0) - up;
          if (rise > lift && rise <= MAX_STEP) lift = rise;
        }
      }
      lay.lift[level] = Math.max(0, Math.min(lift, ceiling));
    }
  }

  /**
   * Cuts piece `p` against the levels round it: at their centres, or with
   * `samples`, at the rest of each cell whose centre a piece shut ({@link layStep}).
   */
  private layPiece(lay: Lay, shapes: RouteShapes, p: number, samples: boolean): void {
    if (shapes.live.data[p] !== 1) return;
    const kind = shapes.kind.data[p] ?? 0;
    // On her own map a closure shuts nothing: it marks the levels it stands
    // over as closed ({@link CLOSED_LEVEL}), at their centres, and the
    // samples never ask it again.
    const marks = this.roam && kind === PIECE_CLOSURE;
    if (marks && samples) return;
    const radius = this.body.radius;
    // A piece can shut a sample up to {@link SAMPLE_REACH} from its cell's
    // centre: for the samples, the cells it can touch, and the reach of its
    // extent, grow by that.
    const reach = samples ? radius + SAMPLE_REACH : radius;
    const plan = shapes.plan.data;
    const fromX = Math.max(lay.fromX, Math.ceil(((plan[p * 4] ?? 0) - reach - this.originX) * INVERSE_CELL));
    const fromZ = Math.max(lay.fromZ, Math.ceil(((plan[p * 4 + 1] ?? 0) - reach - this.originZ) * INVERSE_CELL));
    const toX = Math.min(lay.fromX + lay.width - 1, Math.floor(((plan[p * 4 + 2] ?? 0) + reach - this.originX) * INVERSE_CELL));
    const toZ = Math.min(lay.fromZ + lay.depth - 1, Math.floor(((plan[p * 4 + 3] ?? 0) + reach - this.originZ) * INVERSE_CELL));
    if (toX < fromX || toZ < fromZ) return;
    const f = shapes.frame.data;
    const o = p * 12;
    const ox = f[o] ?? 0;
    const oy = f[o + 1] ?? 0;
    const oz = f[o + 2] ?? 0;
    const ux = f[o + 3] ?? 0;
    const uy = f[o + 4] ?? 0;
    const uz = f[o + 5] ?? 0;
    const ax = f[o + 6] ?? 0;
    const ay = f[o + 7] ?? 0;
    const az = f[o + 8] ?? 0;
    const bx = f[o + 9] ?? 0;
    const by = f[o + 10] ?? 0;
    const bz = f[o + 11] ?? 0;
    const e = shapes.extent.data;
    const aMin = (e[p * 6] ?? 0) - reach;
    const aMax = (e[p * 6 + 1] ?? 0) + reach;
    const bMin = (e[p * 6 + 2] ?? 0) - reach;
    const bMax = (e[p * 6 + 3] ?? 0) + reach;
    // The band's foot moves with a sample by the piece's lean, at most this much.
    const heightReach = samples ? SAMPLE_REACH * Math.hypot(ux, uz) : 0;
    const hMin = (e[p * 6 + 4] ?? 0) - heightReach;
    const hMax = (e[p * 6 + 5] ?? 0) + heightReach;
    // A closure, and a solid with nothing on it to stand on (a crystal's
    // point: `RouteShapes.floored`), are cut from just over the level: within
    // a step or not, neither is something she steps up onto. Without it a
    // bedside table's top, its lamp standing in the middle, was a node no body
    // could reach: the crystal is within a step of the top, so it was "stepped
    // onto", with no floor on it to step onto (#891, in her suite: a pet
    // routed there and held for good).
    const closure = kind === PIECE_CLOSURE || (kind !== PIECE_SHEET && shapes.floored.data[p] === 0);
    const sheet = kind === PIECE_SHEET;
    const low = closure ? CLOSURE_CLEARANCE : MAX_STEP;
    const span = this.body.height - low;
    const hulls = shapes.hulls.data;
    const hullFrom = shapes.hullFrom.data[p] ?? 0;
    const hullCount = shapes.hullCount.data[p] ?? 0;
    const upright = shapes.upright.data[p] === 1;
    const hLow = e[p * 6 + 4] ?? 0;
    const hHigh = e[p * 6 + 5] ?? 0;
    let lastBucket = NaN;
    let lastCut: Float32Array = _noCut;
    /** How far from `(pa, pb)` this piece's cut between `bottom` and her crown is, in its own frame. */
    const distanceAt = (pa: number, pb: number, bottom: number): number => {
      if (bottom > hHigh || bottom + span < hLow) return Infinity;
      if (sheet) {
        const n = sheetCut(shapes, p, bottom, bottom + span);
        return n === 0 ? Infinity : distanceToPolygon(pa, pb, _sheet, n);
      }
      // Every cut lies inside the whole outline: far from that, far from
      // any cut. And an upright prism's every cut *is* its whole outline.
      const whole = distanceToOutline(pa, pb, hulls, hullCount, hullFrom);
      if (whole > radius || upright || !(bottom > hLow || bottom + span < hHigh)) return whole;
      // The cells round a solid mostly stand at about one height: its
      // cut is made once per {@link CUT_BUCKET} of height and reused,
      // at the bucket's own height so the answer cannot depend on the
      // order the cells are visited in.
      // Kept across lays by the shapes themselves (`RouteShapes.cutOf`).
      const bucket = Math.round(bottom / CUT_BUCKET);
      if (bucket !== lastBucket) {
        lastBucket = bucket;
        lastCut = shapes.cutOf(p, bucket, CUT_BUCKET, span);
      }
      const n = lastCut.length / 2;
      return n === 0 ? Infinity : distanceToOutline(pa, pb, lastCut, n, 0);
    };
    const start = lay.start;
    const shut = lay.shut;
    const levelY = lay.y;
    const lifts = lay.lift;
    for (let cz = fromZ; cz <= toZ; cz += 1) {
      const dz = this.originZ + cz * CELL - oz;
      const hz = dz * uz + low;
      const az0 = dz * az;
      const bz0 = dz * bz;
      const row = (cz - lay.fromZ) * lay.width - lay.fromX;
      for (let cx = fromX; cx <= toX; cx += 1) {
        const at = row + cx;
        const first = start[at] ?? 0;
        const end = start[at + 1] ?? 0;
        if (first === end) continue;
        const dx = this.originX + cx * CELL - ox;
        const hx = dx * ux + hz;
        const ax0 = dx * ax + az0;
        const bx0 = dx * bx + bz0;
        for (let level = first; level < end; level += 1) {
          let mask = shut[level] ?? 0;
          if ((mask & SHUT) === SHUT) continue;
          // The samples are asked only of a level shut at its centre.
          if (samples && (mask & 1) === 0) continue;
          const dy = (levelY[level] ?? 0) - oy;
          // A closure is cut from just over the level whatever lifts her: it
          // is a wall she may not step over.
          const bottom = dy * uy + hx + (closure ? 0 : (lifts[level] ?? 0));
          if (bottom > hMax || bottom + span < hMin) continue;
          const pa = dy * ay + ax0;
          if (pa < aMin || pa > aMax) continue;
          const pb = dy * by + bx0;
          if (pb < bMin || pb > bMax) continue;
          const centre = distanceAt(pa, pb, bottom);
          if (marks) {
            if (centre <= radius) shut[level] = mask | CLOSED_LEVEL;
            continue;
          }
          if (!samples) {
            // So deep in it that no sample of the cell could be clear: shut
            // outright, and never asked again.
            if (centre <= radius - SAMPLE_REACH) shut[level] = SHUT | DEEP;
            else if (centre <= radius) shut[level] = mask | 1;
            continue;
          }
          // Far enough out, none of the cell's samples can be in its way.
          if (centre > radius + SAMPLE_REACH) continue;
          for (let k = 1; k < SAMPLES; k += 1) {
            if ((mask & (1 << k)) !== 0) continue;
            const sx = SAMPLE_X[k] ?? 0;
            const sz = SAMPLE_Z[k] ?? 0;
            if (distanceAt(pa + sx * ax + sz * az, pb + sx * bx + sz * bz, bottom + sx * ux + sz * uz) <= radius) mask |= 1 << k;
          }
          shut[level] = mask;
        }
      }
    }
  }

  /**
   * **Is there anywhere in this cell her body fits, between its samples?**
   * For a level shut at all nine ({@link FINE}): the pieces that can reach
   * the cell, then the fine grid nearest the centre first, until one point
   * is clear of every one of them. Rare — two solids close enough to shut a
   * whole cell between them without either being deep in it — so it asks the
   * world per cell rather than sweeping every piece again.
   */
  private refineLevel(lay: Lay, shapes: RouteShapes, at: number, level: number): void {
    const x = this.originX + ((at % lay.width) + lay.fromX) * CELL;
    const z = this.originZ + (Math.floor(at / lay.width) + lay.fromZ) * CELL;
    const y = lay.y[level] ?? 0;
    const lift = lay.lift[level] ?? 0;
    const radius = this.body.radius;
    const reach = radius + FINE_REACH;
    const near = _near;
    near.length = 0;
    shapes.forEachPiece(x - reach, z - reach, x + reach, z + reach, (p) => {
      if (this.ignores(shapes, p)) return;
      if (pieceDistance(shapes, p, x, z, y, lift, this.body) <= reach) near.push(p);
    });
    for (let k = SAMPLES; k < SAMPLE_X.length; k += 1) {
      const px = x + (SAMPLE_X[k] ?? 0);
      const pz = z + (SAMPLE_Z[k] ?? 0);
      let clear = true;
      for (const p of near) {
        if (pieceDistance(shapes, p, px, pz, y, lift, this.body) <= radius) {
          clear = false;
          break;
        }
      }
      if (clear) {
        lay.stand[level] = k;
        return;
      }
    }
  }

  /** The lattice's nodes, from a whole lay: every level not shut. */
  private takeNodes(lay: Lay): void {
    const total = this.cells * this.cells;
    this.growNodes(lay.count + 64);
    let nodes = 0;
    for (let index = 0; index < total; index += 1) {
      this.levelStart[index] = nodes;
      if (this.blocked[index] === 1) continue;
      const first = lay.start[index] ?? 0;
      const end = lay.start[index + 1] ?? 0;
      for (let level = first; level < end; level += 1) {
        const open = standCode(lay, level);
        if (open < 0) continue;
        this.nodeHeight[nodes] = lay.y[level] ?? 0;
        this.nodeUp[nodes] = lay.up[level] ?? 0;
        this.nodeCell[nodes] = index;
        this.nodeSample[nodes] = open;
        nodes += 1;
      }
      if (nodes === this.levelStart[index]) this.blocked[index] = 1;
    }
    this.levelStart[total] = nodes;
    this.nodeCount = nodes;
  }

  // ------------------------------------------------------------ the shelf

  private capture(boundary: ParkBoundary): ShelvedLattice {
    return {
      boundary,
      revision: this.builtRevision,
      cells: this.cells,
      originX: this.originX,
      originZ: this.originZ,
      blocked: this.blocked,
      paved: this.paved,
      leafy: this.leafy,
      pavedDepth: this.pavedDepth,
      flatCost: this.flatCost,
      levelStart: this.levelStart,
      nodeHeight: this.nodeHeight,
      nodeUp: this.nodeUp,
      nodeCell: this.nodeCell,
      nodeSample: this.nodeSample,
      nodeCount: this.nodeCount,
      connectorEdges: this.connectorEdges,
      builtConnectors: this.builtConnectors,
    };
  }

  /**
   * Puts the lattice in hand on the shelf, for a grid that follows her from
   * space to space: going back to the space she just left (out of the hotel
   * and in again) takes it down again instead of laying it afresh.
   */
  private shelve(): void {
    if (this.pinned || this.windowAround !== null) return;
    if (!this.built || this.builtBoundary === null) return;
    this.shelf = this.capture(this.builtBoundary);
    this.blocked = new Uint8Array(0);
    this.paved = new Uint8Array(0);
    this.leafy = new Uint8Array(0);
    this.pavedDepth = new Uint8Array(0);
    this.levelStart = new Int32Array(0);
    this.nodeHeight = new Float32Array(0);
    this.nodeUp = new Float32Array(0);
    this.nodeCell = new Int32Array(0);
    this.nodeSample = new Uint8Array(0);
    this.nodeCount = 0;
    this.connectorEdges = new Map();
    this.builtConnectors = [];
    this.built = false;
    this.builtBoundary = null;
    this.builtRevision = -1;
    this.generation += 1;
  }

  private unshelve(boundary: ParkBoundary): boolean {
    const shelf = this.shelf;
    if (!shelf || shelf.boundary !== boundary) return false;
    this.shelf = this.built && this.builtBoundary !== null && this.builtBoundary !== boundary ? this.capture(this.builtBoundary) : null;
    this.pendingBuild = null;
    this.cells = shelf.cells;
    this.originX = shelf.originX;
    this.originZ = shelf.originZ;
    this.blocked = shelf.blocked;
    this.paved = shelf.paved;
    this.leafy = shelf.leafy;
    this.pavedDepth = shelf.pavedDepth;
    this.flatCost = shelf.flatCost;
    this.levelStart = shelf.levelStart;
    this.nodeHeight = shelf.nodeHeight;
    this.nodeUp = shelf.nodeUp;
    this.nodeCell = shelf.nodeCell;
    this.nodeSample = shelf.nodeSample;
    this.nodeCount = shelf.nodeCount;
    this.connectorEdges = shelf.connectorEdges;
    this.builtConnectors = shelf.builtConnectors;
    // The search scratch is shared by every lattice this grid holds: grown,
    // never shrunk, to the largest of them.
    if (this.path.length < this.nodeCount) {
      this.path = new Int32Array(this.nodeHeight.length);
      this.pathVia = new Int32Array(this.nodeHeight.length);
    }
    this.syncSearch.fit(this.nodeCount, this.nodeHeight.length);
    this.queuedSearch?.fit(this.nodeCount, this.nodeHeight.length);
    this.sizePointBuffers();
    this.built = true;
    this.builtBoundary = boundary;
    this.builtRevision = shelf.revision;
    this.generation += 1;
    NAV_GRID_BUILDS.unshelved += 1;
    return true;
  }

  /**
   * The soft boundary: every cell outside the space, or within a walker of
   * its edge, has its **ground** off the map — its lowest level, the one the
   * space's edge is drawn on. A floor raised over that ground (a station
   * platform built out over the park wall, a bridge's deck) is a floor like
   * any other: what keeps her off the grass beyond is the solid the world
   * puts there (the garden's leash, a room's walls), and a deck above it has
   * its own rails. Marks what `contains` says is outside, then stamps each
   * segment of `outline()` at the walker's radius (asking `distanceToEdge`
   * per cell scans the spline's 512 vertices per cell, which was 189 ms of a
   * 195 ms build); `mergeLevels` shuts the lowest level of every marked cell.
   * `check:nav-routes`'s band clause compares every cell centre of a
   * solids-free lattice against the per-cell rule.
   */
  private stampBoundary(boundary: ParkBoundary, fromX: number, toX: number, fromZ: number, toZ: number, blocked: Uint8Array): void {
    const side = this.cells;
    const radius = this.body.radius;
    for (let cz = fromZ; cz <= toZ; cz += 1) {
      const z = this.originZ + cz * CELL;
      const row = cz * side;
      for (let cx = fromX; cx <= toX; cx += 1) {
        const x = this.originX + cx * CELL;
        if (!boundary.contains(x, z)) blocked[row + cx] = 1;
      }
    }
    const reach = radius + CELL;
    const lowX = this.originX + fromX * CELL - reach;
    const lowZ = this.originZ + fromZ * CELL - reach;
    const highX = this.originX + toX * CELL + reach;
    const highZ = this.originZ + toZ * CELL + reach;
    const edge = boundary.outline();
    for (let i = 0; i < edge.length; i += 1) {
      const a = edge[i] as readonly [number, number];
      const b = edge[(i + 1) % edge.length] as readonly [number, number];
      if (Math.max(a[0], b[0]) < lowX || Math.min(a[0], b[0]) > highX || Math.max(a[1], b[1]) < lowZ || Math.min(a[1], b[1]) > highZ) continue;
      this.stampSegment(a[0], a[1], b[0], b[1], radius, blocked, fromX, toX, fromZ, toZ);
    }
  }

  // ------------------------------------------------------------ the patch

  private patchRects: number[] = [];
  /** Per cell, during a patch: 1 where the space's edge takes the ground off the map. */
  private patchEdged = new Uint8Array(0);
  /** Per cell, during a patch: which lay (1-based) redid it, 0 for none. */
  private patchDirty = new Int32Array(0);
  private spareLevelStart = new Int32Array(0);
  private spareHeight = new Float32Array(0);
  private spareUp = new Float32Array(0);
  private spareCell = new Int32Array(0);
  private spareSample = new Uint8Array(0);

  private readonly collectChange = (minX: number, minZ: number, maxX: number, maxZ: number): void => {
    // Everything a solid can alter is within its footprint fattened by the
    // walker and a cell's samples (the levels its pieces shut), plus a cell for
    // the centres' sampling — and the levels its floors make lie inside the
    // footprint.
    const reach = (this.body.radius + SAMPLE_REACH + 2 * CELL) * NAV_GRID_BUILDS.reachScale;
    const last = this.cells - 1;
    if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minZ) || !Number.isFinite(maxZ)) {
      this.patchRects.push(0, last, 0, last);
      return;
    }
    const fromX = Math.max(0, this.columnOf(minX - reach));
    const toX = Math.min(last, this.columnOf(maxX + reach));
    const fromZ = Math.max(0, this.rowOf(minZ - reach));
    const toZ = Math.min(last, this.rowOf(maxZ + reach));
    if (toX < fromX || toZ < fromZ) return;
    this.patchRects.push(fromX, toX, fromZ, toZ);
  };

  private coalesceRects(): void {
    const rects = this.patchRects;
    let merged = true;
    while (merged) {
      merged = false;
      for (let i = 0; i < rects.length && !merged; i += 4) {
        for (let j = i + 4; j < rects.length; j += 4) {
          const ax0 = rects[i] ?? 0;
          const ax1 = rects[i + 1] ?? 0;
          const az0 = rects[i + 2] ?? 0;
          const az1 = rects[i + 3] ?? 0;
          const bx0 = rects[j] ?? 0;
          const bx1 = rects[j + 1] ?? 0;
          const bz0 = rects[j + 2] ?? 0;
          const bz1 = rects[j + 3] ?? 0;
          if (bx0 > ax1 + 1 || ax0 > bx1 + 1 || bz0 > az1 + 1 || az0 > bz1 + 1) continue;
          rects[i] = Math.min(ax0, bx0);
          rects[i + 1] = Math.max(ax1, bx1);
          rects[i + 2] = Math.min(az0, bz0);
          rects[i + 3] = Math.max(az1, bz1);
          rects.splice(j, 4);
          merged = true;
          break;
        }
      }
    }
  }

  /**
   * Brings the lattice up to date with the physics world by laying again only
   * the cells a change since it was laid can have touched
   * (`Physics.forEachChangeSince`), copying every other cell's levels. False
   * when it cannot (the change record has moved past this lattice's
   * revision, or the change is too big to be worth it): lay it whole.
   */
  private patch(boundary: ParkBoundary): boolean {
    const rects = this.patchRects;
    rects.length = 0;
    const revision = this.revisionNow();
    this.laidFrom = null;
    if (!this.physics.forEachChangeSince(this.builtRevision, this.collectChange)) return false;
    this.coalesceRects();
    const side = this.cells;
    const total = side * side;
    let area = 0;
    for (let r = 0; r < rects.length; r += 4) area += ((rects[r + 1] ?? 0) - (rects[r] ?? 0) + 1) * ((rects[r + 3] ?? 0) - (rects[r + 2] ?? 0) + 1);
    if (area > total * PATCH_MAX_SHARE) return false;
    if (rects.length === 0) {
      // Every change was off this lattice altogether: another space's.
      this.builtRevision = revision;
      NAV_GRID_BUILDS.patched += 1;
      return true;
    }

    if (this.patchEdged.length !== total) {
      this.patchEdged = new Uint8Array(total);
      this.patchDirty = new Int32Array(total);
    }
    const scratch = this.patchEdged;
    const dirty = this.patchDirty;
    const shapes = RouteShapes.of(this.physics);
    const lays: Lay[] = [];
    let cellsRedone = 0;
    for (let r = 0; r < rects.length; r += 4) {
      const fromX = rects[r] ?? 0;
      const toX = rects[r + 1] ?? 0;
      const fromZ = rects[r + 2] ?? 0;
      const toZ = rects[r + 3] ?? 0;
      // Laid a cell wider than it keeps, so the cells along its edge are
      // lifted ({@link liftLevels}) by the levels beside them exactly as in a
      // whole lay. Rectangles' margins overlap; the boundary's stamp of a
      // cell is the same whichever rectangle stamps it.
      const wideFromX = Math.max(0, fromX - 1);
      const wideToX = Math.min(side - 1, toX + 1);
      const wideFromZ = Math.max(0, fromZ - 1);
      const wideToZ = Math.min(side - 1, toZ + 1);
      for (let cz = wideFromZ; cz <= wideToZ; cz += 1) scratch.fill(0, cz * side + wideFromX, cz * side + wideToX + 1);
      this.stampBoundary(boundary, wideFromX, wideToX, wideFromZ, wideToZ, scratch);
      const lay = this.beginLay(shapes, wideFromX, wideToX, wideFromZ, wideToZ, scratch);
      this.layStep(lay, shapes, Infinity);
      lays.push(lay);
      for (let cz = fromZ; cz <= toZ; cz += 1) {
        for (let cx = fromX; cx <= toX; cx += 1) {
          const index = cz * side + cx;
          if (dirty[index] === 0) cellsRedone += 1;
          // Rectangles were coalesced, so no cell is in two: its lay is this one.
          dirty[index] = lays.length;
        }
      }
    }

    // Levels: from the lays in the dirty cells, copied everywhere else.
    const oldStart = this.levelStart;
    const oldHeight = this.nodeHeight;
    const oldUp = this.nodeUp;
    const oldCell = this.nodeCell;
    const oldSample = this.nodeSample;
    if (this.spareLevelStart.length !== total + 1) this.spareLevelStart = new Int32Array(total + 1);
    if (this.spareHeight.length < oldHeight.length) {
      this.spareHeight = new Float32Array(oldHeight.length);
      this.spareUp = new Float32Array(oldHeight.length);
      this.spareCell = new Int32Array(oldHeight.length);
      this.spareSample = new Uint8Array(oldHeight.length);
    }
    let start = this.spareLevelStart;
    let heights = this.spareHeight;
    let ups = this.spareUp;
    let cellOf = this.spareCell;
    let sampleOf = this.spareSample;
    let nodes = 0;
    for (let index = 0; index < total; index += 1) {
      start[index] = nodes;
      if (nodes + MAX_LEVELS_PER_CELL > heights.length) {
        const size = heights.length * 2;
        const grownHeights = new Float32Array(size);
        grownHeights.set(heights);
        heights = grownHeights;
        const grownUps = new Float32Array(size);
        grownUps.set(ups);
        ups = grownUps;
        const grownCells = new Int32Array(size);
        grownCells.set(cellOf);
        cellOf = grownCells;
        const grownSamples = new Uint8Array(size);
        grownSamples.set(sampleOf);
        sampleOf = grownSamples;
      }
      const which = dirty[index] ?? 0;
      if (which > 0) {
        const lay = lays[which - 1] as Lay;
        const cx = index % side;
        const cz = (index - cx) / side;
        const at = (cz - lay.fromZ) * lay.width + (cx - lay.fromX);
        for (let level = lay.start[at] ?? 0; level < (lay.start[at + 1] ?? 0); level += 1) {
          const open = standCode(lay, level);
          if (open < 0) continue;
          heights[nodes] = lay.y[level] ?? 0;
          ups[nodes] = lay.up[level] ?? 0;
          cellOf[nodes] = index;
          sampleOf[nodes] = open;
          nodes += 1;
        }
        this.blocked[index] = nodes === start[index] ? 1 : 0;
        continue;
      }
      if (this.blocked[index] === 1) continue;
      const from = oldStart[index] ?? 0;
      const to = oldStart[index + 1] ?? 0;
      for (let node = from; node < to; node += 1) {
        heights[nodes] = oldHeight[node] ?? 0;
        ups[nodes] = oldUp[node] ?? 0;
        cellOf[nodes] = index;
        sampleOf[nodes] = oldSample[node] ?? 0;
        nodes += 1;
      }
    }
    start[total] = nodes;
    for (let r = 0; r < rects.length; r += 4) {
      const fromX = rects[r] ?? 0;
      const toX = rects[r + 1] ?? 0;
      for (let cz = rects[r + 2] ?? 0; cz <= (rects[r + 3] ?? 0); cz += 1) dirty.fill(0, cz * side + fromX, cz * side + toX + 1);
    }

    this.spareLevelStart = oldStart;
    this.spareHeight = oldHeight;
    this.spareUp = oldUp;
    this.spareCell = oldCell;
    this.spareSample = oldSample;
    this.levelStart = start;
    this.nodeHeight = heights;
    this.nodeUp = ups;
    this.nodeCell = cellOf;
    this.nodeSample = sampleOf;
    this.nodeCount = nodes;
    this.finishBuild(boundary);
    this.builtRevision = revision;
    NAV_GRID_BUILDS.patched += 1;
    NAV_GRID_BUILDS.patchedCells += cellsRedone;
    return true;
  }

  /** For the checks ({@link NAV_GRID_BUILDS}.verify): a fresh whole lattice beside a patched one, compared cell by cell. */
  private verifyAgainstWhole(boundary: ParkBoundary): void {
    // The same lattice, laid whole: her own (`roam`) keeps the closures' levels too.
    const whole = new NavGrid(this.physics, this.body, boundary, this.connectors, { roam: this.roam });
    whole.windowAround = this.windowAround;
    const counted = NAV_GRID_BUILDS.full;
    whole.rebuild(boundary);
    NAV_GRID_BUILDS.full = counted;
    NAV_GRID_BUILDS.verified += 1;
    const say = (what: string): void => {
      if (NAV_GRID_BUILDS.mismatches.length < 20) NAV_GRID_BUILDS.mismatches.push(what);
    };
    if (whole.cells !== this.cells || whole.originX !== this.originX || whole.originZ !== this.originZ) return say(`lattice frame differs: ${whole.cells} vs ${this.cells} cells`);
    if (whole.nodeCount !== this.nodeCount) say(`node count: whole ${whole.nodeCount}, patched ${this.nodeCount}`);
    const total = this.cells * this.cells;
    for (let index = 0; index < total; index += 1) {
      if (whole.blocked[index] !== this.blocked[index]) {
        return say(`cell ${index % this.cells},${Math.floor(index / this.cells)}: blocked ${whole.blocked[index]}/${this.blocked[index]} (whole/patched)`);
      }
      const wFrom = whole.levelStart[index] ?? 0;
      const wTo = whole.levelStart[index + 1] ?? 0;
      const pFrom = this.levelStart[index] ?? 0;
      const pTo = this.levelStart[index + 1] ?? 0;
      if (wTo - wFrom !== pTo - pFrom) return say(`cell ${index % this.cells},${Math.floor(index / this.cells)}: ${wTo - wFrom} levels whole, ${pTo - pFrom} patched`);
      for (let k = 0; k < wTo - wFrom; k += 1) {
        if (whole.nodeHeight[wFrom + k] !== this.nodeHeight[pFrom + k]) return say(`cell ${index % this.cells},${Math.floor(index / this.cells)} level ${k}: ${whole.nodeHeight[wFrom + k]} whole, ${this.nodeHeight[pFrom + k]} patched`);
        if (whole.nodeSample[wFrom + k] !== this.nodeSample[pFrom + k]) return say(`cell ${index % this.cells},${Math.floor(index / this.cells)} level ${k}: stands at sample ${whole.nodeSample[wFrom + k]} whole, ${this.nodeSample[pFrom + k]} patched`);
      }
    }
    if (whole.connectorEdges.size !== this.connectorEdges.size) say(`connector edges: whole ${whole.connectorEdges.size}, patched ${this.connectorEdges.size}`);
  }

  private growNodes(capacity: number): void {
    if (this.nodeHeight.length >= capacity) return;
    const heights = new Float32Array(capacity);
    heights.set(this.nodeHeight.subarray(0, Math.min(this.nodeHeight.length, capacity)));
    this.nodeHeight = heights;
    const ups = new Float32Array(capacity);
    ups.set(this.nodeUp.subarray(0, Math.min(this.nodeUp.length, capacity)));
    this.nodeUp = ups;
    const cellsOf = new Int32Array(capacity);
    cellsOf.set(this.nodeCell.subarray(0, Math.min(this.nodeCell.length, capacity)));
    this.nodeCell = cellsOf;
    const samples = new Uint8Array(capacity);
    samples.set(this.nodeSample.subarray(0, Math.min(this.nodeSample.length, capacity)));
    this.nodeSample = samples;
  }

  /**
   * The connectors' edges: each declared way joins the node at its first
   * point to the node at its last, both ways, at the cost of its real length.
   * An end lands on the nearest node within {@link CONNECTOR_END_REACH} at
   * its height ({@link connectorEnd}). A connector whose end has none (its
   * stair not built in this space) is no edge.
   */
  private resolveConnectors(): void {
    this.connectorEdges.clear();
    this.builtConnectors = this.connectors();
    this.builtConnectors.forEach((connector, index) => {
      const first = connector.points[0];
      const last = connector.points[connector.points.length - 1];
      if (!first || !last) return;
      const from = this.connectorEnd(first.x, first.z, first.y);
      const to = this.connectorEnd(last.x, last.z, last.y);
      if (from < 0 || to < 0) return;

      let length = 0;
      for (let i = 1; i < connector.points.length; i += 1) {
        const a = connector.points[i - 1];
        const b = connector.points[i];
        if (!a || !b) continue;
        length += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      }
      const cost = length * INVERSE_CELL;
      this.addConnectorEdge(from, { to, cost, via: index + 1 });
      this.addConnectorEdge(to, { to: from, cost, via: -(index + 1) });
    });
  }

  private addConnectorEdge(from: number, edge: ConnectorEdge): void {
    const list = this.connectorEdges.get(from);
    if (list) list.push(edge);
    else this.connectorEdges.set(from, [edge]);
  }

  /**
   * **Where a connector's end lands on the map:** the node nearest `(x, z)`,
   * within {@link CONNECTOR_END_REACH}, on a level within
   * {@link MAX_LEVEL_GAP} of `y`; -1 for none. Not the end's own cell only:
   * a stair's walk path ends where her middle arrives, and that can be
   * nearer a newel or a balustrade than her radius, so its own cell is shut
   * — the hotel lobby's curved flights both arrive 0.45 m from the landing's
   * side balustrade — while the landing half a metre in is open. Nearest by
   * real distance over the square, so the answer cannot depend on the order
   * cells are visited in.
   */
  private connectorEnd(x: number, z: number, y: number): number {
    const cell = this.cellAt(x, z);
    if (cell < 0) return -1;
    const cx = cell % this.cells;
    const cz = (cell - cx) / this.cells;
    const rings = Math.ceil(CONNECTOR_END_REACH * INVERSE_CELL);
    const up = heightAlongUp(x, y, z);
    let best = -1;
    let bestDistance = Infinity;
    for (let dz = -rings; dz <= rings; dz += 1) {
      const row = cz + dz;
      if (row < 0 || row >= this.cells) continue;
      for (let dx = -rings; dx <= rings; dx += 1) {
        const column = cx + dx;
        if (column < 0 || column >= this.cells) continue;
        const candidate = row * this.cells + column;
        if (this.blocked[candidate] === 1) continue;
        const node = this.nodeNearest(candidate, y);
        if (node < 0 || Math.abs((this.nodeUp[node] ?? 0) - up) > MAX_LEVEL_GAP) continue;
        const distance = Math.hypot(this.nodeX(node) - x, this.nodeZ(node) - z);
        if (distance > CONNECTOR_END_REACH || distance >= bestDistance) continue;
        best = node;
        bestDistance = distance;
      }
    }
    return best;
  }

  /** Where a node stands, in world x: its cell's centre, or the sample her body fits at ({@link SAMPLE_X}). */
  private nodeX(node: number): number {
    const cell = this.nodeCell[node] ?? 0;
    return this.originX + (cell % this.cells) * CELL + (SAMPLE_X[(this.nodeSample[node] ?? 0) & STAND_MASK] ?? 0);
  }

  /** Where a node stands, in world z. */
  private nodeZ(node: number): number {
    const cell = this.nodeCell[node] ?? 0;
    return this.originZ + Math.floor(cell / this.cells) * CELL + (SAMPLE_Z[(this.nodeSample[node] ?? 0) & STAND_MASK] ?? 0);
  }

  private nodeNearest(cell: number, y: number): number {
    const from = this.levelStart[cell] ?? 0;
    const to = this.levelStart[cell + 1] ?? 0;
    let best = -1;
    let bestGap = Infinity;
    for (let node = from; node < to; node += 1) {
      const gap = Math.abs((this.nodeHeight[node] ?? 0) - y);
      if (gap < bestGap) {
        bestGap = gap;
        best = node;
      }
    }
    return best;
  }

  private sizePointBuffers(): void {
    let connectorPoints = 0;
    for (const connector of this.builtConnectors) connectorPoints += connector.points.length;
    const size = this.nodeHeight.length + connectorPoints + 2;
    if (this.pointX.length >= size) return;
    this.pointX = new Float32Array(size);
    this.pointZ = new Float32Array(size);
    this.pointY = new Float32Array(size);
    this.pointRigid = new Uint8Array(size);
    this.pointJump = new Uint8Array(size);
  }

  /**
   * **Which cells are a path's middle and which its edge** (#1090), into
   * {@link paved}. True when there is any paving here.
   *
   * A cell is middle when it is at least {@link PATH_MIDDLE_SHARE} of its
   * path's half width from the nearest ground that is **not paved** — not from
   * the edge of its own ribbon, so where paths cross, run into each other or
   * meet the plaza the whole patch is one paved area and no strip of "edge"
   * runs across it. That distance is the greater of two that never overstate
   * it: how deep the cell lies in the deepest of its discs (exact on a lone
   * path, however it lies across the lattice), and a sweep over the lattice
   * from the unpaved cells (what sees two ribbons as one).
   */
  private stampPaving(): boolean {
    const side = this.cells;
    const total = side * side;
    // How far each cell is from unpaved ground, metres; 0 where unpaved.
    const depth = new Float32Array(total);
    // How far from it the middle begins, by the narrowest path over the cell.
    const wanted = new Float32Array(total).fill(Infinity);
    let any = false;
    forEachPavedDisc((x, z, radius) => {
      const fromX = Math.max(0, this.columnOf(x - radius));
      const toX = Math.min(side - 1, this.columnOf(x + radius));
      const fromZ = Math.max(0, this.rowOf(z - radius));
      const toZ = Math.min(side - 1, this.rowOf(z + radius));
      // The plaza is no path: its middle begins where the widest path's would.
      const half = Math.min(radius, MAIN_LOOP_WIDTH / 2);
      // Never a band too thin to hold a line of cell centres.
      const begins = Math.min(half * PATH_MIDDLE_SHARE, Math.max(0, half - CELL / 2));
      for (let cz = fromZ; cz <= toZ; cz += 1) {
        const dz = this.originZ + cz * CELL - z;
        for (let cx = fromX; cx <= toX; cx += 1) {
          const dx = this.originX + cx * CELL - x;
          const squared = dx * dx + dz * dz;
          if (squared > radius * radius) continue;
          const cell = cz * side + cx;
          any = true;
          this.paved[cell] = EDGE;
          const deep = radius - Math.sqrt(squared);
          if (deep > (depth[cell] ?? 0)) depth[cell] = deep;
          if (begins < (wanted[cell] ?? 0)) wanted[cell] = begins;
        }
      }
    });
    if (!any) return false;

    // The sweep: down the lattice and back up it, each paved cell a step
    // further from the unpaved ground than its nearest neighbour towards it.
    const steps = new Float32Array(total);
    for (let cell = 0; cell < total; cell += 1) if (this.paved[cell] !== 0) steps[cell] = Infinity;
    const D = CELL * Math.SQRT2;
    const off = (cx: number, cz: number): number => (cx < 0 || cz < 0 || cx >= side || cz >= side ? Infinity : (steps[cz * side + cx] ?? 0));
    for (let pass = 0; pass < 2; pass += 1) {
      const back = pass === 0 ? -1 : 1;
      for (let i = 0; i < total; i += 1) {
        const cell = pass === 0 ? i : total - 1 - i;
        if (steps[cell] === 0) continue;
        const cx = cell % side;
        const cz = (cell - cx) / side;
        steps[cell] = Math.min(steps[cell] ?? 0, off(cx + back, cz) + CELL, off(cx, cz + back) + CELL, off(cx - 1, cz + back) + D, off(cx + 1, cz + back) + D);
      }
    }
    for (let cell = 0; cell < total; cell += 1) {
      if (this.paved[cell] === 0) continue;
      // The unpaved cell's centre may lie up to a whole cell past the edge.
      const deep = Math.max(depth[cell] ?? 0, (steps[cell] ?? 0) - CELL);
      if (deep >= (wanted[cell] ?? 0)) this.paved[cell] = MIDDLE;
      this.pavedDepth[cell] = Math.min(255, Math.round(deep * 10));
    }
    return true;
  }

  /**
   * **Which cells are in a bush** (`world/leaves.ts`): dear ground, never shut.
   * Not where there is paving, whose price is the path's.
   */
  private stampLeaves(): void {
    const side = this.cells;
    forEachLeafyDisc((x, z, radius) => {
      const toX = Math.min(side - 1, this.columnOf(x + radius));
      const toZ = Math.min(side - 1, this.rowOf(z + radius));
      for (let cz = Math.max(0, this.rowOf(z - radius)); cz <= toZ; cz += 1) {
        const dz = this.originZ + cz * CELL - z;
        for (let cx = Math.max(0, this.columnOf(x - radius)); cx <= toX; cx += 1) {
          const dx = this.originX + cx * CELL - x;
          const cell = cz * side + cx;
          if (dx * dx + dz * dz <= radius * radius && this.paved[cell] === 0) this.leafy[cell] = 1;
        }
      }
    });
  }

  /** Marks every cell of `fromX..toX`, `fromZ..toZ` within `radius` of the segment. */
  private stampSegment(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    radius: number,
    into: Uint8Array,
    limitFromX: number,
    limitToX: number,
    limitFromZ: number,
    limitToZ: number,
  ): void {
    const fromX = Math.max(limitFromX, this.columnOf(Math.min(x1, x2) - radius));
    const toX = Math.min(limitToX, this.columnOf(Math.max(x1, x2) + radius));
    const fromZ = Math.max(limitFromZ, this.rowOf(Math.min(z1, z2) - radius));
    const toZ = Math.min(limitToZ, this.rowOf(Math.max(z1, z2) + radius));
    if (toX < fromX || toZ < fromZ) return;

    const ax = x2 - x1;
    const az = z2 - z1;
    const lengthSquared = ax * ax + az * az;
    const radiusSquared = radius * radius;

    for (let cz = fromZ; cz <= toZ; cz += 1) {
      const z = this.originZ + cz * CELL;
      const row = cz * this.cells;
      for (let cx = fromX; cx <= toX; cx += 1) {
        const x = this.originX + cx * CELL;
        let t = lengthSquared < 1e-8 ? 0 : ((x - x1) * ax + (z - z1) * az) / lengthSquared;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = x - (x1 + ax * t);
        const dz = z - (z1 + az * t);
        if (dx * dx + dz * dz <= radiusSquared) into[row + cx] = 1;
      }
    }
  }

  // --------------------------------------------------------------- the search

  /**
   * **Every place a walker standing at `(x, z, y)` can get to**, as a predicate
   * — one flood over exactly the lattice, steps and connector edges
   * {@link findRoute} searches, so it can never answer differently from a
   * route. The one owner of "can a child reach this?" for a whole *set* of
   * destinations: `findRoute` per destination costs ~6 ms each on the park
   * (224 waypoints: 1.4 s, measured on seed 13), this is one pass.
   *
   * `null` when there is no lattice or nowhere to stand at the start — the
   * same cases in which `findRoute` returns 0.
   *
   * The predicate describes the lattice **as built at the moment of the
   * flood**. Asking it after the physics world's revision has moved on is
   * a programming error and throws, rather than quietly answering about a
   * park that no longer exists — an answer nobody can hear being wrong is
   * the disease CLAUDE.md names.
   */
  reachableFrom(
    startX: number,
    startZ: number,
    startY: number,
  ): ((x: number, z: number, y: number) => boolean) | null {
    const flood = this.floodFrom(startX, startZ, startY);
    return flood ? flood.has : null;
  }

  /**
   * The flood {@link reachableFrom} is the predicate of, with its cells
   * exposed: `has` answers for a point, `forEachCell` visits every lattice
   * cell the walker reached (once per cell, whatever its levels). The
   * layout's doormat probe walks the cells of an *unreachable* pocket to name
   * what bounds it — the plots and the boundary a door is boxed in by —
   * derived from the pocket's own geometry rather than from any radius.
   */
  floodFrom(startX: number, startZ: number, startY: number): ReachSet | null {
    const steps = this.floodFromSearch(startX, startZ, startY);
    for (;;) {
      const step = steps.next();
      if (step.done) return step.value;
    }
  }

  /** {@link reachableFrom} in pieces, for a boot that stops between frames. */
  *reachableFromSearch(
    startX: number,
    startZ: number,
    startY: number,
  ): Generator<number, ((x: number, z: number, y: number) => boolean) | null, void> {
    const flood = yield* this.floodFromSearch(startX, startZ, startY);
    return flood ? flood.has : null;
  }

  /**
   * {@link floodFrom} in pieces: one after the lattice is built, then one
   * every {@link FLOOD_PIECE} nodes popped. The layout's doormat probe floods
   * a whole-park lattice and was the boot's one 48 ms step.
   */
  *floodFromSearch(
    startX: number,
    startZ: number,
    startY: number,
  ): Generator<number, ReachSet | null, void> {
    if (!this.ensureLattice()) return null;
    yield 0;
    const startCell = this.cellAt(startX, startZ);
    if (startCell < 0) return null;
    const startNode = this.startNodeNear(startCell, startY);
    if (startNode < 0) return null;

    const reached = new Uint8Array(this.nodeCount);
    const stack = new Int32Array(this.nodeCount);
    let top = 0;
    reached[startNode] = 1;
    stack[top++] = startNode;
    const visit = (neighbour: number): void => {
      if (reached[neighbour] === 1) return;
      reached[neighbour] = 1;
      stack[top++] = neighbour;
    };
    let popped = 0;
    while (top > 0) {
      const node = stack[--top] ?? 0;
      this.forEachStep(node, visit);
      popped += 1;
      if (popped % FLOOD_PIECE === 0) yield popped;
    }

    const revision = this.builtRevision;
    const boundary = this.builtBoundary;
    const fresh = (): void => {
      if (this.builtRevision !== revision || this.builtBoundary !== boundary) {
        throw new Error('NavGrid.floodFrom: the lattice was rebuilt after this flood — flood again');
      }
    };
    return {
      has: (x, z, y) => {
        fresh();
        const cell = this.cellAt(x, z);
        if (cell < 0 || this.blocked[cell] === 1) return false;
        const node = this.nodeNearest(cell, y);
        return node >= 0 && reached[node] === 1;
      },
      forEachCell: (visitCell) => {
        fresh();
        let lastCell = -1;
        for (let node = 0; node < this.nodeCount; node += 1) {
          if (reached[node] !== 1) continue;
          const cell = this.nodeCell[node] ?? 0;
          if (cell === lastCell) continue; // levels of one cell are contiguous
          lastCell = cell;
          const cx = cell % this.cells;
          const cz = (cell - cx) / this.cells;
          visitCell(this.originX + cx * CELL, this.originZ + cz * CELL);
        }
      },
    };
  }

  /**
   * Every node one step from `node` — the eight lattice neighbours at each
   * level a foot can reach, plus the connector edges — with the cost of the
   * step and the connector it rode (`0` for a lattice step). **The one owner
   * of what a step is**: {@link search} and {@link reachableFrom} both walk
   * this, so a rule about corners or ground cost written here is a rule about
   * routes and about reachability at once.
   *
   * A step joins two levels whose heights along up are within the character
   * controller's step ({@link MAX_STEP}); a diagonal also needs somewhere to
   * stand, within a step, in both cells whose corner it cuts — or in neither,
   * when her body fits all along it ({@link stepClear}). A step to or from a
   * node standing off its centre is asked the same.
   */
  private forEachStep(
    node: number,
    visit: (neighbour: number, cost: number, via: number) => void,
    free = false,
    leaves = true,
  ): void {
    // Out of a closure only into more of it, unless the walk began in one
    // ({@link CLOSED_COST}).
    const sink = !leaves && this.isClosed(node);
    const cell = this.nodeCell[node] ?? 0;
    const cx = cell % this.cells;
    const cz = (cell - cx) / this.cells;
    const up = this.nodeUp[node] ?? 0;

    for (let i = 0; i < 8; i += 1) {
      const nx = cx + (NEIGHBOUR_X[i] ?? 0);
      const nz = cz + (NEIGHBOUR_Z[i] ?? 0);
      if (nx < 0 || nz < 0 || nx >= this.cells || nz >= this.cells) continue;

      const neighbourCell = nz * this.cells + nx;
      if (this.blocked[neighbourCell] === 1) continue;

      let step = 1;
      // A diagonal with nowhere to stand in either cell whose corner it cuts
      // is a squeeze between two solids that meet at the corner — or a band
      // narrower than a cell running across it at a slant (the turn on a
      // stair landing). Which, the world is asked ({@link stepClear}).
      let squeeze = false;
      if (i >= 4) {
        const across = this.hasLevelNear(cz * this.cells + nx, up);
        const along = this.hasLevelNear(nz * this.cells + cx, up);
        if (across !== along) continue;
        squeeze = !across;
        step = Math.SQRT2;
      }
      step *= this.costOf(neighbourCell, NEIGHBOUR_X[i] ?? 0, NEIGHBOUR_Z[i] ?? 0);

      const from = this.levelStart[neighbourCell] ?? 0;
      const to = this.levelStart[neighbourCell + 1] ?? 0;
      for (let neighbour = from; neighbour < to; neighbour += 1) {
        if (Math.abs((this.nodeUp[neighbour] ?? 0) - up) > MAX_STEP) continue;
        const sample = this.nodeSample[neighbour] ?? 0;
        if (sink && sample < CLOSED_NODE) continue;
        const partial = ((this.nodeSample[node] ?? 0) & STAND_MASK) !== 0 || (sample & STAND_MASK) !== 0;
        if ((squeeze || partial) && !this.stepClear(node, neighbour)) continue;
        const cost = partial || squeeze ? step * PARTIAL_COST : step;
        visit(neighbour, sample >= CLOSED_NODE ? cost * CLOSED_COST : cost, 0);
      }
    }

    const edges = this.connectorEdges.get(node);
    if (edges) {
      for (const edge of edges) if (!sink || this.isClosed(edge.to)) visit(edge.to, edge.cost, edge.via);
    }

    // Her hops: every landing the scan finds, **not yet asked whether the
    // jump is clear** — a search asks that only of a hop that would improve
    // where it lands ({@link relax}), since most land where walking has
    // already got cheaper. Anyone else visiting with `free` asks at once.
    if (free) {
      this.hopVisit = visit;
      this.hopSink = sink;
      this.forEachHop(node, this.visitHop);
    }
  }

  /** {@link forEachStep}'s visitor for the hop in hand, held so the relay below allocates nothing. */
  private hopVisit: (neighbour: number, cost: number, via: number) => void = () => {};
  private hopSink = false;
  private readonly visitHop = (to: number, cost: number): void => {
    if (!this.hopSink || this.isClosed(to)) this.hopVisit(to, cost, JUMP_VIA);
  };

  /** Does `node` stand on ground the routes keep off ({@link CLOSED_COST})? Only ever on her own map. */
  private isClosed(node: number): boolean {
    return (this.nodeSample[node] ?? 0) >= CLOSED_NODE;
  }

  // ------------------------------------------------------------------ hops

  /** Per node, for this lattice: 0 not looked for yet, 1 no hops, 2 hops in {@link hops}. */
  private hopState = new Uint8Array(0);
  /** Her hops out of a node, as `to, cost` pairs. */
  private hops = new Map<number, number[]>();
  /** Per node: 0 not asked, 1 room over her head to jump, 2 none ({@link roomToJump}). */
  private hopRoom = new Uint8Array(0);
  /** {@link hopClear}'s answers for this lattice, by the pair of nodes. */
  private hopClears = new Map<number, boolean>();
  private hopsFor = -1;

  /**
   * Jumps tested against the world so far ({@link hopClearOnce} asking
   * {@link roomToJump} or {@link hopClear} afresh), for a sliced search to
   * see it has just done one: a test is a few hundred times an expansion, so
   * {@link SEARCH_CHUNK}'s count of expansions between looks at the clock is
   * no measure of time once one is in the chunk.
   */
  private hopTests = 0;

  /** Everything kept about hops belongs to one lattice: a new one starts again. */
  private freshHops(): void {
    if (this.hopsFor === this.generation && this.hopState.length >= this.nodeCount) return;
    this.hops.clear();
    this.hopClears.clear();
    this.hopState = new Uint8Array(this.nodeHeight.length);
    this.hopRoom = new Uint8Array(this.nodeHeight.length);
    this.hopsFor = this.generation;
  }

  /**
   * **The hops out of `node`** ({@link JUMP_RISE}), as `to, cost` pairs: every
   * {@link forEachHop} candidate that is clear ({@link hopClearOnce}). Found
   * the first time a route asks, and kept for the lattice's life.
   */
  private hopsFrom(node: number): readonly number[] {
    this.freshHops();
    const state = this.hopState[node] ?? 0;
    if (state === 1) return NO_HOPS;
    if (state === 2) return this.hops.get(node) ?? NO_HOPS;
    let found: number[] | null = null;
    this.forEachHop(node, (to, cost) => {
      if (!this.hopClearOnce(node, to)) return;
      found ??= [];
      found.push(to, cost);
    });
    this.hopState[node] = found ? 2 : 1;
    if (found) this.hops.set(node, found);
    return found ?? NO_HOPS;
  }

  /**
   * **Where a hop out of `node` could land, and what it costs** — the scan,
   * without asking whether the jump is clear (that is {@link hopClearOnce}).
   *
   * Along each of the eight lattice directions, from her stand point: where
   * the very next cell has somewhere to stand within a step, that way is a
   * walk and no hop. Otherwise something is in the way — a wall, a fence, a
   * rim, a ledge's edge — and every level in the cells beyond, out to
   * {@link JUMP_CELLS}, no higher than her jump and no further down than
   * {@link JUMP_DROP}, is somewhere she might land, until a cell has ground
   * within a step of hers again: she is over it, and anything further is
   * walked to from there.
   */
  private forEachHop(node: number, visit: (to: number, cost: number) => void): void {
    const cell = this.nodeCell[node] ?? 0;
    const cx = cell % this.cells;
    const cz = (cell - cx) / this.cells;
    const up = this.nodeUp[node] ?? 0;
    for (let i = 0; i < 8; i += 1) {
      const stepX = NEIGHBOUR_X[i] ?? 0;
      const stepZ = NEIGHBOUR_Z[i] ?? 0;
      let inTheWay = false;
      for (let d = 1; d <= JUMP_CELLS; d += 1) {
        const nx = cx + stepX * d;
        const nz = cz + stepZ * d;
        if (nx < 0 || nz < 0 || nx >= this.cells || nz >= this.cells) break;
        const there = nz * this.cells + nx;
        const level = this.hasLevelNear(there, up);
        if (level && !inTheWay) break;
        if (!level) inTheWay = true;
        if (this.blocked[there] !== 1) {
          for (let to = this.levelStart[there] ?? 0; to < (this.levelStart[there + 1] ?? 0); to += 1) {
            const rise = (this.nodeUp[to] ?? 0) - up;
            if (rise > JUMP_RISE || rise < -JUMP_DROP) continue;
            const length = d * (i >= 4 ? Math.SQRT2 : 1);
            const ground = this.costOf(there) * ((this.nodeSample[to] ?? 0) >= CLOSED_NODE ? CLOSED_COST : 1);
            visit(to, length * ground + this.jumpCost + Math.max(0, -rise) * JUMP_DROP_COST);
          }
        }
        if (level) break;
      }
    }
  }

  /** {@link hopClear}, with room to jump at the take-off ({@link roomToJump}), each asked once per lattice. */
  private hopClearOnce(from: number, to: number): boolean {
    this.freshHops();
    let room = this.hopRoom[from] ?? 0;
    if (room === 0) {
      room = this.roomToJump(from) ? 1 : 2;
      this.hopRoom[from] = room;
      this.hopTests += 1;
    }
    if (room === 2) return false;
    const key = from * this.nodeCount + to;
    const known = this.hopClears.get(key);
    if (known !== undefined) return known;
    const clear = this.hopClear(from, to);
    this.hopClears.set(key, clear);
    this.hopTests += 1;
    return clear;
  }

  /**
   * Her up, and the frame a hop is measured in: `_hopUp` at the take-off.
   * A hop is a couple of metres, over which up turns by a fraction of a
   * degree; world `y` across it can lean by a third of a metre, far out in
   * the park, which is why nothing below compares world heights.
   */
  private hopFrame(node: number): void {
    const x = this.nodeX(node);
    const z = this.nodeZ(node);
    const y = this.nodeHeight[node] ?? 0;
    upFor(x, y, z, _hopUp);
    _hopAt.set(x, y, z);
  }

  /**
   * The highest floor under `(x, z)` that is no more than `reach` metres
   * along up over {@link _hopAt}, as a height along up over it; `-Infinity`
   * for none. Floors only: what she could land on, or bump her feet on.
   */
  private floorOver(x: number, z: number, reach: number): number {
    const uy = Math.max(_hopUp.y, 1e-3);
    // How far up `(x, z)` itself stands over the take-off, on the take-off's
    // own level; the plumb line there reaches `reach` along up at `top`.
    const across = (x - _hopAt.x) * _hopUp.x + (z - _hopAt.z) * _hopUp.z;
    const top = _hopAt.y + (reach - across) / uy;
    const floor = this.floorBelow(x, z, top - MAX_STEP);
    if (floor === -Infinity) return floor;
    return across + (floor - _hopAt.y) * _hopUp.y;
  }

  /** Room over her stand point to jump into: no floor over her feet up to her crown at the top of the hop. */
  private roomToJump(node: number): boolean {
    this.hopFrame(node);
    return this.floorOver(_hopAt.x, _hopAt.z, JUMP_RISE + this.body.height) <= MAX_STEP;
  }

  /**
   * **Is the hop from `from` to `to` clear?** Her body at the top of her jump
   * (her feet {@link JUMP_RISE} over the take-off) must fit all the way along,
   * and over the landing nothing may stand between its floor and there — she
   * comes down onto it from above. Floors first (a top in her way, a deck
   * over the landing), then her body against the pieces (a sheet wall or a
   * solid with no top the floors cannot see).
   */
  private hopClear(from: number, to: number): boolean {
    this.hopFrame(from);
    const bx = this.nodeX(to);
    const bz = this.nodeZ(to);
    const landing = (bx - _hopAt.x) * _hopUp.x + ((this.nodeHeight[to] ?? 0) - _hopAt.y) * _hopUp.y + (bz - _hopAt.z) * _hopUp.z;
    const crown = JUMP_RISE + this.body.height;
    if (this.floorOver(bx, bz, crown) > landing + MAX_STEP) return false;
    const radius = this.body.radius;
    const length = Math.hypot(bx - _hopAt.x, bz - _hopAt.z);
    const pieces = Math.max(2, Math.ceil(length / (radius / 2)));
    for (let i = 1; i < pieces; i += 1) {
      const t = i / pieces;
      if (this.floorOver(_hopAt.x + (bx - _hopAt.x) * t, _hopAt.z + (bz - _hopAt.z) * t, crown) > JUMP_RISE) return false;
    }
    // Her body at the top of the hop, feet a step under it so the band the
    // pieces are cut in starts at the top: nothing within her radius there,
    // all the way across, in the take-off's own frame.
    const lift = JUMP_RISE - MAX_STEP;
    const dx = bx - _hopAt.x;
    const dy = (this.nodeHeight[to] ?? 0) - _hopAt.y;
    const dz = bz - _hopAt.z;
    const along = dx * _hopUp.x + dy * _hopUp.y + dz * _hopUp.z;
    const acrossX = dx - along * _hopUp.x;
    const acrossY = dy - along * _hopUp.y;
    const acrossZ = dz - along * _hopUp.z;
    for (let i = 0; i <= pieces; i += 1) {
      const t = i / pieces;
      const x = _hopAt.x + _hopUp.x * lift + acrossX * t;
      const y = _hopAt.y + _hopUp.y * lift + acrossY * t;
      const z = _hopAt.z + _hopUp.z * lift + acrossZ * t;
      if (!this.fitsAt(x, z, y)) return false;
    }
    return true;
  }

  /** {@link stepClear}'s answers for this lattice, by the pair of nodes. */
  private squeezes = new Map<number, boolean>();
  private squeezesFor = -1;

  /**
   * **Does her body fit all the way between two nodes' stand points?** Asked
   * of a step only where the lattice's own geometry cannot answer it: either
   * end stands off its cell's centre (a partial node), or the step is a
   * diagonal whose two corner cells have nowhere to stand. Two centres half a
   * metre apart, each clear, leave no room for a solid between them; two
   * stand points a cell's width plus two offsets apart can sit either side of
   * a thin wall — measured: the castle lobby's back wall (not drawn), a few
   * centimetres thick, had partial nodes in front of it and behind it, and a
   * route stepped through. So the world is asked along the segment, at
   * points no more than half her radius apart, each measured as the lattice
   * measures a cell ({@link pieceDistance}) on a floor between the two ends'
   * heights. Kept for the lattice's life, so each such step is asked once.
   */
  private stepClear(a: number, b: number): boolean {
    if (this.squeezesFor !== this.generation) {
      this.squeezes.clear();
      this.squeezesFor = this.generation;
    }
    const key = a < b ? a * this.nodeCount + b : b * this.nodeCount + a;
    const known = this.squeezes.get(key);
    if (known !== undefined) return known;
    const ax = this.nodeX(a);
    const az = this.nodeZ(a);
    const ay = this.nodeHeight[a] ?? 0;
    const bx = this.nodeX(b);
    const bz = this.nodeZ(b);
    const by = this.nodeHeight[b] ?? 0;
    const radius = this.body.radius;
    const pieces = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / (radius / 2)));
    const shapes = RouteShapes.of(this.physics);
    const reach = radius + Math.hypot(bx - ax, bz - az) / 2;
    const near = _near;
    near.length = 0;
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    shapes.forEachPiece(mx - reach, mz - reach, mx + reach, mz + reach, (p) => near.push(p));
    let clear = true;
    for (let i = 1; i < pieces && clear; i += 1) {
      const t = i / pieces;
      clear = this.fitsAmong(near, shapes, ax + (bx - ax) * t, az + (bz - az) * t, ay + (by - ay) * t);
    }
    this.squeezes.set(key, clear);
    return clear;
  }

  /** Does her body, standing at `(x, y, z)`, keep clear of every piece of `near`? The walk test {@link stepClear} and {@link lineCost} share. */
  private fitsAmong(near: readonly number[], shapes: RouteShapes, x: number, z: number, y: number): boolean {
    const radius = this.body.radius;
    for (const p of near) {
      if (this.ignores(shapes, p)) continue;
      if (pieceDistance(shapes, p, x, z, y, 0, this.body) <= radius) return false;
    }
    return true;
  }

  /** A closure, on a map that walks them ({@link NavGridOptions.roam}): never in her way. */
  private ignores(shapes: RouteShapes, p: number): boolean {
    return this.roam && shapes.kind.data[p] === PIECE_CLOSURE;
  }

  /** {@link fitsAmong} for one point, gathering the pieces round it. */
  private fitsAt(x: number, z: number, y: number): boolean {
    const shapes = RouteShapes.of(this.physics);
    const reach = this.body.radius;
    const near = _near;
    near.length = 0;
    shapes.forEachPiece(x - reach, z - reach, x + reach, z + reach, (p) => near.push(p));
    return this.fitsAmong(near, shapes, x, z, y);
  }

  /** Is there any step out of `node` at all? */
  private hasStep(node: number, free = false): boolean {
    let any = false;
    this.forEachStep(node, () => {
      any = true;
    });
    // A hop out is a way out too, on her own route — asked only when there
    // is no walk, since finding a node's hops tests each one.
    return any || (free && this.hopsFrom(node).length > 0);
  }

  /** Has `cell` a level within a step of height-along-up `up`? */
  private hasLevelNear(cell: number, up: number): boolean {
    if (this.blocked[cell] === 1) return false;
    const to = this.levelStart[cell + 1] ?? 0;
    for (let node = this.levelStart[cell] ?? 0; node < to; node += 1) {
      if (Math.abs((this.nodeUp[node] ?? 0) - up) <= MAX_STEP) return true;
    }
    return false;
  }


  /**
   * A* from one node to another, over the eight-connected lattice plus the
   * connector edges — begun here, run by {@link stepSearch}.
   *
   * It ends on the goal when it reaches it, and otherwise on the reachable
   * node that got nearest to it — nearest planar, with
   * {@link BEST_HEIGHT_WEIGHT}'s gentle preference for the goal's own level —
   * which is what makes "no route exists" degrade into "walk as close as you
   * can and stop" rather than into a shrug.
   */
  private beginSearch(search: SearchContext, startNode: number, goalNode: number, goalCell: number, goalY: number): void {
    search.state.fill(NEW, 0, this.nodeCount);
    search.heapLength = 0;

    const goalX = goalCell % this.cells;
    const goalZ = (goalCell - goalX) / this.cells;
    search.startNode = startNode;
    search.goalNode = goalNode;
    search.goalColumn = goalX;
    search.goalRow = goalZ;
    search.goalY = goalY;
    search.endNode = -1;
    search.expansions = 0;
    search.generation = this.generation;

    search.gScore[startNode] = 0;
    search.fScore[startNode] = this.heuristic(this.nodeCell[startNode] ?? 0, goalX, goalZ);
    search.cameFrom[startNode] = -1;
    search.cameVia[startNode] = 0;
    search.state[startNode] = OPEN;
    this.push(search, startNode);

    search.bestNode = startNode;
    search.bestScore =
      this.heuristic(this.nodeCell[startNode] ?? 0, goalX, goalZ) +
      Math.abs((this.nodeHeight[startNode] ?? 0) - goalY) * BEST_HEIGHT_WEIGHT;
  }

  /**
   * **Runs `search`'s A\* until it ends or `deadline` (a `performance.now()`
   * time) passes**, looking at the clock every {@link SEARCH_CHUNK} expansions;
   * true once it has ended, with `search.endNode` set. `Infinity` runs it to
   * the end, which is all {@link findRoute} ever asks.
   *
   * It stops only at the top of the loop, between one node's expansion and the
   * next pop, with everything it knows in `search` — so the next call carries
   * on exactly where this one stopped, and a search run in slices does the very
   * pops, relaxations and tie-breaks, in the very order, that one run whole
   * does.
   */
  private stepSearch(search: SearchContext, deadline: number): boolean {
    // The visitors this search leaves room for are its own, and nobody else's.
    this.busy = search.busyCells.length > 0 ? search.busy : null;
    const ended = this.runSearch(search, deadline);
    this.busy = null;
    return ended;
  }

  private runSearch(search: SearchContext, deadline: number): boolean {
    const goalNode = search.goalNode;
    const goalX = search.goalColumn;
    const goalZ = search.goalRow;
    const goalY = search.goalY;
    const timed = deadline !== Infinity;
    if (timed && performance.now() >= deadline) return false;
    let sinceLook = 0;
    let hopTests = this.hopTests;

    while (search.heapLength > 0) {
      if (timed && sinceLook >= SEARCH_CHUNK) {
        sinceLook = 0;
        if (performance.now() >= deadline) return false;
      }
      const node = this.pop(search);
      if (node === goalNode) {
        search.endNode = node;
        return true;
      }
      if (search.state[node] === CLOSED) continue;
      search.state[node] = CLOSED;

      search.expansions += 1;
      if (search.expansions > MAX_EXPANSIONS) break;
      sinceLook += 1;

      // The steps themselves — corners, ground cost, levels, connectors
      // — are {@link forEachStep}'s, shared with {@link reachableFrom}.
      this.expandSearch = search;
      this.expandFrom = node;
      this.expandCost = search.gScore[node] ?? 0;
      this.expandGoalX = goalX;
      this.expandGoalZ = goalZ;
      this.expandGoalY = goalY;
      this.forEachStep(node, this.relaxStep, search.free, search.leaves);
      // A jump tested against the world just now: look at the clock before
      // the next expansion, not {@link SEARCH_CHUNK} of them on.
      if (hopTests !== this.hopTests) {
        hopTests = this.hopTests;
        sinceLook = SEARCH_CHUNK;
      }
    }

    search.endNode = search.bestNode;
    return true;
  }

  // The node being expanded, its search and its goal, held on the instance so
  // the visitor {@link forEachStep} is handed can be one arrow allocated once
  // rather than one per expansion — a search expands up to MAX_EXPANSIONS
  // nodes a route.
  private expandSearch: SearchContext = this.syncSearch;
  private expandFrom = -1;
  private expandCost = 0;
  private expandGoalX = 0;
  private expandGoalZ = 0;
  private expandGoalY = 0;
  private readonly relaxStep = (neighbour: number, cost: number, via: number): void => {
    this.relax(
      this.expandSearch,
      this.expandFrom,
      neighbour,
      this.expandCost + cost,
      via,
      this.expandGoalX,
      this.expandGoalZ,
      this.expandGoalY,
    );
  };

  /** One A* relaxation, tracking the best fallback ending as it goes. */
  private relax(
    search: SearchContext,
    node: number,
    neighbour: number,
    tentative: number,
    via: number,
    goalX: number,
    goalZ: number,
    goalY: number,
  ): void {
    if (search.state[neighbour] !== NEW && tentative >= (search.gScore[neighbour] ?? 0)) {
      return;
    }
    // A hop is asked whether it is clear only now it would be the better way
    // there ({@link forEachStep}).
    if (via === JUMP_VIA && !this.hopClearOnce(node, neighbour)) return;
    const heuristic = this.heuristic(this.nodeCell[neighbour] ?? 0, goalX, goalZ);
    search.gScore[neighbour] = tentative;
    search.fScore[neighbour] = tentative + heuristic;
    search.cameFrom[neighbour] = node;
    search.cameVia[neighbour] = via;
    search.state[neighbour] = OPEN;
    this.push(search, neighbour);

    const score =
      heuristic + Math.abs((this.nodeHeight[neighbour] ?? 0) - goalY) * BEST_HEIGHT_WEIGHT;
    if (score < search.bestScore) {
      search.bestScore = score;
      search.bestNode = neighbour;
    }
  }

  /**
   * What a metre of this cell costs, relative to a metre down the middle of a
   * path (issues #416, #1090). One number, from `world/paving.ts`, for both movers.
   */
  private costOf(cell: number, wayX = 0, wayZ = 0): number {
    const busy = this.busy;
    if (busy && busy[cell] !== 0 && this.paved[cell] !== 0) return this.passingCost(cell, wayX, wayZ, busy[cell] ?? 0);
    if (this.leafy[cell] !== 0) return this.leavesPrice;
    return this.prices[this.paved[cell] ?? 0] ?? 1;
  }

  /**
   * What a metre of paving costs walking `(wayX, wayZ)` where another visitor
   * is about ({@link PASSING_COST}). Which side of the path a cell is on is
   * read off how deep the paving is a metre to either hand.
   */
  private passingCost(cell: number, wayX: number, wayZ: number, busy: number): number {
    if (busy === OCCUPIED) return PASSING_COST.occupied;
    if (this.paved[cell] === MIDDLE) return PASSING_COST.middle;
    const scale = PASSING_SIDE_CELLS / Math.max(Math.hypot(wayX, wayZ), 1e-6);
    const cx = cell % this.cells;
    const cz = (cell - cx) / this.cells;
    // Her right, walking (x, z) with up out of the page: (-z, x).
    const sx = Math.round(-wayZ * scale);
    const sz = Math.round(wayX * scale);
    return this.depthAt(cx + sx, cz + sz) < this.depthAt(cx - sx, cz - sz) ? PASSING_COST.right : PASSING_COST.left;
  }

  private depthAt(cx: number, cz: number): number {
    return cx < 0 || cz < 0 || cx >= this.cells || cz >= this.cells ? 0 : (this.pavedDepth[cz * this.cells + cx] ?? 0);
  }

  /**
   * **The visitors near where a walk starts, marked for its search alone** —
   * nothing of the lattice changes. Somebody coming marks the ground between
   * her and them, where the two will meet; somebody standing marks the ground
   * they are on. Only near the start: anybody further has moved by the time she
   * is there, and the stretch is planned again then (`PassingWatch`).
   */
  private markVisitors(search: SearchContext, x: number, z: number, y: number): void {
    for (const cell of search.busyCells) search.busy[cell] = 0;
    search.busyCells.length = 0;
    if (!search.passing) return;
    if (search.busy.length !== this.cells * this.cells) search.busy = new Uint8Array(this.cells * this.cells);
    forEachVisitorNear(x, y, z, PASSING_REACH, (one, distance) => {
      const speed = Math.hypot(one.vx, one.vz);
      const coming = -((one.x - x) * one.vx + (one.z - z) * one.vz) / distance;
      if (speed > PASSING_STILL && coming > speed / 2) {
        // Down the whole line between them, and a little past the walker coming.
        const from = -PASSING_ROOM / distance;
        for (let t = from; t <= 1 - from; t += CELL / distance) this.markDisc(search, x + (one.x - x) * t, z + (one.z - z) * t, PASSING_ROOM, COMING);
      } else if (speed <= PASSING_STILL) {
        this.markDisc(search, one.x, one.z, PASSING_OCCUPIED, OCCUPIED);
      } else if (coming > -speed / 2) {
        // Crossing in front: nowhere in particular to be.
      } else {
        // The same way: where they will be when she draws level is ahead of them.
        this.markDisc(search, one.x + one.vx, one.z + one.vz, PASSING_OCCUPIED, OCCUPIED);
      }
    });
  }

  private markDisc(search: SearchContext, x: number, z: number, radius: number, as: number): void {
    for (let cz = this.rowOf(z - radius); cz <= this.rowOf(z + radius); cz += 1) {
      for (let cx = this.columnOf(x - radius); cx <= this.columnOf(x + radius); cx += 1) {
        if (cx < 0 || cz < 0 || cx >= this.cells || cz >= this.cells) continue;
        if (Math.hypot(this.originX + cx * CELL - x, this.originZ + cz * CELL - z) > radius) continue;
        const cell = cz * this.cells + cx;
        if (search.busy[cell] === 0) search.busyCells.push(cell);
        if ((search.busy[cell] ?? 0) < as) search.busy[cell] = as;
      }
    }
  }

  /** Is `(x, z)` in a bush's leaves, or brushing them? */
  isLeafy(x: number, z: number): boolean {
    const cell = this.built ? this.cellAt(x, z) : -1;
    return cell >= 0 && this.leafy[cell] !== 0;
  }

  /** Is `(x, z)` on a path? */
  isPaved(x: number, z: number): boolean {
    const cell = this.built ? this.cellAt(x, z) : -1;
    return cell >= 0 && (this.paved[cell] ?? 0) !== 0;
  }

  /** Octile distance, in cells: exact for an eight-connected lattice. */
  private heuristic(cell: number, goalX: number, goalZ: number): number {
    const cx = cell % this.cells;
    const cz = (cell - cx) / this.cells;
    const dx = Math.abs(cx - goalX);
    const dz = Math.abs(cz - goalZ);
    return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz);
  }

  /** Walks `cameFrom` back from the end, writing the path start-first. */
  private reconstruct(search: SearchContext, startNode: number, endNode: number): number {
    let length = 0;
    for (let node = endNode; node >= 0; node = search.cameFrom[node] ?? -1) {
      this.path[length] = node;
      this.pathVia[length] = search.cameVia[node] ?? 0;
      length += 1;
      if (node === startNode) break;
      if (length >= this.path.length) break;
    }

    for (let i = 0, j = length - 1; i < j; i += 1, j -= 1) {
      const swapNode = this.path[i] ?? 0;
      this.path[i] = this.path[j] ?? 0;
      this.path[j] = swapNode;
      const swapVia = this.pathVia[i] ?? 0;
      this.pathVia[i] = this.pathVia[j] ?? 0;
      this.pathVia[j] = swapVia;
    }
    return length;
  }

  // -------------------------------------------------------------- smoothing

  /**
   * Turns a staircase of cells into the handful of corners a person would
   * actually walk.
   *
   * Straight string-pulling: keep the last waypoint, run forward as long as the
   * straight line back to it is walkable **and no dearer than the legs it
   * replaces** ({@link SMOOTH_CORNER_TOLERANCE}), and emit the last point that
   * was. On open unpaved ground every cell costs the same, the chord is shorter
   * than the polyline by the triangle inequality, and so the whole route
   * collapses to a single waypoint — the goal — exactly as it always did.
   *
   * A connector's spliced-in walk path is exempt: its points are somebody's
   * real stair, emitted verbatim and never string-pulled across — a straight
   * line from the floor to the deck is exactly the line the levels exist to
   * refuse.
   */
  private smooth(
    startX: number,
    startZ: number,
    startY: number,
    goalX: number,
    goalZ: number,
    pathLength: number,
    reachedGoal: boolean,
    routeEndY: number,
    out: Float32Array,
  ): number {
    // The true start, then the node centres — with each connector's own walk
    // path spliced in where the route took its edge — then, if we got there,
    // the true goal, so the last step lands on the tapped spot rather than on
    // a lattice centre up to 35 cm away from it.
    let points = 0;
    this.pointX[points] = startX;
    this.pointZ[points] = startZ;
    this.pointY[points] = startY;
    this.pointRigid[points] = 0;
    this.pointJump[points] = 0;
    points += 1;
    for (let i = 1; i < pathLength; i += 1) {
      const via = this.pathVia[i] ?? 0;
      if (via === JUMP_VIA) {
        // A hop: she lands here from the point before, which is where she
        // takes off. Rigid, so no chord is pulled across the jump — and the
        // point before is always emitted, since a chord stops short of a
        // rigid point.
        const node = this.path[i] ?? 0;
        this.pointX[points] = this.nodeX(node);
        this.pointZ[points] = this.nodeZ(node);
        this.pointY[points] = this.nodeHeight[node] ?? 0;
        this.pointRigid[points] = 1;
        this.pointJump[points] = 1;
        points += 1;
        continue;
      }
      if (via !== 0) {
        const connector = this.builtConnectors[Math.abs(via) - 1];
        if (connector) {
          // The whole path, its own first point included: the previous entry
          // is the endpoint's *cell centre*, up to a third of a metre off the
          // true stand point, and the walk should funnel through the true one.
          const count = connector.points.length;
          for (let p = 0; p < count; p += 1) {
            const point = connector.points[via > 0 ? p : count - 1 - p];
            if (!point) continue;
            this.pointX[points] = point.x;
            this.pointZ[points] = point.z;
            this.pointY[points] = point.y;
            this.pointRigid[points] = 1;
            this.pointJump[points] = 0;
            points += 1;
          }
          continue;
        }
      }
      const node = this.path[i] ?? 0;
      this.pointX[points] = this.nodeX(node);
      this.pointZ[points] = this.nodeZ(node);
      this.pointY[points] = this.nodeHeight[node] ?? 0;
      this.pointRigid[points] = 0;
      this.pointJump[points] = 0;
      points += 1;
    }
    if (reachedGoal) {
      this.pointX[points] = goalX;
      this.pointZ[points] = goalZ;
      this.pointY[points] = routeEndY;
      this.pointRigid[points] = 0;
      this.pointJump[points] = 0;
      points += 1;
    }
    this.routeJumps.fill(0);
    if (points < 2) {
      // Already standing on the closest reachable spot there is. That *is* the
      // answer — one waypoint, exactly here — and it makes the caller stop
      // rather than lean on a wall for the length of its stuck timer.
      out[0] = startX;
      out[1] = startZ;
      this.routeHeights[0] = startY;
      return 1;
    }

    let written = 0;
    let anchor = 0;
    while (anchor < points - 1 && written < MAX_ROUTE_WAYPOINTS) {
      let furthest = anchor + 1;
      // A rigid point is emitted as it stands: never pulled, never pulled
      // across. Only a run of ordinary lattice points may be straightened.
      if (this.pointRigid[furthest] !== 1) {
        // The weighted cost of the lattice legs a chord would replace, grown
        // one leg at a time as the chord reaches further. A chord is taken
        // only when it is no dearer than them — see this method's header.
        // A negative first leg means the anchor is not somewhere this can
        // measure from (she is standing inside something, and `findRoute`
        // routed from a neighbouring cell): no pull, exactly as before, since
        // the old walkability test failed from such an anchor too.
        let polyCost = this.lineCost(
          this.pointX[anchor] ?? 0,
          this.pointZ[anchor] ?? 0,
          this.pointY[anchor] ?? 0,
          this.pointX[furthest] ?? 0,
          this.pointZ[furthest] ?? 0,
        );
        while (
          polyCost >= 0 &&
          furthest + 1 < points &&
          this.pointRigid[furthest + 1] !== 1
        ) {
          const legCost = this.lineCost(
            this.pointX[furthest] ?? 0,
            this.pointZ[furthest] ?? 0,
            this.pointY[furthest] ?? 0,
            this.pointX[furthest + 1] ?? 0,
            this.pointZ[furthest + 1] ?? 0,
          );
          if (legCost < 0) break;
          const chordCost = this.lineCost(
            this.pointX[anchor] ?? 0,
            this.pointZ[anchor] ?? 0,
            this.pointY[anchor] ?? 0,
            this.pointX[furthest + 1] ?? 0,
            this.pointZ[furthest + 1] ?? 0,
          );
          if (chordCost < 0) break;
          if (chordCost > (polyCost + legCost) * (1 + this.cornerSlack)) break;
          polyCost += legCost;
          furthest += 1;
        }
      }
      out[written * 2] = this.pointX[furthest] ?? 0;
      out[written * 2 + 1] = this.pointZ[furthest] ?? 0;
      this.routeJumps[written] = this.pointJump[furthest] ?? 0;
      this.routeHeights[written] = this.pointY[furthest] ?? 0;
      written += 1;
      anchor = furthest;
    }

    // A route long enough to run out of waypoints is a route round most of the
    // park; end it where it was going rather than wherever it was cut off.
    if (written === MAX_ROUTE_WAYPOINTS) {
      out[(written - 1) * 2] = this.pointX[points - 1] ?? 0;
      out[(written - 1) * 2 + 1] = this.pointZ[points - 1] ?? 0;
      this.routeJumps[written - 1] = 0;
      this.routeHeights[written - 1] = this.pointY[points - 1] ?? 0;
    }
    return written;
  }

  /**
   * What the straight line between two world points costs to walk, in cell
   * units — or **-1** when it is not walkable end to end on the levels a
   * walking foot would take.
   *
   * Samples at half a cell, which cannot step over a blocked cell, and follows
   * the nearest level along, so a line that crosses a deck edge or a drop
   * fails for the same reason a step across one does.
   *
   * The cost is the same weighting the search charges — paving at 1, everything
   * else at {@link OFF_PATH_COST_MULTIPLIER} — so {@link smooth} can compare a
   * chord with the legs it would replace in the router's own currency rather
   * than in bare metres. Before issue #416 this only answered yes or no, and a
   * yes was enough to straighten the route; with paving in the picture that
   * would have quietly undone the entire feature, pulling every carefully
   * kerb-following route back across the lawn it had just gone round.
   *
   * It reads the lattice's levels, and only those: each sample takes the
   * level of its cell nearest the last one's height, and a rise between two
   * samples of more than a step refuses the chord — the same rule as a
   * lattice step, so a chord cannot swing off a ramp onto ground a step away
   * that the route never went to.
   */
  private lineCost(
    ax: number,
    az: number,
    aHeight: number,
    bx: number,
    bz: number,
  ): number {
    const startCell = this.cellAt(ax, az);
    if (startCell < 0 || this.blocked[startCell] === 1) {
      return -1;
    }
    // A cell her body fits only part of is crossed only where her body fits:
    // every sample of the chord that falls in one is walked against the world
    // ({@link fitsAt}), as {@link stepClear} walks a lattice step. Its centre
    // says nothing — the solid that shuts the rest of the cell (the rail's end
    // on a stair landing, a thin wall the cell straddles) may stand anywhere in
    // it. Half a cell apart, two samples her body fits at cannot have a solid
    // between them that she would not touch at one of them.
    // Sampled every half cell: a chord can clip the corner of a blocked
    // cell between two lattice centres, and half a cell catches it.
    const distance = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(distance / (CELL * 0.5)));
    const slice = distance / steps / CELL;
    const wayX = distance > 0 ? (bx - ax) / distance : 0;
    const wayZ = distance > 0 ? (bz - az) / distance : 0;
    let previousHeight = aHeight;
    let previousUp = heightAlongUp(ax, aHeight, az);
    let cost = 0;

    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      const cell = this.cellAt(x, z);
      if (cell < 0 || this.blocked[cell] === 1) return -1;
      const node = this.nodeNearest(cell, previousHeight);
      if (node < 0) return -1;
      const sample = this.nodeSample[node] ?? 0;
      if ((sample & STAND_MASK) !== 0 && !this.fitsAt(x, z, this.nodeHeight[node] ?? 0)) return -1;
      const up = this.nodeUp[node] ?? 0;
      if (Math.abs(up - previousUp) > MAX_STEP) return -1;
      previousHeight = this.nodeHeight[node] ?? 0;
      previousUp = up;
      cost += slice * this.costOf(cell, wayX, wayZ) * (sample >= CLOSED_NODE ? CLOSED_COST : 1);
    }
    return cost;
  }


  // ---------------------------------------------------------------- plumbing

  /** Lattice column a world x falls in. May be out of range; callers clamp. */
  private columnOf(x: number): number {
    return Math.round((x - this.originX) * INVERSE_CELL);
  }

  /** Lattice row a world z falls in. May be out of range; callers clamp. */
  private rowOf(z: number): number {
    return Math.round((z - this.originZ) * INVERSE_CELL);
  }

  /** Cell index for a world point, or -1 if it is off the lattice. */
  private cellAt(x: number, z: number): number {
    const cx = this.columnOf(x);
    const cz = this.rowOf(z);
    if (cx < 0 || cz < 0 || cx >= this.cells || cz >= this.cells) return -1;
    return cz * this.cells + cx;
  }

  /**
   * Every cell centre of the lattice with whether it is blocked — the
   * lattice's own geometry, for a check that must compare it cell-for-cell
   * against a rule (`check:nav-routes`'s band clause). Re-deriving the cell
   * layout in the check is how a first control compared different points and
   * reported 104 phantom disagreements; the one owner of where a cell is, is
   * here.
   */
  forEachCellCentre(
    visit: (x: number, z: number, blocked: boolean) => void,
  ): void {
    if (!this.ensureLattice()) return;
    for (let cz = 0; cz < this.cells; cz += 1) {
      const z = this.originZ + cz * CELL;
      const row = cz * this.cells;
      for (let cx = 0; cx < this.cells; cx += 1) {
        visit(this.originX + cx * CELL, z, this.blocked[row + cx] === 1);
      }
    }
  }

  /**
   * **The nearest spot to `(x, z)` a walker can stand on** — within `within`
   * metres, preferring one `accept` says yes to (a reachable one, say), and
   * answering `null` when nothing within reach is standable at all. The one
   * owner of "where may a waypoint stand?", asked by `PoiGraph` so that a
   * node is placed by exactly the lattice the children then walk: a spot the
   * resolver calls clear but no route can stand on is a node nobody can
   * visit, which is what stranded three waypoints inside the castle facade
   * for weeks.
   *
   * Nearest by real distance over the whole square of cells, not first-ring
   * order, so two callers with the same inputs get the same cell whatever the
   * lattice's origin — determinism the graph's spawn order rests on. Only a
   * level within {@link MAX_LEVEL_GAP} of `y` along up counts: the top of a
   * box beside the spot is somewhere to stand, but not at the height asked
   * about. Along up, not in `y`: out on the planet the level ground two metres
   * off can stand 0.7 m lower in `y` (seed 0's ferris deck, 74 m out), and a
   * gap in `y` read that as another floor and found nowhere to stand.
   */
  nearestStandable(
    x: number,
    z: number,
    y: number,
    within: number,
    accept: (x: number, z: number, y: number) => boolean = () => true,
  ): { x: number; z: number; y: number } | null {
    if (!this.ensureLattice()) return null;
    const reach = Math.ceil(within / CELL);
    const cx = this.columnOf(x);
    const cz = this.rowOf(z);
    const askedUp = heightAlongUp(x, y, z);
    let best: { x: number; z: number; y: number } | null = null;
    let bestDistance = Infinity;
    let fallback: { x: number; z: number; y: number } | null = null;
    let fallbackDistance = Infinity;
    for (let dz = -reach; dz <= reach; dz += 1) {
      const row = cz + dz;
      if (row < 0 || row >= this.cells) continue;
      for (let dx = -reach; dx <= reach; dx += 1) {
        const column = cx + dx;
        if (column < 0 || column >= this.cells) continue;
        const cell = row * this.cells + column;
        if (this.blocked[cell] === 1) continue;
        const node = this.nodeNearest(cell, y);
        if (node < 0) continue;
        // Somewhere to stand at the height asked about, not the top of a box
        // or a deck over it: the same gap a walker's own level is found by.
        const py = this.nodeHeight[node] ?? y;
        const px = this.nodeX(node);
        const pz = this.nodeZ(node);
        if (Math.abs(heightAlongUp(px, py, pz) - askedUp) > MAX_LEVEL_GAP) continue;
        const distance = Math.hypot(px - x, pz - z);
        if (distance > within) continue;
        if (accept(px, pz, py)) {
          if (distance < bestDistance) {
            bestDistance = distance;
            best = { x: px, z: pz, y: py };
          }
        } else if (distance < fallbackDistance) {
          fallbackDistance = distance;
          fallback = { x: px, z: pz, y: py };
        }
      }
    }
    return best ?? fallback;
  }

  /**
   * What the lattice in hand was laid from, when it is one that is saved with
   * the park and nothing has been patched into it since; `null` otherwise. A
   * node's number ({@link nodeAt}) means the same place on every lattice laid
   * from the same.
   */
  laidFrom: string | null = null;

  /** The number of the node standing at a spot {@link nearestStandable} gave. */
  nodeAt(spot: { readonly x: number; readonly z: number; readonly y: number }): number {
    const cell = this.cellAt(spot.x, spot.z);
    return cell < 0 ? -1 : this.nodeNearest(cell, spot.y);
  }

  /** Where node `node` stands. */
  standAt(node: number): { x: number; z: number; y: number } {
    return { x: this.nodeX(node), z: this.nodeZ(node), y: this.nodeHeight[node] ?? 0 };
  }

  /** The closest cell to `cell` a walker could stand in, or -1 if none is near. */
  private nearestFreeCell(cell: number): number {
    const cx = cell % this.cells;
    const cz = (cell - cx) / this.cells;
    for (let ring = 1; ring <= START_SEARCH_RINGS; ring += 1) {
      for (let dz = -ring; dz <= ring; dz += 1) {
        const z = cz + dz;
        if (z < 0 || z >= this.cells) continue;
        const edge = Math.abs(dz) === ring;
        for (let dx = -ring; dx <= ring; dx += edge ? 1 : 2 * ring) {
          const x = cx + dx;
          if (x < 0 || x >= this.cells) continue;
          const candidate = z * this.cells + x;
          if (this.blocked[candidate] === 0) return candidate;
        }
      }
    }
    return -1;
  }

  private push(search: SearchContext, node: number): void {
    const heap = search.heap;
    const fScore = search.fScore;
    let i = search.heapLength;
    search.heapLength += 1;
    heap[i] = node;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      const parentNode = heap[parent] ?? 0;
      const own = heap[i] ?? 0;
      if ((fScore[parentNode] ?? 0) <= (fScore[own] ?? 0)) break;
      heap[parent] = own;
      heap[i] = parentNode;
      i = parent;
    }
  }

  private pop(search: SearchContext): number {
    const heap = search.heap;
    const fScore = search.fScore;
    const top = heap[0] ?? 0;
    search.heapLength -= 1;
    const length = search.heapLength;
    const last = heap[length] ?? 0;
    if (length === 0) return top;

    heap[0] = last;
    let i = 0;
    for (;;) {
      const left = i * 2 + 1;
      const right = left + 1;
      let smallest = i;
      if (left < length && (fScore[heap[left] ?? 0] ?? 0) < (fScore[heap[smallest] ?? 0] ?? 0)) {
        smallest = left;
      }
      if (right < length && (fScore[heap[right] ?? 0] ?? 0) < (fScore[heap[smallest] ?? 0] ?? 0)) {
        smallest = right;
      }
      if (smallest === i) break;
      const swap = heap[i] ?? 0;
      heap[i] = heap[smallest] ?? 0;
      heap[smallest] = swap;
      i = smallest;
    }
    return top;
  }
}


/** A whole lattice being laid a slice at a time: see `NavGrid`'s `pendingBuild`. */
interface PendingBuild {
  readonly boundary: ParkBoundary;
  readonly revision: number;
  phase: number;
  row: number;
  lay: Lay | null;
  /** What its stands are being worked out from ({@link layFingerprint}), when they are to be saved. */
  from?: string;
}

/** No hops out of a node. */
const NO_HOPS: readonly number[] = [];
/** Scratch for a hop: its take-off, and up there ({@link NavGrid}'s `hopFrame`). */
const _hopUp = new Vector3();
const _hopAt = new Vector3();

/** Scratch: the pieces round a cell being refined ({@link NavGrid.refineLevel}). */
const _near: number[] = [];

/** Where in its cell a level's node stands: a sample's number, a fine point's, or -1 when her body fits nowhere in it. */
function standOf(lay: Lay, level: number): number {
  const open = FIRST_OPEN[(lay.shut[level] ?? SHUT) & SHUT] ?? -1;
  if (open >= 0) return open;
  const fine = lay.stand[level] ?? 0;
  return fine > 0 ? fine : -1;
}

/** A map's stands as they are saved with the park ({@link NavGridOptions.saved}). */
type SavedLay = {
  /** {@link layFingerprint} of what they were worked out from. */
  readonly from: string;
  /**
   * A letter a level: its {@link standCode} from {@link FIRST_STAND} up, one
   * more. On her map, {@link AS_THEIRS} where the children's says the same,
   * which is nearly everywhere: the two are the same body, and differ only in
   * what a closure shuts.
   */
  readonly stands: string;
};
/** The letter for nowhere to stand; every code's letter from here up is one JSON writes as it is. */
const FIRST_STAND = 35;
const AS_THEIRS = '!';
/** The one letter past {@link FIRST_STAND} JSON does not write as it is, and what stands for it: past every code's. */
const BACKSLASH = 92;
const FOR_BACKSLASH = 126;

function writeStands(key: 'kidsLattice' | 'herLattice', codes: Uint8Array): string {
  const theirs = key === 'herLattice' ? theirStands(codes.length) : null;
  let text = '';
  for (let i = 0; i < codes.length; i += 1) {
    const at = FIRST_STAND + (codes[i] ?? 0);
    const letter = String.fromCharCode(at === BACKSLASH ? FOR_BACKSLASH : at);
    text += letter === theirs?.[i] ? AS_THEIRS : letter;
  }
  return text;
}

/** {@link writeStands}'s codes back, or `null` where they are not for `count` levels. */
function readStands(key: 'kidsLattice' | 'herLattice', text: string, count: number): Uint8Array | null {
  const theirs = key === 'herLattice' ? theirStands(count) : null;
  if (text.length !== count || (key === 'herLattice' && theirs === null)) return null;
  const codes = new Uint8Array(count);
  const same = AS_THEIRS.charCodeAt(0);
  for (let i = 0; i < count; i += 1) {
    let at = text.charCodeAt(i);
    if (at === same && theirs !== null) at = theirs.charCodeAt(i);
    codes[i] = (at === FOR_BACKSLASH ? BACKSLASH : at) - FIRST_STAND;
  }
  return codes;
}

/** The children's saved stands, for hers to be told against. */
function theirStands(count: number): string | null {
  const stands = (peekAnswer('kidsLattice') as SavedLay | undefined)?.stands;
  return stands?.length === count ? stands : null;
}

/**
 * The floors and pieces a lay is made of, and the levels they made, as one
 * short word: the same for the same solids, whatever order they were built in
 * (it is not the same everywhere), and wherever they were (a piece's place and
 * size come out bit for bit alike in every browser; which way its frame is
 * turned does not, in the last bit, and is not read).
 */
function layFingerprint(lay: Lay, shapes: RouteShapes): string {
  const words = (data: Float32Array): Uint32Array => new Uint32Array(data.buffer, data.byteOffset, data.length);
  const frame = words(shapes.frame.data);
  const extent = words(shapes.extent.data);
  const floor = words(shapes.floor.data);
  /** One thing's numbers mixed into `h`. A nought of either sign is the same nought. */
  const mix = (h: number, data: Uint32Array, from: number, count: number): number => {
    for (let i = from; i < from + count; i += 1) {
      const word = data[i] ?? 0;
      h = Math.imul(h ^ (word === 0x80000000 ? 0 : word), 0x01000193);
      h ^= h >>> 15;
    }
    return h;
  };
  let sum = 0;
  let crossed = 0;
  const take = (h: number): void => {
    sum = (sum + h) | 0;
    crossed ^= Math.imul(h, 0x85ebca6b);
  };
  for (const f of lay.floors) take(mix(shapes.floorLive.data[f] ?? 0, floor, f * 9, 9));
  for (const p of lay.pieces) {
    const about = 2 + (shapes.kind.data[p] ?? 0) * 4 + (shapes.live.data[p] ?? 0) * 2 + (shapes.floored.data[p] ?? 0);
    take(mix(mix(about, frame, p * 12, 3), extent, p * 6, 6));
  }
  let levels = 0;
  for (let at = 0; at < lay.start.length; at += 1) levels = Math.imul(levels ^ (lay.start[at] ?? 0) ^ (lay.edged[at] ?? 0), 0x01000193);
  return [lay.pieces.length, lay.floors.length, sum >>> 0, crossed >>> 0, levels >>> 0].map((n) => n.toString(36)).join('.');
}

/** {@link standOf}, as a node keeps it: the stand point, with {@link CLOSED_NODE} on a closed level. */
function standCode(lay: Lay, level: number): number {
  if (lay.codes) return (lay.codes[level] ?? 0) - 1;
  const open = standOf(lay, level);
  if (open < 0) return open;
  return ((lay.shut[level] ?? 0) & CLOSED_LEVEL) !== 0 ? open | CLOSED_NODE : open;
}

/**
 * **How far piece `p`'s cut is from a walker of `body` standing at `(x, z)` on
 * a level at height `y`, lifted `lift` by a step** — in the piece's own frame,
 * as {@link NavGrid}'s `layPiece` measures it for every cell at once, for one
 * point. `Infinity` when nothing of the piece is between her step and her
 * crown.
 */
function pieceDistance(shapes: RouteShapes, p: number, x: number, z: number, y: number, lift: number, body: BodyShape): number {
  if (shapes.live.data[p] !== 1) return Infinity;
  const kind = shapes.kind.data[p] ?? 0;
  const closure = kind === PIECE_CLOSURE || (kind !== PIECE_SHEET && shapes.floored.data[p] === 0);
  const low = closure ? CLOSURE_CLEARANCE : MAX_STEP;
  const span = body.height - low;
  const f = shapes.frame.data;
  const o = p * 12;
  const dx = x - (f[o] ?? 0);
  const dy = y - (f[o + 1] ?? 0);
  const dz = z - (f[o + 2] ?? 0);
  const bottom = dx * (f[o + 3] ?? 0) + dy * (f[o + 4] ?? 0) + dz * (f[o + 5] ?? 0) + low + (closure ? 0 : lift);
  const e = shapes.extent.data;
  const hLow = e[p * 6 + 4] ?? 0;
  const hHigh = e[p * 6 + 5] ?? 0;
  if (bottom > hHigh || bottom + span < hLow) return Infinity;
  const pa = dx * (f[o + 6] ?? 0) + dy * (f[o + 7] ?? 0) + dz * (f[o + 8] ?? 0);
  const pb = dx * (f[o + 9] ?? 0) + dy * (f[o + 10] ?? 0) + dz * (f[o + 11] ?? 0);
  if (kind === PIECE_SHEET) {
    const n = sheetCut(shapes, p, bottom, bottom + span);
    return n === 0 ? Infinity : distanceToPolygon(pa, pb, _sheet, n);
  }
  const whole = distanceToOutline(pa, pb, shapes.hulls.data, shapes.hullCount.data[p] ?? 0, shapes.hullFrom.data[p] ?? 0);
  if (whole > body.radius || shapes.upright.data[p] === 1 || !(bottom > hLow || bottom + span < hHigh)) return whole;
  const cut = shapes.cutOf(p, Math.round(bottom / CUT_BUCKET), CUT_BUCKET, span);
  const n = cut.length / 2;
  return n === 0 ? Infinity : distanceToOutline(pa, pb, cut, n, 0);
}

/**
 * Where the plumb line through `(x, z)` meets the triangle at `d[o .. o + 9]`
 * (three world points), or null if it misses. Its edges count as inside, so a
 * centre on the seam of two faces meets both (one level, met twice).
 */
function plumbHeight(d: Float32Array, o: number, x: number, z: number): number | null {
  const ax = d[o] ?? 0;
  const az = d[o + 2] ?? 0;
  const e1x = (d[o + 3] ?? 0) - ax;
  const e1z = (d[o + 5] ?? 0) - az;
  const e2x = (d[o + 6] ?? 0) - ax;
  const e2z = (d[o + 8] ?? 0) - az;
  const den = e1x * e2z - e2x * e1z;
  if (Math.abs(den) < 1e-12) return null;
  const px = x - ax;
  const pz = z - az;
  const s = (px * e2z - e2x * pz) / den;
  const t = (e1x * pz - px * e1z) / den;
  if (s < -1e-9 || t < -1e-9 || s + t > 1 + 1e-9) return null;
  const ay = d[o + 1] ?? 0;
  return ay + s * ((d[o + 4] ?? 0) - ay) + t * ((d[o + 7] ?? 0) - ay);
}

const _clipIn = new Float64Array(24);
const _clipOut = new Float64Array(24);

/**
 * Sheet `p` (one triangle, in its own frame) cut to heights `low..high`, seen
 * from above: its `(a, b)` points into `_sheet`, in order round it; returns
 * how many (0: none of it is in the band).
 */
function sheetCut(shapes: RouteShapes, p: number, low: number, high: number): number {
  const v = shapes.verts.data;
  const from = (shapes.vertFrom.data[p] ?? 0) * 3;
  for (let i = 0; i < 9; i += 1) _clipIn[i] = v[from + i] ?? 0;
  let n = clipToLevel(_clipIn, 3, _clipOut, low, 1);
  if (n === 0) return 0;
  n = clipToLevel(_clipOut, n, _clipIn, high, -1);
  for (let i = 0; i < n; i += 1) {
    _sheet[i * 2] = _clipIn[i * 3] ?? 0;
    _sheet[i * 2 + 1] = _clipIn[i * 3 + 1] ?? 0;
  }
  return n;
}

/** One Sutherland–Hodgman pass: the part of polygon `src` (`(a, b, h)` points) with `side * (h - level) >= 0`. */
function clipToLevel(src: Float64Array, n: number, dst: Float64Array, level: number, side: number): number {
  let out = 0;
  for (let i = 0; i < n; i += 1) {
    const j = i + 1 === n ? 0 : i + 1;
    const hi = src[i * 3 + 2] ?? 0;
    const hj = src[j * 3 + 2] ?? 0;
    const inI = side * (hi - level) >= 0;
    const inJ = side * (hj - level) >= 0;
    if (inI) {
      dst[out * 3] = src[i * 3] ?? 0;
      dst[out * 3 + 1] = src[i * 3 + 1] ?? 0;
      dst[out * 3 + 2] = hi;
      out += 1;
    }
    if (inI !== inJ) {
      const t = (level - hi) / (hj - hi);
      dst[out * 3] = (src[i * 3] ?? 0) + ((src[j * 3] ?? 0) - (src[i * 3] ?? 0)) * t;
      dst[out * 3 + 1] = (src[i * 3 + 1] ?? 0) + ((src[j * 3 + 1] ?? 0) - (src[i * 3 + 1] ?? 0)) * t;
      dst[out * 3 + 2] = level;
      out += 1;
    }
  }
  return out;
}

/**
 * How far `(x, y)` is from the polygon of `n` points in `poly`, wound either
 * way (a sheet's cut seen from above may be either), 0 inside it. One point
 * is a point, two a segment; a polygon flattened to a line (a wall's sheet,
 * edge on) is the line.
 */
function distanceToPolygon(x: number, y: number, poly: Float64Array, n: number): number {
  if (n === 1) return Math.hypot(x - (poly[0] ?? 0), y - (poly[1] ?? 0));
  let left = true;
  let right = true;
  let best = Infinity;
  const edges = n === 2 ? 1 : n;
  for (let i = 0; i < edges; i += 1) {
    const ax = poly[i * 2] ?? 0;
    const ay = poly[i * 2 + 1] ?? 0;
    const j = i + 1 === n ? 0 : i + 1;
    const ex = (poly[j * 2] ?? 0) - ax;
    const ey = (poly[j * 2 + 1] ?? 0) - ay;
    const px = x - ax;
    const py = y - ay;
    const cross = ex * py - ey * px;
    if (cross < 0) left = false;
    if (cross > 0) right = false;
    const length = ex * ex + ey * ey;
    let t = length > 1e-18 ? (px * ex + py * ey) / length : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = px - ex * t;
    const dy = py - ey * t;
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return n >= 3 && (left || right) ? 0 : Math.sqrt(best);
}

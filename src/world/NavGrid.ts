import type { ParkBoundary } from './boundary';
import { BUILDING_STEP_UP } from '../core/constants';
import type { GroundSampler } from '../entities/Player';
import type { LevelConnector } from './building/surfaces';
import { stepReferenceFor, withinStep } from './building/stepReach';
import { feetSampler, solidStepCeiling } from './standing';
import { MAX_AUTO_HOP_HEIGHT, autoHopClears, type CollisionWorld } from './Collision';
import { forEachPavedDisc, OFF_PATH_COST_MULTIPLIER } from './paving';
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
 * So: a **routed** walk. This is the map it is routed on.
 *
 * ## Why a grid, and not the NPC waypoint graph
 *
 * The children already walk `entities/npc/poiGraph.ts`, whose edges are
 * validated against the finished collision world — so the obvious move is to
 * put the player on it too. It was tried on paper and refused, for three
 * reasons:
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
 * A **navmesh** was the other candidate, and there is nothing to build one
 * from: this game has no walkable geometry. The floor of the world is a
 * *function* — `WalkSurfaces.sample()` — and the meshes are only its portrait
 * (see `world/pickWalkable.ts`, which makes exactly the same point about
 * raycasting). Anything that wants to know where you can stand has to *ask*,
 * point by point.
 *
 * So this asks, point by point, on a half-metre lattice, and it asks the two
 * authorities that already decide where a character may stand:
 *
 * - **`CollisionWorld`** for the solid things. Every registered collider is
 *   stamped into the lattice, fattened by the walker's own radius, so a cell is
 *   free exactly when a character of that width could stand in it.
 * - **the ground sampler** for the heights of each free cell — note the
 *   plural, which is the whole of Decision 11 (see below).
 *
 * Both are read at plan time from the *finished* world, so the railway,
 * the replanned attractions and anything else built later appear in it for
 * free, with nothing to re-author. That is the whole reason it is built this
 * way rather than drawn by hand.
 *
 * ## Levels (ARCHITECTURE-DECISIONS Decision 11)
 *
 * Jim, having climbed the lobby's mezzanine and tapped the floor below
 * (8 August 2026): *"Route planning in general needs to work between levels.
 * It can't be a purely 2D algo."* The lattice used to keep **one** height per
 * cell — whichever surface sat within a step of the walker's own feet when
 * the lattice was built — so a route could never see the floor from the deck,
 * and the tap walked her to the balustrade and gave up there.
 *
 * So a cell now keeps **every** walkable surface over it, asked of the same
 * sampler top-down, and a route node is *(cell, level)* rather than a bare
 * cell: the deck over the lobby floor is a different node from the floor
 * beneath it. Neighbouring nodes connect when their heights are within the
 * game's own step (`BUILDING_STEP_UP`), exactly the rule a walking foot obeys
 * — which is what lets a ramp's gentle slope join its levels with no more
 * declaration than being walkable.
 *
 * **Blocked stays two-dimensional, and that is deliberate.** `CollisionWorld`
 * is height-agnostic for everything but a jump (see `Mezzanine`'s header for
 * the law, and Decision 8 for why the rail fence's `Infinity` top must never
 * become a number): a wall pushes a walker back at any height, so a lattice
 * that blocked per-level would promise routes the resolver refuses. One
 * blocked bit per cell mirrors the physics that will actually run.
 *
 * ## Connectors: a stair is an edge, declared by its own plan
 *
 * A stair whose flanks are solid — the lobby's sweeping arc — is *physically*
 * narrower than any lattice pitch once those flanks are fattened by the
 * walker's radius: the free band up the middle is centimetres wide, cells are
 * classified by their centres, and no layering fixes that. The honest answer
 * is the one the rest of this repo keeps arriving at: **the plan that built
 * the stair declares the way up it.** `WalkSurfaces.addConnector` takes the
 * walk path (derived from the same numbers as the treads — never typed in
 * beside them), and the router consumes it as an ordinary edge between the
 * two levels, its cost the path's real length, its geometry spliced into the
 * route so the walk descends the actual arc. Multi-flight compositions chain
 * for free, because a route through two edges is just a route.
 *
 * ## Walls she can hop cost something to cross
 *
 * The low garden walls are `autoHoppable` (design feedback #30e): walk into one
 * and the character hops it without being asked. They used to be **not stamped
 * at all** — free, so a route preferred the straight line over one every time.
 *
 * That was wrong twice over, and Jim ruled on it directly: *"give hoppable
 * walls a high penalty so the route finding goes around them unless they are a
 * much better path — for example the destination is the water in the fountain
 * itself."* A wall a child *can* vault is not a wall she *should* be sent over
 * on the way to the ice cream, and once the fountain rim became hoppable, free
 * meant routing children straight through the water for a two-metre saving.
 *
 * So a hoppable collider is stamped into {@link hopBand} instead of into
 * `blocked`, and walking through the cells it covers costs a premium of
 * `HOP_COST_MULTIPLIER - 1` cheapest-metres per metre on top of what the ground
 * under it costs ({@link bandedStep} — the same premium on the lawn as on the
 * paving, which the first version of this got wrong). Which colliders those are is still decided by
 * the same `autoHopClears` call `CollisionWorld.wouldAutoHopClear` makes, from
 * the same numbers, so the two can never disagree about which walls she hops.
 *
 * **A multiplier on distance, never a flat toll, and that is what keeps A\*
 * honest.** Every edge then costs *at least* its own geometric length, so the
 * octile heuristic — which prices every cell at 1 — stays a lower bound on the
 * true remaining cost, and the search stays admissible: the first time the goal
 * comes off the heap it really is the cheapest way there. A flat toll charged
 * at the band edge could not make that promise, and an inadmissible heuristic
 * fails silently, by quietly returning a route that is not the best one.
 *
 * **Inside a band the level rule is the hop's, not the walk's.** Getting across
 * a hoppable wall is a jump, so an edge touching a band may change height by
 * {@link MAX_AUTO_HOP_HEIGHT} — `Collision.ts`'s own measured ceiling, asked of
 * it rather than restated — where an ordinary walking edge is held to
 * `BUILDING_STEP_UP`.
 *
 * Without it the fountain's water can be out of reach altogether. The wading
 * surface stands **0.63–0.66 m** above the paving that rings it
 * (`scripts/measure-fountain-rim-step.mts`) against a 0.62 m walking step — so
 * whether a route can get in at all comes down to whether the terrain happens
 * to run high enough on *some* bearing round the rim. Measured with this rule
 * removed: four of the five CI seeds still get in, by luck; **seed 11 does not
 * get in anywhere** (0.658 m of step over ground that varies by 5 mm all the
 * way round). Which is a fair description of why the rule belongs here rather
 * than as a nudge to `BUILDING_STEP_UP`: a child hopping a wall is not taking
 * a step, and holding her to one was never right — it merely happened to be
 * survivable while nothing hoppable had a drop behind it.
 *
 * ## Paving costs less to walk on (issue #416)
 *
 * Jim, 31 August 2026: *"the pathfinding seemingly gives no weighting to paths
 * (for player and NPC) - make it prefer walking on paths, but off them is
 * possible too if you with some reasonable weighting penalty"*. Every step used
 * to cost the same whatever it was standing on, so a route crossed a lawn as
 * readily as it followed the street, and the park's whole path network was
 * decoration.
 *
 * So a cell now also carries **whether it is paved**, stamped from the drawn
 * network exactly as the colliders are stamped (`world/paving.ts`, published by
 * `pathGraph.ts`'s `buildPaths`), and a step onto an unpaved cell is charged
 * {@link OFF_PATH_COST_MULTIPLIER}. The multiplier is *one* number in *one*
 * module, and because both movers plan on this class — the player's tap-to-walk
 * grid in `Game.ts` and `JourneyPlanner`'s per-space grids for the children —
 * there is no second copy of it anywhere to drift.
 *
 * Three consequences worth knowing:
 *
 * - **The heuristic stays admissible.** Octile distance is in cell units at
 *   cost 1, and paving is the cheapest thing there is, so it still never
 *   overestimates: A* remains optimal, and the search is not slower for it.
 * - **Nothing becomes unreachable.** A multiplier is a preference, not a wall.
 *   Every node that had an edge still has it, at a higher price; grass, the
 *   roof garden's meadow and the gaps between attractions are all exactly as
 *   reachable as before.
 * - **Smoothing had to learn about it too**, or the whole thing would be
 *   silently undone — see {@link smooth}. A string-pull that only asked
 *   "is the chord walkable?" would straighten a route that carefully followed
 *   the paving right back across the grass it was avoiding.
 *
 * Where no paving has been published — every interior, and any harness that
 * never builds a garden — the stamp finds nothing and every cell costs the same
 * {@link OFF_PATH_COST_MULTIPLIER}. (This used to say "every cell costs 1": it
 * never did, since {@link costOf} charges the unpaved price for every unpaved
 * cell. A lattice priced flat is the same search whichever flat price it is, so
 * routes over plain ground are the ones this router gave before #416; what the
 * flat price does change is how dear a level connector's walk, charged at its
 * bare length, is against the floor either side of it.)
 *
 * ## Nothing here happens per frame
 *
 * The lattice is built lazily, on the first route asked for in a space, and
 * kept until the space changes (the soft play bounds move) or the collision
 * world changes (`CollisionWorld.revision`). It no longer cares how high the
 * walker stands — every level is in it, so climbing the deck does not force a
 * rebuild the way moving half a storey used to. A route is planned **once per
 * tap** and then simply followed; the per-frame cost of a routed walk is one
 * distance check more than an unrouted one, and no allocation. Every buffer
 * below is allocated per lattice and reused.
 *
 * ## When there is no route
 *
 * There is always an answer. A* keeps the reachable node that got closest to
 * the goal — closest planar, with a gentle preference for the goal's own level
 * among near-ties — so an unreachable destination yields a route to the
 * nearest place she *can* stand, and `TapNavigator` walks her there and stops.
 * It returns nothing only when it has no lattice covering where she is
 * standing, which is `TapNavigator`'s cue to fall back to the old
 * straight-line seek and behave exactly as the game did before.
 */

/**
 * Lattice pitch, in metres.
 *
 * Half a metre against a 0.62 m walker radius: fine enough that the gaps
 * between trees and the doorways between stalls survive, coarse enough that the
 * whole park is a few hundred cells square and builds in a few tens of
 * milliseconds. Cells are classified by their **centre**, so the lattice is
 * very slightly optimistic about tight corners — which is the right way to be
 * wrong. An optimistic route clips a corner and the collision resolver slides
 * her round it; a pessimistic one seals a gap she can plainly see and walks her
 * the long way about.
 */
/**
 * The lattice's cell pitch — the one owner. Exported for a caller sampling one
 * cell outside a stamp (`parkLayout.ts`) and for instruments that walk the grid
 * (`measure-walk-reach.mts`).
 */
export const NAV_CELL = 0.5;
/**
 * **How every lattice in the process has been built** — for the checks, which
 * count rather than time (`check:library`'s NAV REBUILDS). `full` is a whole
 * lattice laid down from nothing; `patched` is one brought up to date by
 * redoing only the cells a collider change touched ({@link NavGrid}'s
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
 * the clock: rows of the boundary's `contains` sweep, rows of solids (every
 * collider is offered to each band, so wider is cheaper overall), rows of the
 * bridge exemption, and cells of levels. The budget, not these, decides how
 * many pieces a frame runs; these decide how far past it the last one can run.
 *
 * Since the warm-up shares one 2 ms frame budget with every route search
 * (`RouteScheduler`), a piece has to be well under it. Measured on the park
 * (seed 5, Node, 13 Nov 2026), per piece, cold JIT / warm: 48 solid rows were
 * **4.30 / 1.64 ms**, 12 are 2.65 / 0.71 (phase total 16.5 → 22.9 ms cold,
 * 8.9 → 11.4 warm); 128 level cells were 1.17 / 0.74 ms, 64 are about half.
 * The cold figures are the first build of a process, which is laid behind the
 * cat bus.
 */
const BUILD_BOUNDARY_ROWS = 8;
const BUILD_SOLID_ROWS = 12;
const BUILD_BRIDGE_ROWS = 16;
const BUILD_LEVEL_CELLS = 64;

/**
 * **Milliseconds of route-finding one frame may spend** — lattice building and
 * search together, her lattice, her companions' routes and the crowd's: the one
 * owner, spent by `RouteScheduler` (`routeScheduler.ts`), which `Game` runs
 * every frame and every frame of the cat-bus ride. About a quarter of the
 * 8.3 ms frame the game is held to. (It was the lattice warm-up's alone, with
 * every search free on top of it, until step 1b's second half.)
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

/** Metres of lattice built beyond the soft play boundary, for elbow room. */
const MARGIN = 2;

/**
 * The biggest height change between neighbouring nodes a route may take.
 *
 * The same step the building already uses for "can you walk up this?", applied
 * in both directions: up, because a taller rise is not walkable at all; down,
 * because a bigger drop is a fall, and a route should not casually walk a child
 * off the edge of a deck on the way to somewhere else. The ball pit's 0.5 m lip
 * sits comfortably under it and stays walkable, as it must.
 */
const MAX_STEP = BUILDING_STEP_UP;

/**
 * How much dearer a metre walked through a hoppable wall's band is than a
 * metre of open park. **2.65, and it is a measurement, not a round number.**
 *
 * A multiplier `M` prices a crossing of a band `w` wide at `(M - 1) * w` metres
 * over walking through it. Why it is a multiplier on distance rather than a
 * flat toll, and why an edge touching a band gets the hop's level rule instead
 * of the walk's, are both in this file's header; neither is restated here.
 *
 * ## Where 2.65 comes from
 *
 * It is pinched between two measured cliffs, and it is the middle of the only
 * interval that clears both. `scripts/sweep-hop-multiplier.mts` walks the
 * constant across the real router and runs the real checks at each value.
 *
 * **The floor is the fountain**, `check:fountain-hop`, on all five CI seeds:
 * walking past the basin must not paddle through it. Red at `M = 2.3`, green
 * from `M = 2.4`. The binding seed is **24**, and no other seed can see this —
 * seeds 5, 11, 18 and the canonical park are all still green at 2.2.
 *
 * **The ceiling is the kerb**: a destination 2–6 m out on the grass must not
 * send a child round the houses to reach it — Jim's own named failure mode, and
 * `stepping off the kerb stays a step`'s 73% bar. Measured on all five seeds,
 * green at 2.6 and 2.7, **red at 2.55** (seed 18, 85.7%) and **red at 2.75**
 * (canonical, 120.5%). So the all-green run is `[2.6, 2.7]` and 2.65 is its
 * middle.
 *
 * The old **6.4** came from a real measurement — the p90 of the pooled
 * garden-wall detours (how far a walker who cannot jump goes round each
 * hoppable wall) — but that derivation
 * only ever asked the *floor* question, "is a wall walked round?", and never
 * the ceiling one. At 6.4 the kerb worst case is **183.9%** on the canonical
 * park and **202.4%** on seed 24, against the 73% bar: a child stepping four
 * metres onto the grass looped round a low wall to get there.
 *
 * ## Read the worst case, not the mean, and know that it jumps
 *
 * The cost of the change is small in the middle and large in the tail — mean
 * extra walking is **+0.05 m** over 342 probes — because this is a worst case on
 * a handful of spots, not a park-wide slowdown. And the worst case is **not
 * monotone in M**: it is a worst-of-105 over routes whose topology flips as the
 * price of a crossing moves, so the canonical park reads 12.5% at 2.7 and
 * 120.5% at 2.75. That is real, reproducible router behaviour, not noise
 * (2.8 re-measured to 120.5% to the decimal).
 *
 * **So do not nudge this number.** Re-run the sweep and take the middle of the
 * green run, because the value either side of a green one can be four times
 * worse. If the park's walls or the fountain change shape, the cliffs move and
 * this is re-derived, not adjusted.
 *
 * **Both cliffs above were measured when a band's price was `ground * M`**,
 * before {@link bandedStep} (25 Sep 2026). The floor is unaffected — the
 * fountain's band is all paving, priced identically under both rules. The
 * kerb ceiling is not: a band on the lawn now costs 3.25 a metre where it cost
 * 4.24, so the red values of 2.55/2.75 no longer describe this router and the
 * window has to be re-swept before this number is next moved.
 */
const HOP_COST_MULTIPLIER = 2.65;

/**
 * **What a metre of one cell costs: its ground, plus the hop if it is in a
 * band.** The one place the two weightings meet.
 *
 * The hop is priced as a **premium added to walking the same metre**, and the
 * premium is the same wherever the wall stands: `(M - 1)` of the lattice's
 * cheapest metres (`flat` — a metre of paving where the lattice has any, and
 * the flat unpaved price where it has none) per metre of band. That is what
 * {@link HOP_COST_MULTIPLIER}'s own derivation says it is ("prices a crossing
 * of a band `w` wide at `(M - 1) * w` metres over walking through it"), and it
 * is what "every hoppable wall in the game is priced the same"
 * ({@link NavGrid}'s `hopBand`) means.
 *
 * **It used to be multiplied into the ground cost instead, and that broke
 * both of those claims on the lawn.** With `ground * M`, a band on paving cost
 * `M` a metre but a band on grass cost `OFF_PATH_COST_MULTIPLIER * M` — 4.24
 * against 2.65 — so a low wall standing on the lawn beside a kerb (exactly
 * where `Scenery.ts` stands benches and hiding walls, "flush with the path at
 * various places") charged a child 1.6 times the hop premium to step over it,
 * and the router walked her along the paving and round its end instead.
 * Measured on the accepted parks, 25 Sep 2026: seed 0, a lawn bench along the
 * kerb at z = -5.25, a spot 2.7 m off the kerb behind it — **8.02 m** round the
 * end against **4.45 m** over it, +80.4%; seed 9, a walk down the band of a
 * wall between two bushes — **19.68 m** round by the paving against **9.06 m**,
 * +117.2%. `check:path-preference`'s `stepping off the kerb stays a step` bar
 * is 73%. A lattice with no paving in it (every interior, and that check's
 * unweighted comparison) prices every cell alike, so it never saw the
 * difference: only the weighted router, the one the game runs, paid it.
 *
 * Written as `flat * M + (ground - flat)` (per metre) so that the two cases the old rule
 * already got right come out as **the very same float** it gave, and A*'s
 * tie-breaks there are bit-for-bit what they were: a band on paving
 * (`1 * M + 0`), and every band in a lattice with no paving at all
 * (`1.6 * M + 0`). So the fountain, which stands in the paved plaza, is priced
 * exactly as it was when `check:fountain-hop` measured the floor of `M` (every
 * band cell inside the plaza is paved: 197 of 197 on seed 24, the binding seed,
 * and 202 of 202 on the canonical park, measured 25 Sep 2026), and nothing
 * indoors moves. Only a band on unpaved ground in a paved lattice
 * changes: 4.24 a metre becomes 3.25.
 *
 * Still admissible: `ground >= flat >= 1`, so every edge costs at least its
 * own geometric length and the octile heuristic stays a lower bound.
 */
function bandedStep(step: number, ground: number, inBand: boolean, flat: number): number {
  // `(step * M) * flat + 0` is the old `(step * M) * ground` to the bit
  // whenever `ground === flat`, in the same order of operations.
  return inBand ? step * HOP_COST_MULTIPLIER * flat + step * (ground - flat) : step * ground;
}

/**
 * How far apart two levels of one cell may match a height being looked up —
 * the same step, because "the level your feet are on" and "a level you could
 * step to" are the same fact to a walker.
 */
export const MAX_LEVEL_GAP = MAX_STEP;

/**
 * A reference height above everything walkable, for asking the sampler
 * "what is the topmost surface here?". The tallest walkable thing in the game
 * is the castle's top deck at ~18 m; nothing legitimate approaches this.
 *
 * Exported so `scripts/check-park.mts` can ask the same "what's the topmost
 * surface here" question its own invariant 2 needs (a bridge deck stands
 * several metres up, so a check that samples from ground level never finds
 * it) without a second "high enough" number that could drift from this one.
 */
export const TOP_REFERENCE = 500;

/** Surfaces closer than this are one surface, asked twice. */
const LEVEL_EPSILON = 0.01;

/** Most levels one cell can carry. The castle's tower is six (five decks and
 *  the ground); nothing else in the game reaches four. */
const MAX_LEVELS_PER_CELL = 8;

/** Rings of cells searched for somewhere to stand when the walker is inside something. */
const START_SEARCH_RINGS = 8;

/**
 * Ceiling on A* expansions, as insurance rather than as tuning.
 *
 * A reachable goal is found in a few thousand; a hopeless one floods the whole
 * lattice, and this protects against that flood being exceeded by some future,
 * larger space. Nodes rather than cells now, but the park is single-level
 * almost everywhere, so the count is the same.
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
/** What {@link NavGrid.floodFrom} reached. See there. */
export interface ReachSet {
  /** Can a walker at the flood's start get to `(x, z, y)`? */
  readonly has: (x: number, z: number, y: number) => boolean;
  /** Every lattice cell the flood reached, as its centre, once each. */
  readonly forEachCell: (visit: (x: number, z: number) => void) => void;
}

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
 * right back across it, and the feature would be inert while looking
 * implemented.
 *
 * So a chord is taken only when it is no dearer, in the router's own currency,
 * than the legs it replaces — plus this. The allowance exists because a curve
 * is a polygon on a lattice: a chord across the inside of the ring road is
 * *geometrically* the walk a person takes, and refusing it for a few
 * centimetres of grass at the apex would emit a waypoint every half metre round
 * the whole ring, which walks jerkily and eats {@link MAX_ROUTE_WAYPOINTS}.
 *
 * Because each emitted segment is bounded against the legs beneath it, the
 * bound composes: **the smoothed walk is never more than 8% dearer than the
 * weighted route it smooths.** Measured on the built park, the ring's paving is
 * wide enough that chords of up to ~17 m stay on it outright, so this allowance
 * is headroom rather than something the smoother leans on.
 */
const SMOOTH_CORNER_TOLERANCE = 0.08;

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
const WALL_STEP_SAMPLES = [0, 0.5, 1] as const;

/** A whole lattice put aside by a grid that follows her — see `NavGrid`'s `shelf`. */
interface ShelvedLattice {
  readonly boundary: ParkBoundary;
  readonly revision: number;
  readonly cells: number;
  readonly originX: number;
  readonly originZ: number;
  readonly blocked: Uint8Array<ArrayBuffer>;
  readonly hopBand: Uint8Array<ArrayBuffer>;
  readonly paved: Uint8Array<ArrayBuffer>;
  readonly flatCost: number;
  readonly levelStart: Int32Array<ArrayBuffer>;
  readonly nodeHeight: Float32Array<ArrayBuffer>;
  readonly nodeCell: Int32Array<ArrayBuffer>;
  readonly nodeCount: number;
  readonly connectorEdges: Map<number, ConnectorEdge[]>;
  readonly builtConnectors: readonly LevelConnector[];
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

export class NavGrid {
  /** Cells per side. 0 until the first lattice is built. */
  private cells = 0;
  /** World position of the centre of cell (0, 0). */
  private originX = 0;
  private originZ = 0;

  private blocked = new Uint8Array(0);
  /**
   * 1 where a hoppable collider's fattened footprint falls — a cell she may
   * cross, at {@link HOP_COST_MULTIPLIER} times the price. A flag rather than a
   * per-cell cost because every hoppable wall in the game is priced the same:
   * one number, one owner, and no per-collider tuning to drift. `blocked` still
   * wins wherever both apply, since the search reads it first.
   */
  private hopBand = new Uint8Array(0);
  /**
   * 1 where the drawn path network paved this cell. Two-dimensional like
   * {@link blocked}, and for the same reason: paving is a property of the
   * ground plan, and a bridge deck carrying the path (`drapePathsOverBridges`)
   * is paved at the same `x, z` as the ribbon that climbs onto it.
   */
  private paved = new Uint8Array(0);
  /**
   * The price of this lattice's cheapest metre: 1 where any cell is paved, and
   * the flat unpaved price where none is (every interior, whose lattice lies
   * far from the garden's paving). The unit a hop's premium is counted in —
   * see {@link bandedStep}.
   */
  private flatCost: number = OFF_PATH_COST_MULTIPLIER;
  /** Level count prefix: cell `c`'s nodes are `levelStart[c] .. levelStart[c+1]`. */
  private levelStart = new Int32Array(0);
  /** Height of each node's surface, descending within a cell. */
  private nodeHeight = new Float32Array(0);
  /** The cell each node stands in. */
  private nodeCell = new Int32Array(0);
  private nodeCount = 0;

  /**
   * The search {@link findRoute} runs to the end in one call — the one every
   * synchronous asker shares (the checks, the layout, `fountainHop`).
   */
  private readonly syncSearch = new SearchContext();
  /**
   * The search a {@link RouteRequest} runs **a slice at a time**
   * ({@link advanceRequest}), and the request it is running for. Its own
   * scratch, so a synchronous `findRoute` asked between two of its slices
   * cannot disturb it. Allocated on the first request.
   */
  private queuedSearch: SearchContext | null = null;
  private queuedFor: RouteRequest | null = null;
  /** {@link RouteRequest.serial} of the asking {@link queuedFor} was begun for. */
  private queuedSerial = -1;
  /**
   * **Which lattice this is**, bumped whenever a build starts or ends and on
   * every patch — every change to the arrays a search reads. A search paused
   * on one generation is begun afresh on the next, never continued over
   * node numbers that now mean other places.
   */
  private generation = 0;

  /** The node path A* found, start-first, and how each step was taken. */
  private path = new Int32Array(0);
  private pathVia = new Int32Array(0);
  /** The path as world points plus heights. */
  private pointX = new Float32Array(0);
  private pointZ = new Float32Array(0);
  private pointY = new Float32Array(0);
  /**
   * Points the string-pull must emit exactly as they stand, and never
   * straighten across: a connector's own stair treads, and any point standing
   * in a hoppable wall's band. Both for the same reason — the route was planned
   * to pass through *that* spot, and a chord that cuts the corner off it is a
   * chord across somebody's stair or over a wall the route decided to pay for.
   */
  private pointRigid = new Uint8Array(0);

  /** Connector edges by node, rebuilt with the lattice. */
  private connectorEdges = new Map<number, ConnectorEdge[]>();
  private builtConnectors: readonly LevelConnector[] = [];

  private built = false;
  private builtBoundary: ParkBoundary | null = null;
  private builtRevision = -1;

  /**
   * **The lattice she left, kept** — for a grid that follows her
   * (`pinnedBoundary` null): the park's whole lattice is put on this shelf
   * when she walks into a room, and taken down again when she walks back out,
   * brought up to date by a patch like any other. Without it every way out of
   * every room re-laid the whole park — 380 ms of building (Node, seed 5) that
   * the 2 ms budget spreads over ~200 frames, during which her taps had no
   * route to walk and the crowd's plans waited behind it. One shelf: the space
   * she was last in. A room's boundary is made afresh on each entry, so only a
   * boundary that is the same object — the garden's — ever comes down again.
   */
  private shelf: ShelvedLattice | null = null;

  private reachedGoal = false;
  private routeEndY = 0;

  private readonly collision: CollisionWorld;
  /** The walker's own half-width — every collider is fattened by it. */
  private readonly walkerRadius: number;
  /**
   * The apex of the walker's jump above their own feet — `Player`'s
   * `JUMP_APEX_HEIGHT`, the same number its auto-hop lookahead is fed. Passed
   * in rather than imported so the one derivation of it stays in `Player`,
   * and handed straight to `Collision`'s shared {@link autoHopClears}.
   */
  private readonly hopApex: number;
  /**
   * The declared ways between levels — `WalkSurfaces.connectors`, read at
   * lattice build so a connector registered while the world goes up is in
   * the first lattice anyone asks for. See the file comment.
   */
  private readonly connectors: () => readonly LevelConnector[];
  /**
   * True over any registered bridge deck or ramp — `ParkTrain.bridges`, one
   * `covers(x, z)` per bridge, OR'd together. Every cell this answers true
   * for is exempt from collider stamping (Decision 8: the deck wins the
   * cell, because what is under it — the fenced rail corridor — was already
   * unwalkable) and is given exactly one level, the bridge's own surface —
   * see `rebuild`'s two uses of this. Defaults to "no bridges anywhere",
   * which is every space but the park itself.
   */
  private readonly bridgeCovers: (x: number, z: number) => boolean;
  /**
   * The one space this grid plans in, or `null` to follow the player.
   *
   * `collision.playBounds` is a **single mutable** (`Collision.ts`'s
   * `setPlayBounds`) that is swapped as the *player* changes space — the
   * garden's boundary out in the park, a circle round the interior origin when
   * they walk into the castle, another when they enter a hotel room. The
   * player's own `NavGrid` wants exactly that, because the player is who it
   * plans for, so `null` is the default and `Game.ts`'s instance is unchanged.
   *
   * Nobody else can use it. Issue #350 gives the park's children real
   * destinations planned on this same pathfinder, and a grid that followed
   * `playBounds` would be wrong twice over: it would rebuild its whole lattice
   * every time the player crossed a threshold, and — much worse — it would
   * plan a *park* child's walk on the *castle's* lattice for as long as the
   * player was indoors. Two spaces, two grids, each pinned to the boundary of
   * the space it plans in.
   *
   * This is deliberately not a second pathfinder. It is the same class, the
   * same lattice, the same A*; the only thing a caller may vary is which
   * space's floor it is laid over. Requirement 2 of #350 is that children walk
   * on "the same pathfinding as the player", and sharing the implementation is
   * the only way that stays true as the pathfinder changes.
   */
  private readonly pinnedBoundary: ParkBoundary | null;
  /**
   * The square of the space's lattice this grid is built over, or `null` for
   * the whole of it — see {@link NavGrid.around}.
   */
  private windowAround: { readonly x: number; readonly z: number; readonly half: number } | null = null;

  /**
   * **This lattice, over a small square of its space** — for the put-down rule
   * (`world/dismount.ts`), which asks "can she walk out of here?" every time
   * the game puts her down, and must ask it of exactly the cells a tap is
   * routed over: the whole space's lattice is 524 ms to build for the park
   * (measured 17 Oct 2026), and a ride's end cannot wait for that.
   *
   * Not a second lattice. It is this class, built by `rebuild` as ever: every
   * cell in it is the cell the space's own lattice has — the same centre, in the
   * same frame — classified by the same stamps, boundary band and bridge
   * exemption, given the same levels, and joined by the same steps and
   * connector edges. There are only fewer of them: the `(2·half + 1)²` round the
   * cell holding `(x, z)`. Cells the space's lattice would not reach are outside
   * its boundary, so its band blocks them here as it would there.
   *
   * `standsOnSolids` as the space's lattice was built — true for the player's
   * own (`playerLattice.ts`), whose solids within a step are floor to her.
   */
  static around(
    collision: CollisionWorld,
    walkerRadius: number,
    hopApex: number,
    connectors: () => readonly LevelConnector[],
    bridgeCovers: (x: number, z: number) => boolean,
    x: number,
    z: number,
    half: number,
    standsOnSolids = false,
  ): NavGrid {
    const grid = new NavGrid(collision, walkerRadius, hopApex, connectors, bridgeCovers, null, standsOnSolids);
    grid.windowAround = { x, z, half };
    return grid;
  }

  constructor(
    collision: CollisionWorld,
    /** The walker's own half-width — every collider is fattened by it. */
    walkerRadius: number,
    /**
     * The apex of the walker's jump above their own feet — `Player`'s
     * `JUMP_APEX_HEIGHT`, the same number its auto-hop lookahead is fed. Passed
     * in rather than imported so the one derivation of it stays in `Player`,
     * and handed straight to `Collision`'s shared {@link autoHopClears}.
     */
    hopApex: number,
    /**
     * The declared ways between levels — `WalkSurfaces.connectors`, read at
     * lattice build so a connector registered while the world goes up is in
     * the first lattice anyone asks for. See the file comment.
     */
    connectors: () => readonly LevelConnector[] = () => [],
    /** See {@link bridgeCovers}. */
    bridgeCovers: (x: number, z: number) => boolean = () => false,
    /** See {@link pinnedBoundary}. */
    pinnedBoundary: ParkBoundary | null = null,
    /** See {@link standsOnSolids}. */
    standsOnSolids = false,
  ) {
    this.collision = collision;
    this.walkerRadius = walkerRadius;
    this.hopApex = hopApex;
    this.connectors = connectors;
    this.bridgeCovers = bridgeCovers;
    this.pinnedBoundary = pinnedBoundary;
    this.standsOnSolids = standsOnSolids;
  }

  /**
   * **Whether the walker this lattice plans for stands on solids** — the
   * player, whose feet come to rest on a solid's top and who climbs one within
   * a step exactly as a deck (`world/standing.ts`), against everyone else in
   * the park, who walks the ground and never climbs.
   *
   * True for her own lattice (`Game`'s, which her parade shares): a solid
   * whose top is within one step of the ground under it is not a wall to her
   * but somewhere to walk — a bed, a bench, a cushion — so it is not stamped,
   * and every level is asked of her own rule, the walk sampler's ground or a
   * solid's top, whichever is higher within a step. A taller solid is stamped
   * as ever: getting onto a table takes a jump, and the lattice does not plan
   * jumps.
   *
   * False — the default, and so every lattice the crowd, the park generator
   * and the measures build — keeps the ground-only lattice exactly as it was,
   * cell for cell, so their routes and the parks they decide are untouched.
   */
  private readonly standsOnSolids: boolean;

  /** {@link levelsOf}'s last answer, keyed by the sampler it composed. */
  private levelsFor: { sample: GroundSampler; levels: GroundSampler } | null = null;

  /**
   * The sampler this lattice reads its levels from: the caller's own for a
   * ground walker, and for one who {@link standsOnSolids}, that sampler's ground
   * or the top of the highest solid within a step — her rule, through its one
   * owner. Memoised per sampler, so a lattice asked every frame composes once.
   */
  private levelsOf(sample: GroundSampler): GroundSampler {
    if (!this.standsOnSolids) return sample;
    if (this.levelsFor?.sample === sample) return this.levelsFor.levels;
    const levels = feetSampler(sample, this.collision);
    this.levelsFor = { sample, levels };
    return levels;
  }

  /**
   * Is this solid one she walks onto rather than round — its top a height in
   * the world, no more than a step above the ground under its centre? Only
   * ever true for a lattice that {@link standsOnSolids}.
   */
  /**
   * {@link walksOnto} for a wall segment, asked at the six places a walker's
   * feet are when she meets it: `reach` off the face either side, at both ends
   * and the middle. All six must be a step.
   */
  private walksOntoAlong(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    reach: number,
    topHeight: number,
    topIsAbsolute: boolean,
    sample: GroundSampler,
    standable = true,
  ): boolean {
    const length = Math.hypot(x2 - x1, z2 - z1);
    const nx = length > 1e-9 ? -(z2 - z1) / length : 0;
    const nz = length > 1e-9 ? (x2 - x1) / length : 0;
    for (const t of WALL_STEP_SAMPLES) {
      const x = x1 + (x2 - x1) * t;
      const z = z1 + (z2 - z1) * t;
      for (const side of [-1, 1]) {
        if (!this.walksOnto(topHeight, topIsAbsolute, x + nx * reach * side, z + nz * reach * side, sample, standable)) return false;
      }
    }
    return true;
  }

  private walksOnto(topHeight: number, topIsAbsolute: boolean, x: number, z: number, sample: GroundSampler, standable = true): boolean {
    if (!this.standsOnSolids || !standable || !topIsAbsolute || !Number.isFinite(topHeight)) return false;
    const ground = sample(x, z, topHeight);
    return topHeight <= solidStepCeiling(this.collision, x, z, ground);
  }

  /**
   * Did the last {@link findRoute} actually get where it was asked to go?
   *
   * False means the route ends at the closest reachable point instead, which is
   * a destination in its own right — see the file comment's last section.
   */
  get lastRouteReachedGoal(): boolean {
    return this.reachedGoal;
  }

  /**
   * The height of the surface the last route ends on — the goal's own level
   * when it was reached, and the level of the closest reachable point when it
   * was not. `TapNavigator` moves the marker there, so a child sees the level
   * her character is really going to.
   */
  get lastRouteEndY(): number {
    return this.routeEndY;
  }

  /**
   * Plans a walk from one world point to another, writing `x, z` pairs into
   * `out` and returning how many it wrote.
   *
   * `startY` and `goalY` say **which level** each end means — the walker's own
   * feet, and the height the tap's pick landed on. Two taps at the same `x, z`
   * on different levels are different destinations now, which is the point.
   *
   * Returns 0 only when there is no lattice covering the start — a walker
   * outside the current space's play bounds altogether — which the caller
   * should read as "route unknown, steer straight at it" rather than as "you
   * cannot get there".
   *
   * The final waypoint is the exact goal when it was reachable, and the closest
   * reachable point when it was not.
   */
  findRoute(
    startX: number,
    startZ: number,
    startY: number,
    goalX: number,
    goalZ: number,
    goalY: number,
    sample: GroundSampler,
    out: Float32Array,
  ): number {
    this.reachedGoal = false;
    this.routeEndY = startY;
    if (!this.ensureLattice(sample)) return 0;
    const search = this.syncSearch;
    if (!this.beginRoute(search, startX, startZ, startY, goalX, goalZ, goalY)) return 0;
    this.stepSearch(search, Infinity);
    const count = this.finishRoute(search, startX, startZ, startY, goalX, goalZ, sample, out);
    this.reachedGoal = search.reachedGoal;
    this.routeEndY = search.routeEndY;
    return count;
  }

  /**
   * **A route asked for and answered over as many frames as it takes** —
   * step 1b of the 120 fps plan (`docs/perf/FRAME-DROPS-2026-11.md`): one tap's
   * A\* was 33–35 ms in one frame on an M4 Pro, a crowd child's up to 37, and
   * a first plan in a castle floor built that floor's whole lattice inside the
   * child's frame (55 ms). {@link RouteScheduler} calls this with each frame's
   * deadline; it lays the lattice if it must (a slice at a time, {@link warm}),
   * then runs the request's A\* until the deadline, and returns true once the
   * request is answered — its `count`, `reachedGoal`, `endY` and waypoints
   * filled exactly as {@link findRoute} would have filled them for the same
   * question asked of the lattice as it then stands.
   *
   * **The same search, paused — not a different one.** The open list, scores
   * and fallback live in a {@link SearchContext} of their own; the loop is
   * {@link stepSearch}, the one `findRoute` runs, stopped between two
   * expansions and resumed there. So a finished route is the synchronous
   * route to the bit — `check:nav-frame` asks both of the same questions and
   * compares every float. If the lattice changes under a paused search (a
   * patch, a rebuild, her walking into another space), it is begun again on
   * the new one rather than continued over node numbers that now mean other
   * places.
   */
  advanceRequest(request: RouteRequest, deadline: number): boolean {
    const sample = request.sample;
    if (!sample) return this.answer(request, 0, false, request.startY);
    // The lattice first: a request is never answered from a half-laid one,
    // and never makes one whole in a single task either.
    if (!this.latticeReady()) {
      const left = deadline - performance.now();
      if (!(left > 0)) return false;
      const ready = this.warm(sample, left);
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
      if (!this.beginRoute(search, request.startX, request.startZ, request.startY, request.goalX, request.goalZ, request.goalY)) {
        this.queuedFor = null;
        return this.answer(request, 0, false, request.startY);
      }
      request.begins += 1;
    }
    if (!this.stepSearch(search, deadline)) return false;
    const count = this.finishRoute(search, request.startX, request.startZ, request.startY, request.goalX, request.goalZ, sample, request.out);
    this.queuedFor = null;
    request.expansions = search.expansions;
    return this.answer(request, count, search.reachedGoal, search.routeEndY);
  }

  /** Fills a request's answer; always true, for {@link advanceRequest}'s returns. */
  private answer(request: RouteRequest, count: number, reachedGoal: boolean, endY: number): boolean {
    request.count = count;
    request.reachedGoal = reachedGoal;
    request.endY = endY;
    return true;
  }

  /**
   * Is the lattice in hand the one a question asked now would be answered on —
   * laid over this space's boundary, at the collision world's revision, with
   * no build in flight? What {@link ensureLattice} would leave untouched.
   */
  private latticeReady(): boolean {
    const boundary = this.pinnedBoundary ?? this.collision.playBounds;
    return this.built && this.pendingBuild === null && this.builtBoundary === boundary && this.builtRevision === this.collision.revision;
  }

  /**
   * A route's two ends as nodes, and `search`'s A\* begun between them —
   * {@link findRoute}'s own preamble, shared with {@link advanceRequest}.
   * False when there is no answer to search for: the start off the lattice or
   * nowhere to stand near it, or the goal off the lattice (both of which
   * `findRoute` reports as 0 waypoints).
   */
  private beginRoute(
    search: SearchContext,
    startX: number,
    startZ: number,
    startY: number,
    goalX: number,
    goalZ: number,
    goalY: number,
  ): boolean {
    let startCell = this.cellAt(startX, startZ);
    if (startCell < 0) return false;
    if (this.blocked[startCell] === 1) {
      // Standing inside something — squeezed against a wall, or dropped in by a
      // ride. Route from the nearest place she could stand instead; the walk
      // out of the overlap is the collision resolver's job and it is already
      // doing it.
      startCell = this.nearestFreeCell(startCell);
      if (startCell < 0) return false;
    }
    const startNode = this.nodeNearest(startCell, startY);
    if (startNode < 0) return false;

    const goalCell = this.cellAt(goalX, goalZ);
    // A goal off the edge of the lattice is not "unreachable", it is
    // unknowable. Say so, and let the caller fall back.
    if (goalCell < 0) return false;
    const goalNode = this.standableNodeIn(goalCell, goalY);

    this.beginSearch(search, startNode, goalNode, goalCell, goalY);
    return true;
  }

  /**
   * A finished search, read back as waypoints in `out` — the tail of
   * {@link findRoute}, shared with {@link advanceRequest}. Records in
   * `search` whether the goal was reached and the height the route ends at.
   */
  private finishRoute(
    search: SearchContext,
    startX: number,
    startZ: number,
    startY: number,
    goalX: number,
    goalZ: number,
    sample: GroundSampler,
    out: Float32Array,
  ): number {
    const endNode = search.endNode;
    const goalNode = search.goalNode;
    // Reaching the goal *node* is reaching the goal: the node was chosen as
    // the goal cell's level nearest `goalY`, so the level agreement is already
    // in the choice — a caller who only knows "somewhere on the ground" still
    // gets an honest yes on a hilltop whose one level is the hill.
    search.reachedGoal = endNode === goalNode && goalNode >= 0;
    // A node's height is its level at the **cell centre**, up to 0.35 m from
    // the goal itself, and a reached route's last waypoint is the goal, not the
    // centre. On anything but level ground those are different heights: on the
    // fountain's tilted wading plane, 12 mm — seed 10 at restart 0 on one CI
    // run, "ends at 0.307 m, water 0.295 m" — and on a slope, more. So a
    // reached route reports the goal node's level *at the goal*: the surface a
    // walker standing on that node meets as she steps across to it, which is
    // exactly the sampler's question with the node's height as its reference.
    const nodeY = this.nodeHeight[endNode] ?? startY;
    search.routeEndY = search.reachedGoal ? this.levelsOf(sample)(goalX, goalZ, nodeY) : nodeY;

    const pathLength = this.reconstruct(search, search.startNode, endNode);
    return this.smooth(startX, startZ, startY, goalX, goalZ, pathLength, search.reachedGoal, search.routeEndY, out);
  }

  /**
   * **Is this somewhere a walker could stand — and therefore somewhere a route
   * could end?**
   *
   * This is exactly the test {@link findRoute} applies to its own goal, asked
   * of the same lattice, through the same {@link standableNodeIn}: there is
   * deliberately no second definition of "standable" for a caller to fall out
   * of step with. A point this returns false for can never be arrived at, so
   * asking for a route to it is asking for a route that cannot exist.
   *
   * `y` says which **level** is meant, the same way `findRoute`'s `goalY` does;
   * `sample` is needed for the same reason it is there, because the lattice is
   * built lazily on the first question anyone asks of it.
   *
   * Note the asymmetry, and that it is the router's and not an oversight:
   * `findRoute` will happily *start* from a blocked cell, routing from the
   * nearest free one instead, because a walker really can be squeezed inside
   * something and still need to walk out. It will not *finish* on one.
   */
  canStandAt(x: number, z: number, y: number, sample: GroundSampler): boolean {
    if (!this.ensureLattice(sample)) return false;
    const cell = this.cellAt(x, z);
    if (cell < 0) return false;
    return this.standableNodeIn(cell, y) >= 0;
  }

  /**
   * The node of `cell` a walker would stand on at height `y`, or **-1** when
   * the cell is blocked or carries no level at all.
   *
   * The one owner of "a route may end here", read by {@link findRoute} for its
   * goal and by {@link canStandAt} for everyone else.
   */
  private standableNodeIn(cell: number, y: number): number {
    if (this.blocked[cell] === 1) return -1;
    return this.nodeNearest(cell, y);
  }

  // ------------------------------------------------------------- the lattice

  /**
   * **Lays the lattice over `boundary` now, whole, in this one task.** This is for the
   * one moment a long task costs a child nothing: a boot with no cat-bus ride
   * to lay her lattice behind. That is a continued save or a deep link, and
   * `main.ts`'s `finishLaunch` calls it through `Game.layNavigationNow`
   * before the first frame is drawn. Everywhere else, the lattice is laid
   * a slice a frame ({@link warm}).
   *
   * Without this, a no-bus boot laid her park lattice at 2 ms a frame
   * from the first frame. That took about 1 s on an M4 Pro, and about 10 s
   * on the 4× CPU phone stand-in, and until it was done her taps walked
   * straight at the spot, unrouted.
   *
   * `boundary` defaults to the space she is in. Laying another space first,
   * then hers, leaves the other one on the {@link shelf}. That is how a boot
   * restored into a room has the garden's lattice waiting for the way out.
   * Returns false when the boundary has no extent to lay a lattice over.
   */
  layNow(sample: GroundSampler, boundary?: ParkBoundary): boolean {
    return this.ensureLattice(sample, boundary);
  }

  /**
   * Builds or rebuilds the lattice if the one in hand does not describe the
   * space the walker is in (or `boundary`, for {@link layNow}). Returns false
   * if there is no usable lattice at all.
   */
  private ensureLattice(
    sample: GroundSampler,
    // See {@link pinnedBoundary}: `null` means "wherever the player is", which
    // is what the player's own grid wants and what this has always done.
    boundary: ParkBoundary = this.pinnedBoundary ?? this.collision.playBounds,
  ): boolean {

    // A build {@link warm} left part-laid: this asker cannot wait a frame, so
    // the rest of it is laid now — the remainder only, never a fresh start.
    const pending = this.pendingBuild;
    if (pending) {
      if (pending.boundary === boundary) {
        const began = performance.now();
        this.advanceBuild(pending, sample, Infinity);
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
      if (this.builtRevision === this.collision.revision) return true;
      // A collider came or went since this lattice was laid: redo the cells it
      // touched, never the whole space (docs/perf/FRAME-DROPS-2026-11.md — a
      // whole rebuild was 0.5 s on an M4 Pro, twice per story time).
      if (NAV_GRID_BUILDS.patching) {
        const began = performance.now();
        if (this.patch(boundary, sample)) {
          const took = performance.now() - began;
          NAV_GRID_BUILDS.patchMs += took;
          NAV_GRID_BUILDS.worstPatchMs = Math.max(NAV_GRID_BUILDS.worstPatchMs, took);
          if (NAV_GRID_BUILDS.verify) this.verifyAgainstWhole(boundary, sample);
          return true;
        }
      }
    } else {
      // Into a new space: the lattice in hand goes on the shelf first.
      this.shelve();
    }

    const began = performance.now();
    this.rebuild(boundary, sample);
    const took = performance.now() - began;
    NAV_GRID_BUILDS.fullMs += took;
    NAV_GRID_BUILDS.worstFullMs = Math.max(NAV_GRID_BUILDS.worstFullMs, took);
    return this.built;
  }

  private rebuild(boundary: ParkBoundary, sample: GroundSampler): void {
    this.pendingBuild = null;
    const levels = this.levelsOf(sample);
    if (!this.frameLattice(boundary)) return;
    const side = this.cells;
    const total = side * side;
    this.rebuildFramed(boundary, sample, levels, side, total);
  }

  /**
   * Sizes and places the lattice over `boundary` and clears its cell arrays —
   * the head of every whole build, one-shot or sliced. False (and `built`
   * false) when the boundary has no extent to lay a lattice over.
   */
  private frameLattice(boundary: ParkBoundary): boolean {
    // The arrays below are about to be cleared and refilled: any search paused
    // over them is over a lattice that is going.
    this.generation += 1;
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
      this.hopBand = new Uint8Array(total);
      this.paved = new Uint8Array(total);
      this.levelStart = new Int32Array(total + 1);
    } else {
      this.blocked.fill(0);
      this.hopBand.fill(0);
      this.paved.fill(0);
    }
    return true;
  }

  private rebuildFramed(boundary: ParkBoundary, sample: GroundSampler, levels: GroundSampler, side: number, total: number): void {
    // The soft boundary first: everything the resolver would push her back
    // inside of is simply not part of the map.
    // Asked of the boundary itself, so the lattice and `CollisionWorld`'s
    // clamp cannot disagree about where the park ends. If they ever do,
    // tap-to-move routes to somewhere walking refuses to go.
    // The boundary band — every cell outside the park or within a walker of
    // its edge — the set `distanceToEdge(x, z) < walkerRadius` describes,
    // built the way every wall's band is: block what `contains` says is
    // outside, then `stampSegment` each segment of `outline()` at the
    // walker's radius. Asking `distanceToEdge` per cell instead scans the
    // spline's 512 vertices 134k times: measured 189 ms of a 195 ms lattice
    // build, paid by the player's grid, every journey grid and the layout's
    // doormat probe alike.
    //
    // **Equivalent, not identical by construction.** For the park's spline,
    // `outline()` and `distanceToEdge` read the same 512-sample table, so they
    // are one curve. For a circle boundary they are not: the outline is an
    // inscribed 512-gon, so a cell can sit up to r(1 - cos(pi/512)) inside the
    // true circle's band and outside the polygon's — 0.57 mm at r = 30, 2.3 mm
    // at r = 120, against a 500 mm cell. Small, and empirical, which is why
    // `check:nav-routes`'s band clause compares every cell centre of a
    // colliders-free lattice against the per-cell rule on every run (exact on
    // the spline, within that chord error on a circle) and fails naming the
    // cell. That clause is the guard; this comment is not.
    this.stampBoundary(boundary, 0, side - 1, 0, side - 1, this.blocked);

    // Then everything solid, fattened by the walker's own width — the walls
    // she hops without being asked going into `hopBand` rather than into
    // `blocked`, so a route may cross one at a price instead of pretending it
    // is not there (see the header), and skipping **banded** colliders (a finite `baseHeight` — the balustrade on
    // an overhanging deck's edge). A banded collider guards an edge rather
    // than occupying the column of space: the lattice's own level rule (no
    // edge between nodes more than a step apart) already refuses every route
    // the rail refuses, and stamping it would block the walkable floor
    // *beneath* the overhang — the lobby's walk-through arch — at every
    // level. See `Collision.ts`'s `baseHeight` header.
    // A collider whose fattened footprint misses this lattice's square stamps
    // nothing in it, so it is never asked about — which matters for a window
    // (`NavGrid.around`), where `walksOnto` would otherwise ask the walk sampler
    // under every solid in the space for the sake of a few hundred cells.
    this.stampSolids(sample, 0, side - 1, 0, side - 1, this.blocked, this.hopBand);

    // Bridges (Decision 8): a cell a deck or ramp covers is exempt from
    // everything just stamped, however it got blocked — the rail fence
    // that would otherwise wall off the deck's own cells included. Safe
    // because what a bridge stands over is the fenced rail corridor, which
    // was never walkable ground to begin with; nothing is lost by letting
    // the surface a level up win. See `bridges.ts`'s header for the
    // physical half of this (the fence's own `topIsAbsolute` seam) — this
    // is only the lattice's own bookkeeping.
    this.exemptBridges(0, side - 1, 0, side - 1, this.blocked, this.hopBand);

    // The paving (issue #416), stamped from the drawn network's own record of
    // where it put the ribbons. Not fattened by the walker's radius, unlike a
    // collider: a collider is fattened because her *body* must clear it, while
    // paving is about where her *feet* are, and shrinking every path by 1.24 m
    // would leave a 2 m garden spur with no cheap band down the middle at all.
    // Blocked cells are stamped too and simply never read — cheaper than a
    // branch, and it keeps this pass independent of the one above it.
    forEachPavedDisc((x, z, radius) => this.stampCircle(x, z, radius, this.paved));
    this.flatCost = this.paved.includes(1) ? 1 : OFF_PATH_COST_MULTIPLIER;

    // Levels, for the free cells only — a blocked cell is never stepped on, so
    // its heights are never asked for, and this is much the most expensive
    // part. Top-down: the topmost surface first, then whatever the sampler
    // offers from just over a step beneath it, until it repeats itself (the
    // unconditional ground). Surfaces within a step of one another are one
    // walking level, and the higher one speaks for it — exactly as the old
    // single-height lattice behaved around the ball pit's lip.
    this.growNodes(total + 64);
    let nodes = 0;
    for (let index = 0; index < total; index += 1) {
      this.levelStart[index] = nodes;
      if (this.blocked[index] === 1) continue;
      if (nodes + MAX_LEVELS_PER_CELL > this.nodeHeight.length) this.growNodes(this.nodeHeight.length * 2);
      nodes = this.levelCell(index, levels, this.nodeHeight, this.nodeCell, nodes);
    }
    this.levelStart[total] = nodes;
    this.nodeCount = nodes;
    this.finishBuild(boundary);
    NAV_GRID_BUILDS.full += 1;
  }

  // ------------------------------------------------------- the sliced build

  /** A whole build in flight: which boundary, the revision it began at, and how far each pass has got. */
  private pendingBuild: { boundary: ParkBoundary; revision: number; phase: number; row: number; index: number; nodes: number } | null = null;

  /**
   * **Brings this lattice up to date a slice at a time**, spending about
   * `budgetMs` and returning true once it describes the space as it stands —
   * step 1b of the 120 fps plan (`docs/perf/FRAME-DROPS-2026-11.md`). Called
   * every frame by whoever owns the grid, so the lattice is laid behind the
   * cat bus and the first frames of a room rather than inside the first tap
   * (measured: one 526 ms task on an M4 Pro).
   *
   * A lattice already laid over this boundary is patched as ever (a patch is
   * small by construction); one that is not, or that cannot be patched, is
   * built whole **in slices**: the very passes `rebuild` runs — boundary,
   * solids, bridge exemption, paving, levels — over bands of rows and runs of
   * cells, in the same order. Every stamp only ever writes a 1 and every band
   * offers each collider whole, so the bands' union is `rebuild`'s one pass;
   * `NAV_GRID_BUILDS.verify` proves it cell for cell.
   *
   * The build is stamped with the revision it **began** at, so a collider that
   * came or went while it was being laid is a patch's to redo, by the patch's
   * own rule: nothing outside a change's footprint depends on it.
   *
   * A question that cannot wait (`findRoute`, `canStandAt`) finishes whatever
   * is left in one go — see `ensureLattice` — so nothing is ever answered from
   * a half-laid lattice.
   */
  warm(sample: GroundSampler, budgetMs: number): boolean {
    const boundary = this.pinnedBoundary ?? this.collision.playBounds;
    // Back in a space she has been in: its lattice comes off the shelf, and a
    // half-laid lattice of the space she has just left is dropped.
    if (!(this.built && this.builtBoundary === boundary) && this.pendingBuild?.boundary !== boundary) this.unshelve(boundary);
    if (this.built && this.builtBoundary === boundary) {
      if (this.builtRevision === this.collision.revision) return true;
      if (NAV_GRID_BUILDS.patching) {
        const began = performance.now();
        if (this.patch(boundary, sample)) {
          const took = performance.now() - began;
          NAV_GRID_BUILDS.patchMs += took;
          NAV_GRID_BUILDS.worstPatchMs = Math.max(NAV_GRID_BUILDS.worstPatchMs, took);
          if (NAV_GRID_BUILDS.verify) this.verifyAgainstWhole(boundary, sample);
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
      pending = { boundary, revision: this.collision.revision, phase: 0, row: 0, index: 0, nodes: 0 };
      this.pendingBuild = pending;
    }
    const done = this.advanceBuild(pending, sample, began + budgetMs);
    const took = performance.now() - began;
    NAV_GRID_BUILDS.fullMs += took;
    NAV_GRID_BUILDS.slices += 1;
    NAV_GRID_BUILDS.worstSliceMs = Math.max(NAV_GRID_BUILDS.worstSliceMs, took);
    if (done) {
      NAV_GRID_BUILDS.sliced += 1;
      if (NAV_GRID_BUILDS.verify && this.builtRevision === this.collision.revision) this.verifyAgainstWhole(boundary, sample);
    }
    return done && this.builtRevision === this.collision.revision;
  }

  /**
   * Runs a pending build's passes until `deadline` (a `performance.now()`
   * time; `Infinity` to finish). True once the lattice is built.
   */
  private advanceBuild(
    pending: { boundary: ParkBoundary; revision: number; phase: number; row: number; index: number; nodes: number },
    sample: GroundSampler,
    deadline: number,
  ): boolean {
    const side = this.cells;
    const last = side - 1;
    const total = side * side;
    const boundary = pending.boundary;
    for (;;) {
      if (pending.phase === 0) {
        const to = Math.min(last, pending.row + BUILD_BOUNDARY_ROWS - 1);
        this.stampBoundary(boundary, 0, last, pending.row, to, this.blocked);
        pending.row = to + 1;
        if (pending.row > last) {
          pending.phase = 1;
          pending.row = 0;
        }
      } else if (pending.phase === 1) {
        const to = Math.min(last, pending.row + BUILD_SOLID_ROWS - 1);
        this.stampSolids(sample, 0, last, pending.row, to, this.blocked, this.hopBand);
        pending.row = to + 1;
        if (pending.row > last) {
          pending.phase = 2;
          pending.row = 0;
        }
      } else if (pending.phase === 2) {
        const to = Math.min(last, pending.row + BUILD_BRIDGE_ROWS - 1);
        this.exemptBridges(0, last, pending.row, to, this.blocked, this.hopBand);
        pending.row = to + 1;
        if (pending.row > last) pending.phase = 3;
      } else if (pending.phase === 3) {
        forEachPavedDisc((x, z, radius) => this.stampCircle(x, z, radius, this.paved));
        this.flatCost = this.paved.includes(1) ? 1 : OFF_PATH_COST_MULTIPLIER;
        this.growNodes(total + 64);
        pending.index = 0;
        pending.nodes = 0;
        pending.phase = 4;
      } else if (pending.phase === 4) {
        const levels = this.levelsOf(sample);
        const stop = Math.min(total, pending.index + BUILD_LEVEL_CELLS);
        let nodes = pending.nodes;
        for (let index = pending.index; index < stop; index += 1) {
          this.levelStart[index] = nodes;
          if (this.blocked[index] === 1) continue;
          if (nodes + MAX_LEVELS_PER_CELL > this.nodeHeight.length) this.growNodes(this.nodeHeight.length * 2);
          nodes = this.levelCell(index, levels, this.nodeHeight, this.nodeCell, nodes);
        }
        pending.index = stop;
        pending.nodes = nodes;
        if (stop >= total) {
          this.levelStart[total] = nodes;
          this.nodeCount = nodes;
          pending.phase = 5;
        }
      } else {
        this.finishBuild(boundary);
        // Stamped with the revision the build began at: see {@link warm}.
        this.builtRevision = pending.revision;
        this.pendingBuild = null;
        NAV_GRID_BUILDS.full += 1;
        return true;
      }
      if (performance.now() >= deadline) return false;
    }
  }

  /** The tail every build shares: search buffers sized, connectors tied to nodes, the build stamped. */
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
    this.builtRevision = this.collision.revision;
    this.generation += 1;
  }

  // ------------------------------------------------------------ the shelf

  /** The lattice in hand, as the shelf keeps it. */
  private capture(boundary: ParkBoundary): ShelvedLattice {
    return {
      boundary,
      revision: this.builtRevision,
      cells: this.cells,
      originX: this.originX,
      originZ: this.originZ,
      blocked: this.blocked,
      hopBand: this.hopBand,
      paved: this.paved,
      flatCost: this.flatCost,
      levelStart: this.levelStart,
      nodeHeight: this.nodeHeight,
      nodeCell: this.nodeCell,
      nodeCount: this.nodeCount,
      connectorEdges: this.connectorEdges,
      builtConnectors: this.builtConnectors,
    };
  }

  /**
   * Puts the lattice in hand on the {@link shelf} — only a grid that follows
   * her, and only a whole one — leaving empty arrays for the next build to lay
   * fresh rather than over the shelved ones.
   */
  private shelve(): void {
    if (this.pinnedBoundary !== null || this.windowAround !== null) return;
    if (!this.built || this.builtBoundary === null) return;
    this.shelf = this.capture(this.builtBoundary);
    this.blocked = new Uint8Array(0);
    this.hopBand = new Uint8Array(0);
    this.paved = new Uint8Array(0);
    this.levelStart = new Int32Array(0);
    this.nodeHeight = new Float32Array(0);
    this.nodeCell = new Int32Array(0);
    this.nodeCount = 0;
    this.connectorEdges = new Map();
    this.builtConnectors = [];
    this.built = false;
    this.builtBoundary = null;
    this.builtRevision = -1;
    this.generation += 1;
  }

  /**
   * Takes the {@link shelf}'s lattice down when it describes `boundary`,
   * putting the one in hand (if whole) up in its place; true if it did. It
   * comes down as it was laid, at the revision it was laid at — whoever asks
   * next brings it up to date with an ordinary patch.
   */
  private unshelve(boundary: ParkBoundary): boolean {
    const shelf = this.shelf;
    if (!shelf || shelf.boundary !== boundary) return false;
    this.shelf = this.built && this.builtBoundary !== null && this.builtBoundary !== boundary ? this.capture(this.builtBoundary) : null;
    this.pendingBuild = null;
    this.cells = shelf.cells;
    this.originX = shelf.originX;
    this.originZ = shelf.originZ;
    this.blocked = shelf.blocked;
    this.hopBand = shelf.hopBand;
    this.paved = shelf.paved;
    this.flatCost = shelf.flatCost;
    this.levelStart = shelf.levelStart;
    this.nodeHeight = shelf.nodeHeight;
    this.nodeCell = shelf.nodeCell;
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
   * The soft boundary, over cells `fromX..toX` × `fromZ..toZ` of `blocked`:
   * every cell the boundary does not contain, then every outline segment
   * fattened by the walker — the band `rebuild`'s comment explains. A segment
   * whose fattened footprint misses the range can stamp nothing in it and is
   * skipped, which makes a patch's boundary pass cost its own size.
   */
  private stampBoundary(boundary: ParkBoundary, fromX: number, toX: number, fromZ: number, toZ: number, blocked: Uint8Array): void {
    const side = this.cells;
    for (let cz = fromZ; cz <= toZ; cz += 1) {
      const z = this.originZ + cz * CELL;
      const row = cz * side;
      for (let cx = fromX; cx <= toX; cx += 1) {
        const x = this.originX + cx * CELL;
        if (!boundary.contains(x, z)) blocked[row + cx] = 1;
      }
    }
    const reach = this.walkerRadius + CELL;
    const lowX = this.originX + fromX * CELL - reach;
    const lowZ = this.originZ + fromZ * CELL - reach;
    const highX = this.originX + toX * CELL + reach;
    const highZ = this.originZ + toZ * CELL + reach;
    const edge = boundary.outline();
    for (let i = 0; i < edge.length; i += 1) {
      const a = edge[i] as readonly [number, number];
      const b = edge[(i + 1) % edge.length] as readonly [number, number];
      if (Math.max(a[0], b[0]) < lowX || Math.min(a[0], b[0]) > highX || Math.max(a[1], b[1]) < lowZ || Math.min(a[1], b[1]) > highZ) continue;
      this.stampSegment(a[0], a[1], b[0], b[1], this.walkerRadius, blocked);
    }
  }

  /**
   * Everything solid whose fattened footprint can reach cells `fromX..toX` ×
   * `fromZ..toZ`, stamped into `blocked` (or `hopBand`, for a wall she hops) —
   * the whole lattice for `rebuild`, one patch for `patch`. A stamp may spill
   * past the range; a patch reads back only its own cells, so the spill is
   * never seen.
   */
  private stampSolids(sample: GroundSampler, fromX: number, toX: number, fromZ: number, toZ: number, blocked: Uint8Array, hopBand: Uint8Array): void {
    const stampReach = this.walkerRadius + CELL;
    const lowX = this.originX + fromX * CELL - stampReach;
    const lowZ = this.originZ + fromZ * CELL - stampReach;
    const highX = this.originX + toX * CELL + stampReach;
    const highZ = this.originZ + toZ * CELL + stampReach;
    const misses = (minX: number, minZ: number, maxX: number, maxZ: number): boolean =>
      maxX < lowX || minX > highX || maxZ < lowZ || minZ > highZ;
    this.collision.forEachCircle(
      (x, z, colliderRadius, topHeight, autoHoppable, baseHeight, navStamped, topIsAbsolute, hopHeight, standable) => {
        const hoppable = autoHoppable && autoHopClears(hopHeight, this.hopApex);
        if (!hoppable && Number.isFinite(baseHeight) && !navStamped) return;
        if (misses(x - colliderRadius, z - colliderRadius, x + colliderRadius, z + colliderRadius)) return;
        if (this.walksOnto(topHeight, topIsAbsolute, x, z, sample, standable)) return;
        this.stampCircle(
          x,
          z,
          colliderRadius + this.walkerRadius,
          hoppable ? hopBand : blocked,
        );
      },
    );
    this.collision.forEachWall(
      (x1, z1, x2, z2, halfThickness, topHeight, autoHoppable, baseHeight, navStamped, topIsAbsolute, hopHeight, standable) => {
        const hoppable = autoHoppable && autoHopClears(hopHeight, this.hopApex);
        if (!hoppable && Number.isFinite(baseHeight) && !navStamped) return;
        if (
          misses(
            Math.min(x1, x2) - halfThickness,
            Math.min(z1, z2) - halfThickness,
            Math.max(x1, x2) + halfThickness,
            Math.max(z1, z2) + halfThickness,
          )
        ) {
          return;
        }
        // Walked onto only if it is a step **everywhere she would meet it** —
        // asked where her feet are when she does: a body's radius off the
        // face, either side, at both ends and the middle. A fence down a slope
        // keeps one top per segment while the ground falls away beside it, so
        // a segment that is a step at its own midline can be knee-high where
        // she actually stands: the lattice said walk over, `Player`'s step
        // rule (asked from her feet) said no, and every walker routed there
        // ground along it for seconds. Measured on main after #745 + #739:
        // seeds 0, 9 and 13.
        if (this.walksOntoAlong(x1, z1, x2, z2, halfThickness + this.walkerRadius, topHeight, topIsAbsolute, sample, standable)) return;
        this.stampSegment(
          x1,
          z1,
          x2,
          z2,
          halfThickness + this.walkerRadius,
          hoppable ? hopBand : blocked,
        );
      },
    );
    // Filled boxes, stamped whole — their insides included, because there is
    // no inside: a box is solid right through (`Collision.ts`'s `BoxCollider`).
    // The outline is stamped as the four edges the old `addRectangle` walls
    // were, with the very same arithmetic, so every cell round a box is the
    // cell it always was; the core's own cells are then filled.
    this.collision.forEachBox((corners, rounding, inCore, topHeight, autoHoppable, baseHeight, navStamped, topIsAbsolute, centre, hopHeight, standable) => {
      const hoppable = autoHoppable && autoHopClears(hopHeight, this.hopApex);
      if (!hoppable && Number.isFinite(baseHeight) && !navStamped) return;
      let minX = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxZ = -Infinity;
      for (const [x, z] of corners) {
        minX = Math.min(minX, x);
        minZ = Math.min(minZ, z);
        maxX = Math.max(maxX, x);
        maxZ = Math.max(maxZ, z);
      }
      if (misses(minX - rounding, minZ - rounding, maxX + rounding, maxZ + rounding)) return;
      // A step she walks onto, unless it is stamped on purpose (`navStamped`:
      // the ferris deck, which routes go round rather than across).
      if (!navStamped && this.walksOnto(topHeight, topIsAbsolute, centre[0], centre[1], sample, standable)) return;
      const into = hoppable ? hopBand : blocked;
      for (let i = 0; i < 4; i += 1) {
        const a = corners[i] as readonly [number, number];
        const b = corners[(i + 1) % 4] as readonly [number, number];
        this.stampSegment(a[0], a[1], b[0], b[1], rounding + this.walkerRadius, into);
      }
      this.stampRegion(minX, minZ, maxX, maxZ, inCore, into);
    });
  }

  /** Decision 8's bridge exemption, over cells `fromX..toX` × `fromZ..toZ` — see `rebuild`. */
  private exemptBridges(fromX: number, toX: number, fromZ: number, toZ: number, blocked: Uint8Array, hopBand: Uint8Array): void {
    const side = this.cells;
    for (let cz = fromZ; cz <= toZ; cz += 1) {
      const z = this.originZ + cz * CELL;
      const row = cz * side;
      for (let cx = fromX; cx <= toX; cx += 1) {
        const x = this.originX + cx * CELL;
        if (!this.bridgeCovers(x, z)) continue;
        blocked[row + cx] = 0;
        hopBand[row + cx] = 0;
      }
    }
  }

  /**
   * One free cell's levels, top-down, written from node `nodes` into `heights`
   * and `cellOf`; returns the next free node. The caller has made room for
   * {@link MAX_LEVELS_PER_CELL} more. This is the expensive part of a build —
   * every level is a question to the ground sampler — and the only part a
   * patch must redo for the cells it touched.
   */
  private levelCell(index: number, levels: GroundSampler, heights: Float32Array, cellOf: Int32Array, nodes: number): number {
    const side = this.cells;
    const x = this.originX + (index % side) * CELL;
    const z = this.originZ + Math.floor(index / side) * CELL;
    let cursor = levels(x, z, TOP_REFERENCE);
    heights[nodes] = cursor;
    cellOf[nodes] = index;
    let kept = cursor;
    nodes += 1;
    // A bridge cell stops here, at its one level — the deck (or ramp
    // tread) itself. `sample` always has *something* to say further
    // down (the raw, unconditional ground, `WalkSurfaces`'s own
    // comment for it), and under a bridge that ground is the fenced
    // rail corridor: a level the physical fence refuses ever getting a
    // route from the resolver it cannot deliver. See the exemption
    // pass in `rebuild`.
    const onBridge = this.bridgeCovers(x, z);
    for (let level = 1; !onBridge && level < MAX_LEVELS_PER_CELL; level += 1) {
      // The reference whose reach stops just under `cursor` — asked of the
      // reach's owner, because that is no longer `cursor - MAX_STEP` once
      // the step is measured along the local up (#643).
      const next = levels(x, z, stepReferenceFor(x, z, cursor - LEVEL_EPSILON));
      if (next >= cursor - LEVEL_EPSILON) break;
      cursor = next;
      if (!withinStep(x, kept, z, x, next, z, MAX_STEP)) {
        heights[nodes] = next;
        cellOf[nodes] = index;
        kept = next;
        nodes += 1;
      }
    }
    return nodes;
  }

  // ------------------------------------------------------------ the patch

  /** The cell rectangles a patch redoes, four numbers each (fromX, toX, fromZ, toZ). Reused. */
  private patchRects: number[] = [];
  /** Scratch classification for a patch, and the cells it marks dirty. Allocated once per lattice size. */
  private patchBlocked = new Uint8Array(0);
  private patchHop = new Uint8Array(0);
  private patchDirty = new Uint8Array(0);
  /** The node arrays a patch writes into, then swaps with the live ones. */
  private spareLevelStart = new Int32Array(0);
  private spareHeight = new Float32Array(0);
  private spareCell = new Int32Array(0);

  /** {@link CollisionWorld.forEachChangeSince}'s visitor: a change's footprint, as the cells it can touch. */
  private readonly collectChange = (minX: number, minZ: number, maxX: number, maxZ: number): void => {
    // Everything a collider can alter is within its footprint fattened by the
    // walker, plus a cell for the stamps' centre-sampling — and the levels a
    // walker who stands on solids reads lie inside the footprint itself.
    const reach = (this.walkerRadius + 2 * CELL) * NAV_GRID_BUILDS.reachScale;
    const last = this.cells - 1;
    const fromX = Math.max(0, this.columnOf(minX - reach));
    const toX = Math.min(last, this.columnOf(maxX + reach));
    const fromZ = Math.max(0, this.rowOf(minZ - reach));
    const toZ = Math.min(last, this.rowOf(maxZ + reach));
    if (toX < fromX || toZ < fromZ) return;
    this.patchRects.push(fromX, toX, fromZ, toZ);
  };

  /**
   * Merges every pair of {@link patchRects} that overlap or touch into the box
   * round both, until none do. Each rectangle's pass walks every collider in the
   * world, so a burst of changes in one place — a room's worth of furniture, a
   * building's outside — is one pass over one rectangle, not one per collider
   * (measured: 162 rectangles, 45 ms; merged, a few). Never grows the area a
   * patch redoes beyond the boxes round touching changes.
   */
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
   * **Brings the lattice up to the collision world's revision by redoing only
   * the cells the changes since it was built can have touched**, or returns
   * false for the caller to rebuild whole: when the world cannot say where it
   * changed, or the changes cover more than {@link PATCH_MAX_SHARE} of it.
   *
   * The cells in each change's rectangle are classified afresh by exactly the
   * passes `rebuild` runs — boundary, solids, bridge exemption — into scratch
   * arrays, and copied back; their levels are asked of the sampler again; every
   * other cell's levels are copied across unchanged. So a patched lattice is
   * the lattice a whole rebuild would have laid, which `NAV_GRID_BUILDS.verify`
   * proves cell for cell (`check:library`'s NAV REBUILDS turns it on).
   */
  private patch(boundary: ParkBoundary, sample: GroundSampler): boolean {
    const rects = this.patchRects;
    rects.length = 0;
    if (!this.collision.forEachChangeSince(this.builtRevision, this.collectChange)) return false;
    this.coalesceRects();
    const side = this.cells;
    const total = side * side;
    let area = 0;
    for (let r = 0; r < rects.length; r += 4) area += ((rects[r + 1] ?? 0) - (rects[r] ?? 0) + 1) * ((rects[r + 3] ?? 0) - (rects[r + 2] ?? 0) + 1);
    if (area > total * PATCH_MAX_SHARE) return false;
    if (rects.length === 0) {
      // Every change was off this lattice altogether: another space's.
      this.builtRevision = this.collision.revision;
      NAV_GRID_BUILDS.patched += 1;
      return true;
    }

    if (this.patchBlocked.length !== total) {
      this.patchBlocked = new Uint8Array(total);
      this.patchHop = new Uint8Array(total);
      this.patchDirty = new Uint8Array(total);
    }
    const scratchBlocked = this.patchBlocked;
    const scratchHop = this.patchHop;
    const dirty = this.patchDirty;
    let cellsRedone = 0;
    for (let r = 0; r < rects.length; r += 4) {
      const fromX = rects[r] ?? 0;
      const toX = rects[r + 1] ?? 0;
      const fromZ = rects[r + 2] ?? 0;
      const toZ = rects[r + 3] ?? 0;
      for (let cz = fromZ; cz <= toZ; cz += 1) {
        const row = cz * side;
        scratchBlocked.fill(0, row + fromX, row + toX + 1);
        scratchHop.fill(0, row + fromX, row + toX + 1);
      }
      this.stampBoundary(boundary, fromX, toX, fromZ, toZ, scratchBlocked);
      this.stampSolids(sample, fromX, toX, fromZ, toZ, scratchBlocked, scratchHop);
      this.exemptBridges(fromX, toX, fromZ, toZ, scratchBlocked, scratchHop);
      for (let cz = fromZ; cz <= toZ; cz += 1) {
        const row = cz * side;
        for (let cx = fromX; cx <= toX; cx += 1) {
          const index = row + cx;
          this.blocked[index] = scratchBlocked[index] ?? 0;
          this.hopBand[index] = scratchHop[index] ?? 0;
          if (dirty[index] === 0) cellsRedone += 1;
          dirty[index] = 1;
        }
      }
    }

    // Levels: asked afresh in the dirty cells, copied everywhere else.
    const levels = this.levelsOf(sample);
    const oldStart = this.levelStart;
    const oldHeight = this.nodeHeight;
    const oldCell = this.nodeCell;
    if (this.spareLevelStart.length !== total + 1) this.spareLevelStart = new Int32Array(total + 1);
    if (this.spareHeight.length < oldHeight.length) {
      this.spareHeight = new Float32Array(oldHeight.length);
      this.spareCell = new Int32Array(oldHeight.length);
    }
    let start = this.spareLevelStart;
    let heights = this.spareHeight;
    let cellOf = this.spareCell;
    let nodes = 0;
    for (let index = 0; index < total; index += 1) {
      start[index] = nodes;
      if (this.blocked[index] === 1) continue;
      if (nodes + MAX_LEVELS_PER_CELL > heights.length) {
        const grownHeights = new Float32Array(heights.length * 2);
        grownHeights.set(heights);
        heights = grownHeights;
        const grownCells = new Int32Array(cellOf.length * 2);
        grownCells.set(cellOf);
        cellOf = grownCells;
      }
      if (dirty[index] === 1) {
        nodes = this.levelCell(index, levels, heights, cellOf, nodes);
        continue;
      }
      const from = oldStart[index] ?? 0;
      const to = oldStart[index + 1] ?? 0;
      for (let node = from; node < to; node += 1) {
        heights[nodes] = oldHeight[node] ?? 0;
        cellOf[nodes] = index;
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
    this.spareCell = oldCell;
    this.levelStart = start;
    this.nodeHeight = heights;
    this.nodeCell = cellOf;
    this.nodeCount = nodes;
    this.finishBuild(boundary);
    NAV_GRID_BUILDS.patched += 1;
    NAV_GRID_BUILDS.patchedCells += cellsRedone;
    return true;
  }

  /**
   * **The patch's proof**: lays a whole lattice of this same space beside this
   * one and records any cell or level on which they differ. Only ever run by a
   * check (`NAV_GRID_BUILDS.verify`); it costs a whole rebuild.
   */
  private verifyAgainstWhole(boundary: ParkBoundary, sample: GroundSampler): void {
    const whole = new NavGrid(this.collision, this.walkerRadius, this.hopApex, this.connectors, this.bridgeCovers, this.pinnedBoundary, this.standsOnSolids);
    whole.windowAround = this.windowAround;
    const counted = NAV_GRID_BUILDS.full;
    whole.rebuild(boundary, sample);
    NAV_GRID_BUILDS.full = counted;
    NAV_GRID_BUILDS.verified += 1;
    const say = (what: string): void => {
      if (NAV_GRID_BUILDS.mismatches.length < 20) NAV_GRID_BUILDS.mismatches.push(what);
    };
    if (whole.cells !== this.cells || whole.originX !== this.originX || whole.originZ !== this.originZ) return say(`lattice frame differs: ${whole.cells} vs ${this.cells} cells`);
    if (whole.nodeCount !== this.nodeCount) say(`node count: whole ${whole.nodeCount}, patched ${this.nodeCount}`);
    const total = this.cells * this.cells;
    for (let index = 0; index < total; index += 1) {
      if (whole.blocked[index] !== this.blocked[index] || whole.hopBand[index] !== this.hopBand[index]) {
        return say(`cell ${index % this.cells},${Math.floor(index / this.cells)}: blocked ${whole.blocked[index]}/${this.blocked[index]}, hop ${whole.hopBand[index]}/${this.hopBand[index]} (whole/patched)`);
      }
      const wFrom = whole.levelStart[index] ?? 0;
      const wTo = whole.levelStart[index + 1] ?? 0;
      const pFrom = this.levelStart[index] ?? 0;
      const pTo = this.levelStart[index + 1] ?? 0;
      if (wTo - wFrom !== pTo - pFrom) return say(`cell ${index % this.cells},${Math.floor(index / this.cells)}: ${wTo - wFrom} levels whole, ${pTo - pFrom} patched`);
      for (let k = 0; k < wTo - wFrom; k += 1) {
        if (whole.nodeHeight[wFrom + k] !== this.nodeHeight[pFrom + k]) return say(`cell ${index % this.cells},${Math.floor(index / this.cells)} level ${k}: ${whole.nodeHeight[wFrom + k]} whole, ${this.nodeHeight[pFrom + k]} patched`);
      }
    }
    if (whole.connectorEdges.size !== this.connectorEdges.size) say(`connector edges: whole ${whole.connectorEdges.size}, patched ${this.connectorEdges.size}`);
  }

  private growNodes(capacity: number): void {
    if (this.nodeHeight.length >= capacity) return;
    const heights = new Float32Array(capacity);
    heights.set(this.nodeHeight);
    this.nodeHeight = heights;
    const cellsOf = new Int32Array(capacity);
    cellsOf.set(this.nodeCell);
    this.nodeCell = cellsOf;
  }

  /**
   * Ties every declared connector's endpoints to nodes of this lattice.
   *
   * A connector whose endpoints fall off the lattice, in a blocked cell or on
   * no level of it belongs to another space (the lobby's stair, seen from the
   * park) and is skipped without comment. Cost is the walk path's real 3D
   * length; both directions are edges, because a stair goes down as well as up.
   */
  private resolveConnectors(): void {
    this.connectorEdges.clear();
    this.builtConnectors = this.connectors();
    this.builtConnectors.forEach((connector, index) => {
      const first = connector.points[0];
      const last = connector.points[connector.points.length - 1];
      if (!first || !last) return;
      const from = this.nodeAt(first.x, first.z, first.y);
      const to = this.nodeAt(last.x, last.z, last.y);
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

  /** Node at a world point on the level nearest `y`, or -1. */
  private nodeAt(x: number, z: number, y: number): number {
    const cell = this.cellAt(x, z);
    if (cell < 0 || this.blocked[cell] === 1) return -1;
    const node = this.nodeNearest(cell, y);
    if (node < 0) return -1;
    return withinStep(x, y, z, x, this.nodeHeight[node] ?? 0, z, MAX_LEVEL_GAP) ? node : -1;
  }

  /** The node of `cell` whose surface is nearest `y`, or -1 for a blocked cell. */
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
  }

  /**
   * Marks every cell, within the given bound, whose centre `inside` accepts —
   * for a shape with no simpler stamp of its own (a filled box).
   */
  private stampRegion(
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
    inside: (x: number, z: number) => boolean,
    into: Uint8Array,
  ): void {
    const fromX = Math.max(0, this.columnOf(minX));
    const toX = Math.min(this.cells - 1, this.columnOf(maxX));
    const fromZ = Math.max(0, this.rowOf(minZ));
    const toZ = Math.min(this.cells - 1, this.rowOf(maxZ));
    for (let cz = fromZ; cz <= toZ; cz += 1) {
      const z = this.originZ + cz * CELL;
      const row = cz * this.cells;
      for (let cx = fromX; cx <= toX; cx += 1) {
        if (inside(this.originX + cx * CELL, z)) into[row + cx] = 1;
      }
    }
  }

  /** Marks every cell whose centre is within `radius` of a point in `into`. */
  private stampCircle(x: number, z: number, radius: number, into: Uint8Array): void {
    const minX = this.columnOf(x - radius);
    const maxX = this.columnOf(x + radius);
    const minZ = this.rowOf(z - radius);
    const maxZ = this.rowOf(z + radius);
    if (maxX < 0 || maxZ < 0 || minX >= this.cells || minZ >= this.cells) return;

    const fromX = minX < 0 ? 0 : minX;
    const toX = maxX >= this.cells ? this.cells - 1 : maxX;
    const fromZ = minZ < 0 ? 0 : minZ;
    const toZ = maxZ >= this.cells ? this.cells - 1 : maxZ;
    const radiusSquared = radius * radius;

    for (let cz = fromZ; cz <= toZ; cz += 1) {
      const dz = this.originZ + cz * CELL - z;
      const row = cz * this.cells;
      for (let cx = fromX; cx <= toX; cx += 1) {
        const dx = this.originX + cx * CELL - x;
        if (dx * dx + dz * dz <= radiusSquared) into[row + cx] = 1;
      }
    }
  }

  /** The same, for the fattened footprint of a wall segment. */
  private stampSegment(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    radius: number,
    into: Uint8Array,
  ): void {
    const minX = this.columnOf(Math.min(x1, x2) - radius);
    const maxX = this.columnOf(Math.max(x1, x2) + radius);
    const minZ = this.rowOf(Math.min(z1, z2) - radius);
    const maxZ = this.rowOf(Math.max(z1, z2) + radius);
    if (maxX < 0 || maxZ < 0 || minX >= this.cells || minZ >= this.cells) return;

    const fromX = minX < 0 ? 0 : minX;
    const toX = maxX >= this.cells ? this.cells - 1 : maxX;
    const fromZ = minZ < 0 ? 0 : minZ;
    const toZ = maxZ >= this.cells ? this.cells - 1 : maxZ;

    const ax = x2 - x1;
    const az = z2 - z1;
    const lengthSquared = ax * ax + az * az;
    const radiusSquared = radius * radius;

    for (let cz = fromZ; cz <= toZ; cz += 1) {
      const z = this.originZ + cz * CELL;
      const row = cz * this.cells;
      for (let cx = fromX; cx <= toX; cx += 1) {
        const x = this.originX + cx * CELL;
        let t =
          lengthSquared < 1e-8 ? 0 : ((x - x1) * ax + (z - z1) * az) / lengthSquared;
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
   * — one flood over exactly the lattice, steps, hops and connector edges
   * {@link findRoute} searches, so it can never answer differently from a
   * route. The one owner of "can a child reach this?" for a whole *set* of
   * destinations: `findRoute` per destination costs ~6 ms each on the park
   * (224 waypoints: 1.4 s, measured on seed 13), this is one pass.
   *
   * `null` when there is no lattice or nowhere to stand at the start — the
   * same cases in which `findRoute` returns 0.
   *
   * The predicate describes the lattice **as built at the moment of the
   * flood**. Asking it after the collision world's revision has moved on is
   * a programming error and throws, rather than quietly answering about a
   * park that no longer exists — an answer nobody can hear being wrong is
   * the disease CLAUDE.md names.
   */
  reachableFrom(
    startX: number,
    startZ: number,
    startY: number,
    sample: GroundSampler,
  ): ((x: number, z: number, y: number) => boolean) | null {
    const flood = this.floodFrom(startX, startZ, startY, sample);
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
  floodFrom(startX: number, startZ: number, startY: number, sample: GroundSampler): ReachSet | null {
    const steps = this.floodFromSearch(startX, startZ, startY, sample);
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
    sample: GroundSampler,
  ): Generator<number, ((x: number, z: number, y: number) => boolean) | null, void> {
    const flood = yield* this.floodFromSearch(startX, startZ, startY, sample);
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
    sample: GroundSampler,
  ): Generator<number, ReachSet | null, void> {
    if (!this.ensureLattice(sample)) return null;
    yield 0;
    let startCell = this.cellAt(startX, startZ);
    if (startCell < 0) return null;
    if (this.blocked[startCell] === 1) {
      startCell = this.nearestFreeCell(startCell);
      if (startCell < 0) return null;
    }
    const startNode = this.nodeNearest(startCell, startY);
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
   * this, so a rule about corners, hops or ground cost written here is a
   * rule about routes and about reachability at once.
   */
  private forEachStep(
    node: number,
    visit: (neighbour: number, cost: number, via: number) => void,
  ): void {
    const cell = this.nodeCell[node] ?? 0;
    const cx = cell % this.cells;
    const cz = (cell - cx) / this.cells;
    const onBand = this.hopBand[cell] === 1;

    for (let i = 0; i < 8; i += 1) {
      const nx = cx + (NEIGHBOUR_X[i] ?? 0);
      const nz = cz + (NEIGHBOUR_Z[i] ?? 0);
      if (nx < 0 || nz < 0 || nx >= this.cells || nz >= this.cells) continue;

      const neighbourCell = nz * this.cells + nx;
      if (this.blocked[neighbourCell] === 1) continue;

      let step = 1;
      if (i >= 4) {
        // No cutting corners: a diagonal is only a step if both of the
        // straight cells it passes between are walkable too. Without this a
        // route slips through the gap where two walls meet, which the
        // resolver then refuses to let her through.
        if (this.blocked[cz * this.cells + nx] === 1) continue;
        if (this.blocked[nz * this.cells + cx] === 1) continue;
        step = Math.SQRT2;
      }

      // An edge touching a hoppable wall's band is a *hop*, so it is priced
      // at the multiplier and held to the hop's own reach rather than to a
      // walking step. Both facts come from the same place — see the header —
      // and neither applies anywhere a hoppable collider is not stamped.
      const intoBand = this.hopBand[neighbourCell] === 1;
      const rise = onBand || intoBand ? MAX_AUTO_HOP_HEIGHT : MAX_STEP;

      // What the ground is worth (issue #416), plus — in a band — what the
      // hop is worth on top of it. Charged on the cell being stepped *into*,
      // which is the standard weighted-lattice reading and the one that makes
      // the first step off a kerb cost what the grass costs. See
      // {@link bandedStep} for why the hop's price is *added* to the ground's
      // rather than multiplied by it.
      step = bandedStep(step, this.costOf(neighbourCell), intoBand, this.flatCost);

      // Every level of the neighbouring cell a walking foot could reach.
      // Levels of one cell are more than a step apart by construction, so
      // at most one matches; the loop is over the cell's own short range.
      const from = this.levelStart[neighbourCell] ?? 0;
      const to = this.levelStart[neighbourCell + 1] ?? 0;
      for (let neighbour = from; neighbour < to; neighbour += 1) {
        // Whether the rise is within a step is {@link stepAdmits}' — the one
        // owner physics and nav share (#660) — never a `y` difference here.
        if (!this.stepAdmits(node, neighbour, rise)) continue;
        visit(neighbour, step, 0);
      }
    }

    const edges = this.connectorEdges.get(node);
    if (edges) {
      for (const edge of edges) visit(edge.to, edge.cost, edge.via);
    }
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
    const goalNode = search.goalNode;
    const goalX = search.goalColumn;
    const goalZ = search.goalRow;
    const goalY = search.goalY;
    const timed = deadline !== Infinity;
    if (timed && performance.now() >= deadline) return false;
    let sinceLook = 0;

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

      // The steps themselves — corners, hops, ground cost, levels, connectors
      // — are {@link forEachStep}'s, shared with {@link reachableFrom}.
      this.expandSearch = search;
      this.expandFrom = node;
      this.expandCost = search.gScore[node] ?? 0;
      this.expandGoalX = goalX;
      this.expandGoalZ = goalZ;
      this.expandGoalY = goalY;
      this.forEachStep(node, this.relaxStep);
    }

    search.endNode = search.bestNode;
    return true;
  }

  /**
   * Can a foot go between these two nodes within `rise`? Asked of
   * `surfaces.ts`'s `withinStep`, the same owner the physics' reach agrees
   * with, so the lattice never routes her up a step the sampler refuses (#643).
   * Also what `scripts/measure-walk-reach.mts` asks, so its nav-versus-physics
   * count is about this grid rather than a copy of its rule.
   */
  private stepAdmits(a: number, b: number, rise: number = MAX_STEP): boolean {
    const cellA = this.nodeCell[a] ?? 0;
    const cellB = this.nodeCell[b] ?? 0;
    const axc = cellA % this.cells;
    const bxc = cellB % this.cells;
    return withinStep(
      this.originX + axc * CELL,
      this.nodeHeight[a] ?? 0,
      this.originZ + ((cellA - axc) / this.cells) * CELL,
      this.originX + bxc * CELL,
      this.nodeHeight[b] ?? 0,
      this.originZ + ((cellB - bxc) / this.cells) * CELL,
      rise,
    );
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
   * What a metre of this cell costs, relative to a metre of paving
   * (issue #416). One number, from `world/paving.ts`, for both movers.
   */
  private costOf(cell: number): number {
    return this.paved[cell] === 1 ? 1 : OFF_PATH_COST_MULTIPLIER;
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
    points += 1;
    for (let i = 1; i < pathLength; i += 1) {
      const via = this.pathVia[i] ?? 0;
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
            points += 1;
          }
          continue;
        }
      }
      const node = this.path[i] ?? 0;
      const cell = this.nodeCell[node] ?? 0;
      const cx = cell % this.cells;
      const cz = (cell - cx) / this.cells;
      this.pointX[points] = this.originX + cx * CELL;
      this.pointZ[points] = this.originZ + cz * CELL;
      this.pointY[points] = this.nodeHeight[node] ?? 0;
      this.pointRigid[points] = this.hopBand[cell] ?? 0;
      points += 1;
    }
    if (reachedGoal) {
      this.pointX[points] = goalX;
      this.pointZ[points] = goalZ;
      this.pointY[points] = routeEndY;
      this.pointRigid[points] = 0;
      points += 1;
    }
    if (points < 2) {
      // Already standing on the closest reachable spot there is. That *is* the
      // answer — one waypoint, exactly here — and it makes the caller stop
      // rather than lean on a wall for the length of its stuck timer.
      out[0] = startX;
      out[1] = startZ;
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
          if (chordCost > (polyCost + legCost) * (1 + SMOOTH_CORNER_TOLERANCE)) break;
          polyCost += legCost;
          furthest += 1;
        }
      }
      out[written * 2] = this.pointX[furthest] ?? 0;
      out[written * 2 + 1] = this.pointZ[furthest] ?? 0;
      written += 1;
      anchor = furthest;
    }

    // A route long enough to run out of waypoints is a route round most of the
    // park; end it where it was going rather than wherever it was cut off.
    if (written === MAX_ROUTE_WAYPOINTS) {
      out[(written - 1) * 2] = this.pointX[points - 1] ?? 0;
      out[(written - 1) * 2 + 1] = this.pointZ[points - 1] ?? 0;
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
   * **A hoppable wall's band is not walkable for this purpose, whatever the
   * search decided.** The pull's whole job is to replace a staircase of cells
   * with the chord across it, and a chord that clips a band is a wall the route
   * never chose to pay for — free again by the back door, which is exactly what
   * this change exists to stop. Where the route genuinely does cross a band,
   * those points are rigid (see {@link pointRigid}) and are emitted as planned
   * rather than pulled, so nothing is lost by refusing here. That refusal is
   * expressed as this function's `-1`, the same answer it gives for a blocked
   * cell, so it survives the change from a boolean to a cost unaltered.
   *
   * The cost is the same weighting the search charges — paving at 1, everything
   * else at {@link OFF_PATH_COST_MULTIPLIER} — so {@link smooth} can compare a
   * chord with the legs it would replace in the router's own currency rather
   * than in bare metres. Before issue #416 this only answered yes or no, and a
   * yes was enough to straighten the route; with paving in the picture that
   * would have quietly undone the entire feature, pulling every carefully
   * kerb-following route back across the lawn it had just gone round.
   *
   * It reads the floor, and only the floor. That is deliberate, and it is why
   * a ramp's flank must be stamped into the lattice (`navStamped`, see
   * `Collision.ts`): given an unstamped flank, a chord between two of a
   * ramp's waypoints can swing sideways onto the level plateau beside it and
   * read walkable the whole way, because every step of it *is* walkable —
   * just not on the ramp. Making this function also demand that the line
   * arrive at the level of the node it is pulling to was tried as the cure on
   * 9 Aug 2026 and rejected: with the flank stamped it never once changes an
   * answer (measured, 0 firings in 1,678 lobby routes across all three levels
   * and 13,053 park-wide routes), so it bought nothing but an untestable
   * branch on the router's hot path.
   */
  private lineCost(
    ax: number,
    az: number,
    aHeight: number,
    bx: number,
    bz: number,
  ): number {
    const startCell = this.cellAt(ax, az);
    if (startCell < 0 || this.blocked[startCell] === 1 || this.hopBand[startCell] === 1) {
      return -1;
    }

    const distance = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(distance / (CELL * 0.5)));
    // Every sample stands for one equal slice of the line. In cell units, so
    // the answer is directly comparable with the search's own g-scores.
    const slice = distance / steps / CELL;
    let previousHeight = aHeight;
    let previousX = ax;
    let previousZ = az;
    let cost = 0;

    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const cell = this.cellAt(ax + (bx - ax) * t, az + (bz - az) * t);
      if (cell < 0 || this.blocked[cell] === 1 || this.hopBand[cell] === 1) return -1;
      const node = this.nodeNearest(cell, previousHeight);
      if (node < 0) return -1;
      const height = this.nodeHeight[node] ?? 0;
      const px = ax + (bx - ax) * t;
      const pz = az + (bz - az) * t;
      if (!withinStep(previousX, previousHeight, previousZ, px, height, pz, MAX_STEP)) return -1;
      previousHeight = height;
      previousX = px;
      previousZ = pz;
      cost += slice * this.costOf(cell);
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
    sample: GroundSampler,
    visit: (x: number, z: number, blocked: boolean) => void,
  ): void {
    if (!this.ensureLattice(sample)) return;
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
   * lattice's origin — determinism the graph's spawn order rests on.
   */
  nearestStandable(
    x: number,
    z: number,
    y: number,
    sample: GroundSampler,
    within: number,
    accept: (x: number, z: number, y: number) => boolean = () => true,
  ): { x: number; z: number; y: number } | null {
    if (!this.ensureLattice(sample)) return null;
    const reach = Math.ceil(within / CELL);
    const cx = this.columnOf(x);
    const cz = this.rowOf(z);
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
        const px = this.originX + column * CELL;
        const pz = this.originZ + row * CELL;
        const distance = Math.hypot(px - x, pz - z);
        if (distance > within) continue;
        const py = this.nodeHeight[node] ?? y;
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

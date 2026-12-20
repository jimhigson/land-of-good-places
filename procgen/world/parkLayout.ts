import { DOORMAT_LEAD, SPUR_PAVED_REACH } from '../../src/core/constants';
import { BOUNDARY_WALL_COLLISION_HALF } from '../../src/world/boundary';
import { entranceFacing } from '../../src/world/parkLayout';
import { doorDirectionOf, plotFrameAt } from '../../src/world/parkLayout';
import { ENTRANCE_GATE_X, ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } from '../../src/world/entrance/layout';
import { BOUNDARY_CLEARANCE, GATE_CORRIDOR_HALF_WIDTH, PARK_MANIFEST, PARK_SEED, type ManifestEntry } from '../../src/world/parkManifest';
import { type AnchorFootprint } from '../../src/world/anchors';
import { BUILDING_CENTRE_NUDGE, CAMERA_FACING_YAW, CASTLE_TURRET_BASE_RADIUS, CASTLE_TURRET_CORNERS, PLAYER_RADIUS } from '../../src/core/constants';
import { layoutRestartBase, layoutStreamBump } from './parkWarp';
import { NAV_CELL, NavGrid, STAND_SEARCH_REACH, type ReachSet } from '../../src/world/NavGrid';
import { ARRIVAL_EXEMPT_NEAR } from '../../src/world/streetRules';
import { Quaternion, Vector3 } from 'three';
import { Physics, type BodyShape } from '../../src/physics/Physics';
import { SphereFrame, capHeight, capMesh, groundArc, lawnOffLevel, tiltToSphere, upAt } from '../../src/world/terrain';
import { KID_HEIGHT } from '../../src/art/models/kidHeight';
import { railRaceSiteRefusal } from './railRace/plan';
import { RAIL_RACE_STATION_PLOT_ID } from '../../src/world/railRace/stationPlot';
import { PARK_BOUNDARY } from '../../src/world/boundary';
import { Rng, TAU, candidateRng, hashString } from '../../src/core/mathUtils';
import { RING_PLOT_CLEARANCE, RING_RADIUS, columnsOf, exceptIndices, offsetInColumns, ignoredRefusals, plots, shortlistFor, traceLine, type LayoutRefusal, type LayoutRestartOutcome, type ParkLayout, type PlacedEntry, type PlotColumns } from '../../src/world/parkLayout';
/**
 * **The park layout's search** — the plot placer with its restarts, doormat
 * rung and validation. Moved verbatim from `src/world/parkLayout.ts`, which
 * keeps the layout's types and views. Build-time only
 * (`docs/design/PREBUILT-PARKS.md`).
 */

/** Walkable clearance kept between any two plots' bounding circles. */
const CORRIDOR_GAP = 5;


/** Candidate draws per entry before this whole-park attempt is abandoned. */
const MAX_TRIES = 3000;


/**
 * How many *valid* candidates an entry collects before choosing between
 * them. The choice is maximin — the candidate whose nearest already-placed
 * neighbour is furthest — which is what "distribute things evenly" cashes
 * out to without reserving an inch of space: a preference over legal spots,
 * never a claim on ground (Decision 6). Twelve is enough that the winner is
 * usually in a genuinely different pocket from the loser, and small enough
 * that a squeezed entry (whose valid pockets are few) still places fast.
 */
const SPREAD_CHOICES = 12;


/**
 * The gate sits on the boundary wall; the corridor runs from it to centre.
 *
 * **Read from `entrance/layout.ts`, never restated.** These were
 * `Math.PI / 2` and `60` written out here with the comments "matches
 * entrance/layout.ts ENTRANCE_ANGLE" and "matches ENTRANCE_WALL_RADIUS" —
 * a promise that two numbers agree, which is not a mechanism, and which
 * CLAUDE.md names as the most common bug in this repo by a distance. Found
 * while fixing #481; nothing had drifted yet, and that is exactly when it is
 * cheap to fix.
 */

function inGateCorridor(x: number, z: number, clearance: number): boolean {
  // The corridor is the short axis-aligned strip inside the gate (which sits
  // at `ENTRANCE_ANGLE`, i.e. +Z on the boundary wall). Only the strip
  // itself must stay clear — from its mouth the approach *path* winds to
  // wherever the plaza was placed, around whatever stands in between, and
  // `check:park`'s routing invariant proves that walk exists.
  const gateX = ENTRANCE_GATE_X;
  const corridorHalf = GATE_CORRIDOR_HALF_WIDTH + clearance;
  return Math.abs(x - gateX) < corridorHalf && z > 25;
}


/**
 * How far a plot's edge lies from its centre along a direction.
 *
 * Exported for `paths.ts`'s `spur()`, which needs the same answer to keep a
 * spur's "past the doormat" extension from overshooting into the plot it is
 * approaching — see the fix note there.
 */
export function edgeDistanceAlong(footprint: AnchorFootprint, dirX: number, dirZ: number): number {
  // How far the plot's edge lies from its centre along (dirX, dirZ).
  if (footprint.kind === 'circle') return footprint.radius;
  const ax = Math.abs(dirX);
  const az = Math.abs(dirZ);
  // Distance to the rectangle's boundary along the direction, in the plot's
  // own (unrotated) frame — plots are axis-aligned, as they always were.
  const tx = ax > 1e-6 ? footprint.halfX / ax : Infinity;
  const tz = az > 1e-6 ? footprint.halfZ / az : Infinity;
  let edge = Math.min(tx, tz);

  // **Corner solids reach past the rectangle, so they are asked too** — the
  // castle's turrets (#549). For each disc, how far along the ray its far
  // surface lies: the standard ray-circle exit distance, `Infinity` discarded
  // where the ray misses the disc entirely. Taking the max keeps this exactly
  // the rectangle's answer for every plot that has no corners declared.
  if (footprint.corners) {
    const { radius } = footprint.corners;
    for (const [cx, cz] of footprint.corners.at) {
      const along = cx * dirX + cz * dirZ;
      const perpendicularSquared = cx * cx + cz * cz - along * along;
      const halfChordSquared = radius * radius - perpendicularSquared;
      if (halfChordSquared <= 0) continue; // the ray misses this corner
      edge = Math.max(edge, along + Math.sqrt(halfChordSquared));
    }
  }
  return edge;
}

/**
 * **Where an entry placed at (x, z) puts its doormat** — the one owner, asked
 * by the placement and by {@link validate} alike. On the plot's edge, facing
 * the camera (a counter, GAME_DESIGN #16) or the park middle, plus the
 * stand-off; or at the plot's own door, where the manifest declares one.
 *
 * **Where it is drawn**: the stand-off and the door's reach are the plot's own
 * metres, which run along the planet, so the doormat is the point the plot's
 * one drawn frame puts there (`plotFrameAt`) — not centre plus metres in plan,
 * which stood it 0.07-0.17 of the reach further out than the drawing on the
 * bigger park (1-2.5 m at a 15 m plot's edge).
 */
function doormatFor(entry: ManifestEntry, x: number, z: number): readonly [number, number] {
  const [dirX, dirZ] = doorDirectionOf(entry, x, z);
  // The placed footprint, not the authored one: for the castle it carries the
  // corner turrets, nudged to where they are actually drawn. Asking the
  // authored rectangle here is what put three seeds' doormats inside a tower.
  const placedFootprint = footprintAsPlaced(entry, x, z);
  const standOff = 1.4; // the sign and the doormat, just clear of the plot
  // …unless the plot has a door of its own somewhere else: then the doormat
  // is at that door (`ManifestEntry.door`).
  const door = entry.door;
  const frame = plotFrameAt(entry, x, z);
  if (door && 'local' in door) return doormatClearOfThePlot(frame, placedFootprint, x, z, door, standOff);
  const reach = door ? door.reach : edgeDistanceAlong(placedFootprint, dirX, dirZ) + standOff;
  // The frame's origin is the drawn centre, which is the plot's centre for
  // every plot without a `local` door.
  const mat = frame.groundAt(dirX * reach, dirZ * reach, _doormat);
  return [mat.x, mat.z];
}

const _doormat = new Vector3();

/** The head-on lead every spur arrives through — owned by `src/core/constants.ts`. */
export { DOORMAT_LEAD };

/**
 * How far inside the boundary a doormat, and its lead, must stand: the widest
 * spur's half-width, its kerb, and the boundary wall's own collision half —
 * so the arriving path's paving stays inside the park and off the wall.
 * Seed 12 (2 Oct 2026): the rail-race stall's counter faced the wall 1.5 m
 * from it, and its spur wandered along the wall to get round, laying paving
 * under and over it (`noDrawnPavingUnderASolid`, `noDrawnPavingOutsideThePark`).
 */
const DOORMAT_WALL_ROOM = SPUR_PAVED_REACH + BOUNDARY_WALL_COLLISION_HALF + 0.1;

/** An entry's arrival lane: from its doormat out along its facing to the lead. */
type Lane = readonly [readonly [number, number], readonly [number, number]];

function arrivalLane(entry: ManifestEntry, x: number, z: number): Lane {
  const [ex, ez] = doormatFor(entry, x, z);
  const out = Math.hypot(ex - x, ez - z);
  const [fx, fz] =
    entry.door && 'facing' in entry.door ? entry.door.facing : out > 1e-9 ? [(ex - x) / out, (ez - z) / out] : [0, 1];
  return [
    [ex, ez],
    [ex + fx * DOORMAT_LEAD, ez + fz * DOORMAT_LEAD],
  ];
}

function laneOf(entry: PlacedEntry): Lane {
  const [fx, fz] = entranceFacing(entry);
  return [
    [entry.entranceX, entry.entranceZ],
    [entry.entranceX + fx * DOORMAT_LEAD, entry.entranceZ + fz * DOORMAT_LEAD],
  ];
}


/** Does a lane's paving ({@link SPUR_PAVED_REACH} either side) reach onto a footprint placed at (px, pz)?
 *
 * Asked in the plot's own metres, of the ground under each lane sample as the
 * plot is drawn (its `SphereFrame.offsetOf`) — the plan offset read its radial
 * reach short by the lean's cosine. The plan prefilter is the short reading,
 * so it stays exact. */
function laneMeetsFootprint(lane: Lane, footprint: AnchorFootprint, px: number, pz: number): boolean {
  const [[ax, az], [bx, bz]] = lane;
  const reach =
    (footprint.kind === 'circle' ? footprint.radius : Math.hypot(footprint.halfX, footprint.halfZ) + 2 * (footprint.corners?.radius ?? 0)) +
    SPUR_PAVED_REACH;
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5));
  let frame: SphereFrame | null = null;
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps;
    let x = ax + (bx - ax) * t - px;
    let z = az + (bz - az) * t - pz;
    if (x >= reach || -x >= reach || z >= reach || -z >= reach) continue;
    frame ??= SphereFrame.onGround(px, pz);
    const own = frame.offsetOf(x + px, z + pz, _laneOffset);
    x = own.x;
    z = own.z;
    let distance: number;
    if (footprint.kind === 'circle') distance = Math.hypot(x, z) - footprint.radius;
    else {
      const dx = Math.abs(x) - footprint.halfX;
      const dz = Math.abs(z) - footprint.halfZ;
      const outside = Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
      distance = outside > 0 ? outside : Math.max(dx, dz);
      for (const [cx, cz] of footprint.corners?.at ?? []) {
        distance = Math.min(distance, Math.hypot(x - cx, z - cz) - (footprint.corners?.radius ?? 0));
      }
    }
    if (distance < SPUR_PAVED_REACH) return true;
  }
  return false;
}

/** Cosine of 60 degrees: how far off the park's middle a fixed-facing door may face. */
const DOOR_FACES_IN_COS = 0.5;

/**
 * A `{ local, facing }` door's doormat: at the door's own front if that stands
 * clear of the plot, otherwise pushed straight out along `facing` until it is
 * the usual stand-off past the plot's edge — the same place every other
 * plot's doormat stands, so the arriving street can reach it without crossing
 * the plot. The paving between it and the door is the door's apron
 * ({@link doorApronOf}).
 */
function doormatClearOfThePlot(
  frame: SphereFrame,
  footprint: AnchorFootprint,
  x: number,
  z: number,
  door: { readonly local: readonly [number, number]; readonly facing: readonly [number, number] },
  standOff: number,
): readonly [number, number] {
  // In the plot's own metres, round the plot's centre (where the footprint is
  // authored): the door's front, and how far along `facing` it already is.
  const frontX = frame.x - x + door.local[0];
  const frontZ = frame.z - z + door.local[1];
  const [fx, fz] = door.facing;
  const along = frontX * fx + frontZ * fz;
  const push = Math.max(0, edgeDistanceAlong(footprint, fx, fz) + standOff - along);
  const mat = frame.groundAt(door.local[0] + fx * push, door.local[1] + fz * push, _doormat);
  return [mat.x, mat.z];
}

function footprintAsPlaced(entry: ManifestEntry, x: number, z: number): AnchorFootprint {
  if (entry.id !== 'building' || entry.footprint.kind !== 'rect') return entry.footprint;
  // The same nudge `building/layout.ts` applies: towards the park middle.
  const length = Math.hypot(x, z) || 1;
  const offsetX = -(x / length) * BUILDING_CENTRE_NUDGE;
  const offsetZ = -(z / length) * BUILDING_CENTRE_NUDGE;
  return {
    kind: 'rect',
    halfX: entry.footprint.halfX,
    halfZ: entry.footprint.halfZ,
    corners: {
      at: CASTLE_TURRET_CORNERS.map(
        ([cx, cz]) => [cx + offsetX, cz + offsetZ] as readonly [number, number],
      ),
      radius: CASTLE_TURRET_BASE_RADIUS,
    },
  };
}


/**
 * **One restart of the layout solve** — the layout's own rungs (redraw the
 * refused entry, then its blockers) run inside it; when they are spent the
 * restart is refused and the caller (the park's backtracking driver,
 * `parkPlan.ts`) draws the next one. This is decision zero: each restart is a
 * different park from the same seed.
 */
export function solveLayoutRestart(restart: number): LayoutRestartOutcome {
  const steps = layoutRestartSearch(restart);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}


/**
 * **A small move of one plot** — the plan solver's nudge rung
 * (`procgen/boot/parkSolve.ts`, `NUDGE_LADDER`) applied to the layout: the
 * entry stands `dx, dz` from where this restart would put it, every rule it
 * was placed under asked again at the new spot, and everything placed after it
 * placed against it there.
 */
export interface LayoutNudge {
  readonly entry: string;
  readonly dx: number;
  readonly dz: number;
}

/** The same solve, yielding once per candidate draw so a boot can stop between frames. */
export function* layoutRestartSearch(restart: number, nudge?: LayoutNudge): Generator<number, LayoutRestartOutcome, void> {
  const base = layoutRestartBase();
  let rungOneFired = 0;
  const attempts = new Map<string, number>();
  for (;;) {
    const outcome = yield* buildOnce(restart, attempts, nudge);
    if (outcome.kind === 'nudge-illegal') {
      traceLine(`nudge-illegal restart=${restart} entry=${outcome.entry}`);
      return { kind: 'refused', reason: `entry ${outcome.entry} nudged to an illegal spot` };
    }
    if (outcome.kind === 'dead-end') {
      traceLine(`dead-end restart=${restart} entry=${outcome.entry} draws=${MAX_TRIES}`);
      return { kind: 'refused', reason: `entry ${outcome.entry} drew no legal candidate in ${MAX_TRIES} draws` };
    }
    if (outcome.kind === 'exhausted') {
      traceLine(`exhausted restart=${restart} entry=${outcome.entry} supply=${outcome.supply}`);
      return { kind: 'refused', reason: `entry ${outcome.entry} exhausted its ${outcome.supply} candidates` };
    }
    // Its own piece: probing fourteen doormats' reachability is tens of
    // milliseconds, and it sat in the same step as the last candidate draw.
    yield 0;
    const refusals = yield* doormatRefusalsSearch(outcome.placed);
    yield 0;
    if (refusals.length > 0 && rungDisabled()) {
      for (const refusal of refusals) {
        ignoredRefusals.push(refusal);
        traceLine(
          `refusal-ignored (LGP_LAYOUT_RUNG=off) restart=${restart} kind=${refusal.kind} entry=${refusal.entry} ` +
            `blockers=${refusal.blockers.join(',') || '-'} at=${refusal.at.x.toFixed(1)},${refusal.at.z.toFixed(1)}`,
        );
      }
    }
    if (refusals.length === 0 || rungDisabled()) {
      traceLine(
        `solved restart=${restart} decision-zero-reached=${restart - base} ` +
          `rung-1-fired=${rungOneFired} doormats=${outcome.placed.length}/${outcome.placed.length} ` +
          `probed-alone=${lastProbedAlone}`,
      );
      if (rungOneFired === 0) {
        traceLine(`rung-1 never fired: every doormat reachable at layout time on the first draw`);
      }
      return { kind: 'layout', layout: outcome.layout };
    }
    const refusal = refusals[0] as LayoutRefusal;
    traceLine(
      `refusal restart=${restart} kind=${refusal.kind} entry=${refusal.entry} ` +
        `attempt=${attempts.get(refusal.entry) ?? 0} blockers=${refusal.blockers.join(',') || '-'} ` +
        `non-plot=${refusal.nonPlotBlockers.join(',') || '-'} at=${refusal.at.x.toFixed(1)},${refusal.at.z.toFixed(1)}`,
    );
    rungOneFired += 1;
    if (redraw(refusal.entry, attempts, outcome.supply, restart, 1)) continue;
    const placementIndex = new Map(outcome.placed.map((entry, index) => [entry.id, index]));
    const blockers = [...refusal.blockers].sort(
      (a, b) => (placementIndex.get(b) ?? -1) - (placementIndex.get(a) ?? -1),
    );
    if (blockers.some((blocker) => redraw(blocker, attempts, outcome.supply, restart, 2))) continue;
    traceLine(`decision-zero restart=${restart} after=${refusal.entry} — no attempt left on it or its blockers`);
    return {
      kind: 'refused',
      reason: `doormat of ${refusal.entry} unreachable (blockers ${refusal.blockers.join(',') || '-'}) and no attempt left on it or its blockers`,
    };
  }
}


function redraw(
  entry: string,
  attempts: Map<string, number>,
  supply: ReadonlyMap<string, number>,
  restart: number,
  rung: 1 | 2,
): boolean {
  const next = (attempts.get(entry) ?? 0) + 1;
  const have = supply.get(entry) ?? 0;
  if (next >= have) return false;
  attempts.set(entry, next);
  traceLine(`redraw restart=${restart} rung=${rung} entry=${entry} attempt=${next} of=${have}`);
  return true;
}


/**
 * **Can a child reach every doormat, on the park as it stands at this
 * moment?** — plots and the boundary, which is everything the layout has
 * decided. Asked of `NavGrid`, the grid the children walk, flooded from the
 * entrance (the one thing that never moves) exactly as `PoiGraph` asks it
 * once the park is built — one question, one owner, so the two cannot
 * disagree about the same door. One lattice and one flood for the whole
 * park when no door is refused (~8 ms, the layout stage's `check:solve-cost`
 * budget is 250 ms); a door that fails that shared world gets its own —
 * see the body for why a pass on the shared world is a pass on the door's.
 *
 * Exploration with the commit's own function on a partial world: the paths'
 * later commit is the check, and a stranding it finds that this could not —
 * a lane laid on the railway, a spur through a bridge's side — is the next
 * rung's, named there by coordinate. What this sees, this answers, by
 * redrawing a plot rather than moving anything to satisfy a measurement.
 *
 * `LGP_LAYOUT_REFUSE=<id>[:<n>|always]` forces that entry's next `n` probes
 * to be refused — the red proof that the ladder above moves. **The hook's
 * text ships** (it is in `dist/assets/parkLayout-*.js`); what makes it inert
 * for a player is that nothing in the bundle defines a `process` global and
 * the read is `globalThis.process?.env?.[…]` under a `try`, so it resolves to
 * `null` — exactly as `paths.ts`'s `LGP_DEBUG_STREETS` and `parkWarp.ts`'s
 * `LGP_WARP`. Anything that ever introduces a `process` global in the browser
 * would arm every one of these hooks at once; that is the thing to check for.
 */
function doormatRefusals(placed: readonly PlacedEntry[]): LayoutRefusal[] {
  const steps = doormatRefusalsSearch(placed);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}


/** The same probe, one piece for the grid and one per doormat — it was the boot's 52 ms step. */
function* doormatRefusalsSearch(placed: readonly PlacedEntry[]): Generator<number, LayoutRefusal[], void> {
  const forced = forcedRefusal();
  const columns = columnsOf(placed);
  const refusals: LayoutRefusal[] = [];
  // **One world for the common case, then one per door that needs it.** Each
  // door's own world (below) differs from every other's only in which plots
  // are exempt near it, and the lattice-and-flood over the whole park is the
  // entire cost of asking (~8 ms here; profiled 6 Sep 2026: 14 doors x their
  // own flood was 112 of the layout stage's 117 ms, on a seed where no door
  // was refused). So every door is first asked on the STRICTEST world any
  // door sees — every plot but the fountain, plus the boundary. A door whose
  // doormat stands, reachably, with every plot solid still stands with fewer
  // of them (taking solids out of a physics world only grows NavGrid's
  // free and reached cells), so a pass here is a pass on its own world and
  // needs no second look. A door that fails here is asked again on its own
  // world, exactly as before — the refusal, and what it names, come only
  // from that world, never from this one. The trace's `probed-alone` count
  // is how many took the second look.
  const strict = yield* strictGridSearch(placed);
  let probedAlone = 0;
  try {
  for (const entry of placed) {
    yield 0;
    const forcedHere = forced !== null && forced.entry === entry.id && forced.remaining > 0;
    if (!forcedHere && strict && standsReachably(strict.grid, strict.reachable, entry)) continue;
    probedAlone += 1;
    // **What this world may contain, and the principle behind it.** The probe
    // explores an OVER-APPROXIMATE world: a footprint is where a plot is
    // placed, not ground a child cannot stand on. The ball pit's footprint is
    // walkable — the slide exits into it, and the castle's doormat stands
    // inside it by design (the near pair). Seed 1, 6 Sep 2026: a probe that
    // counted every footprint as solid refused that door as `nospot`, redrew
    // the castle, and broke a seed the built park had been building (its
    // real spot was 0.07 m from the door, the only real collider 1.30 m
    // clear). So this world holds exactly the plots the router itself would
    // refuse to draw an arriving stub past — every plot but those within
    // {@link ARRIVAL_EXEMPT_NEAR} of this door (the router's own arrival
    // exemption, one owner in `streetRules.ts`) and the door's own — plus the
    // boundary. A refusal here is one the paths' commit would make too;
    // anything else is the commit's to find, and `check:park`'s
    // `layout.falseRefusal` proves every refusal against the built park.
    const world = worldForDoor(entry, placed);
    try {
    // A flat park (nothing here has a height yet): the planet's own cap, with
    // every plot a solid standing on it (see {@link plotsWorld}).
    const grid = new NavGrid(world, PROBE_BODY, PARK_BOUNDARY);
    const reachable = grid.reachableFrom(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z, capHeight(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z));
    if (!reachable) {
      // A plot over the entrance is forbidden by `inGateCorridor`, so this is
      // a programming error, not a park.
      throw new Error(
        `park layout: nowhere to stand at the entrance (${ENTRANCE_PLAYER_X}, ${ENTRANCE_PLAYER_Z}) ` +
          'on the plots-and-boundary world — the gate corridor rule should make this impossible',
      );
    }
    const spot = grid.nearestStandable(
      entry.entranceX,
      entry.entranceZ,
      capHeight(entry.entranceX, entry.entranceZ),
      STAND_SEARCH_REACH,
      reachable,
    );
    if (spot && reachable(spot.x, spot.z, spot.y) && !forcedHere) continue;
    if (forcedHere && forced) {
      // The test hook: the door is in fact reachable, so its pocket is the
      // whole park and naming that would be noise. It names the plot nearest
      // the door as a pretend blocker instead — enough for rung 2 to be
      // watched moving — and says so, so no trace reads it as geometry.
      forced.remaining -= 1;
      refusals.push({
        kind: 'poi.stranded',
        entry: entry.id,
        blockers: nearestPlot(entry.entranceX, entry.entranceZ, columns, entry.id),
        nonPlotBlockers: ['forced'],
        at: { x: entry.entranceX, z: entry.entranceZ },
      });
      continue;
    }
    // What boxes the door in, derived from the geometry that does it:
    // - nowhere to stand (`nospot`): the plots whose stamped footprints
    //   cover the door, and the boundary if the door is within a walker of it;
    // - somewhere to stand but no way there (`stranded`): flood the pocket
    //   from that spot and name whatever bounds it — every plot the pocket
    //   presses against, the boundary if the pocket reaches it. A plot twelve
    //   metres off that closes the box is named exactly as one on the door.
    // Only plots this door's world holds can be named: an exempt plot was
    // never an obstacle to it.
    const exempt = exemptFor(entry, placed);
    const named = spot
      ? pocketBlockers(grid.floodFrom(spot.x, spot.z, spot.y), columns, entry.id, exempt)
      : coveringBlockers(entry.entranceX, entry.entranceZ, columns, entry.id, exempt);
    refusals.push({
      kind: spot ? 'poi.stranded' : 'poi.nospot',
      entry: entry.id,
      blockers: named.plots,
      nonPlotBlockers: named.boundary ? ['boundary'] : [],
      at: { x: entry.entranceX, z: entry.entranceZ },
    });
    } finally {
      world.dispose();
    }
  }
  } finally {
    strict?.physics.dispose();
  }
  lastProbedAlone = probedAlone;
  return refusals;
}


/** How many doors the last {@link doormatRefusals} had to probe on their own
 * world — for the trace, so the shared world's coverage is said out loud. */
let lastProbedAlone = 0;


/**
 * Does `door`'s doormat have somewhere to stand that the entrance reaches, on
 * `grid`? The same two questions the per-door probe asks, on whatever world
 * `grid` was built over. Only ever a "yes" on the strict world: a "no" there
 * is not a refusal, it is the cue to ask again on the door's own world.
 */
function standsReachably(
  grid: NavGrid,
  reachable: (x: number, z: number, y: number) => boolean,
  door: PlacedEntry,
): boolean {
  const spot = grid.nearestStandable(door.entranceX, door.entranceZ, capHeight(door.entranceX, door.entranceZ), STAND_SEARCH_REACH, reachable);
  return spot !== null && reachable(spot.x, spot.z, spot.y);
}


/**
 * The strictest world any door is probed on — every plot but
 * {@link ALWAYS_EXEMPT}, plus the boundary — with its one flood from the
 * entrance. `null` if the entrance itself has nowhere to stand on it, in
 * which case every door takes the per-door probe, where that is a thrown
 * error rather than a quiet fall-through.
 */
function strictGrid(
  placed: readonly PlacedEntry[],
): StrictProbe | null {
  const steps = strictGridSearch(placed);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}


/** {@link strictGrid} in pieces: the plots' world, then the lattice, then the flood a few thousand nodes at a time. */
function* strictGridSearch(placed: readonly PlacedEntry[]): Generator<number, StrictProbe | null, void> {
  const world = plotsWorld(placed, ALWAYS_EXEMPT);
  let handedOver = false;
  try {
    yield 0;
    const grid = new NavGrid(world, PROBE_BODY, PARK_BOUNDARY);
    const reachable = yield* grid.reachableFromSearch(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z, capHeight(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z));
    if (!reachable) return null;
    handedOver = true;
    return { grid, reachable, physics: world };
  } finally {
    if (!handedOver) world.dispose();
  }
}

/** The strict world's lattice and flood ({@link strictGrid}), and the physics world under them — the caller disposes it. */
interface StrictProbe {
  readonly grid: NavGrid;
  readonly reachable: (x: number, z: number, y: number) => boolean;
  readonly physics: Physics;
}


/**
 * The plots no door's probe world ever holds: the fountain, whose rim a child
 * hops rather than walks round (`check:fountain-hop`), so its footprint is not
 * a wall. One owner for the strict world ({@link strictGrid}) and every
 * per-door world ({@link exemptFor}) — the fast path rests on the strict world
 * holding a superset of every door's obstacles, and that holds only while
 * both read this set.
 */
const ALWAYS_EXEMPT: ReadonlySet<string> = new Set(['fountain']);


/** The plots `door`'s probe world leaves out: its own, and any the router's
 * arrival exemption would let its stub pass — see {@link doormatRefusals}. */
function exemptFor(door: PlacedEntry, placed: readonly PlacedEntry[]): ReadonlySet<string> {
  const exempt = new Set<string>([door.id, ...ALWAYS_EXEMPT]);
  const columns = columnsOf(placed);
  for (let i = 0; i < columns.count; i += 1) {
    if (footprintWithin(columns, i, door.entranceX, door.entranceZ, ARRIVAL_EXEMPT_NEAR)) {
      exempt.add(columns.ids[i] as string);
    }
  }
  return exempt;
}


/** The plots-and-boundary world one door is probed on. */
function worldForDoor(door: PlacedEntry, placed: readonly PlacedEntry[]): Physics {
  return plotsWorld(placed, exemptFor(door, placed));
}


/**
 * The walker the probe asks about: the player's own radius and height. The
 * plots stand taller than she is, so her height decides nothing here; it is
 * the same body her own lattice is laid for.
 */
const PROBE_BODY: BodyShape = { radius: PLAYER_RADIUS, height: KID_HEIGHT };

/** How tall a plot stands in the probe world, metres: over any walker's head. */
const PLOT_SOLID_HEIGHT = 4;

/** How far a plot's solid is sunk into the ground, metres, so no plumb line finds a gap under its foot. */
const PLOT_SOLID_SINK = 0.5;

/** The probe ground's pitch, metres (see {@link capMesh}). */
const PROBE_GROUND_PITCH = 4;

/**
 * Every placed plot's footprint but the `exempt` ones, inside the boundary —
 * the one builder behind both the strict world and each door's own. **A
 * physics world, the same kind the park is built in** (#891): the planet's
 * cap under the whole park for ground, and each plot a solid standing on it
 * along up — a box over a rectangle's footprint, a cylinder over a circle's,
 * a cylinder over each corner solid (the castle's turrets, #549). The route
 * map laid over it (`NavGrid`) is the game's own, read exactly as it reads
 * the park; the caller disposes the world.
 */
function plotsWorld(placed: readonly PlacedEntry[], exempt: ReadonlySet<string>): Physics {
  const physics = new Physics();
  const R = physics.R;
  const ground = probeGround();
  physics.addStatic(R.ColliderDesc.trimesh(ground.vertices, ground.indices), 'ground');
  const stand = (desc: ReturnType<typeof R.ColliderDesc.cuboid>, x: number, z: number, what: string): void => {
    const y = capHeight(x, z);
    const tilt = tiltToSphere(x, y, z, _plotTilt);
    // The plot's up is the park's own (`upAt`) — the very direction `tilt` leans +Y onto.
    upAt(x, y, z, _plotUp);
    const lift = PLOT_SOLID_HEIGHT / 2 - PLOT_SOLID_SINK;
    desc.setTranslation(x + _plotUp.x * lift, y + _plotUp.y * lift, z + _plotUp.z * lift);
    desc.setRotation({ x: tilt.x, y: tilt.y, z: tilt.z, w: tilt.w });
    physics.addStatic(desc, what);
  };
  for (const entry of placed) {
    if (exempt.has(entry.id)) continue;
    if (entry.footprint.kind === 'circle') {
      stand(R.ColliderDesc.cylinder(PLOT_SOLID_HEIGHT / 2, entry.footprint.radius), entry.x, entry.z, entry.id);
    } else {
      stand(R.ColliderDesc.cuboid(entry.footprint.halfX, PLOT_SOLID_HEIGHT / 2, entry.footprint.halfZ), entry.x, entry.z, entry.id);
    }
    // Corner solids past the rectangle — the castle's turrets (#549), declared
    // on the placed footprint by `footprintAsPlaced`.
    if (entry.footprint.kind === 'rect' && entry.footprint.corners) {
      const { radius, at } = entry.footprint.corners;
      for (const [cx, cz] of at) stand(R.ColliderDesc.cylinder(PLOT_SOLID_HEIGHT / 2, radius), entry.x + cx, entry.z + cz, `${entry.id} corner`);
    }
  }
  return physics;
}

const _plotTilt = new Quaternion();
const _plotUp = new Vector3();

let probeGroundMesh: { readonly vertices: Float32Array; readonly indices: Uint32Array } | null = null;

/** The planet's cap over the park's extent ({@link capMesh}) — made once, shared by every probe world. */
function probeGround(): { readonly vertices: Float32Array; readonly indices: Uint32Array } {
  probeGroundMesh ??= capMesh(PARK_BOUNDARY.extent, PROBE_GROUND_PITCH, 2 * PROBE_GROUND_PITCH);
  return probeGroundMesh;
}


/**
 * What bounds a pocket: every plot with a pocket cell just outside its
 * stamped footprint, and the boundary if a pocket cell lies within a
 * walker of it. The plots are read from the same columns every clearance
 * question reads ({@link footprintWithin}), never from a list of things a
 * door tends to hit.
 */
function pocketBlockers(
  pocket: ReachSet | null,
  columns: PlotColumns,
  exceptId: string,
  exempt: ReadonlySet<string> = new Set(),
): { plots: string[]; boundary: boolean } {
  if (!pocket) return { plots: [], boundary: false };
  // One cell past what the lattice shuts round a plot: the walker's radius
  // (a level is shut within it of a solid), and a cell so the sample lands in
  // the first free cell rather than on the shut band's edge.
  const reach = PLAYER_RADIUS + NAV_CELL;
  const plots: string[] = [];
  let boundary = false;
  pocket.forEachCell((x, z) => {
    if (!boundary && PARK_BOUNDARY.distanceToEdge(x, z) < PLAYER_RADIUS + NAV_CELL) boundary = true;
    for (let i = 0; i < columns.count; i += 1) {
      const id = columns.ids[i] as string;
      if (id === exceptId || ALWAYS_EXEMPT.has(id) || exempt.has(id) || plots.includes(id)) continue;
      if (footprintWithin(columns, i, x, z, reach)) plots.push(id);
    }
  });
  // Placement order, not discovery order: the ladder redraws the most
  // recently placed blocker first, and this keeps the trace's list stable.
  const order = new Map(columns.ids.map((id, index) => [id, index]));
  plots.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  return { plots, boundary };
}


/** The plots whose shut bands (footprint and a walker's radius) cover `(x, z)` — a `nospot` door's blockers. */
function coveringBlockers(
  x: number,
  z: number,
  columns: PlotColumns,
  exceptId: string,
  exempt: ReadonlySet<string> = new Set(),
): { plots: string[]; boundary: boolean } {
  const reach = PLAYER_RADIUS;
  const plots: string[] = [];
  for (let i = 0; i < columns.count; i += 1) {
    const id = columns.ids[i] as string;
    if (id === exceptId || ALWAYS_EXEMPT.has(id) || exempt.has(id)) continue;
    if (footprintWithin(columns, i, x, z, reach)) plots.push(id);
  }
  return { plots, boundary: PARK_BOUNDARY.distanceToEdge(x, z) < PLAYER_RADIUS };
}


/** The one plot nearest `(x, z)` by footprint, for the test hook's pretend blocker. */
function nearestPlot(x: number, z: number, columns: PlotColumns, exceptId: string): string[] {
  let best = '';
  let bestReach = Infinity;
  // Widen a margin until the footprint test admits exactly the nearest — a
  // bisection on `footprintWithin` keeps this on the one footprint rule.
  for (let i = 0; i < columns.count; i += 1) {
    const id = columns.ids[i] as string;
    if (id === exceptId || ALWAYS_EXEMPT.has(id)) continue;
    let lo = 0;
    let hi = 400;
    for (let step = 0; step < 24; step += 1) {
      const mid = (lo + hi) / 2;
      if (footprintWithin(columns, i, x, z, mid)) hi = mid;
      else lo = mid;
    }
    if (hi < bestReach) {
      bestReach = hi;
      best = id;
    }
  }
  return best ? [best] : [];
}


/**
 * `LGP_LAYOUT_RUNG=off`: see {@link solve}. Like `LGP_LAYOUT_REFUSE`, its
 * text ships in the bundle; it is inert for a player because nothing in the
 * bundle defines a `process` global and the read is optional-chained —
 * present and disarmed, not absent. Anything that ever introduces a
 * `process` global in the browser arms both hooks at once.
 */
function rungDisabled(): boolean {
  try {
    const nodeProcess = (globalThis as { process?: { env?: Record<string, string> } }).process;
    return nodeProcess?.env?.['LGP_LAYOUT_RUNG'] === 'off';
  } catch {
    return false;
  }
}


/**
 * The `LGP_LAYOUT_REFUSE=<id>[:<count>]` hook, parsed once: refuse `<id>`'s
 * doormat the first `<count>` times it is probed (default 1; `always` for
 * every time). `null` wherever `globalThis.process` is undefined — a browser
 * with no `process` global defined by anything in the bundle, which is the
 * shipped park today (see {@link doormatRefusals}).
 */
function forcedRefusal(): { entry: string; remaining: number } | null {
  return forcedRefusalState;
}

const forcedRefusalState = ((): { entry: string; remaining: number } | null => {
  try {
    const nodeProcess = (globalThis as { process?: { env?: Record<string, string> } }).process;
    const raw = nodeProcess?.env?.['LGP_LAYOUT_REFUSE'];
    if (!raw) return null;
    const [entry, mode] = raw.split(':');
    const remaining = mode === undefined ? 1 : mode === 'always' ? Infinity : Number(mode);
    return { entry: entry ?? '', remaining: Number.isFinite(remaining) || remaining === Infinity ? remaining : 1 };
  } catch {
    return null;
  }
})();


/**
 * The doormat probe, exposed for `scripts/check-layout-rung.mts` to run on a
 * *synthetic* placement — a doormat boxed in by plots that exist only in the
 * check — so the geometry side of the rung is proved red by a check rather
 * than by a transcript that goes stale. Never called by the game outside
 * {@link solve}.
 */
export function probeDoormats(placed: readonly PlacedEntry[]): LayoutRefusal[] {
  return doormatRefusals(placed);
}


/** One candidate position, with the spread score it was chosen on. */
interface Candidate {
  readonly x: number;
  readonly z: number;
  /** Gap to the nearest placed plot's bounding circle, in metres. */
  readonly spread: number;
}


/**
 * What one whole-park attempt came to.
 *
 * - `placed`: every entry stands somewhere legal, with the candidate supply
 *   each one drew (how many further attempts it has, see {@link solve});
 * - `dead-end`: an entry drew no legal candidate at all — the layout is
 *   painted into a corner and the caller takes decision zero;
 * - `exhausted`: the caller asked an entry for a candidate past its supply.
 */
type BuildOutcome =
  | {
      readonly kind: 'placed';
      readonly layout: ParkLayout;
      readonly placed: readonly PlacedEntry[];
      readonly supply: ReadonlyMap<string, number>;
    }
  | { readonly kind: 'dead-end'; readonly entry: string }
  | { readonly kind: 'exhausted'; readonly entry: string; readonly supply: number }
  /** The nudged entry's moved spot breaks a rule it is placed under. */
  | { readonly kind: 'nudge-illegal'; readonly entry: string };


function* buildOnce(
  restart: number,
  attempts: ReadonlyMap<string, number>,
  nudge?: LayoutNudge,
): Generator<number, BuildOutcome, void> {
  const placed: PlacedEntry[] = [];
  const byId = new Map<string, PlacedEntry>();
  const supply = new Map<string, number>();

  // Largest first: the manifest is sorted here rather than trusting file
  // order, so adding an entry never changes packing feasibility by accident.
  const order: ManifestEntry[] = [...PARK_MANIFEST].sort(
    (a, b) => (a.solveOrder ?? 50) - (b.solveOrder ?? 50) || b.boundingRadius - a.boundingRadius,
  );

  for (const entry of order) {
    const near = entry.near ? byId.get(entry.near.id) : undefined;
    if (entry.near && !near) {
      throw new Error(
        `park layout: '${entry.id}' is near '${entry.near.id}', which is not placed yet — ` +
          `the near target must have the larger boundingRadius (it places first)`,
      );
    }

    // This entry's own stream — a pure function of (seed, id, restart), so
    // no other entry's fortunes can move this one's candidates.
    // `layoutStreamBump` is the warp vector's per-entry move: bumping ONE
    // entry's stream index re-draws that entry's candidates while every
    // other entry keeps the stream it had — the per-entry-stream property
    // above is exactly what makes this a local, deterministic mutation.
    const rng = candidateRng(hashString(entry.id) ^ PARK_SEED, restart + layoutStreamBump(entry.id));

    const candidates: Candidate[] = [];
    for (let attempt = 0; attempt < MAX_TRIES && candidates.length < SPREAD_CHOICES; attempt += 1) {
      yield attempt;
      const drawn = drawCandidate(entry, near, rng);
      const valid = validate(entry, near, drawn.x, drawn.z, placed);
      if (valid === null) continue;
      candidates.push({ x: drawn.x, z: drawn.z, spread: valid });
      if (entry.pin) break; // a pin is one candidate, validated
    }

    if (candidates.length === 0) {
      // Dead end; the caller restarts (decision zero). Named, so the trace
      // says which entry could not be placed and how much of its budget went.
      return { kind: 'dead-end', entry: entry.id };
    }

    // Maximin: of the legal spots, the one furthest from its nearest
    // neighbour. Ties keep draw order, which keeps the choice seeded. Ranked
    // rather than picked, because **the ranking is this entry's attempt
    // budget**: attempt `k` (see {@link solve}) takes the k-th best of the
    // candidates it already drew, so the supply of attempts is the supply of
    // legal spots — derived from the search, never a typed "try 5 times".
    // A stable sort by descending spread keeps attempt 0 exactly the old
    // strict-greater-than scan: the first of the equal-best in draw order.
    const ranked = candidates
      .map((candidate, order) => ({ candidate, order }))
      .sort((a, b) => b.candidate.spread - a.candidate.spread || a.order - b.order)
      .map((item) => item.candidate);
    supply.set(entry.id, ranked.length);
    const attempt = attempts.get(entry.id) ?? 0;
    const chosen = ranked[attempt];
    if (!chosen) return { kind: 'exhausted', entry: entry.id, supply: ranked.length };
    let { x, z } = chosen;
    if (nudge && nudge.entry === entry.id) {
      x += nudge.dx;
      z += nudge.dz;
      if (validate(entry, near, x, z, placed) === null) return { kind: 'nudge-illegal', entry: entry.id };
    }

    // Entrance: on the plot edge. Camera-facing entries (the stall booths,
    // whose counters obey GAME_DESIGN #16's absolute readability rule) get
    // their doormat on the side the counter actually faces — the same
    // signYaw-derived bearing `stallPlacement.ts` builds the booth with, so
    // the doormat, the stand and the counter are one line by construction.
    // Everything else faces the park middle, the stable thing paths and the
    // camera both live by.
    //
    // Every entry's sign — camera-facing or not — turns to exactly
    // CAMERA_FACING_YAW (issue #269): axis-aligned to the camera's own fixed
    // diagonal, not drawn from `rng`, so there is no per-seed rotation left
    // to call "arbitrary."
    const signYaw = CAMERA_FACING_YAW;
    const placedFootprint = footprintAsPlaced(entry, x, z);
    const [entranceX, entranceZ] = doormatFor(entry, x, z);

    const item: PlacedEntry = {
      id: entry.id,
      x,
      z,
      footprint: placedFootprint,
      boundingRadius: entry.boundingRadius,
      entranceX,
      entranceZ,
      signYaw,
    };
    placed.push(item);
    byId.set(entry.id, item);
  }

  const fountain = byId.get('fountain');
  if (!fountain || fountain.footprint.kind !== 'circle') {
    throw new Error(`park layout: the manifest must contain a circular 'fountain'`);
  }

  return {
    kind: 'placed',
    layout: {
      seed: PARK_SEED,
      fountain: { x: fountain.x, z: fountain.z, radius: fountain.footprint.radius },
      entries: byId,
    },
    placed,
    supply,
  };
}


/** One seeded draw for an entry: its pin, its relation ring, or its band. */
function drawCandidate(
  entry: ManifestEntry,
  near: PlacedEntry | undefined,
  rng: Rng,
): { x: number; z: number } {
  if (entry.pin) return { x: entry.pin[0], z: entry.pin[1] };
  if (near && entry.near) {
    // Draw around the relation target; the band still applies afterwards.
    // The distance is metres along the ground from the target (its own
    // frame's `groundAt`), not a plan offset, which ran 6-15 % further.
    const angle = rng.range(0, TAU);
    const distance = rng.range(entry.near.min, entry.near.max);
    const at = SphereFrame.onGround(near.x, near.z).groundAt(Math.cos(angle) * distance, Math.sin(angle) * distance, _nearDraw);
    return { x: at.x, z: at.z };
  }
  // **A plot held to the edge is drawn in its edge band**: a bearing, then
  // the gap to the edge within `nearEdge`, and the point on that bearing at
  // that gap (the boundary is star-shaped, so the gap falls as the radius
  // grows). The band is half a metre wide, so an area-uniform draw landed in
  // it about one time in 140, and the Rail Race station — which refuses more
  // sites than any other plot (where the track meets its platform, where an
  // arch can serve it) — ran out of its 3000 draws and restarted the layout.
  if (entry.nearEdge) {
    const angle = rng.range(0, TAU);
    const gap = rng.range(entry.nearEdge.min, entry.nearEdge.max) + entry.boundingRadius;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    let inside = 0;
    let outside = PARK_BOUNDARY.maxRadius;
    for (let step = 0; step < 48; step += 1) {
      const radius = (inside + outside) / 2;
      if (PARK_BOUNDARY.distanceToEdge(dx * radius, dz * radius) > gap) inside = radius;
      else outside = radius;
    }
    return { x: dx * inside, z: dz * inside };
  }
  // Area-uniform draw inside the band annulus, capped at the furthest the
  // boundary ever reaches — beyond that a candidate cannot possibly fit, so
  // drawing there only spends tries.
  const angle = rng.range(0, TAU);
  const max = Math.min(entry.band.max, PARK_BOUNDARY.maxRadius);
  const r2min = entry.band.min * entry.band.min;
  const r2max = max * max;
  const radius = Math.sqrt(rng.range(r2min, Math.max(r2min, r2max)));
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
}


/**
 * Every constraint on one candidate, or `null` if any fails. On success,
 * returns the spread score (gap to the nearest placed plot) for maximin.
 * A pinned entry that fails throws instead: a pin must still make a
 * working park.
 */
function validate(
  entry: ManifestEntry,
  near: PlacedEntry | undefined,
  x: number,
  z: number,
  placed: readonly PlacedEntry[],
): number | null {
  const fail = (reason: string): null => {
    if (entry.pin) {
      throw new Error(
        `park layout: pinned entry '${entry.id}' at [${x}, ${z}] ${reason} — ` +
          `a pin must still make a working park`,
      );
    }
    return null;
  };

  const centreDistance = Math.hypot(x, z);
  if (centreDistance < entry.band.min - 1e-6 || centreDistance > entry.band.max + 1e-6) {
    return fail('leaves its band');
  }

  // The park's real edge, per bearing — the constraint that replaced the
  // 52 m circle (issue #241).
  const edgeGap = PARK_BOUNDARY.distanceToEdge(x, z) - entry.boundingRadius;
  if (edgeGap < BOUNDARY_CLEARANCE) return fail('does not fit inside the boundary');
  if (entry.nearEdge && (edgeGap < entry.nearEdge.min || edgeGap > entry.nearEdge.max)) {
    return fail('misses its nearEdge band');
  }

  if (inGateCorridor(x, z, entry.boundingRadius)) return fail('blocks the gate corridor');

  // A plot sunk into the lawn square to the planet stands where the lawn round
  // it is level enough for its floor and its kerb (`ManifestEntry.level`).
  if (entry.level) {
    const { under, over } = lawnOffLevel(x, z, entry.level.from, entry.level.to);
    if (under > entry.level.under) return fail(`stands where the lawn round it dips ${under.toFixed(2)} m under its level`);
    if (over > entry.level.over) return fail(`stands where the lawn round it rises ${over.toFixed(2)} m over its level`);
  }

  // The doormat, and the lead a path arrives along, stand clear of the wall.
  if (entry.id !== 'fountain') {
    const [ex, ez] = doormatFor(entry, x, z);
    const out = Math.hypot(ex - x, ez - z);
    const [fx, fz] =
      entry.door && 'facing' in entry.door ? entry.door.facing : out > 1e-9 ? [(ex - x) / out, (ez - z) / out] : [0, 1];
    if (
      PARK_BOUNDARY.distanceToEdge(ex, ez) < DOORMAT_WALL_ROOM ||
      PARK_BOUNDARY.distanceToEdge(ex + fx * DOORMAT_LEAD, ez + fz * DOORMAT_LEAD) < DOORMAT_WALL_ROOM
    ) {
      return fail('arrives at its doormat along the boundary wall');
    }
  }

  // Keep every plot's bounding circle clear of the statue ring's annulus —
  // the fountain is solveOrder 0, so it is always already placed when any
  // other entry validates. (The fountain itself is the ring's centre; the
  // ring stands RING_RADIUS outside it by construction, so it needs no
  // check of its own.)
  if (entry.id !== 'fountain') {
    const fountainEntry = placed.find((other) => other.id === 'fountain');
    if (fountainEntry) {
      const ringGap = Math.abs(groundArc(x, z, fountainEntry.x, fountainEntry.z) - RING_RADIUS);
      if (ringGap < entry.boundingRadius + RING_PLOT_CLEARANCE) {
        return fail('stands in the statue ring');
      }
    }
  }

  // **A plot whose door faces a fixed way stands where that door faces into
  // the park** — the castle's front door faces +Z on every bearing
  // (`ManifestEntry.door.facing`), so a castle north of the middle turns its
  // door to the wall, and the only path to it runs round, or under, the
  // building (seed 5, 2 Oct 2026: the spur ran 24 m under the castle to reach
  // its steps). The door must face within 60 degrees of the park's middle.
  if (entry.door && 'facing' in entry.door) {
    const fountainEntry = placed.find((other) => other.id === 'fountain');
    const midX = (fountainEntry?.x ?? 0) - x;
    const midZ = (fountainEntry?.z ?? 0) - z;
    const toMiddle = Math.hypot(midX, midZ);
    const [fx, fz] = entry.door.facing;
    if (toMiddle > 1e-6 && (midX * fx + midZ * fz) / toMiddle < DOOR_FACES_IN_COS) {
      return fail('turns its door away from the park');
    }
  }

  // **Every arrival lane stays clear of every other plot.** A path arrives at
  // a doormat head-on along its lead (`DOORMAT_LEAD`); that last stretch of
  // paving may not lie on another plot. Seed 11 (2 Oct 2026): the water-fight
  // stall stood in the water fight's own arrival lane, 5 m from its doormat,
  // and the spur laid 5 m² of paving under the booth. Asked both ways: this
  // entry's lane against the plots already placed, and theirs against this.
  if (entry.id !== 'fountain') {
    const mine = arrivalLane(entry, x, z);
    const myFootprint = footprintAsPlaced(entry, x, z);
    for (const other of placed) {
      if (other.id === 'fountain') continue;
      if (laneMeetsFootprint(mine, other.footprint, other.x, other.z)) return fail(`arrives across '${other.id}'`);
      const theirs = laneOf(other);
      if (laneMeetsFootprint(theirs, myFootprint, x, z)) return fail(`stands in '${other.id}''s arrival lane`);
    }
  }

  let spread = Infinity;
  for (const other of placed) {
    // Along the ground: bounding radii are each plot's own metres.
    const gap = groundArc(x, z, other.x, other.z) - entry.boundingRadius - other.boundingRadius;
    // The near-target pair is deliberately close; its manifest min is the
    // rule. Everyone else keeps a walkable corridor.
    const isNearTarget = near !== undefined && other.id === near.id;
    if (!isNearTarget && gap < CORRIDOR_GAP) return fail(`crowds '${other.id}'`);
    if (gap < spread) spread = gap;
  }

  // **The Rail Race station stands where its platform meets the track**
  // (`station.ts`'s `railRaceStationSiteRefusal`, the pier's one owner): the
  // ride's hills and the planet put the innermost rail too high or low for the
  // bridge to ramp to on some stretches of the edge. Asked here, of each
  // candidate, so the next candidate is tried there and then; refused by the
  // plan's `railRaceBars` once the layout was built, it cost a whole restart —
  // 13 of 45 attempts on seeds 0-3 of the combined solve. Last, being the dearest.
  //
  // **…and where an arch can serve it** (`procgen/world/railRace/plan.ts`'s
  // `railRaceSiteRefusal`): some station the arch may be offered from this
  // bearing keeps the platform out of the duck bars and leaves every bar a
  // legal slot. Refused after the whole layout and the rides were built, a
  // site no arch could serve spent all 121 arch stations and then a restart.
  if (entry.id === RAIL_RACE_STATION_PLOT_ID) {
    const refusal = railRaceSiteRefusal(x, z, [...placed, { x, z, boundingRadius: entry.boundingRadius }]);
    if (refusal !== null) return fail(refusal);
  }
  return spread;
}

function exceptIndex(exceptId: string | undefined): number {
  if (exceptId === undefined) return -1;
  const known = exceptIndices.get(exceptId);
  if (known !== undefined) return known;
  const found = plots().ids.indexOf(exceptId);
  exceptIndices.set(exceptId, found);
  return found;
}


/**
 * Clear of every plot's actual FOOTPRINT (rect or circle) by `margin`.
 *
 * The bounding circle overstates a rectangular plot's corners by metres —
 * fine for spacing, wrong for a ride that deliberately flies close: the Sky
 * Cruiser's station is placed beside the castle on purpose, and testing its
 * low-altitude window against the castle's 19 m circle rejects every pose
 * the near-relation just arranged. The footprint is what is really built.
 */
export function clearOfFootprints(x: number, z: number, margin: number, exceptId?: string, alsoExceptId?: string): boolean {
  const plot = plots();
  const skip = exceptIndex(exceptId);
  const alsoSkip = alsoExceptId === undefined ? -1 : exceptIndex(alsoExceptId);
  const shortlist = shortlistFor(x, z, margin);
  const count = shortlist ? shortlist.length : plot.count;
  for (let at = 0; at < count; at += 1) {
    const i = shortlist ? (shortlist[at] as number) : at;
    if (i === skip || i === alsoSkip) continue;
    if (footprintWithin(plot, i, x, z, margin)) return false;
  }
  return true;
}


/** Is plot `i`'s footprint within `margin` of `(x, z)`? The one owner of the
 * footprint distance test, for the boolean and the naming form alike.
 *
 * Asked in the plot's own metres, of the plot as drawn (`offsetInColumns`):
 * the footprint is authored round the plot's centre and the plot is bent onto
 * the planet about it, so its metres run along the ground — the plan offset
 * read a 15 m reach 0.9-2.6 m short on the bigger park. */
function footprintWithin(plot: PlotColumns, i: number, x: number, z: number, margin: number): boolean {
  const px = plot.x[i] as number;
  const pz = plot.z[i] as number;
  const hx = plot.halfX[i] as number;
  const hz = plot.halfZ[i] as number;
  const isRect = plot.isRect[i] !== 0;
  // Axis prefilters on the plan offset, exact rather than approximate: the
  // plan reads every offset short of the plot's own metres, and `hypot(a, b)
  // >= |a|`, so either axis alone past the footprint's circumscribing reach
  // settles it.
  const reach = (isRect ? Math.hypot(hx, hz) : hx) + margin;
  const dx = x - px;
  if (dx >= reach || -dx >= reach) return false;
  const dz = z - pz;
  if (dz >= reach || -dz >= reach) return false;
  if (!isRect) return groundArc(x, z, px, pz) < reach;
  const own = offsetInColumns(plot, i, x, z, _ownOffset);
  const outX = Math.abs(own.x) - hx;
  const outZ = Math.abs(own.z) - hz;
  if (outX <= 0 && outZ <= 0) return true;
  return Math.hypot(Math.max(outX, 0), Math.max(outZ, 0)) < margin;
}

const _ownOffset = new Vector3();
const _nearDraw = new Vector3();
const _laneOffset = new Vector3();

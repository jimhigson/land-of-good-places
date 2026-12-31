/**
 * **The rail race's plan search** — where the ride's exit is, and where its
 * finish arch (the whole ride's datum) can stand clear of the station's
 * arrival, the plots and the Sky Cruiser. Moved verbatim from
 * `src/world/railRace/route.ts` and `plan.ts`, which build the rings the
 * park file names. Build-time only (`docs/design/PREBUILT-PARKS.md`).
 */
import { groundShaped } from '../../../src/world/hills';
import { Vector3 } from 'three';
import { placedEntry, PARK_LAYOUT } from '../../../src/world/parkLayout';
import { EXIT_INSIDE_EDGE, PARK_BOUNDARY } from '../../../src/world/boundary';
import { RAIL_CORRIDOR_CLEARANCE, distanceToRailCorridor } from '../../../src/world/train/plan';
import { COASTER_PLANS } from '../../../src/world/coaster/plan';
import { RING_PATH } from '../../../src/world/railRace/route';
import { railRacePlanFrom, type PlannedRailRace } from '../../../src/world/railRace/plan';
import { railRaceStationArrival, railRaceStationPlacementAt, railRaceStationSitePier } from '../../../src/world/railRace/station';
import { RAIL_RACE_STATION_PLOT_ID } from '../../../src/world/railRace/stationPlot';
import { RailRaceRoute, RIDE_SCALE } from '../../../src/world/railRace/route';
import { CLOSING_RUN, DuckBarRefusal, OPENING_RUN } from '../../../src/world/railRace/hazards';
import { planRaceBars } from '../../../src/world/railRace/simulate';
import { STATION_PLATFORM_WIDTH } from '../../../src/world/railRace/stationDimensions';
import { RaceCamera } from '../../../src/world/railRace/camera';
import { EYE_FACING_MIN, EYE_MARGIN_MIN, POSES, measureRaceCamera, measureRiderFace } from './raceCameraFindings';

/** Something the arch's feet must not come down on. */
export interface KeepOff {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /**
   * The plan decision that put this keep-off here (`cruiser`, `train`, …), so
   * a refusal of the arch can name it — see {@link RailRaceRoute.archDecidedBy}.
   * Omitted: the layout's.
   */
  readonly owner?: string;
}

/**
 * Slides the finish line along the ring until the arch's feet are off
 * everything a foot must not stand on.
 *
 * **The arch and the station's arrival are placed by the same bearing, so on
 * some seeds they are placed on top of each other.** The arch is centred on the
 * ring at the station's bearing (just above), and its feet march inward along
 * that same radial — which is where the path arrives at the stairs. (It was the
 * booth's doormat until the booth went, 17 Dec 2026; the finding below is
 * from then.) Measured on seed 11: six inner feet from
 * (67.4, -21.4) to (65.1, -19.9), straddling a doormat at (65.9, -20.7), with
 * the paving 1.14 m *inside* a leg. `paths.ts` routes around published
 * obstacles but cannot route around that one — a spur has to reach the door it
 * serves — so the arch is what gives.
 *
 * Moving `startDistance` moves the finish line **and everything measured from
 * it together**: the duck bars, the spark zones, `RACE_DISTANCE`, the cart
 * placement and the invariants that check them all read `startDistance`, so
 * this is the one lever that cannot desynchronise them. Nudging `buildArch`'s
 * own local copy instead would decouple the drawn finish from the scored one.
 *
 * ### Why it must clear more than the doormat
 *
 * A first cut checked the doormat and the plots only. It turned seed 11 green
 * and **turned seed 5 red on two tests** — because `startDistance` is the whole
 * ride's datum, so moving the arch moved the ride, onto the Sky Cruiser's loop.
 * One failure traded for two. Everything the datum can collide with has to be
 * in the list or this is a game of whack-a-mole: the doormat and the plots
 * here, and the ride's own exit and the cruiser's loop passed in as
 * {@link KeepOff} by `plan.ts`, which is the module that can see them.
 *
 * Everything asked about is **plan-time** data — no path exists yet when a
 * route is constructed. The doormat and the exit are what the paving is
 * obliged to reach, so keeping clear of them keeps clear of their spurs by
 * construction.
 *
 * Offsets are tried smallest first, alternating sides, so a park with no
 * conflict keeps its finish line exactly where the station's bearing put it.
 */
function slideArchClear(
  /** The arch grid's index at the station's bearing — see {@link archAtIndex}. */
  atBooth: number,
  /** Where the path arrives at the station — `station.ts`'s `railRaceStationArrival`. */
  door: { readonly x: number; readonly z: number },
  keepOff: readonly KeepOff[],
  /** Which clear station to take, nearest first — see {@link archStation}. */
  choice: number,
  /** Where the station's platform meets the ring, metres of arc — `station.ts`'s pier. */
  pierAt: number,
): { readonly at: number | null; readonly pushedBy: ReadonlySet<string> } {
  /** The owners of whatever refused a station tried before the one taken. */
  const pushedBy = new Set<string>();
  let clearSeen = 0;
  /** True for the `choice`-th clear station; every refusal on the way is recorded. */
  const clears = (index: number): boolean => {
    const refuser = refusedBy(index);
    if (refuser !== null) {
      pushedBy.add(refuser);
      return false;
    }
    clearSeen += 1;
    return clearSeen > choice;
  };
  /**
   * Who refuses the arch at grid station `index`, or null when it may stand
   * there: its feet clear, and — the station's site decided both, so both are
   * the layout's — the platform in the clear run either side of it and every
   * duck bar a legal slot ({@link archStationServes}). Asked here, a station
   * those refuse is passed over like one a foot refuses, rather than taken and
   * then refused by the plan's `railRaceBars` one attempt at a time.
   */
  const plots = [...PARK_LAYOUT.entries.values()];
  const refusedBy = (index: number): string | null =>
    archFeetRefusedBy(archAtIndex(index), door, plots, keepOff) ?? (archStationServes(index, pierAt) ? null : 'layout');
  for (const index of archSearchOrder(atBooth)) {
    if (clears(index)) return { at: archAtIndex(index), pushedBy };
  }
  // Fewer clear stations than `choice + 1` — for the first choice, nothing on
  // the whole ring works. This used to keep the booth's own bearing anyway, an
  // arch standing on something its feet must not, and leave a procgen
  // invariant to say so after the whole park was built. No station is an
  // answer the plan can act on: `parkPlan.ts`'s `railRaceBars` refuses, naming
  // everything that refused a station here.
  return { at: null, pushedBy };
}

/** A plot the arch's feet keep off: its middle and its bounding circle. */
interface ArchPlot {
  readonly x: number;
  readonly z: number;
  readonly boundingRadius: number;
}

const _probe = new Vector3();
const _outward = new Vector3();

/**
 * **Who refuses the arch's feet at `at` metres round the ring**, or null when
 * they are clear: the station's arrival, every plot, and `keepOff`. The one
 * owner, asked by the arch's search and by the layout weighing a station site
 * (which knows the arrival and the plots placed so far, and nothing else yet).
 */
function archFeetRefusedBy(
  at: number,
  door: { readonly x: number; readonly z: number },
  plots: readonly ArchPlot[],
  keepOff: readonly KeepOff[],
): string | null {
  const sample = RING_PATH.sampleAt(at);
  _outward.set(sample.normalX, 0, sample.normalZ);
  // The whole span the feet occupy, inner and outer, sampled every half
  // metre: the feet are two lines of six, not a point, and it is the lines
  // that have to miss.
  for (let radius = -ARCH_FOOT_REACH; radius <= ARCH_FOOT_REACH; radius += 0.5) {
    _probe.set(sample.x + _outward.x * radius, 0, sample.z + _outward.z * radius);
    const toDoor = Math.hypot(_probe.x - door.x, _probe.z - door.z);
    if (toDoor < ARCH_DOORMAT_CLEARANCE) return 'layout';
    for (const plot of plots) {
      if (Math.hypot(_probe.x - plot.x, _probe.z - plot.z) < plot.boundingRadius + 1) return 'layout';
    }
    for (const item of keepOff) {
      if (Math.hypot(_probe.x - item.x, _probe.z - item.z) < item.radius) return item.owner ?? 'layout';
    }
  }
  return null;
}

/** The arch slides in steps this long... */
const ARCH_SLIDE_STEP = 0.75;
/** ...this many either side of the station's bearing. */
const ARCH_SLIDE_STEPS = 60;
/** How many stations the arch can be offered: the station's bearing and every step either side. */
export const ARCH_STATIONS = 1 + 2 * ARCH_SLIDE_STEPS;

/**
 * **The arch stands on one grid round the ring**: station `index` is
 * `index` steps of {@link ARCH_SLIDE_STEP} from the ring's zero, wrapped. One
 * grid for every search, so the answer about a station ({@link archBarsAt})
 * is the same whoever asks — the layout weighing a site, or the plan placing
 * the arch — and is worked out once. The station's own bearing is snapped to
 * it, at most half a step (0.375 m) along the ring.
 */
function archAtIndex(index: number): number {
  return wrapRing(index * ARCH_SLIDE_STEP);
}

/** The grid station nearest the station's bearing, for a plot at (x, z). */
function archIndexAtBearingOf(x: number, z: number): number {
  // A search, not a division: `s = -R * bearing` only held while the ring was
  // a circle. Valid because the boundary is star-shaped, so bearing is
  // monotone in arc length.
  return Math.round(wrapRing(RING_PATH.distanceAtBearing(Math.atan2(z, x))) / ARCH_SLIDE_STEP);
}

/** The stations the arch is offered, in order: the station's bearing, then a step either way, smallest first. */
function* archSearchOrder(atBooth: number): Generator<number> {
  yield atBooth;
  for (let step = 1; step <= ARCH_SLIDE_STEPS; step += 1) {
    for (const side of [1, -1] as const) yield atBooth + side * step;
  }
}

/** How far a duck bar's posts stay off the side of the station's platform, along the ring, metres. */
export const PLATFORM_BAR_CLEARANCE = 1.5;
/** How far past the arch the run with no bars in it must hold the platform, and how far before it: OPENING_RUN and CLOSING_RUN, less the platform's half-width and the clearance. */
export const PLATFORM_BAR_MARGIN = STATION_PLATFORM_WIDTH / 2 + PLATFORM_BAR_CLEARANCE;

/**
 * **Is the platform among the duck bars?** — `after` metres past the arch
 * round the ring, against the clear run either side of the arch (`hazards.ts`'s
 * OPENING_RUN after it, CLOSING_RUN before). The one owner, asked by the arch's
 * search and by the plan's `railRaceBars`.
 */
export function platformAmongBars(after: number): boolean {
  return after > OPENING_RUN - PLATFORM_BAR_MARGIN && after < RING_PATH.length - CLOSING_RUN + PLATFORM_BAR_MARGIN;
}

const barsAtStation = new Map<number, boolean>();
/** The shaping of the ground {@link barsAtStation} answers for. */
let barsAskedOn = -1;

/**
 * How much more squarely than she must her face meets the lens when the arch
 * is chosen: the paths are not laid yet, and their beds move the ground under
 * the ring by a little (park 5: 0.353 on the plots' pads, 0.345 on the finished ground).
 */
const FACE_TO_SPARE = 0.012;

/**
 * **Does the race's camera hold its picture all round the lap?** — the ride
 * framed, and her face turned to it, as the finished park is asked by the same
 * two measures. Where the lanes hump and swap goes round with the arch, and on
 * hilly ground one arch in four or so has a bend where the camera, drawn in
 * and up, loses her. Asked first, being ten times cheaper than the bars.
 */
function racePictureHolds(ring: RailRaceRoute): boolean {
  const rig = new RaceCamera(ring);
  if (measureRaceCamera(ring, rig).problems.length > 0) return false;
  return POSES.every(({ w, h }) => {
    const face = measureRiderFace(ring, rig, w, h, 1);
    return face.worstFacing > EYE_FACING_MIN + FACE_TO_SPARE && face.worstOnScreen > EYE_MARGIN_MIN;
  });
}

/**
 * **Does every duck bar have a legal slot, and the camera its picture, with the arch at grid station
 * `index`?** — `simulate.ts`'s `planRaceBars` on the two rings the plan would
 * build there, every lane rotation tried. Memoised until the ground is shaped
 * again: the bars are a function of where the arch stands on the ring, the ring
 * path and the ground, and each decision taken levels ground of its own. About 0.7 s a station, so it is asked only
 * of a station everything cheaper has passed, and never twice.
 */
function archBarsAt(index: number): boolean {
  if (barsAskedOn !== groundShaped()) {
    barsAtStation.clear();
    barsAskedOn = groundShaped();
  }
  const known = barsAtStation.get(index);
  if (known !== undefined) return known;
  const arch = { at: archAtIndex(index), decidedBy: [] };
  const raceRing = new RailRaceRoute(RIDE_SCALE, arch, null);
  let legal = racePictureHolds(raceRing);
  try {
    if (legal) planRaceBars({ raceRing, walkPastRing: new RailRaceRoute(1, arch, null) });
  } catch (error) {
    if (!(error instanceof DuckBarRefusal)) throw error;
    legal = false;
  }
  barsAtStation.set(index, legal);
  return legal;
}

/** The arch at grid station `index` keeps the platform (meeting the ring at `pierAt`) out of the duck bars, and leaves every bar a legal slot. */
function archStationServes(index: number, pierAt: number): boolean {
  return !platformAmongBars(wrapRing(pierAt - archAtIndex(index))) && archBarsAt(index);
}

/**
 * **Could a station on a plot at (x, z) have a Rail Race?** — its platform
 * meeting the track (`station.ts`'s pier), and some station the arch could be
 * offered from that bearing keeping the platform out of the duck bars and
 * leaving every bar a legal slot. Null if so, else why not. The park's layout
 * asks it of every candidate site (`procgen/world/parkLayout.ts`'s `validate`),
 * so a site no arch can serve is passed over there and then; asked only by the
 * plan's `railRaceBars`, after the whole layout and the rides were built, it
 * cost a restart. The arch's feet are kept off what is known by then — the
 * station's arrival and every plot placed so far, its own included, which is
 * what pushes the arch off the station's bearing — and not off what is not:
 * plots placed later, the Sky Cruiser, the railway. A station those refuse is
 * the arch search's next decision.
 */
export function railRaceSiteRefusal(
  x: number,
  z: number,
  /** Every plot placed so far, this station's own included. */
  plots: readonly ArchPlot[],
): string | null {
  const pier = railRaceStationSitePier(x, z);
  if (pier.refusal !== null) return pier.refusal;
  const door = railRaceStationArrival(railRaceStationPlacementAt(x, z));
  for (const index of archSearchOrder(archIndexAtBearingOf(x, z))) {
    if (archFeetRefusedBy(archAtIndex(index), door, plots, []) !== null) continue;
    if (archStationServes(index, pier.ringDistance)) return null;
  }
  return (
    `the Rail Race station at (${x.toFixed(1)}, ${z.toFixed(1)}) leaves no arch station within ` +
    `${ARCH_SLIDE_STEPS * ARCH_SLIDE_STEP} m that keeps its platform out of the duck bars and every bar a legal slot`
  );
}

/**
 * **Where the start/finish arch may stand: the `choice`-th clear station.**
 *
 * The arch goes at the station's bearing, so the rails a child can see from
 * the platform are the rails she is about to start on. She is carried onto
 * them by the iris wipe. Then {@link slideArchClear} slides it
 * off anything its feet must not come down on; choice 0 is that, the arch as it
 * always stood. **Choice `n` is the next clear station after choice `n - 1`**,
 * in the same order (smallest slide first, alternating sides) — the decision a
 * refusal of the arch's datum re-chooses (`planSolver.ts`'s `railRaceBars`: a
 * datum that leaves the duck bars nowhere to stand). `at` is null when there
 * are fewer clear stations than that.
 *
 * Pure in the ring path, so both rings share one answer: their arc length,
 * startDistance and undulation are the same by construction.
 */
export function archStation(
  /** Where the path arrives at the station, which the feet keep off. */
  door: { readonly x: number; readonly z: number },
  keepArchOff: readonly KeepOff[],
  choice: number,
): { readonly at: number | null; readonly decidedBy: readonly string[] } {
  // From the station's bearing: the platform at the top of its stairs is where
  // the ride starts and ends (Jim, 16 Dec 2026). The search below keeps the
  // feet off the station's arrival, and off the station's plot like any plot.
  const station = placedEntry(RAIL_RACE_STATION_PLOT_ID);
  const pierAt = railRaceStationSitePier(station.x, station.z).ringDistance;
  const found = slideArchClear(archIndexAtBearingOf(station.x, station.z), door, keepArchOff, choice, pierAt);
  return {
    at: found.at,
    decidedBy: ['layout', ...[...found.pushedBy].filter((owner) => owner !== 'layout')],
  };
}


/** {@link RailRaceRoute.wrap}, for the one ring path both rings share. */
function wrapRing(distance: number): number {
  const wrapped = distance % RING_PATH.length;
  return wrapped < 0 ? wrapped + RING_PATH.length : wrapped;
}

/**
 * How far the arch's feet reach from the ring's centre line.
 *
 * `archFeet` owns the exact radii; this is the generous bound the search needs,
 * kept here because importing `arch.ts` would close a cycle (it needs
 * `RailRaceRoute`). Over-stating the reach only makes the search more cautious.
 */
const ARCH_FOOT_REACH = 22;

/**
 * How much room the arch's feet keep from the station's arrival (it was the
 * booth's doormat; the measurement below is from then).
 *
 * 6 m, measured rather than chosen: a spur is ~2.4 m of paving, a leg needs
 * `WALKABLE_GAP`'s 1.24 m beside it, and the doormat has its own approach to
 * stand in. On seed 11 this leaves the nearest inner foot 4.2 m from the
 * nearest path where it used to be 1.14 m *inside* it; at 3.2 m it was still
 * 0.46 m inside, because the strip inward of the booth carries the exit's spur
 * as well as the booth's own.
 */
const ARCH_DOORMAT_CLEARANCE = 6;

/**
 * The Rail Race as *data*, solved at module load from the park layout alone —
 * the same inversion `train/plan.ts` and `coaster/plan.ts` make, and for the
 * same reason: `paths.ts` has to give this ride's exit a node in the walk
 * network before any scene object exists, so "where does the Rail Race let you
 * off" can never be a coordinate known only to the ride itself.
 */



/**
 * **The ride's exit: the lawn in front of the station's first flight.**
 *
 * There is no booth (Jim, 17 Dec 2026: *"just walking up the steps and onto
 * the platform should provide a 'ride it' option"*). She climbs to the
 * platform for the ride prompt and is set back down there after a race, so
 * the ride's one node in the walk network is where the stairs meet the ground
 * — `station.ts`'s `railRaceStationArrival`, measured off the drawing and
 * placed as the builder places it. The path that serves it is the way in and
 * the way out.
 *
 * Not searched: the station decides it. It is only refused — and the plan
 * re-chooses the layout that put the station there — when it is not ground a
 * child can be sent to: too near the park's edge, on the railway's corridor,
 * inside another plot's circle (the station's own plot excepted, which it
 * stands at by design), or somewhere `alsoRefuse` names.
 */
export function planExit(
  /**
   * Somewhere else the exit may not go, on top of the edge, the railway and
   * the plots — for a test to hold the refusal to account. The park passes
   * nothing.
   */
  alsoRefuse: (x: number, z: number) => boolean = () => false,
): { exitX: number; exitZ: number; railwayTookPart: boolean } | { refused: string; railwayTookPart: boolean } {
  const { x, z } = railRaceStationArrival();
  const at = `(${x.toFixed(1)}, ${z.toFixed(1)})`;
  if (PARK_BOUNDARY.distanceToEdge(x, z) < EXIT_INSIDE_EDGE) {
    return { refused: `rail race: the foot of the station's stairs at ${at} is within ${EXIT_INSIDE_EDGE} m of the park's edge`, railwayTookPart: false };
  }
  if (distanceToRailCorridor(x, z) < RAIL_CORRIDOR_CLEARANCE) {
    return { refused: `rail race: the foot of the station's stairs at ${at} is on the railway's corridor`, railwayTookPart: true };
  }
  if (alsoRefuse(x, z)) return { refused: `rail race: the foot of the station's stairs at ${at} is refused`, railwayTookPart: false };
  // 2.6 m clear of every other plot's circle: an exit inside a plot's INFLATED
  // circle is one `routeAround` cannot dodge on the way in (issue #241).
  for (const plot of PARK_LAYOUT.entries.values()) {
    if (plot.id === RAIL_RACE_STATION_PLOT_ID) continue;
    if (Math.hypot(x - plot.x, z - plot.z) < plot.boundingRadius + EXIT_PLOT_CLEARANCE) {
      return { refused: `rail race: the foot of the station's stairs at ${at} is inside '${plot.id}'`, railwayTookPart: false };
    }
  }
  return { exitX: x, exitZ: z, railwayTookPart: false };
}

/** How far an exit stands clear of every other plot's bounding circle (issue #241). */
const EXIT_PLOT_CLEARANCE = 2.6;

/** Why no Rail Race can be planned at an arch station, and which decisions to re-choose. */
export interface RailRaceUnplaceable {
  readonly unplaceable: string;
  /** The plan decisions that put what refused it there — a refusal's `consumed`. */
  readonly decidedBy: readonly string[];
  /** False when no later arch station can answer it (the exit, or the stations ran out). */
  readonly anotherStationMayHelp: boolean;
}

/**
 * **The Rail Race with its arch at clear station `archChoice`** — the plan's
 * `railRaceBars` builder (`planSolver.ts`) asks this for choice 0, 1, 2, … until
 * the duck bars fit. Returns the plan (both rings, built on the one station)
 * and the exit, or — when the ring has fewer clear stations than that — the
 * decisions that put the arch's candidates where they are, for a refusal.
 */
export function planRailRaceAt(archChoice: number): PlannedRailRace | RailRaceUnplaceable {
  // **The exit is solved BEFORE the rings, and that ordering is load-bearing.**
  // `slideArchClear` slides the finish arch off anything its feet must not come
  // down on, and the ride's own exit is one of those things — the paving is
  // obliged to reach it, so a foot on the exit is a foot on the exit's spur.
  // `planExit` never needed a ring: it asks the station, the boundary and the
  // railway corridor, all of which exist already. It simply used to run second.
  const exit = planExit();
  if ('refused' in exit) {
    return {
      unplaceable: exit.refused,
      decidedBy: ['layout', ...(exit.railwayTookPart ? ['train'] : [])],
      // The exit does not depend on the arch, so no other station can help.
      anotherStationMayHelp: false,
    };
  }
  const { exitX, exitZ, railwayTookPart } = exit;

  // Everything the arch's feet must miss that only this module can see. The
  // doormat and the plots are checked by the search itself; these two are
  // not, and leaving the cruiser out of the list is what turned seed 11 green
  // and seed 5 red on the first attempt — `startDistance` is the whole ride's
  // datum, so moving the arch moves the ride.
  const keepArchOff: KeepOff[] = [
    // The exit, plus the room a dismounting child needs around it.
    { x: exitX, z: exitZ, radius: 4, ...(railwayTookPart ? { owner: 'train' } : {}) },
  ];
  // The Sky Cruiser's loop, sampled. Its own low run is what the arch collided
  // with on seed 5; `RAIL_OVER_RAIL`-style air does not help here because an
  // arch foot is on the ground, so this is a plan-view keep-off like any other.
  const cruiser = COASTER_PLANS.cruiser.route;
  const cruiserStep = 2;
  for (let d = 0; d < cruiser.length; d += cruiserStep) {
    const point = cruiser.pointAt(d, new Vector3());
    keepArchOff.push({ x: point.x, z: point.z, radius: 5, owner: 'cruiser' });
  }

  const arch = archStation({ x: exitX, z: exitZ }, keepArchOff, archChoice);
  if (arch.at === null) {
    return {
      unplaceable:
        archChoice === 0
          ? 'rail race: no station on the whole ring leaves the finish arch\'s feet clear'
          : `rail race: no clear arch station leaves every duck bar a legal slot (${archChoice} tried)`,
      decidedBy: arch.decidedBy,
      anotherStationMayHelp: false,
    };
  }
  return railRacePlanFrom(exitX, exitZ, { at: arch.at, decidedBy: arch.decidedBy });
}

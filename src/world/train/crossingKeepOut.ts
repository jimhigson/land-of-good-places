import {
  CROSSING_STATION_CLEARANCE,
  CROSSING_STATION_STRUCTURE_CLEARANCE,
  SITE_HALF_WIDTH,
  STATION_GAP,
} from './clearance';
import { DECK_HALF_LENGTH } from './clearance';
import { SITE_RAMP_IDEAL } from './bridgeFit';

/**
 * **The loop's own chosen crossing, as ground a station may not stand on.**
 *
 * Issue #427 grows the railway from a pose where a bridge provably fits — rail
 * distance 0 — so that a park with no bridgeable crossing stops being something
 * the generator can produce. Two things can take that guarantee away again
 * afterwards, and both are about stations:
 *
 * - a station landing **on the crossing along the loop** (seed 2, measured at
 *   d = -2.0 m: the park came out with no bridge at all), and
 * - a station landing **near it in space** while a hundred metres away around
 *   the circuit, its canopy posts blocking the deck (seeds 2 and 15).
 *
 * `clearance.ts` owns the two distances. This module owns **the test**, and the
 * placer (`procgen/world/train/stations.ts`) asks it of every place a station
 * could stand: both when it picks the places and when a loop has just closed
 * and the question is whether it has any.
 *
 * There is no three.js here and no `TrainRoute`: the route arrives as a sampling
 * function.
 */

/** The least a caller has to say about a point. */
export interface FlatPoint {
  x: number;
  z: number;
}

/**
 * The strip of ground the chosen crossing's bridge will occupy: its centre, the
 * axis its deck and ramps run along, and how far along that axis they reach.
 *
 * The axis is square to the track, because `crossingPoses.ts` builds the start
 * pose that way; the reach is the deck's own half-length plus the longest ramp
 * the planner ever probes, because `crossingPlanSolve.ts` asks its station test
 * about **every** probe point out to there, not only about the deck.
 */
export interface CrossingCorridor {
  readonly centreX: number;
  readonly centreZ: number;
  readonly axisX: number;
  readonly axisZ: number;
  readonly halfLength: number;
  /**
   * Half the corridor's **width**, across the crossing axis — which is to say,
   * along the track.
   *
   * **A rectangle, not a line, and that distinction was measured.** The first
   * version of this module treated the crossing as its centre axis alone and
   * asked point-to-*segment* distance. `crossingPlanSolve.ts`'s
   * `nearStationStructure` is asked about every probe point, and the probe
   * spreads its samples across the full corridor width (`bridgeFit.ts`'s
   * `ACROSS_SAMPLES`, at ±`halfWidth`) — so a station standing a clear 8 m from
   * the axis can be well inside 8 m of a sample at the corridor's edge. On seed
   * 15 that is exactly what happened: this module reported both stations clear
   * while the planner reported **4 of 15 deck samples station-blocked**, and
   * the two disagreed by precisely this half-width.
   *
   * {@link SITE_HALF_WIDTH} because that is the widest the planner ever probes,
   * and a keep-out that only covered the narrow deck would leave the wide one
   * blocked.
   */
  readonly halfWidth: number;
}

/** The corridor about the loop's own chosen crossing, at rail distance 0. */
export function chosenCrossingCorridor(centre: FlatPoint, tangent: FlatPoint): CrossingCorridor {
  return {
    centreX: centre.x,
    centreZ: centre.z,
    axisX: tangent.z,
    axisZ: -tangent.x,
    halfLength: DECK_HALF_LENGTH + SITE_RAMP_IDEAL,
    halfWidth: SITE_HALF_WIDTH,
  };
}

/**
 * How a station at `stationDistance` conflicts with the chosen crossing — as
 * two separate answers, because they are two separate rules (one measured along
 * the loop, one across the park) and the placer scores them separately.
 */
export interface CrossingConflict {
  /** Within {@link CROSSING_STATION_CLEARANCE} of the crossing along the loop. */
  readonly alongLoop: boolean;
  /** Platform window within reach of the crossing's corridor, in space. */
  readonly inSpace: boolean;
}

/**
 * Does a station platform centred at `stationDistance` stand on the loop's own
 * chosen crossing?
 *
 * `flatPointAt` is asked only for distances already folded into `[0, length)`.
 */
export function stationCrossingConflict(
  stationDistance: number,
  routeLength: number,
  corridor: CrossingCorridor,
  flatPointAt: (distance: number) => FlatPoint,
): CrossingConflict {
  const wrap = (distance: number): number => {
    const wrapped = distance % routeLength;
    return wrapped < 0 ? wrapped + routeLength : wrapped;
  };

  const half = routeLength / 2;
  const alongLoop =
    Math.abs(wrap(stationDistance + half) - half) < CROSSING_STATION_CLEARANCE;

  let inSpace = false;
  for (let w = -STATION_GAP; w <= STATION_GAP && !inSpace; w += 2) {
    const window = flatPointAt(wrap(stationDistance + w));
    const dx = window.x - corridor.centreX;
    const dz = window.z - corridor.centreZ;
    // Nearest point of the corridor *rectangle*: clamp in both of its own axes
    // and measure to that, rather than to the centre line. See `halfWidth`.
    const along = dx * corridor.axisX + dz * corridor.axisZ;
    const across = dx * -corridor.axisZ + dz * corridor.axisX;
    const overAlong = Math.max(0, Math.abs(along) - corridor.halfLength);
    const overAcross = Math.max(0, Math.abs(across) - corridor.halfWidth);
    if (Math.hypot(overAlong, overAcross) < CROSSING_STATION_STRUCTURE_CLEARANCE) {
      inSpace = true;
    }
  }

  return { alongLoop, inSpace };
}

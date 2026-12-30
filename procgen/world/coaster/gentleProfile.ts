import type { CatmullRomCurve3 } from 'three';
import { Vector3 } from 'three';
import { TAU, type Rng } from '../../../src/core/mathUtils';
import { WINDOW_TRACK_Y, castleDeckClearanceAt } from '../../../src/world/building/cruiserWindow';
import { CRUISE_FLOOR, STATION_FLAT, STATION_HEIGHT, WINDOW_FLAT, coasterCurve, outsideSpan } from '../../../src/world/coaster/route';
import { GROUND_SPHERE_RADIUS } from '../../../src/world/parkSize';
import type { SolvedRailRoute } from '../../../src/world/rail/generate';
import type { Vec2 } from '../../../src/world/rail/segments';
import { groundRadiusAt, terrainHeight } from '../../../src/world/terrain';
import { gentleLine, gentleRise } from './gentleLine';

/**
 * **The Skyride's heights over one route**: level at the station and through the
 * castle's windows, over {@link CRUISE_FLOOR} between them as soon as a gentle
 * climb can be, and drawn towards long soft waves ({@link GentleProfile.float}) so that she
 * floats up and down over the park. Build-time only.
 */
export class GentleProfile {
  readonly controls: number;
  private readonly spacing: number;
  private readonly station: number;
  private readonly spots: Vec2[] = [];
  private readonly ground: Float64Array;
  private readonly floor: Float64Array;
  private readonly pinned: Float64Array;

  constructor(
    plan: SolvedRailRoute,
    station: number,
    castle: { readonly from: number; readonly to: number } | null,
    /** Another height the line must keep over at a place, from the planet's surface without its hills. */
    over?: (x: number, z: number) => number,
  ) {
    const n = Math.max(24, Math.round(plan.length / CONTROL_SPACING));
    this.station = station;
    this.controls = n;
    this.spacing = plan.length / n;
    this.ground = new Float64Array(n);
    this.floor = new Float64Array(n);
    this.pinned = new Float64Array(n).fill(NaN);
    const along = (i: number): number => i * this.spacing;
    const probe: Vec2 = { x: 0, z: 0 };
    const levelAt = (s: number): number => {
      plan.pointAt(s, probe);
      return groundRadiusAt(probe.x, probe.z) - GROUND_SPHERE_RADIUS;
    };
    const stationLevel = levelAt(station) + STATION_HEIGHT;
    let windowLevel = 0;
    if (castle) {
      plan.pointAt((castle.from + castle.to) / 2, probe);
      const { x, z } = probe;
      windowLevel = groundRadiusAt(x, z) - GROUND_SPHERE_RADIUS + castleDeckClearanceAt(WINDOW_TRACK_Y, x, z);
    }
    for (let i = 0; i < n; i += 1) {
      const s = along(i);
      this.ground[i] = levelAt(s);
      this.spots.push({ x: probe.x, z: probe.z });
      const toStation = Math.min(Math.abs(s - station), plan.length - Math.abs(s - station));
      const toCastle = castle ? outsideSpan(castle, s, plan.length) : Infinity;
      if (toCastle < WINDOW_FLAT) this.pinned[i] = windowLevel;
      else if (toStation < STATION_FLAT) this.pinned[i] = stationLevel;
      // The highest ground about this point, so that the track between two points is over it too.
      let highest = this.ground[i]!;
      let least = over?.(probe.x, probe.z) ?? -Infinity;
      for (const aside of [-0.75, -0.5, -0.25, 0.25, 0.5, 0.75]) {
        highest = Math.max(highest, levelAt((s + aside * this.spacing + plan.length) % plan.length));
        if (over) least = Math.max(least, over(probe.x, probe.z));
      }
      // Low beside the station and the castle's windows, which are lower than
      // the floor: over it as soon as a gentle climb can be, and never lower
      // than the ride may fly outside its station's ramps.
      const cruise = Math.min(
        highest + CRUISE_FLOOR,
        stationLevel + gentleRise(toStation - STATION_FLAT),
        castle ? windowLevel + gentleRise(toCastle - WINDOW_FLAT) : Infinity,
      );
      const low = toStation < STATION_RAMPS ? -Infinity : highest + LOWEST_CRUISE;
      this.floor[i] = Math.max(cruise, low, least);
    }
  }

  /**
   * Long soft waves over the floor, to draw the line towards: between one level
   * stretch and the next, as many crests as give each about {@link WAVE} metres,
   * each its own height by chance.
   */
  private waves(rng: Rng, share: number): Float64Array {
    const n = this.controls;
    const wanted = Float64Array.from(this.floor);
    const free = (i: number): boolean => Number.isNaN(this.pinned[((i % n) + n) % n]!);
    let first = 0;
    while (first < n && free(first)) first += 1;
    for (let i = first; i < first + n; ) {
      let end = i;
      while (free(end) && end < first + n) end += 1;
      const stretch = end - i;
      const crests = Math.round((stretch * this.spacing) / WAVE);
      if (crests > 0) {
        const heights = Array.from({ length: crests }, () => share * rng.range(CREST_LEAST, CREST_MOST));
        for (let k = i; k < end; k += 1) {
          const t = ((k - i + 0.5) / stretch) * crests;
          const lift = (heights[Math.floor(t)]! * (1 - Math.cos(t * TAU))) / 2;
          wanted[k % n] = this.floor[k % n]! + DIP_AIR + lift;
        }
      }
      i = Math.max(end, i + 1);
    }
    return wanted;
  }

  /**
   * The line drawn towards waves, as high ones as stay gentle: lower ones are
   * tried where they do not, down to {@link LOWEST_SHARE} of their height. Null
   * where even those cannot be had, as a flat line is no ride.
   */
  float(rng: Rng): Float64Array | null {
    for (let share = 1; share >= LOWEST_SHARE; share -= 0.1) {
      const line = this.fit(this.waves(rng, share));
      if (line) return line;
    }
    return null;
  }

  /** The line's heights from the planet's surface without its hills, or null where no gentle one can be. */
  fit(wanted: Float64Array = this.floor): Float64Array | null {
    return gentleLine({
      spacing: this.spacing,
      floor: this.floor,
      pinned: this.pinned,
      wanted,
      ground: this.ground,
      station: this.station,
    });
  }

  /** The track through those heights: each stands as far over the ground under it as the line does. */
  curve(heights: Float64Array): CatmullRomCurve3 {
    return coasterCurve(
      this.spots.map(({ x, z }, i) => new Vector3(x, terrainHeight(x, z) + heights[i]! - this.ground[i]!, z)),
    );
  }
}

/**
 * One point of the line about this often, metres. Two rather than three: closer
 * points mean the curve through them keeps the route's bends, which took the
 * worst loss of a turn's radius from 1.38 m to 0.46 m. The rest of that margin
 * is the route's own (`PLAN_TURN_RADIUS`, `route.ts`).
 */
const CONTROL_SPACING = 2;
/** Metres of track a wave takes, crest to crest. */
const WAVE = 72;
/** How far a crest stands over the dips beside it, metres, before the line is made smooth. */
const CREST_LEAST = 2.6;
const CREST_MOST = 3.8;
/** The least of a wave's height that is still a rise and fall. */
const LOWEST_SHARE = 0.5;
/** Air left over the floor in the dips, metres. */
const DIP_AIR = 0.3;
/** What the ride's own check asks outside {@link STATION_RAMPS} (`checkCoasterClearances`), and a little. */
const LOWEST_CRUISE = CRUISE_FLOOR - 1.2 + 0.1;
/** Either side of the stop, metres: the stretch that may be lower. */
const STATION_RAMPS = 38;

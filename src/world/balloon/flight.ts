import { CatmullRomCurve3, Vector3 } from 'three';
import { clamp01, smoothstep } from '../../core/mathUtils';
import { edgeRadiusAt, PARK_BOUNDARY } from '../boundary';
import { groundRadiusAt, liftFromGround } from '../terrain';

/**
 * **The balloon's flight** — Jim, 19 Dec 2026: *"ride at a low altitude around
 * the park, giving views of the park all over, and passing somewhat over the
 * park bounds"*.
 *
 * In plan, a closed loop that starts and ends over the launch deck and swings
 * three times out past the park's wall and three times back in towards the
 * middle, so every part of the park passes under or beside the basket. It is
 * a smooth curve through six points — out on the bulges, in near the middle —
 * so its turns happen out past the wall, slow and wide, rather than as kinks
 * over the park.
 *
 * In height, it climbs to {@link CRUISE_HEIGHT} over the ground wherever that is
 * clear, and goes up over anything taller — measured off the park as built
 * ({@link ObstacleTops}), never from a list of what the park is supposed to
 * contain — keeping {@link CLEARANCE} between the bottom of the basket and the
 * top of anything within {@link SWEEP_RADIUS} of it (the envelope's width and
 * a margin). Climbs and descents are held to {@link GRADE}, so it rises in good
 * time before a tower rather than leaping over it.
 *
 * Up is the planet's up (`world/terrain.ts`): every height here is along it.
 */

/**
 * Height of the basket's bottom over the ground on open stretches, metres: high
 * over the park — Jim, 25 Dec 2026: *"Make the hot air baloon go higher so that
 * the falling lasts longer"*. It was 14.
 */
export const CRUISE_HEIGHT = 36;
/** How high it goes straight up off the deck, metres, before it sets off, still climbing: over the trees. */
export const SETS_OFF_AT = 14;
/** How steadily it climbs from there to its cruise, and comes down from it at the end, metres up per metre along. */
const CLIMB = 0.32;
/** The least air between the basket's bottom and anything under or beside it, metres. */
export const CLEARANCE = 4;
/** How wide a band either side of the line is kept clear, metres: the envelope's radius and a margin. */
export const SWEEP_RADIUS = 7.5;
/** The steepest it climbs or comes down, metres up per metre along. */
const GRADE = 0.45;
/** How far out past the park's wall the loop swings, metres — "somewhat over the park bounds". */
export const OUT_PAST_THE_WALL = 9;
/** How far in towards the middle the loop comes, as a share of the park's radius on that bearing. */
const IN_TOWARDS_THE_MIDDLE = 0.42;
/** Bearings of the loop's points from the deck's own, degrees: out, in, out, in, out — and home. */
const OUT_BEARINGS = [50, 170, 290] as const;
const IN_BEARINGS = [110, 230] as const;
/** Spacing of the measured samples along the loop, metres. */
const STEP = 2;
/** Its pace along the loop, metres a second: a gentle drift. */
export const CRUISE_SPEED = 6;
/** Seconds it takes to get up to that pace, and to slow from it. */
const EASE_SECONDS = 4;
/** Its rate going straight up off the deck and straight down onto it, metres a second. */
const LIFT_SPEED = 1.7;
/** The shortest a straight rise or descent lasts, seconds. */
const LIFT_LEAST_SECONDS = 6;

/**
 * **The highest thing near a point, as built**: the top of the tallest thing
 * within `radius` of `(x, z)`, as its radius from the planet's centre
 * (`planetRadiusAt`), or `-Infinity` where there is nothing but ground. The
 * flight's one question about the park; compared only with another radius
 * (`groundRadiusAt`), never with a world `y`.
 */
export interface ObstacleTops {
  topNear(x: number, z: number, radius: number): number;
  /**
   * The same, for a body coming down through the air rather than a balloon
   * flying along it: what she would come down on or into. Leaves out the one
   * solid nobody can see — the park edge's leash (`parkEdgeLeash.ts`), a wall
   * 30 m tall that keeps feet in the park and that a parachute floating in
   * over the wall is not standing on (`parachute.ts`).
   */
  topUnder(x: number, z: number, radius: number): number;
}

/** Where the balloon is at a moment of its flight. */
export interface FlightPose {
  /** The basket's bottom, world metres. */
  readonly at: Vector3;
  /** Which way it drifts, radians as `Player.facing`; NaN while it goes straight up or down. */
  heading: number;
  /** Is the burner lit — going up, or keeping up. */
  burning: boolean;
}

/** One measured sample of the loop. */
interface Sample {
  readonly x: number;
  readonly z: number;
  /** The basket's height over the ground here, metres along up. */
  height: number;
  readonly heading: number;
}

/**
 * A planned flight from the deck round the park and back down onto it: up
 * ({@link riseSeconds}), round ({@link loopSeconds}), down
 * ({@link descendSeconds}). {@link poseAt} says where the basket is.
 */
export class BalloonFlight {
  readonly riseSeconds: number;
  readonly loopSeconds: number;
  readonly descendSeconds: number;
  /** The loop's length in plan, metres. */
  readonly length: number;
  /** The highest the basket goes over the ground, metres — for instruments. */
  readonly highest: number;
  private readonly samples: Sample[];
  private readonly deckX: number;
  private readonly deckZ: number;
  private readonly deckHeight: number;
  private readonly pose: FlightPose = { at: new Vector3(), heading: Number.NaN, burning: false };

  /**
   * @param deckX, deckZ — the deck's middle, where it lifts off and lands.
   * @param deckHeight — the deck's top over the ground there, metres: where the basket stands.
   */
  constructor(deckX: number, deckZ: number, deckHeight: number, obstacles: ObstacleTops) {
    this.deckX = deckX;
    this.deckZ = deckZ;
    this.deckHeight = deckHeight;
    const curve = loopThrough(deckX, deckZ);
    const length = curve.getLength();
    const count = Math.max(8, Math.ceil(length / STEP));
    this.length = length;
    const point = new Vector3();
    const ahead = new Vector3();
    const samples: Sample[] = [];
    for (let i = 0; i <= count; i += 1) {
      const u = i / count;
      curve.getPointAt(u, point);
      curve.getTangentAt(Math.min(u, 1 - 1e-6), ahead);
      samples.push({ x: point.x, z: point.z, height: 0, heading: Math.atan2(ahead.x, ahead.z) });
    }
    const step = length / count;
    // How high it must be at each sample: over the cruise height (climbing to it
    // as it goes, so there is the park to see on the way up), and over
    // everything near enough to touch it with the clearance kept.
    const need = samples.map((sample, i) => {
      const top = obstacles.topNear(sample.x, sample.z, SWEEP_RADIUS);
      const over = Number.isFinite(top) ? top - groundRadiusAt(sample.x, sample.z) + CLEARANCE : 0;
      const fromTheDeck = Math.min(i, count - i) * step;
      return Math.max(Math.min(CRUISE_HEIGHT, SETS_OFF_AT + fromTheDeck * CLIMB), over);
    });
    // Held to the grade both ways: the least profile over every need that
    // never climbs or falls faster than GRADE.
    const height = need.slice();
    for (let i = 1; i < height.length; i += 1) height[i] = Math.max(height[i]!, height[i - 1]! - GRADE * step);
    for (let i = height.length - 2; i >= 0; i -= 1) height[i] = Math.max(height[i]!, height[i + 1]! - GRADE * step);
    // Softened, so the bends between climbing and level are gentle, and never under what was needed.
    const reach = Math.max(1, Math.round(12 / step));
    let highest = 0;
    for (let i = 0; i < samples.length; i += 1) {
      let sum = 0;
      let n = 0;
      for (let k = -reach; k <= reach; k += 1) {
        const j = Math.min(samples.length - 1, Math.max(0, i + k));
        sum += height[j]!;
        n += 1;
      }
      samples[i]!.height = Math.max(sum / n, need[i]!);
      highest = Math.max(highest, samples[i]!.height);
    }
    this.samples = samples;
    this.highest = highest;
    this.riseSeconds = Math.max(LIFT_LEAST_SECONDS, samples[0]!.height / LIFT_SPEED);
    this.descendSeconds = Math.max(LIFT_LEAST_SECONDS, samples[samples.length - 1]!.height / LIFT_SPEED);
    this.loopSeconds = length / CRUISE_SPEED + EASE_SECONDS;
  }

  /** The whole flight, lift-off to touch-down, seconds. */
  get seconds(): number {
    return this.riseSeconds + this.loopSeconds + this.descendSeconds;
  }

  /** Every measured sample's plan position and height — for instruments. */
  forEachSample(each: (x: number, z: number, height: number) => void): void {
    for (const sample of this.samples) each(sample.x, sample.z, sample.height);
  }

  /** Where the basket is `t` seconds after lift-off. */
  poseAt(t: number): FlightPose {
    const pose = this.pose;
    const first = this.samples[0]!;
    const last = this.samples[this.samples.length - 1]!;
    if (t <= this.riseSeconds) {
      const k = smoothstep(0, 1, clamp01(t / this.riseSeconds));
      // Straight up off the deck: from the deck's top to the loop's first height.
      liftFromGround(this.deckX, this.deckZ, this.deckHeight + k * (first.height - this.deckHeight), pose.at);
      pose.heading = Number.NaN;
      pose.burning = true;
      return pose;
    }
    const inLoop = t - this.riseSeconds;
    if (inLoop < this.loopSeconds) {
      const along = this.distanceAt(inLoop);
      const f = clamp01(along / this.length) * (this.samples.length - 1);
      const i = Math.min(this.samples.length - 2, Math.floor(f));
      const u = f - i;
      const a = this.samples[i]!;
      const b = this.samples[i + 1]!;
      const x = a.x + (b.x - a.x) * u;
      const z = a.z + (b.z - a.z) * u;
      const height = a.height + (b.height - a.height) * u;
      liftFromGround(x, z, height, pose.at);
      pose.heading = a.heading + angleBetween(a.heading, b.heading) * u;
      // Lit on the climbs, and in little bursts on the level to keep her up.
      pose.burning = b.height > a.height + 0.05 || inLoop % 7 < 1.1;
      return pose;
    }
    const down = clamp01((inLoop - this.loopSeconds) / this.descendSeconds);
    const k = smoothstep(0, 1, down);
    liftFromGround(this.deckX, this.deckZ, last.height + k * (this.deckHeight - last.height), pose.at);
    pose.heading = Number.NaN;
    pose.burning = down < 0.15;
    return pose;
  }

  /** Metres along the loop `t` seconds into it: easing up to {@link CRUISE_SPEED}, along at it, easing down. */
  private distanceAt(t: number): number {
    const v = CRUISE_SPEED;
    const ease = EASE_SECONDS;
    const total = this.loopSeconds;
    if (t <= ease) return (v * t * t) / (2 * ease);
    if (t >= total - ease) {
      const left = total - t;
      return this.length - (v * left * left) / (2 * ease);
    }
    return (v * ease) / 2 + v * (t - ease);
  }
}

/** The signed turn from `a` to `b`, radians, the short way round. */
function angleBetween(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/**
 * The loop in plan: from the deck, out past the wall, in towards the middle,
 * out, in, out, and home — a closed, smooth curve through them all.
 */
function loopThrough(deckX: number, deckZ: number): CatmullRomCurve3 {
  const bearing = Math.atan2(deckX, deckZ);
  const at = (degrees: number, out: boolean): Vector3 => {
    const b = bearing + (degrees * Math.PI) / 180;
    const edge = edgeRadiusAt(PARK_BOUNDARY, polarAngle(b));
    const r = out ? edge + OUT_PAST_THE_WALL : edge * IN_TOWARDS_THE_MIDDLE;
    return new Vector3(Math.sin(b) * r, 0, Math.cos(b) * r);
  };
  const points = [
    new Vector3(deckX, 0, deckZ),
    at(OUT_BEARINGS[0], true),
    at(IN_BEARINGS[0], false),
    at(OUT_BEARINGS[1], true),
    at(IN_BEARINGS[1], false),
    at(OUT_BEARINGS[2], true),
  ];
  return new CatmullRomCurve3(points, true, 'centripetal');
}

/**
 * `edgeRadiusAt` takes the outline's own bearing — the angle of `(cos, sin)`
 * round it, `atan2(z, x)` — where this file counts bearings as the game's
 * heading does, `atan2(x, z)`. The one conversion between the two.
 */
function polarAngle(heading: number): number {
  return Math.atan2(Math.cos(heading), Math.sin(heading));
}

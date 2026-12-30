import { Vector3 } from 'three';
import { clamp, smoothstep } from '../../core/mathUtils';
import { knightsStand } from '../building/castleShow/frontRow';
import { castlePass } from '../building/castleShow/pass';
import { CASTLE_INNER_X } from '../building/cruiserWindow';
import { worldToCastle } from '../building/layout';
import { drawnOnSphere } from '../rail/sweptRail';
import type { CoasterRoute } from './route';

/**
 * **How the cars go through the castle: a pause at each knight in turn.**
 *
 * Jim, 30 December 2026: *"it needs to go through slower, like pausing at one
 * knight, then the next, and they wave when paused on, not all the time"*.
 *
 * All of the ride's speed in and about the hall is here, and it follows the hall
 * and its knights wherever a park puts them. A car glides in from its own
 * speed to the first knight, stands, glides to the next, and from the last
 * away to its own speed again: every glide one smooth curve that starts and ends
 * with no push at all. After the first pause it is a timetable, so a slow frame,
 * a skipped clock or the pause menu cannot carry a car past a knight.
 *
 * **One train at a time.** Until the one before it leaves the last knight, a
 * train waits {@link EASE} metres short of the castle, its doors shut: never in a
 * doorway, and never behind a train that is standing still in there.
 */

/** How long a car stands at each knight, seconds: with the last of its slowing and the first of its going on, some two and a half that look like standing. */
export const PAUSE_SECONDS = 1.7;
/** How far before the castle a car starts to slow, metres. */
export const EASE = 18;
/** How far after it is back to its own speed. */
export const AWAY = 12;
/** It starts to slow for a train still in there as far before that as brings it to a stand at about this, m/s². */
const WAITS_AT = 1;
/** The hardest a car is pushed on the way, m/s². */
const PUSH = 2.4;
/** It takes at least this long from one knight to the next, seconds: her view turns from one to the other. */
const BETWEEN = 2.7;
/** The fastest it goes on a glide, if it did not come or leave faster, m/s. */
const FASTEST = 7;
/** Nearest and furthest she stands from a knight, metres from her eye. */
const NEAREST = 3.7;
const FURTHEST = 6.5;

/** Half a knight's width with his arm up, metres, and what is left beside him in the picture, radians. */
const KNIGHT_HALF = 0.78;
const BESIDE_HIM = 0.06;
/** The most her view turns to a knight, radians: she stands no nearer one than has him whole in an upright phone's picture with it. */
const TURNS_TO = (14 * Math.PI) / 180;
/** …and the most where the track bends so much in there that no place has him whole with less. */
const TURNS_AT_MOST = (23 * Math.PI) / 180;
/** The quickest it turns from one to the next, radians a second. */
const TURNS_BY = (27 * Math.PI) / 180;
/** Half of what an upright phone shows from side to side on a ride, radians: 390 by 844, 96 degrees up and down (`fitCameraToViewport`). */
const HALF_A_PHONE = Math.atan(Math.tan((48 * Math.PI) / 180) * (390 / 844));

/** Where a train stands for a knight. */
export interface KnightStop {
  /** Along the route, the front car's middle. */
  readonly at: number;
  /** Which way he is from her eye there, off the way she faces: radians, to her right above 0. */
  readonly bearing: number;
  /** How far from her eye, metres. */
  readonly away: number;
}

/** What this moves: a train on the loop. */
export interface HallCar {
  distance: number;
  speed: number;
  /** Its way to where it waits its turn, while it does. */
  wait: HallWait | null;
  hall: HallPass | null;
}
/** A car's way through: its own glide to the first knight, then the timetable. */
export interface HallPass {
  readonly from: number;
  readonly glide: Glide;
  t: number;
}

/** To a stand short of the castle: `from` and `to` in metres past the wait's end. */
export interface HallWait {
  readonly from: number;
  readonly to: number;
  readonly glide: Glide;
  t: number;
}

/** One smooth way from here to there: a place, a speed and a push at either end. */
interface Glide {
  readonly long: number;
  readonly takes: number;
  readonly c: readonly number[];
}

const placeIn = ({ c }: Glide, t: number): number => t * (c[1]! + t * (c[2]! + t * (c[3]! + t * (c[4]! + t * c[5]!))));
const speedIn = ({ c }: Glide, t: number): number => c[1]! + t * (2 * c[2]! + t * (3 * c[3]! + t * (4 * c[4]! + t * 5 * c[5]!)));
const pushIn = ({ c }: Glide, t: number): number => 2 * c[2]! + t * (6 * c[3]! + t * (12 * c[4]! + t * 20 * c[5]!));

/** `long` metres from speed `v0`, changing by `a0`, to `v1` and `a1`: the quickest of `soonest` seconds or more that is no harder than {@link PUSH} and never goes back. */
function glideOver(long: number, v0: number, a0: number, v1: number, a1: number, soonest = 0.8): Glide {
  const top = Math.max(FASTEST, v0, v1) + 0.1;
  let best: Glide | null = null;
  let least = Infinity;
  for (let T = soonest; T < 24; T += 0.1) {
    const x = long - v0 * T - (a0 * T * T) / 2;
    const v = (v1 - v0 - a0 * T) * T;
    const a = (a1 - a0) * T * T;
    const c = [0, v0, a0 / 2, (10 * x - 4 * v + a / 2) / Math.pow(T, 3), (-15 * x + 7 * v - a) / Math.pow(T, 4), (6 * x - 3 * v + a / 2) / Math.pow(T, 5)];
    const glide = { long, takes: T, c };
    let hardest = 0;
    let good = true;
    for (let k = 0; k <= 40; k += 1) {
      const t = (k / 40) * T;
      const speed = speedIn(glide, t);
      if (speed < -1e-3 || speed > top) good = false;
      hardest = Math.max(hardest, Math.abs(pushIn(glide, t)));
    }
    if (!good) hardest += 100;
    if (hardest < least) (best = glide), (least = hardest);
    if (hardest <= PUSH) return glide;
  }
  return best!;
}

interface Leg {
  readonly begins: number;
  readonly takes: number;
  /** Metres past where cars wait. */
  readonly from: number;
  /** Null: it stands. */
  readonly glide: Glide | null;
}

export class HallRun {
  readonly stops: readonly KnightStop[];
  /** How long a train has the hall to itself, seconds, from its own speed: the soonest one after another. */
  readonly block: number;
  /** How long it takes a train from where it starts to slow to where it is its own again, seconds. */
  readonly seconds: number;
  /** Along the route, where a car waits its turn. */
  private readonly waitAt: number;
  private readonly waitsOver: number;
  /** From there to where it is on its own again, metres; and to the first and the last knight. */
  private readonly long: number;
  private readonly first: number;
  private readonly last: number;
  /** From the first knight on. */
  private readonly timetable: readonly Leg[];
  private readonly leavesLast: number;
  private readonly route: CoasterRoute;
  private readonly ownSpeed: (distance: number) => number;
  private readonly spacing: number;

  /**
   * Null where there is no hall to go through. `ownSpeed`: how fast a car goes there by itself; `eyeAhead`: her
   * eye's place before the front car's middle; `spacing`: the nearest two trains stand; `station`: where they stop, and `slows` how far before it they start to.
   */
  static of(route: CoasterRoute, how: { ownSpeed(distance: number): number; eyeAhead: number; spacing: number; station: number; slows: number }): HallRun | null {
    const span = route.castleSpan;
    const stops = span ? knightStops(route, how.eyeAhead) : [];
    return span && stops.length > 0 ? new HallRun(route, span, stops, how) : null;
  }

  private constructor(route: CoasterRoute, span: { readonly from: number; readonly to: number }, stops: readonly KnightStop[], how: { ownSpeed(distance: number): number; spacing: number; station: number; slows: number }) {
    this.route = route;
    this.stops = stops;
    this.ownSpeed = how.ownSpeed;
    this.spacing = how.spacing;
    // As much room as there is between the station and the castle, where that is little.
    const before = route.wrap(span.from - how.station) - how.spacing;
    const after = route.wrap(how.station - span.to) - how.slows;
    const ease = clamp(before * 0.45, 2, EASE);
    this.waitAt = route.wrap(span.from - ease);
    this.waitsOver = clamp(before * 0.45, 2, SHORT + (this.ownSpeed(this.waitAt) ** 2) / (2 * WAITS_AT));
    this.long = route.wrap(span.to - this.waitAt) + clamp(after, 2, AWAY);
    this.first = route.wrap(stops[0]!.at - this.waitAt);
    this.last = route.wrap(stops.at(-1)!.at - this.waitAt);
    const legs: Leg[] = [];
    let begins = 0;
    const then = (from: number, glide: Glide | null): void => {
      const takes = glide?.takes ?? PAUSE_SECONDS;
      legs.push({ begins, takes, from, glide });
      begins += takes;
    };
    stops.forEach((stop, i) => {
      const { at } = stop;
      const from = route.wrap(at - this.waitAt);
      then(from, null);
      const next = stops[i + 1];
      if (!next) return;
      const long = route.wrap(next.at - at);
      const swing = Math.abs(turnTo(next, HALF_A_PHONE) - turnTo(stop, HALF_A_PHONE)) / (long - TURNS_FROM - TURNED_BY);
      // A glide's quickest is 15/8 of its middling speed.
      then(from, glideOver(long, 0, 0, 0, 0, Math.max(BETWEEN, (swing * long * 15) / 8 / TURNS_BY)));
    });
    this.leavesLast = begins;
    const out = this.waitAt + this.long;
    then(this.last, glideOver(this.long - this.last, 0, 0, this.ownSpeed(out), this.ownPush(out)));
    this.timetable = legs;
    const inwards = glideOver(this.first, this.ownSpeed(this.waitAt), this.ownPush(this.waitAt), 0, 0).takes;
    // From where it would start to slow for the one before it: one that never has to is never slowed.
    let over = 0;
    for (let d = 0.5; d < this.waitsOver; d += 1) over += 1 / this.ownSpeed(this.waitAt - d);
    this.block = over + inwards + this.leavesLast;
    this.seconds = inwards + begins;
  }

  /** Whether `distance` is where {@link seconds} counts. */
  covers(distance: number): boolean {
    return this.route.wrap(distance - this.waitAt) < this.long;
  }

  /**
   * How far `car` goes in `dt` seconds, its speed set to match; null where it runs at its own.
   * `cars`: every train on the loop.
   */
  step(car: HallCar, cars: readonly HallCar[], dt: number): number | null {
    const at = this.past(car.distance);
    if (at >= this.long) {
      car.hall = car.wait = null;
      return null;
    }
    if (!car.hall) {
      const own = this.ownSpeed(car.distance);
      const stand = at < 0 ? this.waitsAt(car, at, cars) : null;
      if (stand !== null) {
        if (car.wait?.to !== stand) {
          const { speed, push } = car.wait ? this.waiting(car.wait) : { speed: Math.min(own, car.speed), push: 0 };
          car.wait = { to: stand, from: at, glide: stand - at < 0.05 ? STANDS : glideOver(stand - at, speed, push, 0, 0), t: 0 };
        }
        car.wait.t += dt;
        const { place, speed } = this.waiting(car.wait);
        car.speed = speed;
        return Math.max(0, place - at);
      }
      // Its own way, as long as nothing made it wait: only a car that did sets off from here.
      if (at < 0 && !car.wait) return null;
      if (at >= this.first) car.hall = { from: this.first, glide: STANDS, t: this.whenAt(at) };
      else {
        const long = this.first - at;
        const now = car.wait ? this.waiting(car.wait) : { speed: Math.min(own, car.speed), push: car.speed > own * 0.98 ? this.ownPush(car.distance) : 0 };
        car.wait = null;
        car.hall = { from: at, glide: glideOver(long, Math.min(now.speed, Math.sqrt(2 * PUSH * long)), now.push, 0, 0), t: 0 };
      }
    }
    const pass = car.hall;
    pass.t += dt;
    const { place, speed } = this.where(pass);
    car.speed = place < this.long ? speed : this.ownSpeed(car.distance + place - at);
    return Math.max(0, place - at);
  }

  /** It could not go as far as it was to: it goes on from where it is. */
  held(car: HallCar): void {
    car.hall = car.wait = null;
  }

  /**
   * How far to her right her view turns with the front car at `distance`, radians, in a picture that shows `half` to
   * either side of its middle: as far as has the knight she stands at whole in it, so not at all in a wide one; from one to the next as she
   * goes from one to the next, and back to straight ahead from the last.
   */
  turn(distance: number, half: number): number {
    const at = this.past(distance);
    if (at < 0 || at > this.last + LETS_GO) return 0;
    let was = { at: this.first - LETS_GO, turn: 0 };
    for (const stop of this.stops) {
      const here = { at: this.route.wrap(stop.at - this.waitAt), turn: turnTo(stop, half) };
      const by = here.at - TURNED_BY;
      if (at < here.at) return was.turn + (here.turn - was.turn) * (was.turn === 0 ? smoothstep(was.at, by, at) : clamp((at - was.at - TURNS_FROM) / (by - was.at - TURNS_FROM), 0, 1));
      was = here;
    }
    return was.turn * smoothstep(this.last + LETS_GO, this.last, at);
  }

  /** Metres past where cars wait; under 0 on the way there. */
  private past(distance: number): number {
    return this.route.wrap(distance - this.waitAt + this.waitsOver) - this.waitsOver;
  }

  /** Where `car` has to stand and wait, metres past the wait's end and so under 0: the hall is taken, or others wait before it. Null with the way clear. */
  private waitsAt(car: HallCar, at: number, cars: readonly HallCar[]): number | null {
    let taken = false;
    let before = 0;
    for (const other of cars) {
      const there = this.past(other.distance);
      if (other === car || there <= at || there > this.last + 0.5) continue;
      if (other.hall || there >= 0) taken = true;
      else before += 1;
    }
    return taken || before > 0 ? Math.max(at, -SHORT - before * (this.spacing + APART)) : null;
  }

  private waiting({ from, to, glide, t }: HallWait): { place: number; speed: number; push: number } {
    return t < glide.takes ? { place: from + placeIn(glide, t), speed: speedIn(glide, t), push: pushIn(glide, t) } : { place: to, speed: 0, push: 0 };
  }

  private where({ from, glide, t }: HallPass): { place: number; speed: number } {
    if (glide !== STANDS && t < glide.takes) return { place: from + placeIn(glide, t), speed: speedIn(glide, t) };
    const on = t - glide.takes;
    const leg = this.legFrom((each) => each.begins <= on);
    if (!leg.glide) return { place: leg.from, speed: 0 };
    const into = Math.min(on - leg.begins, leg.takes);
    const speed = speedIn(leg.glide, into);
    return { place: leg.from + placeIn(leg.glide, into) + (on - leg.begins - into) * speed, speed };
  }

  /** The last leg of the timetable that `is`, or the first. */
  private legFrom(is: (leg: Leg) => boolean): Leg {
    let found = this.timetable[0]!;
    for (const leg of this.timetable) if (is(leg)) found = leg;
    return found;
  }

  /** When on the timetable a car is `at` metres past the wait. */
  private whenAt(at: number): number {
    const leg = this.legFrom((each) => each.from <= at);
    if (!leg.glide) return leg.begins;
    let [low, high] = [0, leg.takes];
    for (let k = 0; k < 30; k += 1) {
      const t = (low + high) / 2;
      if (leg.from + placeIn(leg.glide, t) < at) low = t;
      else high = t;
    }
    return leg.begins + low;
  }

  /** How a car's own speed changes there, m/s². */
  private ownPush(distance: number): number {
    return this.ownSpeed(distance) * (this.ownSpeed(distance + 0.5) - this.ownSpeed(distance - 0.5));
  }
}

/** Short of where the wait ends a car waiting stands, metres; and how much more than their nearest two of them stand apart, so both can set off at once. */
const SHORT = 0.3;
const APART = 1.5;
/** How far before the first knight, and past the last, her view starts to turn and is back, metres. */
const LETS_GO = 5;

/** How far past one knight her view leaves him, and how far short of the next it has him whole, as his light comes on, metres. */
const TURNS_FROM = 0.15;
const TURNED_BY = 0.35;

/** How far to her right her view is turned at a knight, radians, in a picture that shows `half` to either side. */
function turnTo({ bearing, away }: KnightStop, half: number): number {
  const room = Math.max(0, half - Math.atan(KNIGHT_HALF / away) - BESIDE_HIM);
  return clamp(Math.sign(bearing) * Math.max(0, Math.abs(bearing) - room), -TURNS_AT_MOST, TURNS_AT_MOST);
}

/** For a car put down past the first knight: no glide in. */
const STANDS: Glide = { long: 0, takes: 0, c: [0, 0, 0, 0, 0, 0] };

/**
 * Where a train stands for each knight: with her inside the doors, and as near him as has him whole in an upright phone's
 * picture without her view turning further than {@link TURNS_TO}, or as little further as can be.
 */
function knightStops(route: CoasterRoute, eyeAhead: number): KnightStop[] {
  const span = route.castleSpan;
  const pass = castlePass(route);
  if (!span || !pass) return [];
  const drawn = drawnOnSphere(route);
  const eyeAt = (at: number, into: Vector3): Vector3 => worldToCastle(drawn.pointAt(at + eyeAhead, into), into);
  const eye = new Vector3();
  const on = new Vector3();
  let after = -Infinity;
  return knightsStand(pass).map(({ x, z }) => {
    let found: KnightStop | null = null;
    for (let at = span.from; at < span.to; at += 0.05) {
      eyeAt(at, eye);
      if (eye.x * pass.along < -CASTLE_INNER_X + 0.15 || at < after + 1.5) continue;
      eyeAt(at + 0.4, on);
      const [fx, fz] = [on.x - eye.x, on.z - eye.z];
      const [dx, dz] = [x - eye.x, z - eye.z];
      const away = Math.hypot(dx, dz);
      const bearing = Math.atan2(fx * dz - fz * dx, fx * dx + fz * dz);
      const fits = Math.abs(bearing) + Math.atan(KNIGHT_HALF / away) + BESIDE_HIM <= HALF_A_PHONE + TURNS_TO;
      if (found && (away < NEAREST || !fits)) break;
      if (away < FURTHEST || !found) found = { at, bearing, away };
    }
    after = found!.at;
    return found!;
  });
}

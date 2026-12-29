import { CAR_COUNT, carKindAt, type CarKind } from './carPlan';
import { fetching, turnSeconds, turned, type Fetching } from './wheelPace';

/**
 * **How the wheel in the park goes round**: it stops for a car, turns on by
 * three, and so for ever, but for the times it brings round the car she chose.
 * No `three`.
 */

const TAU = Math.PI * 2;

/** It stops for a car at the launch pad, then goes on by three cars: in eight stops each has had its turn. */
const CARS_A_STOP = 3;
const STOP_SECONDS = 5;
const HOP = (CARS_A_STOP / CAR_COUNT) * TAU;
const CYCLE = STOP_SECONDS + turnSeconds(HOP);
/** Getting out and getting in rocks the car: when, after it has stopped, and how hard, radians a second. */
const STEPS_AT = [1.2, 3] as const;
const STEP_ROCK = 0.13;

/** How far round the park's wheel is at `time` of its own clock: stopped, then a hop of three cars, for ever. */
export function wheelAngle(time: number): number {
  const cycle = Math.floor(time / CYCLE);
  return cycle * HOP + turned(time - cycle * CYCLE - STOP_SECONDS, HOP);
}

/** Which car is at, or nearest, the bottom when the wheel is this far round. */
function carAtBottom(angle: number): number {
  return ((Math.round((-angle / TAU) * CAR_COUNT) % CAR_COUNT) + CAR_COUNT) % CAR_COUNT;
}

const FETCH_STEADY = 20;

export interface ParkTurn {
  /** Its own clock, which the cars swing by. It only ever goes on. */
  readonly time: number;
  /** How far round it is at `time`. */
  readonly angleAt: (time: number) => number;
  /** The car at, or nearest, the launch pad now. */
  readonly carAtThePad: number;
  /** True until the car asked for is at the launch pad. */
  readonly bringing: boolean;
  /** `CarSwing.steadied` now: a car is brought round quicker than the wheel mostly turns, so its swing is held in. */
  readonly steadied: number;
  /** Turns the short way to the nearer car of this kind, from wherever it is and however fast it goes. */
  bringCar(kind: CarKind): void;
  /** Goes on from this car just stopped at the launch pad. */
  stopAt(car: number): void;
  /** Returns the rock somebody stepping in or out gives the car at the launch pad: radians a second, or 0. */
  advance(dt: number): number;
}

export function createParkTurn(): ParkTurn {
  let time = 0;
  /** What `wheelAngle` is asked for at `time`: this much later. */
  let later = 0;
  let fetch: Fetching | null = null;
  const angleAt = (at: number): number => (fetch && at >= fetch.from ? fetch.angleAt(at) : wheelAngle(at + later));
  const stopAt = (car: number): void => {
    let stop = 0;
    while (carAtBottom(wheelAngle(stop * CYCLE)) !== car) stop += 1;
    later = stop * CYCLE - time;
    fetch = null;
  };
  return {
    get time() {
      return time;
    },
    angleAt,
    get carAtThePad() {
      return carAtBottom(angleAt(time));
    },
    get bringing() {
      return fetch !== null;
    },
    get steadied() {
      return fetch ? FETCH_STEADY : 1;
    },
    bringCar(kind) {
      const now = angleAt(time);
      let nearest = Infinity;
      for (let car = 0; car < CAR_COUNT; car += 1) {
        if (carKindAt(car) !== kind) continue;
        const by = -(car / CAR_COUNT) * TAU - now;
        const short = by - Math.round(by / TAU) * TAU;
        if (Math.abs(short) < Math.abs(nearest)) nearest = short;
      }
      const STEP = 1 / 120;
      fetch = fetching(time, now, nearest, (now - angleAt(time - STEP)) / STEP);
    },
    stopAt,
    advance(dt) {
      const before = (time + later) % CYCLE;
      time += dt;
      if (fetch) {
        if (time >= fetch.to) stopAt(carAtBottom(angleAt(time)));
        return 0;
      }
      if (before < STEPS_AT[0] && before + dt >= STEPS_AT[0]) return STEP_ROCK;
      if (before < STEPS_AT[1] && before + dt >= STEPS_AT[1]) return -STEP_ROCK;
      return 0;
    },
  };
}

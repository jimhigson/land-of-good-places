import { CAR_COUNT, CAR_IN_PARK, CAR_PIVOT_Y } from './carPlan';

/**
 * **How the wheel's cars swing**: real pendulums, one owner for the cars she
 * watches from the grass and for the one she rides in.
 *
 * Each car is a rigid body on a bar. The bar only lets it turn one way, about
 * the wheel's axle direction, so its swing is one angle, and what moves it is
 * what moves a real one: its weight, pulled to the middle of the planet; the
 * bar itself being carried round, sped up and stopped by the wheel; the air
 * slowing it; and somebody getting in, out, or bouncing ({@link nudge}).
 *
 * Not Rapier bodies: that would be eight bodies and eight joints stepped for
 * ever for eight angles that one line of the pendulum's own equation gives, and
 * nothing may ever bump a car (the check: none comes near anything).
 *
 * Stepped at a fixed {@link STEP}, and drawn between the last two steps, so it
 * is the same swing at 30 frames a second and at 120.
 *
 * Angles: the wheel's `a` and a car's tilt are both 0 straight down and turn
 * toward `+Z` of the wheel's frame (axle `X`, up `Y`).
 */

const STEP = 1 / 120;
/** After a pause or a hidden wheel, only this much is caught up; the rest never happened. */
const CATCH_UP = 0.25;
const GRAVITY = 9.81;

/** From the bar to a car's middle of weight, metres as drawn in the park, and its radius of gyration about it. */
const HANG = (CAR_PIVOT_Y - 1) * CAR_IN_PARK;
const GYRATION = 0.75;
const PENDULUM = (GYRATION * GYRATION + HANG * HANG) / HANG;
/** The share of critical damping the air and the bearing give: a push is gone in about four swings. */
const DAMPING = 0.09;
/** Rubber stops in the bearing: further than anything the ride does swings a car, and what the room round each car is measured at. */
export const CAR_MAX_SWING = 0.24;
const STOP_BOUNCE = 0.3;

export interface CarSwing {
  /** Tilt of each car now, radians. */
  readonly tilt: Float64Array;
  /** Runs the swing up to `time`; `angleAt` is how far round the wheel is at any time. */
  advanceTo(time: number, angleAt: (time: number) => number): void;
  /** Sets one car swinging: radians a second, now. */
  nudge(car: number, speed: number): void;
}

/**
 * `radius`: from the hub to the bars. `scale`: how much bigger than in the park
 * the whole wheel is. `hubFromPlanetCentre`: asked each time, for a wheel that climbs.
 */
export function createCarSwing(options: { readonly radius: number; readonly scale?: number; readonly hubFromPlanetCentre: () => number }): CarSwing {
  const { radius, scale = 1, hubFromPlanetCentre } = options;
  const pendulum = PENDULUM * scale;
  const drag = 2 * DAMPING * Math.sqrt(GRAVITY / pendulum);
  const before = new Float64Array(CAR_COUNT);
  const after = new Float64Array(CAR_COUNT);
  const speed = new Float64Array(CAR_COUNT);
  const tilt = new Float64Array(CAR_COUNT);
  let steps = -1;

  return {
    tilt,
    advanceTo(time, angleAt) {
      const wanted = Math.ceil(time / STEP);
      if (steps < 0 || wanted < steps) steps = wanted;
      if (wanted - steps > CATCH_UP / STEP) steps = wanted - Math.round(CATCH_UP / STEP);
      const centre = hubFromPlanetCentre();
      for (; steps < wanted; steps += 1) {
        const t = steps * STEP;
        const was = angleAt(t - STEP);
        const now = angleAt(t);
        const next = angleAt(t + STEP);
        const turning = (next - was) / (2 * STEP);
        const turningFaster = (next - 2 * now + was) / (STEP * STEP);
        for (let car = 0; car < CAR_COUNT; car += 1) {
          const a = now + (car / CAR_COUNT) * Math.PI * 2;
          const sin = Math.sin(a);
          const cos = Math.cos(a);
          // Weight, toward the middle of the planet, less what the bar is doing.
          const y = centre - cos * radius;
          const z = sin * radius;
          const far = Math.hypot(y, z);
          const pullY = (-GRAVITY * y) / far - radius * (turningFaster * sin + turning * turning * cos);
          const pullZ = (-GRAVITY * z) / far - radius * (turningFaster * cos - turning * turning * sin);
          const at = after[car]!;
          before[car] = at;
          let v = speed[car]! + ((pullY * Math.sin(at) + pullZ * Math.cos(at)) / pendulum - drag * speed[car]!) * STEP;
          let to = at + v * STEP;
          if (Math.abs(to) > CAR_MAX_SWING) {
            to = Math.sign(to) * CAR_MAX_SWING;
            v *= -STOP_BOUNCE;
          }
          speed[car] = v;
          after[car] = to;
        }
      }
      const between = Math.min(1, Math.max(0, time / STEP - (steps - 1)));
      for (let car = 0; car < CAR_COUNT; car += 1) tilt[car] = before[car]! + (after[car]! - before[car]!) * between;
    },
    nudge(car, push) {
      speed[car] = speed[car]! + push;
    },
  };
}

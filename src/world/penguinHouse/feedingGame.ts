import { GRAVITY } from '../../core/constants';
import { FENCE_MIDDLE_Z, FENCE_RADIUS, PENGUIN_ROOM_RADIUS, POOL, SLIDE, STEPS, STEPS_FOOT_X, amongPenguins, poolDepth, type Spot } from './layout';
import { FULL, type Fish, type Penguin, type Penguins } from './Penguins';

/**
 * **Feeding time's rules**, and nothing of its looks (`feeding.ts`): a fish is
 * thrown in a true arc to a place on the snow or the water; whoever wants it
 * runs for it, and the first one there eats it. It is won when all six have
 * had one, and only then; it can't be lost.
 *
 * Tricky, and always possible: one that has eaten is slower, and full after
 * {@link FULL}; and the shy one keeps back only while others crowd round.
 */
export interface ThrownFish extends Fish {
  y: number;
  /** Seconds since it left her hand. */
  readonly age: number;
}

interface Flying {
  landed: boolean;
  taken: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  readonly from: { readonly x: number; readonly y: number; readonly z: number };
  readonly to: { readonly x: number; readonly y: number; readonly z: number };
}

/** How long a fish is in the air, seconds. */
export const FLIGHT = 0.8;
interface Point {
  x: number;
  y: number;
  z: number;
}
/** Where a fish thrown from `from` to `to` is, `age` seconds on: a true arc, and then where it lies. */
export function onItsWay(from: Readonly<Point>, to: Readonly<Point>, age: number, out: Point): void {
  const t = Math.min(FLIGHT, age);
  out.x = from.x + ((to.x - from.x) * t) / FLIGHT;
  out.z = from.z + ((to.z - from.z) * t) / FLIGHT;
  out.y = from.y + ((to.y - from.y) / FLIGHT + (GRAVITY * FLIGHT) / 2) * t - (GRAVITY * t * t) / 2; // flat-ok: the hall is its own flat space, off the sphere
}

export const BETWEEN_THROWS = 0.45;
/** More than these lying about, and the oldest goes. */
export const MOST_FISH = 10;
/** The shy one waits while this many others are after a fish. */
const CROWD = 2;
/** How often they look about for a fish, seconds. */
const LOOK_EVERY = 0.2;

/** Where a fish meant for a place comes down: the nearest snow or water they can all get to. */
export function landing(x: number, z: number): { x: number; y: number; z: number } {
  let to: Spot = { x: Math.min(4.2, Math.max(-8.2, x)), z };
  const foot = SLIDE.z + SLIDE.radius + SLIDE.perTurn * SLIDE.turns;
  // The run-out of the slide: in front of it, or left of its end.
  if (to.x > SLIDE.endX - 0.6) to = to.z > foot ? { x: to.x, z: Math.max(to.z, foot + 1.6) } : { x: SLIDE.endX - 0.7, z: to.z };
  if (to.x > STEPS_FOOT_X - 0.8 && to.z < STEPS.z + STEPS.half + 0.6) to = { x: to.x, z: STEPS.z + STEPS.half + 0.6 };
  const wall = Math.hypot(to.x, to.z);
  if (wall > PENGUIN_ROOM_RADIUS - 2) to = { x: (to.x / wall) * (PENGUIN_ROOM_RADIUS - 2), z: (to.z / wall) * (PENGUIN_ROOM_RADIUS - 2) };
  if (!amongPenguins(to.x, to.z, 0.7)) {
    const out = Math.hypot(to.x, to.z - FENCE_MIDDLE_Z) / (FENCE_RADIUS - 0.95);
    to = { x: to.x / out, z: FENCE_MIDDLE_Z + (to.z - FENCE_MIDDLE_Z) / out };
  }
  return { ...to, y: poolDepth(to.x, to.z) > POOL.water ? -POOL.water : 0 };
}

export class FeedingGame {
  readonly penguins: Penguins;
  private flying: Flying[] = [];
  private wait = 0;
  private look = 0;
  private on = false;

  constructor(penguins: Penguins) {
    this.penguins = penguins;
  }

  get playing(): boolean {
    return this.on;
  }

  get fish(): readonly ThrownFish[] {
    return this.flying;
  }

  get hungry(): readonly Penguin[] {
    return this.penguins.all.filter(({ eaten }) => eaten === 0);
  }

  get won(): boolean {
    return this.hungry.length === 0;
  }

  /** One in her hand, ready. */
  get ready(): boolean {
    return this.on && this.wait <= 0;
  }

  start(): void {
    this.on = true;
    this.flying = [];
    this.wait = 0;
    this.penguins.feedingTime(true);
  }

  stop(): void {
    if (!this.on) return;
    this.on = false;
    this.flying = [];
    this.penguins.feedingTime(false);
  }

  /** From her hand to the place nearest to (x, z) where one can land; `null` with no fish in her hand yet. */
  throwTo(from: { readonly x: number; readonly y: number; readonly z: number }, x: number, z: number): { x: number; y: number; z: number } | null {
    if (!this.ready || this.won) return null;
    this.wait = BETWEEN_THROWS;
    const to = landing(x, z);
    this.flying.push({ landed: false, taken: false, ...from, age: 0, from: { ...from }, to });
    if (this.flying.length > MOST_FISH) this.flying.shift()!.taken = true;
    return to;
  }

  update(dt: number): void {
    if (!this.on) return;
    this.wait = Math.max(0, this.wait - dt);
    for (const fish of this.flying) {
      if (fish.taken) continue;
      fish.age += dt;
      const { to } = fish;
      onItsWay(fish.from, to, fish.age, fish);
      if (!fish.landed && fish.age >= FLIGHT) {
        fish.landed = true;
        if (to.y < 0) this.penguins.onSplash(to.x, to.z, 0.2);
      }
    }
    this.flying = this.flying.filter(({ taken }) => !taken);
    this.look -= dt;
    if (this.look > 0) return;
    this.look = LOOK_EVERY;
    for (const one of this.penguins.all) this.choose(one);
  }

  /** Which fish one of them is after: the one it has set its heart on, or the nearest. They see where it will come down. */
  private choose(one: Penguin): void {
    if (one.eaten >= FULL) return;
    const after = this.penguins.fishOf(one) as Flying | null;
    let best: Flying | null = null;
    let least = Infinity;
    for (const fish of this.flying) {
      const far = Math.hypot(fish.to.x - one.x, fish.to.z - one.z);
      if (one.character.shy && far > 0.7) {
        const others = this.penguins.all.filter((other) => other !== one && this.penguins.fishOf(other) === fish).length;
        if (others >= CROWD) continue;
      }
      const wants = fish === after ? far - 100 : far;
      if (wants < least) [best, least] = [fish, wants];
    }
    if (best !== after) this.penguins.chase(one.look.id, best);
  }
}

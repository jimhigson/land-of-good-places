import { Quaternion, Vector3 } from 'three';
import { PLANET_PULL } from '../../core/constants';
import { angleDelta, Rng } from '../../core/mathUtils';
import type { SlidingLine, SlidingPet } from '../flume/petSlides';
import type { Penguins } from './Penguins';
import { amongPenguins, FENCE_HALF, FENCE_HEIGHT, FENCE_MIDDLE_Z, FENCE_RADIUS, fenceZ, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, POOL, SLIDE, SLIDE_ICE, STEPS, STEPS_FOOT_X, onSlide, placeOnSlide, SLIDE_LENGTH, steps, toPicture, toRoom, type Spot } from './slidePlace';

/**
 * **Her pets go down the ice slide by themselves** (Jim, 31 December 2026:
 * *"make pets go down the slide spontaneously too"*). Now and then one of her
 * line hops over the wall of ice, trots round the pool and up the steps, waits its
 * turn among the penguins, and comes down on its belly or its bottom, as its body
 * suits; then up out of the pool it hops, and back to her. Its legs are the
 * parade's, its way is this: the log flume's own arrangement (`flume/petSlides.ts`).
 */

/** The first goes so soon, and then one every so often, seconds: the least and the most. */
const FIRST = 7;
const EVERY = [12, 26] as const;
/** Trotting, and up the steps, m/s. */
const TROT = 2.6;
const CLIMB = 1.9;
/** Over the wall: how long, seconds, how high over its top, and how far either side of it, metres. */
const HOP = 0.55;
const HOP_OVER = 0.35;
const TAKE_OFF = 0.75;
/** It waits for a penguin this near before it, metres, but no longer than this, seconds; and on the flat it goes round one after so long. */
const PENGUIN_NEAR = 0.95;
/** Up the steps, once it is this high over the hall's own flat floor, metres. */
const STEPS_FROM = 0.1;
const PATIENCE = 14;
const ROUND_IT = 1.2;
/** Behind whoever is in front, metres. */
const GAP = 2.4;
/** What the bends take off it, per metre: the penguins' figure. */
const BENDS = 0.03;
/** A pet asked while she is further from the wall than this has a long run to it, metres: not now. */
const TOO_FAR = 14;

const ON_BACK = /* @__PURE__ */ new Quaternion().setFromAxisAngle(/* @__PURE__ */ new Vector3(1, 0, 0), -Math.PI / 2);
const AXIS_UP = /* @__PURE__ */ new Vector3(0, 1, 0); // flat-ok: the hall is its own flat space, off the sphere
const ALONG = /* @__PURE__ */ new Vector3(0, 0, 1);
const ACROSS = /* @__PURE__ */ new Vector3(1, 0, 0);

type Leg = 'trot' | 'hop' | 'climb' | 'slide';

interface Going {
  readonly pet: SlidingPet;
  leg: Leg;
  /** Where it is, in the picture's frame, and which way it looks there. */
  x: number;
  y: number;
  z: number;
  facing: number;
  way: Spot[];
  /** Since the hop began, and from where to where. */
  since: number;
  from: Spot;
  to: Spot;
  waited: number;
  along: number;
  speed: number;
  lean: number;
}

export class PetIceSlides {
  /** Her line: the parade. */
  line: SlidingLine | null = null;
  private going: Going | null = null;
  private wait = FIRST;
  private readonly rng: Rng;
  private readonly penguins: Penguins;
  private readonly onSplash: (x: number, z: number) => void;
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();
  private readonly other = new Quaternion();
  private readonly place = placeOnSlide();

  /** `turn`: which child's line this is, so that two children's pets do not set off on the same second. */
  constructor(penguins: Penguins, onSplash: (x: number, z: number) => void, turn = 0) {
    this.rng = new Rng(0x9e75 + turn * 7919);
    this.wait = FIRST + turn * 5;
    this.penguins = penguins;
    this.onSplash = onSplash;
  }

  /** How far down the ice one of them is and how fast it goes, for whoever slides besides; or null. */
  get sliding(): { readonly along: number; readonly speed: number } | null {
    return this.going?.leg === 'slide' ? this.going : null;
  }

  /** For the checks: what the one on its way is at. */
  get leg(): Leg | null {
    return this.going?.leg ?? null;
  }

  /** `her`: where she is, in the picture's frame, and `free` when she is on her own feet and nothing else is on. */
  update(dt: number, her: Spot, free: boolean, hers: { readonly along: number } | null): void {
    const { going } = this;
    if (going && !going.pet.onSlide) {
      // Taken by something else: into her backpack, or a ride of hers.
      this.going = null;
      return;
    }
    if (!free) {
      this.callHome();
      return;
    }
    if (going) {
      this.step(going, dt, hers);
      return;
    }
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = this.rng.range(...EVERY);
    if (Math.hypot(her.x, her.z - POOL.z) > TOO_FAR) return;
    const pets = (this.line?.freeToSlide() ?? []).filter(({ drawn }) => drawn);
    if (pets.length > 0) this.begin(this.rng.pick([...pets]));
  }

  /** Whoever is on its way is with her again at once: she slides herself, or leaves. */
  callHome(): void {
    const { going } = this;
    this.going = null;
    if (going?.pet.onSlide) this.line?.hopHome(going.pet, this.dry());
  }

  private begin(pet: SlidingPet): void {
    const at = toPicture(pet.root.position.x - PENGUIN_ORIGIN_X, pet.root.position.z - PENGUIN_ORIGIN_Z);
    const going: Going = {
      pet, leg: 'trot', x: at.x, y: pet.root.position.y - PENGUIN_FLOOR_Y, z: at.z, facing: 0, way: [], since: 0, from: at, to: at, waited: 0, along: 0, speed: 0, lean: 0,
    };
    // Up on something, or in the air: another time.
    if (Math.abs(going.y) > 0.3) return;
    if (!amongPenguins(at.x, at.z)) {
      // Straight at the wall, where it is clear of the bucket, the keeper and the end of the slide.
      const round = Math.atan2(Math.min(-2.4, at.x), at.z - FENCE_MIDDLE_Z);
      const by = (far: number): Spot => ({ x: Math.sin(round) * far, z: FENCE_MIDDLE_Z + Math.cos(round) * far });
      going.way = [by(FENCE_RADIUS + FENCE_HALF + TAKE_OFF)];
      going.to = by(FENCE_RADIUS - FENCE_HALF - TAKE_OFF);
    } else going.way = steps(at);
    going.facing = pet.root.rotation.y - Math.PI / 4;
    this.going = going;
    this.lay(going, 1);
  }

  private step(going: Going, dt: number, hers: { readonly along: number } | null): void {
    if (going.leg === 'slide') this.slide(going, dt, hers);
    else if (going.leg === 'hop') this.hop(going, dt);
    else this.trot(going, dt, hers);
  }

  private trot(going: Going, dt: number, hers: { readonly along: number } | null): void {
    const goal = going.way[0];
    if (!goal) {
      if (going.leg === 'climb') {
        const clear = (one: { readonly along: number } | null): boolean => one === null || one.along > GAP;
        if (clear(hers) && this.penguins.all.every((one) => one.doing !== 'slide' || one.along > GAP)) {
          going.leg = 'slide';
          going.speed = 0.9;
        }
        this.lay(going, 0);
        return;
      }
      if (amongPenguins(going.x, going.z)) {
        going.leg = 'climb';
        going.way = steps(going);
      } else {
        going.leg = 'hop';
        going.since = 0;
        going.from = { x: going.x, z: going.z };
      }
      this.lay(going, 1);
      return;
    }
    const [dx, dz] = [goal.x - going.x, goal.z - going.z];
    const far = Math.hypot(dx, dz);
    const onTheFlat = going.y <= STEPS_FROM;
    // After a penguin that is in its way, not through it.
    const blocked = this.penguins.all.some((one) => {
      const [px, pz] = [one.x - going.x, one.z - going.z];
      return Math.abs(one.y - going.y) < 1 && Math.hypot(px, pz) < PENGUIN_NEAR && px * dx + pz * dz > 0; // flat-ok: the hall is its own flat space, off the sphere
    });
    going.waited = blocked ? going.waited + dt : 0;
    if (blocked && going.waited > ROUND_IT && onTheFlat && going.way.length < 6) {
      // It is not going anywhere: round it.
      going.waited = 0;
      const side = this.rng.unit() < 0.5 ? 1 : -1;
      const round = { x: going.x + (dz / far) * side * 1.2 - (dx / far) * 0.2, z: going.z - (dx / far) * side * 1.2 - (dz / far) * 0.2 };
      if (amongPenguins(round.x, round.z, 0.5)) going.way.unshift(round);
    }
    if (going.waited > PATIENCE) {
      this.callHome();
      return;
    }
    if (blocked) {
      this.lay(going, 0);
      return;
    }
    const step = Math.min(far, dt * (onTheFlat ? TROT : CLIMB));
    if (far > 1e-4) {
      going.x += (dx / far) * step;
      going.z += (dz / far) * step;
      going.facing += angleDelta(going.facing, Math.atan2(dx, dz)) * Math.min(1, dt * 10);
    }
    if (far - step < 0.05) going.way.shift();
    // Up the steps: each a little hop, along their own line.
    const up = Math.min(STEPS.count, Math.max(0, (going.x - STEPS_FOOT_X) / STEPS.tread + 1));
    const onThem = Math.abs(going.z - STEPS.z) < STEPS.half && going.x > STEPS_FOOT_X - STEPS.tread;
    const each = SLIDE.top / STEPS.count;
    going.y = onThem ? Math.min(SLIDE.top, Math.floor(up) * each + (up < STEPS.count ? Math.sin((up % 1) * Math.PI) * 0.12 + Math.max(0, (up % 1) - 0.6) * 2.5 * each : 0)) : 0;
    this.lay(going, 1);
  }

  private hop(going: Going, dt: number): void {
    going.since += dt;
    const k = Math.min(1, going.since / HOP);
    going.x = going.from.x + (going.to.x - going.from.x) * k;
    going.z = going.from.z + (going.to.z - going.from.z) * k;
    going.y = (FENCE_HEIGHT + HOP_OVER) * 4 * k * (1 - k);
    going.facing += angleDelta(going.facing, Math.atan2(going.to.x - going.from.x, going.to.z - going.from.z)) * Math.min(1, dt * 14);
    if (k >= 1) {
      going.leg = 'climb';
      going.way = steps(going);
    }
    this.lay(going, 1);
  }

  private slide(going: Going, dt: number, hers: { readonly along: number } | null): void {
    const { place } = this;
    onSlide(going.along, place);
    const push = going.speed < SLIDE_ICE.pushBelow ? SLIDE_ICE.push : 0;
    going.speed = Math.max(0.6, going.speed + (PLANET_PULL * place.slope + push - (SLIDE_ICE.air + BENDS) * going.speed * going.speed) * dt);
    const ahead = [...this.penguins.all.filter(({ doing }) => doing === 'slide'), ...(hers ? [hers] : [])].filter(({ along }) => along > going.along);
    if (ahead.some(({ along }) => along - going.along < GAP)) going.speed = Math.min(going.speed, Math.max(0.6, going.speed * (1 - dt * 6)));
    going.along += going.speed * dt;
    if (going.along >= SLIDE_LENGTH) {
      this.onSplash(SLIDE.endX - 0.6, going.z);
      this.callHome();
      return;
    }
    onSlide(going.along, place, going.speed);
    [going.x, going.y, going.z, going.facing] = [place.x, place.y, place.z, place.facing];
    going.lean += (place.lean - going.lean) * Math.min(1, dt * 10);
    this.lay(going, 0);
  }

  /** The parade draws it there. */
  private lay(going: Going, trot: number): void {
    const { pet, facing } = going;
    const room = toRoom(going.x, going.z);
    this.at.set(PENGUIN_ORIGIN_X + room.x, PENGUIN_FLOOR_Y + going.y, PENGUIN_ORIGIN_Z + room.z);
    const turned = facing + Math.PI / 4;
    this.turn.setFromAxisAngle(AXIS_UP, turned);
    if (going.leg === 'slide') {
      // Nose down the slope, over on the bank; and on its back if it stands on two legs, its feet first.
      this.turn.multiply(this.other.setFromAxisAngle(ACROSS, Math.atan(this.place.slope))).multiply(this.other.setFromAxisAngle(ALONG, going.lean));
      const { min, max } = pet.ownBox;
      // flat-ok: the pet's own box, in its own frame
      const [tall, long] = [max.y - min.y, max.z - min.z];
      if (tall > long) {
        this.other.copy(this.turn);
        this.turn.multiply(ON_BACK);
        // It lies on its back's own depth, its middle where its feet were.
        this.at.add(new Vector3(0, -min.z, tall / 2).applyQuaternion(this.other)); // flat-ok: in its own frame, as it lies
      }
    }
    pet.carriedAt(this.at, this.turn, turned, trot);
  }

  /** Where it may come down if there is no room by her: on the people's side of the wall, all of them. */
  private dry(): Vector3[] {
    return [-10, -7.5, -5, -2.5, -0.6, 5.6].map((x) => {
      const z = fenceZ(x) + FENCE_HALF + 1.1;
      const at = toRoom(x, z);
      return new Vector3(PENGUIN_ORIGIN_X + at.x, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z + at.z);
    });
  }
}

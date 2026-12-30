import { Group, Object3D, Quaternion, Vector3 } from 'three';
import { angleDelta, clamp01, smoothstep } from '../../core/mathUtils';
import type { FrameContext } from '../../core/types';
import type { CompanionSeat, Player, RideHolder } from '../../entities/Player';
import { BALLOON_BASKET_HALF_WIDTH, BALLOON_FLOOR_TOP, BALLOON_HER_SPOT, BALLOON_RIM_TOP } from '../../art/models/hotAirBalloon';
import { altitudeAt, groundPoint, groundRadiusAt, liftFromGround, planetRadiusAt, upAt } from '../terrain';
import { faceOnGround } from '../up';
import { Chute, petChute, type ChuteWearer } from './Chute';
import { KNEE_HIGH, LANDING_ROOM, PET_LANDING_ROOM, landingRefusal, nearestLanding, type LandingAsk } from './landing';

/**
 * **Jumping out of the hot air balloon, and floating down under a parachute.**
 *
 * Jim, 21 Dec 2026: *"actually, being able to jump out with a parachute sounds
 * fun, let's allow hitting 'jump' to jump out. Pets get them too (smaller
 * ones)"*. The balloon (`BalloonRide`) starts one of these when she presses
 * jump high enough up, and carries on round empty; this has her from the leap
 * to her feet on the ground.
 *
 * - **The leap**: a hop up onto the basket's front rim, then off it, up and
 *   out, with the balloon's own speed.
 * - **The free fall** (Jim, 26 Dec 2026: *"free-fall for a while (with real
 *   physics) before opening parachute, to get clear of the balloon itself"*):
 *   gravity, and the air's drag on her spread out on her front, against air
 *   that moves as the balloon did.
 * - **The chute opens** when she is {@link CLEAR_OF_THE_BALLOON} from the
 *   balloon — or sooner, when she must: with no more height left than it takes
 *   to slow her ({@link heightToSlow}) and {@link ROOM_TO_LAND} besides. **Where
 *   there is not room for both, the soft landing wins**: from a low jump it
 *   opens after {@link CHUTE_OPENS_AFTER}, out over the front and under the
 *   envelope. It slows her over a moment, its pull never over
 *   {@link CHUTE_PULLS_AT_MOST}, to a gentle float with a little sway.
 * - **She steers** with the ordinary controls: the stick or the keys,
 *   camera-relative as everything is (GAME_DESIGN.md's CONTROL RULE: never
 *   tank controls), or on a phone a tap on the park ({@link steerTo}).
 * - **She lands softly, only where she may** ({@link landingRefusal}, the one
 *   owner). Where she is heading will not do — a roof, the fountain, a track,
 *   outside the wall — the drift is steered to the nearest spot that will, and
 *   she comes down no faster than she can get there; over somewhere that will
 *   not do she does not come down at all. Never a bad spot accepted.
 * - **Her whole line comes too**: the one beside her in the basket and every
 *   one in her backpack pop out and float down round her, each under its own
 *   smaller chute in its own colours (`ParadeMember`'s), and land on spots of
 *   their own near hers.
 * - **Landed**: the ride hands her back at once through `Player.endRide`, her
 *   line forming up behind her, and the canopies — cloth (`Chute.ts`) — come
 *   down over whoever hung from them, lie there and break up into squares.
 *
 * Her body is out of the world while she floats, as on every ride, so the air
 * is checked here instead: she never comes down into anything drawn or solid
 * under her ({@link ObstacleTops.topUnder}) — over a tree or a roof she floats
 * over it.
 *
 * Every height is along the planet's up (`world/terrain.ts`): she is kept as a
 * ground point and a height over it, and drawn at `liftFromGround`.
 */

/** The chute starts to open no sooner than this after she leaps, seconds. */
export const CHUTE_OPENS_AFTER = 0.55;
/** How far past full a canopy goes as it fills, for the pop. */
const CHUTE_POP = 1.15;
/** Seconds the chute takes to fill. */
const CHUTE_FILL_SECONDS = 0.7;
/** How far she must be from the nearest of the basket and the envelope for her canopy to open, metres. */
export const CLEAR_OF_THE_BALLOON = 10;
/** Height left over whatever is under her once she is slowed, however low she jumps, metres. */
const ROOM_TO_LAND = 2;
/** An opening chute has slowed her in this long, seconds: from there on she floats round or over what is in her way. */
const SLOWS_WITHIN = 1.2;
/** The fastest she can fall on her front, metres a second: where the air holds her up as hard as she is pulled down. */
const FALLS_AT_MOST = 26;
/** The hardest an opening chute pulls, metres a second squared: three times her weight, as a real one's. */
const CHUTE_PULLS_AT_MOST = 30;
/** The step the fall is reckoned in, seconds, whatever the frame rate. */
const FALL_STEP = 1 / 120;
/** How far onto her front she lies as she falls, radians, how quickly she gets there, a second, and what she turns about, metres over her feet. */
const LIES_FORWARD = 1.25;
/** …begun once she is past the basket, seconds: tipped sooner, her feet swing back into it. */
const LIES_AFTER = 0.5;
const LIES_DOWN_IN = 4;
const HER_MIDDLE = 1;
/** Her line comes out of her backpack this long after she leaps, seconds: over the rim with her, not through it. */
const PETS_OUT_AT = 0.4;
/** How fast she turns head-up on the screen as she falls, and her line from in front of her to behind her under the chutes, a second. */
const TURNS_FALLING = 3.5;
const LINE_TURNS = 0.8;
/** She hops up onto the front rim first, seconds: held to the basket, which swings under her in a gust. */
const HOP_ONTO_THE_RIM = 0.45;
/** Then her leap: up off the rim, metres a second, and out over the front. */
const LEAP_UP = 2.4;
const LEAP_OUT = 3;
/** The pull of the fall before the chute fills, metres a second squared. */
const FALL = 9.8;
/** Her float down under a full chute, metres a second: gentle. */
export const FLOAT_SPEED = 1.35;
/** …slowing to this as her feet come within {@link FLARE_HEIGHT} of the ground, for a soft landing. */
const TOUCHDOWN_SPEED = 0.55;
const FLARE_HEIGHT = 1.4;
/** How fast a full chute takes the fall's speed off, per second. */
const CHUTE_DRAG = 3.5;
/** How fast the balloon's own pace, carried out with her, falls away under the chute, per second. */
const CARRY_DRAG = 1.1;
/** Her steering pace across the ground, metres a second, and how quickly she gets to it. */
export const STEER_SPEED = 2.3;
const STEER_RESPONSE = 2.5;
/** The fastest the drift is steered towards a landing spot, metres a second. */
export const GUIDE_SPEED = 3.2;
/** …and the slowest, so she gets right onto it, metres a second. */
const ARRIVE_SPEED = 0.3;
/** How often the spot she is heading for is asked about, seconds. */
const LOOK_EVERY = 0.2;
/** How far a landing spot is looked for, metres. */
const SEARCH_REACH = 45;
/** Her feet stay this far over anything under her while she floats, metres. */
const OVER_THINGS = 0.3;
/** Below this over the ground she picks her spot and her line picks theirs, metres. */
const COMMIT_HEIGHT = 3.2;
/** Guided off the top of something, she has the steering back this far below its top, metres: too low to be steered back on. */
const CLEAR_BELOW = 1;
/** How fast she is lifted over something in the way to her spot, metres a second. */
const LIFT_OVER = 2.5;
/** After this long in the air she is brought down on the nearest good spot whatever she steers, seconds: every jump lands. */
export const LONGEST_FREE = 45;
/** Her sway under the chute: how far, radians, and how fast, radians a second. */
const SWAY = 0.1;
const SWAY_RATE = 1.5;
/** The point she swings about, over her feet, metres, and where her canopy stands: over the top of her head. */
const SWINGS_ABOUT = 2.05;
/** Her line floats this far under her, metres, so the chutes do not tangle. */
const PETS_BELOW = 0.7;
/** Two landing spots are kept this far apart, metres: her and each of her line. */
const LANDED_APART = 1.25;
/** …and each of her line within this far of her, metres, where there is room. */
const LANDED_TOGETHER = 7;
/** How many spots too tight for her line she passes over before she takes the first after all. */
const TIGHT_SPOTS = 5;

/** A pet's body, for whether it is clear of what it floats over. */
const PET_BODY = { radius: 0.35, height: 0.7 };
/** The fastest one of her line comes down once it floats, metres a second: off the edge of a roof it had been over, it dropped the height of it. */
const PET_COMES_DOWN = 6;
/** She floats this far over her spot while any of her line is higher than that over her, metres… */
const WAITS_AT = 0.6;
/** …but no longer than this after she picked it, seconds: every jump lands. */
const WAITS_AT_MOST = 11;

/** Where each of her line floats while it comes down, round her and behind: rings, nearest first. */
const SLOT_RINGS = [
  { distance: 3.1, count: 5, spread: 0.8 },
  { distance: 5.6, count: 9, spread: 0.55 },
] as const;

/** Her line under their chutes — what `Parade` does for this ride. */
export interface PetChuteLink {
  /**
   * Every frame of the descent: each of her line in the seat `seatFor` gives
   * its place in the line. Returns how many are aboard.
   */
  carryUnderChutes(seatFor: (slot: number, seat: CompanionSeat) => void): number;
  /** The `slot`-th of her line, to hang under a chute of its own. */
  chuteWearer(slot: number): PetChuteWearer | null;
}

/** One of her line under its own chute (`ParadeMember`). */
export interface PetChuteWearer extends ChuteWearer {
  /** Its chute's size against hers: always smaller. */
  readonly chuteScale: number;
  /** Its own two colours. */
  readonly chuteColours: readonly [number, number];
  /** Its height, metres. */
  readonly height: number;
}

/** A chute let go on the ground, and who it is falling on: it is `BalloonRide`'s once she is down. */
export interface FallenChute {
  readonly chute: Chute;
  readonly wearer: ChuteWearer;
}

export interface ParachuteStart {
  /** Her feet, world metres, as she leaves the basket's floor. */
  readonly feet: Vector3;
  /** Which way she leaps, radians as `Player.facing`: the basket's front. */
  readonly facing: number;
  /** The balloon's pace across the ground as she leaves it, metres a second. */
  readonly carried: { readonly x: number; readonly y?: number; readonly z: number };
  /** The basket she gets up out of, live: a point of its own put into the world, and its speed. Left out, she leaps at once from `feet`. */
  readonly basket?: { toWorld(point: Vector3): Vector3; readonly velocity: { readonly x: number; readonly y: number; readonly z: number } };
  /** How far a point is from the nearest of the balloon as it is now, metres; left out, there is no balloon to get clear of. */
  readonly gap?: (at: Vector3) => number;
}

type Stage = 'leap' | 'float' | 'down' | 'done';

interface PetDrop {
  /** Its ground point and height over it. */
  readonly ground: { x: number; z: number };
  height: number;
  /** How high what is under it stands, as {@link ParachuteJump.floorUnder}. */
  floor: number;
  /** Where it is coming down, once she has picked her spot. */
  spot: { x: number; z: number } | null;
  readonly wearer: PetChuteWearer | null;
  readonly chute: Chute | null;
}

const _at = new Vector3();
const _up = new Vector3();
const _left = new Vector3();
const _right = new Vector3();
const _hands = new Vector3();
const _hang = new Vector3();
const _sway = new Quaternion();
const _swayAxis = new Vector3();
const _turn = new Quaternion();
const _frame = /* @__PURE__ */ new Object3D();

/** Her feet on their way up onto the front rim, `share` of the way, in the basket's own frame: up first, then over it. */
export function ontoTheRim(share: number, into: Vector3): Vector3 {
  const { x, z } = BALLOON_HER_SPOT;
  // flat-ok: the basket's own frame
  return into.set(x, BALLOON_FLOOR_TOP + (BALLOON_RIM_TOP + 0.04 - BALLOON_FLOOR_TOP) * smoothstep(0, 0.7, share), z + (BALLOON_BASKET_HALF_WIDTH - z) * smoothstep(0.35, 1, share));
}

/** Falling at `speed` with a chute that opened `since` seconds ago: how hard it pulls, metres a second squared, for a float at `wanted`. */
function chutePull(rise: number, wanted: number, since: number): number {
  return Math.min(CHUTE_PULLS_AT_MOST, (wanted - rise) * CHUTE_DRAG) * clamp01(since / CHUTE_FILL_SECONDS);
}

/** How much height it takes a chute opened now to slow her to twice her float, falling at `rise` metres a second, metres. */
export function heightToSlow(rise: number): number {
  let down = 0;
  for (let since = 0; since < CHUTE_FILL_SECONDS || rise < -2 * FLOAT_SPEED; since += FALL_STEP * 2) {
    rise += (chutePull(rise, -FLOAT_SPEED, since) - FALL * (1 - clamp01(since / CHUTE_FILL_SECONDS))) * FALL_STEP * 2;
    down -= rise * FALL_STEP * 2;
  }
  return down;
}

export class ParachuteJump {
  /** Whoever is floating down is held by this — and let go by being landed at once. */
  readonly holder: RideHolder;
  /** The ride's group: her chute is drawn in it. */
  readonly group = new Group();
  private readonly ask: LandingAsk;
  private readonly player: Player;
  private readonly pets: PetChuteLink | null;
  private readonly chute: Chute;
  private readonly wearer: ChuteWearer;
  private stage: Stage = 'leap';
  private t = 0;
  /** Her ground point, and her height over it along the up there. */
  private readonly ground = { x: 0, z: 0 };
  private height = 0;
  /** Speed along the up, metres a second (negative falling). */
  private rise = LEAP_UP;
  /** When the chute began to open, on {@link t}; null while she falls free. */
  private openedAt: number | null = null;
  /** The basket she is still hopping up out of; null once she has leapt. */
  private basket: ParachuteStart['basket'] | null;
  private hopped = 0;
  /** The speed over the ground of the air she falls through: the balloon's own. */
  private readonly air = { x: 0, z: 0 };
  private readonly gap: ((at: Vector3) => number) | null;
  /** Which way her line is from her, radians: out from the balloon as she falls, behind her after. */
  private lineFrom: number;
  /** How far onto her front she lies, 0 upright to 1. */
  private lying = 0;
  /** How far from the balloon she was when the chute began to open, metres, how fast she was falling, how high she was, and how high what was under her stood — for an instrument. */
  opened: { readonly gap: number; readonly speed: number; readonly height: number; readonly after: number; readonly over: number } | null = null;
  /** The leap's push and the balloon's pace, fading under the chute. */
  private readonly carry = { x: 0, z: 0 };
  /** Her own steering, across the ground. */
  private readonly steer = { x: 0, z: 0 };
  /** Where a tap on the park asked her to steer for, or null. */
  private steerTarget: { x: number; z: number } | null = null;
  /** The spot the drift is being steered to, when where she is heading will not do. */
  private guideTo: { x: number; z: number } | null = null;
  private lookIn = 0;
  /** How far the spot in {@link guideTo} was from where she was heading when it was picked, metres. */
  private guideFrom = 0;
  /** Something higher than her feet is in the way to her spot: she is lifted over it. */
  private blocked = false;
  /** The top of what she is being guided off, metres over the ground under her; null when she is not. */
  private leaving: number | null = null;
  /** How high what is under her stands ({@link floorUnder}), as of this frame. */
  private floorNow = 0;
  /** Her spot, once she is low enough to pick it. */
  private spot: { x: number; z: number } | null = null;
  /** When she picked it, on {@link t}. */
  private spotAt = 0;
  private facing: number;
  private open = 0;
  private dt = 0;
  private readonly drops: PetDrop[] = [];
  /** How many of her line came down with her, the most at once. */
  petsCarried = 0;
  /** Told once she is on her feet again, after `Player.endRide`. */
  onLanded: (() => void) | null = null;
  private readonly seatFor = (slot: number, seat: CompanionSeat): void => this.seatPet(slot, seat);

  /** `chute` is hers, already packed, and `wearer` is her: her pack, its straps, her body. */
  constructor(ask: LandingAsk, player: Player, chute: Chute, wearer: ChuteWearer, pets: PetChuteLink | null, start: ParachuteStart) {
    this.ask = ask;
    this.player = player;
    this.pets = pets;
    this.facing = start.facing;
    this.lineFrom = start.facing;
    this.standAt(start.feet);
    this.basket = start.basket ?? null;
    this.leap(start.carried);
    this.gap = start.gap ?? null;
    this.floorNow = this.floorUnder(this.ground.x, this.ground.z, LANDING_ROOM);
    this.chute = chute;
    this.wearer = wearer;
    this.group.name = 'parachute';
    this.group.add(chute.root);
    wearer.wearPack('flying');
    this.holder = {
      holding: 'a parachute',
      letGo: () => this.landNow(),
      // Every one of her line comes out of her backpack and floats down with
      // her, carried by this ride (`Parade.carryUnderChutes`).
      companion: 'every one carried by the ride',
    };
  }

  /** Her feet put at a point of the world: her ground point, down the up from them, and her height. */
  private standAt(feet: Vector3): void {
    let height = altitudeAt(feet.x, feet.y, feet.z);
    upAt(feet.x, feet.y, feet.z, _up);
    // Twice: the ground's own waves are those under her, not beside her.
    for (let i = 0; i < 2; i += 1) {
      this.ground.x = feet.x - _up.x * height;
      this.ground.z = feet.z - _up.z * height;
      height = planetRadiusAt(feet.x, feet.y, feet.z) - groundRadiusAt(this.ground.x, this.ground.z);
    }
    this.height = Math.max(0, height);
  }

  /** Off she goes, with the balloon's speed: taken apart, up and along. */
  private leap(carried: ParachuteStart['carried']): void {
    const { x, y, z } = carried;
    const rising = y === undefined ? 0 : x * _up.x + y * _up.y + z * _up.z;
    this.air.x = x - _up.x * rising;
    this.air.z = z - _up.z * rising;
    this.carry.x = this.air.x + Math.sin(this.facing) * LEAP_OUT;
    this.carry.z = this.air.z + Math.cos(this.facing) * LEAP_OUT;
    this.rise = LEAP_UP + rising;
  }

  /** Up onto the rim, a frame: true while she is still held to the basket. */
  private hopUp(dt: number, elapsed: number): boolean {
    const basket = this.basket;
    if (!basket) return false;
    this.hopped += dt;
    this.standAt(basket.toWorld(ontoTheRim(clamp01(this.hopped / HOP_ONTO_THE_RIM), _at)));
    this.floorNow = this.floorUnder(this.ground.x, this.ground.z, LANDING_ROOM);
    if (this.hopped >= HOP_ONTO_THE_RIM) {
      this.leap(basket.velocity);
      this.basket = null;
    }
    this.moveDrops(0);
    this.draw(elapsed, 0);
    return true;
  }

  /** True until she is back on her feet. */
  get active(): boolean {
    return this.stage !== 'done';
  }

  /** Where she is coming down now, if she has picked it — for an instrument. */
  get landingSpot(): Readonly<{ x: number; z: number }> | null {
    return this.spot;
  }

  /** Where each of her line is coming down, once she has picked her spot — for an instrument. */
  get petLandingSpots(): { x: number; z: number }[] {
    return this.drops.flatMap((drop) => (drop.spot ? [{ x: drop.spot.x, z: drop.spot.z }] : []));
  }

  /** Her height over the ground under her, metres. */
  get heightNow(): number {
    return this.height;
  }

  /** A tap on the park, on a phone: steer for that spot (cancelled by the stick or the keys). */
  steerTo(x: number, z: number): void {
    if (this.stage === 'leap' || this.stage === 'float') this.steerTarget = { x, z };
  }

  update(context: FrameContext): void {
    const dt = context.dt;
    if (this.stage === 'done' || dt <= 0) return;
    this.dt = dt;
    if (this.hopUp(dt, context.elapsed)) return;
    this.t += dt;
    // Down since the last frame: hers again at once, the chutes falling on behind her.
    if (this.stage === 'down') {
      this.finish();
      return;
    }

    // The chute: once she is clear, or must, it starts to fill, with a pop.
    if (this.openedAt === null && this.t >= CHUTE_OPENS_AFTER) this.openIfTime(dt);
    const filling = this.openedAt === null ? 0 : clamp01((this.t - this.openedAt) / CHUTE_FILL_SECONDS);
    this.open = filling <= 0 ? 0 : Math.min(CHUTE_POP, smoothstep(0, 1, filling) + Math.sin(Math.PI * filling) * (CHUTE_POP - 1) * 2);
    if (this.stage === 'leap' && filling >= 1) this.stage = 'float';

    this.steerHer(context, dt);
    this.lookAhead(dt);

    // Down: the fall, eased by the chute to a float, slowed for a soft landing,
    // and held while the drift still has to get somewhere that will do.
    const floor = this.floorNow;
    const over = this.height - floor;
    let wanted = -(over < FLARE_HEIGHT ? TOUCHDOWN_SPEED + (FLOAT_SPEED - TOUCHDOWN_SPEED) * clamp01(over / FLARE_HEIGHT) : FLOAT_SPEED);
    const target = this.guideTo;
    if (target) {
      // No faster down than she can get across to it.
      const across = Math.hypot(target.x - this.ground.x, target.z - this.ground.z);
      const time = across / GUIDE_SPEED;
      if (time > 0.05) wanted = Math.max(wanted, -Math.max(0.15, (over - OVER_THINGS) / time));
      // Held up only over ground that will not do. Over ground that will, down
      // she comes: held whenever there was a spot to steer to — and low down
      // there always is one — she hovered here for good (Jim, 25 Dec 2026:
      // "it is currently impossible to land").
      if (over < OVER_THINGS + 0.25 && landingRefusal(this.ask, this.ground.x, this.ground.z) !== null) {
        wanted = Math.max(wanted, 0);
        // On her spot and it will not do after all: pick another.
        if (this.spot && across < 0.02) this.spot = null;
      }
    }
    // Nor before her line is down with her: one still over a roof was set on the ground out of the air.
    if (this.spot && this.t < this.spotAt + WAITS_AT_MOST && this.drops.some((drop) => drop.height > this.height + WAITS_AT)) {
      wanted = Math.max(wanted, Math.min(0, -(over - WAITS_AT) / 0.5));
    }
    this.fall(dt, wanted);
    // Never down into what is under her: over a tree or a roof she floats over it.
    if (this.height < floor + (floor > 0 ? OVER_THINGS : 0)) {
      this.height = floor + (floor > 0 ? OVER_THINGS : 0);
      this.rise = Math.max(0, this.rise);
    }

    // Her line, round her and coming down with her.
    this.moveDrops(dt);

    if (this.height <= 0.001 && floor <= 0 && this.stage === 'float') {
      if (landingRefusal(this.ask, this.ground.x, this.ground.z) === null) {
        this.height = 0;
        this.stage = 'down';
        this.spot = { x: this.ground.x, z: this.ground.z };
        for (const drop of this.drops) drop.height = 0;
      } else {
        // Never here: hold just off the ground and drift on to the spot.
        this.height = 0.05;
        this.rise = 0;
        this.lookIn = 0;
      }
    }
    this.draw(context.elapsed, this.stage === 'down' ? 0 : 1);
  }

  /** Is it time for the chute: is she clear of the balloon, or is there only just the height left to slow her? */
  private openIfTime(dt: number): void {
    liftFromGround(this.ground.x, this.ground.z, this.height, _at);
    const gap = this.gap?.(_at) ?? Infinity;
    const down = Math.max(0, -this.rise);
    let floor = this.floorNow;
    // The tallest of what she will be over while it slows her.
    for (let s = 0.4; s <= SLOWS_WITHIN; s += 0.4) floor = Math.max(floor, this.floorUnder(this.ground.x + this.carry.x * s, this.ground.z + this.carry.z * s, LANDING_ROOM));
    const left = this.height - floor - down * dt;
    if (gap < CLEAR_OF_THE_BALLOON && left > heightToSlow(this.rise) + ROOM_TO_LAND) return;
    this.openedAt = this.t;
    this.opened = { gap, speed: down, height: this.height, after: this.t, over: floor };
  }

  /** A frame of coming down: gravity and the air on her body, handed over to the chute as it fills. */
  private fall(dt: number, wanted: number): void {
    const steps = Math.max(1, Math.ceil(dt / FALL_STEP));
    const step = dt / steps;
    for (let i = 1; i <= steps; i += 1) {
      const since = this.openedAt === null ? 0 : this.t - dt + i * step - this.openedAt;
      const free = 1 - clamp01(since / CHUTE_FILL_SECONDS);
      const sideX = this.carry.x - this.air.x;
      const sideZ = this.carry.z - this.air.z;
      const drag = (FALL / FALLS_AT_MOST ** 2) * Math.hypot(sideX, sideZ, this.rise) * free * step;
      this.carry.x -= sideX * drag;
      this.carry.z -= sideZ * drag;
      this.rise -= this.rise * drag + FALL * free * step;
      if (this.openedAt !== null) this.rise += chutePull(this.rise, wanted, since) * step;
      if (this.blocked) this.rise = Math.max(this.rise, LIFT_OVER);
      this.height += this.rise * step;
    }
    // Onto her front as she falls, and swung upright under the canopy.
    const lies = this.openedAt === null && this.t > LIES_AFTER ? 1 : 0;
    this.lying += (lies - this.lying) * (1 - Math.exp(-(lies ? LIES_DOWN_IN : 2 * LIES_DOWN_IN) * dt));
  }

  /** Let go (`Player.letGo`: "Next day", a check): down at once on the nearest spot that will do, her line with her. */
  landNow(): void {
    if (this.stage === 'done') return;
    const spot = nearestLanding(this.ask, this.ground.x, this.ground.z, SEARCH_REACH * 2) ?? this.ground;
    this.ground.x = spot.x;
    this.ground.z = spot.z;
    this.height = 0;
    this.spot = { x: spot.x, z: spot.z };
    this.finish();
  }

  /** Every chute of the jump, let go as they came down, for whoever draws them falling (`BalloonRide`). */
  fallen(): FallenChute[] {
    const fallen: FallenChute[] = [{ chute: this.chute, wearer: this.wearer }];
    for (const drop of this.drops) if (drop.chute && drop.wearer) fallen.push({ chute: drop.chute, wearer: drop.wearer });
    return fallen;
  }

  /** Her steering: the stick or the keys, camera-relative; else a tapped spot; else none. */
  private steerHer(context: FrameContext, dt: number): void {
    const input = context.input;
    const f = context.cameraForward;
    // Right on the screen, along the ground: the camera's forward turned a
    // quarter to the right (`screenBasis`: right = (−up.z, up.x)).
    const rx = -f.z;
    const rz = f.x;
    let wx = (rx * input.moveX + f.x * input.moveY) * STEER_SPEED;
    let wz = (rz * input.moveX + f.z * input.moveY) * STEER_SPEED;
    if (this.spot || this.leaving !== null) {
      // Coming in to land, or guided off a roof: she coasts to her spot ({@link lookAhead}).
      wx = 0;
      wz = 0;
    } else if (Math.hypot(input.moveX, input.moveY) > 0.05) {
      this.steerTarget = null;
    } else if (this.steerTarget) {
      const dx = this.steerTarget.x - this.ground.x;
      const dz = this.steerTarget.z - this.ground.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.4) this.steerTarget = null;
      else {
        const pace = Math.min(STEER_SPEED, d * 1.5);
        wx = (dx / d) * pace;
        wz = (dz / d) * pace;
      }
    }
    const k = 1 - Math.exp(-STEER_RESPONSE * dt);
    this.steer.x += (wx - this.steer.x) * k;
    this.steer.z += (wz - this.steer.z) * k;
    // The leap's push and the balloon's pace fade once the chute holds her.
    const drag = Math.exp(-CARRY_DRAG * clamp01(this.open) * dt);
    this.carry.x *= drag;
    this.carry.z *= drag;

    let vx = this.steer.x + this.carry.x;
    let vz = this.steer.z + this.carry.z;
    const target = this.guideTo;
    if (target && this.stage === 'float') {
      // Steered to the spot: nothing she does takes her further from it, and
      // the drift gets her there before her feet are down.
      const dx = target.x - this.ground.x;
      const dz = target.z - this.ground.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4) {
        const ux = dx / d;
        const uz = dz / d;
        const along = vx * ux + vz * uz;
        if (along < 0) {
          vx -= along * ux;
          vz -= along * uz;
        }
        const over = Math.max(0.3, this.height - this.floorNow);
        const time = Math.max(0.35, over / FLOAT_SPEED - 0.3);
        // All the way there, not ever nearer: beside the spot may be ground that will not do.
        const pace = Math.min(GUIDE_SPEED, Math.max(ARRIVE_SPEED, d / time), d / Math.max(dt, 1e-3));
        const pull = Math.max(0, pace - Math.max(0, along));
        vx += ux * pull;
        vz += uz * pull;
      }
    }
    // Never into the side of anything standing higher than her feet: steered at
    // it, she stays out and comes down beside it; on the way to her spot, she
    // is lifted over it first.
    // Her speed is hers, up where she is: over the round ground it is less.
    const below = groundRadiusAt(this.ground.x, this.ground.z);
    const overGround = (below / (below + this.height)) * dt;
    const nextX = this.ground.x + vx * overGround;
    const nextZ = this.ground.z + vz * overGround;
    const nextFloor = this.floorUnder(nextX, nextZ, LANDING_ROOM);
    const wall = nextFloor > this.floorNow && this.height < nextFloor + OVER_THINGS - 0.05;
    this.blocked = wall && target !== null;
    if (!wall) {
      this.ground.x = nextX;
      this.ground.z = nextZ;
      this.floorNow = nextFloor;
    }
    // She turns to face the way she is drifting, unhurried.
    if (this.openedAt === null) {
      // …but falling, she turns her back to whoever is watching, and all of the star she makes is seen.
      if (this.t > PETS_OUT_AT) this.facing += angleDelta(this.facing, Math.atan2(f.x, f.z)) * Math.min(1, TURNS_FALLING * dt);
    } else if (Math.hypot(vx, vz) > 0.5) this.facing += angleDelta(this.facing, Math.atan2(vx, vz)) * Math.min(1, 2 * dt);
  }

  /**
   * **Where she is heading, and whether it will do** — asked a few times a
   * second, and every frame once she is low. Where she would come down will do:
   * nothing to steer. Where it will not: the nearest spot that will, and the
   * drift steered there ({@link steerHer}).
   *
   * **It always ends on the ground.** Close to the ground she picks her spot
   * and keeps it. Close over a roof or a tree she is guided off it to the
   * nearest good spot, and has the steering back only once she is too low to
   * be steered onto it again — given it back at the edge, a stick held towards
   * the roof kept her on it for good. After {@link LONGEST_FREE} she picks a
   * spot from wherever she is.
   */
  private lookAhead(dt: number): void {
    if (this.stage !== 'float' || this.spot) return;
    const floor = this.floorNow;
    const low = this.height < COMMIT_HEIGHT || this.t > LONGEST_FREE;
    if (this.leaving !== null) {
      this.leaving = Math.max(this.leaving, floor);
      if (!low && this.height > this.leaving - CLEAR_BELOW) return;
      this.leaving = null;
    }
    const onTop = floor > 0 && this.height - floor < COMMIT_HEIGHT;
    this.lookIn -= dt;
    if (this.lookIn > 0 && !low && !onTop) return;
    this.lookIn = LOOK_EVERY;
    // Where she comes down if she drifts on as she is going — low, where she
    // coasts to with nothing more steered.
    const coasting = low || onTop;
    const ahead = Math.min(1.5, this.height / FLOAT_SPEED);
    const px = this.ground.x + (coasting ? this.steer.x / STEER_RESPONSE + this.carry.x / CARRY_DRAG : (this.steer.x + this.carry.x) * ahead);
    const pz = this.ground.z + (coasting ? this.steer.z / STEER_RESPONSE + this.carry.z / CARRY_DRAG : (this.steer.z + this.carry.z) * ahead);
    if (landingRefusal(this.ask, px, pz) === null) {
      this.guideTo = coasting ? { x: px, z: pz } : null;
    } else {
      // The spot she is already making for is kept while it is about as near as it was.
      const kept = this.guideTo;
      if (coasting || !kept || Math.hypot(kept.x - px, kept.z - pz) > this.guideFrom + 3) {
        const found =
          nearestLanding(this.ask, px, pz, SEARCH_REACH, LANDING_ROOM, null, this.ground) ??
          kept ??
          nearestLanding(this.ask, px, pz, SEARCH_REACH * 4, LANDING_ROOM, null, this.ground);
        // With room for her line too, asked now: found out low down, she was lifted back over a ride to another.
        this.guideTo = found && !low ? this.roomyNear(found).hers : found;
        if (this.guideTo) this.guideFrom = Math.hypot(this.guideTo.x - px, this.guideTo.z - pz);
      }
    }
    if (!this.guideTo) return;
    if (low) this.commit(this.guideTo);
    else if (onTop) this.leaving = floor;
  }

  /**
   * The nearest spot to this one with a spot near it for each of her line, none
   * on another. One with no room round it for them — a gap under a slide — is
   * passed over for the next nearest that has it.
   */
  private roomyNear(spot: { x: number; z: number }): { hers: { x: number; z: number }; theirs: ({ x: number; z: number } | null)[] } {
    let hers = { x: spot.x, z: spot.z };
    let theirs = this.spotsRound(hers);
    const tight = [hers];
    while (theirs.includes(null) && tight.length < TIGHT_SPOTS) {
      const next = nearestLanding(this.ask, spot.x, spot.z, SEARCH_REACH, LANDING_ROOM, { spots: tight, apart: LANDED_TOGETHER / 2 });
      if (!next) break;
      const round = this.spotsRound(next);
      if (!round.includes(null)) {
        hers = next;
        theirs = round;
        break;
      }
      tight.push(next);
    }
    return { hers, theirs };
  }

  /** Low enough to pick: her spot, and one for each of her line. */
  private commit(spot: { x: number; z: number }): void {
    const { hers, theirs } = this.roomyNear(spot);
    this.spot = hers;
    this.spotAt = this.t;
    this.guideTo = hers;
    const taken = [hers, ...theirs.filter((found) => found !== null)];
    for (let slot = 0; slot < this.drops.length; slot += 1) {
      const drop = this.drops[slot]!;
      let found = theirs[slot] ?? nearestLanding(this.ask, hers.x, hers.z, SEARCH_REACH, PET_LANDING_ROOM, { spots: taken, apart: LANDED_APART });
      if (found && this.wayTowards(drop.ground, found, drop.height) !== found) {
        // Something tall between it and its spot: one on its own side, near enough to her.
        const near = nearestLanding(this.ask, drop.ground.x, drop.ground.z, LANDED_TOGETHER, PET_LANDING_ROOM, { spots: taken, apart: LANDED_APART }, hers);
        if (near && Math.hypot(near.x - hers.x, near.z - hers.z) <= LANDED_TOGETHER) found = near;
      }
      drop.spot = found;
      if (found && found !== theirs[slot]) taken.push(found);
    }
  }

  /** A spot for each of her line round (x, z), within {@link LANDED_TOGETHER} of it; null for each there is no room for. */
  private spotsRound(hers: { x: number; z: number }): ({ x: number; z: number } | null)[] {
    const taken = [hers];
    return this.drops.map((_, slot) => {
      const want = this.clearOfWalls(this.slotGround(slot, hers.x, hers.z), COMMIT_HEIGHT, hers);
      const found =
        nearestLanding(this.ask, want.x, want.z, 4, PET_LANDING_ROOM, { spots: taken, apart: LANDED_APART }, hers) ??
        nearestLanding(this.ask, hers.x, hers.z, LANDED_TOGETHER, PET_LANDING_ROOM, { spots: taken, apart: LANDED_APART });
      if (found) taken.push(found);
      return found;
    });
  }

  /** Each of her line: towards its place round her, or its own spot once she has picked hers, and down. */
  private moveDrops(dt: number): void {
    const out = this.t > PETS_OUT_AT;
    const k = out ? 1 - Math.exp(-3 * dt) : 1;
    if (this.stage === 'float') this.lineFrom += angleDelta(this.lineFrom, this.facing + Math.PI) * Math.min(1, LINE_TURNS * dt);
    for (let slot = 0; slot < this.drops.length; slot += 1) {
      const drop = this.drops[slot]!;
      if (!out) {
        drop.ground.x = this.ground.x;
        drop.ground.z = this.ground.z;
        drop.height = this.height;
        drop.floor = this.floorNow;
        continue;
      }
      // Falling, it falls as she does.
      if (this.stage === 'leap') drop.height += this.rise * dt;
      const goal = drop.spot ?? this.clearOfWalls(this.slotGround(slot, this.ground.x, this.ground.z), drop.height);
      // Never into the side of anything, as she never is ({@link steerHer}): it
      // waits beside it and is lifted over. It went straight in, and came out on
      // top the same frame: up a 26 m tower, and into its spire (29 Dec 2026).
      const nextX = drop.ground.x + (goal.x - drop.ground.x) * k;
      const nextZ = drop.ground.z + (goal.z - drop.ground.z) * k;
      const floor = this.floorUnder(nextX, nextZ, PET_LANDING_ROOM);
      const wall = floor > drop.floor && drop.height < floor + OVER_THINGS - 0.05;
      const settled = drop.spot !== null && Math.hypot(drop.spot.x - nextX, drop.spot.z - nextZ) < 0.15;
      const wanted = drop.spot && settled ? Math.min(this.height, Math.max(0, this.height - PETS_BELOW)) : Math.max(0.6, this.height - PETS_BELOW);
      const down = (wanted - drop.height) * k;
      const height = Math.max(floor > 0 ? floor + OVER_THINGS : 0, drop.height + (this.stage === 'leap' ? down : Math.max(down, -PET_COMES_DOWN * dt)));
      if (wall || (floor > 0 && this.meetsSolid(nextX, nextZ, height))) {
        drop.height = Math.max(drop.floor > 0 ? drop.floor + OVER_THINGS : 0, drop.height + LIFT_OVER * dt);
        continue;
      }
      drop.ground.x = nextX;
      drop.ground.z = nextZ;
      drop.floor = floor;
      drop.height = height;
      if (!this.spot) drop.height = Math.max(drop.height, 0.6);
    }
  }

  /** Is a pet's body there in something solid? The tip of a spire is too thin for {@link floorUnder}'s rays. */
  private meetsSolid(x: number, z: number, height: number): boolean {
    liftFromGround(x, z, height, _at);
    return !this.ask.physics.standsClear(PET_BODY, _at.x, _at.y, _at.z);
  }

  /** `to`, or beside a wall as far out towards it from `from` (her) as nothing stands higher than a pet at `height`: her line draws in to her. */
  private clearOfWalls(to: { x: number; z: number }, height: number, from: { readonly x: number; readonly z: number } = this.ground): { x: number; z: number } {
    return this.floorUnder(to.x, to.z, PET_LANDING_ROOM) + OVER_THINGS <= height ? to : this.wayTowards(from, to, height);
  }

  /** How far a pet at `height` floats straight from one to the other before anything is in its way: `to` itself with nothing. */
  private wayTowards(from: { readonly x: number; readonly z: number }, to: { x: number; z: number }, height: number): { x: number; z: number } {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const steps = Math.ceil(Math.hypot(dx, dz) / 0.6);
    for (let i = 1; i <= steps; i += 1) {
      const floor = this.floorUnder(from.x + (dx * i) / steps, from.z + (dz * i) / steps, PET_LANDING_ROOM);
      if (floor > 0 && floor + OVER_THINGS > height) return { x: from.x + (dx * (i - 1)) / steps, z: from.z + (dz * (i - 1)) / steps };
    }
    return to;
  }

  /** Where the `slot`-th of her line floats, as a ground point, round her at (x, z). */
  private slotGround(slot: number, x: number, z: number): { x: number; z: number } {
    let index = slot;
    for (const ring of SLOT_RINGS) {
      if (index < ring.count) {
        const side = index === 0 ? 0 : Math.ceil(index / 2) * (index % 2 === 1 ? 1 : -1);
        const bearing = this.lineFrom + side * ring.spread;
        return { x: x + Math.sin(bearing) * ring.distance, z: z + Math.cos(bearing) * ring.distance };
      }
      index -= ring.count;
    }
    return { x, z };
  }

  /**
   * How high over the ground at (x, z) the top of anything there stands,
   * metres; 0 over open ground — and over anything the landing rule lets her
   * stand among ({@link KNEE_HIGH}: a tuft, a path's edge), which counted as
   * something to float over would keep her off ground she may land on.
   */
  private floorUnder(x: number, z: number, room: number): number {
    const top = this.ask.drawn.topUnder(x, z, room);
    const over = Number.isFinite(top) ? top - groundRadiusAt(x, z) : 0;
    return over > KNEE_HIGH ? over : 0;
  }

  /** The lean of the ground at a spot, faced her way, in {@link _frame}: read from its position, so that first. */
  private leanAt(spot: { readonly x: number; readonly z: number }): void {
    groundPoint(spot.x, spot.z, _frame.position);
    faceOnGround(_frame, this.facing);
  }

  /** Her drawn where she is, swaying under her chute, and her line under theirs. */
  private draw(elapsed: number, swaying: number): void {
    const sway = SWAY * swaying * clamp01(this.open);
    // Turned to face her drift on the ground's own lean, then swung about a point
    // over her head — so her feet swing and the chute stays put.
    this.leanAt(this.ground);
    _turn.copy(_frame.quaternion);
    _swayAxis.set(1, 0, 0).applyQuaternion(_turn);
    _sway.setFromAxisAngle(_swayAxis, Math.sin(elapsed * SWAY_RATE) * sway);
    _turn.premultiply(_sway);
    _swayAxis.set(0, 0, 1).applyQuaternion(_frame.quaternion);
    _sway.setFromAxisAngle(_swayAxis, Math.sin(elapsed * SWAY_RATE * 0.7 + 1) * sway * 0.5);
    _turn.premultiply(_sway);
    liftFromGround(this.ground.x, this.ground.z, this.height + SWINGS_ABOUT, _hands);
    // flat-ok: her own up, turned with her by the sway — the hang from over her head to her feet
    _hang.set(0, SWINGS_ABOUT, 0).applyQuaternion(_turn);
    _at.copy(_hands).sub(_hang);
    if (this.lying > 0.001) {
      // flat-ok: laid on her front about her own middle, in her own frame
      _at.add(_hang.set(0, HER_MIDDLE, 0).applyQuaternion(_turn));
      _swayAxis.set(1, 0, 0).applyQuaternion(_turn);
      _turn.premultiply(_sway.setFromAxisAngle(_swayAxis, LIES_FORWARD * this.lying));
      _at.sub(_hang.set(0, HER_MIDDLE, 0).applyQuaternion(_turn)); // flat-ok: as above
    }
    const player = this.player;
    player.ridePosture = this.basket ? 'thrilled' : this.openedAt === null ? 'falling' : this.stage === 'down' ? 'walking' : 'hanging';
    player.setScriptedWalk(0);
    player.setRideFrame(_at, _turn, this.facing);
    // The canopy stands over her on the ground's own lean, not swinging with
    // her: she swings under it.
    this.wearer.straps(_left, _right);
    this.chute.hang(this.dt, _hands, _frame.quaternion, this.open, _left, _right);
    if (this.pets) {
      const carried = this.pets.carryUnderChutes(this.seatFor);
      this.petsCarried = Math.max(this.petsCarried, carried);
      for (const drop of this.drops) {
        if (!drop.chute || !drop.wearer) continue;
        liftFromGround(drop.ground.x, drop.ground.z, drop.height + drop.wearer.height, _hands);
        drop.wearer.straps(_left, _right);
        this.leanAt(drop.ground);
        drop.chute.hang(this.dt, _hands, _frame.quaternion, this.open, _left, _right);
      }
    }
  }

  /** The `slot`-th of her line's seat this frame: under its chute, at its own place round her. */
  private seatPet(slot: number, seat: CompanionSeat): void {
    while (this.drops.length <= slot) {
      // Out of her backpack: from her, out to its place.
      const wearer = this.pets?.chuteWearer(this.drops.length) ?? null;
      const chute = wearer ? new Chute(petChute(wearer.chuteScale, wearer.chuteColours)) : null;
      if (chute) this.group.add(chute.root);
      wearer?.wearPack('flying');
      this.drops.push({ ground: { x: this.ground.x, z: this.ground.z }, height: Math.max(0, this.height), floor: this.floorNow, spot: null, wearer, chute });
      if (this.spot) this.commit(this.spot);
    }
    const drop = this.drops[slot]!;
    const sway = SWAY * clamp01(this.open) * (this.stage === 'down' ? 0 : 1);
    liftFromGround(drop.ground.x, drop.ground.z, drop.height, _at);
    seat.x = _at.x;
    seat.y = _at.y;
    seat.z = _at.z;
    seat.facing = this.facing;
    this.leanAt(drop.ground);
    _swayAxis.set(1, 0, 0).applyQuaternion(_frame.quaternion);
    _sway.setFromAxisAngle(_swayAxis, Math.sin(this.t * SWAY_RATE * 1.2 + slot) * sway);
    seat.turn.copy(_frame.quaternion).premultiply(_sway);
    // On its front too, as she falls.
    if (this.lying > 0.001) seat.turn.premultiply(_sway.setFromAxisAngle(_swayAxis, LIES_FORWARD * this.lying));
  }

  /** On her feet: the ride over, handed back on her spot. */
  private finish(): void {
    if (this.stage === 'done') return;
    this.stage = 'done';
    for (const { chute, wearer } of this.fallen()) {
      chute.letGo();
      wearer.wearPack('landed');
    }
    const player = this.player;
    if (player.riding) {
      liftFromGround(this.ground.x, this.ground.z, 0, _at);
      player.endRide({ x: _at.x, y: _at.y, z: _at.z, facing: this.facing });
    }
    this.onLanded?.();
  }
}

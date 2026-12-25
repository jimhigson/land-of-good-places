import { Group, Quaternion, Vector3, type Object3D } from 'three';
import { createAxolotlPet } from '../art/models/pets';
import type { AxolotlFigure } from '../art/models/axolotlPet';
import { dressForSeason } from '../art/models/petClothes';
import { createFaceLife, type FaceLife } from '../art/style/faceLife';
import { playPlip, playPloosh } from '../art/effects/waterSplash';
import { PLAYER_RADIUS } from '../core/constants';
import { Rng } from '../core/mathUtils';
import { gameStore } from '../state';
import { BOWL_RADIUS, FOUNTAIN_RIM_RADIUS, OPEN_WATER_RADIUS, WATER_HEIGHT, type Fountain } from './Fountain';
import { CATCH_KEEP_RADIUS, CHASE_SECONDS, type CatchRun } from './building/WildPets';
import { AXOLOTL_PET, ownsAxolotl } from './building/shops/axolotlPet';

/**
 * **The axolotl swimming in the fountain** (#1070), until she catches it.
 *
 * Jim, 25 Dec 2026: *"Let's put an axolotl that lives in the fountain in the
 * middle of the lake and be captured as your pet!"*
 *
 * It is caught as every wild pet is (`WildPets`): "Catch it!" is up whenever she
 * is near, and pressing it always catches. What is its own is where it lives. A
 * ring of water a few metres across is no place for a chase, so instead of
 * running away it is curious: it swims round, stops, and comes to the side she
 * is on to look at her over the rim. Pressed, it swims to her side, she runs to
 * the rim, and it leaps out into her arms.
 *
 * **It keeps to the water by construction**: it is a bearing and a distance from
 * the middle, and the distance never leaves {@link SWIM_IN}–{@link SWIM_OUT},
 * which leave its whole reach clear of the bowl and its falling water on one
 * side and the rim on the other. Everything here is in the fountain's own
 * frame, which leans with the ground; only {@link worldOf} and {@link meet}
 * cross into the world.
 *
 * A lazy chunk (`fountainAxolotlHome.ts` fetches it).
 */

/** The furthest any of it gets from its middle however it swims, metres: `check:fountain-axolotl` measures it. */
export const AXOLOTL_REACH = 0.74;
/** How near the middle and how near the rim its own middle may be. */
export const SWIM_IN = BOWL_RADIUS + AXOLOTL_REACH;
export const SWIM_OUT = OPEN_WATER_RADIUS - AXOLOTL_REACH;

/** Its feet hang this far under the water's top, so its face and gills are out of it. */
const FLOAT_DEPTH = 0.42;
/** Peeping over the edge: how far it rises, and how far back it tips its nose. */
const PEEP_LIFT = 0.2;
const PEEP_TIP = 0.5;

const CRUISE = 1.1;
const HURRY = 4.2;
/** How fast it turns, radians a second. */
const TURN = 4.5;

/** She is near enough to be interesting this far from the middle of the fountain, metres. */
const CURIOUS_WITHIN = 13;
/** How often it comes to look at her when she is, 0 to 1. */
const CURIOUS = 0.65;
/** How often it peeps over the edge with nobody about. */
const PEEPS = 0.35;
/** It stops short of a child who is in the water with it, metres. */
const SHY = 1.5;

const LEAP_SECONDS = 0.6;
const LEAP_HEIGHT = 1.7;
/** Where she stands to catch it, from the middle: against the rim, not in it. */
const CATCH_STAND = FOUNTAIN_RIM_RADIUS + 0.75 + PLAYER_RADIUS;

type Doing = 'swim' | 'rest' | 'peep' | 'come' | 'leap';

/** The turn from `from` to `to` the short way round. */
function turnBetween(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export class FountainAxolotl {
  /** Hung in the fountain's own frame by its home. */
  readonly root = new Group();
  catchRun: CatchRun | null = null;

  private readonly fountain: Fountain;
  private readonly pet: AxolotlFigure;
  private readonly face: FaceLife;
  private readonly rng = new Rng(0xa201);

  private doing: Doing = 'rest';
  private age = 0;
  private until = 1;
  /** Where it is: how far round (atan2(x, z)) and how far out. */
  private bearing: number;
  private out = SWIM_OUT;
  private toBearing = 0;
  private toOut = SWIM_OUT;
  /** What it does on getting there. */
  private then: 'rest' | 'peep' = 'rest';
  private facing: number;
  /** Eased 0 to 1. */
  private effort = 0;
  private peep = 0;
  private wave = 0;
  private rippleIn = 0;
  private running = false;
  private readonly leapFrom = new Vector3();
  private readonly her = new Vector3();
  private readonly at = new Vector3();
  private readonly intoFrame = new Quaternion();

  /** `near`: where she is, so it is first seen on her side. */
  constructor(fountain: Fountain, near: Readonly<Vector3>) {
    this.fountain = fountain;
    this.pet = createAxolotlPet();
    dressForSeason(AXOLOTL_PET.id, this.pet);
    this.face = createFaceLife((expression) => this.pet.setExpression(expression));
    this.root.add(this.pet.root);
    this.meet(near);
    this.bearing = this.herBearing + 0.7;
    this.facing = this.bearing - Math.PI / 2;
    this.place();
  }

  /** The animal itself, which is what moves: `root` stays put. */
  get body(): Object3D {
    return this.pet.root;
  }
  get height(): number {
    return this.pet.height;
  }
  /** What it is up to, for the checks. */
  get state(): Doing {
    return this.doing;
  }
  /** Whether "Catch it!" may be offered: not once she has pressed it. */
  get catchable(): boolean {
    return this.doing !== 'come' && this.doing !== 'leap';
  }

  /** Where it is, in the world. */
  worldOf(out: Vector3): Vector3 {
    return out.copy(this.pet.root.position).applyQuaternion(this.fountain.group.quaternion).add(this.fountain.centre);
  }

  /** One drawn frame. `playerPosition` is hers, in the world. True once it is hers and there is nothing left here. */
  update(dt: number, elapsed: number, playerPosition: Readonly<Vector3>): boolean {
    this.meet(playerPosition);
    this.age += dt;
    switch (this.doing) {
      case 'swim':
        if (this.swim(dt, CRUISE) || this.metHer()) this.settle(this.then);
        break;
      case 'rest':
      case 'peep':
        this.look(dt);
        if (this.age >= this.until) this.choose();
        break;
      case 'come':
        this.come(dt);
        break;
      case 'leap':
        if (this.leap()) return true;
        break;
    }
    const swimming = this.doing === 'swim' ? 0.55 : this.doing === 'come' ? 1 : this.doing === 'leap' ? 0.8 : 0.15;
    const ease = 1 - Math.exp(-dt * 4);
    this.effort += (swimming - this.effort) * ease;
    this.peep += ((this.doing === 'peep' ? 1 : 0) - this.peep) * ease;
    this.wave += ((this.doing === 'peep' || this.doing === 'come' ? 1 : this.doing === 'rest' ? 0.5 : 0.1) - this.wave) * ease;
    this.pet.setSwimming(this.effort, this.wave);
    this.pet.update?.(dt, elapsed);
    this.face.update(dt, this.doing === 'swim' || this.doing === 'rest' ? 'neutral' : 'happy');
    if (this.doing !== 'leap') this.place(elapsed);
    return false;
  }

  /** **She pressed "Catch it!"**: it is hers, whatever happens to the run. */
  beginCatch(): void {
    if (!this.catchable) return;
    this.start('come');
    const herOut = Math.hypot(this.her.x, this.her.z);
    this.toBearing = this.herBearing;
    this.toOut = Math.min(SWIM_OUT, Math.max(SWIM_IN, herOut));
    if (herOut < CATCH_STAND + 0.3 || !this.catchRun) return;
    // Straight in to the rim on the side she is on, so nothing of the fountain is in her way.
    const stand = new Vector3(this.her.x, 0, this.her.z)
      .multiplyScalar(CATCH_STAND / herOut)
      .applyQuaternion(this.fountain.group.quaternion)
      .add(this.fountain.centre);
    this.running = true;
    if (!this.catchRun.start(stand.x, stand.z, () => (this.running = false))) this.running = false;
  }

  /** She has gone (a door, a ride) before it reached her: back to swimming, and it can be caught again. */
  letGo(): void {
    if (this.catchable) return;
    this.stopHer();
    this.pet.root.scale.setScalar(1);
    this.settle('rest');
    this.place();
  }

  dispose(): void {
    this.stopHer();
    this.root.removeFromParent();
    this.pet.dispose?.();
  }

  // ------------------------------------------------------------- internals

  private get herBearing(): number {
    return Math.atan2(this.her.x, this.her.z);
  }

  /** Her position in the fountain's frame. */
  private meet(world: Readonly<Vector3>): void {
    this.her.copy(world).sub(this.fountain.centre);
    this.her.applyQuaternion(this.intoFrame.copy(this.fountain.group.quaternion).invert());
  }

  private start(doing: Doing, until = 0): void {
    this.doing = doing;
    this.age = 0;
    this.until = until;
  }

  private settle(as: 'rest' | 'peep'): void {
    this.start(as, as === 'peep' ? this.rng.range(3, 5) : this.rng.range(1.2, 2.8));
  }

  /** Somewhere else to be: often her side of the pool, if she is about. */
  private choose(): void {
    const away = Math.hypot(this.her.x, this.her.z);
    const inWithIt = away < OPEN_WATER_RADIUS;
    const curious = !inWithIt && away < CURIOUS_WITHIN && this.rng.range(0, 1) < CURIOUS;
    if (curious) {
      // A little to one side of her, so she is not standing in front of it.
      this.toBearing = this.herBearing + this.rng.range(0.3, 0.55) * (this.rng.range(0, 1) < 0.5 ? -1 : 1);
      this.then = 'peep';
    } else {
      this.toBearing = this.bearing + this.rng.range(0.7, 2.4) * (this.rng.range(0, 1) < 0.5 ? -1 : 1);
      // With a child in the water, off round the other way from her.
      if (inWithIt) this.toBearing = this.bearing - Math.sign(turnBetween(this.bearing, this.herBearing)) * this.rng.range(0.7, 1.8);
      this.then = this.rng.range(0, 1) < PEEPS ? 'peep' : 'rest';
    }
    this.toOut = this.then === 'peep' ? SWIM_OUT : this.rng.range(SWIM_IN, SWIM_OUT);
    this.start('swim');
  }

  /** A stroke towards where it is going, round the bowl. True once there. */
  private swim(dt: number, speed: number): boolean {
    const turn = turnBetween(this.bearing, this.toBearing);
    const step = Math.min(Math.abs(turn), (speed * dt) / this.out);
    const slide = Math.max(-speed * 0.5 * dt, Math.min(speed * 0.5 * dt, this.toOut - this.out));
    this.bearing += Math.sign(turn) * step;
    this.out = Math.min(SWIM_OUT, Math.max(SWIM_IN, this.out + slide));
    if (step > 1e-6 || Math.abs(slide) > 1e-6) {
      // The way it is going: along the ring, and in or out across it.
      const along = Math.sign(turn) * step * this.out;
      this.turnTo(this.bearing + Math.atan2(along, slide), dt);
    }
    this.rippleIn -= dt * speed;
    if (this.rippleIn <= 0) {
      this.rippleIn = 1.5;
      this.fountain.splashAt(Math.sin(this.bearing) * this.out, Math.cos(this.bearing) * this.out, false);
    }
    return Math.abs(turn) - step < 0.02 && Math.abs(this.toOut - this.out) < 0.05;
  }

  /** About to swim into a child in the water. */
  private metHer(): boolean {
    if (Math.hypot(this.her.x, this.her.z) > OPEN_WATER_RADIUS) return false;
    if (Math.hypot(this.her.x - this.pet.root.position.x, this.her.z - this.pet.root.position.z) > SHY) return false;
    return turnBetween(this.bearing, this.herBearing) * turnBetween(this.bearing, this.toBearing) > 0;
  }

  /** Stopped: turned to her if she is near, or out over the edge if it is peeping. */
  private look(dt: number): void {
    const near = Math.hypot(this.her.x, this.her.z) < CURIOUS_WITHIN;
    if (near) this.turnTo(Math.atan2(this.her.x - this.pet.root.position.x, this.her.z - this.pet.root.position.z), dt);
    else if (this.doing === 'peep') this.turnTo(this.bearing, dt);
  }

  private turnTo(facing: number, dt: number): void {
    const turn = turnBetween(this.facing, facing);
    this.facing += Math.sign(turn) * Math.min(Math.abs(turn), TURN * dt);
  }

  private come(dt: number): void {
    // To wherever she has got to: she is running too.
    this.toBearing = this.herBearing;
    const there = this.swim(dt, HURRY);
    if (there) this.look(dt);
    // The longest a press may take, as for every wild pet.
    const late = this.age >= CHASE_SECONDS;
    if (!late && (!there || this.running)) return;
    if (Math.hypot(this.her.x, this.her.z) > OPEN_WATER_RADIUS + CATCH_KEEP_RADIUS) {
      this.letGo();
      return;
    }
    this.stopHer();
    this.leapFrom.copy(this.pet.root.position);
    this.fountain.splashAt(this.leapFrom.x, this.leapFrom.z, true);
    playPloosh();
    this.start('leap');
  }

  /** Up out of the water, over the rim and into her arms. True, and hers, when it lands. */
  private leap(): boolean {
    const t = Math.min(1, this.age / LEAP_SECONDS);
    const { root } = this.pet;
    this.at.copy(this.her);
    this.at.y += 0.7; // flat-ok: the fountain's own frame, whose up is the ground's own there
    root.position.lerpVectors(this.leapFrom, this.at, t);
    root.position.y += 4 * LEAP_HEIGHT * t * (1 - t); // flat-ok: the fountain's own frame
    root.rotation.set(-0.9 * (1 - 2 * t), Math.atan2(this.her.x - this.leapFrom.x, this.her.z - this.leapFrom.z), 0, 'YXZ');
    // Its place in her line is made for it as it lands.
    root.scale.setScalar(t < 0.8 ? 1 : 1 - (t - 0.8) * 3.5);
    if (t < 1) return false;
    playPlip(0.8);
    // Never a second one from one catch, however it came to be hers meanwhile (#871).
    if (!ownsAxolotl(gameStore.get())) gameStore.catchWildPet(AXOLOTL_PET);
    return true;
  }

  private stopHer(): void {
    if (!this.running) return;
    this.running = false;
    this.catchRun?.stop();
  }

  /** Puts the model where it is: afloat, bobbing, and up over the edge when it peeps. */
  private place(elapsed = 0): void {
    const { root } = this.pet;
    root.position.set(
      Math.sin(this.bearing) * this.out,
      WATER_HEIGHT - FLOAT_DEPTH + Math.sin(elapsed * 1.7) * 0.03 + this.peep * PEEP_LIFT,
      Math.cos(this.bearing) * this.out,
    );
    // Only as far as it is facing out: tipped up side-on, its tail would lean out over the rim.
    const outward = Math.max(0, Math.cos(this.facing - this.bearing));
    root.rotation.set(-this.peep * outward * PEEP_TIP, this.facing, 0, 'YXZ');
  }
}

import { Mesh, Vector3, type BufferGeometry, type Group, type MeshToonMaterial } from 'three';
import { fishShape } from '../../art/models/penguins';
import { markShared, toonMaterial } from '../../art/style/materials';
import { Rng, clamp01, smoothstep } from '../../core/mathUtils';
import type { Food } from '../../entities/food';
import { gameStore } from '../../state';
import { PENGUIN_SUIT_ITEM } from '../building/shops/catalogue';
import { FLIGHT, onItsWay } from './feedingGame';
import { ZOO_KEEPER, amongPenguins, type Spot } from './layout';
import type { ZooKeeper } from './ZooKeeper';

/** She has the penguin suit and the penguin face paint on, both: whoever sees her takes her for a penguin. */
export function dressedAsPenguin(store: Pick<typeof gameStore, 'get'> = gameStore): boolean {
  const { inventory, wornHatUid, player } = store.get();
  return player.facePaint === 'penguin' && inventory.some(({ id, uid }) => id === PENGUIN_SUIT_ITEM.id && uid === wornHatUid);
}

/** How near the zoo keeper she has to be, and how far round from the way they stand, metres and radians. At the stall she is out of reach, and left in peace. */
export const SEES_HER = { from: 1.1, to: 6, round: 1.2 } as const;
/** Until the first, until the next, and when she comes back, seconds. */
export const WAITS = { first: 1.2, least: 15, most: 28, back: 5 } as const;
/** She has been away when she was out of sight this long, seconds. */
const AWAY = 3;
/** From the words to the fish leaving their hand, and when the arm starts up. */
const CALLS = 1.15;
const ARM_UP = 0.5;
const ARM_DOWN = 0.35;
/** How far from her it may come down, and how near she has to be to have it, metres. */
export const MISSES_BY = 1.7;
export const CATCHES = 0.75;
/** Over her feet she can reach it in the air, metres. */
const REACH_UP = 1.9;
/** It lies this long. */
export const LIES = 10;
/** Bigger than the penguins' own: this one is seen from the park's camera, not from her eyes. */
const SIZE = 1.7;

export interface FishDeps {
  readonly picture: Group;
  readonly keeper: ZooKeeper;
  /** The zoo keeper calls her. */
  readonly call: () => void;
  /** She could stand there. */
  readonly clear: (at: Spot) => boolean;
  /** It is on the floor, or in the water. */
  readonly landed: (at: Spot) => void;
  /** She has it. */
  readonly caught: () => void;
  /** Whether the child it would be thrown to is dressed as a penguin. Absent: player one ({@link dressedAsPenguin}). */
  readonly dressed?: () => boolean;
}

/**
 * **A fish for her** (Jim, 31 December 2026: *"if they have both, the keeper
 * thows fish to the player"*): dressed as a penguin and near the zoo keeper, she
 * is thrown one now and then. It is nothing to do with feeding time: no
 * penguin runs for it, and none is any less hungry.
 *
 * She is never held up. The first comes straight to her; the next ones may come
 * down a step or two away, and she can run for them.
 */
export class FishForHer {
  readonly fish: Mesh;
  private readonly deps: FishDeps;
  private readonly rng = new Rng(0x9e1617);
  private wait: number = WAITS.first;
  private outOfSight = 0;
  /** Since they called her, seconds; null: not throwing. */
  private calling: number | null = null;
  /** Since it left their hand; null: there is none. */
  private age: number | null = null;
  private lowering = 1;
  private thrown = 0;
  private readonly from = new Vector3();
  private readonly to = { x: 0, y: 0, z: 0 };

  constructor(deps: FishDeps) {
    this.deps = deps;
    this.fish = new Mesh(fishShape(), toonMaterial(0xffffff, { vertexColors: true }));
    this.fish.name = 'a fish for her';
    this.fish.scale.setScalar(SIZE);
    this.fish.visible = false;
    deps.picture.add(this.fish);
  }

  /** One is on its way to her, or lying there. */
  get flying(): boolean {
    return this.age !== null;
  }
  /** They are about to throw her one, or have. */
  get busy(): boolean {
    return this.calling !== null || this.flying;
  }
  /** Where it comes down. */
  get goingTo(): Spot {
    return this.to;
  }

  /** `her`: where she is and how high her feet are, or null while she can't have one (on the slide, sat down, feeding, a selfie). */
  update(dt: number, her: (Spot & { readonly up: number }) | null): void {
    const seen = her !== null && this.sees(her) && (this.deps.dressed?.() ?? dressedAsPenguin());
    this.rest(dt, seen);
    if (this.calling !== null) this.call(dt, seen ? her : null);
    else if (this.lowering < 1) {
      this.lowering = Math.min(1, this.lowering + dt / ARM_DOWN);
      this.deps.keeper.raiseArm(1 - smoothstep(0, 1, this.lowering));
    }
    if (this.age !== null) this.fly(dt, her);
  }

  /** Put away: she has gone, or it is feeding time. */
  clear(): void {
    if (this.calling !== null || this.lowering < 1) this.deps.keeper.raiseArm(0);
    this.calling = this.age = null;
    this.fish.visible = false;
    this.lowering = 1;
    this.wait = WAITS.first;
    this.outOfSight = 0;
  }

  private sees({ x, z }: Spot): boolean {
    if (amongPenguins(x, z)) return false;
    const [right, ahead] = [x - ZOO_KEEPER.x, z - ZOO_KEEPER.z];
    const far = Math.hypot(right, ahead);
    const round = Math.atan2(right, ahead) - ZOO_KEEPER.turn;
    return far > SEES_HER.from && far < SEES_HER.to && Math.abs(Math.atan2(Math.sin(round), Math.cos(round))) < SEES_HER.round;
  }

  private rest(dt: number, seen: boolean): void {
    if (this.calling !== null || this.age !== null) return;
    this.wait -= dt;
    if (!seen) {
      this.outOfSight += dt;
      return;
    }
    // Back again: they are glad to see her.
    if (this.outOfSight > AWAY && this.thrown > 0) this.wait = Math.min(this.wait, WAITS.back);
    this.outOfSight = 0;
    const { keeper } = this.deps;
    if (this.wait > 0 || keeper.saying !== null || keeper.handing || !keeper.holdsBucket) return;
    this.calling = 0;
    this.deps.call();
  }

  /** The words, and a fish out of the bucket, up over their shoulder. */
  private call(dt: number, her: Spot | null): void {
    const { keeper, picture } = this.deps;
    if (!her) {
      // She has walked off, or sat down: another time.
      this.calling = null;
      this.lowering = 0;
      this.fish.visible = false;
      this.wait = WAITS.back;
      return;
    }
    const t = (this.calling! += dt);
    const up = clamp01((t - ARM_UP) / (CALLS - ARM_UP));
    keeper.raiseArm(smoothstep(0, 1, up));
    this.fish.visible = up > 0;
    picture.worldToLocal(keeper.throwingHand(this.from));
    this.fish.position.copy(this.from);
    this.fish.rotation.set(-1.2, 0, 0, 'YXZ');
    if (t < CALLS) return;
    this.calling = null;
    this.lowering = 0;
    this.age = 0;
    Object.assign(this.to, this.aim(her));
    this.thrown += 1;
  }

  /** At her, or a step or two off where she can get to it. */
  private aim(her: Spot): Spot {
    if (this.thrown > 0) {
      for (let go = 0; go < 6; go += 1) {
        const round = this.rng.range(0, Math.PI * 2);
        const off = this.rng.range(0, MISSES_BY);
        const at = { x: her.x + Math.sin(round) * off, z: her.z + Math.cos(round) * off };
        if (!amongPenguins(at.x, at.z, -0.5) && this.deps.clear(at)) return at;
      }
    }
    return { x: her.x, z: her.z };
  }

  private fly(dt: number, her: (Spot & { readonly up: number }) | null): void {
    const { fish, to } = this;
    const before = this.age!;
    const age = (this.age = before + dt);
    onItsWay(this.from, to, age, fish.position);
    const down = age >= FLIGHT;
    if (down && before < FLIGHT) this.deps.landed(to);
    const flop = Math.max(0, 1 - (age - FLIGHT) / 1.5) * Math.sin(age * 22) * 0.35;
    fish.position.y += down ? 0.05 : 0;
    fish.rotation.set(down ? flop : age * -9, Math.atan2(to.x - this.from.x, to.z - this.from.z), down ? Math.PI / 2 : 0, 'YXZ');
    // Out of the air it is hers once it has come most of the way.
    const over = her ? fish.position.y - her.up : Infinity;
    if (her && age > FLIGHT * 0.6 && over < REACH_UP && over > -0.6 && Math.hypot(fish.position.x - her.x, fish.position.z - her.z) < CATCHES) {
      this.gone();
      this.deps.caught();
      return;
    }
    fish.scale.setScalar(SIZE * clamp01((LIES - age) / 0.4));
    if (age >= LIES) this.gone();
  }

  private gone(): void {
    this.age = null;
    this.fish.visible = false;
    this.fish.scale.setScalar(SIZE);
    this.wait = this.rng.range(WAITS.least, WAITS.most);
  }
}

let snack: { readonly food: Food; readonly paint: MeshToonMaterial } | null = null;
/** The fish as something to eat: held by the tail, and gone in one gulp. */
export function fishSnack(): { readonly food: Food; readonly paint: MeshToonMaterial } {
  if (snack) return snack;
  const held: BufferGeometry = markShared(fishShape().rotateX(-Math.PI / 2)); // flat-ok: in her own hand's frame
  held.computeBoundingBox();
  const { min, max } = held.boundingBox!;
  held.translate(0, -min.y, 0);
  const tall = max.y - min.y; // flat-ok: the fish's own shape
  snack = {
    food: { stages: [held, null], bites: [{ at: [0, tall * 0.94, 0.02], from: [0, 0.4, 1] }], size: SIZE, lift: 0, left: false },
    paint: markShared(toonMaterial(0xffffff, { vertexColors: true })),
  };
  return snack;
}

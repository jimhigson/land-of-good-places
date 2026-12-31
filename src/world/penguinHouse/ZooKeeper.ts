import { Group, Mesh, Vector3, type Object3D } from 'three';
import { createKeeper, type KeeperHandle } from '../../art/models/keeper';
import { warmCoat } from '../../art/models/keeperClothes';
import { KEEPER_LOOKS } from '../../art/models/keeperLooks';
import { bucketShapes } from '../../art/models/penguins';
import { toonMaterial } from '../../art/style/materials';
import { KeeperFace, RIGHT_ROUND } from '../KeeperFaces';
import { ZOO_KEEPER } from './layout';
import { PENGUIN_SUIT } from './suit';

/**
 * **The keeper of the penguins** (Jim, 31 December 2026: *"a zoo keeper and
 * stall keeper both with penguin hats on"*, *"And warm coats"*), by the wall
 * with a bucket of their own. They say when it is feeding time, and hand the
 * bucket to whoever wants to do it.
 */
const COAT = 0xf2b13f;
/** The bucket in their hands, in their body's frame, and how much further out it is held to give it, metres. */
const HELD = { y: 0.8, z: 0.68, size: 0.6, out: 0.24 } as const;
/** How long the bucket takes to change hands, seconds. */
export const HANDS_OVER = 0.55;

/** Their hand held up, in their body's frame: `keeper.ts`' `wave`. */
const THROWS_FROM: Readonly<Vector3> = new Vector3(-0.6, 1.86, 0.46);

export class ZooKeeper {
  readonly root = new Group();
  readonly face: KeeperFace;
  /** The words they have up. */
  saying: string | null = null;
  private readonly keeper: KeeperHandle;
  private readonly bucket = new Group();
  private giving = 0;
  private given: (() => void) | null = null;

  constructor() {
    this.keeper = createKeeper({ look: KEEPER_LOOKS.penguinZoo, hat: PENGUIN_SUIT.loaded!.createPenguinHat(), coat: warmCoat(COAT), speaks: true });
    this.root.name = 'penguin-house-zoo-keeper';
    this.root.position.set(ZOO_KEEPER.x, 0, ZOO_KEEPER.z);
    this.root.rotation.y = ZOO_KEEPER.turn;
    this.root.add(this.keeper.root);
    const { bucket, handle } = bucketShapes();
    this.bucket.name = 'the zoo keeper’s bucket';
    this.bucket.add(new Mesh(bucket, toonMaterial(0xf0787c)), new Mesh(handle, toonMaterial(0xfaf3e6)));
    this.bucket.scale.setScalar(HELD.size);
    this.keeper.body.add(this.bucket);
    this.hold(0);
    this.face = new KeeperFace({
      ...this.keeper,
      front: 0.75,
      turn: RIGHT_ROUND,
      counter: 2.5,
      handing: () => this.giving > 0,
      offer: () => undefined,
      saying: () => this.saying,
    });
  }

  /** What is solid of them. */
  get solid(): Object3D {
    return this.keeper.root;
  }
  get height(): number {
    return this.keeper.height;
  }
  get handing(): boolean {
    return this.given !== null;
  }

  private hold(on: number): void {
    this.bucket.position.set(0, HELD.y + on * 0.1, HELD.z + on * HELD.out);
  }

  /** Holds the bucket out to her, and then `given`. */
  handOver(given: () => void): void {
    if (!this.given) this.given = given;
  }

  get holdsBucket(): boolean {
    return this.bucket.visible;
  }

  /** Their throwing arm, 0 at rest to 1 up beside their head. */
  raiseArm(on: number): void {
    this.keeper.wave(on, 0);
  }
  /** Where that hand is when it is up, in the world. */
  throwingHand(out: Vector3): Vector3 {
    return this.keeper.body.localToWorld(out.copy(THROWS_FROM));
  }

  /** She has it, or has given it back. */
  hasBucket(has: boolean): void {
    this.bucket.visible = has;
  }

  update(dt: number, elapsed: number): void {
    this.keeper.setWalkPhase((elapsed * 0.35) % 1, 0.4);
    if (this.given) {
      this.giving = Math.min(1, this.giving + dt / HANDS_OVER);
      if (this.giving >= 1) {
        const { given } = this;
        this.given = null;
        given();
      }
    } else this.giving = Math.max(0, this.giving - dt / HANDS_OVER);
    this.hold(this.giving * this.giving * (3 - 2 * this.giving));
  }
}

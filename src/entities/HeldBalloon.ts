import { Group, Vector3, type Camera, type Object3D } from 'three';
import { KID_HAND_DROP } from '../art/models/kid';
import { balloonKindFromItemId, bulkOf, createBalloon, TOY_BALLOONS_GLB, type ToyBalloons } from '../art/models/balloons';
import { arrive } from '../core/arrivals';
import type { AssetHandle } from '../art/style/asset';
import { disposeTree } from '../art/style/materials';
import type { FrameContext } from '../core/types';
import type { Physics } from '../physics/Physics';
import { gameStore, type CharacterStore, type GameState, type InventoryItem } from '../state';
import { isOutdoors, upFor } from '../world/up';
import { BREEZE, BREEZE_WAY, draughtAt, windAt, type Wind } from '../world/wind';
import { BalloonBunch, SAIL, TetheredBalloon, type BalloonSize } from './balloonBunch';
import { BalloonStrings } from './balloonString';
import { holdStrings } from './balloonPose';
import { HELD_STRING, STRING_VARIES } from './heldString';
import { KidShape } from './kidShape';
import { findWalls } from './balloonWalls';
import type { Player } from './Player';

/**
 * Every balloon the player owns and has out with her, on its string in her
 * hand. A balloon is *held*, not a pet that follows (a family complaint, when
 * they walked in the parade), so this owns each one that is out whatever
 * `carriedUid` says, and `CarriedItem.ts` and the parade leave them alone.
 *
 * How they move is `balloonBunch.ts`; this says what is round them (her hand,
 * her head, the wind, what is solid) and draws them where the physics has them.
 *
 * **Asked for last of all, just before the frame is drawn** (`Game.tick`), not
 * with the other systems: a ride, a nap and a selfie each pose her arm after
 * she has moved, and the string ends in the hand that is about to be drawn.
 */

/** How many are out at once. Beyond this a bouquet reads as clutter. */
export const MAX_HELD = 6;
/** Nothing of a balloon's comes this near the middle of her head or hat, metres: her hair reaches 0.73 at its widest. */
const HEAD_ROOM = 0.7;

interface Held {
  readonly uid: string;
  readonly handle: AssetHandle;
  readonly body: TetheredBalloon;
}

const air = {
  hand: new Vector3(),
  up: new Vector3(),
  wind: new Vector3(),
  eddies: 1,
  head: new Vector3(),
  headTop: new Vector3(),
  headRadius: HEAD_ROOM,
  her: new KidShape(),
  facing: 0,
};
const eye = new Vector3();
const wind: Wind = { x: 0, z: 0 };

export class HeldBalloons {
  /** Add this to the scene once. Balloons live in world space inside it. */
  readonly group = new Group();

  private readonly player: Player;
  private readonly physics: Physics;
  /** Whose things these are: her store. Player one's unless another child's is handed in. */
  private readonly store: CharacterStore;
  private readonly unsubscribe: () => void;
  private readonly held: Held[] = [];
  private readonly bunch = new BalloonBunch();
  private readonly strings = new BalloonStrings(MAX_HELD);
  /** Asked for less movement: a steady breeze, and they move as she does. */
  private readonly calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  /** Which way they were last told to face. */
  private faced = 0;
  /** Signature of the last sync, so a store notification is usually free. */
  private signature = '';

  constructor(player: Player, physics: Physics, store: CharacterStore = gameStore) {
    this.player = player;
    this.physics = physics;
    this.store = store;
    this.group.name = 'heldBalloons';
    this.group.add(this.strings.mesh);
    this.unsubscribe = store.subscribe((state) => this.sync(state));
    this.sync(store.get());
  }

  /** The bodies, for the checks. */
  get bodies(): readonly TetheredBalloon[] {
    return this.bunch.balloons;
  }

  /** Where the strings end: the middle of the fist that has them, as drawn. */
  palm(into: Vector3): Vector3 {
    const { model, stringHand } = this.player;
    const arm: Object3D = stringHand < 0 ? model.leftArm : model.rightArm;
    arm.updateWorldMatrix(true, false);
    return arm.localToWorld(into.set(0, -KID_HAND_DROP, 0));
  }

  /** `seenBy`: the camera of the frame about to be drawn. `lookedAtFrom`: the bearing of a shot of her own, if there is one, radians. */
  update({ dt, elapsed, cameraForward }: FrameContext, seenBy: Camera, lookedAtFrom: number | null = null): void {
    const { player, held } = this;
    const out = held.length > 0 && this.group.visible;
    player.stringHand = out ? this.freeHand() : 0;
    this.strings.mesh.visible = held.length > 0;
    // Put away with her, they start afresh when she is next seen.
    if (!out) {
      this.bunch.restart();
      return;
    }

    // A ride's own pose has both hands in her lap, and strings from there go up
    // across her face: the hand that has them is held out here as on foot.
    if (player.riding) holdStrings(player.model, player.stringHand < 0 ? -1 : 1, 1);
    this.palm(air.hand);
    upFor(air.hand.x, air.hand.y, air.hand.z, air.up);
    air.her.pose(player.model, player.stringHand < 0 ? -1 : 1, KID_HAND_DROP);
    const head = player.model.head;
    head.getWorldPosition(air.head);
    air.headTop.copy(air.head).addScaledVector(air.up, Math.max(0, player.topHeight - player.model.headHeight - HEAD_ROOM));
    air.facing = lookedAtFrom ?? Math.atan2(-cameraForward.x, -cameraForward.z);
    // They turn to whoever is looking when that is somebody new.
    if (air.facing !== this.faced) for (const { body } of held) body.face(air.facing);
    this.faced = air.facing;
    const calm = this.calm?.matches ?? false;
    if (!isOutdoors(air.hand.x, air.hand.z)) draughtAt(calm ? 0 : elapsed, 0, wind);
    else if (calm) Object.assign(wind, { x: BREEZE_WAY.x * BREEZE, z: BREEZE_WAY.z * BREEZE });
    else windAt(air.hand.x, air.hand.z, elapsed, wind);
    air.eddies = calm ? 0 : 1;
    air.wind.set(wind.x * SAIL, 0, wind.z * SAIL);
    air.wind.addScaledVector(air.up, -air.wind.dot(air.up));

    if (dt > 0) findWalls(this.physics, this.bunch.balloons, air.hand, air.up, dt);
    this.bunch.update(dt, air, this.roomOver);
    for (const { handle, body } of held) {
      handle.root.position.copy(body.knot);
      handle.root.quaternion.copy(body.turn);
      handle.update?.(dt, elapsed);
    }
    // How big a dot of the screen is at her hand, metres: a string is never thinner than one can be drawn.
    const away = eye.setFromMatrixPosition(seenBy.matrixWorld).distanceTo(air.hand);
    this.strings.draw(this.bunch.balloons, (2 * away) / (seenBy.projectionMatrix.elements[5]! * window.innerHeight));
  }

  dispose(): void {
    this.unsubscribe();
    for (const entry of this.held) disposeHeld(entry);
    this.held.length = 0;
    this.strings.dispose();
  }

  // -------------------------------------------------------------- internals

  /** Room over her hand before a ceiling, metres. */
  private readonly roomOver = (): number => {
    const { hand, up } = air;
    const most = HELD_STRING * 2;
    return (this.physics.stillBelow(hand.x, hand.y, hand.z, up.x, up.y, up.z, most) ?? most) - 0.35;
  };

  /**
   * The hand the strings are in: her right; the left while the right has a toy,
   * a treat or a snowball in it; and with an umbrella up in the left as well, round the
   * right wrist, as a child's balloon is tied. On a ride a pet may sit at her
   * right, so it is the left there.
   */
  private freeHand(): 1 | -1 {
    const { model, umbrella, riding, snowArm } = this.player;
    return umbrella < 0.05 && (riding || snowArm.taken || model.holdAnchor.children.some(isShown)) ? -1 : 1;
  }

  /** She has some, and what they are drawn with is on its way. */
  private waiting = false;

  private sync(state: GameState): void {
    const toys = TOY_BALLOONS_GLB.loaded;
    if (!toys) {
      // None can be drawn yet: they join her when they are here.
      if (state.inventory.some(isHeldBalloon) && !this.waiting) {
        this.waiting = true;
        TOY_BALLOONS_GLB.load().then(
          () => {
            this.waiting = false;
            this.sync(this.store.get());
            for (const { handle } of this.held) arrive(handle.root);
          },
          () => {
            this.waiting = false;
          },
        );
      }
      return;
    }
    const owned = state.inventory.filter(isHeldBalloon).slice(0, MAX_HELD);
    const signature = owned.map((item) => item.uid).join(',');
    if (signature === this.signature) return;
    this.signature = signature;

    for (let i = this.held.length - 1; i >= 0; i -= 1) {
      const entry = this.held[i]!;
      if (owned.some((item) => item.uid === entry.uid)) continue;
      disposeHeld(entry);
      this.held.splice(i, 1);
    }
    for (const item of owned) {
      if (this.held.some((entry) => entry.uid === item.uid)) continue;
      const made = makeBalloon(toys, item.id);
      if (!made) continue;
      const seed = hashSeed(item.uid);
      const body = new TetheredBalloon({ ...made.size, string: HELD_STRING + Math.sin(seed * 5) * STRING_VARIES }, seed);
      this.group.add(made.handle.root);
      this.held.push({ uid: item.uid, handle: made.handle, body });
    }
    this.bunch.balloons.length = 0;
    this.player.stringTop = 0;
    for (const { body, handle } of this.held) {
      this.bunch.balloons.push(body);
      this.player.stringTop = Math.max(this.player.stringTop, HELD_STRING + handle.height);
    }
    // All up together: one that has just been bought joins the rest over her hand.
    this.bunch.restart();
  }
}

// ------------------------------------------------------------------ helpers

const isShown = (object: Object3D): boolean => object.visible;

function disposeHeld({ handle }: Held): void {
  handle.root.removeFromParent();
  if (handle.dispose) handle.dispose();
  else disposeTree(handle.root);
}

/** A balloon with no string of its own, stood on its knot, and how big it is. */
function makeBalloon(toys: ToyBalloons, id: string): { handle: AssetHandle; size: Omit<BalloonSize, 'string'> } | null {
  const kind = balloonKindFromItemId(id);
  return kind && { handle: createBalloon(toys, kind, { includeString: false }), size: bulkOf(kind) };
}

/** Owned, not tucked away, and actually a balloon. */
function isHeldBalloon(item: InventoryItem): boolean {
  return item.kind === 'balloon' && item.following;
}

/** A small, stable number of its own, so no two balloons in a bunch are alike. */
function hashSeed(uid: string): number {
  let hash = 0;
  for (let i = 0; i < uid.length; i += 1) hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  return ((hash % 1000) / 1000) * Math.PI * 2;
}

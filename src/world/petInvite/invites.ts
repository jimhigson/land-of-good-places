import { Vector3, type Object3D, type Scene } from 'three';
import type { CreatureHandle } from '../../art/style/asset';
import type { IsoCamera } from '../../core/IsoCamera';
import type { Player } from '../../entities/Player';
import { gameStore, type CharacterStore, type PurchaseSpec } from '../../state';
import type { Physics } from '../../physics/Physics';
import type { LabelManager } from '../../ui/LabelManager';
import type { Actor } from '../players';
import { chunkPart } from '../lazyChunks';
import type * as InviteSceneModule from './scene';

/**
 * **Every pet is asked** (#1085). Jim, 25 Dec 2026: *"let's make all pets
 * collected non-forcefully- the player asks them 'do you want to be my pet?'
 * Then they nod. In this the camera should move down to show them both from the
 * side, and be non-interactive while this is playing."*
 *
 * There is one scene (`scene.ts`), and everywhere she can meet a pet hands it a
 * {@link PetGuest}: the castle roof, the arcade, the fountain, and the counters
 * that have pets. This file is the small part the boot carries.
 *
 * The pet is hers **from the press** (`gameStore.invitePet`), so nothing that
 * happens in the middle, a closed page included, loses it.
 */

/** A pet that is about to be asked. Whoever makes one lets go of the animal: the scene has it from then on. */
export interface PetGuest {
  readonly spec: PurchaseSpec;
  /** What a counter asks for it, when she plays with money. */
  readonly price?: number;
  readonly handle: CreatureHandle;
  /**
   * Still in the place it lives, which moves it itself (the axolotl, in its
   * water): it comes to her, is asked there, and then comes out. Absent: it is
   * standing on the ground, or comes out from `from`.
   */
  readonly home?: {
    /** Where she stands to ask it, in the world. */
    readonly stand: Readonly<Vector3>;
    /** Where it will be when it is asked: its feet, in the world. */
    readonly at: Readonly<Vector3>;
    /** It has got there. */
    ready(): boolean;
    /** It is coming out: the place lets go of it. */
    leave(): void;
  };
  /** Where it comes out from, in the world: a counter. */
  readonly from?: Readonly<Vector3>;
  /** How much of it, from its feet up, is hidden where it is asked, 0 to 1: under water. */
  readonly sunk?: number;
}

/** Floor that nobody else may be on, as `Parade.keepOffStage` takes it. */
export interface StageFloor {
  /** `x, z` pairs along a strip. */
  readonly points: readonly number[];
  readonly radius: number;
}

/**
 * Whether `(x, z)` is within `more` of `stage`; `into` is then the way off it, a
 * unit direction, and in its `y` how far. The one answer for everybody who walks
 * off by themselves: the children (`NpcSystem`) and the wild pets (`WildPets`).
 */
export function wayOffStage(stage: StageFloor, x: number, z: number, more: number, into: Vector3): boolean {
  const { points, radius } = stage;
  const wide = radius + more;
  let deepest = 0;
  for (let i = 0; i + 3 < points.length; i += 2) {
    const ax = points[i]!;
    const az = points[i + 1]!;
    const dx = points[i + 2]! - ax;
    const dz = points[i + 3]! - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / Math.max(1e-6, dx * dx + dz * dz)));
    const awayX = x - ax - dx * t;
    const awayZ = z - az - dz * t;
    const away = Math.hypot(awayX, awayZ);
    // Where one scene's floor ends and another's begins (`stageFloors.ts`'s `joined`): no strip at all.
    if (away !== away) continue;
    if (wide - away <= deepest) continue;
    deepest = wide - away;
    // Square to the strip for somebody stood right on its line.
    const along = Math.max(1e-6, Math.hypot(dx, dz));
    if (away > 1e-3) into.set(awayX / away, deepest, awayZ / away);
    else into.set(-dz / along, deepest, dx / along);
  }
  return deepest > 0;
}

/** What the scene needs of the game; `Game` makes it. */
export interface InviteStage {
  readonly scene: Scene;
  readonly camera: IsoCamera;
  readonly player: Player;
  readonly physics: Physics;
  readonly labels: LabelManager;
  /** The screen's buttons are off from this moment, not from the next frame (#1145). The game gives them back. */
  holdButtons(): void;
  walk(x: number, y: number, z: number, done: () => void): boolean;
  stopWalk(): void;
  /** Keeps her pets, the other children and the wild pets off `floor`; `null` gives it back. */
  keepOff(floor: StageFloor | null): void;
  /** Another shot has the camera, and is giving it back. Asked every frame until it has. */
  cameraTaken(): boolean;
  /** Whether they are all off it. */
  clear(): boolean;
  /** Everybody who may be in the way and will not move, as somewhere to look round. */
  people(): Iterable<{ readonly at: Readonly<Vector3>; readonly radius: number; readonly height: number }>;
  /** Drawn things that are never in the way: her, her pets, the children, labels. */
  readonly ignore: readonly (Object3D | null)[];
  welcome(uid: string, at: Readonly<Vector3>, facing: number): void;
  save(): void;
  /** Whose pet it is to be: player one's store, where none is given. */
  readonly store?: CharacterStore;
}

/** The scene: its camera, its words and its movements, fetched before it is first wanted. */
export const PET_INVITE = chunkPart<typeof InviteSceneModule>('asking a pet to join her', 'src/world/petInvite/scene.ts', () => import('./scene'));

/** The word on the button, wherever the pet is. */
export const INVITE_LABEL = 'Invite to join';

/** Each child after player one's own scene, by her place in the park's list: see {@link invitesFor}. */
const scenes: (((guest: PetGuest) => boolean) | undefined)[] = [];

/**
 * A child after player one has a scene of her own to be asked in (`game/session/sessionInvites.ts`), or, with
 * `null`, has one no longer. Player one's is handed to each place that has pets (`WildPets.invite`), as it was.
 */
export function invitesFor(index: number, ask: ((guest: PetGuest) => boolean) | null): void {
  scenes[index] = ask ?? undefined;
}

/** Whether a child who is not player one has a scene of her own to be asked in ({@link invitesFor}): a counter makes the pet's model only for one (`Shopping.askToCome`). */
export function hasOwnScene(by: Actor): boolean {
  return scenes[by.index] !== undefined;
}

/**
 * **A child who is not player one asks a pet to join her**: in her own scene
 * ({@link invitesFor}), in her own half. With no game round her (a check's
 * stand-in, a headless park) there is no scene, and it is what the scene
 * falls back to when it cannot play: the pet is hers from the press (her own
 * store, and her own money at a counter) and falls in with her own line from
 * where it stands.
 *
 * False, and nothing happens, only if she cannot pay or is already asking one.
 */
export function askedBy(guest: PetGuest, by: Actor): boolean {
  const scene = scenes[by.index];
  if (scene) return scene(guest);
  const item = by.store.invitePet(guest.spec, guest.price ?? 0);
  if (!item) return false;
  const { root } = guest.handle;
  root.updateWorldMatrix(true, false);
  // One still in the place it lives (the axolotl, under its water) comes out beside her.
  const at = guest.home ? _at.copy(by.player.position) : root.getWorldPosition(_at);
  guest.home?.leave();
  root.removeFromParent();
  guest.handle.dispose?.();
  const { parade, player } = by;
  if (parade) parade.welcome(item.uid, at, Math.atan2(player.position.x - at.x, player.position.z - at.z));
  else by.store.petArrived();
  return true;
}

const _at = /* @__PURE__ */ new Vector3();

/** Seconds of play before the scene is fetched. */
const FETCH_AFTER = 5;

export class PetInvites {
  private readonly stage: InviteStage;
  private scene: InviteSceneModule.InviteScene | null = null;
  private asked = false;
  private fetched = false;

  constructor(stage: InviteStage) {
    this.stage = stage;
  }

  /** The scene is playing: nothing she presses does anything. */
  get active(): boolean {
    return this.asked;
  }

  /** For the checks: how the scene is going. */
  get playing(): InviteSceneModule.InviteScene | null {
    return this.scene;
  }

  /** Fetches the scene, so it is here before she asks: quietly, for nobody is waiting for it yet. */
  prefetch(): void {
    if (!PET_INVITE.loaded) PET_INVITE.load(true).catch(() => {});
  }

  /** **She pressed "Invite to join".** False, and nothing happens, only if she cannot pay or is already asking one. */
  ask(guest: PetGuest): boolean {
    if (this.asked) return false;
    const item = (this.stage.store ?? gameStore).invitePet(guest.spec, guest.price ?? 0);
    if (!item) return false;
    this.stage.save();
    this.asked = true;
    // Another press can land before the next frame: the Cute-o-dex opened by one paused the park, and this with it.
    this.stage.holdButtons();
    // Wherever a tap was still taking her, she is here now.
    this.stage.stopWalk();
    const begin = (): void => {
      const kit = PET_INVITE.loaded;
      const { player } = this.stage;
      if (!kit || player.riding || player.isFlying) {
        this.straightIn(guest, item.uid);
        return;
      }
      this.scene = new kit.InviteScene(this.stage, guest, item.uid);
    };
    if (PET_INVITE.loaded) begin();
    else PET_INVITE.load().then(begin, begin);
    return true;
  }

  /** One frame, after everything else has moved. */
  update(dt: number, elapsed: number): void {
    // Here before she can have walked to a pet, and not part of the boot.
    if (!this.fetched && elapsed > FETCH_AFTER) {
      this.fetched = true;
      this.prefetch();
    }
    if (!this.scene || this.scene.update(dt, elapsed)) return;
    this.scene = null;
    this.asked = false;
  }

  /** The camera's part: the focus it wants, or `null`. */
  applyCamera(): Readonly<Vector3> | null {
    return this.scene?.applyCamera() ?? null;
  }

  dispose(): void {
    this.scene?.dispose();
    this.scene = null;
    this.asked = false;
  }

  /** No scene to be had (the file did not load, or something is carrying her): it joins her line at once. */
  private straightIn(guest: PetGuest, uid: string): void {
    const { player } = this.stage;
    guest.home?.leave();
    guest.handle.root.removeFromParent();
    guest.handle.dispose?.();
    this.stage.welcome(uid, player.position, player.facing);
    this.asked = false;
  }
}

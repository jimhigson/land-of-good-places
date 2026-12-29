import { Color, Group, Vector3 } from 'three';
import { createPet, KEEB_KERB_PET_BODY, type PetHandle } from '../../art/models/pets';
import type { IsoCamera } from '../../core/IsoCamera';
import { PALETTE } from '../../core/palette';
import type { FrameContext } from '../../core/types';
import type { Player } from '../../entities/Player';
import type { Mover, Physics } from '../../physics/Physics';
import { INVITES, nextStory } from '../../minigames/keebStories/names';
import type { MiniGameStalls } from '../../minigames/stalls';
import { saveFlags } from '../../state/flags';
import type { ManagedLabel } from '../../ui/LabelManager';
import type { Glow } from '../BulbLight';
import { SpeechBubble } from '../../ui/SpeechBubble';
import { KEEB_HOUSE_ARCH_FRONT_Z, KEEB_HOUSE_HALL_Z, KEEB_HOUSE_WINDOW_LIGHT } from './dimensions';
import { keebKerbShaders } from './standIn';

/**
 * **Keeb-Kerb at his own front door** (Jim, 26 Dec 2026: *"On finding it,
 * keeb-kerb invites you in for dinner"*). She comes near, his door swings open,
 * he trots out
 * beside the arch, where the camera sees him past her, and asks her in. Going in is her own press, on
 * the house's chip (`minigames/stalls.ts`); walking past does nothing.
 *
 * **Never two of him**: with a Keeb-Kerb walking behind her, that one does the
 * asking and nobody comes to the door.
 */

export const KEEB_HOUSE_ID = 'keebHouse';

/** His body is fetched this near, metres: some seconds' walk before he can be seen. */
const FETCH_WITHIN = 45;
/** He comes to the door this near, and goes back in this far. */
const COME_OUT_WITHIN = 15;
const GO_IN_BEYOND = 19;

/** Lamplight, as strong a hue as the fairy lights' own. */
const WINDOW_LIGHT = new Color(1, 0.52, 0.12);

const ASK_SECONDS = 4.5;
/** Quiet between two askings while she stands about. */
const ASK_AGAIN = 9;

/** Seconds the door takes. */
const DOOR_SECONDS = 0.45;
/** His trot, metres and strides a second. */
const TROT_SPEED = 3.2;
const STRIDES_A_SECOND = 2.4;
/** His way out, in the house's own frame (x, z): from the hall, out of the arch, to his spot beside it. */
const WAY_OUT = [
  [0, KEEB_HOUSE_HALL_Z + 0.55],
  [0, KEEB_HOUSE_ARCH_FRONT_Z + 0.35],
  [2.6, KEEB_HOUSE_ARCH_FRONT_Z + 0.75],
] as const;
const LEGS = WAY_OUT.slice(1).map((to, i) => Math.hypot(to[0] - WAY_OUT[i]![0], to[1] - WAY_OUT[i]![1])); // flat-ok: the house's own frame
const WAY_LENGTH = LEGS.reduce((sum, leg) => sum + leg, 0);
/** How far his middle keeps his body from hers. */
const BODY_RADIUS = 0.5;
/** He looks at her, but turned this much to the front, metres, so his face is seen. */
const TO_CAMERA = 1.6;
/** He will not walk into her: this far apart, middle to middle. */
const ELBOW_ROOM = 1.25;

export class KeebHouseHost {
  /** Stands and leans as the house does. */
  readonly root = new Group();
  /** `Game`'s: where the Keeb-Kerb in her line stands, or null with none in it. */
  hers: () => Readonly<Vector3> | null = () => null;

  private readonly stalls: MiniGameStalls;
  private readonly camera: IsoCamera;
  private readonly bubble = new SpeechBubble({ id: 'keeb-house-asks', item: 'keeb-kerb', kind: 'speech' }, PALETTE.markerPink, { overScenery: true });
  private readonly local = new Vector3();
  private her: Player | null = null;
  private pet: PetHandle | null = null;
  private solid: Mover | null = null;
  private readonly physics: Physics;
  private asking = false;
  private complained = false;
  private near = false;
  private door = 0;
  /** Metres along {@link WAY_OUT}. */
  private out = 0;
  private asks = 0;
  private bubbleLeft = 0;
  private quietLeft = 0;

  constructor(stalls: MiniGameStalls, camera: IsoCamera, physics: Physics) {
    this.physics = physics;
    this.stalls = stalls;
    this.camera = camera;
    this.root.name = 'keeb-house-host';
    this.root.add(this.bubble.sprite, keebKerbShaders());
    this.follow();
  }

  get screenLabels(): readonly ManagedLabel[] {
    return [this.bubble];
  }

  /** Him, at the door or in the hall: null until his body has loaded, and while hers is out. For the checks. */
  get atHome(): PetHandle | null {
    return this.pet?.root.visible ? this.pet : null;
  }

  /** The warm light its window throws on the ground at night (`BulbLight`). */
  windowLight(): Glow[] {
    this.root.updateMatrixWorld();
    const [x, y, z] = KEEB_HOUSE_WINDOW_LIGHT;
    return [{ at: this.root.localToWorld(new Vector3(x, y, z)), colour: WINDOW_LIGHT }];
  }

  attachPlayer(player: Player): void {
    this.her = player;
  }

  /** `/keeb-house`: on the doormat, looking at the door. */
  requestStand(): boolean {
    const player = this.her;
    const stall = this.stall();
    if (!player || player.riding || !stall) return false;
    player.teleport(stall.standX, stall.standZ, stall.definition.facing + Math.PI);
    return true;
  }

  update({ dt, elapsed, playerPosition }: FrameContext): void {
    this.follow();
    const away = this.root.position.distanceTo(playerPosition);
    if (away < FETCH_WITHIN) this.fetch();
    this.near = away < (this.near ? GO_IN_BEYOND : COME_OUT_WITHIN);
    const hers = this.hers();

    const pet = this.pet;
    // The door waits for him, and shuts once he is back in.
    const wanted = this.near && (hers !== null || pet !== null);
    this.door = toward(this.door, wanted || this.out > 0 ? 1 : 0, dt / DOOR_SECONDS);
    this.stalls.openDoor(KEEB_HOUSE_ID, easeOut(this.door));

    if (pet) {
      this.root.worldToLocal(this.local.copy(playerPosition));
      const before = this.out;
      const next = hers ? 0 : toward(before, this.near && this.door === 1 ? WAY_LENGTH : 0, dt * TROT_SPEED);
      const [x, z] = alongWay(next);
      const apart = Math.hypot(this.local.x - x, this.local.z - z); // flat-ok: the house's own frame
      const { position, rotation } = pet.root;
      const apartNow = Math.hypot(this.local.x - position.x, this.local.z - position.z); // flat-ok: as above
      // Never into her, though always out of her way.
      if (apart > ELBOW_ROOM || apart > apartNow || hers) this.out = next;
      pet.root.visible = !hers && this.door > 0;
      if (this.solid) this.physics.setMoverEnabled(this.solid, pet.root.visible);
      if (pet.root.visible) {
        const trotting = this.out !== before;
        const [px, pz] = alongWay(this.out);
        const facing = trotting ? Math.atan2(px - position.x, pz - position.z) : Math.atan2(this.local.x - px, this.local.z - pz + TO_CAMERA);
        const turn = Math.atan2(Math.sin(facing - rotation.y), Math.cos(facing - rotation.y));
        rotation.y += turn * Math.min(1, dt * 10);
        // A bounce as he asks.
        position.set(px, this.bubbleLeft > 0 && !trotting ? Math.abs(Math.sin(elapsed * 6)) * 0.12 : 0, pz);
        pet.setWalkPhase((elapsed * STRIDES_A_SECOND) % 1, trotting ? 1 : 0);
        pet.setExpression(this.bubbleLeft > 0 ? 'happy' : 'neutral');
        pet.update?.(dt, elapsed);
      }
    }
    this.ask(dt, hers);
  }

  dispose(): void {
    if (this.solid) this.physics.removeMover(this.solid);
    this.pet?.dispose?.();
    this.bubble.dispose();
  }

  private ask(dt: number, hers: Readonly<Vector3> | null): void {
    const ready = this.near && (hers !== null || this.out === WAY_LENGTH);
    this.quietLeft = Math.max(0, this.quietLeft - dt);
    if (!ready) {
      if (this.bubbleLeft > 0) this.bubble.setText(null);
      this.bubbleLeft = 0;
      return;
    }
    if (this.bubbleLeft > 0) {
      this.bubbleLeft -= dt;
      if (this.bubbleLeft <= 0) {
        this.bubble.setText(null);
        this.quietLeft = ASK_AGAIN;
        return;
      }
    } else {
      if (this.quietLeft > 0) return;
      const asks = INVITES[nextStory(saveFlags.keebStories)];
      this.bubble.setText(asks[this.asks++ % asks.length]!);
      this.bubbleLeft = ASK_SECONDS;
    }
    const height = this.pet?.height ?? 1.1;
    if (hers) this.root.worldToLocal(this.local.copy(hers));
    else this.local.copy(this.pet!.root.position).setY(0);
    this.bubble.anchorAt(this.local.x, this.local.y + height + 0.4, this.local.z); // flat-ok: the house's own frame
    this.bubble.updateScreenSize(this.camera);
  }

  private stall(): MiniGameStalls['stalls'][number] | undefined {
    return this.stalls.stalls.find((one) => one.definition.id === KEEB_HOUSE_ID);
  }

  /** The house may have stepped aside (`stallsFeature.ts`). */
  private follow(): void {
    const stall = this.stall();
    if (!stall) return;
    this.root.position.copy(stall.booth.position);
    this.root.quaternion.copy(stall.booth.quaternion);
  }

  private fetch(): void {
    if (this.pet || this.asking) return;
    if (KEEB_KERB_PET_BODY.loaded) {
      this.pet = createPet('keebKerb');
      this.pet.root.visible = false;
      this.root.add(this.pet.root);
      this.solid = this.physics.movingCapsule(this.pet.root, BODY_RADIUS, this.pet.height, 'Keeb-Kerb');
      this.physics.setMoverEnabled(this.solid, false);
      return;
    }
    this.asking = true;
    KEEB_KERB_PET_BODY.load()
      .catch((error: unknown) => {
        if (!this.complained) console.error("Land of Good Places: Keeb-Kerb is not at his door yet — his body did not load; asked for again while she is near", error);
        this.complained = true;
      })
      .finally(() => (this.asking = false));
  }
}

/** The spot `metres` along his way out, (x, z) in the house's own frame. */
function alongWay(metres: number): readonly [number, number] {
  let left = metres;
  for (const [i, leg] of LEGS.entries()) {
    const from = WAY_OUT[i]!;
    const to = WAY_OUT[i + 1]!;
    if (left <= leg || i === LEGS.length - 1) {
      const share = Math.min(1, left / leg);
      return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
    }
    left -= leg;
  }
  return WAY_OUT[0];
}

function toward(from: number, to: number, step: number): number {
  return from < to ? Math.min(to, from + step) : Math.max(to, from - step);
}

function easeOut(share: number): number {
  return 1 - (1 - share) * (1 - share);
}

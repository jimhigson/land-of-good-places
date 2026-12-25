import { Group, Vector3 } from 'three';
import { AXOLOTL_DISPLAY_NAME, AXOLOTL_PET_BODY } from '../art/models/pets';
import type { IsoCamera } from '../core/IsoCamera';
import { CAMERA_YAW_DEGREES } from '../core/constants';
import { PALETTE } from '../core/palette';
import type { FrameContext } from '../core/types';
import type { Player } from '../entities/Player';
import { gameStore } from '../state';
import type { ManagedLabel } from '../ui/LabelManager';
import { SpeechBubble } from '../ui/SpeechBubble';
import { FOUNTAIN_RIM_RADIUS, type Fountain } from './Fountain';
import { ANNOUNCE_SECONDS, CATCH_KEEP_RADIUS, CATCH_OFFER_RADIUS, LATE_TAP_SECONDS, type CatchRun } from './building/WildPets';
import { ownsAxolotl } from './building/shops/axolotlPet';
import type { FountainAxolotl } from './fountainAxolotl';
import { pressZone, type InteractZone } from './interact';
import { FOUNTAIN_AXOLOTL } from './interiors';

/**
 * **Whether there is an axolotl in the fountain, and "Catch it!"** (#1070) — the
 * small part the boot carries. The swimming is `fountainAxolotl.ts` and the body
 * `art/models/axolotlPet.ts`, both fetched when she comes near and has not
 * caught it.
 *
 * There is one, as there is one Keeb-Kerb: caught, the fountain is empty.
 */

/** Fetched when she is this near the fountain, metres: a good few seconds' walk before it can be made out. */
const FETCH_WITHIN = 60;
/** "a wild Axolotl appears!" comes up this near, and again only once she has been this far. */
const ANNOUNCE_WITHIN = 13;
const ANNOUNCE_AGAIN = 30;
const ZONE_ID = 'wildPet:axolotl';

export class FountainAxolotlHome {
  /** Stands on the fountain's centre and leans as it leans. */
  readonly root = new Group();
  /** `Game`'s: how a press runs her to the rim, as for every wild pet. */
  catchRun: CatchRun | null = null;

  private readonly fountain: Fountain;
  private readonly camera: IsoCamera;
  private readonly bubble = new SpeechBubble({ id: 'wild-pet-announce', item: ZONE_ID, kind: 'speech' }, PALETTE.markerLemon);
  private readonly where = new Vector3();
  private readonly player = new Vector3();
  private her: Player | null = null;
  private swimmer: FountainAxolotl | null = null;
  private asking = false;
  private complained = false;
  private offered = false;
  private announced = false;
  private announceLeft = 0;

  constructor(fountain: Fountain, camera: IsoCamera) {
    this.fountain = fountain;
    this.camera = camera;
    this.root.name = 'fountain-axolotl';
    this.root.position.copy(fountain.centre);
    this.root.quaternion.copy(fountain.group.quaternion);
    this.root.add(this.bubble.sprite);
  }

  /** The one swimming there now, for the checks: none before it has loaded, and none once she has it. */
  get out(): FountainAxolotl | null {
    return this.swimmer;
  }

  get screenLabels(): readonly ManagedLabel[] {
    return [this.bubble];
  }

  attachPlayer(player: Player): void {
    this.her = player;
  }

  /** One frame of the park as drawn. */
  update({ dt, elapsed, playerPosition }: FrameContext): void {
    this.player.copy(playerPosition);
    const away = this.fountain.centre.distanceTo(this.player);
    if (!this.swimmer) {
      if (away < FETCH_WITHIN) this.moveIn();
      if (!this.swimmer) return;
    } else if (this.swimmer.catchable && ownsAxolotl(gameStore.get())) {
      // Hers by some other way.
      this.moveOut();
      return;
    }
    this.swimmer.catchRun = this.catchRun;
    if (this.swimmer.update(dt, elapsed, this.player)) {
      this.moveOut();
      return;
    }
    this.announce(dt, away);
  }

  /** The park is not drawn: she has gone indoors or up on a ride. */
  passUnseen(): void {
    this.swimmer?.letGo();
  }

  /** The same offer every wild pet makes (`WildPets.interactZones`), over the one that is here. */
  interactZones(): InteractZone[] {
    const swimmer = this.swimmer;
    if (!swimmer?.catchable) return [];
    const { x, y, z } = swimmer.worldOf(this.where);
    this.offered = Math.hypot(x - this.player.x, z - this.player.z) <= (this.offered ? CATCH_KEEP_RADIUS : CATCH_OFFER_RADIUS);
    return [
      pressZone(
        {
          id: ZONE_ID,
          label: AXOLOTL_DISPLAY_NAME,
          x,
          y,
          z,
          pickRadius: 1.5,
          standX: x,
          standZ: z,
          standRadius: this.offered ? CATCH_KEEP_RADIUS : CATCH_OFFER_RADIUS,
          selectRank: 1,
          lateTapSeconds: LATE_TAP_SECONDS,
          highlight: { object: swimmer.body },
        },
        () => swimmer.beginCatch(),
        'hand',
        'Catch it!',
      ),
    ];
  }

  /** `/axolotl`: stood by the fountain, on the camera's side of it, looking in. */
  requestStand(): boolean {
    const player = this.her;
    if (!player || player.riding) return false;
    const { centre } = this.fountain;
    const bearing = (CAMERA_YAW_DEGREES * Math.PI) / 180 + 0.55;
    const out = FOUNTAIN_RIM_RADIUS + 2.2;
    player.teleport(centre.x + Math.sin(bearing) * out, centre.z + Math.cos(bearing) * out, bearing + Math.PI);
    return true;
  }

  dispose(): void {
    this.moveOut();
    this.bubble.dispose?.();
  }

  /** Puts one in the water, once both its files are here and if she has not got it already. */
  private moveIn(): void {
    if (ownsAxolotl(gameStore.get())) return;
    const kit = FOUNTAIN_AXOLOTL.loaded;
    if (kit && AXOLOTL_PET_BODY.loaded) {
      this.swimmer = new kit.FountainAxolotl(this.fountain, this.player);
      this.root.add(this.swimmer.root);
      return;
    }
    if (this.asking) return;
    this.asking = true;
    // A part that fails holds its own retries off, so asking again every frame costs nothing.
    Promise.all([FOUNTAIN_AXOLOTL.load(), AXOLOTL_PET_BODY.load()])
      .catch((error: unknown) => {
        if (!this.complained) console.error('Land of Good Places: no axolotl in the fountain yet — it did not load; asked for again while she is near', error);
        this.complained = true;
      })
      .finally(() => (this.asking = false));
  }

  private moveOut(): void {
    this.swimmer?.dispose();
    this.swimmer = null;
    this.offered = false;
    this.announceLeft = 0;
    this.bubble.setText(null);
  }

  /** *"a wild Axolotl appears!"*, over it, the first time she comes near. */
  private announce(dt: number, away: number): void {
    const swimmer = this.swimmer;
    if (!swimmer) return;
    if (away > ANNOUNCE_AGAIN) this.announced = false;
    if (!this.announced && away < ANNOUNCE_WITHIN) {
      this.announced = true;
      this.announceLeft = ANNOUNCE_SECONDS;
      this.bubble.setText(`a wild ${AXOLOTL_DISPLAY_NAME} appears!`);
    }
    if (this.announceLeft <= 0) return;
    this.announceLeft -= dt;
    if (this.announceLeft <= 0 || !swimmer.catchable) {
      this.announceLeft = 0;
      this.bubble.setText(null);
      return;
    }
    const at = swimmer.body.position;
    this.bubble.anchorAt(at.x, at.y + swimmer.height + 0.4, at.z); // flat-ok: the fountain's own frame
    this.bubble.updateScreenSize(this.camera);
  }
}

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
import { ANNOUNCE_SECONDS, INVITE_KEEP_RADIUS, INVITE_OFFER_RADIUS, helloFrom } from './building/WildPets';
import { ownsAxolotl } from './building/shops/axolotlPet';
import type { FountainAxolotl } from './fountainAxolotl';
import { pressZone, type InteractZone } from './interact';
import { FOUNTAIN_AXOLOTL } from './interiors';
import { INVITE_LABEL, askedBy, type PetGuest } from './petInvite/invites';
import type { Actor, ParkPlayers } from './players';

/**
 * **Whether there is an axolotl in the fountain, and "Invite to join"** (#1070) — the
 * small part the boot carries. The swimming is `fountainAxolotl.ts` and the body
 * `art/models/axolotlPet.ts`, both fetched when she comes near and has not
 * got it.
 *
 * There is one, as there is one Keeb-Kerb: once it is hers, the fountain is empty.
 */

/** Fetched when she is this near the fountain, metres: a good few seconds' walk before it can be made out. */
const FETCH_WITHIN = 60;
/** Its hello comes up this near, and again only once she has been this far. */
const ANNOUNCE_WITHIN = 13;
const ANNOUNCE_AGAIN = 30;
const ZONE_ID = 'wildPet:axolotl';

export class FountainAxolotlHome {
  /** Stands on the fountain's centre and leans as it leans. */
  readonly root = new Group();
  /** `Game`'s: how a press asks it to join her (`PetInvites.ask`). */
  invite: ((guest: PetGuest) => boolean) | null = null;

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
  /** The same, for a child after player one. */
  private offeredOthers = false;
  private players: ParkPlayers | null = null;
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

  /** The park's list of players: it is there for any child who has not got one, and hers who asks it. */
  attachPlayers(players: ParkPlayers): void {
    this.players = players;
  }

  /** Every child playing has one already. Player one alone, before the list is handed over. */
  private everybodyHasOne(): boolean {
    const all = this.players?.all;
    if (!all || all.length < 2) return ownsAxolotl(gameStore.get());
    for (let i = 0; i < all.length; i += 1) if (!ownsAxolotl(all[i]!.store.get())) return false;
    return true;
  }

  /** One frame of the park as drawn. */
  update(context: FrameContext): void {
    const { dt, elapsed } = context;
    // Whichever child playing is nearest the water: it swims on her side, and says hello to her.
    const { centre } = this.fountain;
    const playerPosition = (this.players?.shared ? this.players.nearest(centre.x, centre.z)?.player.position : null) ?? context.playerPosition;
    this.player.copy(playerPosition);
    const away = this.fountain.centre.distanceTo(this.player);
    if (!this.swimmer) {
      if (away < FETCH_WITHIN) this.moveIn();
      if (!this.swimmer) return;
    } else if (this.swimmer.free && this.everybodyHasOne()) {
      // Hers by some other way.
      this.moveOut();
      return;
    }
    if (this.swimmer.gone) {
      this.moveOut();
      return;
    }
    this.swimmer.update(dt, elapsed, this.player);
    this.announce(dt, away);
  }

  /** The same offer every pet makes (`WildPets.interactZones`), over the one that is here. */
  interactZones(by?: Actor): InteractZone[] {
    const swimmer = this.swimmer;
    if (!swimmer?.free) return [];
    // One who has hers already is not offered another: player one too, when it is in the water for another child.
    if (ownsAxolotl((by?.store ?? gameStore).get())) return [];
    const { x, y, z } = swimmer.worldOf(this.where);
    // Near is measured from whoever asks; what is remembered of it is player one's, as it was.
    // (`this.player` is whoever is nearest the water, so with two playing player one is asked for by herself.)
    const from = by ? by.player.position : this.players?.shared && this.her ? this.her.position : this.player;
    const kept = by && by.index > 0 ? this.offeredOthers : this.offered;
    const offered = Math.hypot(x - from.x, z - from.z) <= (kept ? INVITE_KEEP_RADIUS : INVITE_OFFER_RADIUS);
    if (by && by.index > 0) this.offeredOthers = offered;
    else this.offered = offered;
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
          standRadius: offered ? INVITE_KEEP_RADIUS : INVITE_OFFER_RADIUS,
          selectRank: 1,
          highlight: { object: swimmer.body },
          // Asked by whichever child's chip it was: into her own line of pets.
          everyone: true,
        },
        (asker) => this.ask(swimmer, asker),
        'paw',
        INVITE_LABEL,
      ),
    ];
  }

  private ask(swimmer: FountainAxolotl, by?: Actor): void {
    const store = by?.store ?? gameStore;
    // Never a second one from two presses (#871).
    if (!swimmer.free || ownsAxolotl(store.get())) return;
    const guest = swimmer.ask();
    // A child after player one: in her own scene, in her own half (`askedBy`).
    if (by && by.index > 0) askedBy(guest, by);
    else if (this.invite) this.invite(guest);
    else {
      gameStore.invitePet(guest.spec);
      gameStore.petArrived();
      guest.home?.leave();
      guest.handle.dispose?.();
    }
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
    if (this.everybodyHasOne()) return;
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
    this.offeredOthers = false;
    this.announceLeft = 0;
    this.bubble.setText(null);
  }

  /** Its hello, over it, the first time she comes near. */
  private announce(dt: number, away: number): void {
    const swimmer = this.swimmer;
    if (!swimmer) return;
    if (away > ANNOUNCE_AGAIN) this.announced = false;
    if (!this.announced && away < ANNOUNCE_WITHIN) {
      this.announced = true;
      this.announceLeft = ANNOUNCE_SECONDS;
      this.bubble.setText(helloFrom(AXOLOTL_DISPLAY_NAME));
    }
    if (this.announceLeft <= 0) return;
    this.announceLeft -= dt;
    if (this.announceLeft <= 0 || !swimmer.free) {
      this.announceLeft = 0;
      this.bubble.setText(null);
      return;
    }
    const at = swimmer.body.position;
    this.bubble.anchorAt(at.x, at.y + swimmer.height + 0.4, at.z); // flat-ok: the fountain's own frame
    this.bubble.updateScreenSize(this.camera);
  }
}

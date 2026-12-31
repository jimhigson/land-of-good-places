import { Group, type PerspectiveCamera, type Vector3 } from 'three';
import type { Parade } from '../../entities/parade/Parade';
import type { IsoCamera } from '../../core/IsoCamera';
import { PALETTE } from '../../core/palette';
import type { FrameContext, GameSystem } from '../../core/types';
import type { Player } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import type { InteriorControls } from '../building/Building';
import type { ManagedLabel } from '../../ui/LabelManager';
import { SpeechBubble } from '../../ui/SpeechBubble';
import type { BulbPicture } from '../BulbLight';
import type { OpenAreaPoint } from '../dismount';
import type { KeeperFace } from '../KeeperFaces';
import type { ParkWater } from '../parkWater/ParkWater';
import type { InteractZone } from '../interact';
import { PENGUIN_ROOM } from '../interiors';
import { SpaceManager, type SpaceChangeKind } from '../SpaceManager';
import { SPACE_PENGUIN_HOUSE, spaceAt } from '../spaces';
import { bandWalkedThrough, type PortalBand } from '../tapSpacing';
import type { WayOut } from '../wayOut';
import { PENGUIN_ARRIVAL, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z } from './dimensions';
import type * as HallModule from './hall';
import type { PenguinHall } from './hall';
import type { Penguins } from './Penguins';
import { penguinExitBand } from './shell';

export interface PenguinHouseDeps {
  /** Where the way out leads while the park has no plot for the house: the park's own way in. */
  readonly gate: WayOut;
  /** For sizing what is said on the screen. */
  readonly camera: IsoCamera;
  /** Offers her penguin face paint. */
  readonly paint: () => void;
}

const NOBODY: readonly KeeperFace[] = [];

/** Where a link or a save puts her in the room, room-local. */
export interface PenguinPlace {
  readonly x: number;
  readonly z: number;
  /** Not on the floor: how high. */
  readonly y?: number;
  /** `Player.facing`, degrees. */
  readonly facing?: number;
}

/**
 * **The Penguin House** (Jim, 30 December 2026): an igloo whose door leads to a
 * snowy hall, its own space, with penguins, a slide of ice and a pool. The
 * planetarium's shape throughout (`planetarium/Planetarium.ts`): the inside is
 * a lazy chunk, built behind the door's iris.
 */
export class PenguinHouse implements GameSystem {
  readonly name = 'penguinHouse';
  readonly roomRoot = new Group();
  /** `Game` puts her view here at feeding time, and back on her with null. */
  onWatch: (camera: PerspectiveCamera | null) => void = () => undefined;

  /** `Game`: a selfie or a panel has the screen. */
  screenIsTaken: () => boolean = () => false;

  private readonly physics: Physics;
  private readonly deps: PenguinHouseDeps;
  private readonly controls: InteriorControls;
  private readonly spaces: SpaceManager;
  private player: Player | null = null;
  private hall: PenguinHall | null = null;
  private inside = false;
  private uiRoot: HTMLElement | null = null;
  /** What the zoo keeper says. */
  private readonly bubble = new SpeechBubble({ id: 'penguin-house-say', item: '', kind: 'actionFeedback' }, PALETTE.markerSky);
  private restoreInto: PenguinPlace | null = null;

  constructor(physics: Physics, controls: InteriorControls, deps: PenguinHouseDeps) {
    this.physics = physics;
    this.controls = controls;
    this.deps = deps;
    this.spaces = new SpaceManager(controls);
    this.roomRoot.name = 'the-penguin-house-inside';
    this.roomRoot.position.set(PENGUIN_ORIGIN_X, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z);
    this.roomRoot.visible = false;
    this.furnishIfLoaded();
  }

  // --------------------------------------------------------- the room, lazily

  get furnished(): boolean {
    return this.hall !== null;
  }

  furnish(): Promise<void> {
    if (this.hall) return Promise.resolve();
    return PENGUIN_ROOM.load().then(() => this.furnishIfLoaded());
  }

  private furnishIfLoaded(): void {
    const module: typeof HallModule | null = PENGUIN_ROOM.loaded;
    if (this.hall || !module) return;
    const hall = this.physics.ownedBy(
      'penguinHouse',
      () =>
        new module.PenguinHall({
          roomRoot: this.roomRoot,
          physics: this.physics,
          camera: this.deps.camera,
          bubble: this.bubble,
          changing: () => this.spaces.isChanging,
          onWatch: (camera) => this.onWatch(camera),
          paint: this.deps.paint,
          screenIsTaken: () => this.screenIsTaken(),
        }),
    );
    this.hall = hall;
    this.parkWater?.add(hall.pool);
    hall.attachPlayer(this.player);
    hall.attachParade(this.pets);
    if (this.uiRoot) hall.mountUi(this.uiRoot);
  }

  /** The park's water, which has the one mirror there is: made after this house. */
  joinWater(water: ParkWater): void {
    this.parkWater = water;
    if (this.hall) water.add(this.hall.pool);
  }
  private parkWater: ParkWater | null = null;

  private changeToRoom(midpoint: () => void, kind: SpaceChangeKind = 'iris'): void {
    this.spaces.changeToFurnished(
      () => this.hall !== null,
      () => this.furnish(),
      midpoint,
      () => undefined,
      kind,
    );
  }

  // --------------------------------------------------------------- state

  get playerIsInside(): boolean {
    return this.inside;
  }

  get isChanging(): boolean {
    return this.spaces.isChanging;
  }

  /** The light of its street lamps while she is in it, or null. */
  get lampLight(): BulbPicture | null {
    return this.inside ? (this.hall?.lampLight ?? null) : null;
  }

  /** The penguins, once the room is furnished, for the checks. */
  get penguins(): Penguins | null {
    return this.hall?.penguins ?? null;
  }

  /** She is at the bucket, throwing fish. */
  get feeding(): boolean {
    return this.hall?.feeding ?? false;
  }

  /** What she sees feeding time through. */
  get feedingCamera(): PerspectiveCamera | null {
    return this.hall?.feedingCamera ?? null;
  }

  /** `Game`, every frame she feeds them: is the view there yet? */
  viewArrived(there: boolean): void {
    this.hall?.viewArrived(there);
  }

  mountUi(uiRoot: HTMLElement): void {
    this.uiRoot = uiRoot;
    this.hall?.mountUi(uiRoot);
  }

  /** Her pets: some go down the slide by themselves. */
  attachParade(parade: Parade): void {
    this.pets = parade;
    this.hall?.attachParade(parade);
  }
  private pets: Parade | null = null;

  attachPlayer(player: Player): void {
    this.player = player;
    this.hall?.attachPlayer(player);
  }

  /** A save restored into the room: it is switched on round her, or she waits outside for it (`Arcade`'s rule). */
  adoptRestoredPlayer(): void {
    const player = this.player;
    if (!player || spaceAt(player.position.x, player.position.z) !== SPACE_PENGUIN_HOUSE) return;
    if (!this.hall) {
      console.error('Land of Good Places: restored into the Penguin House before its room was loaded. She waits outside.');
      this.restoreInto = { x: player.position.x - PENGUIN_ORIGIN_X, z: player.position.z - PENGUIN_ORIGIN_Z, facing: (player.facing * 180) / Math.PI };
      return;
    }
    this.inside = true;
    this.roomRoot.visible = true;
    this.hall.settle();
    this.spaces.holdOff();
  }

  // --------------------------------------------------------------- doors

  /** `/penguin-house` with what the link says after it, which the hall reads; or to a place in it. */
  requestEnter(to?: PenguinPlace | string, feeding = false): boolean {
    const player = this.player;
    if (!player || player.riding || this.spaces.isChanging) return false;
    this.changeToRoom(() => {
      const asked = typeof to === 'string' ? this.hall!.askedFor(to) : { at: to, feeding };
      this.enterRoom(asked.at);
      this.hall!.feedAtOnce = asked.feeding;
    });
    return true;
  }

  wayOut(): WayOut {
    return this.deps.gate;
  }

  leaveNow(then: () => void): boolean {
    const player = this.player;
    if (!player || player.riding || !this.inside || this.spaces.isChanging) return false;
    this.spaces.changeTo(() => this.standOutside(), undefined, then);
    return true;
  }

  doorBands(): PortalBand[] {
    return [penguinExitBand()];
  }

  interactZones(): InteractZone[] {
    return this.inside && this.hall ? this.hall.interactZones() : [];
  }

  /** For the park's `LabelManager`. */
  get screenLabels(): readonly ManagedLabel[] {
    return [this.bubble];
  }

  /** Where the keepers look. */
  get keeperFaces(): readonly KeeperFace[] {
    return this.hall?.keeperFaces ?? NOBODY;
  }

  startFeeding(): boolean {
    return this.inside && (this.hall?.startFeeding() ?? false);
  }

  openArea(): OpenAreaPoint[] {
    return this.hall?.openArea() ?? [];
  }

  /** What the camera looks at while she slides, in the world; else null. */
  get slideFocus(): Vector3 | null {
    return this.hall?.slideFocus ?? null;
  }

  /** Taken somewhere else behind another's iris ("Next day"). */
  releasePlayer(): void {
    if (this.inside) this.outside();
  }

  // --------------------------------------------------------------- a frame

  update(context: FrameContext): void {
    this.spaces.update(context.dt);
    const player = this.player;
    if (!player) return;
    const restore = this.restoreInto;
    if (restore && !this.spaces.isChanging) {
      this.restoreInto = null;
      this.standOutside();
      this.controls.snapCamera();
      this.changeToRoom(() => this.enterRoom(restore));
    }
    if (!this.inside || !this.hall) return;
    this.hall.update(context);
    if (this.spaces.isChanging || player.riding) return;
    if (bandWalkedThrough(penguinExitBand(), player)) this.spaces.throughDoor(() => this.standOutside());
    if (player.position.y < PENGUIN_FLOOR_Y - 3) { // flat-ok: three metres under its floor; the room is its own flat space, off the sphere
      this.enterRoom();
      this.controls.snapCamera();
    }
  }

  dispose(): void {
    this.hall?.dispose();
  }

  private enterRoom(at: PenguinPlace = PENGUIN_ARRIVAL): void {
    const { player, hall } = this;
    if (!player || !hall) return;
    this.inside = true;
    this.roomRoot.visible = true;
    hall.settle();
    player.teleportTo(PENGUIN_ORIGIN_X + at.x, PENGUIN_FLOOR_Y + (at.y ?? 0), PENGUIN_ORIGIN_Z + at.z, ((at.facing ?? PENGUIN_ARRIVAL.facing) * Math.PI) / 180);
  }

  private outside(): void {
    this.hall?.empty();
    this.inside = false;
    this.roomRoot.visible = false;
  }

  private standOutside(): void {
    const player = this.player;
    if (!player) return;
    this.outside();
    const out = this.wayOut();
    player.teleportTo(out.x, out.y, out.z, out.facing);
  }
}

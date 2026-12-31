import { Group, type PerspectiveCamera } from 'three';
import type { FrameContext, GameSystem } from '../../core/types';
import type { Player, RideHolder } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import type { InteriorControls } from '../building/Building';
import type { OpenAreaPoint } from '../dismount';
import { highlightObject } from '../highlight';
import { pressAction, type InteractZone } from '../interact';
import { PENGUIN_ROOM } from '../interiors';
import { SpaceManager, type SpaceChangeKind } from '../SpaceManager';
import { SPACE_PENGUIN_HOUSE, spaceAt } from '../spaces';
import { bandWalkedThrough, type PortalBand } from '../tapSpacing';
import type { WayOut } from '../wayOut';
import { BUCKET, FEED_SPOT, PENGUIN_ARRIVAL, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, penguinStandSpots, toPicture, toRoom } from './layout';
import type { Feeding } from './feeding';
import type { IceSlide } from './iceSlide';
import type { Penguins } from './Penguins';
import type * as RoomModule from './room';
import type { PenguinRoomContent } from './room';
import { penguinExitBand } from './shell';

export interface PenguinHouseDeps {
  /** Where the way out leads while the park has no plot for the house: the park's own way in. */
  readonly gate: WayOut;
}

/** Feeding time: this long after she first comes in, and this long after the last one, seconds. It waits for her. */
const FIRST_FEED = 12;
const NEXT_FEED = 60;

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

  private readonly physics: Physics;
  private readonly deps: PenguinHouseDeps;
  private readonly controls: InteriorControls;
  private readonly spaces: SpaceManager;
  private player: Player | null = null;
  private room: { readonly content: PenguinRoomContent; readonly penguins: Penguins; readonly feeding: Feeding; readonly slide: IceSlide } | null = null;
  private inside = false;
  private uiRoot: HTMLElement | null = null;
  private feedIn = FIRST_FEED;
  /** A link's: feeding time at once. */
  private feedAtOnce = false;
  private readonly feeder: RideHolder = { holding: 'the fish bucket', letGo: () => this.stopFeeding(), companion: 'not a ride' };
  private feedZone: InteractZone | null = null;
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
    return this.room !== null;
  }

  furnish(): Promise<void> {
    if (this.room) return Promise.resolve();
    return PENGUIN_ROOM.load().then(() => this.furnishIfLoaded());
  }

  private furnishIfLoaded(): void {
    const module: typeof RoomModule | null = PENGUIN_ROOM.loaded;
    if (this.room || !module) return;
    this.room = this.physics.ownedBy('penguinHouse', () => {
      const content = module.furnishPenguinRoom({ roomRoot: this.roomRoot, physics: this.physics });
      const penguins = new module.Penguins(this.physics);
      this.roomRoot.add(penguins.root);
      penguins.onSplash = (_x, _z, hard) => module.playPenguinSplash(hard);
      const feeding = new module.Feeding({ picture: content.picture, penguins, leave: () => this.stopFeeding() });
      feeding.setBucketFull(false);
      this.roomRoot.updateMatrixWorld(true);
      this.physics.solid(feeding.pail, 'hull', 'penguin house fish bucket');
      const slide = new module.IceSlide(this.physics, (x, z) => penguins.onSplash(x, z, 1));
      return { content, penguins, feeding, slide };
    });
    if (this.uiRoot) this.room.feeding.mountUi(this.uiRoot);
  }

  private changeToRoom(midpoint: () => void, kind: SpaceChangeKind = 'iris'): void {
    this.spaces.changeToFurnished(
      () => this.room !== null,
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

  /** The penguins, once the room is furnished, for the checks. */
  get penguins(): Penguins | null {
    return this.room?.penguins ?? null;
  }

  /** She is at the bucket, throwing fish. */
  get feeding(): boolean {
    return this.room?.feeding.playing ?? false;
  }

  /** What she sees feeding time through. */
  get feedingCamera(): PerspectiveCamera | null {
    return this.room?.feeding.camera ?? null;
  }

  /** `Game`, every frame she feeds them: is the view there yet? */
  viewArrived(there: boolean): void {
    this.room?.feeding.arrived(there);
  }

  mountUi(uiRoot: HTMLElement): void {
    this.uiRoot = uiRoot;
    this.room?.feeding.mountUi(uiRoot);
  }

  attachPlayer(player: Player): void {
    this.player = player;
  }

  /** A save restored into the room: it is switched on round her, or she waits outside for it (`Arcade`'s rule). */
  adoptRestoredPlayer(): void {
    const player = this.player;
    if (!player || spaceAt(player.position.x, player.position.z) !== SPACE_PENGUIN_HOUSE) return;
    if (!this.room) {
      console.error('Land of Good Places: restored into the Penguin House before its room was loaded. She waits outside.');
      this.restoreInto = { x: player.position.x - PENGUIN_ORIGIN_X, z: player.position.z - PENGUIN_ORIGIN_Z, facing: (player.facing * 180) / Math.PI };
      return;
    }
    this.inside = true;
    this.roomRoot.visible = true;
    this.room.penguins.settle();
    this.spaces.holdOff();
  }

  // --------------------------------------------------------------- doors

  /** `/penguin-house`, and `?at=x,z&facing=deg` in the room's own metres. */
  requestEnter(at?: PenguinPlace, feeding = false): boolean {
    const player = this.player;
    if (!player || player.riding || this.spaces.isChanging) return false;
    this.feedAtOnce = feeding;
    this.changeToRoom(() => this.enterRoom(at));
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
    if (!this.inside || !this.room || this.feedIn > 0 || this.feeding) return [];
    this.feedZone ??= this.bucketZone(this.room.feeding);
    return [this.feedZone];
  }

  private bucketZone(feeding: Feeding): InteractZone {
    const at = toRoom(BUCKET.x, BUCKET.z);
    return {
      id: 'penguins:feed',
      label: 'Feeding time!',
      x: PENGUIN_ORIGIN_X + at.x,
      y: PENGUIN_FLOOR_Y + 0.5,
      z: PENGUIN_ORIGIN_Z + at.z,
      pickRadius: 0.8,
      standX: PENGUIN_ORIGIN_X + FEED_SPOT.x,
      standZ: PENGUIN_ORIGIN_Z + FEED_SPOT.z,
      standRadius: 2.2,
      verb: 'Feed',
      highlight: highlightObject(feeding.bucket),
      actions: () => pressAction('Feed them!', () => this.startFeeding(), 'fish'),
    };
  }

  // -------------------------------------------------------- feeding time

  startFeeding(): boolean {
    const { player, room } = this;
    if (!player || !room || player.riding || !this.inside || this.feeding) return false;
    player.beginRide(this.feeder);
    player.ridePosture = 'walking';
    player.setScriptedWalk(0);
    player.setRidePose(PENGUIN_ORIGIN_X + FEED_SPOT.x, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z + FEED_SPOT.z, (FEED_SPOT.facing * Math.PI) / 180);
    room.feeding.start();
    this.onWatch(room.feeding.camera);
    return true;
  }

  /** All fed, or she has had enough: back on her own feet by the bucket. */
  private stopFeeding(): void {
    const { player, room } = this;
    if (!room || !this.feeding) return;
    // Fed: the next time is a while off. Left early: it waits for her.
    if (room.feeding.game.won) this.feedIn = NEXT_FEED;
    room.feeding.stop();
    room.feeding.setBucketFull(this.feedIn <= 0);
    if (player?.rideHolder === this.feeder) player.endRide({ x: PENGUIN_ORIGIN_X + FEED_SPOT.x, y: PENGUIN_FLOOR_Y, z: PENGUIN_ORIGIN_Z + FEED_SPOT.z, facing: (FEED_SPOT.facing * Math.PI) / 180 });
    this.onWatch(null);
  }

  private feedingTime(room: NonNullable<PenguinHouse['room']>, dt: number): void {
    if (this.feeding) {
      if (!room.feeding.update(dt)) this.stopFeeding();
      return;
    }
    if (this.feedAtOnce && !this.spaces.isChanging) {
      this.feedAtOnce = false;
      this.feedIn = 0;
      room.feeding.setBucketFull(true);
      this.startFeeding();
      return;
    }
    if (this.feedIn <= 0) return;
    this.feedIn -= dt;
    if (this.feedIn > 0) return;
    room.feeding.setBucketFull(true);
    PENGUIN_ROOM.loaded?.playFeedingBell();
    room.penguins.gather(true);
  }

  openArea(): OpenAreaPoint[] {
    return penguinStandSpots().map((spot) => ({ x: PENGUIN_ORIGIN_X + spot.x, z: PENGUIN_ORIGIN_Z + spot.z }));
  }

  /** Taken somewhere else behind another's iris ("Next day"). */
  releasePlayer(): void {
    if (!this.inside) return;
    this.stopFeeding();
    this.inside = false;
    this.roomRoot.visible = false;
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
    if (!this.inside || !this.room) return;
    this.room.slide.update(context.dt, player);
    const her = toPicture(player.position.x - PENGUIN_ORIGIN_X, player.position.z - PENGUIN_ORIGIN_Z);
    this.feedingTime(this.room, context.dt);
    this.room.penguins.update(context.dt, { ...her, slide: this.room.slide.going });
    if (this.spaces.isChanging || player.riding) return;
    if (bandWalkedThrough(penguinExitBand(), player)) this.spaces.throughDoor(() => this.standOutside());
    if (player.position.y < PENGUIN_FLOOR_Y - 3) { // flat-ok: three metres under its floor; the room is its own flat space, off the sphere
      this.enterRoom();
      this.controls.snapCamera();
    }
  }

  dispose(): void {
    this.room?.feeding.dispose();
    this.room?.penguins.dispose();
  }

  private enterRoom(at: PenguinPlace = PENGUIN_ARRIVAL): void {
    const player = this.player;
    if (!player) return;
    this.inside = true;
    this.roomRoot.visible = true;
    this.room?.penguins.settle();
    player.teleportTo(PENGUIN_ORIGIN_X + at.x, PENGUIN_FLOOR_Y + (at.y ?? 0), PENGUIN_ORIGIN_Z + at.z, ((at.facing ?? PENGUIN_ARRIVAL.facing) * Math.PI) / 180);
  }

  private standOutside(): void {
    const player = this.player;
    if (!player) return;
    this.inside = false;
    this.roomRoot.visible = false;
    const out = this.wayOut();
    player.teleportTo(out.x, out.y, out.z, out.facing);
  }
}

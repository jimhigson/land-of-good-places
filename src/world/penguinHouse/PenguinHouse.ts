import { Group } from 'three';
import type { FrameContext, GameSystem } from '../../core/types';
import type { Player } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import type { InteriorControls } from '../building/Building';
import type { OpenAreaPoint } from '../dismount';
import type { InteractZone } from '../interact';
import { PENGUIN_ROOM } from '../interiors';
import { SpaceManager, type SpaceChangeKind } from '../SpaceManager';
import { SPACE_PENGUIN_HOUSE, spaceAt } from '../spaces';
import { bandWalkedThrough, type PortalBand } from '../tapSpacing';
import type { WayOut } from '../wayOut';
import { PENGUIN_ARRIVAL, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, penguinStandSpots, toPicture } from './layout';
import type { Penguins } from './Penguins';
import type * as RoomModule from './room';
import type { PenguinRoomContent } from './room';
import { penguinExitBand } from './shell';

export interface PenguinHouseDeps {
  /** Where the way out leads while the park has no plot for the house: the park's own way in. */
  readonly gate: WayOut;
}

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

  private readonly physics: Physics;
  private readonly deps: PenguinHouseDeps;
  private readonly controls: InteriorControls;
  private readonly spaces: SpaceManager;
  private player: Player | null = null;
  private room: { readonly content: PenguinRoomContent; readonly penguins: Penguins } | null = null;
  private inside = false;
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
      return { content, penguins };
    });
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
  requestEnter(at?: PenguinPlace): boolean {
    const player = this.player;
    if (!player || player.riding || this.spaces.isChanging) return false;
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
    return [];
  }

  openArea(): OpenAreaPoint[] {
    return penguinStandSpots().map((spot) => ({ x: PENGUIN_ORIGIN_X + spot.x, z: PENGUIN_ORIGIN_Z + spot.z }));
  }

  /** Taken somewhere else behind another's iris ("Next day"). */
  releasePlayer(): void {
    if (!this.inside) return;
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
    const her = toPicture(player.position.x - PENGUIN_ORIGIN_X, player.position.z - PENGUIN_ORIGIN_Z);
    this.room.penguins.update(context.dt, { ...her, along: null });
    if (this.spaces.isChanging || player.riding) return;
    if (bandWalkedThrough(penguinExitBand(), player)) this.spaces.throughDoor(() => this.standOutside());
    if (player.position.y < PENGUIN_FLOOR_Y - 3) { // flat-ok: three metres under its floor; the room is its own flat space, off the sphere
      this.enterRoom();
      this.controls.snapCamera();
    }
  }

  dispose(): void {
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

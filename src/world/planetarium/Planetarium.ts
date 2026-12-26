import { Group, Vector3, type PerspectiveCamera } from 'three';
import type { FrameContext, GameSystem } from '../../core/types';
import type { IsoCamera } from '../../core/IsoCamera';
import type { Player, RideHolder } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import { createPlanetariumExterior } from '../../art/models/planetariumAssets';
import { NameLabel } from '../../ui/NameLabel';
import { ANCHORS_BY_ID } from '../anchors';
import { standInPlot, type AnchorPlots } from '../AnchorPlots';
import type { InteriorControls } from '../building/Building';
import { groundUnder } from '../building/ground';
import { BuildingFrame } from '../buildingFrame';
import type { OpenAreaPoint } from '../dismount';
import { segmentAlongGround } from '../geo/segmentAlongGround';
import { highlightInstance } from '../highlight';
import { pressAction, type InteractZone } from '../interact';
import { PLANETARIUM_ROOM } from '../interiors';
import type { PlacedEntry } from '../parkLayout';
import { SPACE_PLANETARIUM, spaceAt } from '../spaces';
import { SpaceManager, type SpaceChangeKind } from '../SpaceManager';
import { STAR_DATA } from '../stars/catalogue';
import { bandWalkedThrough, type PortalBand } from '../tapSpacing';
import { terrainHeight } from '../terrain';
import type { WayOut } from '../wayOut';
import { PLANETARIUM_DRUM_Z, PLANETARIUM_TOP_Y } from './dimensions';
import {
  PLANETARIUM_ARRIVAL,
  PLANETARIUM_FLOOR_Y,
  PLANETARIUM_ORIGIN_X,
  PLANETARIUM_ORIGIN_Z,
  PLANETARIUM_SEATS,
  planetariumStandSpots,
  type PlanetariumSeat,
} from './layout';
import type { PlanetariumRoomContent } from './room';
import type { StarShow } from './show';
import type { ShowHud } from './showHud';
import { PLANETARIUM_ENTRANCE_ZONE, planetariumEntryBand, planetariumExitBand, planetariumSink } from './shell';

export interface PlanetariumDeps {
  readonly plot: PlacedEntry;
  readonly anchorPlots: AnchorPlots;
  readonly camera: IsoCamera;
}

/** Where a link or a save puts her in the room, room-local. */
export interface PlanetariumPlace {
  readonly x: number;
  readonly z: number;
  /** `Player.facing`, degrees. */
  readonly facing?: number;
}

/** How near she comes before the room is fetched, and how far she steps off a door that would not open. The arcade's figures. */
const PREFETCH_RADIUS = 18;
const DOOR_STEP_AWAY = 1.5;
const DOORMAT_LOOK = 1.5;
/** How near a seat's middle a tap means that seat. */
const SEAT_PICK_RADIUS = 0.72;
/** Seconds for the house lights to go down, or come up. */
const LIGHTS_SECONDS = 1.4;

/**
 * **The planetarium** (Jim, 26 December 2026): a domed building whose door leads
 * to a round dark room, its own space, where she sits down and watches a show of
 * the real constellations (`show.ts`). The arcade's shape throughout
 * (`arcade/Arcade.ts`): the outside in its plot, the inside a lazy chunk built
 * behind the door's iris.
 */
export class Planetarium implements GameSystem {
  readonly name = 'planetarium';
  readonly roomRoot = new Group();
  readonly parkRoot = new Group();
  readonly frame: BuildingFrame;
  /** The show has begun, seen through this camera; or `null`, it is over. `Game` takes the view there and back. */
  onWatch: (camera: PerspectiveCamera | null) => void = () => undefined;

  private readonly physics: Physics;
  private readonly controls: InteriorControls;
  private readonly deps: PlanetariumDeps;
  private readonly spaces: SpaceManager;
  private readonly nameLabel: NameLabel;
  private readonly from = new Vector3();
  private readonly seatHolder: RideHolder = { holding: 'a planetarium seat', letGo: () => this.standUp(), companion: 'not a ride' };
  private player: Player | null = null;
  private uiRoot: HTMLElement | null = null;
  private room: { readonly content: PlanetariumRoomContent; readonly show: StarShow; readonly hud: ShowHud | null } | null = null;
  private inside = false;
  private doorRefused = false;
  private restoreInto: PlanetariumPlace | null = null;
  private seat: PlanetariumSeat | null = null;
  /** The view has reached the dome, so the show runs. */
  private arrived = false;
  private lights = 1;

  constructor(physics: Physics, controls: InteriorControls, deps: PlanetariumDeps) {
    this.physics = physics;
    this.controls = controls;
    this.deps = deps;
    this.spaces = new SpaceManager(controls);
    this.roomRoot.name = 'the-planetarium-inside';
    this.roomRoot.position.set(PLANETARIUM_ORIGIN_X, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_Z);
    this.roomRoot.visible = false;
    this.furnishIfLoaded();

    const plot = deps.plot;
    const yaw = Math.atan2(plot.entranceX - plot.x, plot.entranceZ - plot.z);
    const ground = terrainHeight(plot.x, plot.z);
    const sink = planetariumSink(new BuildingFrame(plot.x, plot.z, yaw, ground));
    this.frame = new BuildingFrame(plot.x, plot.z, yaw, ground + sink);
    const exterior = createPlanetariumExterior();
    const group = deps.anchorPlots.getGroup('planetarium');
    this.parkRoot.name = 'the-planetarium-outside';
    this.parkRoot.add(exterior.root);
    segmentAlongGround(this.parkRoot);
    standInPlot(group, this.parkRoot, plot.x, plot.z, sink, yaw);
    group.add(this.parkRoot);
    deps.anchorPlots.setPlaceholderVisible('planetarium', false);
    // Solid as drawn; what glows is a hand's breadth of light on it.
    physics.solid(exterior.body, 'mesh', 'planetarium');

    this.nameLabel = new NameLabel({ id: 'planetarium-name', item: PLANETARIUM_ENTRANCE_ZONE, kind: 'name' }, ANCHORS_BY_ID.planetarium.signTitle, ANCHORS_BY_ID.planetarium.accent);
    this.nameLabel.sprite.position.set(0, PLANETARIUM_TOP_Y + 0.8, PLANETARIUM_DRUM_Z);
    this.parkRoot.add(this.nameLabel.sprite);
  }

  // --------------------------------------------------------- the room, lazily

  get furnished(): boolean {
    return this.room !== null;
  }

  furnish(): Promise<void> {
    if (this.room) return Promise.resolve();
    return Promise.all([PLANETARIUM_ROOM.load(), STAR_DATA.load()]).then(() => this.furnishIfLoaded());
  }

  private furnishIfLoaded(): void {
    const module = PLANETARIUM_ROOM.loaded;
    if (this.room || !module || !STAR_DATA.loaded) return;
    const content = this.physics.ownedBy('planetarium', () => module.furnishPlanetariumRoom({ roomRoot: this.roomRoot, physics: this.physics }));
    const show = new module.StarShow();
    this.roomRoot.add(show.root);
    this.room = { content, show, hud: this.uiRoot ? this.makeHud(module.ShowHud, this.uiRoot) : null };
  }

  private makeHud(Hud: typeof ShowHud, uiRoot: HTMLElement): ShowHud {
    return new Hud(uiRoot, {
      next: () => {
        if (!this.room?.show.next()) this.standUp();
      },
      back: () => this.room?.show.back(),
      leave: () => this.standUp(),
    });
  }

  mountUi(uiRoot: HTMLElement): void {
    this.uiRoot = uiRoot;
    const module = PLANETARIUM_ROOM.loaded;
    if (this.room && !this.room.hud && module) this.room = { ...this.room, hud: this.makeHud(module.ShowHud, uiRoot) };
  }

  /** The show, once the room is furnished, for the checks. */
  get show(): StarShow | null {
    return this.room?.show ?? null;
  }

  private changeToRoom(midpoint: () => void, kind: SpaceChangeKind = 'iris'): void {
    this.spaces.changeToFurnished(
      () => this.room !== null,
      () => this.furnish(),
      midpoint,
      () => {
        this.doorRefused = true;
      },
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

  /** She is in a seat, watching. */
  get watching(): boolean {
    return this.seat !== null;
  }

  /** Where the paths come to the door. */
  get doormat(): { readonly x: number; readonly z: number } {
    return { x: this.deps.plot.entranceX, z: this.deps.plot.entranceZ };
  }

  attachPlayer(player: Player): void {
    this.player = player;
  }

  /** A save restored into the room: it is switched on round her, or she waits at the door for it (`Arcade`'s rule). */
  adoptRestoredPlayer(): void {
    const player = this.player;
    if (!player || spaceAt(player.position.x, player.position.z) !== SPACE_PLANETARIUM) return;
    if (!this.room) {
      console.error('Land of Good Places: restored into the planetarium before its room was loaded. She waits at the door.');
      this.restoreInto = { x: player.position.x - PLANETARIUM_ORIGIN_X, z: player.position.z - PLANETARIUM_ORIGIN_Z, facing: (player.facing * 180) / Math.PI };
      return;
    }
    this.inside = true;
    this.roomRoot.visible = true;
    this.spaces.holdOff();
  }

  // --------------------------------------------------------------- doors

  /** `/planetarium`, and `?at=x,z&facing=deg` in the room's own metres; with `seat`, sat down with the show on. */
  requestEnter(at?: PlanetariumPlace, seat = false): boolean {
    const player = this.player;
    if (!player || player.riding || this.spaces.isChanging) return false;
    this.changeToRoom(() => {
      this.enterRoom(at);
      if (seat) this.sitIn(PLANETARIUM_SEATS[0] as PlanetariumSeat);
    });
    return true;
  }

  /** `/planetarium-door`: on the doormat, facing the door. */
  requestEnterDoor(): boolean {
    const player = this.player;
    if (!player || player.riding || this.spaces.isChanging) return false;
    this.spaces.changeTo(() => this.standOutside(this.frame.yaw + Math.PI));
    return true;
  }

  wayOut(): WayOut {
    const mat = this.doormat;
    return { x: mat.x, y: groundUnder(this.physics, mat.x, mat.z, terrainHeight(mat.x, mat.z) + DOORMAT_LOOK), z: mat.z, facing: this.frame.yaw };
  }

  leaveNow(then: () => void): boolean {
    const player = this.player;
    if (!player || player.riding || !this.inside || this.spaces.isChanging) return false;
    this.spaces.changeTo(() => this.standOutside(), undefined, then);
    return true;
  }

  doorBands(): PortalBand[] {
    return [planetariumEntryBand(this.frame), planetariumExitBand()];
  }

  interactZones(): InteractZone[] {
    const room = this.room;
    if (!this.inside || !room) return [this.entranceZone()];
    return PLANETARIUM_SEATS.map((seat, i): InteractZone => ({
      id: `planetarium-seat:${seat.id}`,
      label: 'a planetarium seat',
      x: PLANETARIUM_ORIGIN_X + seat.x,
      y: PLANETARIUM_FLOOR_Y + 0.6,
      z: PLANETARIUM_ORIGIN_Z + seat.z,
      pickRadius: SEAT_PICK_RADIUS,
      standX: PLANETARIUM_ORIGIN_X + seat.standX,
      standZ: PLANETARIUM_ORIGIN_Z + seat.standZ,
      standRadius: 0.8,
      verb: 'Sit',
      highlight: highlightInstance(room.content.seats, i),
      actions: () => (this.player?.riding ? [] : pressAction('Watch', () => this.sit(seat), 'seat')),
    }));
  }

  openArea(): OpenAreaPoint[] {
    return planetariumStandSpots().map((spot) => ({ x: PLANETARIUM_ORIGIN_X + spot.x, z: PLANETARIUM_ORIGIN_Z + spot.z }));
  }

  /** Taken somewhere else behind another's iris ("Next day"). */
  releasePlayer(): void {
    if (!this.inside) return;
    this.inside = false;
    this.roomRoot.visible = false;
  }

  // ---------------------------------------------------------- sitting down

  private sit(seat: PlanetariumSeat): void {
    if (!this.inside || this.player?.riding || this.spaces.isChanging) return;
    this.sitIn(seat);
  }

  private sitIn(seat: PlanetariumSeat): void {
    const { player, room } = this;
    if (!player || !room) return;
    player.beginRide(this.seatHolder);
    player.setRidePose(PLANETARIUM_ORIGIN_X + seat.x, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_Z + seat.z, seat.yaw);
    player.ridePosture = 'listening';
    this.seat = seat;
    this.arrived = false;
    room.show.start();
    this.onWatch(room.show.camera);
  }

  /** The show is over, or she has had enough: up, in front of her seat, with the lights coming back. */
  standUp(): void {
    const { seat, player } = this;
    if (!seat) return;
    this.seat = null;
    this.room?.hud?.show(false);
    if (player?.riding) player.endRide({ x: PLANETARIUM_ORIGIN_X + seat.standX, y: PLANETARIUM_FLOOR_Y, z: PLANETARIUM_ORIGIN_Z + seat.standZ });
    this.onWatch(null);
  }

  /** `Game`, every frame she watches: is the view at the dome yet? */
  viewArrived(arrived: boolean): void {
    this.arrived = arrived;
  }

  private updateShow(room: NonNullable<Planetarium['room']>, dt: number): void {
    const { seat, player } = this;
    // Something else ended the ride.
    if (seat && !player?.riding) this.standUp();
    const on = this.seat !== null;
    this.lights = Math.min(1, Math.max(0, this.lights + (on ? -dt : dt) / LIGHTS_SECONDS));
    room.content.setLights(this.lights);
    const { show, hud } = room;
    show.dim(1 - this.lights);
    if (!on) {
      room.content.raiseSkyline(1);
      if (this.lights === 1 && show.root.visible) show.stop();
      return;
    }
    const aspect = typeof window === 'undefined' ? 1 : window.innerWidth / Math.max(1, window.innerHeight);
    if (hud) show.aside = hud.aside;
    if (!show.update(dt, this.arrived, aspect)) {
      this.standUp();
      return;
    }
    room.content.raiseSkyline(show.level);
    hud?.say(show.card, show.at === 0, show.at === show.parts - 1);
    hud?.show(this.arrived);
  }

  // --------------------------------------------------------------- a frame

  update(context: FrameContext): void {
    this.spaces.update(context.dt);
    this.updateNameLabel();
    const player = this.player;
    if (!player) return;
    const restore = this.restoreInto;
    if (restore && !this.spaces.isChanging) {
      this.restoreInto = null;
      this.standOutside(this.frame.yaw);
      this.controls.snapCamera();
      this.changeToRoom(() => this.enterRoom(restore));
    }
    if (!this.room && !this.inside && Math.hypot(player.position.x - this.frame.x, player.position.z - this.frame.z) < PREFETCH_RADIUS) {
      PLANETARIUM_ROOM.load().catch(() => {
        // The door asks again.
      });
    }
    if (this.inside && this.room) this.updateShow(this.room, context.dt);
    if (!this.spaces.isChanging && !player.riding) this.checkDoorways(player);
    if (this.inside && !this.spaces.isChanging && player.position.y < PLANETARIUM_FLOOR_Y - 2) { // flat-ok: two metres under the planetarium's floor; the room is its own flat space, off the sphere
      this.enterRoom();
      this.controls.snapCamera();
    }
  }

  dispose(): void {
    this.room?.hud?.dispose();
    this.room?.show.dispose();
  }

  private updateNameLabel(): void {
    if (this.inside) {
      this.nameLabel.withhold();
      return;
    }
    const camera = this.deps.camera;
    const at = this.nameLabel.sprite.getWorldPosition(this.from);
    this.nameLabel.updateScreenSize(camera.worldUnitsPerPixel, at.distanceTo(camera.focusPoint));
  }

  private checkDoorways(player: Player): void {
    if (this.inside) {
      if (bandWalkedThrough(planetariumExitBand(), player)) this.spaces.throughDoor(() => this.standOutside());
      return;
    }
    if (this.spaces.settling) return;
    const band = planetariumEntryBand(this.frame);
    if (this.doorRefused) {
      if (Math.hypot(player.position.x - band.centreX, player.position.z - band.centreZ) > band.halfAlong + DOOR_STEP_AWAY) this.doorRefused = false;
      return;
    }
    if (bandWalkedThrough(band, player)) this.changeToRoom(() => this.enterRoom(), 'door');
  }

  private enterRoom(at: PlanetariumPlace = PLANETARIUM_ARRIVAL): void {
    const player = this.player;
    if (!player) return;
    this.inside = true;
    this.roomRoot.visible = true;
    player.teleportTo(PLANETARIUM_ORIGIN_X + at.x, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_Z + at.z, ((at.facing ?? PLANETARIUM_ARRIVAL.facing) * Math.PI) / 180);
  }

  private standOutside(facing = this.frame.yaw): void {
    const player = this.player;
    if (!player) return;
    this.inside = false;
    this.roomRoot.visible = false;
    const out = this.wayOut();
    player.teleportTo(out.x, out.y, out.z, facing);
  }

  /** The building from outside: walking in through the door is what enters. */
  private entranceZone(): InteractZone {
    const band = planetariumEntryBand(this.frame);
    const { plot } = this.deps;
    return {
      id: PLANETARIUM_ENTRANCE_ZONE,
      label: ANCHORS_BY_ID.planetarium.signTitle,
      x: plot.x,
      y: terrainHeight(plot.x, plot.z),
      z: plot.z,
      pickRadius: Math.hypot(plot.entranceX - plot.x, plot.entranceZ - plot.z) + 0.5,
      standX: band.centreX,
      standZ: band.centreZ,
    };
  }
}

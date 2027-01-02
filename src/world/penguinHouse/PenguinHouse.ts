import { Group, Vector3, type PerspectiveCamera } from 'three';
import type { Parade } from '../../entities/parade/Parade';
import type { IsoCamera } from '../../core/IsoCamera';
import { PALETTE } from '../../core/palette';
import type { FrameContext, GameSystem } from '../../core/types';
import type { Player } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import { NameLabel } from '../../ui/NameLabel';
import { ANCHORS_BY_ID } from '../anchors';
import { standInPlot, type AnchorPlots } from '../AnchorPlots';
import { groundUnder } from '../building/ground';
import { BuildingFrame } from '../buildingFrame';
import type { InteriorControls } from '../building/Building';
import type { ManagedLabel } from '../../ui/LabelManager';
import { SpeechBubble } from '../../ui/SpeechBubble';
import type { BulbPicture } from '../BulbLight';
import type { OpenAreaPoint } from '../dismount';
import { PLAYER_RADIUS } from '../../core/constants';
import { segmentAlongGround } from '../geo/segmentAlongGround';
import type { KeeperFace } from '../KeeperFaces';
import type { ParkWater } from '../parkWater/ParkWater';
import type { InteractZone } from '../interact';
import { ParkPlayers, type Actor } from '../players';
import { PENGUIN_ROOM } from '../interiors';
import type { PlacedEntry } from '../parkLayout';
import { Occupancy, type Visitor, type VisitorHost } from '../occupancy';
import type { SpaceChangeKind, SpaceTransitionControls } from '../SpaceManager';
import { SPACE_PENGUIN_HOUSE, spaceAt } from '../spaces';
import { bandWalkedThrough, type PortalBand } from '../tapSpacing';
import { terrainHeight } from '../terrain';
import type { WayOut } from '../wayOut';
import { PENGUIN_ARRIVAL, PENGUIN_BASE_RADIUS, PENGUIN_DOME_Z, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, PENGUIN_PORCH_FRONT_Z, PENGUIN_PORCH_HALF_X, PENGUIN_TOP_Y } from './dimensions';
import type * as HallModule from './hall';
import type { PenguinHall } from './hall';
import type { Penguins } from './Penguins';
import { PENGUIN_ENTRANCE_ZONE, penguinEntryBand, penguinExitBand, penguinSink } from './shell';

export interface PenguinHouseDeps {
  readonly plot: PlacedEntry;
  readonly anchorPlots: AnchorPlots;
  /** For sizing what is said on the screen. */
  readonly camera: IsoCamera;
  /**
   * Offers penguin face paint to the child whose chip it was. **One that
   * takes her** (`(by) => ...`) is offered to every child; one that takes
   * nobody (`() => ...`) paints player one, and is offered to her alone
   * (`PenguinStall`).
   */
  readonly paint: (by?: Actor) => void;
}

/** How near she comes before the hall is fetched, and how far she steps off a door that would not open. The arcade's figures. */
const PREFETCH_RADIUS = 18;
const DOOR_STEP_AWAY = 1.5;
const DOORMAT_LOOK = 1.5;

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
 * a lazy chunk, built behind the door's iris. Its outside comes quietly after
 * the start too (`laterParts.ts`), and is stood up when it is here.
 */
export class PenguinHouse implements GameSystem, VisitorHost {
  readonly name = 'penguinHouse';
  /** Its doors open for every child, each on her own ({@link Occupancy}). */
  readonly servesVisitors = true;
  readonly roomRoot = new Group();
  /** What hangs over its plot: its name. */
  readonly parkRoot = new Group();
  readonly frame: BuildingFrame;
  private readonly nameLabel: NameLabel;
  private readonly from = new Vector3();
  private readonly sink: number;
  private outside: Group | null = null;
  /** `Game` puts her view here at feeding time, and back on her with null. */
  onWatch: (camera: PerspectiveCamera | null) => void = () => undefined;

  /** `Game`: a selfie or a panel has the screen. */
  screenIsTaken: () => boolean = () => false;

  private readonly physics: Physics;
  private readonly deps: PenguinHouseDeps;
  private readonly controls: InteriorControls;
  /** Every child in the park, player one first: who is in the hall, and each one's own door. */
  private readonly occupancy = new Occupancy();
  private hall: PenguinHall | null = null;
  private uiRoot: HTMLElement | null = null;
  /** What the zoo keeper says. */
  private readonly bubble = new SpeechBubble({ id: 'penguin-house-say', item: '', kind: 'actionFeedback' }, PALETTE.markerSky);
  private restoreInto: PenguinPlace | null = null;

  constructor(physics: Physics, controls: InteriorControls, deps: PenguinHouseDeps) {
    this.physics = physics;
    this.controls = controls;
    this.deps = deps;
    this.roomRoot.name = 'the-penguin-house-inside';
    this.roomRoot.position.set(PENGUIN_ORIGIN_X, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z);
    this.roomRoot.visible = false;
    this.furnishIfLoaded();

    const { plot, anchorPlots } = deps;
    const yaw = Math.atan2(plot.entranceX - plot.x, plot.entranceZ - plot.z);
    const ground = terrainHeight(plot.x, plot.z);
    this.sink = penguinSink(new BuildingFrame(plot.x, plot.z, yaw, ground));
    this.frame = new BuildingFrame(plot.x, plot.z, yaw, ground + this.sink);
    anchorPlots.setPlaceholderVisible('penguinHouse', false);
    const { signTitle, accent } = ANCHORS_BY_ID.penguinHouse;
    this.nameLabel = new NameLabel({ id: 'penguin-house-name', item: PENGUIN_ENTRANCE_ZONE, kind: 'name' }, signTitle.replace('The ', ''), accent); // A plate is as wide as fifteen letters.
    this.nameLabel.place = true;
    this.nameLabel.sprite.position.set(0, PENGUIN_TOP_Y + 0.8, PENGUIN_DOME_Z);
    this.parkRoot.name = 'the-penguin-house-name';
    this.parkRoot.add(this.nameLabel.sprite);
    this.stand(this.parkRoot);
    this.standOutsideUp();
  }

  // ------------------------------------------------------------- the outside

  private stand(root: Group): void {
    const { plot, anchorPlots } = this.deps;
    const group = anchorPlots.getGroup('penguinHouse');
    standInPlot(group, root, plot.x, plot.z, this.sink, this.frame.yaw);
    group.add(root);
  }

  /** The igloo, as soon as it is here: solid as drawn. */
  private standOutsideUp(): void {
    const module = PENGUIN_ROOM.loaded;
    if (this.outside || !module) return;
    const { root, solids } = module.buildPenguinOutside();
    segmentAlongGround(root);
    this.stand(root);
    root.updateMatrixWorld(true);
    this.physics.ownedBy('penguin house', () => solids.forEach((part) => this.physics.solid(part, 'mesh', 'Penguin House')));
    this.outside = root;
    this.onStood?.();
  }

  /** Whether she is where the igloo and its tunnel stand, or against them. */
  private onItsPlace({ position }: Player): boolean {
    const { x, z } = this.frame.toLocal(position.x, position.y, position.z, this.from);
    const clear = PLAYER_RADIUS + 0.3;
    return Math.hypot(x, z - PENGUIN_DOME_Z) < PENGUIN_BASE_RADIUS + clear || (Math.abs(x) < PENGUIN_PORCH_HALF_X + clear && z > PENGUIN_DOME_Z && z < PENGUIN_PORCH_FRONT_Z + clear);
  }

  /** Calls `then` once the igloo stands: now, if it does. */
  whenStood(then: () => void): void {
    if (this.outside) then();
    else this.onStood = then;
  }
  private onStood: (() => void) | null = null;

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
          changing: (player) => (player ? (this.occupancy.of(player)?.spaces.isChanging ?? false) : this.isChanging),
          inside: (player) => this.isInside(player),
          onWatch: (camera) => this.onWatch(camera),
          paint: this.deps.paint,
          screenIsTaken: () => this.screenIsTaken(),
        }),
    );
    this.hall = hall;
    this.parkWater?.add(hall.pool);
    hall.attachPlayers(this.players);
    hall.attachParade(this.pets);
    if (this.uiRoot) hall.mountUi(this.uiRoot);
  }

  /** The park's water, which has the one mirror there is: made after this house. */
  joinWater(water: ParkWater): void {
    this.parkWater = water;
    if (this.hall) water.add(this.hall.pool);
  }
  private parkWater: ParkWater | null = null;

  private changeToRoom(visitor: Visitor, midpoint: () => void, kind: SpaceChangeKind = 'iris'): void {
    visitor.spaces.changeToFurnished(
      () => this.hall !== null,
      () => this.furnish(),
      midpoint,
      () => {
        visitor.doorRefused = true;
      },
      kind,
    );
  }

  // --------------------------------------------------------------- state

  /** Player one is in the hall. */
  get playerIsInside(): boolean {
    return this.occupancy.first?.inside ?? false;
  }

  /** Whether `player` is in the hall: either child. */
  isInside(player: Player): boolean {
    return this.occupancy.of(player)?.inside ?? false;
  }

  /** One of player one's changes of space is running (her iris). */
  get isChanging(): boolean {
    return this.occupancy.first?.spaces.isChanging ?? false;
  }

  /** The light of its street lamps while she is in it, or null. */
  get lampLight(): BulbPicture | null {
    return this.playerIsInside ? (this.hall?.lampLight ?? null) : null;
  }

  /** The penguins, once the room is furnished, for the checks. */
  get penguins(): Penguins | null {
    return this.hall?.penguins ?? null;
  }

  /** Player one is at the bucket, throwing fish: what `Game` asks, for her keys, her pointer and her view. */
  get feeding(): boolean {
    const first = this.occupancy.first;
    return first !== null && this.isFeeding(first.player);
  }

  /** `player` is at the bucket, throwing fish: either child. */
  isFeeding(player: Player): boolean {
    return this.hall?.fedBy(player) ?? false;
  }

  /** Somebody is at the bucket. */
  get feedingTime(): boolean {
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
    this.occupancy.setFirst(player, this.controls);
    // With no park round it (a check's house on its own) she is the whole list.
    if (this.ownList) this.players.setFirst(player);
  }

  /** The park's list of players (`players/ParkPlayers.ts`): the hall is for every child in it, each on her own. */
  attachPlayers(players: ParkPlayers): void {
    this.players = players;
    this.ownList = false;
    this.hall?.attachPlayers(players);
  }
  private players = new ParkPlayers();
  private ownList = true;

  /** A child who is not player one, with her own controls: the doors open for her too, and the hall is as much hers (`hall.ts`). */
  attachVisitor(player: Player, controls: SpaceTransitionControls): void {
    this.occupancy.add(player, controls);
  }

  /** A save restored into the room: it is switched on round her, or she waits outside for it (`Arcade`'s rule). */
  adoptRestoredPlayer(): void {
    const visitor = this.occupancy.first;
    if (!visitor) return;
    const { player } = visitor;
    if (spaceAt(player.position.x, player.position.z) !== SPACE_PENGUIN_HOUSE) return;
    if (!this.hall) {
      console.error('Land of Good Places: restored into the Penguin House before its room was loaded. She waits outside.');
      this.restoreInto = { x: player.position.x - PENGUIN_ORIGIN_X, z: player.position.z - PENGUIN_ORIGIN_Z, facing: (player.facing * 180) / Math.PI };
      return;
    }
    this.adopt(visitor, this.hall);
  }

  /** `visitor` is standing in the hall, put there by something that is not its door: it is where she is. */
  private adopt(visitor: Visitor, hall: PenguinHall): void {
    this.comeIn(visitor, hall);
    visitor.spaces.holdOff();
  }

  /**
   * `visitor` is in the hall from now. The penguins go to their places for a
   * child coming into an empty hall, or put down in it again; not under a
   * child who is already watching them when the other walks in.
   */
  private comeIn(visitor: Visitor, hall: PenguinHall): void {
    const fresh = visitor.inside || !this.occupancy.any;
    visitor.inside = true;
    this.roomRoot.visible = true;
    if (fresh) hall.settle();
  }

  // --------------------------------------------------------------- doors

  /** `/penguin-house` with what the link says after it, which the hall reads; or to a place in it. */
  requestEnter(to?: PenguinPlace | string, feeding = false): boolean {
    const visitor = this.occupancy.first;
    if (!visitor || visitor.player.riding || visitor.spaces.isChanging) return false;
    this.changeToRoom(visitor, () => {
      const asked = typeof to === 'string' ? this.hall!.askedFor(to) : { at: to, feeding };
      this.enterRoom(visitor, asked.at);
      this.hall!.feedAtOnce = asked.feeding;
    });
    return true;
  }

  /** Where the paths come to the door. */
  get doormat(): { readonly x: number; readonly z: number } {
    return { x: this.deps.plot.entranceX, z: this.deps.plot.entranceZ };
  }

  /** `/penguin-house-door`: on the doormat, facing the door. */
  requestEnterDoor(): boolean {
    const visitor = this.occupancy.first;
    if (!visitor || visitor.player.riding || visitor.spaces.isChanging) return false;
    visitor.spaces.changeTo(() => this.putOutside(visitor, this.frame.yaw + Math.PI));
    return true;
  }

  wayOut(): WayOut {
    const { x, z } = this.doormat;
    return { x, y: groundUnder(this.physics, x, z, terrainHeight(x, z) + DOORMAT_LOOK), z, facing: this.frame.yaw };
  }

  /** Out through the door now. Player one, unless `player` says which child. */
  leaveNow(then: () => void, player?: Player): boolean {
    const visitor = player ? this.occupancy.of(player) : this.occupancy.first;
    if (!visitor || visitor.player.riding || !visitor.inside || visitor.spaces.isChanging) return false;
    visitor.spaces.changeTo(() => this.putOutside(visitor), undefined, then);
    return true;
  }

  doorBands(): PortalBand[] {
    return [penguinEntryBand(this.frame), penguinExitBand()];
  }

  /** What `by` can press: the hall's, if she is in it; the way in from outside. Player one where nobody is named. */
  interactZones(by?: Actor): InteractZone[] {
    const inside = by ? this.isInside(by.player) : this.playerIsInside;
    return inside && this.hall ? this.hall.interactZones(by) : [this.entranceZone()];
  }

  /** The building from outside: walking in through the tunnel is what enters. */
  private entranceZone(): InteractZone {
    const band = penguinEntryBand(this.frame);
    const { plot } = this.deps;
    return {
      id: PENGUIN_ENTRANCE_ZONE,
      label: ANCHORS_BY_ID.penguinHouse.signTitle,
      x: plot.x,
      y: terrainHeight(plot.x, plot.z),
      z: plot.z,
      pickRadius: Math.hypot(plot.entranceX - plot.x, plot.entranceZ - plot.z) + 0.5,
      standX: band.centreX,
      standZ: band.centreZ,
      // Nothing is pressed: a tap on it walks whoever tapped to the door.
      everyone: true,
    };
  }

  /** For the park's `LabelManager`. */
  get screenLabels(): readonly ManagedLabel[] {
    return [this.nameLabel, this.bubble];
  }

  /** Where the keepers look. */
  get keeperFaces(): readonly KeeperFace[] {
    return this.hall?.keeperFaces ?? NOBODY;
  }

  startFeeding(): boolean {
    return this.playerIsInside && (this.hall?.startFeeding() ?? false);
  }

  openArea(): OpenAreaPoint[] {
    return this.hall?.openArea() ?? [];
  }

  /** What the camera looks at while she slides, in the world; else null. */
  get slideFocus(): Vector3 | null {
    return this.hall?.slideFocus ?? null;
  }

  /** Taken somewhere else, not by this house's own door: `check:exits`' move between spaces (its `releaseEverywhere`); nothing in the game does it. */
  releasePlayer(): void {
    const first = this.occupancy.first;
    if (first?.inside) this.goneOut(first);
  }

  /** {@link releasePlayer}, for any child: a second child put down at player one's side from in here. */
  releaseVisitor(player: Player): void {
    const visitor = this.occupancy.of(player);
    if (visitor?.inside) this.goneOut(visitor);
  }

  // --------------------------------------------------------------- a frame

  update(context: FrameContext): void {
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) visitors[i]!.spaces.update(context.dt);
    this.updateNameLabel();
    const first = this.occupancy.first;
    if (!first) return;
    // Not round a child: if one is stood on its plot, it waits until she has gone by.
    if (!this.outside && this.nobodyOnItsPlace()) this.standOutsideUp();
    for (let i = 0; i < visitors.length; i += 1) {
      const { player, inside } = visitors[i]!;
      if (!this.hall && !inside && Math.hypot(player.position.x - this.frame.x, player.position.z - this.frame.z) < PREFETCH_RADIUS) {
        PENGUIN_ROOM.load().catch(() => {
          // The door asks again.
        });
      }
    }
    const restore = this.restoreInto;
    if (restore && !first.spaces.isChanging) {
      this.restoreInto = null;
      this.standOutside();
      this.controls.snapCamera();
      this.changeToRoom(first, () => this.enterRoom(first, restore));
    }
    // The hall runs once a frame, for whoever is in it.
    let lived = false;
    for (let i = 0; i < visitors.length; i += 1) {
      const visitor = visitors[i]!;
      const { player, spaces } = visitor;
      if (!visitor.inside) {
        // A second child standing in the hall without having come through its door (put down beside player one): it is where she is.
        if (visitor.index > 0 && this.hall && !spaces.isChanging && spaceAt(player.position.x, player.position.z) === SPACE_PENGUIN_HOUSE) this.adopt(visitor, this.hall);
        else if (!spaces.isChanging && !player.riding) this.checkFrontDoor(visitor);
        continue;
      }
      if (!this.hall) continue;
      if (!lived) {
        lived = true;
        this.hall.update(context);
      }
      if (spaces.isChanging || player.riding) continue;
      if (bandWalkedThrough(penguinExitBand(), player)) spaces.throughDoor(() => this.putOutside(visitor));
      // Still inside: a door with no iris (a second child's, for now) has put her out on the doormat by here, which can lie lower than this.
      if (visitor.inside && player.position.y < PENGUIN_FLOOR_Y - 3) { // flat-ok: three metres under its floor; the room is its own flat space, off the sphere
        this.enterRoom(visitor);
        visitor.controls.snapCamera();
      }
    }
  }

  /** No child is where the igloo and its tunnel stand. */
  private nobodyOnItsPlace(): boolean {
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) if (this.onItsPlace(visitors[i]!.player)) return false;
    return true;
  }

  dispose(): void {
    this.hall?.dispose();
  }

  private updateNameLabel(): void {
    if (this.playerIsInside) {
      this.nameLabel.withhold();
      return;
    }
    const { camera } = this.deps;
    this.nameLabel.updateScreenSize(camera.worldUnitsPerPixel, this.nameLabel.sprite.getWorldPosition(this.from).distanceTo(camera.focusPoint));
  }

  private checkFrontDoor(visitor: Visitor): void {
    const { player } = visitor;
    if (visitor.spaces.settling) return;
    const band = penguinEntryBand(this.frame);
    if (visitor.doorRefused) {
      if (Math.hypot(player.position.x - band.centreX, player.position.z - band.centreZ) > band.halfAlong + DOOR_STEP_AWAY) visitor.doorRefused = false;
      return;
    }
    if (bandWalkedThrough(band, player)) this.changeToRoom(visitor, () => this.enterRoom(visitor), 'door');
  }

  private enterRoom(visitor: Visitor, at: PenguinPlace = PENGUIN_ARRIVAL): void {
    const { hall } = this;
    if (!hall) return;
    this.comeIn(visitor, hall);
    visitor.player.teleportTo(PENGUIN_ORIGIN_X + at.x, PENGUIN_FLOOR_Y + (at.y ?? 0), PENGUIN_ORIGIN_Z + at.z, ((at.facing ?? PENGUIN_ARRIVAL.facing) * Math.PI) / 180);
  }

  /** `visitor` is out of the hall. What player one was at in it is over when it is she who goes; it stays drawn for a child still in it. */
  private goneOut(visitor: Visitor): void {
    visitor.inside = false;
    // Whatever she was at in it is over, and the ice is not under her out there.
    this.hall?.leave(visitor.player, !this.occupancy.any);
    this.roomRoot.visible = this.occupancy.any;
  }

  /**
   * **Player one out on the doormat**, under the name and with the argument
   * this had when the building kept one player: `check:undrawn-still` and
   * `check:umbrella-arm` call it by name, and `scripts/` is not typechecked.
   */
  private standOutside(facing?: number): void {
    const first = this.occupancy.first;
    if (first) this.putOutside(first, facing);
  }

  private putOutside(visitor: Visitor, facing = this.frame.yaw): void {
    this.goneOut(visitor);
    const out = this.wayOut();
    visitor.player.teleportTo(out.x, out.y, out.z, facing);
  }
}

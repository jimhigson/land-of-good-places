import { Group, Vector3, type Object3D } from 'three';
import type { Physics } from '../../physics/Physics';
import { groundUnder } from '../building/ground';
import type { InteriorControls } from '../building/Building';
import type { SpaceChangeKind, SpaceTransitionControls } from '../SpaceManager';
import { Occupancy, type Visitor, type VisitorHost } from '../occupancy';
import { bandWalkedThrough, type PortalBand } from '../tapSpacing';
import { SPACE_ARCADE, spaceAt } from '../spaces';
import { pressAction, takenChip, type InteractZone } from '../interact';
import { someoneIsHere } from '../players/whoIsHere';
import type { Actor, ParkPlayers } from '../players';
import { livePicture } from '../../ui/thingIcon';
import { highlightObject } from '../highlight';
import type { PlacedEntry } from '../parkLayout';
import { standInPlot, type AnchorPlots } from '../AnchorPlots';
import { segmentAlongGround } from '../geo/segmentAlongGround';
import { terrainHeight } from '../terrain';
import type { BulbRun } from '../FairyBulbs';
import { arcadeBulbs, arcadeWires } from './lights';
import { BuildingFrame } from '../buildingFrame';
import type { Player } from '../../entities/Player';
import type { FrameContext, GameSystem } from '../../core/types';
import type { IsoCamera } from '../../core/IsoCamera';
import { NameLabel } from '../../ui/NameLabel';
import { isDrawn } from '../../core/drawn';
import { ANCHORS_BY_ID } from '../anchors';
import { createArcadeExterior } from '../../art/models/arcadeAssets';
import { ARCADE_ROOM } from '../interiors';
import type { OpenAreaPoint } from '../dismount';
import type { WayOut } from '../wayOut';
import type { ArcadeRoomContent } from './room';
import type { ClawMachine } from './clawMachine';
import type { WarmVariant } from '../../boot/shaderWarmup';
import { ARCADE_FRONT_Z, ARCADE_TOP_Y } from './dimensions';
import {
  ARCADE_ARRIVAL,
  ARCADE_CLAW_STAND,
  ARCADE_FLOOR_Y,
  ARCADE_KEEB_SLOT,
  ARCADE_KEEB_STAND,
  ARCADE_ORIGIN_X,
  ARCADE_ORIGIN_Z,
  arcadeStandSpots,
  type ArcadeSpot,
} from './layout';
import {
  ARCADE_ENTRANCE_ZONE,
  ARCADE_KEEB_ZONE,
  arcadeBaseSink,
  arcadeEntryBand,
  arcadeExitBand,
  arcadeSkirtDepth,
} from './shell';

/**
 * **The video game arcade (#791)** — a giant walk-in arcade cabinet in the
 * park, whose coin-door leads to a room of arcade cabinets that is its own
 * space. One cabinet is playable: The Adventures of Keeb-Kerb.
 *
 * The library's shape throughout (`library/Library.ts`), much smaller:
 *
 * - **Outside**, the building stands in its `arcade` plot, leant to the
 *   sphere ({@link BuildingFrame}), its solids the contract's
 *   (`shell.ts`), its door a band in the vestibule that is crossed, not landed
 *   in (`bandWalkedThrough`).
 * - **Inside** is a lazy chunk (`interiors.ts`'s `ARCADE_ROOM`) fetched on the
 *   approach and built behind the iris; until it is here the door cannot have
 *   been walked through, and a save restored inside waits at the door.
 * - **The cabinet** opens the game through whatever `Game` attaches
 *   ({@link attachKeebKerb}) — the one booth-less opener the mini-game host
 *   owns. Headless, or before `Game` wires it, the cabinet offers nothing,
 *   because a chip that does nothing teaches a six-year-old that chips lie.
 */

/** What the playable cabinet opens, and whose it is meanwhile (`game/tools/keebCabinet.ts`). */
export interface KeebCabinetPlay {
  /** Opens the game for `by` (player one where nobody is named). Whether it opened. */
  play(by?: Actor): boolean;
  /** The child playing at it now, or null. */
  playedBy(): Actor | null;
}

/** Interior controls the arcade needs: the doors' iris, and the camera snap after a teleport. */
export interface ArcadeDeps {
  /** The park's plot for the building. */
  readonly plot: PlacedEntry;
  /** The park's reserved plots: the exterior stands in `anchor:arcade`, leant to the sphere. */
  readonly anchorPlots: AnchorPlots;
  /** For the name pill's screen size. */
  readonly camera: IsoCamera;
}

/** How near the building she must be before its room's chunk is fetched — the library's figure. */
const ARCADE_PREFETCH_RADIUS = 18;
/** How far from the door a refused door waits for her to step before it tries again — the library's figure. */
const DOOR_STEP_AWAY = 1.5;
/** How far over the lawn the doormat's floor is looked down for: over its paving, under the control deck. */
const DOORMAT_LOOK = 1.5;

export class Arcade implements GameSystem, VisitorHost {
  readonly name = 'arcade';
  /** Its doors open for every child, each on her own ({@link Occupancy}). */
  readonly servesVisitors = true;
  /** The room, at its own origin; invisible until she is in it. */
  readonly roomRoot = new Group();
  /** The building in the park. */
  readonly parkRoot = new Group();
  /** The building's frame: its plot's centre and the door's bearing, leant to the sphere. */
  readonly frame: BuildingFrame;
  /** The fairy lights hung on it, for `FairyBulbs.ts` to draw. */
  readonly bulbs: readonly BulbRun[];

  private readonly physics: Physics;
  private readonly controls: InteriorControls;
  private readonly deps: ArcadeDeps;
  /** Every child in the park, player one first: who is in the room, and each one's own door. */
  private readonly occupancy = new Occupancy();
  private readonly nameLabel: NameLabel;
  /** The exterior's chaser bulbs, stepped every frame. */
  private readonly chase: (t: number) => void;
  private readonly from = new Vector3();
  private companions: Object3D | null = null;
  private room: { readonly content: ArcadeRoomContent; readonly keebZone: InteractZone; readonly claw: ClawMachine } | null = null;
  /** The HUD's overlay, once `Game` has one — the claw machine's words and its ✕ go in it. */
  private uiRoot: HTMLElement | null = null;
  private restoreInto: ArcadeSpot | null = null;
  /** What the playable cabinet opens: `Game`'s, through the mini-game host. */
  private playKeebKerb: KeebCabinetPlay | null = null;

  constructor(physics: Physics, controls: InteriorControls, deps: ArcadeDeps) {
    this.physics = physics;
    this.controls = controls;
    this.deps = deps;

    this.roomRoot.name = 'the-arcade-inside';
    this.roomRoot.position.set(ARCADE_ORIGIN_X, ARCADE_FLOOR_Y, ARCADE_ORIGIN_Z);
    this.roomRoot.visible = false;
    this.furnishIfLoaded();

    const plot = deps.plot;
    const yaw = Math.atan2(plot.entranceX - plot.x, plot.entranceZ - plot.z);
    const centreGround = terrainHeight(plot.x, plot.z);
    // Set down so the vestibule's front meets the lawn, and the paving runs in flat.
    const sink = arcadeBaseSink(new BuildingFrame(plot.x, plot.z, yaw, centreGround));
    this.frame = new BuildingFrame(plot.x, plot.z, yaw, centreGround + sink);
    this.bulbs = arcadeBulbs(this.frame);
    const exterior = createArcadeExterior(arcadeSkirtDepth(this.frame));
    const group = deps.anchorPlots.getGroup('arcade');
    this.parkRoot.name = 'the-arcade-outside';
    this.parkRoot.add(exterior.root, arcadeWires());
    // Big enough for Jim's 13 cm rule (`geo/warp.ts`): its long faces cut so
    // the warp has vertices to bend, then stood last, once assembled — standing
    // it warps it onto the planet.
    segmentAlongGround(this.parkRoot);
    standInPlot(group, this.parkRoot, plot.x, plot.z, sink, yaw);
    this.chase = exterior.chase;
    group.add(this.parkRoot);
    deps.anchorPlots.setPlaceholderVisible('arcade', false);
    // Solid as drawn: the building — walls, vestibule, roof, control deck,
    // screen — and the door frame round the way in, as their own triangles,
    // leant to the sphere with the plot. Its glows and the chaser bulbs are
    // light.
    const building: Object3D[] = [];
    exterior.root.traverse((part) => {
      if (part.name === 'arcade-exterior-body' || part.name === 'ext-door-frame') building.push(part);
    });
    if (building.length !== 2) throw new Error(`Arcade: expected the exterior's body and door frame, found ${building.length}`);
    this.physics.solid(building, 'mesh', 'arcade');

    this.nameLabel = new NameLabel({ id: 'arcade-name', item: ARCADE_ENTRANCE_ZONE, kind: 'name' }, ANCHORS_BY_ID.arcade.signTitle, ANCHORS_BY_ID.arcade.accent);
    this.nameLabel.sprite.position.set(0, ARCADE_TOP_Y + 0.8, ARCADE_FRONT_Z);
    this.parkRoot.add(this.nameLabel.sprite);
  }

  // --------------------------------------------------------- the room, lazily

  /** True once the room has been furnished (`room.ts`). */
  get furnished(): boolean {
    return this.room !== null;
  }

  /** Fetches the room and furnishes it, if nobody has. The door does this behind its iris. */
  furnish(): Promise<void> {
    if (this.room) return Promise.resolve();
    return ARCADE_ROOM.load().then(() => this.furnishIfLoaded());
  }

  private furnishIfLoaded(): void {
    const module = ARCADE_ROOM.loaded;
    if (this.room || !module) return;
    const content = this.physics.ownedBy('arcade', () => module.furnishArcadeRoom({ roomRoot: this.roomRoot, physics: this.physics }));
    const claw = new module.ClawMachine(content.clawMachine, { roomRoot: this.roomRoot, physics: this.physics, camera: this.deps.camera });
    const first = this.occupancy.first;
    if (first) claw.attachPlayer(first.player);
    claw.attachPlayers(this.players);
    if (this.companions) claw.attachCompanions(this.companions);
    if (this.uiRoot) claw.mountUi(this.uiRoot);
    this.room = { content, keebZone: this.keebZone(content), claw };
  }

  /**
   * She is playing the claw machine (#825): Escape is its, to stop playing —
   * `Game` must not also pause the park with it (the keyring rack's rule).
   */
  get clawPlaying(): boolean {
    // Player one's playing: another child's Escape is her own, and not `Game`'s to leave alone.
    const first = this.occupancy.first;
    return first !== null && (this.room?.claw.isPlayedBy(first.player) ?? false);
  }

  /** The claw machine's game (#825), once the room is furnished — for `Game`'s camera and the checks. */
  get clawMachine(): ClawMachine | null {
    return this.room?.claw ?? null;
  }

  /**
   * The claw machine's close-up, this frame (#825): steps it and writes the
   * camera through it, returning the focus it claims, or `null` — `Game.tick`
   * folds the claim into its one `focusClaim`, as it does story time's.
   */
  applyClawCamera(camera: IsoCamera, dt: number): Readonly<Vector3> | null {
    return this.room?.claw.applyCamera(camera, dt, this.playerIsInside) ?? null;
  }

  /** The HUD's overlay: the claw machine mounts its words and its ✕ in it. */
  mountUi(uiRoot: HTMLElement): void {
    this.uiRoot = uiRoot;
    this.room?.claw.mountUi(uiRoot);
  }

  /** The furnished room, for the checks: Keeb-Kerb's cabinet, the claw machine and its solid, the lights. */
  get roomContent(): ArcadeRoomContent | null {
    return this.room?.content ?? null;
  }

  private changeToRoom(visitor: Visitor, midpoint: () => void, kind: SpaceChangeKind = 'iris'): void {
    visitor.spaces.changeToFurnished(
      () => this.room !== null,
      () => this.furnish(),
      midpoint,
      () => {
        visitor.doorRefused = true;
      },
      kind,
    );
  }

  // --------------------------------------------------------------- state

  /** Player one is in the room: the sky's lights go off and the room lights itself. */
  get playerIsInside(): boolean {
    return this.occupancy.first?.inside ?? false;
  }

  /** Whether `player` is in the room: either child. */
  isInside(player: Player): boolean {
    return this.occupancy.of(player)?.inside ?? false;
  }

  /** A change of space through one of the arcade's doors is running for player one (her iris). */
  get isChanging(): boolean {
    return this.occupancy.first?.spaces.isChanging ?? false;
  }

  /** Where she stands outside: the plot's doormat, the one the paths are routed to. */
  get doormat(): { readonly x: number; readonly z: number } {
    return { x: this.deps.plot.entranceX, z: this.deps.plot.entranceZ };
  }

  attachPlayer(player: Player): void {
    this.occupancy.setFirst(player, this.controls);
    this.room?.claw.attachPlayer(player);
  }

  /** The park's list of players (`players/ParkPlayers.ts`): the claw machine is for whichever child comes to it first. */
  attachPlayers(players: ParkPlayers): void {
    this.players = players;
    this.room?.claw.attachPlayers(players);
  }
  private players: ParkPlayers | null = null;

  /** A child who is not player one, with her own controls: the doors open for her too, and the claw machine is as much hers. */
  attachVisitor(player: Player, controls: SpaceTransitionControls): void {
    this.occupancy.add(player, controls);
  }

  /** Her pets' line (`Parade.group`): the claw machine's close-up fades them with her. */
  attachCompanions(group: Object3D): void {
    this.companions = group;
    this.room?.claw.attachCompanions(group);
  }

  /**
   * **Her dissolve, for the cover's warm-up into this room** (`game/render/warmPasses.ts`)
   * — the claw machine's close-up (`ClawMachine.herFadeVariant`). Only while she
   * is in here: the programs are keyed on the room's lights, so anywhere else
   * they would be the wrong ones.
   */
  herFadeVariant(): WarmVariant | null {
    if (!this.playerIsInside) return null;
    return this.room?.claw.herFadeVariant() ?? null;
  }

  /**
   * **What the Keeb-Kerb cabinet opens** — `Game`'s, which opens the game
   * through the mini-game host (`MiniGameHost`). Returns whether it opened.
   * `null` takes it away again (a check's stub swapped back out).
   */
  attachKeebKerb(open: KeebCabinetPlay | null): void {
    this.playKeebKerb = open;
  }

  /**
   * Adopt a player restored into the room — being there is a position plus the
   * room switched on and the bounds bound. A no-op for a park spawn. If the
   * room's chunk is not here (its preload failed), she is never put in an
   * empty room to have it built round her: she waits at the door and is
   * taken in behind its iris on the first frame (the library's rule).
   */
  adoptRestoredPlayer(): void {
    const visitor = this.occupancy.first;
    if (!visitor) return;
    const { player } = visitor;
    if (spaceAt(player.position.x, player.position.z) !== SPACE_ARCADE) return;
    if (!this.room) {
      console.error('Land of Good Places: restored into the arcade before its room was loaded — see interiorsToPreload in world/interiors.ts. She waits at the door.');
      this.restoreInto = {
        what: 'where she saved',
        x: player.position.x - ARCADE_ORIGIN_X,
        z: player.position.z - ARCADE_ORIGIN_Z,
        facing: (player.facing * 180) / Math.PI,
      };
      return;
    }
    this.adopt(visitor);
  }

  /** `visitor` is standing in the room, put there by something that is not its door: it is where she is. */
  private adopt(visitor: Visitor): void {
    visitor.inside = true;
    this.roomRoot.visible = true;
    visitor.spaces.holdOff();
  }

  // --------------------------------------------------------------- doors

  /**
   * `/arcade` (and `/arcade?at=x,z&facing=deg`): into the room from anywhere,
   * the room included. `at` is room-local; without it, just inside the door,
   * facing up the room at Keeb-Kerb's cabinet.
   */
  requestEnter(at?: { readonly x: number; readonly z: number; readonly facing?: number }): boolean {
    const visitor = this.occupancy.first;
    if (!visitor || visitor.player.riding || visitor.spaces.isChanging) return false;
    this.changeToRoom(visitor, () => this.enterRoom(visitor, at));
    return true;
  }

  /**
   * **Where the front door puts her on the way out**: the doormat, facing away
   * from the door. The one owner: the door's own exit ({@link standOutside})
   * and the park map's "you are here" from inside (#789) both read it.
   */
  wayOut(): WayOut {
    const mat = this.doormat;
    return { x: mat.x, y: groundUnder(this.physics, mat.x, mat.z, terrainHeight(mat.x, mat.z) + DOORMAT_LOOK), z: mat.z, facing: this.frame.yaw };
  }

  /**
   * **Out through the front door now, from anywhere in the room**: the park
   * map's pick from inside (#789). The door's own change of space and its own
   * midpoint ({@link standOutside}); `then` runs once the iris has opened on
   * her outside. Player one, unless `player` says which child.
   */
  leaveNow(then: () => void, player?: Player): boolean {
    const visitor = player ? this.occupancy.of(player) : this.occupancy.first;
    if (!visitor || visitor.player.riding || !visitor.inside || visitor.spaces.isChanging) return false;
    visitor.spaces.changeTo(() => this.putOutside(visitor), undefined, then);
    return true;
  }

  /** `/arcade-door`: outside, on the doormat, facing the door. */
  requestEnterDoor(): boolean {
    const visitor = this.occupancy.first;
    if (!visitor || visitor.player.riding || visitor.spaces.isChanging) return false;
    visitor.spaces.changeTo(() => this.putOutside(visitor, this.frame.yaw + Math.PI));
    return true;
  }

  /**
   * `/claw-machine` (#825): into the room, standing at the claw machine's
   * controls facing the glass — where its "Play" chip is offered.
   */
  requestClawMachine(): boolean {
    return this.requestEnter(ARCADE_CLAW_STAND);
  }

  /** The front door's band and the room's exit, for the checks and the invariants. */
  doorBands(): PortalBand[] {
    return [arcadeEntryBand(this.frame), arcadeExitBand()];
  }

  /** Inside, the playable cabinet (once `Game` has wired it) and the claw machine; outside, the building's entrance. */
  interactZones(by?: Actor): InteractZone[] {
    const room = this.room;
    const inside = by ? this.isInside(by.player) : this.playerIsInside;
    if (!inside || !room) return [this.exteriorEntranceZone()];
    return this.playKeebKerb ? [room.keebZone, room.claw.interactZone] : [room.claw.interactZone];
  }

  /**
   * **The room's open area**, for the put-down rule (`world/dismount.ts`):
   * `arcadeStandSpots`, the single owner of every spot a child must be able
   * to stand on in here. World metres.
   */
  openArea(): OpenAreaPoint[] {
    return arcadeStandSpots().map((spot) => ({ x: ARCADE_ORIGIN_X + spot.x, z: ARCADE_ORIGIN_Z + spot.z }));
  }

  /**
   * **She has been taken somewhere else, by something that is not this room's
   * own door.** The room stops being where she is; no teleport and no play
   * bounds, which the space she was taken to owns. `check:exits` moves her
   * between spaces this way (its `releaseEverywhere`); nothing in the game
   * does.
   */
  releasePlayer(): void {
    const first = this.occupancy.first;
    if (first) this.release(first);
  }

  /** {@link releasePlayer}, for any child: a second child put down at player one's side from in here. */
  releaseVisitor(player: Player): void {
    const visitor = this.occupancy.of(player);
    if (visitor) this.release(visitor);
  }

  private release(visitor: Visitor): void {
    if (!visitor.inside) return;
    visitor.inside = false;
    // Still drawn for a child who is still in it.
    this.roomRoot.visible = this.occupancy.any;
  }

  update(context: FrameContext): void {
    const { dt } = context;
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) visitors[i]!.spaces.update(dt);
    this.updateNameLabel();
    // The marquee's bulbs chase only while somebody can see them.
    if (isDrawn(this.parkRoot)) this.chase(context.elapsed);
    const first = this.occupancy.first;
    if (!first) return;
    const restore = this.restoreInto;
    if (restore && !first.spaces.isChanging) {
      this.restoreInto = null;
      this.standOutside(this.frame.yaw);
      this.controls.snapCamera();
      this.changeToRoom(first, () => this.enterRoom(first, restore));
    }
    for (let i = 0; i < visitors.length; i += 1) this.updateDoors(visitors[i]!);
    // The claw machine plays its round whether or not she stays to watch it.
    const claw = this.room?.claw;
    if (claw) {
      // Whoever is at it: still in the room, and not behind her own iris.
      let playing: Visitor = first;
      for (let i = 1; i < visitors.length; i += 1) if (claw.isPlayedBy(visitors[i]!.player)) playing = visitors[i]!;
      claw.update(context, first.inside && !first.spaces.isChanging, playing.inside && !playing.spaces.isChanging);
    }
    for (let i = 0; i < visitors.length; i += 1) this.rescue(visitors[i]!);
  }

  /** One child's frame at the doors: the room fetched as she comes near, then the bands she may have walked through. */
  private updateDoors(visitor: Visitor): void {
    const { player } = visitor;
    // A second child standing in the room without having come through its door (put down beside player one): it is where she is.
    if (visitor.index > 0 && !visitor.inside && !visitor.spaces.isChanging && this.room && spaceAt(player.position.x, player.position.z) === SPACE_ARCADE) {
      this.adopt(visitor);
    }
    // Fetch the room's chunk on approach — only fetch, not build, so walking up costs nothing.
    if (!this.room && !visitor.inside && Math.hypot(player.position.x - this.frame.x, player.position.z - this.frame.z) < ARCADE_PREFETCH_RADIUS) {
      ARCADE_ROOM.load().catch(() => {
        // The door asks again, and stays shut until she steps away if it still cannot.
      });
    }
    if (!visitor.spaces.isChanging && !player.riding) this.checkDoorways(visitor);
  }

  /** Nobody falls out of the world: a slipped trigger lands her back at the arrival. */
  private rescue(visitor: Visitor): void {
    if (visitor.inside && !visitor.spaces.isChanging && visitor.player.position.y < ARCADE_FLOOR_Y - 2) { // flat-ok: two metres under the arcade room's floor; the room is its own flat space at (0, -900), off the sphere
      this.enterRoom(visitor);
      visitor.controls.snapCamera();
    }
  }

  dispose(): void {
    // Nothing per-frame to tear down: the room's meshes and lights live in the scene graph.
    // The claw machine's words and ✕ are DOM, though.
    this.room?.claw.dispose();
  }

  // ------------------------------------------------------------ private

  private updateNameLabel(): void {
    if (this.playerIsInside) {
      this.nameLabel.withhold();
      return;
    }
    const camera = this.deps.camera;
    const at = this.nameLabel.sprite.getWorldPosition(this.from);
    this.nameLabel.updateScreenSize(camera.worldUnitsPerPixel, at.distanceTo(camera.focusPoint));
  }

  private checkDoorways(visitor: Visitor): void {
    const { player, spaces } = visitor;
    if (!visitor.inside) {
      // The cooldown guards the band that just fired: she is put down on the
      // doormat, outside the entry band, and must not be pulled straight back in.
      if (spaces.settling) return;
      const band = arcadeEntryBand(this.frame);
      if (visitor.doorRefused) {
        if (Math.hypot(player.position.x - band.centreX, player.position.z - band.centreZ) > band.halfAlong + DOOR_STEP_AWAY) {
          visitor.doorRefused = false;
        }
        return;
      }
      if (bandWalkedThrough(band, player)) this.changeToRoom(visitor, () => this.enterRoom(visitor), 'door');
      return;
    }
    if (bandWalkedThrough(arcadeExitBand(), player)) {
      spaces.throughDoor(() => this.putOutside(visitor, this.frame.yaw));
    }
  }

  private enterRoom(visitor: Visitor, at?: { readonly x: number; readonly z: number; readonly facing?: number }): void {
    visitor.inside = true;
    this.roomRoot.visible = true;
    const spot = at ?? ARCADE_ARRIVAL;
    const facing = ((at?.facing ?? ARCADE_ARRIVAL.facing) * Math.PI) / 180;
    visitor.player.teleportTo(ARCADE_ORIGIN_X + spot.x, ARCADE_FLOOR_Y, ARCADE_ORIGIN_Z + spot.z, facing);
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

  /** Out on the doormat ({@link wayOut}), facing `facing` (radians): away from the door on leaving, the default; at it for the door link. */
  private putOutside(visitor: Visitor, facing = this.wayOut().facing): void {
    visitor.inside = false;
    // Still drawn for a child who is still in it.
    this.roomRoot.visible = this.occupancy.any;
    const out = this.wayOut();
    visitor.player.teleportTo(out.x, out.y, out.z, facing);
  }

  /** The building from outside: one zone over its body and doormat, no actions — walking through the door is what enters. */
  private exteriorEntranceZone(): InteractZone {
    const band = arcadeEntryBand(this.frame);
    const plot = this.deps.plot;
    const reach = Math.hypot(plot.entranceX - plot.x, plot.entranceZ - plot.z);
    return {
      id: ARCADE_ENTRANCE_ZONE,
      label: ANCHORS_BY_ID.arcade.signTitle,
      x: plot.x,
      y: terrainHeight(plot.x, plot.z),
      z: plot.z,
      pickRadius: reach + 0.5,
      standX: band.centreX,
      standZ: band.centreZ,
      // Nothing is pressed: a tap on it walks whoever tapped to the door.
      everyone: true,
    };
  }

  /** The Keeb-Kerb cabinet: stand at its controls and press Play. */
  private keebZone(content: ArcadeRoomContent): InteractZone {
    return {
      id: ARCADE_KEEB_ZONE,
      label: 'The Adventures of Keeb-Kerb',
      x: ARCADE_ORIGIN_X + ARCADE_KEEB_SLOT.x,
      y: ARCADE_FLOOR_Y + 1.2,
      z: ARCADE_ORIGIN_Z + ARCADE_KEEB_SLOT.z,
      pickRadius: 1.2,
      standX: ARCADE_ORIGIN_X + ARCADE_KEEB_STAND.x,
      standZ: ARCADE_ORIGIN_Z + ARCADE_KEEB_STAND.z,
      verb: 'Play',
      highlight: highlightObject(content.keebCabinet),
      // Whoever pressed it plays, in her own part of the screen; one cabinet, so first come, first served.
      everyone: true,
      // The cabinet itself, as it stands (`ui/thingIcon.ts`).
      actions: (by) => {
        const inIt = this.playKeebKerb?.playedBy() ?? null;
        if (inIt && inIt.index !== (by?.index ?? 0)) return takenChip(someoneIsHere(inIt));
        return pressAction('Play', (by) => this.playKeebKerb?.play(by), 'pad', livePicture('arcade:keebKerb', content.keebCabinet, { yaw: 0.35, pitch: 0.1 }));
      },
    };
  }
}

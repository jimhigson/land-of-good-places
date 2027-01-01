import { lightsTowerWindows } from './towerWindows';
import { TOWER_SHELL_RADIUS, TOWER_BACK_ALONG, TOWER_DOOR_BAND_OUTER } from './towerDimensions';
import { DOOR_FRAMES_GLB, type PlacedDoorFrame } from '../../art/models/doorFrames';
import { Group, type Mesh, type PerspectiveCamera, type WebGLRenderer } from 'three';
import { glbCanvasTexture } from '../../art/style/glb';
import { PALETTE } from '../../core/palette';
import type { FrameContext, GameSystem } from '../../core/types';
import type { Physics } from '../../physics/Physics';
import { groundUnder } from '../building/ground';
import { standInPlot, type AnchorPlots } from '../AnchorPlots';
import type { Player } from '../../entities/Player';
import type { OpenAreaPoint } from '../dismount';
import type { InteriorControls } from '../building';
import type { LevelConnectors } from '../levelConnectors';
import type { LiftPanelSource } from '../building/liftRide';
import { createEntranceDoors, createHotelTower, HOTEL_SHARED_GLB, type SlidingDoorsHandle } from '../../art/models/hotelAssets';
import { SpeechBubble } from '../../ui/SpeechBubble';
import type { ManagedLabel } from '../../ui/LabelManager';
import type { ResidentSpec } from '../../entities/npc';
import { placedEntry } from '../parkLayout';
import type { InteractZone } from '../interact';
import type { Actor, ParkPlayers } from '../players';
import { BREAKFAST, DOOR_HALF, hotelDoorBands, LOBBY, roomFor, SUITE, type HotelRoom } from './layout';
import { bandContains, bandWalkedThrough, type PortalBand } from '../tapSpacing';
import { HotelLift } from './HotelLift';
import type { Shot } from './cinematic';
import type { RoomKeepOut } from './place';
import { spaceAt, SPACE_GARDEN } from '../spaces';
import type { SpaceChangeKind, SpaceManager, SpaceTransitionControls } from '../SpaceManager';
import { Occupancy, type Visitor, type VisitorHost } from '../occupancy';
import { terrainHeight } from '../terrain';
import { HOTEL_INTERIOR } from '../interiors';
import { LAZY_BODIES } from '../building/shops/catalogue';
import type { KeeperFace } from '../KeeperFaces';
import { allOf } from '../LazyPart';
import type { WayOut } from '../wayOut';
import type { HotelDeps, HotelInterior, PetParadeLink } from './interior';
import type { TvWatch } from './tv/SuiteTv';
import type { ParkView } from './tv/shows';
import { toonMaterial } from '../../art/style/materials';

export type { HotelDeps, PetBedSpot, PetParadeLink } from './interior';

/**
 * **The Land Hotel, as the park sees it** — the crystal tower, its collider,
 * its sliding front doors and the doorway that takes her in.
 *
 * Everything inside — five rooms, their furniture and colliders, the guests,
 * the camera moments, and the half of `hotel.glb` they are drawn from — is
 * `interior.ts`'s {@link HotelInterior}, a lazy chunk fetched when she walks in
 * (`world/interiors.ts`'s `HOTEL_INTERIOR`; Jim, 12 Nov 2026: *"all interiors
 * should be loaded on-demand on entering that room"*). It is built behind the
 * door's iris, which holds shut until it is (`SpaceManager.changeToFurnished`),
 * so she never stands in a room whose solids do not exist yet. A save that
 * restores inside, or a `/hotel…` deep link, loads it before the game is built
 * (`interiorsToPreload`), and then it is furnished here in the constructor
 * exactly as it always was; Node's checks are handed it up front
 * (`scripts/lib/eagerInteriors.mts`) and measure the same fully built hotel.
 *
 * This class owns what has to work before the interior exists, and the things
 * both halves share — the change-of-space dance ({@link spaces}), the lift
 * (which `Game`'s panel holds from boot), and the receptionist's bubble (which
 * the park's `LabelManager` holds from boot). Everything else it answers by
 * asking the interior, with the answer an empty hotel would give until there is
 * one.
 */

/** How far out an automatic door notices somebody, and how wide its approach is. */
export const AUTO_DOOR_REACH = 4.2;
export const AUTO_DOOR_SIDE = 2.4;

/** Seconds an automatic door takes to slide fully open, or fully shut. */
// 1.2, up from 0.55: at 0.55 s the slide was over before the fixed camera's
// oblique view of the recess could register it — QA staged ten approaches and
// never caught a legible mid-slide frame. A door a person is meant to SEE
// open (Jim asked for exactly that) has to open at the pace of a person
// arriving, not a sensor firing.
const AUTO_DOOR_SECONDS = 1.2;

/**
 * How near the tower she must be for the interior's chunk to be fetched ahead
 * of the door, in metres from its centre. Only fetched, not built: building is
 * the door's job, behind its iris, so walking up costs nothing on screen.
 */
const HOTEL_PREFETCH_RADIUS = 24;

/**
 * **What the interior needs before it can be built**: its own chunk, and the
 * body of every companion that is a lazy file (Keeb-Kerb's, #799) — its
 * statues stand one of every pet, and its beds are measured off every
 * companion (`petBedFit`), so neither can be built from a body still on its
 * way. The boot preloads the same list for a save inside (`interiorsToPreload`).
 */
const NOBODY: readonly KeeperFace[] = [];

const HOTEL_PARTS = allOf(HOTEL_INTERIOR, DOOR_FRAMES_GLB, HOTEL_SHARED_GLB, ...LAZY_BODIES);

/** What the door says when the interior could not be fetched. */
const DOOR_REFUSED_LINE = 'The hotel is still getting your room ready — try again in a moment!';

/** Where that line hangs over the doormat, in metres above the ground — over her head. */
const DOOR_LINE_HEIGHT = 3.4;

/** How far past the door band she must step before a refused door will try again, in metres. */
const DOOR_STEP_AWAY = 1.5;

/** How far over the doormat's terrain the ground under it is looked for — over its own paving, under the porch. */
const DOORMAT_LOOK = 1.5;

export class Hotel implements GameSystem, VisitorHost {
  /** Either child walks in and out of the hotel on her own, and it stays drawn while anyone is in it. */
  readonly servesVisitors = true;
  readonly name = 'hotel';

  /** Everything in the hotel's own spaces. Invisible until entered; empty until the interior is built. */
  readonly hotelRoot = new Group();
  /** The tower in the park. */
  readonly gardenRoot = new Group();

  /** The inside, once it has been fetched and built — see the class comment. */
  private interior: HotelInterior | null = null;
  /**
   * **Who is in the hotel, child by child** (`world/occupancy.ts`), shared
   * with the interior. Player one is the first; `player`, `inside` and
   * `spaces` with no visitor named are hers.
   */
  private readonly occupancy = new Occupancy();
  /** Player one, once the hotel has her. */
  private get player(): Player | null {
    return this.occupancy.first?.player ?? null;
  }
  /**
   * The change-of-space dance, shared with the castle and owned by neither.
   * See `world/SpaceManager.ts`. One for both halves, so a door inside and the
   * door outside share one cooldown. **Player one's**: each child has her own
   * (`Visitor.spaces`), made when the hotel is told of her.
   */
  private get spaces(): SpaceManager {
    const first = this.occupancy.first;
    if (!first) throw new Error('Hotel.spaces: no player yet (attachPlayer first)');
    return first.spaces;
  }
  private readonly lift: HotelLift;
  /**
   * The receptionist's bubble. Built here, not in the interior, because the
   * park's `LabelManager` takes every label once, at boot (`World`): the
   * interior hangs it over the desk when it is built.
   */
  private readonly receptionBubble = new SpeechBubble(
    { id: 'hotel-receptionist', item: 'hotel-reception', kind: 'actionFeedback' },
    PALETTE.markerLilac,
  );
  /** The door's own line, said only when the interior could not be fetched. */
  private readonly doorBubble = new SpeechBubble(
    { id: 'hotel-door', item: 'hotel-entrance', kind: 'actionFeedback' },
    PALETTE.markerLilac,
  );
  /** Seconds the door's line has left. */
  private doorLineFor = 0;
  // A door that failed to open because the interior could not be fetched waits until she steps away: each child's own, `Visitor.doorRefused`.
  /** A save restored her in a hotel room before the interior was here: she is taken in through the door on the first frame. */
  private restorePending = false;

  /**
   * **A link took player one into this room**, and the other child comes too:
   * where, and for how many more seconds she is still looked for (a link is
   * followed at boot, before a second child may have been put in the park).
   */
  private linkedTo: HotelRoom | null = null;
  private linkedFor = 0;

  /** The tower's front doors, out in the park. The lobby's pair is the interior's. */
  private outerDoors: SlidingDoorsHandle | null = null;
  private outerOpen = 0;

  // Late-wired seams, held here and handed to the interior when it is built.
  private parade: PetParadeLink | null = null;
  private cinematicSeam: ((camera: PerspectiveCamera | null) => void) | null = null;
  /** {@link onWardrobe}, held for an interior not built yet. */
  private wardrobeSeam: (() => void) | null = null;
  /** {@link onWardrobeOf}, held for an interior not built yet. */
  private wardrobeOfSeam: ((by: Actor) => void) | null = null;
  /** Every child in the park (`attachPlayers`), held for an interior not built yet. */
  private players: ParkPlayers | null = null;
  /** {@link onTvWatch}, held for an interior not built yet. */
  private tvSeam: ((watch: TvWatch | null) => void) | null = null;
  /** {@link tvParkView}, held for an interior not built yet. */
  private tvPark: ParkView | null = null;
  private screenSize: { readonly width: number; readonly height: number } | null = null;
  /**
   * Set by `World` once its crowd exists: hands it the guests of an interior
   * built after boot. An interior built at boot (a restore, a deep link, Node)
   * has its guests read by `World` through {@link residents} as it always did.
   */
  onLateResidents: ((residents: readonly ResidentSpec[]) => void) | null = null;

  /** Facade frame: the tower's yaw and centre, for the door trigger. */
  private readonly towerHeight: number;
  private readonly facadeYaw: number;
  private readonly facadeX: number;
  private readonly facadeZ: number;
  /**
   * The anchor's own "entrance" point — `world/anchors.ts`'s `entrance: [p.
   * entranceX, p.entranceZ]`, the exact spot `ui/ParkMap.ts` draws this
   * attraction's pin at. Both come from the same `placedEntry('hotel')`
   * call, stored here rather than re-read, so {@link exteriorEntranceZone}
   * can size itself to reach it without a second, hand-picked constant that
   * could drift out of sync with wherever the solver puts it.
   */
  private readonly entranceX: number;
  private readonly entranceZ: number;
  private readonly tower: { readonly root: Group; readonly doorGlow: Mesh };

  /** The physics world the tower and every room are solid in (#891). */
  private readonly physics: Physics;
  private readonly controls: InteriorControls;
  /** Handed to the interior only for its stair's declared ways between levels (`NavGrid`'s route data). */
  private readonly connectors: LevelConnectors;
  private readonly deps: HotelDeps;

  constructor(
    physics: Physics,
    anchorPlots: AnchorPlots,
    controls: InteriorControls,
    connectors: LevelConnectors,
    deps: HotelDeps,
  ) {
    this.physics = physics;
    this.controls = controls;
    this.connectors = connectors;
    this.deps = deps;
    // ------------------------------------------------------------ the tower
    const plot = placedEntry('hotel');
    this.facadeX = plot.x;
    this.facadeZ = plot.z;
    this.entranceX = plot.entranceX;
    this.entranceZ = plot.entranceZ;
    // The door faces the doormat the solver placed — the tower is a cluster
    // of crystals, so any yaw is as natural as any other.
    this.facadeYaw = Math.atan2(plot.entranceX - plot.x, plot.entranceZ - plot.z);

    const tower = createHotelTower();
    this.tower = tower;
    this.towerHeight = tower.height;
    tower.root.rotation.y = this.facadeYaw;
    // **Lift the porch clear of the doors.** At the camera's fixed 38° pitch
    // the porch roof hid the 2.58 m sliding leaves from every legal standing
    // spot — the auto-doors worked (QA read their openness live) and were
    // invisible, which is the same as not existing. The glb bakes placement
    // into vertices with nodes at identity, so one position lift raises the
    // whole porch; the signboard is its own node and stays put.
    tower.root.getObjectByName('tower-porch')?.position.setY(0.62);
    paintSign(tower.signboard);
    lightsTowerWindows(tower.windows);
    this.gardenRoot.add(tower.root);
    this.gardenRoot.name = 'the-land-hotel-outside';

    const group = anchorPlots.getGroup('hotel');
    // **Zero, not `-group.position.y`.** The plot's own origin *is* the ground
    // under the hotel — `AnchorPlots` sets it from `terrainHeight` and leans it
    // to the local up — so a local `y` of zero stands the tower on it.
    //
    // Cancelling the plot's height instead pinned the tower to **absolute world
    // y = 0**, which is the old flat park's ground plane and nothing at all on
    // a sphere. It read as correct for as long as the ground near the hotel
    // happened to be near zero: on the 1200 m sphere it was 0.76 m down there,
    // which the crystals' own skirt exactly covered. Shrink the sphere to 400 m
    // and the ground drops to 2.3 m down while the tower stays at zero — Jim,
    // 13 September 2026: *"the castle and hotel, and maybe some others are now
    // floating in space above the earth."* Measured before the fix: the lowest
    // crystal sat **1.75 m** clear of the grass.
    //
    // `standInPlot` solves the world transform first and carries it back
    // through the plot's inverse, so neither the plot's tilt nor any offset
    // between the plot's anchor and the tower's own spot can leak into height.
    standInPlot(group, this.gardenRoot, plot.x, plot.z, 0, 0);
    group.add(this.gardenRoot);
    anchorPlots.setPlaceholderVisible('hotel', false);

    // **The tower as drawn** (#891): every crystal, the porch and the recess
    // round the door, as their own triangles — taken before the sliding
    // doors join the group, because they move. This replaced an undrawn
    // octagon of walls round the cluster, which once had six child-sized gaps
    // in it (Jim, playing, 9 Aug 2026: *"the hotel building is not solid, I
    // can walk straight through it"*); the crystals themselves close, and
    // `check:hotel` marches at them from every bearing to keep it so.
    //
    // **One solid per piece, not one for the lot** (#906): a spire is a
    // closed crystal round a hollow, and the put-down rule tells a point
    // inside one by counting a ray's crossings of each solid
    // (`Physics.shellRound`). Counted across the whole tower, a ray out of a
    // spire also crossed a piece that does not close, and pieces that share a
    // surface hid each other's crossings, so a point inside the spire read
    // as outside along some rays, and the rule stood her in it (check:exits,
    // park 5).
    for (const piece of tower.root.children) this.physics.solid(piece, 'mesh', 'hotel tower');
    this.fitOuterDoors();

    // ------------------------------------------------------------ the rooms
    this.hotelRoot.name = 'the-land-hotel-inside';
    this.hotelRoot.visible = false;

    // ------------------------------------------------------------- the lift
    // Here rather than in the interior because `Game`'s lift panel holds it
    // from boot; it asks the interior about rooms, and with no interior there
    // is no room she can be in.
    this.lift = new HotelLift({
      currentRoom: () => this.currentRoom(),
      atLiftDoors: (player) => this.atLiftDoors(player),
      travelTo: (room, arrived) => this.interior?.travelTo(room, arrived),
      cancelWalk: () => this.controls.cancelWalk(),
      player: () => this.player,
    });

    // Built now if it is already here — a save that restores inside, a deep
    // link, Node — so it is furnished in this constructor, as it always was.
    this.furnishIfLoaded();
  }

  // ------------------------------------------------------- the interior

  /** True once the interior has been built. */
  get furnished(): boolean {
    return this.interior !== null;
  }

  /**
   * Fetches the interior and builds it. The door calls this behind its iris;
   * anything else that wants the hotel furnished (a check, a test) may too.
   */
  furnish(): Promise<void> {
    if (this.interior) return Promise.resolve();
    return HOTEL_PARTS.load().then(() => this.furnishIfLoaded());
  }

  private furnishIfLoaded(): void {
    if (this.interior) return;
    const parts = HOTEL_PARTS.loaded;
    if (!parts) return;
    const [module, frames, kit] = parts;
    const late = this.onLateResidents;
    const interior = this.physics.ownedBy('hotel', () =>
      new module.HotelInterior(this.physics, this.controls, this.connectors, this.deps, {
        hotelRoot: this.hotelRoot,
        occupancy: this.occupancy,
        lift: this.lift,
        receptionBubble: this.receptionBubble,
        facade: {
          x: this.facadeX,
          z: this.facadeZ,
          yaw: this.facadeYaw,
          towerHeight: this.towerHeight,
        },
        wayOut: () => this.wayOut(),
        players: this.players,
      }, frames, kit),
    );
    this.interior = interior;
    if (this.player) interior.attachPlayer(this.player);
    interior.players = this.players;
    interior.petParade = this.parade;
    interior.onWardrobeOf = this.wardrobeOfSeam;
    interior.onCinematic = this.cinematicSeam;
    interior.onWardrobe = this.wardrobeSeam;
    interior.onTvWatch = this.tvSeam;
    interior.tvParkView = this.tvPark;
    if (this.screenSize) interior.resizeCinematic(this.screenSize.width, this.screenSize.height);
    if (late) late(interior.residents);
  }

  /**
   * Into the hotel behind the iris: built first if it is not yet, and
   * `midpoint` run only once it is. If it cannot be fetched she stays where
   * she was and `onFailed` runs — the door's line, by default.
   */
  private changeIn(
    midpoint: (interior: HotelInterior) => void,
    onFailed?: () => void,
    kind: SpaceChangeKind = 'iris',
    visitor: Visitor | null = this.occupancy.first,
  ): void {
    if (!visitor) return;
    onFailed ??= () => this.refuseDoor(visitor);
    visitor.spaces.changeToFurnished(
      () => this.interior !== null,
      () => this.furnish(),
      () => {
        if (this.interior) midpoint(this.interior);
      },
      onFailed,
      kind,
    );
  }

  /**
   * The door that could not open. It says why over the doormat, and stays shut
   * until she has stepped away from it — firing again every time the cooldown
   * ran out, while she stood in the doorway, would close and open the iris
   * about once a second (QA on #749, at the Reptile House).
   */
  private refuseDoor(visitor: Visitor): void {
    visitor.doorRefused = true;
    this.doorBubble.anchorAt(this.entranceX - this.facadeX, DOOR_LINE_HEIGHT, this.entranceZ - this.facadeZ);
    if (this.doorBubble.sprite.parent !== this.gardenRoot) this.gardenRoot.add(this.doorBubble.sprite);
    this.doorBubble.setText(DOOR_REFUSED_LINE);
    this.doorLineFor = 1.6 + DOOR_REFUSED_LINE.length * 0.07;
  }

  // ------------------------------------------------------------ queries

  private get inside(): boolean {
    return this.interior?.isInside ?? false;
  }

  /** Whether `player`, either child, is in one of the hotel's rooms. */
  isInside(player: Player): boolean {
    return this.occupancy.of(player)?.inside ?? false;
  }

  private currentRoom(): HotelRoom | null {
    const player = this.player;
    if (!player) return null;
    const space = spaceAt(player.position.x, player.position.z);
    if (space === SPACE_GARDEN) return null;
    return roomFor(space);
  }

  /**
   * **The doorways of the room she is in that take her somewhere else**: the
   * way out, a suite's door, the lift. Not a doorway between two parts of one
   * room. Empty in the park. For what a click on one would do
   * (`game/pointer/clickIntent.ts`).
   */
  doorsHere(): readonly PortalBand[] {
    const room = this.currentRoom();
    if (room !== this.doorsOf) {
      this.doorsOf = room;
      this.doorsHeld = room ? hotelDoorBands(room).filter((band) => band.kind !== 'room-door') : [];
    }
    return this.doorsHeld;
  }
  private doorsOf: HotelRoom | null = null;
  private doorsHeld: readonly PortalBand[] = [];

  private atLiftDoors(player: Player): boolean {
    const room = this.currentRoom();
    if (!room) return false;
    const lift = hotelDoorBands(room).find((band) => band.kind === 'lift');
    return lift !== undefined && bandContains(lift, player.position.x, player.position.z);
  }

  /**
   * **Where the front door puts her on the way out** — the plot's doormat,
   * facing out the way the tower does. The one owner: the lobby's exit
   * (`HotelInterior.leaveToPark`), a restore that has to wait at the door, and
   * the park map's "you are here" from any room (#789) all read it.
   */
  wayOut(): WayOut {
    return {
      x: this.entranceX,
      y: groundUnder(this.physics, this.entranceX, this.entranceZ, terrainHeight(this.entranceX, this.entranceZ) + DOORMAT_LOOK),
      z: this.entranceZ,
      facing: this.facadeYaw,
    };
  }

  /**
   * **Out through the front door now, from any room** — the park map's pick
   * from inside (#789). The lobby door's own change of space and midpoint
   * (`HotelInterior.leaveNow`); `then` runs once the iris has opened on her
   * at the door (`LeavableBuilding.leaveNow`).
   */
  leaveNow(then: () => void, player?: Player): boolean {
    const visitor = player ? this.occupancy.of(player) : this.occupancy.first;
    if (!visitor || visitor.player.riding || visitor.spaces.isChanging || !visitor.inside) return false;
    return this.interior?.leaveNow(then, visitor) ?? false;
  }

  /** May a deep link take her in now? */
  private canEnter(): boolean {
    const player = this.player;
    return player !== null && !player.riding && !this.spaces.isChanging && !this.inside;
  }

  // ----------------------------------------------------- what World asks

  get liftPanel(): LiftPanelSource {
    return this.lift;
  }

  /**
   * The doorway frame round the lobby's way out to the park (`doorFrames.ts`).
   * It is the interior's — the lobby's south wall and the frame standing in it
   * are built with the rooms — so there is none to hand over until the hotel
   * is {@link furnished}; ask that first (`World.doorwayExits` does).
   */
  get exitDoorFrame(): PlacedDoorFrame {
    if (!this.interior) throw new Error('Hotel.exitDoorFrame: the interior is not built — furnish() first');
    return this.interior.exitDoorFrame;
  }

  /** See `HotelInterior.propKeepOuts`. Empty until the interior is built. */
  get propKeepOuts(): readonly RoomKeepOut[] {
    return this.interior?.propKeepOuts ?? [];
  }

  /** See `HotelInterior.propSolids`. Empty until the interior is built. */
  get propSolids(): HotelInterior['propSolids'] {
    return this.interior?.propSolids ?? [];
  }

  /** See `HotelInterior.suiteDoorSolid`. */
  get suiteDoorSolid(): HotelInterior['suiteDoorSolid'] {
    return this.interior?.suiteDoorSolid ?? null;
  }

  get bathroomRooms(): readonly HotelRoom[] {
    return this.interior?.bathroomRooms ?? [];
  }

  /** See `HotelInterior.bathroomFixtures`; `null` until the interior is built. */
  bathroomFixtures(room: HotelRoom): ReturnType<HotelInterior['bathroomFixtures']> {
    return this.interior?.bathroomFixtures(room) ?? null;
  }

  /** Her own wardrobe's doors; `null` until the interior is built. */
  get wardrobeDoors(): HotelInterior['wardrobeDoors'] {
    return this.interior?.wardrobeDoors ?? null;
  }

  get artworkStands(): HotelInterior['artworkStands'] {
    return this.interior?.artworkStands ?? [];
  }

  get artworkPlacements(): HotelInterior['artworkPlacements'] {
    return this.interior?.artworkPlacements ?? [];
  }

  get cinematicShots(): readonly { readonly id: string; readonly room: HotelRoom; readonly shot: Shot }[] {
    return this.interior?.cinematicShots ?? [];
  }

  windowVantage(room: HotelRoom): ReturnType<HotelInterior['windowVantage']> {
    if (!this.interior) throw new Error('Hotel.windowVantage: the interior is not built — furnish() first');
    return this.interior.windowVantage(room);
  }

  resizeCinematic(width: number, height: number): void {
    this.screenSize = { width, height };
    this.interior?.resizeCinematic(width, height);
  }

  /** The parade, for the pet beds — see `HotelInterior.petParade`. */
  get petParade(): PetParadeLink | null {
    return this.parade;
  }

  set petParade(parade: PetParadeLink | null) {
    this.parade = parade;
    if (this.interior) this.interior.petParade = parade;
  }

  /** Set by `Game`; the seam that hands a camera to `Game.cameraOverride`. */
  get onCinematic(): ((camera: PerspectiveCamera | null) => void) | null {
    return this.cinematicSeam;
  }

  set onCinematic(seam: ((camera: PerspectiveCamera | null) => void) | null) {
    this.cinematicSeam = seam;
    if (this.interior) this.interior.onCinematic = seam;
  }

  /** Set by `Game`: she has walked into her wardrobe — see `HotelInterior.onWardrobe`. */
  get onWardrobe(): (() => void) | null {
    return this.wardrobeSeam;
  }

  set onWardrobe(seam: (() => void) | null) {
    this.wardrobeSeam = seam;
    if (this.interior) this.interior.onWardrobe = seam;
  }

  /**
   * **A child who is not player one has walked into her wardrobe**, and is
   * handed over: what opens her clothes in her own pane sets this. Nothing
   * does yet, so her walk into the wardrobe is a walk into a wardrobe.
   */
  get onWardrobeOf(): ((by: Actor) => void) | null {
    return this.wardrobeOfSeam;
  }

  set onWardrobeOf(seam: ((by: Actor) => void) | null) {
    this.wardrobeOfSeam = seam;
    if (this.interior) this.interior.onWardrobeOf = seam;
  }

  /** Set by `Game`: she has sat down to watch the suite's telly, or got up — `SuiteTv.onWatch`. */
  get onTvWatch(): ((watch: TvWatch | null) => void) | null {
    return this.tvSeam;
  }

  set onTvWatch(seam: ((watch: TvWatch | null) => void) | null) {
    this.tvSeam = seam;
    if (this.interior) this.interior.onTvWatch = seam;
  }

  /** True while she is sat watching the suite's telly. */
  get watchingTv(): boolean {
    return this.interior?.watchingTv ?? false;
  }

  /**
   * True while the hotel wants the park in the scene — `World.update` keeps it
   * there: the telly's park tour, and a child's look out of a window. She has
   * not moved from her room, so nothing else says the park is wanted: with
   * one player the look was of a sky over nothing.
   */
  get showsParkOnTv(): boolean {
    const { interior } = this;
    return interior !== null && (interior.showsParkOnTv || interior.someoneAtAWindow());
  }

  /**
   * Whether `player`'s picture is of the park from a window of the tower,
   * with the hotel still drawn for the other child: what each picture draws
   * asks (`game/views/worldScope.ts`). Never true with one player.
   */
  looksOut(player: Player): boolean {
    return this.interior?.looksOut(player) ?? false;
  }

  /** Whether `player`, either child, is asleep in one of the suite's beds. Her own night sky, and what her press wakes. */
  nappingOf(player: Player): boolean {
    return this.interior?.nappingOf(player) ?? false;
  }

  /** Set by `Game`: the real park, drawn through a camera, for the park tour. */
  set tvParkView(view: ParkView | null) {
    this.tvPark = view;
    if (this.interior) this.interior.tvParkView = view;
  }

  /** Up off the telly sofa: the remote's ×, a tap anywhere. A no-op when she is not sat. */
  /** The watch `player` has in her own half of a shared screen (`TvInPane`): a click or a tap of hers there is the remote's. Null with one player. */
  tvWatchOf(player: Player): TvWatch | null {
    return this.interior?.tvWatchOf(player) ?? null;
  }

  stopWatchingTv(): void {
    this.interior?.stopWatchingTv();
  }

  /** The telly's picture, drawn by `Game.draw` before the park. Nothing while nobody watches. */
  renderTv(renderer: WebGLRenderer): void {
    this.interior?.renderTv(renderer);
  }

  get playerIsInside(): boolean {
    return this.interior?.playerIsInside ?? false;
  }

  get isNapping(): boolean {
    return this.interior?.isNapping ?? false;
  }

  /** Where the two behind the desk and the buffet look. */
  get keeperFaces(): readonly KeeperFace[] {
    return this.interior?.keeperFaces ?? NOBODY;
  }

  /** The guests, for `World`'s crowd — none until the interior is built (then {@link onLateResidents}). */
  get residents(): readonly ResidentSpec[] {
    return this.interior?.residents ?? [];
  }

  get screenLabels(): readonly ManagedLabel[] {
    return [this.receptionBubble, this.doorBubble];
  }

  get petBeds(): HotelInterior['petBeds'] {
    return this.interior?.petBeds ?? [];
  }

  petBedsForNapIn(bedIndex: number): ReturnType<HotelInterior['petBedsForNapIn']> {
    return this.interior?.petBedsForNapIn(bedIndex) ?? [];
  }

  petBedShortfall(bedIndex: number): number {
    return this.interior?.petBedShortfall(bedIndex) ?? 0;
  }

  attachPlayer(player: Player): void {
    this.occupancy.setFirst(player, this.controls);
    this.interior?.attachPlayer(player);
  }

  /** Every child in the park (`PlayerHost`): whose store, flags, pets, controls and screen each child's stay in here is done with. */
  attachPlayers(players: ParkPlayers): void {
    this.players = players;
    if (this.interior) this.interior.players = players;
  }

  /**
   * **A child who is not player one** (`VisitorHost`), with her own doors: the
   * tower's front door, the lobby's way out, and the door between the top
   * corridor and the suite, on her own change of space; a lift of her own,
   * and everything in the rooms with a chip (`HotelInterior.interactZones`).
   */
  attachVisitor(player: Player, controls: SpaceTransitionControls): void {
    this.occupancy.add(player, controls);
  }

  /** She has been put beside player one: she is no longer in here. */
  releaseVisitor(player: Player): void {
    const visitor = this.occupancy.of(player);
    if (visitor) this.interior?.releaseVisitor(visitor);
  }

  /**
   * Adopt a player restored into a hotel room (a reload mid-visit). See
   * `HotelInterior.adoptRestoredPlayer`.
   *
   * `main.ts` loads the interior before the game is built for a save that
   * restores in here (`interiorsToPreload`), so it is built by now. If it is
   * not — that load failed, or timed out — she is **never** put in a room to
   * have its furniture built round her: a prop's collider registered on top of
   * her is a box she can never leave. On the first frame ({@link update}) she
   * is put on the doormat and taken in through the door, behind its iris, once
   * it is built. Not here: `Game` puts her back on her saved spot after every
   * adoption, so a move made now would be undone.
   */
  adoptRestoredPlayer(): void {
    if (!this.currentRoom()) return;
    if (this.interior) {
      this.interior.adoptRestoredPlayer();
      return;
    }
    console.error('Land of Good Places: restored into the hotel before its interior was loaded — see interiorsToPreload in world/interiors.ts. She waits at the door.');
    this.restorePending = true;
  }

  openArea(room: HotelRoom): OpenAreaPoint[] {
    return this.interior?.openArea(room) ?? [];
  }

  releasePlayer(): void {
    this.interior?.releasePlayer();
  }

  /** Ends `player`'s nap (player one's when nobody is named). Nobody else's. */
  wakeNap(player?: Player): void {
    this.interior?.wakeNap(player);
  }

  /**
   * The `/hotel` deep link: straight into the lobby from wherever she is.
   * Safe from anywhere, the way the slide's own deep link is: the change
   * happens behind a closed iris and teleports, so it does not care where
   * she was standing when she asked.
   */
  requestEnterLobby(): boolean {
    if (!this.canEnter()) return false;
    this.changeIn((interior) => interior.enterLobby());
    this.bringTheOthers(LOBBY);
    return true;
  }

  /**
   * **A link is for everybody playing**: the child who is not player one is
   * brought into the same room, by its door or its lift, through her own
   * iris. Links are a developer's, typed with `players=2` to look at a room
   * as two: without this she was left out in the park at the gate.
   */
  private bringTheOthers(room: HotelRoom): void {
    this.linkedTo = room;
    this.linkedFor = 6;
  }

  private followTheLink(dt: number): void {
    const room = this.linkedTo;
    if (!room) return;
    this.linkedFor -= dt;
    const visitors = this.occupancy.all;
    // Once player one is in: the room exists, and beside her is somewhere.
    if (this.inside) {
      for (let i = 1; i < visitors.length; i += 1) {
        const visitor = visitors[i]!;
        if (visitor.inside || visitor.player.riding || visitor.spaces.isChanging) continue;
        this.changeIn((interior) => interior.enterBeside(visitor, room), undefined, 'iris', visitor);
      }
    }
    if (this.linkedFor <= 0) this.linkedTo = null;
  }

  /** The `/hotel-bathroom` family of deep links — see `HotelInterior.enterBathroomOf`. */
  requestEnterBathroom(room?: HotelRoom): boolean {
    if (!this.canEnter()) return false;
    if (this.interior && !this.interior.hasBathroom(room)) return false;
    this.changeIn((interior) => interior.enterBathroomOf(room));
    this.bringTheOthers(room ?? BREAKFAST);
    return true;
  }

  /** The `/hotel-breakfast` deep link — see `HotelInterior.enterBreakfastRoom`. */
  requestEnterBreakfast(): boolean {
    if (!this.canEnter()) return false;
    this.changeIn((interior) => interior.enterBreakfastRoom());
    this.bringTheOthers(BREAKFAST);
    return true;
  }

  /** The `/hotel-cafe` deep link — see `HotelInterior.enterCafe`. */
  requestEnterCafe(): boolean {
    if (!this.canEnter()) return false;
    this.changeIn((interior) => interior.enterCafe());
    this.bringTheOthers(LOBBY);
    return true;
  }

  /** The `/hotel-suite` deep link — see `HotelInterior.enterSuite`. */
  requestEnterSuite(): boolean {
    if (!this.canEnter()) return false;
    this.changeIn((interior) => interior.enterSuite());
    this.bringTheOthers(SUITE);
    return true;
  }

  /** Where she is dressed in her wardrobe, in the world — `HotelInterior.dressingSpot`. */
  dressingSpot(player?: Player): ReturnType<HotelInterior['dressingSpot']> {
    return (player ? this.interior?.dressingSpot(player) : this.interior?.dressingSpot()) ?? null;
  }

  /**
   * The `/wardrobe` deep link: stood in her wardrobe and dressed there at once
   * — `HotelInterior.enterDressing`, then {@link onWardrobe} as if she had
   * walked in.
   */
  requestEnterDressing(): boolean {
    if (!this.canEnter()) return false;
    this.changeIn((interior) => {
      interior.enterDressing();
      this.wardrobeSeam?.();
    });
    this.bringTheOthers(SUITE);
    return true;
  }

  /** The `/hotel-tv` deep link — see `HotelInterior.enterTv`. */
  requestEnterTv(): boolean {
    if (!this.canEnter()) return false;
    this.changeIn((interior) => interior.enterTv());
    this.bringTheOthers(SUITE);
    return true;
  }

  /** The `/hotel-pet-wardrobe` deep link — see `HotelInterior.enterPetWardrobeFront`. */
  requestEnterPetWardrobe(): boolean {
    if (!this.canEnter()) return false;
    this.changeIn((interior) => interior.enterPetWardrobeFront());
    this.bringTheOthers(SUITE);
    return true;
  }

  /** The `/hotel-wardrobe` deep link — see `HotelInterior.enterWardrobeFront`. */
  requestEnterWardrobe(): boolean {
    if (!this.canEnter()) return false;
    this.changeIn((interior) => interior.enterWardrobeFront());
    this.bringTheOthers(SUITE);
    return true;
  }

  // ---------------------------------------------------------------- zones

  /**
   * The tower from outside, before she has ever walked in — GitHub issue
   * #309's "the character can't be sent there at all", for the hotel
   * specifically.
   *
   * One zone covering the whole crystal footprint, so a `ui/ParkMap.ts` tap
   * anywhere on the tower's plot finds it (`Game.attractionNear`'s
   * `pickInteractZone`, tested against `pickRadius`) rather than getting the
   * flat "can't walk there" a solid collider used to earn. No `actions` —
   * same as `world/building/interactZones.ts`'s own `frontDoor` — because
   * there has never been an "enter the hotel" button to press: walking
   * through the doorway is what has always done it, via
   * {@link checkTowerDoor}'s own crossing trigger, and that fires on the walk
   * itself with no help from this zone.
   *
   * **`standX/standZ` is {@link towerDoorBand}'s own centre — not a second,
   * hand-picked offset.** The first cut placed it 1.5 m *past* the band's
   * inner edge, reasoning that only a point beyond the whole band could force
   * a routed walk to cross it — sound for straight-line steering, wrong for
   * the actual routed walk, which plans on `NavGrid`'s half-metre lattice
   * baked from collision. That lattice has no waypoint past the tower's real
   * back wall, so the route stopped 2.6 m short of the target every time and
   * the doorway's crossing trigger never fired (PR #315 review). The band's
   * centre needs no such offset trick: it is, by construction, inside the band
   * on every axis, so any walk that reaches it has already crossed the band
   * getting there.
   *
   * **`pickRadius` reaches at least as far as {@link entranceX}/{@link
   * entranceZ}** — the exact point `world/anchors.ts` reports as this
   * anchor's `entrance` and `ui/ParkMap.ts` draws the tower's pin at (PR
   * #315's second review: the two were 9.38 m apart on one seed, and a fixed
   * reach fell short of the pin). Derived from the real distance, so it always
   * covers the pin whatever a reseed puts it at; `Math.max` with
   * `TOWER_SHELL_RADIUS` keeps the whole crystal footprint tappable too.
   */
  private exteriorEntranceZone(): InteractZone {
    const band = this.towerDoorBand();
    const entranceReach = Math.hypot(
      this.entranceX - this.facadeX,
      this.entranceZ - this.facadeZ,
    );
    return {
      id: 'hotel-entrance',
      label: 'The Land Hotel',
      x: this.facadeX,
      // The ground the tower stands on — `World` asks for this zone while the
      // park is still going up, before any solid exists to ask.
      y: terrainHeight(this.facadeX, this.facadeZ),
      z: this.facadeZ,
      pickRadius: Math.max(TOWER_SHELL_RADIUS, entranceReach) + 1,
      standX: band.centreX,
      standZ: band.centreZ,
      // Nothing to press: a place either child can be sent to.
      everyone: true,
    };
  }

  /** What `by` (player one, when nobody is named) can do at the hotel: out in the park its door, and in a room what that room has. */
  interactZones(by?: Actor): InteractZone[] {
    const visitor = by ? this.occupancy.of(by.player) : this.occupancy.first;
    if (!(visitor ? visitor.inside : this.inside)) return [this.exteriorEntranceZone()];
    return this.interior?.interactZones(by) ?? [];
  }

  // -------------------------------------------------------------- frame

  update(context: FrameContext): void {
    const { dt } = context;
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) visitors[i]!.spaces.update(dt);
    this.updateOuterDoors(dt);
    if (this.doorLineFor > 0) {
      this.doorLineFor -= dt;
      this.doorBubble.updateScreenSize(this.deps.camera);
      if (this.doorLineFor <= 0) this.doorBubble.setText(null);
    }
    this.interior?.update(context);
    if (this.linkedTo) this.followTheLink(dt);

    const player = this.player;
    if (!player) return;
    // A save that restored her in a room before the interior was here: in
    // through the door now, behind its iris, which holds until it is built.
    if (this.restorePending && !this.spaces.isChanging) {
      this.restorePending = false;
      // Out of the empty room at once, onto the doormat — where she stays,
      // told why, if the interior cannot be fetched (`refuseDoor`).
      const out = this.wayOut();
      player.teleportTo(out.x, out.y, out.z, out.facing);
      this.controls.snapCamera();
      this.changeIn((interior) => interior.enterLobby());
    }
    // **The other child at the front door**, on her own change of space:
    // while player one is in a room too.
    for (let i = 1; i < visitors.length; i += 1) {
      const visitor = visitors[i]!;
      if (!visitor.inside && !visitor.spaces.isChanging && !visitor.player.riding) this.checkTowerDoor(visitor);
    }
    if (this.inside) return;
    // **Fetch the interior's chunk on approach** — only fetch, not build, so
    // walking up costs nothing; the door then builds it behind its iris
    // without waiting on the network.
    if (!this.interior && Math.hypot(player.position.x - this.facadeX, player.position.z - this.facadeZ) < HOTEL_PREFETCH_RADIUS) {
      HOTEL_PARTS.load().catch(() => {
        // The door asks again, and says so if it still cannot.
      });
    }
    if (!this.spaces.isChanging && !player.riding) this.checkTowerDoor(this.occupancy.first!);
  }

  /**
   * The tower's front-door trigger, in world metres — the same rectangle
   * {@link checkTowerDoor} walks through, published so
   * `scripts/check-tap-spacing.mts` can hold the park's tap targets clear of
   * it. Room doorways get the same treatment from `layout.ts`'s
   * `hotelDoorBands`; this one alone lives here because only the built hotel
   * knows where the solver put its facade.
   */
  towerDoorBand(): PortalBand {
    // **The doorway, as built**, rather than three numbers that have to be
    // kept level with it by hand: from the lobby back wall out to the outer
    // face of the facade she walks through. The old band stopped 0.45 m
    // *inside* the facade plane, so there was a sliver in which she was
    // through the door and the trigger said she was not — the sort of gap
    // between two hand-copied depths this repo has been bitten by six times
    // in a day (CLAUDE.md, "Two definitions of one thing").
    const outer = TOWER_DOOR_BAND_OUTER;
    const centre = (TOWER_BACK_ALONG + outer) / 2;
    return {
      what: "the hotel tower's front door",
      centreX: this.facadeX + Math.sin(this.facadeYaw) * centre,
      centreZ: this.facadeZ + Math.cos(this.facadeYaw) * centre,
      halfAlong: (outer - TOWER_BACK_ALONG) / 2,
      halfAcross: DOOR_HALF + 0.4,
      yaw: this.facadeYaw,
      y: 0,
      // `exteriorEntranceZone`'s `hotel-entrance` zone *is* this door (GitHub
      // issue #309) — same pattern as `Building.ts`'s `castleEntranceBand`.
      // Without this, `scripts/check-tap-spacing.mts` reads the zone's wide
      // `pickRadius` as one zone's pick area eating another's trigger band —
      // which is backwards here: the zone and the band are the same doorway.
      ownZoneId: 'hotel-entrance',
    };
  }

  /**
   * **The front door is one question, asked of the line she just walked**:
   * did that line pass through the door's rectangle? (`bandWalkedThrough`,
   * `world/tapSpacing.ts` — see `HotelInterior.checkDoorways` for why not "is
   * she standing in it".) Every door inside is the interior's.
   */
  private checkTowerDoor(visitor: Visitor): void {
    const { player } = visitor;
    if (visitor.spaces.settling) return;
    const band = this.towerDoorBand();
    if (visitor.doorRefused) {
      if (Math.hypot(player.position.x - band.centreX, player.position.z - band.centreZ) > band.halfAlong + DOOR_STEP_AWAY) {
        visitor.doorRefused = false;
      }
      return;
    }
    if (bandWalkedThrough(band, player)) {
      this.changeIn((interior) => interior.enterLobby(visitor), undefined, 'door', visitor);
    }
  }

  // --------------------------------------------------------------- doors

  /**
   * The tower's front doors — Jim: the hotel entrance *"slides open as you
   * approach"*. The lobby's matching pair, on the other side of the portal,
   * is the interior's (`HotelInterior.fitInnerDoors`).
   *
   * **The portal is untouched.** {@link checkTowerDoor} still fires on exactly
   * the same patch of ground it always did; these leaves are decoration in
   * front of a trigger that already worked, opening a good two metres before
   * it. That ordering is the whole design — the doors have to be visibly open
   * by the time she reaches the threshold, or she walks through shut ones.
   */
  private fitOuterDoors(): void {
    // **Measured off the asset, not written down here.** The doorway's own
    // recess panel knows where the doorway is; `hotel_build.py` bakes every
    // placement into vertices and leaves the nodes at identity, so the panel's
    // geometry bounds *are* its position in the tower's frame.
    const tower = this.tower;
    tower.doorGlow.geometry.computeBoundingBox();
    const box = tower.doorGlow.geometry.boundingBox;
    if (!box) return;
    const outside = createEntranceDoors();
    outside.root.position.set((box.min.x + box.max.x) / 2, box.min.y, box.max.z + 0.07);
    outside.setOpen(0);
    // Parented to the tower, so it takes the facade's yaw for free.
    tower.root.add(outside.root);
    this.outerDoors = outside;
  }

  /** The tower's front doors, in the facade's own frame — the same `forward` and `side` the door band is measured in. */
  private updateOuterDoors(dt: number): void {
    if (!this.outerDoors) return;
    // Open for either child out in the park who is near them; left as they
    // are while every child is in a room, as they were with one.
    const visitors = this.occupancy.all;
    let anyOutside = false;
    let near = false;
    for (let i = 0; i < visitors.length; i += 1) {
      const visitor = visitors[i]!;
      if (visitor.inside) continue;
      anyOutside = true;
      const dx = visitor.player.position.x - this.facadeX;
      const dz = visitor.player.position.z - this.facadeZ;
      const forward = dx * Math.sin(this.facadeYaw) + dz * Math.cos(this.facadeYaw);
      const side = dx * Math.cos(this.facadeYaw) - dz * Math.sin(this.facadeYaw);
      if (Math.abs(side) < AUTO_DOOR_SIDE && forward > 3.6 && forward < AUTO_DOOR_REACH + 6.6) near = true;
    }
    if (!anyOutside) return;
    this.outerOpen = easeDoor(this.outerOpen, near ? 1 : 0, dt);
    this.outerDoors.setOpen(this.outerOpen);
  }
}

/**
 * Moves `current` toward `target` at the automatic doors' own rate — both
 * pairs, the tower's and the lobby's.
 *
 * Framerate-independent and linear rather than exponential, because a door is
 * a motor: it opens at one speed and stops. An eased approach would leave the
 * last centimetre of the leaf creeping for ever, which is exactly what a
 * sliding door does not do.
 */
export function easeDoor(current: number, target: number, dt: number): number {
  const step = dt / AUTO_DOOR_SECONDS;
  if (target > current) return Math.min(target, current + step);
  return Math.max(target, current - step);
}

/** "The Land Hotel", painted onto the tower's signboard. */
function paintSign(signboard: Mesh): void {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#3d2b4f';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#ffe9f4';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('The Land Hotel', 256, 68);
  signboard.material = toonMaterial(0xffffff, { map: glbCanvasTexture(canvas) });
}

// The tower's shell radius, back wall and facade plane live in a leaf module so
// the park layout can place the doormat at the real door — see its header.
export { TOWER_SHELL_RADIUS, TOWER_BACK_ALONG, TOWER_FACADE_ALONG } from './towerDimensions';

/**
 * Half the doorway's clear width, in metres — where its jambs stand. Wider
 * than the door leaves themselves ({@link DOOR_HALF}) so the aperture is
 * generous to walk at, and it is this, not the octagon's own corners, that
 * says how much of the facade is open.
 */
export const TOWER_DOOR_HALF = DOOR_HALF + 0.5;



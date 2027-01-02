import { Group, Sphere, Vector3, type Mesh, type Object3D } from 'three';
import type { KeeperFace } from '../KeeperFaces';
import { DOOR_FRAMES_GLB, type PlacedDoorFrame } from '../../art/models/doorFrames';
import type { Physics, Solid } from '../../physics/Physics';
import { groundUnder } from '../building/ground';
import { terrainHeight } from '../terrain';
import type { InteriorControls } from '../building/Building';
import type { ShopStand } from '../building/shops/Shops';
import { Occupancy, type Visitor, type VisitorHost } from '../occupancy';
import type { SpaceChangeKind, SpaceManager, SpaceTransitionControls } from '../SpaceManager';
import { isDrawn } from '../../core/drawn';
import { bandWalkedThrough, type PortalBand } from '../tapSpacing';
import { SPACE_REPTILE_FORECOURT, SPACE_REPTILE_HOUSE, spaceAt, type SpaceId } from '../spaces';
import type { OpenAreaPoint } from '../dismount';
import type { WayOut } from '../wayOut';
import type { InteractZone } from '../interact';
import { pressZone } from '../interact';
import { PerPlayer, type Actor, type ParkPlayers } from '../players';
import { livePicture } from '../../ui/thingIcon';
import { highlightObject } from '../highlight';
import type { PlacedEntry } from '../parkLayout';
import { standInPlot, type AnchorPlots } from '../AnchorPlots';
import { segmentAlongGround } from '../geo/segmentAlongGround';
import type { Player } from '../../entities/Player';
import type { FrameContext, GameSystem } from '../../core/types';
import type { IsoCamera } from '../../core/IsoCamera';
import { Rng } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import { SpeechBubble } from '../../ui/SpeechBubble';
import { SpritePuffs } from '../../art/effects/spritePuffs';
import type { ManagedLabel } from '../../ui/LabelManager';
import { discoverSecret, HIDDEN_BABY_COUNT } from '../../state/secrets';
import { JUMP_APEX_HEIGHT } from '../../entities/Player';
import { SnakeSegmentPool } from '../../art/models/snake';
import {
  createReptileHouseExterior,
  reptileHouseLipThickness,
  reptileHouseLipsReach,
  reptileHouseLowDiscs,
  reptileHousePlinthTop,
  type ReptileHouseExterior,
} from '../../art/models/reptileHouseAssets';
import { ReptileLighting } from './lighting';
import { SignAtlas } from './signs';
import type { ReptileProps } from './props';
import { BABY_CLOSEUP_SECONDS, BabyCloseup, wordsOver } from './babyCloseup';
import type { WarmVariant } from '../../boot/shaderWarmup';
import type { HiddenBaby } from './exhibits';
import { ExhibitCamera, REPTILE_HALL as REPTILE_HALL_ROOM } from './exhibitCamera';
import type { ReptileHallContent } from './hall';
import type { HallContext } from './context';
import { TOY_BALLOONS_GLB } from '../../art/models/balloons';
import { REPTILE_CREATURES_GLB } from '../../art/models/reptileCreaturesAssets';
import { REPTILE_HALL } from '../interiors';
import { allOf } from '../LazyPart';
import {
  buildForecourt,
  buildHallShell,
  standHallExitFrame,
  facadeToWorld,
  reptileEntryBand,
  reptileExitBand,
  reptileTailBase,
  REPTILE_JAMB_STRIP,
  type FacadeFrame,
} from './shell';
import {
  REPTILE_ARCH_HEIGHT,
  REPTILE_ARRIVAL_FACING,
  REPTILE_ARRIVAL_X,
  REPTILE_ARRIVAL_Z,
  REPTILE_DOOR_BAND_OUTER,
  REPTILE_LIPS_REACH,
  REPTILE_FOOTPRINT_RADIUS,
  REPTILE_TAIL_BASE_RADIUS,
  REPTILE_TAIL_REACH,
  REPTILE_DOORMAT_STANDOFF,
  REPTILE_ENCLOSURE_WALL_HEIGHT,
  REPTILE_FORECOURT_ORIGIN_X,
  REPTILE_FORECOURT_ORIGIN_Z,
  REPTILE_HOUSE_FLOOR_Y,
  REPTILE_HOUSE_ORIGIN_X,
  REPTILE_HOUSE_ORIGIN_Z,
  REPTILE_SHELL_RADIUS,
  REPTILE_BACK_WALL_ALONG,
  REPTILE_BANYAN_HEIGHT,
  REPTILE_HALF_X,
  REPTILE_HALF_Z,
  TORTOISE_RIDE_STAND,
  EXHIBIT_PLACEMENTS,
  type LocalPoint,
} from './layout';

/**
 * **Where every snake in the hall's two pools lives, for good** — the floor
 * plate, up to the top of the banyan the grove snakes hang in (the tallest
 * thing in the hall), with a metre to spare for a body against a wall. The
 * pools' bound (`SnakeSegmentPool.holdWithin`), in the hall's own space:
 * three cached one on its first cull and the slithering left it behind
 * (`check:cull-audit`'s stale-bound clause). Every snake here is an exhibit
 * of this hall, so nothing in the pools can leave it.
 */
const HALL_SNAKES_BOUND = new Sphere(
  new Vector3(0, REPTILE_BANYAN_HEIGHT / 2, 0),
  Math.hypot(REPTILE_HALF_X, REPTILE_HALF_Z, REPTILE_BANYAN_HEIGHT / 2) + 1,
);

/**
 * **The Reptile House** — Jim, 2 October 2026: *"a new building which is a
 * reptile house … many animals, in a zoo-like format both behind glass and in
 * enclosures without glass but with walls … snakes, including baby snakes of
 * various sizes and a stall where you can buy snake-themed things inside. The
 * outside of the building should be snake-themed too. Inside just one floor
 * but make it expansive with forking and meandering paths, and lots of
 * cultivated tropical and otherwise snake-appropriate vegetation."*
 *
 * ## Two places, one door
 *
 * The exterior — "Sunny", a mint snake coiled round a cream greenhouse — stands
 * wherever the park puts it, and the hall she walks into is a disjoint space
 * 600 m east and 600 m north of the park (`layout.ts`), a hotel room in
 * shape: one flat plate, open-topped for the camera, entered and left through
 * `SpaceManager.changeTo` on a swept `PortalBand`. `Hotel.ts` is the precedent
 * for every one of those moves and they are copied here with new numbers.
 *
 * **The park places the exterior** (`World` passes `placedEntry('reptileHouse')`); without a plot it stands on the forecourt:
 * its own flat lawn, another disjoint space 300 m south of the hall, where
 * `/reptile-house-door` puts her on the doormat and where leaving the hall
 * comes back out to. So the door works both ways on a park that has not
 * placed the building, and the placement agents' manifest entry moves the
 * exterior into the park without touching anything in here but `plot`.
 *
 * ## What is solid
 *
 * Everything drawn. The exterior is a closed 16-gon with one aperture; inside,
 * every case, enclosure, bed, post, pot, log and the stall counter goes
 * through {@link ReptileProps}, which refuses a collider on any spot
 * {@link reptileKeepOuts} says she must be able to stand on, and nothing is a
 * rectangle with a hollow middle. `scripts/check-reptile-house.mts` floods
 * the floor from the arrival point, marches at the shell from thirty-two
 * bearings, and sweeps every path for its width.
 */
export interface ReptileHouseDeps {
  /** The park's plot for the exterior, or `null` while there is none. */
  readonly plot: PlacedEntry | null;
  /**
   * The park's reserved plots: with a `plot`, the exterior stands in
   * `anchor:reptileHouse` on the sphere (`standInPlot`), exactly as the
   * hotel's tower does, and the plot's "coming soon" placeholder goes.
   */
  readonly anchorPlots: AnchorPlots | null;
  /** For sizing speech bubbles on screen. */
  readonly camera: IsoCamera;
  /** The park's night, 0..1 — the portholes glow and Sunny sleeps. */
  nightFactor(): number;
}

/** How near the building she must be for its hall's chunk to be fetched ahead of the door, in metres. */
const REPTILE_PREFETCH_RADIUS = 18;

/** What she is told when the hall could not be fetched — the room is fine, it just is not here yet. */
const DOOR_REFUSED_LINE = 'The snakes are still waking up — try again in a moment!';
/**
 * How far above the top of the mouth's lip the door's line hangs its tail, in
 * metres: a little air between the pink rim and the pill. See
 * {@link reptileDoorLineHeight}.
 */
const REPTILE_DOOR_LINE_CLEARANCE = 0.2;

/**
 * Where that line hangs: over the doormat, out in front of the mouth, at this
 * height in building-local metres. Hung in the doorway itself it was half
 * hidden by the mouth's own arch (QA's frame of the first try); hung over her
 * head at 2.6 m it still landed inside the arch on screen, where the pink rim
 * cut its top corners off ("he snakes are sti", issue #757) and the pill
 * covered her. So its tail now sits just over the top of the mouth's lip —
 * the plinth she stands on, the arch's clear bore above it, then the lip
 * itself, every one measured off the mesh by its owner, plus
 * {@link REPTILE_DOOR_LINE_CLEARANCE} — and it is drawn over the scenery as
 * well (`doorBubble`). A function, not a constant: the measurements read the
 * house's kit, which is only loaded once the house is built.
 */
function reptileDoorLineHeight(): number {
  return reptileHousePlinthTop() + REPTILE_ARCH_HEIGHT + reptileHouseLipThickness() + REPTILE_DOOR_LINE_CLEARANCE;
}
/** How far past the door band she must step before a refused door will try again, in metres. */
const DOOR_STEP_AWAY = 1.5;

/** How far over the ground the doormat is looked for from, in metres: over the paving drawn on it. */
const DOORMAT_LOOK = 1.5;

const NOBODY: readonly KeeperFace[] = [];

/** The exit chip and the tail-tickle chip's ids. */
const ENTRANCE_ZONE = 'reptile-entrance';

/** The hall's floor, and what it is built with. */
const HALL_PARTS = allOf(REPTILE_HALL, DOOR_FRAMES_GLB, REPTILE_CREATURES_GLB, TOY_BALLOONS_GLB);

export class ReptileHouse implements GameSystem, VisitorHost {
  readonly name = 'reptileHouse';
  /** Its doors open for every child, each on her own ({@link Occupancy}). */
  readonly servesVisitors = true;
  /** The hall, at the hall origin, hidden unless she is inside. */
  readonly hallRoot = new Group();
  /** The forecourt lawn and the exterior on it, hidden unless she is there. */
  readonly forecourtRoot = new Group();
  /** The exterior's root in the park, when the park has a plot for it. */
  readonly parkRoot = new Group();
  /** The exterior's solid — Sunny as drawn — so a check can take it out and go red. */
  readonly shellSolid: Solid;
  /** The greenhouse's inside, filled: its hull (see the constructor). A check opening the shell takes this out too. */
  readonly greenhouseFill: Solid;
  /** The doorway frame round the hall's way out (`doorFrames.ts`). */
  private exitFrame: PlacedDoorFrame | null = null;

  private readonly physics: Physics;
  private readonly controls: InteriorControls;
  private readonly deps: ReptileHouseDeps;
  /** Every child in the park, player one first: who is in the hall, and each one's own door. */
  private readonly occupancy = new Occupancy();
  /** Who is on the forecourt (a park with no plot for the house), by {@link Visitor.index}. */
  private readonly forecourt: boolean[] = [];
  /**
   * The hall's floor — cases, enclosures, planting, the stall, the tortoise —
   * or `null` until she first walks in: it is a lazy chunk
   * (`world/interiors.ts`'s `REPTILE_HALL`, `hall.ts`). Built in the
   * constructor when the chunk is already here (Node's checks, and a boot that
   * restores or deep-links into the hall), otherwise behind the door's iris.
   */
  private hall: ReptileHallContent | null = null;
  /**
   * Where a save restored her in the hall, hall-local, when the hall's floor
   * was not here to restore her into (`adoptRestoredPlayer`): she is taken in
   * through the door on the first frame, once it is.
   */
  private restoreInto: { readonly x: number; readonly z: number; readonly facing: number } | null = null;
  /** Everything the hall's floor is built with but the props, which it makes itself. */
  private readonly hallContext: Omit<HallContext, 'props' | 'creatures' | 'toys'>;
  /** The over-the-shoulder shot an exhibit's chip brings the camera down to. */
  readonly exhibitCamera: ExhibitCamera;
  /** What no shot counts as in the way of an animal: the snakes' own bodies. */
  private readonly seeThrough: readonly Object3D[];
  /** A found baby, right up close. */
  readonly babyCloseup: BabyCloseup;
  private companions: Object3D | null = null;
  private readonly exterior: ReptileHouseExterior;
  private readonly frame: FacadeFrame;
  /** Every line the hall says — an answer to a press, so `actionFeedback`. Its item is set per line. */
  private readonly bubble = new SpeechBubble({ id: 'reptile-house-say', item: '', kind: 'actionFeedback' }, PALETTE.markerMint, {
    // Drawn over the scenery: "N of 5 babies found!" floats over a baby tucked in
    // foliage, glass or an enclosure, and must never be hidden behind them
    // (Jim, 24 Dec 2026).
    overScenery: true,
  });
  /**
   * The door's one line, when the hall could not be fetched (`refuseDoor`).
   * Its own bubble, drawn over the scenery, because its quad faces the camera
   * from in front of Sunny's mouth and the arch's rim — nearer the camera
   * than the quad's top corners — cut them off when it was depth-tested
   * (issue #757; `docs/design/LABELS.md`, "Drawn over the scenery"). The
   * hall's bubble keeps the default: nothing in there asked for it.
   */
  private readonly doorBubble = new SpeechBubble({ id: 'reptile-house-door-says', item: ENTRANCE_ZONE, kind: 'actionFeedback' }, PALETTE.markerMint, {
    overScenery: true,
  });
  /** Hearts over whatever was just greeted — `art/effects/spritePuffs.ts`, the reptile house's own pink at 0.35. */
  private readonly hearts: SpritePuffs;
  private readonly rng = new Rng(0x5e7a1e);
  private bubbleFor = 0;
  private doorBubbleFor = 0;
  private tickle = 0;
  private lastSaid = '';

  constructor(physics: Physics, controls: InteriorControls, deps: ReptileHouseDeps) {
    this.physics = physics;
    this.controls = controls;
    this.deps = deps;

    // A body at the top of a jump has its feet at the apex: a wall no taller
    // than that is one she jumps into the middle of. Whether a taller one
    // holds her is measured on the built hall (`check:reptile-house`'s hop).
    if (REPTILE_ENCLOSURE_WALL_HEIGHT <= JUMP_APEX_HEIGHT) {
      throw new Error(
        `Reptile House: the open enclosures' ${REPTILE_ENCLOSURE_WALL_HEIGHT} m walls are no taller than a jump's apex ` +
          `(${JUMP_APEX_HEIGHT.toFixed(2)} m) — a child could jump in.`,
      );
    }

    // ---------------------------------------------------------- the hall
    this.hallRoot.name = 'the-reptile-house-inside';
    this.hallRoot.position.set(REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_FLOOR_Y, REPTILE_HOUSE_ORIGIN_Z);
    this.hallRoot.visible = false;
    this.hallRoot.add(new ReptileLighting(0, 0).group);
    buildHallShell(this.hallRoot, physics);
    const atlas = new SignAtlas();
    this.hearts = new SpritePuffs(this.hallRoot, 12);
    this.hallRoot.add(this.bubble.sprite);
    const adults = new SnakeSegmentPool(this.hallRoot, 260, 'reptile-adults');
    const babies = new SnakeSegmentPool(this.hallRoot, 200, 'reptile-babies');
    adults.holdWithin(HALL_SNAKES_BOUND);
    babies.holdWithin(HALL_SNAKES_BOUND);
    this.hallContext = {
      root: this.hallRoot,
      atlas,
      adults,
      babies,
      rng: this.rng,
      say: (item: string, text: string, at: LocalPoint, y: number) => this.say(item, text, at, y),
      hearts: (at: LocalPoint, y: number) => this.hearts.puff(at.x, y, at.z, this.rng),
      greet: (id: string, by?: Actor) => this.onGreet(id, by),
      findBaby: (baby, words, by) => this.onBabyFound(baby, words, by),
      finders: () => this.finders(),
      openShop: (shopId: string, by?: Actor) => this.controls.openShop(shopId, by),
      // Asked each time: `Game` fills the controls in after the park is made.
      shopsForEach: () => this.controls.openShop.length > 1,
      // Hat and all — `topHeight` is what the name label clears, so the
      // Noodle-o-meter answers differently in a tall hat (the spec's "she
      // tries them all"); `model.height` is the bare rig and never moves.
      playerHeight: (by?: Actor) => (by?.player ?? this.player)?.topHeight ?? 0,
    };
    // The snake pools are animals, every one of them — a body is never an
    // obstacle to seeing an animal.
    this.seeThrough = [...adults.meshes, ...babies.meshes];
    this.exhibitCamera = new ExhibitCamera({ hall: this.hallRoot, physics, camera: deps.camera, seeThrough: this.seeThrough, room: REPTILE_HALL_ROOM });
    this.babyCloseup = new BabyCloseup(this.exhibitCamera);
    // The floor, now, if its chunk is already here — in the order it was
    // always built, before the outside; otherwise on the way in.
    this.furnishIfLoaded();

    // ------------------------------------------------------- the outside
    this.exterior = createReptileHouseExterior();
    this.forecourtRoot.name = 'the-reptile-house-forecourt';
    this.forecourtRoot.position.set(REPTILE_FORECOURT_ORIGIN_X, REPTILE_HOUSE_FLOOR_Y, REPTILE_FORECOURT_ORIGIN_Z);
    this.forecourtRoot.visible = false;
    const plot = deps.plot;
    if (plot) {
      // The park's plot: the facade faces its doormat, as the hotel's does.
      this.frame = { x: plot.x, z: plot.z, yaw: Math.atan2(plot.entranceX - plot.x, plot.entranceZ - plot.z) };
      if (!deps.anchorPlots) throw new Error('ReptileHouse: a park plot needs the park\'s AnchorPlots to stand in');
      // The plot's own origin is the ground under the building, leant to the
      // local up; `standInPlot` carries the world transform back through it,
      // so the plinth stands on the sphere rather than at world y 0 (the
      // hotel's 13 Sep "floating in space" fix, Hotel.ts).
      const group = deps.anchorPlots.getGroup('reptileHouse');
      this.parkRoot.name = 'the-reptile-house-outside';
      this.exterior.root.rotation.y = this.frame.yaw;
      this.parkRoot.add(this.exterior.root);
      // Big enough for Jim's 13 cm rule (`geo/warp.ts`): its long faces cut so
      // the warp has vertices to bend, then stood last, once assembled — standing
      // it warps it onto the planet.
      segmentAlongGround(this.parkRoot);
      standInPlot(group, this.parkRoot, plot.x, plot.z, 0, 0);
      group.add(this.parkRoot);
      deps.anchorPlots.setPlaceholderVisible('reptileHouse', false);
    } else {
      this.frame = { x: REPTILE_FORECOURT_ORIGIN_X, z: REPTILE_FORECOURT_ORIGIN_Z, yaw: 0 };
      buildForecourt(this.forecourtRoot, physics, REPTILE_FORECOURT_ORIGIN_X, REPTILE_FORECOURT_ORIGIN_Z, this.frame);
      this.forecourtRoot.add(this.exterior.root);
    }
    // `REPTILE_LIPS_REACH` is what the park's doormat is placed from, so hold
    // it to the mesh: nothing solid round the mouth may reach past it.
    const lowDiscs = reptileHouseLowDiscs(REPTILE_JAMB_STRIP);
    const lipsReach = reptileHouseLipsReach();
    const mouthReach = Math.max(
      lipsReach,
      ...lowDiscs.filter((disc) => disc.z > 0 && Math.abs(disc.x) < REPTILE_JAMB_STRIP + 2).map((disc) => disc.z + disc.radius),
    );
    if (REPTILE_FOOTPRINT_RADIUS < REPTILE_TAIL_REACH + REPTILE_TAIL_BASE_RADIUS) {
      throw new Error('ReptileHouse: REPTILE_FOOTPRINT_RADIUS does not cover the tail base — paths would pave under it');
    }
    if (mouthReach > REPTILE_LIPS_REACH) {
      throw new Error(`ReptileHouse: the mouth reaches ${mouthReach.toFixed(2)} m, past REPTILE_LIPS_REACH ${REPTILE_LIPS_REACH} — raise it in layout.ts`);
    }
    // **The building is solid as drawn** (#891): the plinth, the greenhouse
    // and its windows, the coil, Sunny's head with the mouth's bore through
    // it (the door), her tail and bell, and the sign — her own triangles, so
    // the bore stays open and the coil is somewhere a flier can land. All but
    // the tongue: it is the doormat, lying on the paving, and it wags.
    // (The tongue is found by holding rather than by being a child: stood whole
    // on the planet, it sits inside a holder, `geo/warp.ts`.)
    const tongue = this.exterior.tongue;
    this.shellSolid = physics.solid(
      this.exterior.root.children.filter((part) => part.getObjectById(tongue.id) === undefined),
      'mesh',
      'reptile house',
    );
    // **And solid inside** (11 Dec 2026). The greenhouse is one sheet of
    // triangles round a hollow the size of a room, floored by the plinth, and
    // nothing pushes a body out of a mesh it is inside. On the plinth's rim
    // under the coil her body did not fit, and the put-down rule (every
    // teleport, restored save and deep link) stood her at the nearest place it
    // did: 1.4 m away, through the sheet, on the plinth inside — 456 places
    // nobody can see or leave (check:solids clause 4, seed 5,
    // /spawn?pos=20.3,-6.94,51.5). Its hull fills it: the greenhouse is round,
    // so the hull is the drawn shape, and the door's bore stands clear of it.
    const greenhouse = this.exterior.root.getObjectByName('rh-house-wall') as Mesh | undefined;
    if (!greenhouse) throw new Error('ReptileHouse: no rh-house-wall to fill');
    greenhouse.geometry.computeBoundingBox();
    const reach = greenhouse.geometry.boundingBox!.clone().applyMatrix4(greenhouse.matrix);
    const greenhouseReach = Math.max(-reach.min.x, reach.max.x, -reach.min.z, reach.max.z);
    if (greenhouseReach >= REPTILE_BACK_WALL_ALONG) {
      throw new Error(`ReptileHouse: the greenhouse reaches ${greenhouseReach.toFixed(2)} m, into the door's bore (its back wall ${REPTILE_BACK_WALL_ALONG.toFixed(2)} m) — its filled hull would shut the door`);
    }
    this.greenhouseFill = physics.solid(greenhouse, 'hull', 'reptile house');
    atlas.applyTo(this.exterior.sign);
  }

  // --------------------------------------------------------------- state

  /** Inside the hall: the sky's lights go off and the hall lights itself. */
  get playerIsInside(): boolean {
    return this.inside;
  }

  /** Whether `player` is in the hall: either child. */
  isInside(player: Player): boolean {
    return this.occupancy.of(player)?.inside ?? false;
  }

  /** One of player one's changes of space is running (her iris). */
  get isChanging(): boolean {
    return this.spaces?.isChanging ?? false;
  }

  /** Player one: the exhibits' shots, the babies, the keeper's words and the tortoise are hers. */
  private get player(): Player | null {
    return this.occupancy.first?.player ?? null;
  }

  /** Player one is on the forecourt. */
  private get onForecourt(): boolean {
    return this.forecourt[0] ?? false;
  }

  /** Somebody is on the forecourt: it is drawn. */
  private anyOnForecourt(): boolean {
    const { forecourt } = this;
    for (let i = 0; i < forecourt.length; i += 1) if (forecourt[i]) return true;
    return false;
  }

  /** A child in the hall, player one before any other; null for an empty hall. */
  private readonly inHall: Actor[] = [];

  /** The children in the hall now, player one first (`HallContext.finders`). The one array, filled afresh each time it is asked. */
  private finders(): readonly Actor[] {
    const { inHall } = this;
    inHall.length = 0;
    const all = this.players?.all;
    if (all) for (let i = 0; i < all.length; i += 1) if (this.isInside(all[i]!.player)) inHall.push(all[i]!);
    return inHall;
  }

  private someoneInside(): Visitor | null {
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) if (visitors[i]!.inside) return visitors[i]!;
    return null;
  }

  /** Where `visitor` is, of the hall and the forecourt: each root is drawn while any child is in it. */
  private place(visitor: Visitor, inside: boolean, onForecourt: boolean): void {
    visitor.inside = inside;
    this.forecourt[visitor.index] = onForecourt;
    this.hallRoot.visible = this.occupancy.any;
    this.forecourtRoot.visible = this.anyOnForecourt();
  }

  /**
   * Where she stands outside the door: the park plot's doormat (the one the
   * paths are routed to), or the forecourt's without a plot. The one owner —
   * `/reptile-house-door`, the hall's exit and `check:deep-links` all ask it.
   */
  get doormat(): { readonly x: number; readonly z: number } {
    const plot = this.deps.plot;
    if (plot) return { x: plot.entranceX, z: plot.entranceZ };
    return facadeToWorld(this.frame, REPTILE_DOOR_BAND_OUTER + REPTILE_DOORMAT_STANDOFF, 0);
  }

  /** Where the exterior stands and faces — for the checks and the door band. */
  get facade(): FacadeFrame {
    return this.frame;
  }

  /** True once the hall's floor has been built (`hall.ts`). */
  get furnished(): boolean {
    return this.hall !== null;
  }

  /** The frame round the way out: there once the hall is furnished. */
  get exitDoorFrame(): PlacedDoorFrame {
    if (!this.exitFrame) throw new Error('ReptileHouse.exitDoorFrame: the hall is not built — furnish() first');
    return this.exitFrame;
  }

  /**
   * Fetches the hall's floor and builds it, if nobody has. The door does this
   * behind its iris; anything else that wants the hall furnished (a check
   * driving a served build) can ask for it directly.
   */
  furnish(): Promise<void> {
    if (this.hall) return Promise.resolve();
    return HALL_PARTS.load().then(() => this.furnishIfLoaded());
  }

  /** Where the stall's keeper looks. */
  get keeperFaces(): readonly KeeperFace[] {
    return this.hall?.stall.keeperFaces ?? NOBODY;
  }

  /** The two shop stands — the stall's and the nursery's — for `World.shopStands()`. None until the hall is furnished. */
  get stands(): readonly ShopStand[] {
    return this.hall?.stall.stands ?? [];
  }

  get exhibitsGreeted(): number {
    return this.hall?.exhibits.exhibitsGreeted ?? 0;
  }

  get babiesFound(): number {
    return this.hall?.exhibits.babiesFound ?? 0;
  }

  /** Every exhibit's id, in table order — for `check:exhibit-camera`. */
  get exhibitIds(): readonly string[] {
    return this.hall?.exhibits.ids ?? [];
  }

  /** The animals an exhibit's shot frames — for `check:exhibit-camera`. */
  exhibitSubjects(id: string): readonly Object3D[] {
    return this.hall?.exhibits.subjectsOf(id) ?? [];
  }

  /** Every animal in an exhibit, for `check:exhibit-camera`. */
  exhibitCast(id: string): readonly Object3D[] {
    return this.hall?.exhibits.castOf(id) ?? [];
  }

  /** Every animal's hall-local spot with its exhibit, for the check. */
  animalSpots(): { id: string; x: number; z: number }[] {
    return this.hall?.exhibits.animalSpots() ?? [];
  }

  /** Every solid the hall made from its drawings, by name — so a check can take one out and go red. */
  get solids(): ReptileProps['solids'] {
    return this.hall?.props.solids ?? [];
  }

  /** The hall's bubble and the door's, for `World` to register with the park's `LabelManager`. */
  get screenLabels(): readonly ManagedLabel[] {
    return [this.bubble, this.doorBubble];
  }

  /** The last line a bubble was asked to say — for the checks, which cannot read a sprite. */
  get lastBubble(): string {
    return this.lastSaid;
  }

  /** The park's list of players (`players/ParkPlayers.ts`): the exhibits, the babies and the tortoise are for whichever child asks. */
  attachPlayers(players: ParkPlayers): void {
    this.players = players;
  }
  private players: ParkPlayers | null = null;
  /** Another child's own close-up of an exhibit, through her own camera: made the first time she says hello to one. */
  private readonly shots = new PerPlayer<{ readonly actor: Actor; camera: ExhibitCamera | null; letGo: (() => void) | null; baby: BabyCloseup | null }>((actor) => ({ actor, camera: null, letGo: null, baby: null }));

  /** Another child's own shot of the hall, through her own camera: made the first time something is shown her. */
  private shotOf(other: Actor): { camera: ExhibitCamera | null; baby: BabyCloseup | null } {
    const shot = this.shots.of(other);
    if (other.camera) shot.camera ??= new ExhibitCamera({ hall: this.hallRoot, physics: this.physics, camera: other.camera, seeThrough: this.seeThrough, room: REPTILE_HALL_ROOM });
    return shot;
  }

  /** The close-up of a baby `player` found is up in her own picture, and has her: whichever child she is. */
  closeupOf(player: Player): boolean {
    return this.closeupFor(player)?.active ?? false;
  }

  /** A press of hers, anywhere: her own close-up goes home. */
  skipCloseup(player: Player): void {
    this.closeupFor(player)?.skip();
  }

  private closeupFor(player: Player): BabyCloseup | null {
    if (player === this.player) return this.babyCloseup;
    const actor = this.players?.of(player);
    return (actor && this.shots.peek(actor)?.baby) ?? null;
  }

  /** `player` is the child on the tortoise's shell. */
  onTortoiseOf(player: Player): boolean {
    return this.hall?.ride.ridingOf(player) ?? false;
  }
  /** Player one's half kept her own picture while a shot of hers runs with two playing (never one picture of both, which the shot would take from the other child). */
  private firstLetsGo: (() => void) | null = null;

  /** A child who is not player one, with her own controls: the doors open for her too, and the exhibits, the babies and the tortoise are as much hers. The stall's shop is still player one's panel. */
  attachVisitor(player: Player, controls: SpaceTransitionControls): void {
    this.occupancy.add(player, controls);
  }

  attachPlayer(player: Player): void {
    this.occupancy.setFirst(player, this.controls);
    this.hall?.ride.attachPlayer(player);
    this.babyCloseup.attach(player, this.companions);
  }

  /** Her pets' line (`Parade.group`): a baby's close-up fades them with her. */
  attachCompanions(group: Object3D): void {
    this.companions = group;
    this.babyCloseup.attach(this.player, group);
  }

  /** Her dissolve, for the cover's warm-up into the hall (`game/render/warmPasses.ts`); only in here, under its lights. */
  herFadeVariant(): WarmVariant | null {
    return this.playerIsInside ? this.babyCloseup.herFadeVariant() : null;
  }

  /** On the tortoise's shell, mid-lap — for the checks and `Game`'s tap handler. */
  get playerOnTortoise(): boolean {
    return this.hall?.ride.playerRiding ?? false;
  }

  /** The tortoise back in its bay, solid — for the check. True before the hall is furnished: it has not left it. */
  get tortoiseParked(): boolean {
    return this.hall?.ride.parked ?? true;
  }

  /** A tap anywhere while she is on the tortoise: off it, walking. With `player` named, only if the shell is hers. */
  dismountTortoise(player?: Player): void {
    if (player && !this.onTortoiseOf(player)) return;
    this.hall?.ride.dismount();
  }

  /**
   * Adopt a player restored into the hall or onto the forecourt — being there
   * is a position plus the root switched on and the bounds bound, none of
   * which a constructor can do. A no-op for a park spawn.
   */
  adoptRestoredPlayer(): void {
    const visitor = this.occupancy.first;
    if (!visitor) return;
    const { player } = visitor;
    const space = spaceAt(player.position.x, player.position.z);
    // Each place clears the other: the flags are what `interactZones` keys
    // on, and a probe adopted into the hall and then onto the forecourt (as
    // `check:tap-spacing` does) must get the forecourt's two zones, not the
    // hall's twenty a second time.
    if (space === SPACE_REPTILE_HOUSE) {
      // `main.ts` loads the hall's chunk before the game is built for a save
      // that restores in here (`interiorsToPreload`), so it is furnished by
      // now. If it is not — that load failed, or timed out — she is **never**
      // put in the hall to have its floor built round her: a prop's collider
      // registered on top of her is a box she can never leave. On the first
      // frame (`update`) she is put on the doormat and taken in through the
      // door, behind its iris, to the spot she saved at, once the floor is
      // built. Not here: `Game` puts her back on her saved spot after every
      // adoption, so a move made now would be undone.
      if (!this.hall) {
        console.error('Land of Good Places: restored into the Reptile House hall before its floor was loaded — see interiorsToPreload in world/interiors.ts. She waits at the door.');
        this.restoreInto = {
          x: player.position.x - REPTILE_HOUSE_ORIGIN_X,
          z: player.position.z - REPTILE_HOUSE_ORIGIN_Z,
          facing: (player.facing * 180) / Math.PI,
        };
        return;
      }
      this.place(visitor, true, false);
      visitor.spaces.holdOff();
      this.warmExhibitCamera();
    } else if (space === SPACE_REPTILE_FORECOURT) {
      this.place(visitor, false, true);
      visitor.spaces.holdOff();
    }
  }

  // --------------------------------------------------------------- doors

  /**
   * `/reptile-house`, and `/reptile-house?at=x,z&facing=deg`: straight into
   * the hall — **from anywhere, the hall included.** A save written inside
   * the hall restores her there (`adoptRestoredPlayer`) before the link
   * runs, and a link that then refused because she was "already inside" left
   * her wherever the save had put her, with a console error, on every
   * returning profile (the art review's run, 2 October 2026). Already in,
   * the change of space is a teleport to the asked-for spot, or back to the
   * arrival for the plain link — the hotel's lobby link's shape.
   */
  requestEnter(at?: { readonly x: number; readonly z: number; readonly facing?: number }): boolean {
    const visitor = this.occupancy.first;
    if (!visitor || visitor.player.riding || visitor.spaces.isChanging) return false;
    this.changeToHall(visitor, () => this.enterHall(visitor, at));
    return true;
  }

  /**
   * `/tortoise-ride`: into the hall at the ride's stand spot and straight
   * onto the tortoise — boarded inside the iris, after the teleport, since
   * `requestEnter` returns before the change of space has happened.
   */
  requestTortoiseRide(): boolean {
    const visitor = this.occupancy.first;
    if (!visitor || visitor.player.riding || visitor.spaces.isChanging) return false;
    this.changeToHall(visitor, () => {
      this.enterHall(visitor, TORTOISE_RIDE_STAND);
      this.hall?.ride.requestBoard();
    });
    return true;
  }

  /** `/reptile-house-door`: outside, on the doormat, facing the door. */
  requestEnterDoor(): boolean {
    const visitor = this.occupancy.first;
    if (!visitor || visitor.player.riding || visitor.spaces.isChanging) return false;
    visitor.spaces.changeTo(() => this.standAtDoor(visitor));
    return true;
  }

  /** The front door's band and the hall's exit, for the tap-spacing check and the invariants. */
  doorBands(): PortalBand[] {
    return [this.entryBand(), reptileExitBand()];
  }

  /** What `by` can press: the hall's, if she is in it; the way in and Sunny's tail from outside. Player one where nobody is named. */
  interactZones(by?: Actor): InteractZone[] {
    const inside = by ? this.isInside(by.player) : this.playerIsInside;
    if (inside) return this.hall ? [...this.hall.exhibits.zones(), ...this.hall.stall.zones(), ...this.hall.ride.zones()] : [];
    const onForecourt = by ? (this.forecourt[by.index] ?? false) : this.onForecourt;
    if (onForecourt || this.deps.plot) return [this.exteriorEntranceZone(), this.tailZone()];
    return [];
  }

  /** Each other child's own close-up, a frame on; and each child's half kept her own while a shot of hers runs. */
  private updateShots(dt: number): void {
    const players = this.players;
    if (!players?.shared) return;
    const first = players.first;
    const busy = this.exhibitCamera.active || this.babyCloseup.active;
    if (busy && !this.firstLetsGo && first.screen && first.camera) this.firstLetsGo = first.screen.claimCamera({ camera: first.camera.camera });
    else if (!busy && this.firstLetsGo) {
      this.firstLetsGo();
      this.firstLetsGo = null;
    }
    for (const actor of players.all) {
      if (actor.index === 0) continue;
      const shot = this.shots.peek(actor);
      const { camera: lens, controls } = actor;
      if (!shot?.camera || !lens || !controls) continue;
      const inside = this.isInside(actor.player);
      if (!inside && shot.camera.active) shot.camera.cancel();
      shot.camera.update(dt, controls, actor.player, inside, shot.baby?.active ? 0 : this.bubbleFor);
      const baby = shot.baby;
      if (baby) {
        const wasClose = baby.baby;
        if (!inside) baby.end();
        else baby.update(dt);
        if (wasClose && !baby.active) this.heartsOver(wasClose);
        if (baby.active && this.hall) this.hall.exhibits.posing = true;
      }
      const claim = shot.camera.apply(lens);
      if (claim) lens.setFocusOverride(claim);
      else if (shot.letGo) lens.clearFocusOverride();
      if (shot.camera.active && !shot.letGo && actor.screen) shot.letGo = actor.screen.claimCamera({ camera: lens.camera });
      else if (!shot.camera.active && shot.letGo) {
        shot.letGo();
        shot.letGo = null;
      }
    }
  }

  update(context: FrameContext): void {
    const { dt, elapsed } = context;
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) visitors[i]!.spaces.update(dt);
    const first = this.occupancy.first;
    const player = first?.player ?? null;

    // The hall is alive for anyone in it: its creatures mind player one while she is in, else the child who is.
    const someone = first?.inside ? first : this.someoneInside();
    if (someone) {
      const near = someone.player.position;
      const local: LocalPoint | null = { x: near.x - REPTILE_HOUSE_ORIGIN_X, z: near.z - REPTILE_HOUSE_ORIGIN_Z };
      const hall = this.hall;
      if (hall) hall.exhibits.update(dt, elapsed, local);
      const closeup = this.babyCloseup;
      // An exhibit's shot is player one's camera.
      if (player && first?.inside) this.exhibitCamera.update(dt, context.input, player, true, closeup.active ? 0 : this.bubbleFor);
      const wasClose = closeup.baby;
      closeup.update(dt);
      // Hearts over it from the park's own distance: as big as the baby is, they would hide it close up.
      if (wasClose && !closeup.active) this.heartsOver(wasClose);
      if (hall) hall.exhibits.posing = closeup.active;
      if (hall) {
        hall.stall.update(dt, elapsed);
        hall.ride.update(dt, elapsed, context.input);
      }
      this.hearts.update(dt);
    }
    // Whether or not anybody is left in the hall: a shot of a child who has gone is brought home and let go.
    this.updateShots(dt);
    if (this.bubbleFor > 0) {
      this.bubbleFor -= dt;
      if (this.bubbleFor <= 0) this.bubble.setText(null);
      else this.bubble.updateScreenSize(this.deps.camera);
    }
    // Outside, after a door that could not open.
    if (this.doorBubbleFor > 0) {
      this.doorBubbleFor -= dt;
      if (this.doorBubbleFor <= 0) this.doorBubble.setText(null);
      else this.doorBubble.updateScreenSize(this.deps.camera);
    }

    // Sunny, out in the park (or on the forecourt): only while she is drawn —
    // the head's sway and the tongue's wag are functions of the clock and the
    // tickle, so the first frame back is already right.
    if ((this.deps.plot || this.anyOnForecourt()) && isDrawn(this.exterior.root)) {
      this.exterior.setNight(this.deps.nightFactor());
      // The head is the door now, so it only ever tilts a few hundredths of
      // a radian — the lips stay on the jambs' colliders — and the tongue,
      // which is the doormat, wags at its root rather than vanishing.
      if (this.tickle > 0) {
        this.tickle = Math.max(0, this.tickle - dt);
        const t = this.tickle / 2;
        this.exterior.head.rotation.z = Math.sin(t * Math.PI * 3) * 0.03;
        this.exterior.tongue.rotation.y = Math.sin(t * Math.PI * 6) * 0.1;
        this.exterior.setFace(t > 0.3 ? 'happy' : 'neutral');
      } else {
        this.exterior.head.rotation.z = Math.sin(elapsed * 0.4) * 0.008;
        this.exterior.tongue.rotation.y = 0;
      }
    }

    if (!first) return;
    // A save that restored her in the hall before its floor was here: in
    // through the door now, behind its iris, which holds until it is built.
    const restore = this.restoreInto;
    if (restore && !first.spaces.isChanging) {
      this.restoreInto = null;
      // Out of the empty hall at once, onto the doormat — where she stays,
      // told why, if the floor cannot be fetched (`refuseDoor`).
      this.standAtDoor(first);
      this.controls.snapCamera();
      this.changeToHall(first, () => this.enterHall(first, restore));
    }
    for (let i = 0; i < visitors.length; i += 1) {
      const visitor = visitors[i]!;
      const her = visitor.player;
      // **Fetch the hall's chunk on approach** — only fetch, not build, so
      // walking up costs nothing; the door then builds it behind its iris
      // without waiting on the network. Entering is still what furnishes it.
      if (!this.hall && !visitor.inside && Math.hypot(her.position.x - this.frame.x, her.position.z - this.frame.z) < REPTILE_PREFETCH_RADIUS) {
        REPTILE_HALL.load().catch(() => {
          // The door asks again, and says so if it still cannot.
        });
      }
      // A second child standing in the hall without having come through its door (put down beside player one): it is where she is.
      if (visitor.index > 0 && !visitor.inside && !visitor.spaces.isChanging && this.hall && spaceAt(her.position.x, her.position.z) === SPACE_REPTILE_HOUSE) {
        this.place(visitor, true, false);
        visitor.spaces.holdOff();
      }
      if (!visitor.spaces.isChanging && !her.riding) this.checkDoorways(visitor);

      // Nobody falls out of the world: a slipped trigger lands her back at the arrival.
      if (visitor.inside && !visitor.spaces.isChanging && her.position.y < -2) { // flat-ok: two metres under the hall floor; the reptile house is its own flat space at x 600, floor y 0, off the sphere
        her.teleportTo(REPTILE_HOUSE_ORIGIN_X + REPTILE_ARRIVAL_X, REPTILE_HOUSE_FLOOR_Y, REPTILE_HOUSE_ORIGIN_Z + REPTILE_ARRIVAL_Z, Math.PI);
        visitor.controls.snapCamera();
      }
    }
  }

  dispose(): void {
    this.bubble.setText(null);
    this.hushDoor();
  }

  // ------------------------------------------------------------ private

  private checkDoorways(visitor: Visitor): void {
    const { player, spaces } = visitor;
    // The path she took this frame, stride by stride on a dash — see
    // `tapSpacing.ts`'s `bandWalkedThrough`.
    if (!visitor.inside) {
      // The cooldown guards the band that just fired: she is put down on the
      // doormat a stride outside the entry band, and must not be pulled
      // straight back in. Inside, the arrival is 1.6 m from the exit band, so
      // the exit is checked from the first frame — a child who arrives and
      // immediately pushes down used to walk off the plate and be popped back
      // to the arrival (the solidity review, 2 October 2026).
      if (spaces.settling) return;
      const band = this.entryBand();
      // **A door that could not open stays shut until she has stepped away
      // from it.** Its floor failed to load (`refuseDoor`): firing again every
      // time the cooldown ran out, while she stood in the mouth or pushed into
      // it, closed and opened the iris about once a second — a flashing
      // screen, QA on #749. One clear try per approach.
      if (visitor.doorRefused) {
        if (Math.hypot(player.position.x - band.centreX, player.position.z - band.centreZ) > band.halfAlong + DOOR_STEP_AWAY) {
          visitor.doorRefused = false;
        }
        return;
      }
      if (bandWalkedThrough(band, player)) {
        this.changeToHall(visitor, () => this.enterHall(visitor), 'door');
      }
      return;
    }
    if (bandWalkedThrough(reptileExitBand(), player)) {
      spaces.throughDoor(() => this.leaveHall(visitor));
    }
  }

  private enterHall(visitor: Visitor, at?: { readonly x: number; readonly z: number; readonly facing?: number }): void {
    const { player } = visitor;
    this.place(visitor, true, false);
    const x = at ? at.x : REPTILE_ARRIVAL_X;
    const z = at ? at.z : REPTILE_ARRIVAL_Z;
    const facing = ((at?.facing ?? REPTILE_ARRIVAL_FACING) * Math.PI) / 180;
    player.teleportTo(REPTILE_HOUSE_ORIGIN_X + x, REPTILE_HOUSE_FLOOR_Y, REPTILE_HOUSE_ORIGIN_Z + z, facing);
    this.warmExhibitCamera();
  }

  /**
   * **The Reptile House's open area**, for the put-down rule
   * (`world/dismount.ts`): in the hall, where she arrives through the door; on
   * the forecourt, the doormat. World metres.
   */
  openArea(space: SpaceId): OpenAreaPoint[] {
    if (space === SPACE_REPTILE_HOUSE) {
      return [{ x: REPTILE_HOUSE_ORIGIN_X + REPTILE_ARRIVAL_X, z: REPTILE_HOUSE_ORIGIN_Z + REPTILE_ARRIVAL_Z }];
    }
    return [this.doormat];
  }

  /**
   * **She has been taken somewhere else, by something that is not this
   * building's own door**, from the hall or the forecourt. The building stops
   * being where she is, as walking out would leave it: both rooms hidden, the
   * exhibit shot and the keeper's words stopped. No teleport and no play
   * bounds; the space she was taken to owns both. `check:exits` moves her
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
    if (!visitor.inside && !this.forecourt[visitor.index]) return;
    this.place(visitor, false, false);
    if (visitor.index === 0) this.endHerVisit();
    this.hushDoor();
  }

  /** What is player one's in the hall stops with her leaving it: an exhibit's shot, a baby's close-up, the words said to her. */
  private endHerVisit(): void {
    this.exhibitCamera.cancel();
    this.babyCloseup.end();
    this.bubble.setText(null);
  }

  /**
   * **Player one out through the door**, under the name this had when the
   * building kept one player: `check:undrawn-still` and `check:umbrella-arm`
   * call it by name, and `scripts/` is not typechecked. Nothing in the game
   * calls it: a door takes out the child who walked through it ({@link leaveHall}).
   */
  leaveToOutside(): void {
    const first = this.occupancy.first;
    if (first) this.leaveHall(first);
  }

  /**
   * Player one's own changes of space, and whether she is in the hall, under
   * the names they had as fields: `check:deep-links` waits on
   * `spaces.isChanging` in the page, and `scripts/physics/movers.mts` sets
   * `inside` to read the hall's zones.
   */
  private get spaces(): SpaceManager | undefined {
    return this.occupancy.first?.spaces;
  }
  private get inside(): boolean {
    return this.occupancy.first?.inside ?? false;
  }
  private set inside(inside: boolean) {
    const first = this.occupancy.first;
    if (first) first.inside = inside;
  }

  /** Out through the door: into the park at the plot's doormat ({@link wayOut}), or onto the forecourt. */
  private leaveHall(visitor: Visitor): void {
    visitor.inside = false;
    if (visitor.index === 0) this.endHerVisit();
    // Still drawn for a child who is still in it.
    this.hallRoot.visible = this.occupancy.any;
    const out = this.wayOut();
    if (out) {
      visitor.player.teleportTo(out.x, out.y, out.z, out.facing);
      return;
    }
    this.standAtDoor(visitor, this.frame.yaw);
  }

  /**
   * **Where the door puts her on the way out into the park** — the plot's
   * doormat, facing away from the door — or `null` on a park with no plot for
   * the house, whose door opens onto its forecourt instead. The one owner: the
   * door's own exit ({@link leaveToOutside}) and the park map's "you are here"
   * from the hall (#789) both read it.
   */
  wayOut(): WayOut | null {
    // No plot, no door into the park: its doormat (below) is then on the
    // forecourt, a space of its own, which is not a way out of anything.
    if (!this.deps.plot) return null;
    const mat = this.doormat;
    return { x: mat.x, y: this.outsideGround(mat.x, mat.z), z: mat.z, facing: this.frame.yaw };
  }

  /**
   * **Out through the door into the park now, from anywhere in the hall** —
   * the park map's pick from inside (#789). The door's own change of space and
   * its own midpoint ({@link leaveToOutside}); `then` runs once the iris has
   * opened on her outside — the iris's own `opened`. False with no plot: the
   * door then opens onto the forecourt, which is not the park.
   */
  leaveNow(then: () => void, player?: Player): boolean {
    const visitor = player ? this.occupancy.of(player) : this.occupancy.first;
    if (!visitor || visitor.player.riding || !visitor.inside || visitor.spaces.isChanging || !this.wayOut()) return false;
    visitor.spaces.changeTo(() => this.leaveHall(visitor), undefined, then);
    return true;
  }

  /** On the doormat outside the door — the park plot's, or the forecourt's — facing the door. */
  private standAtDoor(visitor: Visitor, facing = this.frame.yaw + Math.PI): void {
    const { player } = visitor;
    visitor.inside = false;
    // Still drawn for a child who is still in it.
    this.hallRoot.visible = this.occupancy.any;
    const mat = this.doormat;
    if (this.deps.plot) {
      player.teleportTo(mat.x, this.outsideGround(mat.x, mat.z), mat.z, facing);
      return;
    }
    this.forecourt[visitor.index] = true;
    this.forecourtRoot.visible = true;
    player.teleportTo(mat.x, REPTILE_HOUSE_FLOOR_Y, mat.z, facing);
  }

  /** Every exhibit's shot, solved in the background from its stand spot (`ExhibitCamera.warm`). */
  private warmExhibitCamera(): void {
    this.babyCloseup.warm();
    const hiding = this.hall?.exhibits.stillHiding() ?? [];
    this.exhibitCamera.warm([
      // The foyer's, a few steps from the door, before any.
      ...this.babyCloseup.warmEntries([...hiding].reverse()),
      ...EXHIBIT_PLACEMENTS.map((placement) => ({
        id: placement.id,
        subjects: () => this.exhibitSubjects(placement.id),
        cast: () => this.exhibitCast(placement.id),
        at: new Vector3(REPTILE_HOUSE_ORIGIN_X + placement.stand.x, REPTILE_HOUSE_FLOOR_Y, REPTILE_HOUSE_ORIGIN_Z + placement.stand.z),
        facing: (placement.stand.facing * Math.PI) / 180,
      })),
    ]);
  }

  /**
   * The ground outside the door at `(x, z)`, asked of the physics world when
   * she is put there: in the park, whatever is drawn under the doormat (the
   * paving, the ground); on the forecourt, its lawn.
   */
  private outsideGround(x: number, z: number): number {
    if (!this.deps.plot) return REPTILE_HOUSE_FLOOR_Y;
    return groundUnder(this.physics, x, z, terrainHeight(x, z) + DOORMAT_LOOK);
  }

  /** Where the outside's zones are labelled from: the ground in the park, the lawn on the forecourt. Asked before anything is solid, so never of the physics world. */
  private outsideLevel(x: number, z: number): number {
    return this.deps.plot ? terrainHeight(x, z) : REPTILE_HOUSE_FLOOR_Y;
  }

  /** The front door's band, on the floor outside it: the one owner, for the door, the entrance zone and the checks. */
  private entryBand(): PortalBand {
    return reptileEntryBand(this.frame, (x, z) => this.outsideLevel(x, z));
  }

  /**
   * The building from outside, before she has walked in: one zone covering
   * the whole footprint, no actions (walking through the doorway is what
   * enters, via {@link checkDoorways}), stand spot the band's own centre —
   * `Hotel.exteriorEntranceZone`'s shape and reasoning.
   */
  private exteriorEntranceZone(): InteractZone {
    const band = this.entryBand();
    // The tail's own "Tickle tail!" zone stands at `REPTILE_TAIL_REACH`, so the
    // pick area stops a finger short of it (the tap-spacing rule) — in the
    // park as on the forecourt. Reaching out to the doormat as the hotel's
    // does put the tail inside it (seed 5 restart 4: 'reptile-entrance' and
    // 'reptile-tail' 0.00 m apart); the doormat is walked onto, not tapped.
    const pickRadius = REPTILE_SHELL_RADIUS + 0.6;
    return {
      id: ENTRANCE_ZONE,
      label: 'Reptile House',
      x: this.frame.x,
      y: this.outsideLevel(this.frame.x, this.frame.z),
      z: this.frame.z,
      pickRadius,
      standX: band.centreX,
      standZ: band.centreZ,
      // Nothing is pressed: a tap on it walks whoever tapped to the door.
      everyone: true,
    };
  }

  /** "Tickle tail!" at the signpost: Sunny's head tilts, her eyes go happy and her tongue wags. */
  private tailZone(): InteractZone {
    const base = reptileTailBase(this.frame);
    const stand = facadeToWorld(this.frame, REPTILE_DOOR_BAND_OUTER + REPTILE_DOORMAT_STANDOFF, 2.6);
    return pressZone(
      {
        id: 'reptile-tail',
        label: "Sunny's tail",
        x: base.x,
        y: this.outsideLevel(base.x, base.z) + 1,
        z: base.z,
        pickRadius: 2.2,
        standX: stand.x,
        standZ: stand.z,
        verb: 'Tickle tail',
        highlight: highlightObject(this.exterior.tail),
        // Sunny is tickled by whoever is at her tail.
        everyone: true,
      },
      () => {
        this.tickle = 2;
      },
      'snake',
      'Tickle tail!',
      // Sunny's tail, the one she tickles (`ui/thingIcon.ts`).
      () => livePicture('reptile:tail', this.exterior.tail),
    );
  }

  private say(item: string, text: string, at: LocalPoint, y: number): void {
    this.hushDoor();
    this.lastSaid = text;
    this.bubble.identity.item = item;
    this.bubble.anchorAt(at.x, y, at.z);
    this.bubble.setText(text);
    this.bubbleFor = 1.6 + text.length * 0.07;
  }

  /** Hearts over a baby whose close-up has gone home: from the park's own distance. */
  private heartsOver(baby: HiddenBaby): void {
    const over = wordsOver(baby, this.hallRoot);
    this.hearts.puff(over.x, over.y + 0.3, over.z, this.rng);
  }

  private onGreet(id: string, by?: Actor): void {
    const other = by && by.index > 0 ? by : null;
    if (other) {
      // Her own close-up, through her own camera, in her own half.
      const shot = this.shotOf(other);
      if (shot.camera && this.isInside(other.player)) shot.camera.start(id, this.exhibitSubjects(id), this.exhibitCast(id), other.player);
    } else {
      const player = this.player;
      if (player && this.playerIsInside) this.exhibitCamera.start(id, this.exhibitSubjects(id), this.exhibitCast(id), player);
    }
    // The secret is the child's who said the fifteenth hello.
    if (this.exhibitsGreeted >= 15) discoverSecret('secret.metTheReptiles', by?.store);
  }

  private onBabyFound(baby: HiddenBaby, words: string, by?: Actor): void {
    const at = wordsOver(baby, this.hallRoot);
    this.say(baby.item, words, at, at.y);
    // The close-up is the camera of the child who found it, in her own picture; the other sees it come out from where she stands.
    const other = by && by.index > 0 ? by : null;
    if (!other) {
      if (this.playerIsInside && this.babyCloseup.start(baby)) this.bubbleFor = Math.max(this.bubbleFor, BABY_CLOSEUP_SECONDS);
    } else {
      const shot = this.shotOf(other);
      if (shot.camera) shot.baby ??= new BabyCloseup(shot.camera);
      // Her body and her pets' line as they are now: either may have been built again since her last find.
      shot.baby?.attach(other.player, other.parade?.group ?? null);
      if (shot.baby && this.isInside(other.player) && shot.baby.start(baby)) this.bubbleFor = Math.max(this.bubbleFor, BABY_CLOSEUP_SECONDS);
      else this.hearts.puff(at.x, at.y + 0.3, at.z, this.rng);
    }
    // All five in her own save: the secret is hers.
    if ((this.hall?.exhibits.foundBy(by) ?? 0) >= HIDDEN_BABY_COUNT) discoverSecret('secret.snakeSpotter', by?.store);
  }

  /** Builds the hall's floor if its chunk is here and nobody has yet. */
  private furnishIfLoaded(): void {
    const parts = HALL_PARTS.loaded;
    if (this.hall || !parts) return;
    const [module, frames, creatures, toys] = parts;
    this.hall = this.physics.ownedBy('reptile house', () => {
      this.exitFrame = standHallExitFrame(this.hallRoot, this.physics, frames);
      return module.furnishReptileHall(this.physics, this.controls, { ...this.hallContext, creatures, toys });
    });
    if (this.player) this.hall.ride.attachPlayer(this.player);
  }

  /** Into the hall, fetching and building its floor behind the iris first if it is not here yet. */
  private changeToHall(visitor: Visitor, midpoint: () => void, kind: SpaceChangeKind = 'iris'): void {
    const inside = (): void => {
      this.hushDoor();
      midpoint();
    };
    visitor.spaces.changeToFurnished(() => this.hall !== null, () => this.furnish(), inside, () => this.refuseDoor(visitor), kind);
  }

  /**
   * The hall's floor could not be fetched (offline before it was ever cached,
   * or a dropped connection): she is still outside, so say why over the door,
   * and keep the door from firing again under her until she has stepped away
   * from it (`checkDoorways`). The next approach tries again — `LazyPart`
   * fetches it afresh once its short back-off has passed.
   */
  private refuseDoor(visitor: Visitor): void {
    visitor.doorRefused = true;
    const door = facadeToWorld(this.frame, REPTILE_DOOR_BAND_OUTER + REPTILE_DOORMAT_STANDOFF, 0);
    const root = this.deps.plot ? this.parkRoot : this.forecourtRoot;
    if (this.doorBubble.sprite.parent !== root) root.add(this.doorBubble.sprite);
    this.lastSaid = DOOR_REFUSED_LINE;
    this.doorBubble.anchorAt(door.x - this.frame.x, reptileDoorLineHeight(), door.z - this.frame.z);
    this.doorBubble.setText(DOOR_REFUSED_LINE);
    this.doorBubbleFor = 1.6 + DOOR_REFUSED_LINE.length * 0.07;
  }

  /** The door's line is done with: she got in after all, or left the building's spaces. */
  private hushDoor(): void {
    this.doorBubbleFor = 0;
    this.doorBubble.setText(null);
  }
}

/** The hall's local point of a world position, for anything that asks from outside. */
export function reptileHouseLocal(position: Vector3): LocalPoint {
  return { x: position.x - REPTILE_HOUSE_ORIGIN_X, z: position.z - REPTILE_HOUSE_ORIGIN_Z };
}

import { Color, Fog, PerspectiveCamera, Raycaster, Vector2, Vector3, type Camera, type Scene, type WebGLRenderer } from 'three';
import { ShirtShot } from './world/shirtShot';
import { OverlayPause } from './core/overlayPause';
import { openDrawShirt } from './drawShirt/openDrawShirt';
import { playerLook } from './world/FacePaintStall';
import { foods } from './entities/food';
import { doorwayTapTarget } from './entities/doorwayTap';
import { DEG, lerp, smoothstep } from './core/mathUtils';
import { FrameStrides } from './entities/frameStrides';
import { TimeWarp } from './entities/timeWarp';
import { substepsFor } from './physics/Physics';
import { RideGlide } from './core/rideGlide';
import { Engine } from './core/Engine';
import { Loop, type LoopTick } from './core/Loop';
import { IsoCamera } from './core/IsoCamera';
import { Controls, InputSystem, PointerControls, type ControlOwner, type PlayerControls } from './core/input';
import type { ScreenPoint } from './core/input/PointerControls';
import { screens } from './core/input/Screens';
import { inOverBattlement } from './world/building/roofCrossing';
import { stopScreenLoop } from './core/input/screenLoop';
import { setHintDevice } from './ui/useKey';
import { GAMEPAD_ACTION_BINDINGS, type InteractFreeAction } from './core/input/actions';
import { isTouchDevice } from './core/device';
import {
  CAMERA_DISTANCE,
  CAMERA_PITCH_DEGREES,
  CAMERA_YAW_DEGREES,
  CAMERA_ZOOM_MAX,
  CAMERA_ZOOM_STEP,
  IRIS_CLOSE_SECONDS,
  PLAYER_RADIUS,
  VIEWMODEL_LAYER,
} from './core/constants';
import type { FrameContext, GameSystem } from './core/types';
import type { OpenStallView } from './world/StallView';
import { WEATHER_PART } from './world/weather/part';
import { FoliageFade, Sky, TreeClimbing, World, skyViewFor, type WorldOptions } from './world';
import { rainbowFlossAvailable } from './world/building/shops/catalogue';
import {
  ENTRANCE_ANGLE,
  ENTRANCE_GATE_X,
  ENTRANCE_GATE_Z,
  ENTRANCE_PLAYER_X,
  ENTRANCE_PLAYER_Z,
} from './world/entrance/layout';
import { arrivalOwnsTheSpawn } from './world/entrance/arrivalSpawn';
import { ARRIVAL_BEATS, arrivalShot, isArrivalBeat } from './world/entrance/ArrivalSequence';
import { Highlights } from './world/Highlights';
import { Selection } from './world/Selection';
import { liftPressClaim } from './world/lift/liftPress';
import { pickInteractZone, PRIMARY_ACTION, standYOf, type InteractZone } from './world/interact';
import { companionThings, PetPrompt } from './world/PetPrompt';
import { SnowPrompt } from './world/SnowPrompt';
import { InteractRouter, type InteractClaim } from './world/InteractRouter';
import type { InteriorControls } from './world/building';
import { GARDEN_FLOOR, LOBBY, OCEAN_FLOOR } from './world/hotel/layout';
import {
  HeldBalloons,
  Parade,
  Player,
  TapNavigator,
  WornFlower,
  WornHat,
  WornJetpack,
  WornKeychain,
} from './entities';
import type { NavGrid } from './world/NavGrid';
import { layHerLatticeNow, playerNavGrid } from './world/playerLattice';
import { RouteScheduler } from './world/routeScheduler';
import { CuteODex, Hud, LiftPanel, ScreenControls, TapBurst, WhatsNew } from './ui';
import { mouseLook } from './core/input/mouseLook';
import { DressUpScene, type DressingSpot } from './ui/DressUpScene';
import { StepOut } from './ui/StepOut';
import { FastForwardOverlay } from './ui/FastForward';
import type { PrizeParadeItem } from './ui/DexPrize';
import { parkInterests, type Interest } from './entities/parade/interests';
import { terrainHeight } from './world/terrain';
import { catalogueThing, compileQueuedIcons, iconWarmPending, queueIconWarm, queuePictureWarm, warmIcons } from './ui/thingIcon';
import { PetMenu } from './ui/PetMenu';
import { askWhich } from './ui/PictureChoice';
import { CAR_KINDS, type CarKind } from './minigames/ferrisWheel/carPlan';
import { FERRIS_TALK } from './minigames/ferrisWheel/exit';
import { BoothTalk, QUESTION } from './world/ferrisWheel/boothTalk';
import { CAR_NAMES, carPicture } from './minigames/ferrisWheel/carPictures';
import { ActionChips, chipThings } from './ui/ActionChips';
import { ParkMap, type ParkStand } from './ui/ParkMap';
import { RaceHud } from './ui/RaceHud';
import { TvSubtitles } from './ui/TvSubtitles';
import type { TvWatch } from './world/hotel/tv/SuiteTv';
import { WatchFade, watchShown, type WatchMove } from './world/hotel/tv/watchFade';
import { Transitions } from './ui/Transitions';
import { MiniGameHost } from './minigames';
import { createRideHud, type RideHud } from './minigames/ferrisWheel/hud';
import { Shopping } from './Shopping';
import { SaveSystem } from './SaveSystem';
import { gameStore, selfieTaken, type SelfieBeing, type ClothesChoice } from './state';
import { note, setProbe } from './core/blackBox';
import { inkPassOf, renderInked } from './core/inkPass';
import { shutIn } from './core/shutIn';
import { showProblem } from './ui/ProblemScreen';
import { PARK_SEED_ASKED } from './world/parkManifest';
import { shopItem } from './world/building/shops/catalogue';
import { KID_HEIGHT } from './art/models/kidHeight';
import { PET_KINDS } from './art/models/pets';
import { REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z } from './world/reptileHouse/layout';
import { CASTLE_FLOORS, CASTLE_ROOF } from './world/building/floors';
import { SHIRT_STALL } from './world/building/layout';
import { PetInvites, type InviteStage, type PetGuest } from './world/petInvite/invites';
import { makeSessionUnsavable, type SavedPlace } from './state/save';
import { libraryDenContains } from './world/library/layout';
import { SPACE_GARDEN, spaceAt } from './world/spaces';
import { KEEB_KERB_ACCENT, KEEB_KERB_ID, loadKeebKerb } from './minigames/keebKerb/api';
import { awardKeebKerbKeychain, KEEB_KERB_PRIZE_COPY, keebKerbProgress, reachKeebKerbLevel } from './world/arcade/keebKerbKeychain';
import { KEEB_KERB_PET } from './world/building/shops/keebKerbPet';
import { playSurpriseChime } from './ui/chime';
import type { PlanetariumPlace } from './world/planetarium/Planetarium';
import { ARCADE_KEEB_STAND } from './world/arcade/layout';
import type { PerfProbe } from './core/perfProbe';
import { perfRequested, perfTools } from './core/perfTools';
import { RevealHold, type ViewWarmup } from './core/viewWarmup';
import { ShaderWarmup } from './boot/shaderWarmup';
import { Arrivals } from './core/arrivals';
import { atOnce, runSlices, type Slices } from './core/slices';
import { stonesToCome } from './world/train/bridges';
import { CheckClock, checkClockRequested } from './core/checkClock';
import { lazyPartsFetching, watchLazyParts } from './world/LazyPart';
import { batchParkStatics, freezeParkStatics } from './world/parkStatics';
import { staticBatchRequested } from './world/staticBatch';
import type { PerfOverlay } from './ui/PerfOverlay';
import { localToWorld } from './world/spaceOrigins';
import { attractionOwnsTheScreen } from './core/attraction';
import { LazyBookReader } from './world/library/reader/LazyBookReader';
// **In the boot on purpose, though nothing here calls them.** Each is shared
// by two lazy chunks (the tortoise by the Reptile House hall and the book
// reader's pictures; the space friends by the ferris wheel's show and the
// reader), so left alone the bundler makes each a lazy chunk of its own that
// both import. A lazy chunk whose own import fails is lost for the session —
// the browser refuses that URL again and no fresh query can reach an import
// named inside another chunk (`world/lazyChunks.ts`). In the boot they are
// loaded before anything can be entered, so every lazy chunk imports only
// what is already here, and a retry under a fresh URL always recovers it.
// `check:boot-chunk` fails if a lazy chunk imports another lazy one.
// The ceilings (`world/ceilings.ts`) are the same case five ways: every room
// chunk — castle, hotel, library, reptile hall, arcade — adds one.
import './art/models/reptiles';
import './minigames/ferrisWheel/friends';
import './world/ceilings';
import { markBookRead } from './world/library/readBooks';
import type { LibraryBook } from './world/library/books';
import { BookGlance } from './world/library/bookGlance';
import { StoryCamera } from './world/library/storyCamera';
import { OwlLensFade } from './world/library/owlLensFade';
import { LIBRARY_PLAYER_SEATS } from './world/library/layout';
import { cullCrowdsFor } from './entities/npc/InstancedCrowd';
import type { ItemCull } from './world/itemCull';
import { ShadowJoin } from './world/shadowJoin';
import { chunkPart } from './world/lazyChunks';
import { chooseBridgeLevels } from './world/train/bridgeLod';
import { chooseFarScenery } from './world/farScenery';
import { playBoundsAt } from './world/spaceBounds';
import { noteNpcViewCamera } from './entities/npc/simLod';
import { buildingOccluder } from './world/buildingOccluder';
import type { AnchorId } from './world/anchors';
import { iconNameOr } from './core/icons';

/**
 * Milliseconds a held frame — a cover up over the park — may give the park's
 * warm-up (`Game.parkWarmup`). Nothing new is drawn on a held frame, so it can
 * be long; whole jobs only, as on the bus, so this decides how many are
 * started, not how long one takes.
 */
const HELD_WARMUP_BUDGET_MS = 30;

/**
 * How long the view takes to glide from the giant slide's last shot back to
 * her own camera, seconds ({@link Game.glideHome}): long enough to read as the
 * camera coming round to her, short enough that she is up by the time it has.
 */
const GLIDE_HOME_SECONDS = 1.2;

/**
 * How long the view takes to sweep in to her in her wardrobe, and back out to
 * her own camera when she is done, seconds ({@link Game.openWardrobe}). A touch
 * longer than {@link GLIDE_HOME_SECONDS}: it is the moment, not a way home.
 */
/** How fast a stick held right over slides the park past, in screen heights a second. */
const PEEK_SCREENS_PER_SECOND = 0.9;
const WARDROBE_SWEEP_SECONDS = 1.5;

/**
 * How far from her her own view may be looking, metres, for the sweep into her
 * wardrobe to start from it; further (the `/wardrobe` link has just stood her
 * there), it is put on her first. A walk in is well within it.
 */
const WARDROBE_SWEEP_FROM_REACH = 6;

/**
 * The park's buildings big enough to hide her, which fade out of her way like
 * the trees and the fountain statue (`world/buildingOccluder.ts`). The ferris
 * wheel, dodgems and water fight are open frames she is seen through already,
 * and the ball pit is low.
 */
const BUILDINGS_THAT_FADE: readonly AnchorId[] = ['hotel', 'building', 'library', 'reptileHouse', 'arcade', 'planetarium'];

/**
 * **The Skyride's close shot of her getting in and out**: about this much of
 * the park, half-width and half-height in metres round her, so she and the
 * car beside her are both in it — she is about half the frame's height
 * (`KID_HEIGHT` 2.12 m). Never further out than she had it already.
 */
const CRUISER_CLOSE_HALF_WIDTH = 3;
const CRUISER_CLOSE_HALF_HEIGHT = 2.2;
/** Of her climb into the car (`Coaster.boardingShot`), the share the park camera takes to come in close on her. */
const CRUISER_CLOSE_IN_BY = 0.6;
/** Seconds the view takes home from her eyes to the park camera, close on her, as she gets out. */
const CRUISER_OUT_OF_HER_EYES_SECONDS = 1.2;
/** Her model is not drawn while the moving view is this near her eyes, metres: it would be inside her head. */
const CRUISER_HIDE_HER_WITHIN = 0.9;
/** Under her parachute the haze is pushed all the way out from this high up, metres ({@link Game.aloft}). */
const PARACHUTE_HAZE_HEIGHT = 20;

/**
 * The hot air balloon's close shot as she gets in and out: half-width and
 * half-height round her, metres — her and the basket beside her.
 */
const BALLOON_CLOSE_HALF_WIDTH = 3.6;
const BALLOON_CLOSE_HALF_HEIGHT = 2.6;

/** Seconds a first-person ride's way in or out takes ({@link Game.sweepView}), as the Skyride's way out. */
const RIDE_SWEEP_SECONDS = 1.2;

/**
 * **A door's close shot** ({@link Game.throughDoor}). Seconds from the door
 * taking her to the cut, as the camera comes in close and she walks on into
 * the doorway; the iris closes over the last `IRIS_CLOSE_SECONDS` of it.
 */
const DOOR_IN_SECONDS = 0.7;
/** Seconds the camera takes back out to her own framing the far side, from the iris starting to open. */
const DOOR_OUT_SECONDS = 0.75;
/** How far she walks in from a doorway the far side, metres — into the room, or out onto the path. */
const DOOR_WALK_IN_FROM = 1.8;
/** About this much of the world round her in the close shot, half-width and half-height, metres: her (`KID_HEIGHT` 2.12 m) and the doorway. */
const DOOR_CLOSE_HALF_WIDTH = 3.4;
const DOOR_CLOSE_HALF_HEIGHT = 2.5;
/**
 * The close shot's tilt and stand-back: lower and nearer than the rig's 38°
 * and 90 m, so the camera comes down to her rather than only zooming — on the
 * rig's own bearing, so whatever a room cuts away for the rig stays cut away.
 */
const DOOR_CLOSE_PITCH_DEGREES = 30;
const DOOR_CLOSE_DISTANCE = 28;
/** The cut moved her further than this, metres: the door took her through. Less, and it refused her. */
const DOOR_WENT_THROUGH = 3;

/**
 * Milliseconds a frame of play may give the park's warm-up **only if a cover
 * let go before it was done** (`RevealHold`'s time limit, which exists for a
 * driver that never answers) — so a stuck warm-up still ends, a little at a
 * time, rather than leaving the rest of the park to link on first sight.
 * Small, because these are frames she is playing in.
 */
const LEFTOVER_WARMUP_BUDGET_MS = 2;
/** Of a frame, for building what is fetched after the start (`core/slices.ts`). */
const LATE_WORK_MS = 1.5;

/**
 * Every pad button's action but `interact` (that one reaches the Cute-o-dex
 * through `InteractRouter`): any of them puts back a thing she is looking at.
 */
const REVEAL_PRESSES: readonly InteractFreeAction[] = Object.values(GAMEPAD_ACTION_BINDINGS).filter(
  (action): action is InteractFreeAction => action !== 'interact',
);

/**
 * Metres round her that a cover's warm-up compiles whether or not this
 * frame's camera sees them (`core/viewWarmup.ts`'s `drawnBy`). Every room is
 * its own plate, hundreds of metres from the next, and none is wider than
 * this from wherever she can stand in it, so it is the room she is in.
 */
const WARM_NEAR_RADIUS = 70;

/**
 * Where a brand-new player starts: **the park edge, at the gate, where the cat
 * bus drops her off.**
 *
 * This used to be `(0, 0, 7)` — the plaza, by the fountain — and that was wrong
 * in a way nothing noticed, because two places disagreed about where "the
 * entrance" is and only one of them was ever measured. `ENTRANCE_PLAYER_X/Z`
 * was imported by `scripts/check-park.mts`, `scripts/check-npc-jitter.mts` and
 * `test/procgen/parkFacts.ts` and **by nothing in `src/` at all**, so
 * `check:park`'s "every attraction routes from the entrance" was proving a
 * property of a point the game never once put the player on.
 *
 * Moving the spawn here is what makes that check honest, and it is also what
 * the family asked for: *"gameplay starts at the edge of the park, where you
 * walked in"* (issue #245). One place, measured by the checks and used by the
 * game.
 */
const DEFAULT_SPAWN = new Vector3(ENTRANCE_PLAYER_X, 0, ENTRANCE_PLAYER_Z);

/**
 * Facing at {@link DEFAULT_SPAWN}: into the park, with her back to the gate.
 *
 * Derived from the entrance's own bearing rather than typed as a number, so it
 * still points inward if the gate ever moves. A Three.js `rotation.y` of `t`
 * sends local +Z to world `(sin t, cos t)`; inward is the negative radial.
 */
/** How far from the pet `/invite` stands her, metres. */
const INVITE_LINK_AWAY = 3.2;

const DEFAULT_SPAWN_FACING = Math.atan2(
  -Math.cos(ENTRANCE_ANGLE),
  -Math.sin(ENTRANCE_ANGLE),
);

export interface GameOptions {
  /**
   * Where a continued game left off, from the save file.
   *
   * Omitted for a fresh start, and omitted rather than `null` — the tsconfig
   * has `exactOptionalPropertyTypes`.
   */
  readonly startPlace?: SavedPlace;
  /**
   * Whether the cat bus brings her in — see `world/entrance/Entrance.ts`.
   *
   * Omitted means "decide from the save flag", which is the arrival happening
   * for anyone who has not had it. Only a caller that positively knows better
   * passes `false`: a ride deep link, or `/view`.
   */
  readonly arriveByBus?: boolean;
}

/** A ride she can take a selfie on, and what it has to do differently while she does. */
interface SelfieRide {
  readonly kind: import('./selfie/rideSeat').RideKind;
  readonly settle?: (on: boolean) => void;
  /** The show going on over her head. */
  readonly sky?: Pick<import('./world/fireworks/FireworksShow').FireworksShow, 'makeRoomFor'>;
}

const skyBehindHer = (show: NonNullable<SelfieRide['sky']>): Pick<import('./selfie/rideSeat').RideSeat, 'settled'> => ({ settled: (lens) => show.makeRoomFor(lens) });

/** Her selfie camera (#1072), fetched the first time she takes one. */
const SELFIE = chunkPart<typeof import('./selfie/Selfie')>('selfie', 'src/selfie/Selfie.ts', () => import('./selfie/Selfie'));

const NO_ZONES: readonly InteractZone[] = [];

/**
 * **The item culler, a lazy chunk of its own** (`world/itemCull.ts`): fetched
 * as the game starts rather than carried in the boot set, which
 * `check:boot-chunk` holds to its budget. Nothing waits on it — a frame drawn
 * before it lands is drawn whole, exactly as `?itemCull=0` draws it.
 */
const ITEM_CULL = chunkPart<typeof import('./world/itemCull')>('item culling', 'src/world/itemCull.ts', () => import('./world/itemCull'));

/** `?sky=blended`, on any link: the sky as it was before its bands, to compare. */
const SKY_BLENDED = new URLSearchParams(location.search).get('sky') === 'blended';

/** What {@link buildPark} makes: the park, with what it is built with. */
export interface Park {
  readonly world: World;
  readonly camera: IsoCamera;
  readonly sky: Sky;
  /** Empty until there is a {@link Game} to answer: nothing in the park calls one before its first frame. */
  readonly controls: InteriorControls;
}

/** **The park itself**, a part at a time: most of the work of a {@link Game}. */
function* buildPark(engine: Engine, options: GameOptions): Slices<Park> {
  const camera = new IsoCamera();
  const sky = new Sky(WEATHER_PART.loaded?.SKY_BOW, SKY_BLENDED ? '' : WEATHER_PART.loaded?.SKY_BANDS);
  sky.loadStars().catch((error: unknown) => console.error('Land of Good Places: the stars did not load.', error));
  // The building needs a way to move the camera, the clock and the screen
  // wipe when a child walks through its front door into its own space. It is
  // handed one rather than reaching up into the game.
  const controls = {} as InteriorControls;
  // `arriveByBus` is threaded in rather than read from the flag in here, so
  // there is one owner of "is the bus coming?" and `Entrance` is it. Built
  // conditionally rather than spread, because `exactOptionalPropertyTypes`
  // forbids handing an optional property an explicit `undefined`.
  const worldOptions: WorldOptions = options.arriveByBus === undefined ? {} : { entrance: { arriveByBus: options.arriveByBus } };
  let building: Slices<void> | null = null;
  // The camera goes in too: NPC name labels are screen-space, so the crowd needs it.
  const world = new World(engine.scene, sky, controls, camera, worldOptions, (work) => (building = work));
  if (building) yield* building as Slices<void>;
  yield;
  world.letSnowSettle();
  yield;
  // Everything above is placed: the props that never move again stop being
  // re-derived every frame (`world/parkStatics.ts`, 120 fps plan step 13).
  freezeParkStatics(world);
  yield;
  // …and the ones that share a material are drawn a tile at a time rather
  // than a mesh at a time (`world/parkStatics.ts`, step 14). `?staticBatch=0`
  // leaves them drawing themselves, for comparing the two pictures.
  if (staticBatchRequested()) batchParkStatics(world);
  yield;
  return { world, camera, sky, controls };
}

/**
 * Wires everything together and owns the frame.
 *
 * Frame order matters and is deliberate:
 *  1. input.update()  — snapshot the devices once, so every system sees the
 *     same state and edge queries (`justPressed`) behave.
 *  2. player.update() — the player moves first; the camera and the sun both
 *     follow where they end up.
 *  3. camera.update() — follows the player, handles rotate/zoom.
 *  4. world.update()  — clock, sky, water, lights, signs.
 *  5. render          — sky backdrop pass, then the world on top.
 *
 * Anything with its own per-frame behaviour can be registered with
 * {@link addSystem} and it will be updated after the world.
 */
export class Game {
  readonly engine: Engine;
  /**
   * The world filed into squares, and only the visible squares' parts of each
   * mesh drawn, in the main pass and the shadow pass (`world/itemCull.ts`). A
   * lazy chunk ({@link ITEM_CULL}), so it is `null` for the boot's first
   * frames, which are drawn whole, as `?itemCull=0` draws.
   */
  itemCull: ItemCull | null = null;
  /** The culler's, made here so the warm-up has its shaders however late the culler's own chunk lands. */
  private readonly shadowJoin = new ShadowJoin();
  readonly camera: IsoCamera;
  readonly input: InputSystem;
  readonly sky: Sky;
  readonly world: World;
  readonly player: Player;
  readonly hud: Hud;
  readonly navGrid: NavGrid;
  /**
   * **Every route the game finds, a couple of milliseconds a frame** — her
   * taps, her companions' walks and the crowd's trips, and her own lattice
   * laid behind the cat bus and on entering a space, all out of one budget
   * (step 1b of the 120 fps plan; `world/routeScheduler.ts`).
   */
  readonly routes = new RouteScheduler();
  readonly tapNavigator: TapNavigator;
  readonly pointer: PointerControls;
  readonly screenControls: ScreenControls;
  readonly miniGames: MiniGameHost;
  readonly shopping: Shopping;
  readonly treeClimbing: TreeClimbing;
  readonly foliageFade: FoliageFade;
  readonly selection: Selection;
  readonly actionChips: ActionChips;
  readonly highlights: Highlights;
  readonly tapBurst: TapBurst;
  /** The Rail Race's countdown, lap and result card — and its hold pad. */
  readonly raceHud: RaceHud;
  /** The suite telly's subtitles (`world/hotel/tv/SuiteTv.ts`; the remote is in her hand, in the world). */
  private readonly tvSubtitles: TvSubtitles;
  /** The telly she is sat watching, while she is (`world.hotel.onTvWatch`). */
  private tvWatch: TvWatch | null = null;
  /** Her (all but the arm holding the remote) and her balloons, dissolved while she watches — made the first time it is wanted. */
  private tvWatchFade: WatchFade | null = null;
  readonly transitions: Transitions;
  /**
   * The one owner of "may this frame draw yet?" while a cover is up — the
   * iris, or the boot's (`core/viewWarmup.ts`). Every frame's draw goes
   * through it.
   */
  readonly revealHold: RevealHold;
  /**
   * **Every program the park can need, made behind a cover** — the one owner
   * of that (`boot/shaderWarmup.ts`). The bus ride drives it behind the bus
   * (`main.ts`); on any other boot, and on the first walk out of a room a save
   * restored her into, whichever cover first stands over the park carries it
   * and does not lift until it is done ({@link revealHold}'s work).
   */
  readonly parkWarmup: ShaderWarmup;
  /** Whatever comes late into the picture (`core/arrivals.ts`). */
  private readonly arrivals: Arrivals;
  readonly liftPanel: LiftPanel;
  readonly hotelLiftPanel: LiftPanel;
  /** One more of the same panel for each ride's lift (`world/lift/RideLifts.ts`), in the park. */
  readonly rideLiftPanels: readonly LiftPanel[];
  readonly parade: Parade;
  /** The pets in her backpack, at the top left. */
  private readonly petMenu: PetMenu;
  /** Who has her controls this frame — see {@link controlOwners}. */
  private readonly controls: Controls;
  /** Where a selfie's flash and photo go. */
  private readonly selfieHost: HTMLElement;
  /** Which of her companions the action button offers to put in her backpack. */
  private readonly petPrompt: PetPrompt;
  private readonly snowPrompt: SnowPrompt;
  readonly wornFlower: WornFlower;
  readonly wornHat: WornHat;
  readonly wornJetpack: WornJetpack;
  readonly wornKeychain: WornKeychain;
  readonly heldBalloons: HeldBalloons;
  readonly cuteODex: CuteODex;
  /** Asking a pet to join her: the scene has her controls while it plays. */
  readonly invites: PetInvites;
  /** The library's picture-book reader (#717) — a mode over the paused park. */
  readonly bookReader: LazyBookReader;
  readonly whatsNew: WhatsNew;
  /** The speed blur and the blinking ⏩ while a long journey fast-forwards the world (`ui/FastForward.ts`). */
  private readonly fastForward: FastForwardOverlay;
  readonly parkMap: ParkMap;
  readonly saveSystem: SaveSystem;

  private readonly loop: Loop;
  private readonly systems: GameSystem[] = [];
  private readonly savedFeet = new Vector3();
  /** Where a finger is held to steer her while the other holds the hop button (`PointerControls`). */
  private steerPoint: ScreenPoint | null = null;
  /** The last such, until a tick has had it: a quick tap comes and goes between two. */
  private steerFresh: ScreenPoint | null = null;
  private readonly frameContext: MutableFrameContext;
  private started = false;
  /** Pictures made behind a cover so far. */
  private iconsMade = 0;

  /**
   * How fast the world runs: real time, except while a long tapped journey
   * fast-forwards it (`entities/timeWarp.ts`, Jim, 19 Dec 2026: *"instead of
   * running super-fast, time should speed up when travelling a long way"*).
   */
  private readonly warp = new TimeWarp();
  /** Game time, accumulated at the warp's scale, for every animation phase. */
  private elapsed = 0;
  /** Per-frame memo for {@link currentZones}. -1 so the first call always builds. */
  private zoneCacheFrame = -1;
  private zoneCache: readonly InteractZone[] = [];
  /** The ferris wheel's caption/shout/card layer. Only alive during a ride. */
  private ferrisHud: RideHud | null = null;
  /** Takes away "which car?" while it is up. */
  private choosingCar: (() => void) | null = null;
  /** The ferris wheel's keeper, talking to her. */
  boothTalk: BoothTalk | null = null;
  private readonly ferrisHudHost: HTMLElement;
  /**
   * Her wardrobe while she is in it — her on the creator's stage, the park's
   * camera on her and the buttons along the bottom (`ui/DressUpScene.ts`) — or
   * `null`. See {@link openWardrobe}. The park plays on round her: nothing
   * pauses it, she is held as a ride holds her, and Escape is "All done!"
   * ({@link tick}).
   */
  private dressUp: DressUpScene | null = null;
  /** She is walking out of her wardrobe, or `null`. */
  private steppingOut: StepOut | null = null;
  /** Whether a pad's Y was down last frame, so Y toggles the map once a press — see `tick`. */

  /**
   * {@link IsoCamera.zoom} from just before the keychain rack's zoomed view
   * opened, so closing it can hand back exactly what she had — a manual
   * pinch/scroll zoom, not necessarily the default — rather than silently
   * resetting her own choice. Tracked here, not on `KeychainShop`, because
   * only `Game` may read the camera at all (see `tick`'s own wiring, right
   * beside the cat-bus arrival's identical re-derive-every-frame zoom).
   */
  /** The stall looked into last frame. */
  private stallWas: OpenStallView | null = null;
  private zoomBeforeStall = 1;

  /**
   * The owl's glance at the book she recommends (`world/library/bookGlance.ts`):
   * while she names it and says it is glowing, the camera draws back until
   * the child, the owl and the glowing book are all in shot. A claimant on the
   * one `focusClaim` in `tick`, like the exhibit camera; built with the world.
   */
  private readonly bookGlance: BookGlance;
  /**
   * The Keeb-Kerb keychain, won and not yet celebrated (#791): set by the
   * game's `onComplete` on the first finish, celebrated once the curtain has
   * opened back onto the arcade ({@link tick}).
   */
  private keebKerbPrizeWaiting: PrizeParadeItem | null = null;
  /** A game to open at the Keeb-Kerb cabinet once she is standing there (`/keeb-kerb`, {@link enterKeebKerbSpawn}). */
  private openAtCabinet: (() => boolean) | null = null;

  /**
   * Story time from her cushion (`world/library/storyCamera.ts`): the moment
   * the child sits on a story cushion, the camera comes down over her
   * shoulder to the story's stage — the owl's chair and the children's
   * cushions — breathing gently while it holds. The exhibit camera's director
   * and solver, in the reading room; a claimant on the one `focusClaim` in
   * `tick`, like the glance; built with the world.
   */
  private readonly storyCamera: StoryCamera;
  /**
   * The owl fades as she passes the lens (`world/library/owlLensFade.ts`):
   * story time's held shot is in her flight path from cushion 3. Applied just
   * before the frame is drawn, from the eye that draws it, and undone straight
   * after — nothing else ever sees her faded. Made the first frame the owl
   * exists: she is in the reading room's lazy chunk (`world/interiors.ts`).
   */
  private owlFade: OwlLensFade | null = null;
  private readonly drawnEye = new Vector3();

  /** Every sign in the park, as a selectable zone. Built once: signs do not move. */

  private readonly uiRoot: HTMLElement;

  /** The park for a game to be, a part at a time, so that what covers it can go on moving. */
  static readonly parkInSlices = buildPark;

  constructor(
    /**
     * The renderer, the scene and the canvas sizing — built by the **caller**,
     * not here.
     *
     * It used to be `new Engine(canvas)` on the next line. It was hoisted out
     * on 8 August 2026 because the cat bus's journey (`BusJourney`) has to draw
     * a scene of its own *before this constructor has ever run*: the ride is
     * the park's loading screen, so the park is being built while it plays, and
     * a second `WebGLRenderer` on the same canvas is not a thing WebGL will
     * give you — `getContext` hands back the context that already exists.
     *
     * One renderer, made once, handed to whoever is drawing.
     */
    engine: Engine,
    // Kept as a field (not just a constructor-local) for `openWardrobe`,
    // which needs somewhere to mount her clothes (`CharacterCreation`) long
    // after the constructor has returned.
    uiRoot: HTMLElement,
    options: GameOptions = {},
    // The park, built beforehand a part at a time ({@link parkInSlices}), or all of it now.
    park: Park = atOnce(buildPark(engine, options)),
  ) {
    this.uiRoot = uiRoot;
    this.engine = engine;
    const canvas = engine.canvas;
    this.camera = park.camera;
    this.input = new InputSystem();
    this.sky = park.sky;
    this.world = park.world;
    Object.assign(park.controls, this.interiorControls());
    // The live game takes every space she is not in out of the scene graph
    // (120 fps plan, step 2). Here rather than in `World`, on purpose: a
    // headless `World` built by a check keeps the one graph it always had —
    // see `world/DrawnSpaces.ts`.
    this.world.drawnSpaces.detachUndrawn();
    // The sun's shadow map is drawn only when something in it changed
    // (`world/sunShadowCache.ts`, 120 fps plan step 12).
    this.world.dayNight.installShadowCache(this.engine.renderer);
    this.world.bulbLight.install(this.engine.renderer, this.engine.scene);
    this.world.castleShow.lightIn(this.engine.scene);
    this.engine.adaptiveResolution.subscribe(({ level }) => {
      this.world.water.strained = level > 0;
    });

    // Spawn at the park edge by the gate, looking into the park — or wherever a
    // continued game left off (see `resolveSpawn`), or, for a room this build
    // no longer has, at the front door of the building it was in.
    const resolved = resolveSpawn(options.startPlace);
    const lostDoor = resolved === null && options.startPlace ? this.world.doorOfLostSpace(options.startPlace.space) : null;
    const spawn = resolved ?? (lostDoor ? new Vector3(lostDoor.x, lostDoor.y, lostDoor.z) : DEFAULT_SPAWN);
    const spawnFacing = resolved ? options.startPlace?.facing : lostDoor?.facing;
    this.perfStartPlace = options.startPlace?.space ?? null;
    this.player = new Player(this.world.physics, this.camera, spawn);
    this.engine.scene.add(this.player.group);
    // The building owns "how high is the ground?" from here on, so that its
    // decks, stairs and lift are all walkable.
    this.world.attachPlayer(this.player);
    // A save written inside the hotel restores into its room, not the plaza:
    // rooms are true spaces, so being there is a position plus this adoption.
    this.world.hotel.adoptRestoredPlayer();
    // …and the Reptile House's hall and forecourt, for the same reason.
    this.world.reptileHouse.adoptRestoredPlayer();
    // …and the Library's reading room (#716).
    this.world.library.adoptRestoredPlayer();
    // …and the arcade's room (#791).
    this.world.arcade.adoptRestoredPlayer();
    this.world.planetarium.adoptRestoredPlayer();
    this.world.penguinHouse.adoptRestoredPlayer();
    // …and the castle's decks.
    this.world.building.adoptRestoredPlayer();
    this.bookGlance = new BookGlance(this.world.library);
    this.storyCamera = new StoryCamera(this.world.library, this.world.physics, this.camera, this.player);
    // `Player`'s constructor samples the terrain for its own height, which is
    // right for a fresh spawn and wrong for a restored one — she may have been
    // standing on a bridge, a deck or the fountain rim. Now that the building's
    // ground sampler is attached, put her back exactly where she was, facing
    // the way she was facing.
    //
    // **Unless she is on the bus**, which is the one case where somebody has
    // already put her somewhere on purpose. `world.attachPlayer` above runs
    // `ArrivalSequence.attachPlayer`, which seats her in the cat bus out at the
    // kerb; teleporting her to the spawn point immediately afterwards undid
    // that, and then `camera.snapToPlayer(this.player.position)` at the end of this
    // constructor snapped the camera to the **park**, not to the bus. Frame one
    // put her back in her seat and the camera spent the next half second gliding
    // across the park to find her — Jim, 7 August: *"the camera starts in the
    // middle of the park and then scrolls to the bus"*.
    //
    // Shortening the ease would not have fixed it. The camera was told the
    // truth about a position that was wrong.
    if (arrivalOwnsTheSpawn(this.world.entrance.arrival !== null, options.startPlace != null)) {
      // She is aboard. Where she is, is the bus's business.
    } else if (spawn !== DEFAULT_SPAWN && options.startPlace) {
      this.restorePlace(spawn, spawnFacing ?? options.startPlace.facing);
    } else {
      // A fresh spawn faces into the park rather than back out through the gate
      // she has just come in by. `Player` starts on the camera's own yaw, which
      // was the right default when the spawn was the middle of the plaza and is
      // the wrong one now that it is on the boundary looking inward.
      this.player.teleportTo(spawn.x, this.player.position.y, spawn.z, DEFAULT_SPAWN_FACING);
    }

    // Whatever flower is currently worn in the hair (see `world/Flowers.ts` /
    // `entities/WornFlower.ts`). A store subscriber like `CarriedItem`, so it
    // needs nothing from the rest of this constructor beyond the anchor.
    //
    // The anchor is a closure, not the `Group` itself — `WornFlower` (and
    // every other system below built the same way) reads `player.model.X`
    // fresh every time it draws, rather than caching a copy of it, so the
    // wardrobe rebuilding `player.model` in place (`applyClothes`)
    // never leaves any of them pointing at an anchor that got disposed out
    // from under them. See `WornHat.ts`'s own doc comment on the same field.
    this.wornFlower = new WornFlower(() => this.player.model.hairAnchor);
    this.addSystem(this.wornFlower);

    // The hat chosen (or granted free) in the character creator — see
    // `entities/WornHat.ts`. Same store-subscriber shape as `wornFlower`
    // above, parented to the head instead of the hairline. `hairHidesHat`
    // is what lets `WornHat` decline to draw a hat that Mohican's crest
    // cannot share the head with, without touching `wornHatUid` itself.
    this.wornHat = new WornHat(
      () => this.player.model,
      (worn) => this.player.model.setHatWorn(worn),
    );
    this.addSystem(this.wornHat);
    // So the name label can size itself off whatever hat is actually worn —
    // see `Player.labelTopHeight`.
    this.player.wornHat = this.wornHat;

    // The jet pack, if one has been bought — see `entities/WornJetpack.ts`.
    // Third of the three worn slots, and the same store-subscriber shape as the
    // two above; its `onWornChange` puts her own backpack away, because you
    // cannot strap two things to one back.
    this.wornJetpack = new WornJetpack(() => this.player.model.jetpackAnchor, (worn) =>
      this.player.model.setJetpackWorn(worn),
    );
    this.addSystem(this.wornJetpack);
    // So the flight in `Player.update` can ask whether there is actually a pack
    // on her back — the same object the HUD's fly button asks, so a button that
    // is there and a flight that is allowed are one fact rather than two.
    this.player.wornJetpack = this.wornJetpack;

    // The keychain dangling off her bag, if one has been collected — see
    // `entities/WornKeychain.ts`. Fourth worn slot, same store-subscriber
    // shape. No `onWornChange`: a keyring displaces nothing, so unlike the jet
    // pack it has nothing to ask the model to put away.
    this.wornKeychain = new WornKeychain(this.player.model.keychainAnchor);
    this.addSystem(this.wornKeychain);

    // The parade of cute things. Built here, before the tap handler, because a
    // tap has to be offered to the parade first — pressing your bunny means
    // "back on the shelf, please", not "walk to where the bunny is standing".
    // It follows the player's breadcrumb trail, so it must also be constructed
    // after `attachPlayer` installed the building's ground sampler.
    this.parade = new Parade(this.player, this.world, this.camera);
    this.engine.scene.add(this.parade.group);
    this.petPrompt = new PetPrompt({ player: this.player, parade: this.parade });
    this.snowPrompt = new SnowPrompt(this.player, this.world.snowballs);
    this.addSystem(this.parade);
    // Introduced to the park in one call: the hotel's beds, the castle's
    // banquet and slide, the train that stops for her line and the ferris
    // gondola that seats her companion — see `World.attachParade`. One-way,
    // every one of them: the parade owns its animals' bodies the whole way.
    this.world.attachParade(this.parade);

    // Every balloon the player owns and has out with her, on its string — see
    // `entities/HeldBalloon.ts` for why it is not one of the systems, and `entities/parade/Parade.ts`
    // for the other half of the fix (balloons no longer join the walking
    // line). Built after the parade for no reason but reading order; the two
    // do not interact.
    this.heldBalloons = new HeldBalloons(this.player, this.world.physics);
    this.engine.scene.add(this.heldBalloons.group);

    // The map a tapped walk is routed on (ORDER-OF-WORK 1.0). Built here, after
    // `World`, because it bakes the *finished* park — everything solid is
    // built by the time World's constructor returns. It does no work at all
    // until the first walk asks for a route. Her own lattice — the physics
    // world, read for her body, and the declared stairs — from its one owner,
    // which `check:hotel` builds too.
    this.navGrid = playerNavGrid(this.world);
    // Her lattice is kept laid over the space she is in, ahead of anything
    // asked of it — behind the cat bus first, then on entering each space.
    this.routes.keepWarm(this.navGrid);
    this.world.npcs.useRouteScheduler(this.routes);

    // And the same map, handed to the parade — issues #602 and #605, the pets
    // that walked through the bedroom wall to get to bed and warped back
    // through it on the way out. **The same instance, not a second grid**: a
    // companion-sized one was written for #602 and deleted with the timings
    // in `petRoute.ts`, because the walker is not what a lattice costs and a
    // second lattice charges the first nap another second of blocked main
    // thread (#607).
    this.parade.setNavGrid(this.navGrid, this.routes);

    // Tap-to-move. Built after the world so it can ask the building where its
    // tap targets are, and after the player so it can borrow the ground sampler
    // the building installed. `treeClimbing` is constructed further down (it
    // needs the HUD), but this closure only reads it once play starts, by
    // which point construction has finished.
    this.tapNavigator = new TapNavigator(
      this.player,
      this.camera,
      this.input,
      this.navGrid,
      // What a tap may land on is what the castle's cutaway leaves visible —
      // one owner: the same `currentDeck` that drives the floor fade.
      () => this.world.building.visibleSurfaceCeiling,
      this.routes,
    );
    this.engine.scene.add(this.tapNavigator.group);
    // A tap in an interior's way out walks her on through it (QA on #743).
    this.tapNavigator.throughDoorway = (x, y, z) => doorwayTapTarget(this.world.doorwayExits, x, y, z);
    // Her line keeps out of where she is about to walk (Jim, 21 Dec 2026:
    // *"they should actively move out of the player's way"*): her tap route,
    // when she is walking one, is the way it looks along. And it never gets
    // out of her way onto, or potters to, a spot she must be able to stand
    // on: an interact zone's own stand spot (a door, a ride, a seat), or an
    // interior's doorway.
    this.parade.watchWayAhead((out, reach) => this.tapNavigator.wayAhead(out, reach));
    this.parade.keepStandSpotsClear((x, z, radius) => {
      const y = this.player.position.y;
      if (doorwayTapTarget(this.world.doorwayExits, x, y, z)) return true;
      // A flower she could pick is stood at anywhere round it: a pet sniffing it is in nobody's place. Nor is one she is facing.
      return this.currentZones().some((zone) => !zone.id.startsWith('flower:') && !zone.id.startsWith('pet:') && Math.hypot(zone.standX - x, zone.standZ - z) < radius + PLAYER_RADIUS);
    });
    // And what there is for them to go and look at (Jim, 25 Dec 2026): what
    // the park already knows is there.
    const known = new Map<string, Interest>();
    this.parade.lookOutFor((x, z, reach, out) => parkInterests(this.world, this.currentZones(), terrainHeight, known, x, z, reach, out));
    // Up to a ride's deck, or down from one, by its lift where that is her way
    // rather than the stairs (`world/lift/RideLifts.ts`).
    const roofScratch = new Vector3();
    this.tapNavigator.ontoRoof = (at) => inOverBattlement(at, roofScratch);
    this.tapNavigator.byLift = (x, y, z) => this.world.rideLifts.byLift(x, y, z);
    this.world.rideLifts.walker = {
      walkTo: (x, y, z) => this.tapNavigator.navigateTo(x, y, z),
      walking: () => this.tapNavigator.isNavigating,
    };
    // "Invite to join", wherever the pet is: the one scene it is asked in (#1085).
    const comesAndGoes = [this.player.group, this.parade.group, this.world.npcs.group, ...this.world.wildPets.map((wild) => wild.root), this.heldBalloons.group, this.tapNavigator.group];
    this.world.chipStall.among = { scene: this.engine.scene, ignore: comesAndGoes };
    const twoOfThem: InviteStage = {
      scene: this.engine.scene,
      camera: this.camera,
      player: this.player,
      physics: this.world.physics,
      labels: this.world.labels,
      holdButtons: () => {
        this.uiRoot.inert = true;
      },
      walk: (x, y, z, done) => {
        this.tapNavigator.cancel();
        return this.tapNavigator.walkFor([{ x, y, z }], () => done(), true);
      },
      stopWalk: () => this.tapNavigator.cancel(),
      keepOff: (floor) => {
        this.parade.keepOffStage(floor);
        this.world.npcs.keepOffStage(floor);
        for (const wild of this.world.wildPets) wild.keepOffStage(floor);
      },
      cameraTaken: () => {
        const { exhibitCamera } = this.world.reptileHouse;
        exhibitCamera.cancel();
        return exhibitCamera.active;
      },
      clear: () => this.parade.stageClear && this.world.npcs.stageClear && this.world.wildPets.every((wild) => wild.stageClear),
      people: () => this.world.npcs.standingStill(),
      ignore: comesAndGoes,
      welcome: (uid, at, facing) => this.parade.welcome(uid, at, facing),
      save: () => this.saveSystem.flush(),
    };
    this.invites = new PetInvites(twoOfThem);
    // The Space Ferris Wheel's keeper tells her about it before she chooses a car.
    const talker = this.world.stalls.talkerAt('spaceFerrisWheel');
    if (talker) {
      let sent = 0;
      this.boothTalk = new BoothTalk({
        ...twoOfThem,
        uiRoot,
        talker,
        spot: FERRIS_TALK,
        wayIn: FERRIS_TALK.wayIn,
        walkWay: (way, done) => {
          this.tapNavigator.cancel();
          if (!this.tapNavigator.walkFor(way, () => done(), true)) done();
        },
        boarding: () => this.world.ferrisWheel.boarding,
        runTo: (x, y, z) => {
          this.tapNavigator.runTo(x, y, z);
          sent = this.tapNavigator.journeys;
        },
        running: () => {
          if (this.input.manualMoveActive || this.tapNavigator.journeys !== sent) return 'off';
          return this.tapNavigator.isNavigating ? 'on' : 'done';
        },
        hop: () => this.input.hopForNavigation(),
        covered: () => this.revealHold.holding || this.transitions.wiping,
      });
    }
    this.shirtShot = new ShirtShot({
      camera: this.camera,
      player: this.player,
      keepOff: (floor) => this.world.npcs.keepOffStage(floor),
      still: () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    });
    const invite = (guest: PetGuest): boolean => this.invites.ask(guest);
    for (const place of [...this.world.wildPets, this.world.fountainAxolotl]) place.invite = invite;
    // With her own Keeb-Kerb out behind her, that one asks her in for dinner.
    this.world.keebHouse.hers = () => {
      const pet = this.parade.companions.find((one) => one.itemId === KEEB_KERB_PET.id && one.placed && !one.waiting);
      return pet ? pet.root.position : null;
    };

    this.pointer = new PointerControls(canvas, {
      onTap: (point) => {
        // A nap ends on her own say-so now, not a timer (issue #279's
        // follow-up, Jim 24 Aug 2026: *"make them stay in the bed until the
        // player gets them out … tapping anywhere, clicking anywhere … wakes
        // them"*). Checked first, the same way the tree's "tap anywhere means
        // come down" already is below: whatever else the tap might have hit —
        // a prop to select, a pet to call over, a spot to walk to — is not
        // what she asked for while she is asleep, so none of it runs.
        // `Hotel.wakeNap` is a no-op when nobody is actually napping, so this
        // costs nothing the rest of the time.
        if (this.world.hotel.isNapping) {
          this.world.hotel.wakeNap();
          return;
        }
        // A baby snake's close-up: a tap anywhere skips it.
        if (this.world.reptileHouse.babyCloseup.active) {
          this.world.reptileHouse.babyCloseup.skip();
          return;
        }
        // Up a tree, a tap anywhere means "come down" — it is not a place to
        // walk to, and the character cannot walk while riding the climb
        // anyway (see `Player.riding`).
        if (this.treeClimbing.playerClimbing) {
          this.treeClimbing.requestDescend();
          return;
        }
        // On the tortoise, likewise: a tap anywhere means "hop off" (Jim,
        // 2 October 2026 — jumping or trying to walk anywhere gets her off).
        if (this.world.reptileHouse.playerOnTortoise) {
          this.world.reptileHouse.dismountTortoise();
          return;
        }
        // On a story cushion in the Library, the same (#718): a tap anywhere
        // gets her up — the nap's rule, and the 'Get up' chip says it too.
        if (this.world.library.playerIsSeated) {
          this.world.library.standUp();
          return;
        }
        // On the telly sofa, a tap is for the remote in her hand: on one of
        // its buttons, it presses it; anywhere else it does nothing — its red
        // button, a step or a hop gets her up, and a tap on the picture should
        // not throw her off the sofa.
        if (this.tvWatch) {
          this.tvWatch.tap(point.ndcX, point.ndcY);
          return;
        }
        // Floating down under a parachute, a tap on the park is where to
        // steer for — a phone's way of steering, as the stick and the keys are.
        if (this.world.balloon?.parachuting) {
          this.parachuteTap.set(point.ndcX, point.ndcY);
          this.parachuteRay.setFromCamera(this.parachuteTap, this.view);
          if (this.tapNavigator.pick(this.parachuteRay.ray, this.parachuteAim)) this.world.balloon.steerParachuteTo(this.parachuteAim.x, this.parachuteAim.z);
          return;
        }
        // A click of a mouse does what the mouse is on: she has seen it lit and named.
        if (point.mouse && this.selection.handleClick(point.ndcX, point.ndcY)) {
          this.input.takePointerPress();
          return;
        }
        if (this.parade.handleTap(point)) {
          if (!this.ownView) this.input.takePointerPress(); // a ride's view shows none of these
          return;
        }
        // GAME_DESIGN.md's SELECTION RULE, step 1: a tap that lands on a thing
        // *selects* it and goes no further. Selection is free — it costs no
        // walk — and that is exactly what makes a distant thing take two taps
        // and stops a child doing anything by accident. A tap that hits nothing
        // falls through to the walk, unchanged since the day it was written.
        if (!point.mouse && this.selection.handleTap(point.ndcX, point.ndcY)) {
          this.tapNavigator.aimAt(point); // and where to fly to, if she does
          if (!this.ownView) this.input.takePointerPress(); // a ride's view shows none of these
          return;
        }
        // A tap on the slide on the castle's roof walks her up its steps to it:
        // the chute itself runs out past the battlement, where no tap can land.
        const slideTop = this.world.building.slideTopTapped(point.ndcX, point.ndcY, this.camera.camera);
        if (slideTop) this.tapNavigator.navigateTo(slideTop.x, slideTop.y, slideTop.z);
        else this.tapNavigator.handleTap(point);
      },
      // Pinching is the touch equivalent of the +/- keys, expressed in the same
      // units, so it lands in the camera's existing clamped zoom target.
      //
      // Guarded exactly like `onWheelZoom` below, for the same reason issue
      // #282's fix introduced: `PointerControls` used to track pinch on the
      // canvas alone, so a ride's `cameraOverride` and a mini-game's
      // full-screen `.mg-layer` (`minigames/overlay.ts`, `pointer-events: auto`
      // while `hidesPark`) *incidentally* kept pinch from ever seeing two
      // fingers in either case — the touches simply never reached the canvas.
      // Moving pinch to a window-level, capture-phase listener (so a finger
      // resting on an ordinary HUD button no longer breaks it) removed that
      // incidental protection too: two fingers resting on a mini-game's own
      // hold pad, or on a ride's own on-screen stick, would otherwise still
      // read as a pinch and silently drift `zoomTarget` until it jumps the
      // moment the park camera comes back — the same failure mode
      // `onWheelZoom`'s own `cameraOverride` guard exists to prevent, just
      // reachable by touch now that pinch is not canvas-scoped. `hidesPark`
      // (not the broader `active`) is the precise match for the window
      // `.mg-layer` actually covers the screen: `active` also covers the
      // curtain opening/closing, during which the transition renders to the
      // park's own canvas and a pinch there always worked, before and after
      // this guard.
      // **The park map is not guarded here: its fingers never arrive.** The
      // map has a pinch of its own (#359), and since it sits beside the
      // running park (16 Dec 2026) a pinch on the park's half must still zoom
      // the park. So `ignores` below drops every pointer that comes down on the
      // map before it is tracked, rather than this refusing every pinch while
      // the map is open.
      onPinch: (delta) => {
        if (this.ownView || this.miniGames.hidesPark) return;
        this.camera.nudgeZoom(delta * CAMERA_ZOOM_STEP * 6);
      },
      // The wheel is the mouse equivalent of pinch (issue #242): same call,
      // same clamp, same damping — `nudgeZoom` is the one and only owner of
      // "how far you may zoom" and neither gesture may restate it. One notch
      // is defined as one keyboard `+`/`-` press's worth of zoom.
      //
      // Guarded on `cameraOverride` alone, unlike `onPinch` above: a mouse
      // wheel notch's `event.target` is still whatever DOM element is
      // topmost, so a mini-game's `.mg-layer` already keeps a wheel notch
      // from ever reaching this file while `hidesPark` — the same thing that
      // used to be true of pinch, before it moved off the canvas. A mouse
      // wheel sits right under a hand that is otherwise idle while enjoying a
      // ride, so without the `cameraOverride` guard a stray notch would fight
      // the ride's own camera the moment it next let go — the camera on
      // screen wouldn't visibly jump (the ride renders through
      // `cameraOverride`, not `this.camera.camera`), but `zoomTarget` would
      // have drifted underneath it for when the ride hands the camera back.
      onWheelZoom: (notches) => {
        if (this.ownView) return;
        this.camera.nudgeZoom(notches * CAMERA_ZOOM_STEP);
      },
      // One finger holds the fly button and the other says where to (Jim plays on
      // his phone): `tick` steers her there for as long as it is down.
      onSteer: (point) => {
        this.steerPoint = point;
        if (point) this.steerFresh = point;
      },
      holds: (target) => this.screenControls.isHeldButton(target),
      // Drag to look around the park (#419). Jim, 31 Aug 2026: *"while in
      // normal gameplay (walking around) dragging the screen with the mouse or
      // a finger should pan the camera to look around the park. Then, after
      // about 3s of not swiping/dragging it should return to your character"*.
      //
      // Nothing here decides *what a drag is* — `PointerControls` fires this
      // off the very flag that stopped the same gesture becoming a tap, which
      // is `tapGesture.ts`'s one definition. All this closure owns is when a
      // drag is *allowed*, and the camera owns how far it may go.
      onLookDrag: (dx, dy) => {
        if (this.lookAroundBlocked()) return;
        this.camera.lookByPixels(dx, dy);
      },
      // The mouse half of the HIGHLIGHT RULE. Mouse-only, and `Selection` does
      // the picking on the next frame rather than here, so a mouse waggled
      // about cannot cost more than one ray a frame. `selection` is built
      // further down; the closure only runs once play has started.
      onHover: (point, onto) => {
        if (point && !mouseLook.looking) this.selection.setCursor(point.ndcX, point.ndcY);
        else if (this.actionChips.holds(onto)) this.selection.holdCursor();
        else this.selection.clearCursor();
        // And the telly remote's buttons, sat watching: they light up under it.
        this.tvWatch?.hover(point);
      },
      // While the map is open, pressing either half of the screen hands it the
      // controls. The closure only runs once play has started, as below.
      onPress: (target) => this.parkMap.pressedOn(target),
      // The map's own pan and pinch are the map's: see `onPinch` above.
      // `parkMap` is built further down; the closure only runs once play has
      // started.
      // While the mouse looks round, it points at nothing.
      ignores: (target) => mouseLook.looking || this.parkMap.holds(target) || this.invites.active || this.selfie !== null,
    });

    // The HUD clears the overlay when it is built, so everything else that puts
    // DOM in there has to come after it.
    this.hud = new Hud(uiRoot);
    // The HIGHLIGHT RULE's activation flash, for the interface: press any
    // button anywhere and the same rainbow radiates off it. One delegated
    // listener and a pool of four overlays — see `ui/TapBurst.ts`; no panel
    // has to know it exists.
    this.tapBurst = new TapBurst(uiRoot);
    // The Rail Race's framing. Mounted here with the rest of the HUD; it is
    // invisible and inert until the race raises its first moment (see the
    // wiring at the end of this constructor).
    this.raceHud = new RaceHud(uiRoot);
    this.tvSubtitles = new TvSubtitles(uiRoot);
    // ...including the world's own HUD. The face-painting stall owns a picker
    // panel and a proximity hint, and `World` was built ~80 lines ago, so it
    // could not have mounted them itself without the line above deleting them.
    this.world.mountUi(uiRoot);
    // The collection book, and the shelf her things are used from. It owns the
    // C key; its pill goes where the backpack's used to be in the menu.
    this.cuteODex = new CuteODex(uiRoot);
    this.hud.mountDexPill(this.cuteODex.pill);
    // The library's book reader (#717): a 3D book drawn over the paused park,
    // its page and close buttons mounted with the rest of the HUD. A book read
    // to its last page is filed in the Cute-o-dex as a bookmark, and a read
    // bookmark opens its book again — the dex closes itself first, so the
    // reader is never opened on top of another pause.
    this.bookReader = new LazyBookReader({
      renderer: this.engine.renderer,
      container: uiRoot,
      onFinished: (book) => markBookRead(book),
      // A celebration earned on the last page waits for the book to close.
      onClosed: () => this.cuteODex.refresh(),
    });
    // One opener for every road to a book: a bookmark in the Cute-o-dex, and
    // a book taken down off the Library's shelves (#718) — the same object, so
    // the two can never open a book two ways.
    const bookOpener = {
      open: (bookId: string) => this.bookReader.openBook(bookId),
      isOpen: () => this.bookReader.isOpen,
      owlBook: (book: LibraryBook) => this.bookReader.owlBook(book, this.engine.scene, () => this.camera.camera),
    };
    this.cuteODex.setBookReader(bookOpener);
    this.world.library.attachBookReader(bookOpener);
    // The arcade's Keeb-Kerb cabinet (#791): its Play chip opens the game
    // through the host's one booth-less opener.
    this.world.arcade.attachKeebKerb(() => this.openKeebKerbAtCabinet());
    // "What's new": checks `whatsnew.json` against localStorage and shows
    // itself, synchronously, if there is anything the player has not seen —
    // see `ui/WhatsNew.ts`. Built here so the check happens before the first
    // frame renders, and mounted like every other overlay, as a plain DOM
    // child of `uiRoot` rather than anything the world needs to know about.
    this.whatsNew = new WhatsNew(uiRoot);
    // The speed blur and the blinking ⏩ while the world is fast-forwarded
    // (Jim, 19 Dec 2026). First in `uiRoot`, so every HUD pill draws over it.
    this.fastForward = new FastForwardOverlay(uiRoot);
    // The park map (GAME_DESIGN.md #24/#30d). Mounts its own HUD pill, same as
    // the Cute-o-dex above; reads `world`/`player` and reuses the tap navigator
    // for tap-to-travel rather than a second movement path. `miniGames` is
    // referenced through a closure rather than passed directly, since it is
    // not built yet at this point in the constructor — the closure is only
    // ever called later, once play has started and it exists.
    this.parkMap = new ParkMap(uiRoot, {
      world: this.world,
      player: this.player,
      // Each building on the map is a picture of its real model, rendered on
      // this renderer the first time the map draws it.
      renderer: this.engine.renderer,
      walkTo: (x, y, z) => this.tapNavigator.navigateTo(x, y, z),
      walkNear: (x, z) => this.tapNavigator.navigateNear(x, z),
      destination: () => this.tapNavigator.destination,
      // The same question the HUD's own menu asks every frame, through the same
      // one owner — see `core/attraction.ts`. It was written out longhand here
      // and would have been written out longhand a second time in `tick` for
      // #404, which is how "the map refuses but its pill is still there" gets
      // to be a thing.
      blocked: () => this.attractionHasHer() || this.bookReader.isOpen || this.invites.active || this.boothTalk?.holds === true,
      // Issue #309: a map tap that lands on an attraction (a ride, a stall, the
      // hotel lobby, a garden cart…) walks her to its stand point and uses it
      // on arrival. `attractionNear` is built once `selection`
      // exists below (referenced through a closure for the same reason
      // `miniGames` is), and it is the *only* new "use this attraction" path —
      // everything it calls is the ordinary walk-up-and-press-E plumbing.
      attractionAt: (x, y, z) => this.attractionNear(x, y, z),
      // #789: the map works from inside a building. Where she is in the park
      // is her own feet, or the door of the building she is in; a pick from
      // inside takes her out through that door first.
      whereInPark: () => this.whereInPark(),
      leaveBuilding: (then) => this.leaveBuilding(then),
      loadList: () => import('./ui/ParkMapList'),
    });
    // After the map's, which mounts itself: last in the row.
    this.petMenu = new PetMenu({
      bringOut: (uid) => this.parade.bringOut(uid),
      mayOpen: () => this.petMenuMayOpen(),
    });
    this.hud.mountSelfiePill(() => this.takeSelfie());
    this.hud.mountPetMenu(this.petMenu.root);
    this.controls = new Controls(this.controlOwners());
    // A stall is things in the world, not buttons: a direction chooses the
    // next one that way, as a tap on it does, and the use button its chip.
    screens.add({
      name: 'stall',
      root: uiRoot,
      isOpen: () => this.world.stallView !== null,
      back: () => this.world.stallView?.close(),
      move: (dx, dy) => {
        if (!this.world.stallView?.hurry()) this.selection.step(dx, dy);
      },
      press: () => {
        if (this.world.stallView?.hurry()) return;
        if (this.selection.selected) this.selection.handleInteractPress();
        else this.selection.step(0, 0);
      },
      second: () => {
        const stall = this.world.stallView;
        if (!stall || stall.hurry()) return;
        const zone = stall.zoneOfPadX();
        if (zone) this.selection.use(zone);
        else this.selection.handleOtherChipPress(1);
      },
      keys: () => this.world.stallView?.claimedKeys ?? null,
      key: (code) => {
        const zone = this.world.stallView?.zoneOfKey(code);
        if (zone) this.selection.use(zone);
      },
    });
    this.selfieHost = uiRoot;
    this.screenControls = new ScreenControls(uiRoot, this.input);
    // A DOM layer of its own for the ferris wheel's HUD, so `RideHud` — written
    // for a mini-game's overlay — can be reused unchanged. Hidden except during
    // a ride, and `pointer-events: none` because everything in it is something
    // to read, never something to press.
    this.ferrisHudHost = document.createElement('div');
    this.ferrisHudHost.className = 'ferris-hud-host';
    this.ferrisHudHost.hidden = true;
    // **No way off, on purpose.** Getting off a ride is waiting for it to
    // finish (Jim, 3 August 2026): ninety seconds, and it sets her down beside
    // the wheel itself. There was an X here, added when the review found no
    // touch exit at all — the right fix for the wrong requirement.
    uiRoot.appendChild(this.ferrisHudHost);

    this.transitions = new Transitions(uiRoot);
    // **Every iris holds shut until what it has just put behind it is warm**
    // — programs linked, textures up, drawn once where nobody sees it — so
    // the first frame a child sees of a room or a ride is an ordinary one
    // (`core/viewWarmup.ts`, 120 fps plan steps 8 and 9).
    this.revealHold = new RevealHold(this.engine.renderer);
    this.transitions.setHoldOpen(() => {
      // A room's chips can be pictures too (`ui/thingIcon.ts`), and a room
      // built behind this iris has chips the boot never saw: they are queued
      // now, and the hold's work makes them before it opens.
      queueIconWarm([...chipThings(this.world.interactZones()), ...companionThings()]);
      return this.revealHold.request('iris');
    });

    // The fairground stalls. Walking up to one and pressing interact hands the
    // frame over to the mini-game host: it freezes the park (exactly as the
    // pause menu does, so nobody moves while you are away), wipes across to a
    // little self-contained world of its own, and wipes back when you are done.
    // See `minigames/MiniGameHost.ts` and ARCHITECTURE.md's mini-game appendix.
    this.miniGames = new MiniGameHost({
      engine: this.engine,
      input: this.input,
      uiRoot,
      stalls: this.world.stalls.stalls,
      touch: isTouchDevice(),
      // Nothing needs this any more. It existed for exactly one stall — the
      // ferris wheel, which was a curtain mini-game and so had no
      // `beginRide`/`endRide` to put a child down at the end of. Now that it
      // is a world ride (`world/ferrisWheel/`) it owns its own dismount, like
      // the train and both coasters do. Every remaining stall is a
      // self-contained game a child steps straight back out of, at the exact
      // doormat she stepped in from.
    });
    // The curtain is a cover like the iris: shut until the game behind it is warm.
    this.miniGames.setHoldOpen(() => this.revealHold.request('curtain'));

    // Shops: the join between the shop geometry, the purchase panel and the
    // store. Registered as a system so it updates after the world, which is
    // where the player's position for this frame has just been settled.
    // A collect's reveal opens the Cute-o-dex over an open shop; while it is
    // up the shop leaves the keys alone, and is there again when it closes.
    this.shopping = new Shopping(uiRoot, this.player, this.world, invite);
    this.addSystem(this.shopping);

    // Tree climbing (family design feedback: NPCs — and the player — climb
    // trees and peek out of the leaves). Registered after `shopping` so its
    // HUD prompt wins when both would otherwise want the same line — trees
    // and shops never actually overlap, but the ordering costs nothing and
    // keeps the two systems from fighting over `hud.setPrompt` if they ever
    // did. See `world/TreeClimbing.ts`.
    this.treeClimbing = new TreeClimbing(
      this.player,
      this.world.npcs,
      this.hud,
      this.world.scenery.climbableTrees,
    );
    this.addSystem(this.treeClimbing);

    // Fades out any tree standing between the camera and the player — the
    // fixed camera (design feedback #16) means one can now hide them
    // completely for as long as they stand there. See `world/FoliageFade.ts`.
    // Against the lens drawing the frame, a ride's included — see `FoliageFade.lens`.
    this.foliageFade = new FoliageFade(this.world.scenery, () => this.view);
    // Trees are not the only things in the way any more: at 4x the fountain
    // statue (#121) hides a standing child over 32.8 m² of the plaza. It fades
    // itself, so it registers as a plain occluder rather than needing the
    // instanced-foliage stand-in machinery. Anything else tall enough to hide
    // the player joins the same way — see `SightlineOccluder`.
    this.foliageFade.addOccluder(this.world.fountain.statueOccluder);
    // And the big buildings (Jim, 16 Dec 2026: "when the player is obsured by
    // the land hotel and other large buildings, they should go transparent,
    // like others do"). Each is its anchor plot as drawn — measured and faded
    // after batching above, so the batches are what fade (`buildingOccluder`).
    for (const id of BUILDINGS_THAT_FADE) {
      const occluder = buildingOccluder(this.world.anchorPlots.getGroup(id));
      if (!occluder) continue;
      if (id !== 'building') this.foliageFade.addOccluder(occluder);
      // What is on show in the castle goes with its walls: it would stand between her and the camera.
      else this.foliageFade.addOccluder({ ...occluder, setFade: (alpha) => {
        occluder.setFade(alpha);
        this.world.castleShow.wallsAreGlass = alpha < 1;
      } });
      // Its doors for the Skyride turn to glass with it, asked the same thing at the same moment.
      const doors = this.world.castleShow.doors;
      if (id === 'building') this.foliageFade.addOccluder({ ...occluder, root: doors.root, setFade: (alpha) => doors.setFade(alpha) });
    }
    // The Penguin House's igloo comes after the start: it joins when it stands.
    this.world.penguinHouse.whenStood(() => {
      const occluder = buildingOccluder(this.world.anchorPlots.getGroup('penguinHouse'));
      if (occluder) this.foliageFade.addOccluder(occluder);
    });
    // And the Rail Race station: five flights of stairs 8.5 m high, which she
    // stands behind at their foot whenever the camera sees the tower from
    // outside the park, and climbs behind flight by flight. A part at a time,
    // so only what is in her way fades — never the flight or landing she is
    // on (Jim, 17 Dec 2026: "the stairs go transparent even when the player
    // is climbing them, which looks weird").
    for (const part of this.world.railRace.stationFadeParts()) {
      const occluder = buildingOccluder(part.root);
      if (occluder) this.foliageFade.addOccluder({ ...occluder, carries: part.carries });
    }
    // And each railway station's badge, up on its canopy: seven metres up and
    // turned to the camera, so she can walk behind it.
    for (const station of this.world.train.stations) {
      const occluder = buildingOccluder(station.sign);
      if (occluder) this.foliageFade.addOccluder(occluder);
    }
    this.engine.scene.add(this.foliageFade.group);
    this.addSystem(this.foliageFade);

    // **The park's whole warm-up** — every slice of it under both its
    // lightings, the statue faded, every caster's depth program, all linked,
    // used once and uploaded — and every cover that stands over the park
    // carries it until it is done. See `boot/shaderWarmup.ts` for what each
    // of those was costing a walk round the park.
    this.parkWarmup = new ShaderWarmup(this.engine.renderer, this.engine.scene, this.camera.camera, {
      lightings: this.world.parkLightings(),
      variants: [this.foliageFade.fadedVariant(), ...stonesToCome()],
      ink: true,
      shadows: true,
      casters: this.shadowJoin.casters,
      finish: true,
      draw: true,
    });
    const parkWarmup = this.parkWarmup;
    this.arrivals = new Arrivals(this.engine.renderer, this.engine.scene, () => this.cameraOverride ?? this.camera.camera, () => (this.parkWarmupCanRun() ? this.world.parkLightings() : []));
    // The pictures the park's action chips can show (`ui/thingIcon.ts`): each
    // is drawn under its own lights into a render target, so made mid-walk it
    // would link programs the park's warm-up never did. Made here instead,
    // behind the same covers, after the park's own warm-up.
    queueIconWarm([...chipThings(this.world.interactZones()), ...companionThings()]);
    // And every child's face on the map, for the same reason.
    queuePictureWarm(this.parkMap.faceJobs());
    let iconsAskedFor = false;
    const iconsMade = (): number => this.iconsMade;
    this.revealHold.setWork({
      get pending() {
        return !parkWarmup.ready || iconWarmPending() > 0;
      },
      get progress() {
        return parkWarmup.workDone + iconsMade();
      },
      // Behind a cover the frame shows nothing new, so it may take a long
      // share — but only where the park is what is behind it, lit as the
      // park is lit (`parkWarmupCanRun`). Anywhere else this cover is not the
      // one for it, and a later one over the park will be.
      step: () => {
        if (!iconsAskedFor) {
          iconsAskedFor = true;
          compileQueuedIcons();
        }
        if (!(parkWarmup.ready || !this.parkWarmupCanRun() || parkWarmup.advance(HELD_WARMUP_BUDGET_MS))) return false;
        // The pictures need no park lighting, so any cover will do for them.
        const before = iconWarmPending();
        const more = warmIcons(HELD_WARMUP_BUDGET_MS);
        this.iconsMade += before - iconWarmPending();
        return !more;
      },
      // …and its last step, every pipeline built by drawing the whole park
      // once, into the frame the cover's real draw paints over.
      drawBehind: () => {
        if (this.parkWarmupCanRun()) parkWarmup.drawEverything();
      },
    });
    // The lift's control panel (GAME_DESIGN.md, "Riding the lift"): appears
    // when a child is standing at the lift doors, calls the car, and then lists
    // the floors. It is handed the building's `floors()` / `go(n)` seam and
    // nothing else — see `world/building/liftRide.ts` for why that matters to
    // ARCHITECTURE-DECISIONS Decision 3.
    //
    // The blocked test is `uiOwnsTheScreen()` **minus riding**, because riding
    // is the one case where this panel is the thing you are using: the whole
    // journey happens with the character handed over to the lift. Every other
    // ride leaves the panel's own state at "away", so it hides itself anyway.
    this.liftPanel = new LiftPanel(
      uiRoot,
      this.world.building.liftPanel,
      () => this.uiOwnsTheScreen() && !this.player.riding,
    );
    this.addSystem(this.liftPanel);

    // The Land Hotel's lift drives a second instance of the SAME panel: it
    // implements Decision 3's floors()/go(n) seam (the first portal lift),
    // which is exactly what the panel was written against. Only one of the
    // two can ever be showing — the player is only ever in one space.
    this.hotelLiftPanel = new LiftPanel(
      uiRoot,
      this.world.hotel.liftPanel,
      () => this.uiOwnsTheScreen() && !this.player.riding,
    );
    this.addSystem(this.hotelLiftPanel);

    // Each ride's lift drives one more (Jim, 19 Dec 2026: *"rides will need a
    // lift up where they have stairs to get in, re-using lift code from
    // before"*). Its two stops are in the park, so only the one whose doors
    // she is at ever shows.
    this.rideLiftPanels = this.world.rideLifts.all.map((lift) => {
      const panel = new LiftPanel(uiRoot, lift, () => this.uiOwnsTheScreen() && !this.player.riding);
      this.addSystem(panel);
      return panel;
    });

    // GAME_DESIGN.md's SELECTION RULE, built once for the whole game: one thing
    // in the park is selected at a time — by standing at it, hovering it or
    // tapping it — and that is what the rainbow outlines and what the chips
    // offer actions for. See `world/Selection.ts`; registering a tap target with
    // actions is all it takes to be covered by it.
    //
    // Riding is deliberately NOT blocked, unlike every other panel-ish test in
    // here: a child in the train's first-person seat is looking straight at the
    // platform, and "Get off" has to be pressable from there. Which zones may
    // be selected while a ride owns her is the zone's own business — see
    // `InteractZone.selectableWhileRiding`.
    this.selection = new Selection(this.player, this.camera, canvas, {
      zones: () => this.currentZones(),
      blocked: () => this.selectionBlocked(),
      walkTo: (x, y, z) => this.tapNavigator.navigateTo(x, y, z),
      walking: () => this.tapNavigator.isNavigating || this.world.rideLifts.onTrip,
      flash: (zone) => this.highlights.flashZone(zone),
      pointsAtOther: () => this.tvWatch?.pointing() === true,
      view: () => this.view,
      choosing: () => this.world.stallView !== null,
      pointedAtOnly: () => this.petPrompt.pointedAt(),
      hides: ({ origin, direction }, reach, thing) => this.world.physics.hides(origin, direction, reach, thing),
    });
    this.addSystem(this.selection);

    // GitHub issue #122: **a single E press routes to the zone the selection
    // currently shows.** Registered immediately after `Selection` so the pick it
    // dispatches to is this frame's, already settled — and it is the only thing
    // in the game that reads the interact key at all (see
    // `InputSystem.takeInteractPress`, and `world/InteractRouter.ts` for why the
    // claims below are not a way back to the bug).
    //
    // Order is priority, most modal first.
    this.addSystem(
      new InteractRouter(
        [
          { name: 'urgentScreen', active: () => screens.urgentOpen, run: () => screens.press() },
          {
            // The welcome panel is over everything, including itself.
            name: 'whatsNew',
            active: () => this.whatsNew.isOpen,
            run: () => this.whatsNew.close(),
          },
          {
            // A pet is being asked to join her: the press is for nothing.
            name: 'petInvite',
            active: () => this.invites.active,
            run: () => {},
          },
          {
            // The Cute-o-dex has the screen: E or Enter uses the chosen
            // thing on the shelf, as A and Space do in `tick`.
            name: 'cuteODex',
            active: () => this.cuteODex.isOpen,
            run: () => this.cuteODex.pressChosen(),
          },
          {
            // The park map has the controls: E, F, Enter or Y walks her to what
            // its pointer is on, as A and Space do. F or X turns it to its
            // list, and back.
            name: 'parkMap',
            active: () => this.parkMap.focused,
            run: () => this.parkMap.pickPointed(),
            second: () => this.parkMap.turnOver(),
          },
          {
            // The menu of pets in her backpack: E, F, Enter or Y brings out
            // the one that is lit, as A and Space do in `tick`.
            name: 'petMenu',
            active: () => this.petMenu.isOpen,
            run: () => this.petMenu.pressChosen(),
          },
          { name: 'screen', active: () => screens.anyOpen, run: () => screens.press(), second: () => screens.pressSecond() },
          {
            // An open library book has the screen: E, Enter or X presses the
            // page the controller points at, as A and Space do in `tick`.
            name: 'bookReader',
            active: () => this.bookReader.isOpen,
            run: () => this.bookReader.pressFocused(),
          },
          {
            // The phone held up: E, Enter or Y takes the photo, as Space, A, P and LB do in `Selfie.control`.
            name: 'selfie',
            active: () => this.selfie !== null,
            run: () => this.selfie?.shoot(),
          },
          {
            // Sat at the hotel telly, the view on its screen: E, Enter or X
            // presses the remote's highlighted button, as A and Space do in
            // `SuiteTv.update` (Jim, 21 Dec 2026: "hitting the action button
            // should change channel"). Nothing is selectable while she sits.
            name: 'tvRemote',
            active: () => this.tvWatch !== null,
            run: () => this.tvWatch?.pressFocused(),
          },
          {
            name: 'ferrisEndCard',
            active: () => this.world.ferrisWheel.cardDismissable,
            run: () => this.world.ferrisWheel.dismissCard(),
          },
          {
            // Under her hand, and a far better affordance than any chip — see
            // the panel's own wiring above.
            name: 'liftPanel',
            active: () => this.liftPanel.awaitingPress,
            run: () => this.liftPanel.pressFocused(),
          },
          {
            name: 'hotelLiftPanel',
            active: () => this.hotelLiftPanel.awaitingPress,
            run: () => this.hotelLiftPanel.pressFocused(),
          },
          // On a ride's platform its chip can be up as well, and then E is the chip's.
          ...this.rideLiftPanels.map((panel, i) => {
            const lift = this.world.rideLifts.all[i]!;
            return liftPressClaim(`rideLiftPanel:${i}`, panel, (id) => lift.ownsZone(id), this.selection, () => this.player.riding);
          }),
          {
            // Up a tree: `player.riding` is true, so nothing is selectable and
            // there is no chip for this to disagree with. This is the
            // double-fire hazard from #103, now impossible — climbing is a zone
            // action, coming down is this, and the key has one reader.
            name: 'treeDescend',
            active: () => this.treeClimbing.playerPeeking,
            run: () => this.treeClimbing.requestDescend(),
          },
        ] satisfies readonly InteractClaim[],
        this.selection,
      ),
    );

    // The chips themselves, floating over the selected item.
    this.actionChips = new ActionChips(
      uiRoot,
      this.selection,
      () => this.view,
      () => this.player.riding,
      this.player,
      this.hud.menuRow,
    );
    this.addSystem(this.actionChips);
    // The chips are the call to action, one label among the park's labels —
    // the manager decides whether they are drawn (`ui/LabelManager.ts`).
    this.world.labels.add(this.actionChips);

    // Registered last of the systems, and it has to be: it draws the pick
    // `selection` has just made this frame, so the outline can never point
    // somewhere different from the chips naming the action.
    this.highlights = new Highlights(this.engine.scene, {
      selected: () => this.selection.selected,
      pointedAt: () => this.selection.pointedAtSelected,
      blocked: () => this.selectionBlocked(),
    });
    this.addSystem(this.highlights);

    // The autosave. Not an `addSystem` registration on purpose — it is a
    // `setInterval`, so it fires *between* frames rather than inside `tick()`.
    // Everything it needs is a closure over what it must never write during:
    // a mini-game entrance or exit wipe, an iris carrying her between spaces,
    // or a ride driving the character. See `SaveSystem`.
    this.saveSystem = new SaveSystem({
      // In the air, the spot she will come down on: a save is somewhere to stand.
      position: () => this.player.feetSurfaceAt(this.savedFeet),
      facing: () => this.player.facing,
      canSave: () => !this.miniGames.active && !this.transitions.wiping && !this.player.riding,
    });

    this.frameContext = {
      dt: 0,
      timeScale: 1,
      elapsed: 0,
      frame: 0,
      input: this.input,
      playerPosition: this.player.position,
      cameraForward: this.camera.forward,
    };

    this.engine.onResize((width, height) => {
      this.camera.resize(width, height);
      this.world.train.rideView?.resize(width, height);
      this.world.coaster.rideView?.resize(width, height);
      this.world.railRace.rideView?.resize(width, height);
      this.world.ferrisWheel.resize(width, height);
      this.world.balloon?.resize(width, height);
      this.world.fireworks?.resize(width, height);
      for (const ride of this.world.thrillRides) ride.resize(width, height);
      this.world.building.resizeRideCameras(width, height);
      this.world.hotel.resizeCinematic(width, height);
      // Where the subtitles and the remote go changes as the phone turns: the telly and its audience follow them.
      this.tvWatch?.frameIn(this.tvSubtitles.layout());
      this.sky.setAspect(width / Math.max(1, height));
      // **Drawn again at once, at the new size.** Resizing the drawing buffer
      // clears it, and this runs after the frame's own draw and before it is
      // painted, so her half of the screen would show black for a frame each
      // time the map opens or shuts beside her (16 Dec 2026) or the phone
      // turns. Not while a cover is held over a view still warming: none of
      // the canvas shows then, and the hold owns which frames draw.
      if (this.started && !this.revealHold.holding && !this.miniGames.hidesPark) this.drawBetweenBands(this.noteView());
    });
    this.world.train.rideView?.resize(window.innerWidth, window.innerHeight);
    this.world.balloon?.resize(window.innerWidth, window.innerHeight);
    this.world.fireworks?.resize(window.innerWidth, window.innerHeight);
    for (const ride of this.world.thrillRides) ride.resize(window.innerWidth, window.innerHeight);
    // The slide's two cameras, fitted once at boot as well as on every resize.
    // Its **trackside** camera is built in `Building`'s constructor rather than
    // on boarding, so on a window that never resizes it would otherwise render
    // the whole ride at the 1:1 aspect it was constructed with.
    this.world.building.resizeRideCameras(window.innerWidth, window.innerHeight);
    this.world.hotel.resizeCinematic(window.innerWidth, window.innerHeight);

    // A ride's camera, wiped to (Decision 4 C2): the iris closes, the view is
    // swapped, it opens. The override is the third render state Decision 1
    // specified — render() swaps cameras, nothing else changes. Her own model
    // hides while the eye is in her head. First person is no longer wiped into
    // or out of (`rideSweep` below); this is for the chase rides — the Rail
    // Race, the slide, whose boarding is itself a change of space — and for a
    // let-go or a ferris ride left in the sky, which put her down far from
    // where the view was.
    // `cut` is the ride's own part of the swap — whatever it must not change
    // until the iris is shut (a ride's new lights, its car and sky show), run
    // first thing at the midpoint so the view the iris holds for is complete.
    // `camera` may be asked for at the midpoint rather than handed over at
    // the press — a ride whose car `cut` builds (the ferris wheel) has no
    // camera until then.
    const rideCamera = (
      camera: import('three').PerspectiveCamera | null | (() => import('three').PerspectiveCamera | null),
      playerStaysVisible = false,
      cut?: () => void,
    ) => {
      this.transitions.irisWipe(() => {
        cut?.();
        const view = typeof camera === 'function' ? camera() : camera;
        this.cameraOverride = view;
        this.player.group.visible = view === null || playerStaysVisible;
      });
    };
    // **Into and out of first person, moving** (Jim, 19 Dec 2026: *"everywhere
    // else we go to first person should transition"*, as the Skyride does): the
    // view glides from the park's camera into her eyes in the seat, and back
    // out to the park's camera on her when she gets off (`sweepView`). `cut`
    // runs first, at once — there is no shut iris to wait for.
    const rideSweep = (camera: PerspectiveCamera | null, cut?: () => void): void => {
      cut?.();
      if (camera) {
        this.sweepView(camera, 'to', RIDE_SWEEP_SECONDS);
        return;
      }
      if (this.cameraOverride === null) {
        this.player.group.visible = true;
        return;
      }
      this.sweepView(null, 'from', RIDE_SWEEP_SECONDS);
    };
    this.world.train.onRideChange = (riding) =>
      rideSweep(riding ? (this.world.train.rideView?.camera ?? null) : null);
    // The Skyride: seen getting in and out (Jim, 19 Dec 2026), not wiped —
    // `advanceCruiserShot`. Only a let-go mid-ride still wipes, as she is put
    // down far from where the car was.
    this.world.coaster.onRideChange = (riding, home) => {
      if (riding) {
        this.cruiserZoom = this.cruiserWalking ? this.cruiserZoom : this.camera.targetZoom;
        if (this.world.coaster.boardingShot) {
          this.cruiserShot = 'in';
          // Stood on the deck by the deep link: the camera is where she is now.
          if (this.camera.focusPoint.distanceTo(this.player.position) > 6) this.camera.snapToPlayer(this.player.position);
          this.cruiserClose = Math.max(this.cruiserZoom, this.camera.zoomToFit(CRUISER_CLOSE_HALF_WIDTH, CRUISER_CLOSE_HALF_HEIGHT, 0));
        } else {
          rideSweep(this.world.coaster.rideView?.camera ?? null);
        }
        return;
      }
      if (home) {
        this.cruiserHome();
        return;
      }
      this.cruiserShot = null;
      this.camera.setZoomTarget(this.cruiserZoom);
      rideCamera(null);
    };
    this.world.coaster.onOut = (way) => this.walkOffTheCruiser(way);
    // The hot air balloon: seen getting in and out as the Skyride is
    // ({@link advanceBalloonShot}), through the same `RideGlide`. Let go
    // mid-flight, she is put down on the deck behind the iris.
    const balloon = this.world.balloon;
    if (balloon) {
      balloon.onJumpOut = () => this.balloonJumped();
      balloon.onViewCut = () => {
        this.cameraOverride = balloon.viewCamera;
        this.player.group.visible = balloon.showsHer;
      };
      balloon.onRideChange = (riding, home) => {
        if (riding) {
          this.balloonZoom = this.camera.targetZoom;
          this.balloonShot = 'in';
          // Stood on the deck by the deep link: the camera is where she is now.
          if (this.camera.focusPoint.distanceTo(this.player.position) > 6) this.camera.snapToPlayer(this.player.position);
          this.balloonClose = Math.max(this.balloonZoom, this.camera.zoomToFit(BALLOON_CLOSE_HALF_WIDTH, BALLOON_CLOSE_HALF_HEIGHT, 0));
          return;
        }
        if (home) {
          this.balloonHome();
          return;
        }
        this.balloonShot = null;
        this.camera.setZoomTarget(this.balloonZoom);
        this.transitions.irisWipe(() => {
          this.cameraOverride = null;
          this.player.group.visible = true;
          this.camera.snapToPlayer(this.player.position);
        });
      };
    }
    // The fireworks: everything that changes — the evening, the children, her
    // place on the bench, the camera — changes behind the shut iris, both ways.
    // The cuts between shots are the show's own, all through its one camera.
    const fireworks = this.world.fireworks;
    if (fireworks) {
      fireworks.onShowChange = (on, cut) => {
        this.tapNavigator.cancel();
        this.transitions.irisWipe(() => {
          cut();
          this.cameraOverride = on && fireworks.isRiding ? fireworks.camera : null;
          this.foliageFade.resting = this.cameraOverride !== null;
          if (!on) this.camera.snapToPlayer(this.player.position);
        });
      };
    }
    // The rollercoaster and the log flume (#1073): the view glides into her
    // eyes in the seat and out again, and between the two the ride cuts it
    // itself, all through its one camera — so a cut only says whether she is
    // to be drawn in the new shot.
    for (const ride of this.world.thrillRides) {
      ride.onRideChange = (riding) => {
        this.tapNavigator.cancel();
        rideSweep(riding ? ride.camera : null);
      };
      ride.onSwept = () => this.tapNavigator.cancel();
      ride.onCut = (showsHer) => {
        if (this.cameraOverride === ride.camera) this.player.group.visible = showsHer;
      };
    }
    // The ginormous slide, ridden **chase** since 5 August 2026 (REQUIREMENTS
    // §9) — so, like the Rail Race, it passes `playerStaysVisible` and she is
    // not hidden. Reading the flag off the ride rather than writing `true` here
    // is what keeps the camera and the visibility one decision: a ride that
    // ever goes back to first person changes one field, not two files.
    //
    // **`rideCameraNow`, not `rideView.camera`.** Since 6 August the ride cuts
    // between a chase camera and trackside ones, and which shot it opens on is
    // the shot plan's business (`world/slide/cameras.ts`) — asking the ride
    // keeps that one decision in one place, so changing the opening shot does
    // not also mean editing this file.
    //
    // **Off it into the balls, no wipe** (Jim, 14 December 2026: *"she just
    // appears at the bottom of the slide, not like a real physics model slowed
    // down by the balls"*). Her body came to rest in the pit and she gets up
    // where she lies (`Player.getUpFrom`): there is nothing to hide, and a wipe
    // over it is what made her seem to appear there. The camera glides from the
    // ride's last shot back to her own ({@link glideHome}). Only a ride that
    // ended somewhere else — in the chute — still wipes, over the put-down.
    this.world.building.onRideChange = (riding, inTheBalls) => {
      if (!riding && inTheBalls) {
        this.glideHome();
        return;
      }
      rideCamera(
        riding ? this.world.building.rideCameraNow : null,
        this.world.building.playerStaysVisible,
      );
    };
    // **Mid-ride, a hard cut** — no wipe, deliberately. A real on-ride video
    // cuts between the cart cam and the trackside cameras, and an iris here
    // would turn each of the ride's five edits into a blink. `slide/cameras.ts`
    // sets out why a blend would be worse still.
    this.world.building.onRideCameraCut = (camera) => {
      // Only once a ride camera is actually what we are rendering with. The
      // ride starts a frame or two before `onRideChange`'s wipe reaches its
      // midpoint, and cutting into the ride before then would show through the
      // closing iris while the player is still on the roof.
      if (this.cameraOverride === null) return;
      this.cameraOverride = camera;
    };
    this.world.railRace.onRideChange = (riding, cut) =>
      rideCamera(
        riding ? (this.world.railRace.rideView?.camera ?? null) : null,
        this.world.railRace.playerStaysVisible,
        cut,
      );
    // The hotel's own camera moments — the food close-up, a picture on the
    // wall, the view out of a fiftieth-floor window (`hotel/cinematic.ts`).
    //
    // **Set directly, with no iris wipe**, exactly as `onRideCameraCut` above
    // does: these are gentle push-ins and a wipe would turn each one into a
    // blink. That is safe because the shot's first frame is the iso camera's
    // own position and aim, so the instant control changes hands nothing on
    // screen moves. Her model stays visible throughout — for two of the three
    // she is the subject.
    this.world.hotel.onCinematic = (camera) => {
      this.cameraOverride = camera;
    };
    // Her walk-in wardrobe: walking into it opens her clothes.
    this.world.hotel.onWardrobe = () => this.openWardrobe();
    // The suite's telly (Jim, 20 Dec 2026): sat down, the view sweeps into
    // her eyes (the RideGlide every first-person way in uses, dissolving her
    // as it arrives, all but the remote in her hand, which then floats to the
    // screen's bottom corner); up again, it sweeps
    // back out to her. Behind the deep link's iris it cuts instead — nothing
    // to sweep from.
    this.world.hotel.onTvWatch = (watch) => {
      this.tvWatch = watch;
      if (watch) {
        this.tapNavigator.cancel();
        // The subtitles first, so the telly is framed in the part of the
        // window they and the remote leave (`SuiteTv.frameIn`) before the
        // view goes there.
        this.tvSubtitles.open(watch.subtitles);
        watch.frameIn(this.tvSubtitles.layout());
        if (watch.instant) {
          this.cameraOverride = watch.camera;
          this.player.group.visible = false;
        } else this.sweepView(watch.camera, 'to', RIDE_SWEEP_SECONDS);
        this.advanceTvFade();
        return;
      }
      this.tvSubtitles.close();
      this.selection.clearCursor();
      if (this.cameraOverride !== null) this.sweepView(null, 'from', RIDE_SWEEP_SECONDS);
      else this.player.group.visible = true;
    };
    // The planetarium's show: her view goes up into the dome, and comes back
    // to her when she gets up. Behind a link's iris it cuts.
    this.world.planetarium.walker = this.world.rideLifts.walker;
    // And feeding time at the Penguin House, the same way.
    const throughHerEyes = (camera: PerspectiveCamera | null): void => {
      if (camera) {
        this.tapNavigator.cancel();
        if (this.transitions.wiping) {
          this.cameraOverride = camera;
          this.player.group.visible = false;
        } else this.sweepView(camera, 'to', RIDE_SWEEP_SECONDS);
        return;
      }
      this.selection.clearCursor();
      if (this.cameraOverride !== null) this.sweepView(null, 'from', RIDE_SWEEP_SECONDS);
      else this.player.group.visible = true;
    };
    this.world.planetarium.onWatch = throughHerEyes;
    this.world.penguinHouse.onWatch = throughHerEyes;
    this.world.penguinHouse.screenIsTaken = () => this.panelIsOpen();
    // The park tour on that telly is the real park, drawn live: the sky, then
    // the world, through the show's camera — culled for it, then put back for
    // the game's own view, which is drawn straight after.
    this.world.hotel.tvParkView = {
      available: () => this.world.parkDrawn,
      draw: (renderer, camera, target) => {
        const scene = this.engine.scene;
        camera.updateWorldMatrix(true, false);
        chooseBridgeLevels(scene, camera);
        chooseFarScenery(scene, camera);
        this.world.building.ballPit.chooseFor(camera, false);
        this.world.dayNight.fitFogTo(camera, 1);
        this.world.dayNight.fitShadowsTo(camera, 1);
        cullCrowdsFor(scene, camera, this.world.dayNight.keyLight);
        this.sky.setView(skyViewFor(camera, this.camera.forward));
        renderer.setRenderTarget(target);
        renderer.clear(true, true, true);
        renderInked(renderer, scene, camera, undefined, () => this.sky.render(renderer, camera, true));
        const own = this.view;
        own.updateWorldMatrix(true, false);
        chooseBridgeLevels(scene, own);
        chooseFarScenery(scene, own);
        this.world.building.ballPit.chooseFor(own, false);
        this.world.dayNight.fitFogTo(own, this.aloft(own));
        this.world.dayNight.fitShadowsTo(own, this.aloft(own));
        cullCrowdsFor(scene, own, this.world.dayNight.keyLight);
        this.sky.setView(skyViewFor(this.ownView, this.camera.forward));
      },
      warm: (renderer, camera, target) => {
        const previous = renderer.getRenderTarget();
        renderer.setRenderTarget(target);
        try {
          return renderer.compileAsync(this.engine.scene, camera).then(() => undefined);
        } finally {
          renderer.setRenderTarget(previous);
        }
      },
    };
    this.world.ferrisWheel.touch = isTouchDevice();
    this.world.ferrisWheel.onRideChange = (riding, cut) => {
      const wheel = this.world.ferrisWheel;
      if (riding) {
        // Its car, its friends and its lights are built at once (`cut`), and
        // the view held where it is while they are warmed
        // (`core/viewWarmup.ts`) — the iris used to cover both — then it is
        // her eyes in the car. A cut, not a glide: she looks out of the gate,
        // so any way round to her eyes goes through the rims and the legs. The
        // view has come in close on her by now (`KeeperTalk`'s `in`).
        // `cut` first: the car it builds is where her eyes are.
        cut?.();
        this.cameraOverride = wheel.rideView?.camera ?? null;
        this.player.group.visible = false;
        void this.revealHold.request('ferris');
        return;
      }
      // Off at the foot of the wheel: close on her standing in front of it, and
      // the view draws back; a cut for the same reason, the ride's car and sky
      // put away with it.
      if (wheel.carAtTheFoot && this.cameraOverride !== null) {
        wheel.hideRide();
        this.cameraOverride = null;
        this.player.group.visible = true;
        // Off again before they were all in her backpack, they stood where she had left them.
        this.parade.formUpAroundHer();
        this.camera.snapToPlayer(this.player.position);
        const zoom = this.camera.targetZoom;
        this.camera.snapZoomTarget(Math.max(zoom, this.camera.zoomToFit(CRUISER_CLOSE_HALF_WIDTH, CRUISER_CLOSE_HALF_HEIGHT, 0)));
        this.camera.setZoomTarget(zoom);
        return;
      }
      // Getting *off* needs the teardown to happen at the wipe's midpoint,
      // where the camera swaps and the iris is shut — not before it, which left
      // the closing half of the wipe looking through the gondola's camera at
      // 340 m with the gondola already gone. `rideCamera` cannot express that,
      // so this one spells the wipe out.
      this.transitions.irisWipe(() => {
        this.cameraOverride = null;
        this.player.group.visible = true;
        this.world.ferrisWheel.hideRide();
        this.parade.formUpAroundHer();
      });
    };
    const chooseCar = (last: CarKind | null, pick: (kind: CarKind) => void, answered: (chose: boolean) => void): (() => void) => {
      this.choosingCar?.();
      const shut = askWhich(uiRoot, {
        label: QUESTION,
        question: QUESTION,
        aside: true,
        choices: CAR_KINDS.map((kind) => ({ id: kind, name: CAR_NAMES[kind], thing: carPicture(kind), fallback: 'ferris' })),
        start: last,
        onPick: (kind) => {
          this.choosingCar = null;
          pick(kind);
          answered(true);
        },
        onBack: () => {
          this.choosingCar = null;
          answered(false);
        },
      });
      this.choosingCar = shut;
      return () => {
        this.choosingCar = null;
        shut();
      };
    };
    this.world.ferrisWheel.walkingIn = () => this.boothTalk?.walkingIn ?? false;
    this.world.ferrisWheel.held = () => this.boothTalk?.playing?.phase === 'in';
    this.world.ferrisWheel.onChoose = (last, pick) => {
      if (this.boothTalk) this.boothTalk.start((answered) => chooseCar(last, pick, answered));
      else chooseCar(last, pick, () => {});
    };
    // The ride raises moments and knows nothing about the DOM; this is the only
    // place the two meet, in the same idiom as the Rail Race's `onRaceMoment`.
    // The HUD is built on boarding and torn down on landing rather than kept
    // around: it is ninety seconds of a park you can play in for hours.
    this.world.ferrisWheel.onMoment = (moment) => {
      switch (moment.kind) {
        case 'start':
          this.ferrisHud?.dispose();
          this.ferrisHudHost.hidden = false;
          // Appends its own layer; the X above is a sibling and survives.
          this.ferrisHud = createRideHud(this.ferrisHudHost);
          break;
        case 'shout':
          this.ferrisHud?.shout(moment.text, moment.seconds);
          break;
        case 'stick':
          this.ferrisHud?.setStick(moment.stick);
          break;
        case 'card':
          this.ferrisHud?.showCard(moment.title, moment.line, moment.hint);
          break;
        case 'end':
          this.ferrisHud?.dispose();
          this.ferrisHud = null;
          this.ferrisHudHost.hidden = true;
          break;
      }
    };
    // No stall may open while a ride has her — see `MiniGameHost.riding`.
    this.miniGames.riding = () => this.player.riding;
    // Every booth's chip, wired to the framework that runs what is behind it.
    this.world.stalls.onEnter = (stallId) => this.intoBooth(stallId);
    // The Rail Race has no booth: its prompt is on its station's platform, and
    // goes through the same gate by the ride's id (`World.boardStallRide`).
    this.world.railRace.onPlatformPress = () => this.miniGames.enter('railRacer');
    this.miniGames.boardRide = (stallId) => {
      // The rides a booth sells — `World.boardStallRide` is the one owner.
      const ride = this.world.boardStallRide(stallId);
      if (ride !== null) return ride;
      // The ginormous slide is not a stall — you reach it by climbing the
      // castle — so these two ids exist only for its deep links, which is the
      // difference between QA testing the ride and QA testing the stairs.
      if (stallId === 'ginormousSlide') return this.world.building.requestBoardSlide(false);
      if (stallId === 'shirtStall') return this.enterShirtStall();
      if (stallId === 'drawShirt') return this.openShirtDrawing(() => true); // Its link, before the park is shown.
      if (stallId === 'slideSteps') return this.world.building.requestSlideSteps();
      if (stallId === 'ginormousSlideWithGrownUp') {
        return this.world.building.requestBoardSlide(true);
      }
      // The same ride with **a line of companions already hers**, for #507.
      // The pets coming down the chute behind her are the whole of that fix,
      // and one animal is not a line — a single starting pet would show the
      // lead gap and nothing about the spacing *between* companions, which is
      // half of what this fixes. Granted through the store's own catch, the
      // roof garden's route into the parade, so what rides down is a real
      // parade rather than a stand-in.
      //
      // **Three are granted here and four ride**, because the character creator
      // already gave her a starting pet, following her from the first
      // frame (`grantFree`'s other caller). That is the better test rather than
      // an accident: an extra body means the chain is solved one link deeper
      // than `check:pet-slide`'s own three. If a starting pet ever *is* one of
      // these three, `givePetOnce` reuses it and three ride — which is the
      // wanted behaviour, not a special case.
      if (stallId === 'ginormousSlideWithPets') {
        // `givePetOnce`, because somebody will paste this link twice and
        // six animals would trail her. The store owns "already got one" — an
        // ownership test written here would be a second description of it.
        // Quietly: a deep link's stand-ins, not finds, so no Cute-o-dex reveal.
        gameStore.quietly(() => {
          for (const id of ['pet.kitten', 'pet.bunny', 'pet.mouse']) {
            const spec = shopItem(id);
            if (spec) gameStore.givePetOnce(spec);
          }
        });
        return this.world.building.requestBoardSlide(false);
      }
      // Beside the two about to fly, with a jet pack of her own on.
      if (stallId === 'myJetpack') {
        const spec = shopItem('gear.jetpack');
        if (spec) gameStore.quietly(() => gameStore.setWornJetpack(gameStore.givePetOnce(spec).uid));
        return this.world.boardStallRide('jetpacks') ?? false;
      }
      // Not a ride: the hotel's front door, for its deep link.
      if (stallId === 'hotelLobby') return this.world.hotel.requestEnterLobby();
      // Not a ride either: the keychain stall's picker, for its own deep
      // link — `KeychainShop.requestOpen`'s own doc comment names this as
      // its entry point, mirroring `hotelLobby` above.
      if (stallId === 'chipStall') return this.world.chipStall.requestOpen();
      if (stallId === 'keychainStall') return this.world.keychainShop.requestOpen();
      // …and the face-painting stall's picker, for `/face-paint`.
      if (stallId === 'facePaintStall') return this.world.facePaintStall.requestOpen();
      // Not a ride either: a guest-floor bathroom, for its deep link (#281).
      // `hotelBathroom` keeps its original target (Floor 1, `BREAKFAST`) for
      // link stability; the other three reach the lobby's, garden's and
      // ocean floor's own rooms, now that each is a real room worth QA'ing
      // on its own rather than a nook that always looked the same shape.
      if (stallId === 'hotelBathroom') return this.world.hotel.requestEnterBathroom();
      if (stallId === 'hotelBathroomLobby') return this.world.hotel.requestEnterBathroom(LOBBY);
      if (stallId === 'hotelBathroomGarden') return this.world.hotel.requestEnterBathroom(GARDEN_FLOOR);
      if (stallId === 'hotelBathroomOcean') return this.world.hotel.requestEnterBathroom(OCEAN_FLOOR);
      // Not a ride either: the hotel's breakfast room, seated, for #276's
      // clipped action-chip-row deep link.
      if (stallId === 'hotelBreakfast') return this.world.hotel.requestEnterBreakfast();
      // …and the lobby café's, sat at the chair that used to trap her.
      if (stallId === 'hotelCafe') return this.world.hotel.requestEnterCafe();
      // Not a ride either: the guest suite, for its own deep link — see
      // `Hotel.requestEnterSuite`.
      if (stallId === 'hotelSuite') return this.world.hotel.requestEnterSuite();
      // …and her own bedroom in it, in front of her walk-in wardrobe.
      if (stallId === 'hotelWardrobe') return this.world.hotel.requestEnterWardrobe();
      // …or already in it, being dressed: the view sweeps in to her there.
      if (stallId === 'hotelDressing') return this.world.hotel.requestEnterDressing();
      // …and its lounge, sat on the telly sofa with the telly on.
      if (stallId === 'hotelTv') return this.world.hotel.requestEnterTv();
      // …and the pets' wardrobe behind her bed, a pet sent to choose at once.
      if (stallId === 'hotelPetWardrobe') return this.world.hotel.requestEnterPetWardrobe();
      // Not a ride either: the Reptile House's front door from outside
      // (`/reptile-house-door`) — on the forecourt while the park has no plot
      // for the building. The hall itself (`/reptile-house`) is its own
      // `DeepLink` kind, `enterReptileSpawn`, never a stall id.
      if (stallId === 'reptileHouseDoor') return this.world.reptileHouse.requestEnterDoor();
      // The Tortoise Ride (`/tortoise-ride`): into the hall and onto the shell.
      if (stallId === 'reptileTortoiseRide') return this.world.reptileHouse.requestTortoiseRide();
      // Not a ride either: the Library's front door from outside
      // (`/library-door`), #716. The reading room is its own `DeepLink` kind,
      // `enterLibrarySpawn`, never a stall id.
      if (stallId === 'libraryDoor') return this.world.library.requestEnterDoor();
      // The Library's secret den (`/library-den`, #719): just inside its
      // doorway, the shelf open. The link skips the find, so it leaves no
      // durable mark — typed on Eleri's machine it must not hand her the
      // Dragon friend card (the `?pets` and `/book` rule).
      if (stallId === 'libraryDen') {
        makeSessionUnsavable();
        return this.world.library.requestEnterDen();
      }
      // Not a ride either: the arcade's coin-door from outside
      // (`/arcade-door`), #791. The room itself is its own `DeepLink` kind,
      // `enterArcadeSpawn`, never a stall id.
      if (stallId === 'castleDoor') return this.world.building.requestAtDoor();
      if (stallId === 'arcadeDoor') return this.world.arcade.requestEnterDoor();
      if (stallId === 'planetariumDoor') return this.world.planetarium.requestEnterDoor();
      if (stallId === 'penguinHouseDoor') return this.world.penguinHouse.requestEnterDoor();
      // Not rides either: the bottom door of the lift up to each ride's deck
      // (`/skyride-lift`, `/rail-race-lift`).
      if (stallId === 'skyrideLift') return this.world.rideLifts.requestAtLift(this.world.coaster.lifts.entry);
      if (stallId === 'railRaceLift') return this.world.rideLifts.requestAtLift(this.world.railRaceLift);
      return false;
    };

    // The Rail Race's framing — the 3-2-1, the lap, the level choice and the
    // card at the end. `RailRace` raises moments and knows nothing about the
    // DOM; this is the only place the two meet, in the same idiom as
    // `onRideChange` above.
    //
    // The HUD is also the *touch controls on a phone*: `screenIsBusy()` hides
    // the normal on-screen buttons while a ride has hold of you, so without
    // this the race would have no control at all on the device it is most
    // likely played on. Two separate signals now, not one hold button — see
    // `RaceHud`'s own header for how its single pad tells a tap from a
    // drag-down-and-hold.
    this.world.railRace.takeTouchBoostPresses = () => this.raceHud.takeBoostPresses();
    this.world.railRace.touchDucking = () => this.raceHud.ducking;
    this.world.railRace.onHidden = (at) => this.raceHud.pointAtHer(at);
    this.raceHud.onChooseLevel = (level) => this.world.railRace.chooseLevel(level);
    this.world.railRace.onRaceMoment = (moment) => {
      switch (moment.kind) {
        case 'start':
          // `setShown(true)` before `setRacers`: hiding is what disposes the
          // strip, so building it first would throw it away again.
          this.raceHud.setShown(true);
          this.raceHud.setRacers(moment.racers);
          break;
        case 'levelSelect':
          this.raceHud.setLevelSelect(moment.shown);
          break;
        case 'controls':
          this.raceHud.flashControlsTip();
          break;
        case 'standings':
          this.raceHud.setStandings(moment.order);
          break;
        case 'count':
          this.raceHud.setCount(moment.text);
          break;
        case 'lap':
          this.raceHud.setLap(`Lap ${moment.lap} of ${moment.of}`);
          break;
        case 'bonk':
          this.raceHud.flashBonk();
          break;
        case 'finish':
          this.raceHud.setLap(null);
          break;
        case 'result':
          this.raceHud.setBanner(moment.won ? 'won' : 'lost');
          break;
        case 'end':
          this.raceHud.setShown(false);
          break;
      }
    };

    // **On the bus from the very first frame drawn**, not eased towards it.
    // `player.position` is wherever she genuinely is by now — her seat, if the
    // cat bus is bringing her in (see the spawn block above) — and
    // `snapToPlayer` skips the follow smoothing outright rather than shortening it, so there
    // is no opening pan across a park she has not arrived at yet.
    this.camera.snapToPlayer(this.player.position);
    // `?perf=1` — the frame counted and shown (120 fps plan, step 0; see
    // `core/perfProbe.ts`). Without the flag the loop calls `tick` directly,
    // exactly as it always has: nothing is constructed, nothing is wrapped.
    //
    // `?clock=<seconds>` — the world at one moment, the same on every machine
    // (`core/checkClock.ts`, `check:cull-audit`). Without the flag the frame is
    // `tick` exactly as it always was.
    const clockStopAt = checkClockRequested();
    this.checkClock = clockStopAt === null ? null : new CheckClock(clockStopAt);
    // Route-finding's budget is the wall clock's: a slower machine answers a child's route some steps later (`core/checkClock.ts`).
    if (this.checkClock) this.routes.budgetMs = Number.POSITIVE_INFINITY;
    const frame = this.checkClock ? (tick: LoopTick) => this.checkClockFrame(tick) : (tick: LoopTick) => this.tick(tick);
    this.loadItemCull();
    const stuck = (error: unknown): void => {
      this.stop();
      showProblem('the game failed on every frame', { error });
    };
    setProbe(() => this.crashProbe());
    // Kept the moment she finds it, not up to five seconds later. After the
    // call that filed it has finished, so a price paid with it is in the save too.
    gameStore.onCollect((id) => {
      note(`found ${id}`);
      queueMicrotask(() => this.saveSystem.flush());
    });
    const tools = perfTools();
    if (tools) {
      const probe = new tools.PerfProbe(this.engine.renderer, () => this.perfContext(), () => this.perfDetail());
      this.perfProbe = probe;
      this.perfOverlay = new tools.PerfOverlay(probe);
      // A part landing is the next frame's news (`core/perfAttribution.ts`).
      watchLazyParts((name, event) => probe.attribution.noteLazyPart(name, event));
      this.loop = new Loop((tick) => {
        this.beginEngineFrame();
        probe.begin();
        frame(tick);
        probe.end(spaceAt(this.player.position.x, this.player.position.z), this.revealHold.holding);
        this.engine.endFrame();
      }, stuck);
    } else {
      this.loop = new Loop((tick) => {
        this.beginEngineFrame();
        frame(tick);
        this.engine.endFrame();
      }, stuck);
    }
  }

  /** `?clock=` — the world's time, held and stepped (`core/checkClock.ts`); `null` without the flag. */
  private readonly checkClock: CheckClock | null;

  /**
   * One display frame under `?clock=`: the world stepped as far as it may go,
   * then drawn held. The clock does not step while anything the world waits
   * on runs on the wall clock — an iris (its midpoint is a `setTimeout`) or a
   * lazy part on its way.
   */
  private checkClockFrame(tick: LoopTick): void {
    this.checkClock?.frame(
      () => {
        if (this.transitions.wiping) return 'iris';
        if (lazyPartsFetching() > 0) return 'lazy part';
        // A cover held for its warm-up (`core/viewWarmup.ts`) swallows the
        // draw, and it lets go when the GPU process says its programs are
        // linked — wall-clock time. The world waits for it, so it is drawn
        // as it stands once the cover is let go, as after any other wait.
        if (this.revealHold.holding) return 'warm-up';
        return null;
      },
      // Each step a frame of its own, numbered as one: what is memoised per
      // frame (`currentZones`) must not carry from one step to the next.
      (dt, draw) => this.tick({ ...tick, dt, frame: (this.checkClockTicks += 1) }, draw),
    );
  }

  /** Ticks run under `?clock=`, steps and drawn frames alike — each one's frame number. */
  private checkClockTicks = 0;

  /** The `?perf=1` overlay, when the URL asked for it. */
  private perfOverlay: PerfOverlay | null = null;

  /**
   * The `?perf=1` probe, when the URL asked for it: told how long each frame
   * spent drawing and warming shaders (`core/perfAttribution.ts`). `null` — a
   * null check a frame — without the flag.
   */
  private perfProbe: PerfProbe | null = null;

  /** The space a continued save restored her to, for the `?perf=1` report; `null` for a fresh start. */
  private perfStartPlace: string | null = null;
  /**
   * `?perf=1`: whether the first frames were held for a warm park — a boot
   * with no bus ride, or one whose skip was pressed before its warm-up was done.
   */
  private perfFirstFramesHeld = false;

  /**
   * The copy-JSON's once-a-session facts (`PerfOverlay.report`): how the park
   * booted, and how its warm-up has gone. Asked only on a copy.
   */
  private perfDetail(): Record<string, unknown> {
    const warmup = this.parkWarmup;
    const seconds = (t: number): number | null => (t < 0 ? null : Math.round(t) / 1000);
    return {
      boot: {
        // Held means the first frames waited, behind the boot's cover, for
        // the whole park to be warm (`holdFirstFrames`); not held, the bus
        // ride had already warmed it.
        busRide: !this.perfFirstFramesHeld,
        firstFramesHeld: this.perfFirstFramesHeld,
        continuedSaveAt: this.perfStartPlace,
        path: location.pathname,
      },
      // The one warm-up (`boot/shaderWarmup.ts`) — behind the bus, or behind
      // the first cover over the park. `phase` is "done" before she can walk,
      // or something let a cover go early.
      parkWarmup: {
        phase: warmup.phase,
        readyAtS: seconds(warmup.readyAtMs),
        slicesDone: warmup.progress.done,
        slicesRemaining: warmup.progress.remaining,
        programsMade: warmup.programs.made,
        texturesUploaded: warmup.texturesUploaded,
        framesWorked: warmup.framesWorked,
        totalMs: Math.round(warmup.spentMs * 10) / 10,
        worstJobMs: Math.round(warmup.worstMs * 10) / 10,
        drawEverythingMs: Math.round(warmup.drawMs * 10) / 10,
        heldBudgetMs: HELD_WARMUP_BUDGET_MS,
      },
    };
  }

  /**
   * The quality governor's frame bracket (120 fps plan, step 17): `Engine`
   * times the frame and may change the pixel ratio here, before anything is
   * drawn. Adaptation pauses while a wipe covers the screen and when she
   * changes space — a room's first frames are slow for reasons pixels cannot
   * fix. See `core/adaptiveResolution.ts`.
   */
  private beginEngineFrame(): void {
    const { x, z } = this.player.position;
    this.engine.beginFrame(this.transitions.wiping, spaceAt(x, z));
  }

  /**
   * The GPU's name, asked for once. `gl.getParameter` for it is a synchronous
   * round trip to Chrome's GPU process, which waits behind whatever the GPU
   * has queued: asked on every overlay redraw (4 a second) it stalled the very
   * frames the overlay was measuring — 0.5 ms a call in the park, ~10 ms with
   * the sun shadow cache's extra passes queued (41.8 ms/s of `getParameter`
   * in a profile), enough to report 1–7 % missed 120 Hz frames that a probe
   * without the overlay did not see (0.2 %).
   */
  private perfGpuName: unknown = null;

  /** What a problem report says of the park (`core/blackBox.ts`), read every couple of seconds. */
  private crashProbe(): Record<string, unknown> {
    const { x, y, z } = this.player.position;
    const { memory, programs, render } = this.engine.renderer.info;
    return {
      seed: PARK_SEED_ASKED,
      space: spaceAt(x, z),
      at: [x, y, z].map((metres) => Math.round(metres * 10) / 10),
      riding: this.player.riding,
      miniGame: this.miniGames.active,
      dex: this.cuteODex.viewing ? 'up front' : this.cuteODex.isOpen,
      book: this.bookReader.isOpen,
      map: this.parkMap.isOpen,
      selfie: this.selfie !== null,
      pets: gameStore.get().inventory.filter((item) => item.following).length,
      fps: Math.round(this.loop.fps),
      buffer: [this.engine.canvas.width, this.engine.canvas.height],
      geometries: memory.geometries,
      textures: memory.textures,
      programs: programs?.length,
      triangles: render.triangles,
      canvases: Array.from(document.querySelectorAll('canvas'), (canvas) => `${canvas.width}x${canvas.height}`),
    };
  }

  /** What the perf overlay's JSON says about where and on what it was measured. */
  private perfContext(): Record<string, unknown> {
    const renderer = this.engine.renderer;
    const gl = renderer.getContext();
    if (this.perfGpuName === null) {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      this.perfGpuName = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    }
    return {
      space: spaceAt(this.player.position.x, this.player.position.z),
      riding: this.player.riding,
      clock: this.checkClock?.state() ?? null,
      // Whether a cover hides the frame: a measurement of the frames she
      // sees leaves out the ones under a shut curtain or iris.
      curtainShut: this.miniGames.curtainShut,
      holding: this.revealHold.holding,
      // Every shader program made so far, and how far the park's warm-up has
      // got: after the park is on screen the first must not move
      // (`check:served-no-midwalk-links`), and on a phone a number here that
      // grows mid-walk is a frame that waited for a link.
      programs: renderer.info.programs?.length ?? null,
      // What the last main pass's item culling did, and what it cost (`world/itemCull.ts`).
      itemCull: this.itemCull === null ? 'loading' : this.itemCull.enabled ? { ...this.itemCull.last } : 'off',
      parkWarmup: this.parkWarmup.phase,
      // The ground past the park: how often its cap has been chosen afresh, and
      // what checking it has cost in all (`world/farGround.ts`).
      farGround: this.world.farScenery.stats(),
      // The haze the last frame was drawn in: the park's own for the follow
      // camera, pushed out for one that has climbed (`world/heightFog.ts`).
      fog: fogDistances(this.engine.scene),
      gpu: this.perfGpuName,
      userAgent: navigator.userAgent,
      pixelRatio: renderer.getPixelRatio(),
      adaptiveResolution: this.engine.adaptiveResolution.state(),
      canvas: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      viewport: [window.innerWidth, window.innerHeight],
      hardwareConcurrency: navigator.hardwareConcurrency,
    };
  }

  /** Registers an extra per-frame system. Updated after the world, in order. */
  addSystem(system: GameSystem): void {
    this.systems.push(system);
  }

  /**
   * Every interactable in the park this frame, built once and shared.
   *
   * Three systems want this list now — tap-to-move, the action button and the
   * highlight system — and it is several hundred freshly-allocated zones,
   * because a couple of them move (the lift, the trampoline) and the flowers come
   * and go. Building it three times a frame was pure waste; the memo is keyed on
   * the frame counter, so everything inside one frame provably sees the same
   * list, and a tap arriving between frames sees the most recent one.
   */
  private currentZones(): readonly InteractZone[] {
    // In a car of the wheel there is nothing of the park in reach, and nothing to ask about.
    if (this.world.ferrisWheel.isRiding) return NO_ZONES;
    if (this.zoneCacheFrame !== this.frameContext.frame) {
      this.zoneCacheFrame = this.frameContext.frame;
      this.zoneCache = [
        ...this.world.interactZones(),
        ...this.treeClimbing.interactZones(),
        ...this.petPrompt.zones(this.frameContext.dt),
        ...this.snowPrompt.zones(),
      ];
    }
    return this.zoneCache;
  }

  /**
   * GitHub issue #309: a tap on `ui/ParkMap.ts` that landed on an attraction.
   *
   * Picks the zone the same way a 3D tap does — `world/interact.ts`'s
   * `pickInteractZone`, over the same `currentZones()` list the SELECTION
   * RULE itself reads — and hands it straight to `Selection.commitZone`,
   * which is the *existing* "walk there if far, run the action now if
   * close" machinery a chip commit already uses. Returns false for anything
   * that isn't a real, usable attraction (open ground, the castle's bare
   * facade, a sign) so `ParkMap` falls back to its own plain "walk here" —
   * this only ever narrows what the old flat refusal used to reject, never
   * widens what a tap can do.
   *
   * A zone with no `actions()` at all — the front door, the hotel's own
   * doorway — still counts as found: walking her to its `standX/standZ`
   * (the ordinary routed walk, same as any other tap-to-move) is the whole
   * of what "using" it means, because arriving is what fires the doorway's
   * own crossing trigger (`Building`/`Hotel`'s `checkDoorways`), not a chip.
   */
  private attractionNear(x: number, y: number, z: number): (() => void) | null {
    const zone = pickInteractZone(this.currentZones(), x, y, z);
    if (!zone) return null;
    // Its actions read when it is used, not when it was picked: from inside a
    // building that is once she is out of the door (#789), and what a zone
    // offers can depend on where she stands.
    return () => {
      const actions = zone.actions?.() ?? [];
      const primary = actions.find((action) => action.id === PRIMARY_ACTION) ?? actions[0];
      if (primary) this.selection.commitZone(zone, primary);
      else this.tapNavigator.navigateTo(zone.standX, standYOf(zone), zone.standZ);
    };
  }

  /**
   * **Where she is in the park, as the map sees it** (#789): her own feet out
   * in the park; inside a building, the door she would walk out of — its own
   * `wayOut`, the spot the door puts her on. `null` from a space no building
   * owns, or a building with no door into the park, so the map can refuse
   * rather than guess.
   */
  private whereInPark(): ParkStand | null {
    const { x, y, z } = this.player.position;
    const space = spaceAt(x, z);
    if (space === SPACE_GARDEN) return { x, y, z, facing: this.player.facing, inside: null };
    const building = this.world.buildingOf(space);
    const out = building?.wayOut() ?? null;
    return building && out ? { ...out, inside: building } : null;
  }

  /**
   * **Out of the building she is in, through its own front door** — the map's
   * pick from inside (#789). The building's `leaveNow`: its door's own change
   * of space and midpoint. `then` (the walk, or the attraction) runs once the
   * iris has opened on her standing at the door, after the frame's zone list is
   * forgotten — it was the room's, and the walk and the attraction it uses ask
   * the park's. Not if something else has her by then: she is no longer in the
   * park, or something is riding her.
   */
  private leaveBuilding(then: () => void): boolean {
    const { x, z } = this.player.position;
    const building = this.world.buildingOf(spaceAt(x, z));
    if (!building) return false;
    // No `tapNavigator.cancel()` here: a refused leave ("Not just now!") must
    // not drop a walk she was on, and an accepted one goes through
    // `SpaceManager.changeTo`, which cancels it (`cancelWalk`) itself.
    return building.leaveNow(() => {
      this.zoneCacheFrame = -1;
      const at = this.player.position;
      if (spaceAt(at.x, at.z) !== SPACE_GARDEN || this.player.riding) return;
      then();
    });
  }

  /**
   * True while an **attraction** has her — a ride posing the character, or a
   * curtain mini-game with the park frozen behind it. See `core/attraction.ts`
   * for why both terms are read back rather than set, and where the line
   * between a ride and a transition is drawn.
   *
   * Narrower than {@link uiOwnsTheScreen}, deliberately: that one also counts
   * the panels a child opened *from* the menu (a shop, the Cute-o-dex, the
   * what's-new card), and the menu button has no business vanishing because
   * somebody used it.
   */
  private attractionHasHer(): boolean {
    return attractionOwnsTheScreen({
      riding: this.player.riding,
      miniGameFrozen: this.miniGames.frozen,
    });
  }

  /**
   * True while a panel, a book, a ride or a mini-game owns the screen.
   *
   * One definition, shared by the action button, the sign reader and the
   * highlight system — three things that must agree about whether the park is
   * being played right now, and used to say it three times over.
   */
  private uiOwnsTheScreen(): boolean {
    return this.panelIsOpen() || this.player.riding;
  }

  private panelIsOpen(): boolean {
    return (
      this.shopping.uiOpen ||
      this.world.facePaintStall.uiOpen ||
      this.choosingCar !== null ||
      this.cuteODex.isOpen ||
      this.bookReader.isOpen ||
      this.whatsNew.isOpen ||
      this.selfie !== null ||
      this.shirtDrawing !== null ||
      this.miniGames.frozen ||
      this.invites.active ||
      this.boothTalk?.holds === true
    );
  }

  /**
   * **Takes a selfie** (#1072): the button at the top left, P, or LB. True if
   * one is being taken; anything that has her or the screen refuses it, and
   * nothing happens. The camera itself is `selfie/Selfie.ts`, fetched the first
   * time.
   */
  takeSelfie(): boolean {
    if (!this.selfieMayStart()) return false;
    SELFIE.load().then(
      ({ Selfie, RIDE_LENSES, asPerspective }) => {
        // She may have walked on to a ride while it was fetched.
        if (!this.selfieMayStart()) return;
        this.parkMap.close();
        this.petMenu.close();
        this.tapNavigator.cancel();
        this.camera.cancelLook();
        const ride = this.selfieRide();
        const holder = this.player.rideHolder;
        const inGame = this.miniGames.selfie;
        ride?.settle?.(true);
        const selfie = new Selfie({
          player: inGame?.subject ?? this.player,
          ...(ride ? { seat: { ...RIDE_LENSES[ride.kind], over: () => ride.settle?.(false), ...(ride.sky ? skyBehindHer(ride.sky) : {}) } } : {}),
          holding: () => (inGame ? this.miniGames.selfie?.subject === inGame.subject : this.player.rideHolder === holder && (ride !== null || !this.transitions.wiping)),
          makeRoom: (blocks) => this.world.npcs.makeRoom(blocks),
          // The ferris wheel draws the one in her car itself, and no pet drives a dodgem.
          companions: () => (inGame ? [] : ride?.kind === 'ferris' ? this.parade.companions.filter(({ uid }) => uid !== this.parade.frontOfLine()?.uid) : this.parade.companions),
          others: () => this.world.npcs.all.map((child) => ({ feet: child.position, height: child.drawnTop })),
          airy: () => this.world.seenNotSolid(),
          physics: this.world.physics,
          input: this.input,
          ui: this.selfieHost,
          home: () => (inGame && this.miniGames.selfie ? asPerspective(inGame.camera, inGame.subject.position, this.engine.aspect) : (this.cameraOverride ?? this.camera.camera)),
          aspect: () => this.engine.aspect,
          picture: (...how) => this.picture(...how),
          skin: () => gameStore.get().player.skinColour,
          night: () => !inGame && !this.world.playerInAnyInterior && this.world.dayNight.isNight,
          taken: (seen) => selfieTaken({ on: ride?.kind ?? null, being: inGame ? [] : this.selfieBeing(), seen }),
          finished: () => {
            this.selfie = null;
          },
        });
        this.selfie = selfie;
      },
      (error: unknown) => console.error('Land of Good Places: the selfie camera did not load', error),
    );
    return true;
  }

  /** How she and the park are, for the selfies that are of that. */
  private selfieBeing(): SelfieBeing[] {
    const { dayNight, weather, playerInAnyInterior: inside } = this.world;
    const being: SelfieBeing[] = [];
    if (this.player.eating.spicy?.isRed) being.push('red');
    if (!inside && dayNight.spaceFactor > 0.6) being.push('up in space');
    else if (!inside && Math.max(weather.mix.lying, weather.mix.snow) > 0.5) being.push('in the snow');
    return being;
  }

  /** `?selfie=1` on a ride's link: she holds the phone up by herself, `after` seconds from when there first could be one. */
  selfieSoon(after: number): void {
    let could = 0;
    const waiting = setInterval(() => {
      if (!this.selfieRide() || !this.selfieMayStart()) return;
      could += 0.25;
      if (could >= after && this.takeSelfie()) clearInterval(waiting);
    }, 250);
  }

  private selfie: import('./selfie/Selfie').Selfie | null = null;

  /** Her own T-shirt being drawn, over everything (`drawShirt/DrawShirt.ts`). */
  private shirtDrawing: import('./drawShirt/DrawShirt').DrawShirt | null = null;
  private readonly shirtPause = new OverlayPause();
  /** …and then seen on her, close. */
  private readonly shirtShot: ShirtShot;

  /** Opens the drawing screen; done, she has the T-shirt on and turns about in it. False if anything has her or the screen. */
  openShirtDrawing(mayOpen = (): boolean => !this.selfieRide() && this.selfieMayStart()): boolean {
    if (!mayOpen()) return false;
    const { outfitColour } = gameStore.get().player;
    void openDrawShirt(this.uiRoot, {
      cloth: outfitColour,
      look: playerLook,
      mayOpen,
      onDone: (cloth) => {
        this.shirtDrawing = null;
        this.shirtPause.sync(false);
        gameStore.setClothes({ shirtKind: 'mine', ...(cloth === outfitColour ? {} : { outfitColour: cloth, outfitArmsColour: cloth }) });
        this.rebuildPlayer();
        this.saveSystem.flush();
        this.shirtShot.begin((seen) => {
          if (seen) this.player.turnAbout();
          this.world.building.shops.shirts.praise(this.player);
        });
      },
    }).then((screen) => {
      if (!screen?.isOpen) return;
      this.parkMap.close();
      this.petMenu.close();
      this.tapNavigator.cancel();
      this.shirtDrawing = screen;
      this.shirtPause.sync(true);
    });
    return true;
  }

  /**
   * **The moving ride she is on, for a selfie from her seat** while it goes on
   * (`selfie/rideSeat.ts`), or null, and then there is none to be had while
   * anything has hold of her. Only once the ride's own view is what is
   * on the screen — not on the way into it or out.
   */
  private selfieRide(): SelfieRide | null {
    const { coaster, train, balloon, ferrisWheel, thrillRides, railRace, building, fireworks } = this.world;
    const own = this.cameraOverride;
    if (this.miniGames.selfie) return { kind: 'dodgems' };
    const holding = this.player.rideHolder?.holding;
    if (holding === undefined) return null;
    if (own === null) {
      if (holding === 'the tortoise') return { kind: 'tortoise' };
      if (holding === 'a parachute') return { kind: 'parachute' };
      // Any slide, the log flume's fall among them.
      if (this.player.ridePosture === 'reclined') return { kind: 'slide' };
      return null;
    }
    if (fireworks?.isRiding && own === fireworks.camera) return fireworks.selfieMayStart ? { kind: 'fireworks', sky: fireworks, settle: (on) => on || fireworks.makeRoomFor(null) } : null;
    if (coaster.isRiding && own === coaster.rideView?.camera) return { kind: 'skyride' };
    if (train.isRiding && own === train.rideView?.camera) return { kind: 'train' };
    if (balloon?.isRiding && own === balloon.viewCamera) return { kind: 'balloon', settle: (on) => (balloon.eyesOnly = on) };
    if (ferrisWheel.isRiding && own === ferrisWheel.rideView?.camera) return { kind: 'ferris', settle: (on) => (ferrisWheel.seatedForSelfie = on) };
    const big = thrillRides.find((ride) => ride.isRiding && own === ride.camera);
    if (big) return { kind: 'big', settle: (on) => (big.eyesOnly = on) };
    if (holding === 'a slide' && own === building.rideCameraNow) return { kind: 'slide' };
    if (railRace.pastTheLine && own === railRace.rideView?.camera) return { kind: 'race' };
    return null;
  }

  private selfieMayStart(): boolean {
    const { arrival } = this.world.entrance;
    return !(
      this.selfie ||
      this.shirtDrawing ||
      (!this.miniGames.selfie && (this.miniGames.active || this.panelIsOpen())) ||
      gameStore.get().paused ||
      this.dressUp ||
      ((this.cameraOverride || this.player.riding) && !this.selfieRide()) ||
      this.transitions.wiping ||
      this.revealHold.holding ||
      this.bookGlance.active ||
      this.shopping.busy ||
      this.cuteODex.prizeShowing() ||
      this.treeClimbing.playerClimbing ||
      this.world.hotel.isNapping ||
      this.world.reptileHouse.babyCloseup.active ||
      this.invites.active ||
      this.boothTalk?.active === true ||
      this.world.stallView !== null ||
      this.world.arcade.clawPlaying ||
      this.world.planetarium.watching ||
      this.world.penguinHouse.feeding ||
      this.world.rideLifts.onTrip ||
      (arrival && !arrival.finished)
    );
  }

  /** The park through `camera`, this once, as a picture of its own `width` by `height` pixels, `exposure` times as bright. */
  private picture(camera: PerspectiveCamera, width: number, height: number, exposure: number, sameShadows = false): HTMLCanvasElement {
    const { renderer } = this.engine;
    const { autoUpdate } = renderer.shadowMap;
    const screen = renderer.getSize(new Vector2());
    const ratio = renderer.getPixelRatio();
    const before = this.picturing;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    this.picturing = camera;
    this.pictureTall = height;
    // The canvas's own pixels only, not its size on the page. The screen is
    // drawn again before the browser shows anything.
    renderer.setDrawingBufferSize(width, height, 1);
    const usual = renderer.toneMappingExposure;
    renderer.toneMappingExposure = usual * exposure;
    if (sameShadows) renderer.shadowMap.autoUpdate = false;
    try {
      this.sky.setAspect(width / height);
      this.sky.setPicture(1, 1);
      this.sky.setView(skyViewFor(camera, this.camera.forward));
      this.draw(this.miniGames.hidesPark ? camera : this.noteView());
      canvas.getContext('2d')?.drawImage(renderer.domElement, 0, 0, width, height);
    } finally {
      renderer.shadowMap.autoUpdate = autoUpdate;
      renderer.toneMappingExposure = usual;
      renderer.setDrawingBufferSize(screen.x, screen.y, ratio);
      this.sky.setAspect(this.engine.aspect);
      this.picturing = before;
    }
    return canvas;
  }

  /** The pets menu opens whenever its button is there to press and nothing is over the park. */
  private petMenuMayOpen(): boolean {
    return !this.uiOwnsTheScreen() && !this.dressUp && !this.parkMap.focused && !gameStore.get().paused;
  }

  /**
   * **Who can take her controls from the park, most modal first**
   * (`core/input/Controls.ts`). Each owner's use button arrives separately,
   * through its claim in {@link InteractRouter}'s list.
   */
  private controlOwners(): readonly ControlOwner[] {
    const leaves = (input: PlayerControls): boolean => input.justPressed('menu') || input.justPressed('cancel');
    return [
      screens.owner(true),
      {
        // Only ever open in the first moment of a session; first, so that it
        // is a guarantee rather than an accident.
        name: 'whatsNew',
        control: (input) => {
          if (!this.whatsNew.isOpen) return false;
          if (leaves(input)) this.whatsNew.close();
          return true;
        },
      },
      {
        // One of her things is up front in the book for a look: A uses it, and
        // any other button puts it back and never closes the book under it.
        name: 'dexReveal',
        control: (input) => {
          if (!this.cuteODex.viewing) return false;
          if (input.justPressed('jump')) this.cuteODex.pressChosen();
          else if (REVEAL_PRESSES.some((action) => input.justPressed(action))) this.cuteODex.putBack();
          return true;
        },
      },
      {
        name: 'cuteODex',
        control: (input) => {
          if (!this.cuteODex.isOpen) return false;
          if (leaves(input) || input.justPressed('inventory')) this.cuteODex.close();
          else {
            this.cuteODex.steer(input.moveX, input.moveY);
            if (input.justPressed('jump')) this.cuteODex.pressChosen();
          }
          return true;
        },
      },
      {
        // The movement input turns its pages, and A or Space presses the page
        // the controller points at. See `BookReader`'s "every way to turn a page".
        name: 'bookReader',
        control: (input) => {
          if (!this.bookReader.isOpen) return false;
          if (leaves(input)) this.bookReader.leave();
          else {
            this.bookReader.steer(input.moveX, input.moveY);
            if (input.justPressed('jump')) this.bookReader.pressFocused();
          }
          return true;
        },
      },
      {
        // The selfie being taken. The press that takes one is the park's: `parkControls`.
        name: 'selfie',
        control: () => this.selfie?.control() ?? false,
      },
      this.parkMap,
      this.petMenu,
      // Every panel made of buttons, her wardrobe among them.
      screens.owner(false),
    ];
  }

  /** The park's own buttons, on a frame it has the controls: zoom, leave, pause, the Cute-o-dex. */
  private parkControls(dt: number): void {
    const { input } = this;
    // Not behind a ride's own camera, a curtain game or a pause: the zoom would
    // move unseen, and jump when the park came back.
    if (!this.ownView && !this.miniGames.active && !gameStore.get().paused) {
      this.camera.zoomBy(input.zoomStep(dt));
    }
    // Looking about the park: what dragging the view does, for a hand on a stick or the keys.
    if ((input.peekX !== 0 || input.peekY !== 0) && !this.lookAroundBlocked()) {
      const pixels = this.engine.height * PEEK_SCREENS_PER_SECOND * dt;
      this.camera.lookByPixels(-input.peekX * pixels, input.peekY * pixels);
    }

    const leave = input.justPressed('menu') || input.justPressed('cancel');
    if (this.parkMap.isOpen && leave) {
      this.parkMap.close();
      return;
    }
    if (leave && this.tvWatch) {
      this.world.hotel.stopWatchingTv();
      return;
    }
    const ride = leave ? this.endableRide() : null;
    if (ride) {
      // "Let me off", as the ✕ on the screen says too. Jim, 17
      // Dec 2026: "I hit Esc while on the cruiser and the game froze up - it
      // should end the ride", and for the train "the same ... (train goes
      // instantly to the next station)".
      ride.endRide();
      return;
    }
    // Pad Start is 'inventory' and RB is 'menu'; Keeb-Kerb pauses on either,
    // and the park must not pause underneath. The keyboard's Escape is not its.
    const pad = input.gamepadFrame?.held;
    const padStartOwnedByMiniGame =
      this.miniGames.ownsPadStartAndBack && ((pad?.has('menu') ?? false) || (pad?.has('inventory') ?? false));
    if (padStartOwnedByMiniGame) return;
    // Not in a curtain game: LB is a button of Keeb-Kerb's own.
    if ((!this.miniGames.active || this.miniGames.selfie) && input.justPressed('photo') && this.takeSelfie()) return;
    if (input.justPressed('inventory')) {
      // Refuses over a shop.
      this.cuteODex.openBook();
      return;
    }
    // Escape is a mini-game's way out, and the claw machine's, which read it
    // later this frame; the park must not pause behind them as well.
    if (input.justPressed('menu') && !this.miniGames.active && !this.world.arcade.clawPlaying && !this.world.planetarium.watching && !this.world.penguinHouse.feeding) {
      gameStore.setPaused(!gameStore.get().paused);
    }
  }

  /**
   * The ride she is on that Escape, Start, B, Backspace or the ✕
   * on the screen ends, or `null`: the Sky Cruiser (back to its station), the balloon,
   * the fireworks, the Ferris Wheel and the park
   * train (in at the next platform at once). One answer for both the press in
   * {@link tick} and whether the button shows.
   */
  private endableRide(): { endRide(): void } | null {
    if (this.world.coaster.isRiding) return this.world.coaster;
    if (this.world.balloon?.isRiding) return this.world.balloon;
    if (this.world.fireworks?.isRiding) return this.world.fireworks;
    const thrill = this.world.thrillRides.find((ride) => ride.isRiding);
    if (thrill) return thrill;
    if (this.world.train.isRiding) return this.world.train;
    if (this.world.ferrisWheel.isRiding) return this.world.ferrisWheel;
    return null;
  }

  /**
   * True while ANYTHING is up over the park — a panel, a stair menu, a sign
   * being read, or a plain pause. Not the map: it sits beside the park, which
   * plays on in the other half of the screen (16 Dec 2026).
   *
   * {@link uiOwnsTheScreen} plus the overlays that are not panels. This is the
   * predicate the highlight system has always used to switch the rainbow
   * outlines off; the touch controls now share it, because they did not, and
   * the family's photo showed the floating "hop" button sitting on top of the
   * what's-new panel's "OK, let's go!" button. `updateHud()` only hid the
   * cluster while riding, so every other overlay got a thumb-sized pink circle
   * dropped on its bottom-right corner — a button you cannot press, over a
   * button you need. Overlap is always a bug (GAME_DESIGN.md).
   */
  private screenIsBusy(): boolean {
    return this.uiOwnsTheScreen() || gameStore.get().paused;
  }

  /**
   * True while dragging must **not** pan the park (#419) — and, because
   * `tick()` acts on it too, while any offset already out must be put away.
   *
   * "Normal gameplay (walking around)" was Jim's own framing of when this is
   * on, so this is that phrase written as a predicate, and everything in it is
   * a thing that has taken the camera or the screen away from ordinary play:
   *
   * - **`cameraOverride`** — a ride is drawing the frame through its own
   *   camera. That covers the slides, the train, the coaster, the rail race,
   *   the ferris wheel, the cat bus and the lift. The camera belongs to the
   *   ride; a pan under it would be a second camera nobody can see.
   * - **`player.riding` and `treeClimbing.playerClimbing`** as well as, not
   *   instead of, the above: `riding` is the broader truth (it is what #405
   *   hides the HUD on) and not every ride installs a `cameraOverride` — up a
   *   tree the park's own rig is still drawing, and dragging the view off her
   *   while she is stuck in a branch is not a thing to offer.
   * - **`miniGames.hidesPark`** — the guard `onPinch` above already carries,
   *   for the same reason it carries it: a window-level capture listener still
   *   sees fingers dragging on an overlay. The park map is not listed: it sits
   *   beside the park now, and a drag on it never reaches `PointerControls`
   *   (`ignores`), so a drag on the park's half may still look around.
   * - **`screenIsBusy()`** — a panel, a sign, a pause. The park is not being
   *   walked around.
   *
   * The keychain rack's zoomed picker is deliberately *not* listed: it holds
   * the camera through `setFocusOverride`, and `IsoCamera.updateLook` already
   * zeroes the offset for the whole time any focus override is asserted, which
   * is the one place that can be true of a shot this file has never heard of.
   */
  private lookAroundBlocked(): boolean {
    return (
      this.ownView !== null ||
      this.player.riding ||
      this.treeClimbing.playerClimbing ||
      this.miniGames.hidesPark ||
      this.world.reptileHouse.babyCloseup.active ||
      this.screenIsBusy()
    );
  }

  /**
   * {@link screenIsBusy}, minus riding.
   *
   * The one predicate the SELECTION RULE runs on. Riding is the exception it has
   * to make: on the train the park is still on screen, the platform is right
   * there, and the "Get off" chip is the only way off. Nothing else becomes
   * selectable by it — a zone has to say `selectableWhileRiding` for that.
   */
  private selectionBlocked(): boolean {
    return (
      // The owl is showing her the book she recommends (`bookGlance.ts`): mid-script, so her chip would
      // offer a press that does nothing, and the camera may be looking at a shelf she is out of shot of.
      this.bookGlance.active ||
      this.invites.active ||
      this.shirtShot.active ||
      this.boothTalk?.active === true ||
      this.world.reptileHouse.babyCloseup.active ||
      this.shopping.uiOpen ||
      this.world.facePaintStall.uiOpen ||
      this.choosingCar !== null ||
      this.cuteODex.isOpen ||
      this.bookReader.isOpen ||
      this.whatsNew.isOpen ||
      this.miniGames.frozen ||
      // Her controls are the menu's while it is open, so a chip would lie.
      this.petMenu.isOpen ||
      this.selfie !== null ||
      this.shirtDrawing !== null ||
      gameStore.get().paused
    );
  }

  /**
   * What the building is allowed to do to the rest of the game.
   *
   * Every one of these is something the building genuinely needs and genuinely
   * does not own: the camera has to be *snapped* rather than followed when a
   * child changes space, and the iris has to be closed over it.
   *
   * It used to carry `walkTo`, `setTimeScale` and `setWhoosh` as well, for the
   * stair ride's 3.5x time-scaled walk with speed-lines. The stairs are gone
   * (#377) and so are all three — `Game` keeps `setTimeScale` for Decision 2's
   * queue skip, which owns it now.
   */
  private interiorControls(): InteriorControls {
    return {
      cancelWalk: () => this.tapNavigator.cancel(),
      iris: (midpoint, ready, opened) => this.transitions.irisWipe(midpoint, opened, ready),
      throughDoor: (midpoint, ready, opened) => this.throughDoor(midpoint, ready, opened),
      flash: () => this.transitions.flash(),
      snapCamera: () => this.camera.snapToPlayer(this.player.position),
      // The building owns the shop geometry; `Shopping` owns the panel. This is
      // the one place the two meet — see `Shopping.openShopById`.
      openShop: (unitId) => (unitId === SHIRT_STALL.id ? void this.openShirtDrawing() : this.shopping.openShopById(unitId)),
    };
  }

  // `openStairMenu` and `takeStairs` stood here, with the Climb / Descend
  // menu they drove. The lift is the only way between floors now (#377), and
  // it has a control panel of its own that the family designed — see
  // GAME_DESIGN.md's "Riding the lift".

  /**
   * **A continued game, put back where she was** — in the same space, on the
   * nearest spot her body fits, never at the park's start because something
   * moved (Jim, 20 Dec 2026: *"it needs to migrate cleanly so they are still
   * in the spot where they were before, in the same building, same room"*).
   *
   * A new build can have moved what stood round her spot: a partition, a
   * stall, a bed. So, in order, each through the put-down rule
   * (`world/dismount.ts` — she fits, she is in no shell, she can walk away):
   *
   * 1. her saved spot, or the nearest that fits within the rule's usual reach
   *    — what every save whose surroundings did not move gets, unchanged;
   * 2. the same, out to {@link RESTORE_SEARCH_REACH} — something big now
   *    stands on it;
   * 3. the space's own stand points (`World.openAreaAt`: a room's entry, a
   *    deck's lift, the gate and the doormats), nearest her spot first — still
   *    the same space;
   * 4. failing all of those, her saved spot as the rule's best guess, loudly.
   */
  private restorePlace(at: Vector3, facing: number): void {
    const player = this.player;
    player.teleportTo(at.x, at.y, at.z, facing);
    if (player.lastPutDown?.found !== false) return;
    player.teleportTo(at.x, at.y, at.z, facing, RESTORE_SEARCH_REACH);
    if (player.lastPutDown?.found !== false) return;
    const points = [...this.world.openAreaAt(at.x, at.z)].sort(
      (a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z),
    );
    for (const point of points) {
      player.teleport(point.x, point.z, facing);
      if (player.lastPutDown?.found) return;
    }
    console.warn(
      `Land of Good Places: nowhere in ${spaceAt(at.x, at.z)} fits her near her saved spot ` +
        `(${at.x.toFixed(2)}, ${at.y.toFixed(2)}, ${at.z.toFixed(2)}) — put there regardless.`,
    );
    player.teleportTo(at.x, at.y, at.z, facing);
  }

  /**
   * **Her walk-in wardrobe** (Jim, 16 Dec 2026: *"I want the 'look' menu item
   * removing from the menu, and instead should be a walk-in-wardrobe in the
   * player's room where they can change their clothes (but not skin colour,
   * pet, etc)"*). The hotel calls this when she walks into it
   * (`HotelInterior.checkWardrobe`), and `/wardrobe` once it has stood her in it.
   *
   * **Not a dialog** (Jim, 21 Dec 2026: *"the choosing outfits should be less
   * dialog-based and the camera should sweep into the player standing in their
   * wardrobe looking out to the camera, with the buttons for choosing clothes
   * etc shown overlaid at the bottom"*). She is stood inside it facing out and
   * the view sweeps in to her ({@link sweepView}); the clothes buttons are the
   * creator's, along the bottom, and every pick glides the camera to what it
   * is for (`ui/DressUpScene.ts`). "All done!" — or Escape, or a pad's B —
   * puts the clothes on her ({@link applyClothes}), writes the save and sweeps
   * the view back out to her own camera, as she walks out of it to clear floor
   * in front ({@link StepOut}).
   */
  private openWardrobe(): void {
    // Belt and braces: she walked in, so she is on her feet — but the model
    // rebuild genuinely cannot be made safe on a ride or up a tree.
    if (this.player.riding || this.treeClimbing.playerClimbing) return;
    if (this.dressUp) return;
    const spot = this.world.hotel.dressingSpot();
    const world = this.player.group.parent;
    if (!spot || !world) return;
    // A tap that walked her in must not walk her on afterwards.
    this.tapNavigator.cancel();

    const scene = new DressUpScene({
      uiRoot: this.uiRoot,
      world,
      player: this.player,
      spot,
      onDone: (choice, taken) => this.closeWardrobe(choice, taken ? null : spot),
    });
    this.dressUp = scene;
    // Framed before the move reads where it is going.
    scene.update(0);
    // From her own view of her. Stood here by `/wardrobe` this same frame, that
    // view is still on wherever she was, and the move would fly the gap
    // between (the hotel's floors are far from the park): put it on her first.
    if (!this.cameraOverride && this.camera.focusPoint.distanceTo(this.player.position) > WARDROBE_SWEEP_FROM_REACH) {
      this.camera.snapToPlayer(this.player.position);
    }
    this.sweepView(scene.camera, null, WARDROBE_SWEEP_SECONDS);
  }

  /** "All done!" in her wardrobe — see {@link openWardrobe}. She walks out of it from `walksFrom`; null, she is out at once. */
  private closeWardrobe(choice: ClothesChoice, walksFrom: DressingSpot | null): void {
    const scene = this.dressUp;
    if (!scene) return;
    this.dressUp = null;
    // Back on her own feet in front of it, drawn as herself — and then
    // dressed for real: `applyClothes` will not change a model a ride has.
    scene.release();
    try {
      this.applyClothes(choice);
      this.saveSystem.flush();
    } finally {
      // Unfailingly, or the view stays on a wardrobe she has left.
      scene.dispose();
      if (walksFrom) this.steppingOut = new StepOut(this.player, walksFrom, WARDROBE_SWEEP_SECONDS);
      this.sweepView(null, null, WARDROBE_SWEEP_SECONDS);
    }
  }

  /**
   * What the wardrobe actually changes: her clothes in the store
   * (`changeClothes` — never her name, body or pet), then the player's own
   * model and every system that reads the player's own anchors *live* rather
   * than caching them — see `WornHat.ts`'s doc comment on why they are built
   * that way. None of those need reconstructing, only telling that the
   * ground moved:
   *
   * - `wornFlower`/`wornHat`/`wornJetpack`, `shopping`'s own
   *   `CarriedItem` and `parade`'s own `BackpackPeek` all get
   *   `.rebind()` — the model swap already left each one's own bookkeeping
   *   pointing at a mesh that no longer exists, so each forgets it and
   *   redraws from the current fact (worn hat, carried item, whatever) onto
   *   wherever its anchor closure now resolves.
   * - the face-paint stall's overlay is keyed off `player.model` by identity,
   *   not an anchor, so simply calling `attachPlayer` again picks up the new
   *   one — see `FacePaintStall.attachPlayer`'s own doc comment.
   *
   * This list was found by grepping `src/` for everything that reads
   * `player.model.<anchor>` outside `Player` itself, and it is exhaustive.
   */
  private applyClothes(choice: ClothesChoice): void {
    // Riding and climbing are checked *again* here, not only when she walked
    // in: the two are separated by however long she spends choosing. Her
    // wardrobe holds her throughout and lets go before it calls this
    // (`closeWardrobe`), so a refusal here should be unreachable — it is here
    // because the cost of being wrong is a model that a ride has already
    // written state onto. Checked before the store is touched, so the
    // operation stays all-or-nothing.
    if (this.player.riding || this.treeClimbing.playerClimbing) return;

    gameStore.changeClothes(choice);
    this.rebuildPlayer();
  }

  /** Her as the store has her now, and everything that hangs off her told. */
  private rebuildPlayer(): void {
    this.player.replaceModel(gameStore.get().player);

    this.wornFlower.rebind();
    this.wornHat.rebind();
    this.wornJetpack.rebind();
    this.shopping.rebindPlayerModel();
    this.parade.rebindPlayerModel();
    this.world.facePaintStall.attachPlayer(this.player);
  }

  /**
   * Debug-only: drops a free camera at an arbitrary position/orientation and,
   * if asked, freezes the clock at a given time of day — without boarding a
   * ride, walking anywhere, or touching the player at all. See `/view` in
   * `main.ts`, the only caller; a URL a developer types, never a button a
   * child presses, same spirit as `RIDE_DEEP_LINKS`.
   *
   * Reuses the exact `cameraOverride` mechanism the ride cameras already use
   * (`render()` below picks it up automatically) rather than inventing a
   * second way to swap what's on screen.
   */
  enterDebugView(position: Vector3, lookAt: Vector3, timeOfDay?: number, space?: number): void {
    // Far enough to reach the planet's horizon from anywhere a developer is
    // likely to put it (`world/farGround.ts`): 500 m cut the ground off in a
    // hard edge short of the horizon from a few hundred metres up. The follow
    // camera's own figure.
    const camera = new PerspectiveCamera(50, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 6000);
    camera.position.copy(position);
    camera.lookAt(lookAt);
    this.cameraOverride = camera;
    // `space=0..1` takes the sky past night towards space without needing a
    // ferris wheel to climb — the only way to look at that blend, and to get
    // the family's verdict on it, before the ride that drives it exists. Not
    // paired with `gameStore.setPaused` the way `timeOfDay` is: this is a look
    // override, not a clock, and freezing the park is `timeOfDay`'s business.
    if (space !== undefined) this.world.dayNight.setSpaceFactor(space);
    if (timeOfDay !== undefined) {
      this.world.dayNight.setTimeOfDay(timeOfDay);
      // Freezing the *whole park* via `gameStore`, not `dayNight.setPaused`
      // directly — `tick()` below re-derives `dayNight`'s own paused flag from
      // `gameStore.get().paused` every single frame (that's how the pause
      // menu freezes the clock along with everything else), so a one-off call
      // straight to `dayNight.setPaused(true)` is overwritten the very next
      // frame. Going through the store is also the *better* result here: it
      // zeroes `frameContext.dt` for everything, not just the sky, so a
      // requested moment stays a still photo — no NPC mid-stride, no wobbling
      // ride — exactly what a debug screenshot wants.
      gameStore.setPaused(true);
    }
  }

  /**
   * Debug-only: stands the **real player** at an arbitrary world point, ready
   * to walk. See `/spawn` in `main.ts`, the only caller.
   *
   * The deliberate difference from {@link enterDebugView} next door is that
   * nothing here is a camera trick. There is no `cameraOverride`, no pause and
   * no second scene object: this teleports the one `Player` the game already
   * has, so collision, interact zones, the parade, the HUD and every control
   * are live from the first frame — the question `/view` cannot answer is
   * *"does it feel right to stand here?"*, and only the actual character
   * standing there can.
   *
   * `y` omitted means "stand on whatever the ground is", sampled through
   * `Player`'s own sampler rather than a second copy of the terrain question.
   * Pass it only for somewhere the ground is not a function of the terrain — a
   * deck, a bridge, the castle.
   *
   * `facing` omitted turns her to look at the middle of the park, the same
   * spirit as `/view`'s `camDir` defaulting to looking back at the origin: a
   * hand-typed URL with no bearing in it should still open on the park rather
   * than on whatever happens to be behind her.
   *
   * **The camera is snapped, not eased.** Without this it opens on the
   * entrance (where the constructor put her) and glides across the park to
   * catch up — the exact opening-pan bug `world/entrance/arrivalSpawn.ts`
   * records, arrived at from the other direction.
   */
  enterDebugSpawn(x: number, z: number, y?: number, facing?: number, timeOfDay?: number): void {
    if (timeOfDay !== undefined) this.world.dayNight.setTimeOfDay(timeOfDay);
    // A `rotation.y` of `t` sends local +Z to world `(sin t, cos t)`, so
    // looking at the origin from `(x, z)` is the bearing of `(-x, -z)`. At the
    // origin itself that degenerates (`atan2(0, 0)` is 0, i.e. an arbitrary
    // direction), so fall back to the bearing a fresh game starts on.
    const towardsCentre =
      x === 0 && z === 0 ? DEFAULT_SPAWN_FACING : Math.atan2(-x, -z);
    const yaw = facing ?? towardsCentre;
    if (y === undefined) this.player.teleport(x, z, yaw);
    else this.player.teleportTo(x, y, z, yaw);
    // Through the put-down rule, like every placement (`world/dismount.ts`):
    // a coordinate inside a prop or a sealed pocket is moved to the nearest
    // spot she can stand on and walk out of. Said out loud, because the link
    // promises "that exact spot" and a developer reading off a screenshot
    // should know when it is not where she landed.
    const spot = this.player.lastPutDown;
    if (spot && spot.moved > 0) {
      console.warn(
        `/spawn: (${x}, ${z}) is not somewhere she can be put down — the put-down rule moved her ` +
          `${spot.moved.toFixed(2)} m, to (${spot.x.toFixed(2)}, ${spot.z.toFixed(2)})`,
      );
    }
    this.camera.snapToPlayer(this.player.position);
  }

  /** `/spawn?…&meet=eli`: that child of the crowd in front of her, facing her. Whether the park has one of that name. */
  meetChild(name: string): boolean {
    return this.world.npcs.bringToMeet(name, this.player.position, this.player.facing);
  }

  /**
   * `/bridge` — stand her on a humpback railway bridge, whichever seed this
   * is. Issue #339.
   *
   * `/spawn?pos=x,z` can already do this if you happen to know a deck's
   * coordinates, and `/view` can look at one. Neither is any use for the
   * question actually being asked — *is there a bridge, and does it feel like
   * a bridge to walk over?* — because a bridge's coordinates are a function
   * of the seed, so the link has to be re-derived by hand for every park.
   * That cost is paid on every round of feedback, which is exactly what
   * CLAUDE.md's deep-link rule exists to stop.
   *
   * Picks the bridge **nearest the park entrance**, so the link is stable for
   * a given seed and lands on the one a player would meet first. Stands her on
   * the crown of the deck (`bridge.deckY` plus a whisker, so the first frame's
   * ground resolve settles her onto the deck rather than through it), facing
   * along the deck so both parapets and the track below are in shot.
   *
   * Returns false — and changes nothing — when this park built no bridges at
   * all, so the URL degrades to an ordinary spawn and says so, rather than
   * teleporting her to the origin and looking like the park is broken.
   */
  /**
   * **Opens `/arrive` on a named beat instead of at the kerb** — `?at=`.
   *
   * Jim asked twice for a link that lands on her getting off the bus and one
   * that lands on the park after the arrival. Without this the only way to
   * look at either is to watch the whole nine seconds first, on every round of
   * feedback.
   *
   * It **plays** the sequence to the beat rather than posing it — see
   * `ArrivalSequence.runTo`. Constructing a frame that resembles the beat
   * would be a second definition of the arrival, and the copy is always the
   * one found wrong.
   *
   * The camera then engages on the very next tick, and because the shot snaps
   * both its pose (`snapShotOverride`) and now its framing (`snapZoomTarget`),
   * the first frame he sees is the beat's own shot rather than a swoop into
   * it.
   *
   * **It takes the beat's name, not its time, and resolves it here.** `main.ts`
   * cannot import `ArrivalSequence` — that pulls in `terrain`, `layout` and
   * `boundary` and solves `PARK_BOUNDARY` at module scope, which is the whole
   * reason `arrivalIsDue` lives in `arrivalFlag.ts`. `Game` already has the
   * module, so the lookup belongs here and there is still one owner of what a
   * beat is worth in seconds.
   *
   * Returns false for a name that is no beat, and for a profile with no
   * arrival to run, so the caller can say so instead of silently showing an
   * ordinary park.
   */
  fastForwardArrival(beat: string): boolean {
    if (!isArrivalBeat(beat)) return false;
    const arrival = this.world.entrance.arrival;
    if (!arrival || arrival.finished) return false;
    arrival.runTo(ARRIVAL_BEATS[beat], this.frameContext);
    return true;
  }

  enterBridgeSpawn(): boolean {
    const bridges = this.world.train.bridges;
    if (bridges.length === 0) return false;
    const crossings = this.world.train.crossings;
    let best: { x: number; z: number; y: number; facing: number } | null = null;
    let bestDistance = Infinity;
    for (const crossing of crossings) {
      const bridge = bridges.find((candidate) => candidate.deckCovers(crossing.x, crossing.z));
      if (!bridge) continue;
      const distance = Math.hypot(crossing.x - ENTRANCE_GATE_X, crossing.z - ENTRANCE_GATE_Z);
      if (distance >= bestDistance) continue;
      bestDistance = distance;
      best = {
        x: crossing.x,
        z: crossing.z,
        // The deck's own height at this exact point, from the bridge itself —
        // never `deckY` restated, which is the crown of the hump and not
        // necessarily over the crossing's own centre.
        y: bridge.heightAt(crossing.x, crossing.z),
        // Along the deck, not across it: across it she would be looking at a
        // parapet from 30 cm away.
        facing: Math.atan2(crossing.pathDirX, crossing.pathDirZ),
      };
    }
    if (!best) return false;
    this.enterDebugSpawn(best.x, best.z, best.y, best.facing);
    return true;
  }

  /**
   * `/castle?deck=N` — inside the castle, on that storey, on the first frame.
   *
   * A thin forward to `Building.enterCastleSpawn`, which is where the
   * knowledge lives: being inside the castle is a *space*, not a coordinate,
   * so only the building can put her in one. See that method for why
   * `/spawn?pos=` cannot do this.
   */
  enterCastleSpawn(deck: number, at?: { readonly x: number; readonly z: number }): boolean {
    return this.world.building.enterCastleSpawn(deck, at);
  }

  /** `/shirt-stall`: in front of the mall's T-shirt stall. */
  private enterShirtStall(): boolean {
    const { x, z, deck } = this.world.building.shops.shirts.stand;
    const floor = CASTLE_FLOORS[deck];
    return floor !== undefined && this.enterCastleSpawn(deck, { x: x - floor.originX, z: z - floor.originZ });
  }

  /** `/castle?rainbow=1`: the first hour from now on that the rainbow candy floss is on sale (`0`: that it is not). */
  whileRainbowFloss(on: boolean): void {
    const { dayNight } = this.world;
    for (let hour = 0; hour < 24 * 40; hour += 1) {
      const time = ((hour % 24) + 0.5) / 24;
      const day = dayNight.dayCount + Math.floor(hour / 24);
      if (time < 0.3 || time > 0.7 || rainbowFlossAvailable(day, time) !== on) continue;
      while (dayNight.dayCount < day) dayNight.advanceToNextMorning();
      dayNight.setTimeOfDay(time);
      return;
    }
  }

  /** `/castle?stall=toy`: at that mall stall's counter, looking into it. */
  enterMallStall(id: string): boolean {
    const { shops } = this.world.building;
    const stand = shops.stands.find((one) => one.id === id);
    const floor = stand && CASTLE_FLOORS[stand.deck];
    if (!stand || !floor) return false;
    if (!this.enterCastleSpawn(stand.deck, { x: stand.x - floor.originX, z: stand.z - floor.originZ })) return false;
    this.whenThere = () => {
      if (!this.world.building.playerIsInside || this.transitions.wiping) return false;
      this.shopping.openShopById(id);
      return shops.openStall !== null;
    };
    return true;
  }

  /**
   * `/reptile-house?at=x,z&facing=deg` — inside the Reptile House's hall, on
   * that hall-local spot, on the first frame. Same shape as
   * {@link enterCastleSpawn}: being inside is a space, so only the building
   * can put her in one.
   */
  enterReptileSpawn(at?: { readonly x: number; readonly z: number; readonly facing?: number }): boolean {
    return this.world.reptileHouse.requestEnter(at);
  }

  /**
   * `/library` and `/library?at=x,z&facing=deg` (#716): into the Library's
   * reading room, at that room-local spot or just in from the door — from
   * anywhere, the room included (`Library.requestEnter`). `story` (the link's
   * `&story=now`, #718) asks for story time at once: it begins on her first
   * frame inside. `sit` (`&sit=1`, as typed) has her arrive sitting on that
   * story cushion — one of `LIBRARY_PLAYER_SEATS`, by its number; any other
   * says so and she stands — so `/library?sit=1&story=now` is story time from
   * her cushion, the camera coming down over her shoulder the moment she
   * sits (`world/library/storyCamera.ts`).
   */
  enterLibrarySpawn(at?: { readonly x: number; readonly z: number; readonly facing?: number }, story = false, sit?: string): boolean {
    const seat = sit === undefined ? undefined : LIBRARY_PLAYER_SEATS.find((id) => id === `cushion-${sit}`);
    if (sit !== undefined && !seat) {
      console.warn(
        `Land of Good Places: /library sit=${sit} — her story cushions are ${LIBRARY_PLAYER_SEATS.map((id) => id.replace('cushion-', '')).join(' and ')} ` +
          '(sit=1, sit=3). Standing, not sitting.',
      );
    }
    // A spot inside the secret den skips the find, exactly as `/library-den`
    // does — the same rule: no durable mark (#719, plan Step 14).
    if (at && libraryDenContains(at.x, at.z)) makeSessionUnsavable();
    const entered = this.world.library.requestEnter(at, seat);
    if (entered && story) this.world.library.requestStoryTime();
    return entered;
  }

  /**
   * `/invite?ask=` (#1085): in front of a pet, ready to be asked to join her.
   * False if there is no such pet, or she could not be taken to it.
   */
  enterInviteSpawn(ask: string): boolean {
    const { world, player } = this;
    if (ask === 'axolotl') return world.fountainAxolotl.requestStand();
    const counter = ({ stall: 'stickerPet', toys: 'toy', nursery: 'reptileNursery' } as const)[ask as 'stall' | 'toys' | 'nursery'];
    if (counter) {
      const stand = world.shopStands().find((one) => one.id === counter);
      if (!stand) return false;
      if (counter === 'reptileNursery') return this.enterReptileSpawn({ x: stand.x - REPTILE_HOUSE_ORIGIN_X, z: stand.z - REPTILE_HOUSE_ORIGIN_Z });
      const floor = CASTLE_FLOORS[stand.deck];
      return floor !== undefined && this.enterCastleSpawn(stand.deck, { x: stand.x - floor.originX, z: stand.z - floor.originZ });
    }
    const [kind, ...others] = ask.split(',').map((name) => PET_KINDS.find((one) => one === name));
    if (!kind) return false;
    const inArcade = kind === 'keebKerb';
    if (!(inArcade ? this.enterArcadeSpawn() : this.enterCastleSpawn(CASTLE_ROOF.index))) return false;
    const pets = inArcade ? world.arcadeWildlife : world.building.wildPets;
    // Once the door's iris has put her there: it comes out near her, and she is stood facing it.
    this.whenThere = () => {
      if (!(inArcade ? world.arcade : world.building).playerIsInside) return false;
      const at = pets.bringOut(kind, player.position.x, player.position.z);
      if (!at) return false;
      const { y } = player.position;
      for (let i = 0; i < 16; i += 1) {
        // From the camera's side of it first, so she is not standing in front of it.
        const way = (CAMERA_YAW_DEGREES * Math.PI) / 180 + 0.9 + (i * Math.PI) / 8;
        const spot = world.physics.standingSpot({ radius: PLAYER_RADIUS, height: KID_HEIGHT }, at.x + Math.sin(way) * INVITE_LINK_AWAY, y, at.z + Math.cos(way) * INVITE_LINK_AWAY, 0);
        if (!spot) continue;
        player.teleportTo(spot.x, spot.y, spot.z, Math.atan2(at.x - spot.x, at.z - spot.z));
        this.camera.snapToPlayer(player.position);
        break;
      }
      // The rest named, stood round the two of them.
      others.forEach((other, i) => {
        const way = (i * 2 * Math.PI) / others.length;
        if (other) pets.bringOut(other, (at.x + player.position.x) / 2 + Math.sin(way) * 1.6, (at.z + player.position.z) / 2 + Math.cos(way) * 1.6);
      });
      return true;
    };
    return true;
  }

  /** What `/invite` does once she is through the door; tried each frame until it says it is done. */
  private whenThere: (() => boolean) | null = null;

  /** `/penguin-house`, with what the link says after it. */
  enterPenguinHouseSpawn(search: string): boolean {
    return this.world.penguinHouse.requestEnter(search);
  }

  /** `/planetarium`, and `/star-show` with `seat`. */
  enterPlanetariumSpawn(at?: PlanetariumPlace, seat = false, from?: string): boolean {
    return this.world.planetarium.requestEnter(at, seat, from);
  }

  /**
   * `/arcade` and `/arcade?at=x,z&facing=deg` (#791): into the arcade's room,
   * at that room-local spot or just in from the door — from anywhere, the room
   * included (`Arcade.requestEnter`).
   */
  enterArcadeSpawn(at?: { readonly x: number; readonly z: number; readonly facing?: number }): boolean {
    return this.world.arcade.requestEnter(at);
  }

  /**
   * **The Keeb-Kerb cabinet's Play** (#791): the game, opened where she saved
   * it — the furthest level she has reached, and whether she has finished —
   * through `MiniGameHost.openGame`. Each level she reaches is remembered
   * (`saveFlags.keebKerbReached`, only ever further); finishing awards the
   * keychain, once (`awardKeebKerbKeychain` is idempotent, because the game
   * says so on every finish), and the first time it is celebrated as the
   * curtain opens back onto the arcade.
   */
  /**
   * `/keeb-kerb` (#791): into the arcade, standing at Keeb-Kerb's cabinet, and
   * `open` run there once the door's iris has cleared ({@link tick}). False,
   * and nothing queued, if she could not be taken in.
   */
  enterKeebKerbSpawn(open: () => boolean): boolean {
    if (!this.world.arcade.requestEnter(ARCADE_KEEB_STAND)) return false;
    this.openAtCabinet = open;
    return true;
  }

  openKeebKerbAtCabinet(): boolean {
    return this.miniGames.openGame({
      id: KEEB_KERB_ID,
      accent: KEEB_KERB_ACCENT,
      create: () =>
        loadKeebKerb({
          ...keebKerbProgress(),
          onProgress: (reached) => reachKeebKerbLevel(reached),
          onComplete: () => {
            const award = awardKeebKerbKeychain();
            if (award.first) {
              const thing = catalogueThing(award.item.id);
              this.keebKerbPrizeWaiting = { icon: iconNameOr(award.item.icon), displayName: award.item.displayName, ...(thing ? { thing } : {}) };
            }
          },
        }),
    });
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    stopScreenLoop();
    this.input.attach();
    this.pointer.attach();
    this.tapBurst.attach();
    this.saveSystem.start();
    this.loop.start();
  }

  stop(): void {
    this.started = false;
    this.loop.stop();
    this.input.detach();
    this.pointer.detach();
    this.tapBurst.detach();
    // Writes one last time on the way out, so a dev-console `game.stop()`
    // never loses the last few seconds either.
    this.saveSystem.flush();
    this.saveSystem.stop();
  }

  dispose(): void {
    this.stop();
    this.perfOverlay?.dispose();
    this.saveSystem.dispose();
    for (const system of this.systems) system.dispose?.();
    this.heldBalloons.dispose();
    this.miniGames.dispose();
    this.tapNavigator.dispose();
    this.routes.dispose();
    this.tapBurst.dispose();
    this.raceHud.dispose();
    this.screenControls.dispose();
    this.transitions.dispose();
    this.world.dispose();
    this.player.dispose();
    this.bookReader.dispose();
    this.cuteODex.dispose();
    this.whatsNew.dispose();
    this.fastForward.dispose();
    this.parkMap.dispose();
    this.boothTalk?.dispose();
    this.choosingCar?.();
    this.petMenu.dispose();
    this.hud.dispose();
    this.sky.dispose();
    this.engine.dispose();
  }

  // ------------------------------------------------------------------ frame

  /** See `entities/frameStrides.ts`: once a frame, or once a stride while the world is fast-forwarded. */
  private readonly strides = new FrameStrides();

  /**
   * **This frame's route-finding** (step 1b of the 120 fps plan,
   * `docs/perf/FRAME-DROPS-2026-11.md`): a new frame's budget, her lattice
   * laid a slice further — behind the cat bus (`main.ts` calls this every ride
   * frame) and over the first frames of any space she walks into, never inside
   * the first tap, which was one 526 ms task — then whatever routes are still
   * being found, hers first. Called once a frame, first thing in `tick`. True
   * once the lattice describes the space she is in. See `RouteScheduler`.
   */
  warmNavigation(): boolean {
    this.routes.beginFrame();
    this.routes.run();
    return this.routes.isWarm(this.navGrid);
  }

  /**
   * **Her route lattice, laid whole before the first frame of a boot with no
   * cat-bus ride to lay it behind.** That is a continued save, or a deep link
   * that skips the bus. `main.ts`'s `finishLaunch` calls this once the park
   * exists and she has been put where she starts, so the long task falls
   * inside the boot, before anything is drawn. It never lands on a frame of
   * play. Jim, 14 Nov 2026, on the 10 s after a continued-save boot when her
   * taps were not routed: *"Fix the 10 s"*. The bus ride lays her lattice
   * behind the bus a slice a frame (`warmNavigation`), and this is not
   * called after one.
   *
   * When she starts in a room (a save restored into the hotel, the Reptile
   * House or the library, or a deep link into one), the garden's lattice is
   * laid too, and kept on the shelf for her first way out. See
   * `layHerLatticeNow`, which `check:nav-warm` also asks.
   */
  layNavigationNow(): void {
    layHerLatticeNow(this.navGrid, this.world.spaceBounds);
  }

  /**
   * One frame of the game. `draw` is false only for a `?clock=` step
   * (`core/checkClock.ts`), which runs everything but the draw itself.
   */
  private tick(tick: LoopTick, draw = true): void {
    screens.claimKeys(this.input);
    this.input.update();
    this.player.behindCover = this.transitions.holdingShut;
    // A pet is being asked to join her: nothing she presses is for anything.
    if (this.invites.active) this.input.swallow();
    // …nor are the buttons on the screen, by a tap or by the keyboard.
    if (this.uiRoot.inert !== this.invites.active) this.uiRoot.inert = this.invites.active;
    this.warmNavigation();
    // A found baby snake is having its close-up: it has her, and any press
    // sends the camera home (`reptileHouse/babyCloseup.ts`).
    const babyCloseup = this.world.reptileHouse.babyCloseup.active;
    if (babyCloseup && !gameStore.get().paused) {
      this.tapNavigator.cancel();
      if (this.input.anyPress) this.world.reptileHouse.babyCloseup.skip();
      this.input.swallow();
    }

    // "The menu button should only show during normal gameplay. It should hide
    // during attractions" (#404). Re-derived every frame from the ride's own
    // grip on the character rather than announced by each ride, so a ride
    // written next year cannot forget to give the button back — see
    // `core/attraction.ts`. The setter short-circuits when nothing changed.
    // The book reader is not an attraction, but it owns the screen the same
    // way: while a book is open, the menu (and the map pill in it) goes too.
    this.hud.setMenuAvailable(!this.attractionHasHer() && !this.bookReader.isOpen && !this.selfie && !babyCloseup && !this.invites.active && !this.boothTalk?.holds);
    this.hud.setSelfieAvailable(this.selfieMayStart());
    // Everybody back where the park has them, before it looks (`Selfie.pose`).
    this.selfie?.unpose();
    // The map beside the park shuts itself the frame anything else takes the
    // park, and follows her about while nothing does — see `ParkMap.update`.
    this.parkMap.update();
    this.petMenu.update();
    // Select on a pad and M on a keyboard work the map from anywhere, whoever
    // has the controls: `ParkMap.press`, which refuses what the pill refuses.
    if (this.input.justPressed('map')) this.parkMap.press(this.input.gamepadFrame?.held.has('map') === true);
    if (this.input.justPressed('debug')) gameStore.toggleDebugOverlay();
    if (this.controls.give(this.input, tick.dt)) this.parkControls(tick.dt);
    // The phone is up: a press is for nothing of the ride's, as a tap on the picture is not (`ignores`).
    if (this.selfie) this.input.takeAnyPress();
    // A mouse left lying points at nothing while she uses something else.
    if (this.input.lastDevice === 'gamepad' && !this.input.mouseInUse) this.selection.restPointer();
    else if (this.input.manualMoveActive) this.selection.restPointerWalking();

    // Mini-games run on the loop's real delta, not the frame context's: the
    // context's is about to be zeroed by the very freeze they ask for.
    this.miniGames.update(tick.dt);
    // Her wardrobe, off the same real delta: her on the stage and the camera
    // on her, ahead of the sweep that reads where that camera is.
    this.dressUp?.update(tick.dt);
    this.steppingOut?.update(tick.dt);
    if (this.steppingOut?.done) this.steppingOut = null;
    // The Keeb-Kerb keychain's moment, once the game's curtain is open again
    // and nothing else has the screen.
    // `/keeb-kerb`: the game opens at the cabinet once the door's iris has cleared.
    const openAtCabinet = this.openAtCabinet;
    if (openAtCabinet && this.world.arcade.playerIsInside && !this.world.arcade.isChanging && !this.transitions.wiping) {
      this.openAtCabinet = null;
      if (!openAtCabinet()) console.error('Land of Good Places: /keeb-kerb did not open the game — MiniGameHost.openGame refused it.');
    }
    const prize = this.keebKerbPrizeWaiting;
    if (prize && !this.miniGames.active && !this.transitions.wiping && !this.cuteODex.isOpen && !this.bookReader.isOpen) {
      this.keebKerbPrizeWaiting = null;
      this.cuteODex.celebrate(KEEB_KERB_PRIZE_COPY, [prize]);
      playSurpriseChime();
    }
    // Perhaps a new companion: its pictures for the buttons are made while she
    // is asking it or it hatches, never as she walks.
    const hatching = this.world.building.shops.openStall?.busy === true;
    if (hatching || this.invites.active) {
      queueIconWarm(companionThings());
      warmIcons(4);
    }
    // What she just collected flies to the Cute-o-dex's button, and nothing
    // stops for it (Jim, 31 Dec 2026): at once, or as soon as the button is on
    // the screen with nothing over it. Not before an egg has hatched.
    if (this.cuteODex.flightWaiting && !this.panelIsOpen() && !gameStore.get().paused && !this.transitions.wiping && !hatching) this.cuteODex.fly();
    // So does the book reader: the park is paused under it, its pages are not.
    this.bookReader.update(tick.dt);

    this.shirtPause.sync(this.shirtDrawing !== null);
    const paused = gameStore.get().paused || this.miniGames.frozen;
    this.world.dayNight.setPaused(paused);

    // Fast-forward is a *time* effect, not an animation one: scaling the frame
    // delta speeds the clock, the sky, the crowd, the rides and her walk all at
    // once, and nothing downstream needs to know about it. It is pause turned
    // the other way, and the navigator asks for it: a long journey is walked
    // at her own pace while the world runs faster round her (`timeWarp.ts`).
    // Pausing still runs `elapsed` at normal speed so idle animations keep
    // breathing behind the pause screen, exactly as they always have; a pause
    // leaves the warp where it was, and the frame after it picks up from there.
    const scaled = paused ? tick.dt : this.warp.advance(tick.dt, this.tapNavigator.timeScale);
    this.elapsed += scaled;

    this.frameContext.dt = paused ? 0 : scaled;
    this.frameContext.timeScale = paused ? 1 : this.warp.scale;
    // On screen, it shows: blur at the edges and a blinking ⏩, coming and
    // going with the scale itself (`ui/FastForward.ts`).
    this.fastForward.update(this.frameContext.timeScale);
    this.frameContext.elapsed = this.elapsed;
    this.frameContext.frame = tick.frame;

    // Between the input scan and the player, and it has to be exactly here:
    // `input.update()` has just overwritten the movement stick from the real
    // devices, and the navigator pushes it back on the character's behalf before
    // anybody reads it. Registered as an ordinary system it would be a frame
    // late — which, since the scan happens first, means never moving at all.
    // A fast-forwarded frame (`entities/timeWarp.ts`) is cut into strides here,
    // each an ordinary navigator update and `player.update` — see
    // `FrameStrides`.
    if (!paused && !this.transitions.wiping) this.tapNavigator.steer(this.lookAroundBlocked() ? null : (this.steerPoint ?? this.steerFresh), tick.dt);
    this.steerFresh = null;
    if (!paused) this.strides.step(this.frameContext, this.tapNavigator, this.player, this.parade);

    // **The arrival camera — the three beats Jim asked for.** Jim, 3 September
    // 2026: *"when the bus arrives at the park, the camera needs to face the
    // bus's doors as the children get off the bus, then follow your character
    // as they walk into the park and under the arch, and then once through the
    // arch the camera moves up to its usual pseudo-isometric perspective."*
    //
    // | beat | when | what happens |
    // |---|---|---|
    // | 1 doors | the bus is stopped and unloading | a low three-quarter shot facing the door, orbiting the bus's own drop point |
    // | 2 follow her in | she is walking the bezier | the yaw arcs home and the focus rides with her through the arch |
    // | 3 rise | across the hand-over | the tilt finishes lifting on to the rig's own pose |
    //
    // Every one of those decisions is `arrivalShot(elapsed)`, a pure function
    // of one number, for the reason `arrivalSpawn.ts` exists: `Game` builds a
    // real `WebGLRenderer` and cannot be constructed in a test, so a camera
    // decision made inline *here* is a camera decision no check can reach —
    // which is exactly how the last camera bug on this feature stayed green.
    // This block is wiring and nothing else.
    //
    // **It re-derives the whole camera state from the clock every frame**
    // rather than acting on an edge, which is the trap this file's own `/view`
    // note describes and the one CLAUDE.md records `dayNight.setPaused` dying
    // to: `tick()` re-derives the world every frame, so anything set once here
    // is silently overwritten by whatever runs next.
    //
    // The one thing re-derivation cannot excuse it from is #329 — writing a
    // *constant* to `setZoomTarget` every frame swallows every pinch and wheel
    // notch, because `nudgeZoom` writes the same field. That is why the zoom
    // below is written only while `ArrivalShot.ownsTheZoom` says so, and that
    // flag goes false at **`ARRIVAL_CONTROL_AT`** — the instant she gets the
    // controls, not the later `AT_SHOT_HOME` when the shot finally lands. The
    // two are `ARRIVAL_RISE_TAIL` apart, and the shot is still moving across
    // that gap: the tilt is deliberately still lifting under her hand. Writing
    // the zoom through it would eat her first pinch for those seconds, so it
    // stops at the earlier of the two. The pose has no such competitor — the
    // stick cannot fight it — and is simply driven to the end.
    // **One owner for the focus override, decided once a frame.**
    //
    // Two things in this method want the camera to orbit something other than
    // the player — the arrival's door beat and the keychain rack's zoomed
    // picker — and until now each wrote `IsoCamera`'s single override itself.
    // The rack's branch ends in an unconditional `clearFocusOverride()` for
    // "my picker is shut", which ran *after* the arrival's own write and threw
    // it away every single frame. Measured on the running game: through the
    // whole door beat the camera orbited the player at z 67.70 while
    // `doorFocus` sat at z 64.34, so the shot Jim watched was never the shot
    // the code describes. Nothing failed; there was simply a second writer.
    //
    // So both claim into this, and it is written to the camera exactly once,
    // below the two of them. A third claimant added later inherits the
    // arbitration instead of quietly winning it by being last.
    let focusClaim: Readonly<Vector3> | null = null;

    const arrival = this.world.entrance.arrival;
    const shot = arrival && !arrival.finished ? arrivalShot(arrival.elapsed, arrival.archPassAt) : null;
    if (arrival && shot && !this.arrivalCameraReleased) {
      // **Skippable, and it is the camera that yields, not the bus.** Touching
      // the stick hands the view straight back: the shot stops being driven,
      // so the pose damps home from wherever it had got to and the focus
      // returns to her — it reads as the game getting out of the way. The
      // sequence itself keeps running, because she is not standing anywhere
      // yet and "skipping" it would mean teleporting her, which is a worse
      // answer than a nine-second arrival. She is handed the controls at
      // `ARRIVAL_CONTROL_AT` either way, so this can shorten the watching but
      // can never strand her: there is no state here she can get stuck in and
      // no input that stops the clock.
      if (this.frameContext.input.manualMoveActive) {
        this.arrivalCameraReleased = true;
      } else {
        // Only while it is genuinely moving — see `ArrivalShot.ownsTheZoom`.
        // The shot outlives the zoom by `ARRIVAL_RISE_TAIL`, and writing a
        // constant into a field `nudgeZoom` shares is #329.
        //
        // **The framing snaps on the engaging frame, exactly as the pose
        // does.** Writing only the target here left the zoom damping from the
        // rig's 1 to the shot's, and the realised frame measured in the page
        // opened at 14.958 m and did not reach its declared 3.59 m until
        // t=0.81 — the dolly-in Jim ruled against, surviving in the zoom after
        // it had been fixed in the pose. Same condition as `snapShotOverride`
        // below, for the same reason: this is safe only on the frame the shot
        // takes the camera.
        if (shot.ownsTheZoom) {
          if (this.arrivalCameraEngaged) this.camera.setZoomTarget(shot.zoom);
          else this.camera.snapZoomTarget(shot.zoom);
        }
        // **The shot opens on its pose; it does not fly there.** Jim,
        // 6 September 2026: *"arrival camera — it should START facing the bus,
        // not transition down to there."* `arrivalShot` was corrected to
        // return the door pose from its first frame, which is necessary and
        // was not sufficient: `poseOffset` damps towards whatever target it is
        // given, so the camera still spent about half a second travelling from
        // the rig's 90 m — 8.14 m of eye movement on the very first frame,
        // measured. Snapping on the frame the shot takes the camera is the
        // other half of that fix, and it is safe *only* on that frame, which
        // is what `arrivalCameraEngaged` says: it is false until the shot has
        // engaged and is set true two lines below.
        if (this.arrivalCameraEngaged) {
          this.camera.setShotOverride(shot.yawDegrees, shot.pitchDegrees, shot.distance);
        } else {
          this.camera.snapShotOverride(shot.yawDegrees, shot.pitchDegrees, shot.distance);
        }
        // The focus is *claimed* here, not written — see `focusClaim` below.
        if (shot.watchesTheDoor) {
          focusClaim = arrival.doorFocus;
          // **And the focus opens on its mark too, not only the pose.** The
          // snap above fixes where the eye *stands*; the focus is damped like
          // the ordinary follow, so on the engaging frame the camera would
          // still swing from the player — who is aboard the bus — out to the
          // drop on the pavement. That is the same swoop Jim ruled against,
          // one field along. Safe only on this frame, for the same reason and
          // by the same flag.
          if (!this.arrivalCameraEngaged) this.camera.snapTo(focusClaim);
        }
        this.arrivalCameraEngaged = true;
      }
    }
    if ((!shot || this.arrivalCameraReleased) && this.arrivalCameraEngaged) {
      // **The way out, for every way of leaving** — landed, skipped, finished
      // or disposed. Anything the shot had asserted would otherwise be
      // stranded on the camera for the rest of the session: a park seen for
      // ever from twelve degrees, orbiting a bus door that no longer exists.
      //
      // Clearing the pose override sets its target to `(0, 0, 0)`, which is
      // the rig's own pose *by construction* rather than a remembered copy of
      // it — so beat three lands exactly on the ordinary camera.
      //
      // **This runs exactly once**, because it clears the flag that let it
      // run — which is what makes writing the zoom here safe where writing it
      // every frame is #329. It is needed for the skip: a child who grabs the
      // stick two seconds in is halfway to the bus's wide framing, and without
      // this she would play the rest of the session zoomed out with nothing to
      // tell her why. On the ordinary landing it is a no-op, the shot having
      // already driven the zoom back to 1.
      this.arrivalCameraEngaged = false;
      this.camera.setZoomTarget(1);
      this.camera.clearPoseOverride();
    }

    // The Reptile House's exhibit shot: a chip pressed on an exhibit brings the
    // camera down behind her shoulder to watch the animals react, and home
    // again when they are done or she moves (`reptileHouse/exhibitCamera.ts`).
    // It writes its own pose and zoom and *claims* the focus like the others;
    // the keychain rack below still outranks it, though the two can never
    // hold at once — one is in the park and the other in the hall.
    const exhibitClaim = this.world.reptileHouse.exhibitCamera.apply(this.camera);
    if (exhibitClaim) focusClaim = exhibitClaim;

    // The Library's owl showing her the book she recommends: while the owl
    // names it and says it is glowing, the camera draws back until the child,
    // the owl and the glowing book are all in shot, and comes back to her when
    // the owl is done or the moment she moves (`world/library/bookGlance.ts`).
    // It writes its own zoom and claims the focus like the others; it can
    // never hold with the exhibit shot or the keychain rack — one is in the
    // reading room and they are in the hall and the park.
    const glanceClaim = this.bookGlance.apply(this.camera, this.player);
    if (glanceClaim) focusClaim = glanceClaim;

    // Story time from her cushion: the moment she sits on a story cushion, the
    // camera comes down behind her shoulder to the owl's chair and the
    // children's cushions, holds (breathing) through the owl's flight, the
    // gathering and the reading, and goes home when the story ends or she gets
    // up (`world/library/storyCamera.ts` — the exhibit camera's director and
    // solver). It writes its own pose and zoom and claims the
    // focus like the others; it can never hold with the glance, which needs
    // the owl at her desk, or the exhibit shot and the keychain rack, which are
    // in the hall and the park.
    const storyClaim = this.storyCamera.apply(this.camera, this.player, this.frameContext.dt);
    if (storyClaim) focusClaim = storyClaim;

    // The arcade's claw machine (#825): pressing Play brings the camera down
    // over her shoulder to the glass case, and it holds while she plays and
    // goes home after a won capsule's reveal, or when she stops
    // (`world/arcade/clawCamera.ts` — the exhibit camera's director again).
    // It writes its own pose and zoom and claims the focus like the others;
    // it can never hold with them — it is in the arcade, they are in the
    // hall, the reading room and the park.
    const clawClaim = this.world.arcade.applyClawCamera(this.camera, this.frameContext.dt);
    if (clawClaim) focusClaim = clawClaim;

    // A pet being asked to join her (#1085): the two of them from the side.
    const inviteClaim = this.invites.applyCamera();
    if (inviteClaim) focusClaim = inviteClaim;
    // …and the ferris wheel's keeper, telling her about it.
    const talkClaim = this.boothTalk?.applyCamera();
    if (talkClaim) focusClaim = talkClaim;

    // What she has just drawn, on her. Whatever she presses is the park's as well.
    const shirtClaim = this.shirtShot.apply(tick.dt, this.input.anyPress || this.input.pointerPress !== null);
    if (shirtClaim) focusClaim = shirtClaim;

    // A stall she is looking into (`world/StallView.ts`: the key ring stand and
    // the mall's): a mall stall has a camera of its own (`StallCamera.ts`); the
    // stand is looked at from the park's angle, at the zoom that holds its
    // things on this screen, asked every frame (#418). **Claims, and
    // wins**: she is being asked to choose, and must see what from.
    const stall = this.world.stallView;
    if (stall && !this.stallWas) this.zoomBeforeStall = this.camera.targetZoom;
    if (!stall && this.stallWas) {
      this.camera.setZoomTarget(this.zoomBeforeStall);
      if (this.stallWas.looks) this.camera.clearPoseOverride();
    }
    this.stallWas = stall;
    // Nor one of her line between the camera and a counter it is that close to.
    this.parade.group.visible = !stall?.looks && !this.shirtShot.close;
    if (this.shirtShot.active) this.player.label.withhold();
    if (stall) {
      // She knows who she is, and her name is in the way of what she is choosing.
      this.player.label.withhold();
      if (stall.looks) focusClaim = stall.drive(this.camera, this.frameContext.dt, this.input.keyboardInUse ? 'keys' : this.input.lastDevice === 'gamepad' ? 'pad' : null) ?? focusClaim;
      else {
        this.camera.setZoomTarget(stall.viewZoom(this.camera));
        focusClaim = stall.viewFocus;
      }
    }

    focusClaim ??= this.world.penguinHouse.slideFocus;

    // The single write. Everything above only ever *claims*.
    if (focusClaim) this.camera.setFocusOverride(focusClaim);
    else this.camera.clearFocusOverride();

    // Drag-to-look-around's two per-frame duties (#419).
    //
    // The leash first: she may look anywhere she could *walk*, and no further.
    // The edge of the space she is in (`playBoundsAt`), asked every frame
    // rather than handed to the camera once, is what makes this correct in
    // the castle. Its floors are disjoint spaces hundreds of metres apart and
    // per-space visibility means a camera that leaves the floor she is on
    // renders empty sky; the boundary of the floor she is on is exactly the
    // floor, so the void is unreachable without the camera knowing anything
    // about castles.
    this.camera.setLookBounds(playBoundsAt(this.player.position.x, this.player.position.z));
    // And then: a ride, a mini-game or a panel takes the view back at once,
    // rather than easing. `cancelLook` says why an ease would be wrong here.
    // Unconditional while blocked, deliberately, so a ride that starts
    // mid-drag cannot inherit an offset.
    if (this.lookAroundBlocked()) this.camera.cancelLook();

    // A door's close shot (`throughDoor`) says where the camera is to be
    // before it moves there.
    this.advanceDoorShot(this.frameContext.dt);
    // Her height, hat and all: the framing band (#790) keeps the top of her hat
    // in shot as well as her feet, and the closest pinch is where she fits.
    this.camera.update(
      this.frameContext,
      this.player.position,
      this.player.velocity,
      this.player.framePath,
      this.player.topHeight,
      this.player.flightHeight,
    );
    this.advanceSweep(this.frameContext.dt);
    this.advanceTvFade();
    this.advanceCruiserShot(this.frameContext.dt);
    this.advanceBalloonShot(this.frameContext.dt);
    // Straight after the camera moves and before the sky is drawn: the stars,
    // the moon and the sun all slide with the park so the night sky reads as a
    // place a long way off rather than as wallpaper stuck to the screen. Fed
    // from the isometric rig even while a ride's first-person camera has the
    // world, exactly as the sun's own screen bearing already is.
    this.sky.setParallax(
      this.camera.skyAnchor.x,
      this.camera.skyAnchor.y,
      this.camera.viewHalfHeight,
    );
    // And which camera is about to draw it, which is a different question:
    // parallax above is about where she is *standing* (and is deliberately fed
    // from the isometric rig even mid-ride), this is about where the view is
    // *pointing*. The park's own rig cannot turn, so this collapses to nothing
    // in ordinary play; a ride's first-person camera turns as she turns her
    // head, and without this the whole sky turned with it. See `Sky.setView`.
    this.sky.setView(skyViewFor(this.ownView, this.camera.forward));
    this.world.update(this.frameContext);
    this.ferrisHud?.update(this.frameContext.dt);

    // Nothing between the world and the systems any more. There used to be a
    // line here taking the parade's pets off screen for the length of a hotel
    // nap, because the hotel put a *second* copy of each animal in its pet
    // beds; there is one body per pet now (`Hotel.sendPetsToBed` hands the
    // parade the bed and the parade's own member walks into it), so there is
    // nothing to hide and no second system with an opinion about whether a
    // pet is drawn. See `entities/parade/ParadeMember.ts`.
    for (const system of this.systems) system.update(this.frameContext);
    // Everything has moved: the physics world catches up, carrying riders and
    // moving anybody something walked into (`physics/Physics.ts`). A
    // fast-forwarded frame is sliced so no free body takes a step longer than
    // the physics' own `MAX_STEP`; a real-time frame is one step, but for a long
    // one with somebody in the slide's chute (`Physics.stepFinelyFor`).
    const physicsDt = this.frameContext.dt;
    // Above the ferris wheel's clouds nothing in the park moves, and she is held by the ride.
    if (!this.world.parkAway) this.world.physics.step(physicsDt, this.warp.scale > 1 ? substepsFor(physicsDt) : 1);

    if (this.whenThere?.()) this.whenThere = null;
    // Last of all that moves: the pet nods on top of however it stood.
    this.invites.update(this.frameContext.dt, this.elapsed);
    this.boothTalk?.update(this.frameContext.dt);
    if (this.selfie) {
      this.world.labels.quiet = true;
      this.selfie.update(tick.dt);
      // What comes between this camera and her still fades.
      this.foliageFade.closeUp = this.selfie?.face ?? null;
      this.foliageFade.update({ ...this.frameContext, dt: tick.dt });
      // A photo was laid out in its own shape; the screen has it between the bands. Over, there are none.
      const { wide, tall } = this.selfie?.between ?? { wide: 1, tall: 1 };
      this.sky.setPicture(wide, tall);
      this.sky.setView(skyViewFor(this.ownView, this.camera.forward));
    }
    // And after everything that poses her: the strings end in her hand as drawn.
    // Put away where no hand of hers holds them: seen through her own eyes, on
    // the stage of her wardrobe, up in the basket (they would float in the
    // burner), and in the Rail Race, whose wind would lay them across her face.
    // The telly's fade has its own say.
    if (!this.tvWatchFade?.active) {
      const racing = this.cameraOverride !== null && this.cameraOverride === this.world.railRace.rideView?.camera;
      this.heldBalloons.group.visible = this.player.group.visible && !this.dressUp && !this.shirtShot.close && !racing && !(this.world.balloon?.isRiding ?? false);
    }
    const stallShot = this.stallWas?.looks?.shot;
    this.heldBalloons.update(this.frameContext, this.view, stallShot ? stallShot.yawDegrees * DEG : null);

    this.updateHud(tick);
    // Every label has said what it wants this frame; now the one owner decides
    // which are drawn — after every system, against the camera about to draw.
    const view = { camera: this.view, width: this.engine.width, height: this.engine.height };
    this.player.keepNameInView(view);
    this.world.labels.resolve(view, tick.dt);
    // The owl fades while she is close to the lens that draws this frame, and
    // only for the drawing (`world/library/owlLensFade.ts`).
    (this.view).getWorldPosition(this.drawnEye);
    const owl = this.world.library.owlIfFurnished;
    if (owl && !this.owlFade) this.owlFade = new OwlLensFade(owl);
    if (!draw) {
      // A `?clock=` step draws nothing, but the simulation still hears what
      // the draw would have told it about the camera.
      if (!this.miniGames.hidesPark) this.noteView();
      return;
    }
    this.owlFade?.apply(this.drawnEye);
    // Not while a cover is up: nobody sees it come, and the cover's own work comes first.
    if (this.parkWarmup.readyToDraw && !this.miniGames.hidesPark && !this.revealHold.holding) {
      runSlices(LATE_WORK_MS);
      this.arrivals.update(tick.dt);
    }
    this.perfProbe?.attribution.renderBegin();
    this.render();
    this.perfProbe?.attribution.renderEnd();
    this.owlFade?.restore();
    this.finishLeftoverWarmup();
    // A route asked between now and the next tick — a tap, a press on the map —
    // is answered at the start of that tick, out of that frame's budget, rather
    // than spending a second budget in the gap (see `RouteScheduler.endFrame`).
    this.routes.endFrame();
  }

  /**
   * **May the park's warm-up run now?** Only with the park as the scene's
   * picture and the park's lights as its lights: she is in the garden, no
   * ride is lighting the scene its own way (`World.rideLightsTheScene` — the
   * Rail Race's headlamps, the ferris wheel's ride; every light count is a
   * different program), and no curtain game has the screen instead. Anywhere
   * else, the park's programs would be keyed on lights the park is never
   * drawn under. Riding anything else is fine — the cat bus's arrival above
   * all, which a skip pressed early leaves her on behind the boot's cover.
   */
  private parkWarmupCanRun(): boolean {
    return (
      spaceAt(this.player.position.x, this.player.position.z) === SPACE_GARDEN &&
      !this.world.rideLightsTheScene &&
      !this.miniGames.hidesPark
    );
  }

  /**
   * The park's warm-up is finished behind a cover — the bus, the boot's, the
   * first iris over the park ({@link parkWarmup}). This only ever has work
   * when one of those let go before it was done (`RevealHold`'s time limit,
   * for a driver that never answers): then the rest is done a little a frame
   * while she plays, rather than left to link on first sight. Never during a
   * hold — the cover's own share is in `revealHold`'s work.
   */
  private finishLeftoverWarmup(): void {
    // Its last step, the draw, is only ever done behind a cover.
    if (this.parkWarmup.readyToDraw || this.revealHold.holding || !this.parkWarmupCanRun()) return;
    if (!this.leftoverWarmupNoted && this.revealHold.holds.length > 0) {
      this.leftoverWarmupNoted = true;
      console.warn(
        `Land of Good Places: the park's shader warm-up was not finished behind the cover ` +
          `(${this.parkWarmup.phase}, ${this.parkWarmup.progress.remaining} slices left) — finishing it in play.`,
      );
    }
    this.stepParkWarmup(LEFTOVER_WARMUP_BUDGET_MS);
  }

  private leftoverWarmupNoted = false;

  /**
   * One share of the park's warm-up in a frame she plays in, told to
   * `?perf=1`'s attribution when it is on, so a slow frame says the warm-up
   * was in it. (A held share runs inside `Game.render`, in a frame nobody
   * sees, and is that frame's render time — the record says it was held.)
   */
  private stepParkWarmup(budgetMs: number): boolean {
    const warmup = this.parkWarmup;
    const perf = this.perfProbe;
    if (!perf) return warmup.advance(budgetMs);
    const slices = warmup.slicesCompiled;
    const started = performance.now();
    const ready = warmup.advance(budgetMs);
    perf.attribution.noteWarmup(performance.now() - started, warmup.slicesCompiled - slices);
    return ready;
  }

  /**
   * How far the haze is pushed out for `camera` (`DayNight.fitFogTo`): all the
   * way for a ride's own; not at all for the follow camera, whose view is from
   * the ground — except while it follows her down under her parachute, when it
   * is as high as she is and eases back to the ground's own as she lands.
   */
  private aloft(camera: PerspectiveCamera): number {
    if (camera !== this.camera.camera) return 1;
    return smoothstep(0, PARACHUTE_HAZE_HEIGHT, this.world.balloon?.parachute?.heightNow ?? 0);
  }

  /**
   * What drawing the park tells the simulation about the camera, before the
   * draw: only the children this camera can see are drawn (step 4 of
   * docs/perf/FRAME-DROPS-2026-11.md; `check:crowd-cull`) — the same call picks
   * each child's level of detail by how much of the picture she fills (step 16;
   * `core/instancedLod.ts`) — and the children it
   * cannot see are simulated in fewer, longer steps (step 11;
   * `entities/npc/simLod.ts`, `check:npc-sim-lod`) — same camera, after the
   * cull has brought its world matrix up to date. Each railway bridge's level
   * of detail is chosen the same way (`world/train/bridgeLod.ts`). Its own
   * method so a `?clock=` step, which draws nothing, tells it too.
   */
  private noteView(): PerspectiveCamera {
    const camera = this.view;
    camera.updateWorldMatrix(true, false);
    this.world.castleShow.shutInFor(camera, this.parkWarmup.ready && !this.miniGames.hidesPark);
    this.world.fireworks?.seenThrough(camera, this.picturing ? this.pictureTall : this.engine.height);
    chooseBridgeLevels(this.engine.scene, camera);
    chooseFarScenery(this.engine.scene, camera);
    this.world.building.ballPit.chooseFor(camera);
    this.world.dayNight.fitFogTo(camera, this.aloft(camera));
    this.world.dayNight.fitShadowsTo(camera, this.aloft(camera));
    cullCrowdsFor(this.engine.scene, camera, this.world.dayNight.keyLight);
    noteNpcViewCamera(camera);
    return camera;
  }

  private footTaken = 0;

  private updateHud(tick: LoopTick): void {
    this.hud.setFps(tick.fps);
    this.hud.setGamepadConnected(this.input.gamepadConnected);
    setHintDevice(this.input.lastDevice);
    // Nothing to hop while a slide has hold of you or while a panel is up, and
    // the buttons sit right where the view of the ride — or the panel's own OK
    // button — is. See {@link screenIsBusy}.
    // …except up in the hot air balloon, where the hop button is how she
    // jumps out (Jim, 21 Dec 2026), and wears a parachute to say so.
    const jumpOut = (this.world.balloon?.canJumpOut ?? false) && !gameStore.get().paused;
    this.screenControls.setVisible((!this.screenIsBusy() && !this.world.reptileHouse.babyCloseup.active) || jumpOut);
    this.screenControls.setParachuteAvailable(jumpOut);
    if (this.world.balloon) this.world.balloon.jumpButtonOnScreen = this.screenControls.shown;
    this.actionChips.footIsTheirs = this.world.stallView?.looks != null;
    this.actionChips.pictureStill = this.world.stallView?.looks?.arrived === true;
    this.actionChips.hopTakes = jumpOut ? this.screenControls.hopTakes : 0;
    const onRide = this.endableRide() !== null;
    this.screenControls.setLeave(onRide || this.miniGames.hidesPark || (this.selfie?.held ?? false));
    // The pointer comes back for anything with buttons in it.
    mouseLook.hold(this.panelIsOpen() || this.world.planetarium.watching || this.world.penguinHouse.feeding || gameStore.get().paused);
    this.screenControls.setLookHint(mouseLook.looking ? 'free' : mouseLook.offered ? 'start' : null);
    // Words at the foot of the screen stand over the buttons there, never under them.
    const footTaken = Math.round(Math.max(this.actionChips.footTaken, this.screenControls.footTaken));
    if (footTaken !== this.footTaken) {
      this.footTaken = footTaken;
      this.uiRoot.style.setProperty('--foot-taken', `${footTaken}px`);
    }
    // Where Escape pauses, or has: not on a ride it ends, nor over a panel.
    const pausable =
      !onRide &&
      !this.selfie &&
      !this.panelIsOpen() &&
      !this.miniGames.active &&
      !this.dressUp &&
      !this.world.arcade.clawPlaying &&
      !this.world.planetarium.watching &&
      !this.world.penguinHouse.feeding &&
      this.world.stallView === null;
    this.screenControls.setPause(pausable ? gameStore.get().paused : null);
    // The subtitles only once the view has arrived at the telly, not on the way
    // in — and the remote out of her hand to its corner then too.
    const tvArrived = this.tvWatch !== null && this.cameraOverride === this.tvWatch.camera;
    this.tvWatch?.viewArrived(tvArrived);
    this.tvSubtitles.update(tvArrived);
    const starShow = this.world.planetarium.show;
    if (starShow) this.world.planetarium.viewArrived(this.cameraOverride === starShow.camera);
    if (this.world.penguinHouse.feeding) this.world.penguinHouse.viewArrived(this.cameraOverride === this.world.penguinHouse.feedingCamera);
    // The hop button re-skins itself into the fly button on exactly the same
    // question the take-off itself asks — a pack on her back and room here to
    // use it — so a control that looks like it will fly and a take-off that is
    // refused can never happen at once.
    this.screenControls.setJetpackAvailable(this.player.canFlyHere);
    this.hud.updateDebug([
      // The park clock lives here now rather than in a pill of its own: the
      // family had the clock removed from the HUD entirely (GAME_DESIGN.md,
      // "The top bar takes too much space"), but a grown-up debugging the
      // day/night cycle still wants to see it.
      `${this.world.dayNight.formatClock()} day ${gameStore.get().world.dayCount + 1}`,
      `x ${this.player.position.x.toFixed(1)} z ${this.player.position.z.toFixed(1)}`,
      `zoom ${this.camera.zoom.toFixed(2)}`,
      `night ${this.world.dayNight.nightFactor.toFixed(2)}`,
      `colliders ${this.world.physics.colliderCount}`,
    ]);
  }

  /** Fetches the culler ({@link ITEM_CULL}) and starts using it from the next frame. */
  private loadItemCull(): void {
    ITEM_CULL.load().then(
      ({ ItemCull, itemCullRoots }) => {
        // Under `?clock=` it files whole at the next draw, not within a
        // wall-clock budget, so a check sees the same frame on every machine.
        this.itemCull = new ItemCull(
          undefined,
          () => itemCullRoots(this.world, { player: this.player.group, parade: this.parade.group, highlights: this.highlights.group }),
          this.checkClock !== null,
          this.shadowJoin,
        );
        // The culler itself, for a harness to time in a loop on a held frame.
        if (perfRequested()) (window as unknown as { __itemCull?: ItemCull }).__itemCull = this.itemCull;
      },
      (error: unknown) => console.warn('item culling did not load; the park is drawn whole', error),
    );
  }

  /**
   * When set, the world renders through this camera instead of the isometric
   * one — the first-person rides. The sky pass keeps the park's sky.
   */
  private cameraOverride: import('three').PerspectiveCamera | null = null;

  /** A picture being taken, for this one draw ({@link picture}). */
  private picturing: PerspectiveCamera | null = null;
  private pictureTall = 1;

  /**
   * Whoever has the view instead of the park's own camera, or null: a selfie
   * outranks the ride she takes it on, whose {@link cameraOverride} goes on
   * underneath, cuts and all, to be come back to.
   */
  private get ownView(): PerspectiveCamera | null {
    return this.picturing ?? this.selfie?.view ?? this.cameraOverride;
  }

  /** What the park is drawn through. */
  private get view(): PerspectiveCamera {
    return this.ownView ?? this.camera.camera;
  }

  /**
   * **The view moving from one camera to another, round her** — every way
   * into and out of first person that is not the Skyride's own boarding shot
   * (Jim, 19 Dec 2026: *"everywhere else we go to first person should
   * transition"*), and the slide's way home from its last shot. One glide
   * ({@link RideGlide}, the Skyride's), driven here on a clock: from whatever
   * is drawing the view now to `to` — a ride's camera, or `null` for her own —
   * over `seconds`, eased, and then `to` has the view. Anything else taking the
   * view ends it where it is.
   *
   * `eye` is a first-person eye she must not be drawn round: `'to'`, getting
   * in (its camera read each frame, as it may be moving); `'from'`, getting
   * out (where it was as the move set off — the train it is mounted on may
   * leave). Her model goes while the view is within
   * {@link CRUISER_HIDE_HER_WITHIN} of it. `null`: she stays drawn.
   *
   * There used to be a second, hand-written copy of the same swing for the
   * slide's way home (`glideHome`), which blended the lens on its own rather
   * than the framing; it is this now.
   */
  private sweepView(to: PerspectiveCamera | null, eye: 'to' | 'from' | null, seconds: number): void {
    const from = this.cameraOverride ?? this.camera.camera;
    // Her own camera settled on her where she is, so the move heads somewhere
    // still: one still catching up from a ride's lag flew the slide's glide
    // out past the pit and back (park 2: a frame of the park wall from 20 m up).
    if (to === null) this.camera.snapToPlayer(this.player.position);
    this.sweep.start(from, this.player.position);
    this.sweepTo = to;
    this.sweepEyeLive = eye === 'to' ? to : null;
    this.sweepHides = eye !== null;
    if (eye === 'from') from.getWorldPosition(this.sweepEyeAt);
    this.sweepSeconds = seconds;
    this.sweepFor = 0;
    this.cameraOverride = this.sweep.camera;
    this.advanceSweep(0);
  }

  /** The camera drawn through while {@link sweepView} moves the view. */
  private readonly sweep = new RideGlide();
  /** Seconds into {@link sweepView}'s move; NaN when none is going. */
  private sweepFor = Number.NaN;
  private sweepSeconds = 1;
  /** Where the move is going: a ride's camera, or null for her own. */
  private sweepTo: PerspectiveCamera | null = null;
  /** Getting in: the eye she is hidden near, read each frame. */
  private sweepEyeLive: PerspectiveCamera | null = null;
  /** Where that eye is (getting out: where it was). */
  private readonly sweepEyeAt = new Vector3();
  /** She is hidden near {@link sweepEyeAt}. */
  private sweepHides = false;

  /** A frame of {@link sweepView}, after her own camera has moved. */
  private advanceSweep(dt: number): void {
    if (Number.isNaN(this.sweepFor)) return;
    if (this.cameraOverride !== this.sweep.camera) {
      this.sweepFor = Number.NaN;
      return;
    }
    // Not on while the view is held (a ride's new car warming): it would
    // open part-way through the move.
    if (!this.revealHold.holding) this.sweepFor += dt;
    const k = smoothstep(0, 1, this.sweepFor / this.sweepSeconds);
    this.sweep.blend(this.sweepTo ?? this.camera.camera, this.player.position, k);
    if (this.sweepHides) {
      this.sweepEyeLive?.getWorldPosition(this.sweepEyeAt);
      this.player.group.visible = this.sweep.camera.position.distanceTo(this.sweepEyeAt) > CRUISER_HIDE_HER_WITHIN;
    }
    if (k < 1) return;
    this.sweepFor = Number.NaN;
    this.cameraOverride = this.sweepTo;
    // In her eyes at the end of a way in; drawn at the end of anything else, and
    // on a big ride whose view has cut to her while this one was held or moving.
    const shown = this.world.thrillRides.some((ride) => ride.camera === this.sweepTo && ride.showsHer);
    this.player.group.visible = shown || this.sweepEyeLive === null;
  }

  /**
   * **Her and her balloons out of the way of the telly** — dissolved as the
   * view goes in to her eyes on the sofa, all but the arm holding the remote,
   * and back as it comes out (`world/hotel/tv/watchFade.ts`). Her pets are
   * not faded: they sit in front of the telly, watching with her. After
   * {@link advanceSweep}, whose showing and hiding of her it has the last
   * word over while it runs.
   */
  private advanceTvFade(): void {
    const sweeping = !Number.isNaN(this.sweepFor);
    const u = sweeping ? Math.min(1, this.sweepFor / this.sweepSeconds) : 1;
    let move: WatchMove;
    if (this.tvWatch) move = sweeping && this.sweepTo === this.tvWatch.camera ? { kind: 'in', k: u } : { kind: 'watching' };
    else if (this.tvWatchFade?.active) move = sweeping && this.sweepTo === null ? { kind: 'out', k: u } : { kind: 'none' };
    else return;
    this.watchFade().set(watchShown(move));
  }

  /** {@link tvWatchFade}, made the first time it is asked for. */
  private watchFade(): WatchFade {
    this.tvWatchFade ??= new WatchFade([
      { root: this.player.group, keep: () => this.tvWatch?.keep() ?? [] },
      { root: this.heldBalloons.group },
    ]);
    return this.tvWatchFade;
  }

  /**
   * **From the ride's last shot to her own camera, moving** ({@link sweepView}):
   * over {@link GLIDE_HOME_SECONDS} the view swings round her from where the
   * ride left it to where her camera is, and then her camera has it. No wipe
   * and no cut: what was on screen stays on screen while she gets up in it.
   */
  private glideHome(): void {
    this.player.group.visible = true;
    if (!this.cameraOverride) return;
    this.sweepView(null, null, GLIDE_HOME_SECONDS);
  }

  /**
   * **Through a door, seen** — Jim, 19 Dec 2026: *"going into any indoor
   * space, the camera should sweep in to show the player going through the
   * door from close up; same on exiting."* `InteriorControls.throughDoor`, for
   * every building's doors at once (`SpaceManager.throughDoor`).
   *
   * As she comes up to the doorway the park's camera comes down and in close
   * on her ({@link DOOR_CLOSE_PITCH_DEGREES}, {@link DOOR_CLOSE_HALF_HEIGHT}). The
   * two sides of a door are different places hundreds of metres apart, so the
   * step between them is still the iris — but a late, short one, closing over
   * the close-up of her in the doorway rather than over the park, and opening
   * on the same close-up the far side, where she is walking in from the door
   * as the camera goes back out to her own framing. Everything the iris holds
   * for — a room still being fetched, a view still warming — it still holds
   * for. A door that refused her (its room could not be fetched) leaves her
   * where she was, and she is not walked on into it again.
   */
  private throughDoor(midpoint: () => void, ready?: Promise<unknown> | (() => Promise<unknown>), opened?: () => void): void {
    const her = this.player;
    this.closeInOnTheDoor();
    window.clearTimeout(this.doorTimer);
    this.doorTimer = window.setTimeout(
      () =>
        this.transitions.irisWipe(
          () => {
            // Any walk she was on ends here: left going, it walked her on
            // towards a point back outside, and out of the door again.
            this.tapNavigator.cancel();
            // The far side opens on the close shot, already there — set before
            // the door's own snap (`SpaceManager`'s `snapCamera`), so the snap
            // aims at her for the zoom it will be drawn at, exactly where the
            // follow aims on the next frame (`check:camera-framing`'s doors).
            this.camera.snapShotOverride(CAMERA_YAW_DEGREES, DOOR_CLOSE_PITCH_DEGREES, DOOR_CLOSE_DISTANCE);
            this.camera.snapShotZoom(this.doorClose);
            midpoint();
            this.doorWent = her.position.distanceTo(this.doorFrom) > DOOR_WENT_THROUGH;
            this.doorIn.copy(her.position);
            this.doorInFacing = her.facing;
            this.doorShot = 'held';
          },
          opened,
          ready,
          () => {
            if (this.doorShot !== 'held') return;
            this.doorShot = 'out';
            this.doorShotFor = 0;
            // From where the door put her and the way it faced her, not from
            // where she is by now: the key that walked her in is often still
            // held behind the iris, and turned her to the park's bearing, which
            // sent her at the Reptile House's stall instead of into the room (#1129).
            if (this.doorWent) this.walkOnThroughDoor(DOOR_WALK_IN_FROM, this.doorIn, this.doorInFacing);
          },
        ),
      Math.max(0, DOOR_IN_SECONDS - IRIS_CLOSE_SECONDS) * 1000,
    );
  }

  /**
   * **Into a booth through its door, seen** — the Spooky House's door, and
   * every striped booth's: the same close shot as {@link throughDoor}, her
   * walking on into the door as the camera comes in, and then the booth's own
   * curtain closes over the close-up. When it opens again on the park she is
   * where she was, at the door, so she turns and walks out of it as the camera
   * goes back out ({@link advanceDoorShot}). A ride a booth sells (the ferris
   * wheel's kiosk) boards at once, with its own way in.
   */
  private intoBooth(stallId: string): void {
    if (this.world.sellsARide(stallId) || this.player.riding || this.miniGames.frozen || this.doorShot !== null) {
      this.miniGames.enter(stallId);
      return;
    }
    this.tapNavigator.cancel();
    this.closeInOnTheDoor();
    window.clearTimeout(this.doorTimer);
    this.doorTimer = window.setTimeout(() => {
      if (this.doorShot !== 'in') return;
      this.tapNavigator.cancel();
      this.miniGames.enter(stallId);
      // Its curtain is closing over her: held close until it opens again.
      // Refused (something else had her first): back out at once.
      this.doorShot = this.miniGames.frozen ? 'booth' : 'out';
      this.doorShotFor = 0;
    }, DOOR_IN_SECONDS * 1000);
  }

  /**
   * {@link throughDoor}'s and {@link intoBooth}'s start: her zoom kept and the
   * close shot's worked out. She is not walked on: a door's band fires 0.4 m
   * short of its boards (`spookyHouse/layout.ts`), inside the walk's own
   * arrival distance, and a longer step only pressed her into a shut door —
   * she arrives at it as the camera comes in, and is seen walking in from it
   * the far side.
   */
  private closeInOnTheDoor(): void {
    if (this.doorShot === null) this.doorZoom = this.camera.targetZoom;
    this.doorClose = Math.min(
      CAMERA_ZOOM_MAX,
      Math.max(this.doorZoom, this.camera.zoomToFit(DOOR_CLOSE_HALF_WIDTH, DOOR_CLOSE_HALF_HEIGHT, 0)),
    );
    this.doorShot = 'in';
    this.doorShotFor = 0;
    this.doorFrom.copy(this.player.position);
    this.camera.cancelLook();
  }

  /**
   * {@link throughDoor}'s camera: `'in'`, coming in close; `'held'`, close,
   * behind the iris; `'booth'`, close, behind a booth's curtain; `'out'`,
   * going back out.
   */
  private doorShot: 'in' | 'held' | 'booth' | 'out' | null = null;
  private doorShotFor = 0;
  /** Her own zoom before the door's close shot took it, given back as it ends. */
  private doorZoom = 1;
  /** The close shot's zoom. */
  private doorClose = 1;
  /** Where she stood as the door took her — to tell whether it did. */
  private readonly doorFrom = new Vector3();
  /** The door took her through (she is the far side of it now). */
  private doorWent = false;
  /** Where the door put her the far side, and the way it faced her. */
  private readonly doorIn = new Vector3();
  private doorInFacing = 0;
  private doorTimer = 0;

  /** She walks to `metres` on from `at`, the way `facing` — in from a doorway, or out of a booth's. Already that far on, she is not walked back. */
  private walkOnThroughDoor(metres: number, at: Readonly<Vector3>, facing: number): void {
    const her = this.player.position;
    if ((her.x - at.x) * Math.sin(facing) + (her.z - at.z) * Math.cos(facing) >= metres) return;
    const ahead = { x: at.x + Math.sin(facing) * metres, y: at.y, z: at.z + Math.cos(facing) * metres };
    this.tapNavigator.walkFor([ahead], () => undefined, true);
  }

  /** A frame of {@link throughDoor}'s camera, before her own camera moves: where it is to be. */
  private advanceDoorShot(dt: number): void {
    if (this.doorShot === 'booth') {
      if (this.miniGames.frozen) return;
      // The booth's curtain is opening on the park: out of its door.
      this.doorShot = 'out';
      this.doorShotFor = 0;
      this.tapNavigator.cancel();
      this.walkOnThroughDoor(DOOR_WALK_IN_FROM, this.player.position, this.player.facing + Math.PI);
    }
    if (this.doorShot === null || this.doorShot === 'held') return;
    this.doorShotFor += dt;
    if (this.doorShot === 'in') {
      this.doorPose(smoothstep(0, 1, this.doorShotFor / DOOR_IN_SECONDS));
      return;
    }
    const k = this.doorShotFor / DOOR_OUT_SECONDS;
    if (k < 1) {
      this.doorPose(1 - smoothstep(0, 1, k));
      return;
    }
    this.doorShot = null;
    this.camera.clearPoseOverride();
    this.camera.setZoomTarget(this.doorZoom);
  }

  /** The door's shot, `close` of the way from her own camera's pose and zoom to the close one. */
  private doorPose(close: number): void {
    this.camera.setShotOverride(
      CAMERA_YAW_DEGREES,
      lerp(CAMERA_PITCH_DEGREES, DOOR_CLOSE_PITCH_DEGREES, close),
      CAMERA_DISTANCE * Math.pow(DOOR_CLOSE_DISTANCE / CAMERA_DISTANCE, close),
    );
    this.camera.setZoomTarget(this.doorZoom * Math.pow(this.doorClose / this.doorZoom, close));
  }

  /** The Skyride's camera move under way: `'in'`, her getting in; `'out'`, getting out ({@link advanceCruiserShot}). */
  private cruiserShot: 'in' | 'out' | null = null;
  private readonly cruiserGlide = new RideGlide();
  /** Seconds into the move home out of her eyes. */
  private cruiserOutFor = 0;
  /** Her own zoom before the Skyride's close shot took it, given back when she has walked off. */
  private cruiserZoom = 1;
  /** The close shot's zoom ({@link CRUISER_CLOSE_HALF_WIDTH}). */
  private cruiserClose = 1;
  /** She is being walked off the ride, down its stairs ({@link walkOffTheCruiser}). */
  private cruiserWalking = false;
  private readonly cruiserEye = new Vector3();

  /**
   * **The Skyride, seen getting in and out** — Jim, 19 Dec 2026: *"zoom into
   * the player when getting on to smoothly show them getting on the ride and
   * them transition via camera movement to first person. When getting off, the
   * camera zooms in on the player again and they auto-walk off the stairs to
   * the bottom"*. A frame of it, after her own camera has moved.
   *
   * Getting in, as far through as the ride says (`Coaster.boardingShot`): her
   * own camera comes in close on her as she walks to the car and hops in, then
   * the view glides from there into her eyes ({@link RideGlide}) and the
   * ride's camera has it. Getting out ({@link cruiserHome}), the view glides
   * from her eyes back to her own camera, close, as she hops out; her walk
   * down the stairs is {@link walkOffTheCruiser}'s. Anything else taking the
   * view — a let-go's iris — ends it.
   */
  private advanceCruiserShot(dt: number): void {
    const coaster = this.world.coaster;
    const glide = this.cruiserGlide;
    const eye = coaster.rideView?.camera ?? null;
    if (this.cruiserShot === 'in') {
      const shot = coaster.boardingShot;
      if (!eye || !coaster.isRiding || (this.cameraOverride !== null && this.cameraOverride !== glide.camera)) {
        this.cruiserShot = null;
        return;
      }
      if (!shot) {
        // In, and the view in her eyes: the ride's camera has it.
        this.cruiserShot = null;
        this.cameraOverride = eye;
        this.player.group.visible = false;
        return;
      }
      if (shot.intoEyes <= 0) {
        this.camera.setZoomTarget(lerp(this.cruiserZoom, this.cruiserClose, smoothstep(0, CRUISER_CLOSE_IN_BY, shot.climb)));
        return;
      }
      if (this.cameraOverride !== glide.camera) {
        glide.start(this.camera.camera, this.player.position);
        this.cameraOverride = glide.camera;
      }
      glide.blend(eye, this.player.position, smoothstep(0, 1, shot.intoEyes));
      this.player.group.visible = glide.camera.position.distanceTo(eye.getWorldPosition(this.cruiserEye)) > CRUISER_HIDE_HER_WITHIN;
      return;
    }
    if (this.cruiserShot === 'out') {
      if (this.cameraOverride !== glide.camera) {
        this.cruiserShot = null;
        this.player.group.visible = true;
        return;
      }
      this.cruiserOutFor += dt;
      const k = smoothstep(0, 1, this.cruiserOutFor / CRUISER_OUT_OF_HER_EYES_SECONDS);
      glide.blend(this.camera.camera, this.player.position, k);
      this.player.group.visible = glide.camera.position.distanceTo(this.cruiserEye) > CRUISER_HIDE_HER_WITHIN;
      if (k >= 1) {
        this.cruiserShot = null;
        this.cameraOverride = null;
        this.player.group.visible = true;
      }
    }
  }

  /** Home on the Skyride: her own camera put close on her, and the view glides there from her eyes as she gets out. */
  private cruiserHome(): void {
    const eye = this.world.coaster.rideView?.camera ?? null;
    this.camera.snapToPlayer(this.player.position);
    this.camera.snapZoomTarget(this.cruiserClose);
    if (!eye || this.cameraOverride !== eye) {
      this.cameraOverride = null;
      this.player.group.visible = true;
      return;
    }
    this.cruiserGlide.start(eye, this.player.position);
    eye.getWorldPosition(this.cruiserEye);
    this.cruiserOutFor = 0;
    this.cruiserShot = 'out';
    this.cameraOverride = this.cruiserGlide.camera;
    this.advanceCruiserShot(0);
  }

  /**
   * **Out of the Skyride's car: walked through its gate and down its stairs
   * to the ground**, her hands not fighting it (`TapNavigator.walkFor`), and
   * given the controls and her own zoom back at the bottom — or wherever the
   * walk ends, if it cannot finish; at once with nowhere to walk (`way` null:
   * let go).
   */
  private walkOffTheCruiser(way: readonly Vector3[] | null): void {
    const done = (): void => {
      this.cruiserWalking = false;
      this.camera.setZoomTarget(this.cruiserZoom);
    };
    this.cruiserWalking = true;
    // Not by the stairs, for her in her wheelchair: across the exit platform
    // to its lift, and down in that.
    const lift = way && this.player.usesWheelchair ? this.world.coaster.lifts.exit : undefined;
    if (lift && this.tapNavigator.walkFor([lift.standAt(1)], (arrived) => {
      if (!arrived || !lift.carry(0, done)) done();
    })) return;
    if (!way || !this.tapNavigator.walkFor(way, done)) done();
  }

  /** The balloon's camera move under way: `'in'`, her getting in; `'out'`, getting out ({@link advanceBalloonShot}). */
  private balloonShot: 'in' | 'out' | null = null;
  /** A tap while she floats down under a parachute, turned into the ground point she steers for. */
  private readonly parachuteTap = new Vector2();
  private readonly parachuteRay = new Raycaster();
  private readonly parachuteAim = new Vector3();
  private readonly balloonGlide = new RideGlide();
  /** Seconds into the move home out of her eyes. */
  private balloonOutFor = 0;
  /** Her own zoom before the balloon's close shot took it, given back once she is out. */
  private balloonZoom = 1;
  /** The close shot's zoom ({@link BALLOON_CLOSE_HALF_WIDTH}). */
  private balloonClose = 1;
  private readonly balloonEye = new Vector3();

  /**
   * **The hot air balloon, seen getting in and out** — the Skyride's shot
   * ({@link advanceCruiserShot}) for the balloon (Jim, 19 Dec 2026: *"Like
   * elsewhere, the transition to first-person should be a camera sweep"*).
   * Getting in, her own camera comes in close on her as she walks to the
   * basket and hops in, then the view glides into her eyes ({@link RideGlide})
   * and the balloon's camera has it. Home on the deck ({@link balloonHome}), the
   * view glides back out of her eyes to her own camera, close, as she hops out.
   */
  private advanceBalloonShot(dt: number): void {
    const balloon = this.world.balloon;
    if (!balloon) return;
    if (this.balloonShot === null) return;
    const glide = this.balloonGlide;
    const eye = balloon.rideView?.camera ?? null;
    if (this.balloonShot === 'in') {
      const shot = balloon.boardingShot;
      if (!eye || !balloon.isRiding || (this.cameraOverride !== null && this.cameraOverride !== glide.camera)) {
        this.balloonShot = null;
        return;
      }
      if (!shot) {
        this.balloonShot = null;
        this.cameraOverride = balloon.viewCamera;
        this.player.group.visible = balloon.showsHer;
        return;
      }
      if (shot.intoEyes <= 0) {
        this.camera.setZoomTarget(lerp(this.balloonZoom, this.balloonClose, smoothstep(0, CRUISER_CLOSE_IN_BY, shot.climb)));
        return;
      }
      if (this.cameraOverride !== glide.camera) {
        glide.start(this.camera.camera, this.player.position);
        this.cameraOverride = glide.camera;
      }
      glide.blend(eye, this.player.position, smoothstep(0, 1, shot.intoEyes));
      this.player.group.visible = glide.camera.position.distanceTo(eye.getWorldPosition(this.balloonEye)) > CRUISER_HIDE_HER_WITHIN;
      return;
    }
    if (this.cameraOverride !== glide.camera) {
      this.balloonShot = null;
      this.player.group.visible = true;
      return;
    }
    this.balloonOutFor += dt;
    const k = smoothstep(0, 1, this.balloonOutFor / CRUISER_OUT_OF_HER_EYES_SECONDS);
    glide.blend(this.camera.camera, this.player.position, k);
    this.player.group.visible = glide.camera.position.distanceTo(this.balloonEye) > CRUISER_HIDE_HER_WITHIN;
    if (k >= 1) {
      this.balloonShot = null;
      this.cameraOverride = null;
      this.player.group.visible = true;
      this.camera.setZoomTarget(this.balloonZoom);
    }
  }

  /**
   * **Out she jumps** (Jim, 21 Dec 2026): the view glides out of her eyes onto
   * her own camera, which follows her and her pets down under their chutes —
   * the way home's glide does ({@link balloonHome}), at the zoom she had before
   * she got in.
   */
  private balloonJumped(): void {
    const eye = this.world.balloon?.rideView?.camera ?? null;
    this.camera.snapToPlayer(this.player.position);
    this.camera.snapZoomTarget(this.balloonZoom);
    if (!eye || this.cameraOverride !== eye) {
      this.balloonShot = null;
      this.cameraOverride = null;
      this.player.group.visible = true;
      return;
    }
    this.balloonGlide.start(eye, this.player.position);
    eye.getWorldPosition(this.balloonEye);
    this.balloonOutFor = 0;
    this.balloonShot = 'out';
    this.cameraOverride = this.balloonGlide.camera;
    this.advanceBalloonShot(0);
  }

  /** Home on the deck: her own camera put close on her, and the view glides there from her eyes as she gets out. */
  private balloonHome(): void {
    const eye = this.world.balloon?.rideView?.camera ?? null;
    this.camera.snapToPlayer(this.player.position);
    this.camera.snapZoomTarget(this.balloonClose);
    if (!eye || this.cameraOverride !== eye) {
      this.cameraOverride = null;
      this.player.group.visible = true;
      this.camera.setZoomTarget(this.balloonZoom);
      return;
    }
    this.balloonGlide.start(eye, this.player.position);
    eye.getWorldPosition(this.balloonEye);
    this.balloonOutFor = 0;
    this.balloonShot = 'out';
    this.cameraOverride = this.balloonGlide.camera;
    this.advanceBalloonShot(0);
  }

  /**
   * Whether the arrival has written anything to the camera that still needs
   * taking back. Drives the `else` branch that unwinds the shot however the
   * arrival ends — finished, disposed, or skipped.
   */
  private arrivalCameraEngaged = false;

  /**
   * Set once she asks for the controls during the arrival; never unset, because
   * a shot she has already dismissed must not creep back on the next phase
   * change.
   */
  private arrivalCameraReleased = false;

  /**
   * This frame's draw, through {@link revealHold}: drawn as ever, unless a
   * cover is up over a view that is not warm yet, in which case nothing is
   * drawn and the canvas keeps its last picture under the cover. The scene
   * and camera handed over are exactly the ones {@link draw} renders the park
   * with; a curtain game that hides the park has no park view to warm.
   */
  private render(): void {
    const parkDrawn = !this.miniGames.hidesPark;
    // The crowd is culled for this camera before the hold, so a warm-up
    // collects exactly the crowd the draw would draw (`noteView`).
    const camera = parkDrawn ? this.noteView() : (this.view);
    // A curtain game that hides the park is the view behind its own cover.
    this.revealHold.frame(parkDrawn ? (warmup) => this.warmPasses(warmup, camera) : (warmup) => this.miniGames.warm(warmup), () => this.drawBetweenBands(camera));
  }

  /** {@link draw}, only as much of the screen as a selfie's picture has, and black on both sides of it. */
  private drawBetweenBands(camera: Camera): void {
    const { renderer, width, height } = this.engine;
    const between = this.selfie?.between;
    const across = Math.round(width * (between?.wide ?? 1));
    const tall = Math.round(height * (between?.tall ?? 1));
    if (across >= width && tall >= height) return this.draw(camera);
    renderer.setScissor(Math.round((width - across) / 2), Math.round((height - tall) / 2), across, tall);
    renderer.setScissorTest(true);
    try {
      this.draw(camera);
    } finally {
      renderer.setScissorTest(false);
    }
  }

  /**
   * Every pass {@link draw} renders the park in, handed to a warm-up: the
   * park through `camera`, and the ferris car's second pass on its own layer —
   * whose lights are not the same set, so neither are its programs.
   */
  private warmPasses(warmup: ViewWarmup, camera: Camera): void {
    // The room she is in, whole, and not just the part this frame's camera
    // sees: she walks on, the camera follows, and the rest of it is a second
    // away — see `drawnBy`.
    const reach = {
      centre: this.player.position,
      radius: WARM_NEAR_RADIUS,
      // What goes wherever she goes, whole: drawn here soon whatever it is
      // doing now (`drawnBy`).
      travelling: [
        this.player.group,
        this.parade.group,
        this.heldBalloons.group,
        this.highlights.group,
        this.foliageFade.group,
        this.tapNavigator.markerRoot,
      ],
    };
    warmup.add(this.engine.scene, camera, reach);
    // What she may eat here, before it is in her hand.
    const food = foods()?.sample;
    if (food) warmup.addRoots([food], this.engine.scene, camera);
    // Her dissolve for the claw machine's close-up (#825): a dithered clone of
    // every material of hers and her pets', other programs, which would
    // otherwise link on the frame the fade began (`art/style/modelFade.ts`).
    const herFade = this.world.arcade.herFadeVariant() ?? this.world.reptileHouse.herFadeVariant();
    if (herFade) herFade.during(() => warmup.addRoots(herFade.roots, this.engine.scene, camera));
    // And her dissolve for the suite's telly, under the hotel's lights.
    if (this.world.hotel.playerIsInside) {
      const tvFade = this.watchFade().variant();
      tvFade.during(() => warmup.addRoots(tvFade.roots, this.engine.scene, camera));
    }
    // By day and by night: a ride is long enough for one to turn into the other.
    if (this.world.ferrisWheel.isRiding) for (const lighting of this.world.parkLightings()) lighting.during(() => this.world.ferrisWheel.warm((roots, layer) => {
      camera.layers.set(layer);
      warmup.addRoots(roots, this.engine.scene, camera);
      camera.layers.set(0);
    }));
  }

  /**
   * Holds the first frames back until the view she starts in is warm — and,
   * if she starts in the park, **the whole park** ({@link parkWarmup}) — for a
   * boot with no finished bus ride in front of it (a continued save, a deep
   * link, a ride cut short by its skip), where nothing has compiled a single
   * program yet. The first frame used to link thirty-odd of them (174 ms on
   * the M4 Pro, 259 ms in the plan's trace), and the rest of the park was then
   * warmed while she played, which on a phone meant links in the frames she
   * walked in. Call before {@link start}; resolves once the first warm frame
   * has been drawn, which is when the caller may show what covers the canvas.
   */
  holdFirstFrames(): Promise<void> {
    this.perfFirstFramesHeld = true;
    return this.revealHold.request('boot');
  }

  /** How much of what the first frames wait for is made, 0 to 1 — for the loading bar. */
  get madeReady(): number {
    const { done, remaining } = this.parkWarmup.progress;
    const programs = this.parkWarmup.readyToDraw ? 1 : 0.8 * (done / Math.max(1, done + remaining));
    const pictures = this.iconsMade / Math.max(1, this.iconsMade + iconWarmPending());
    return 0.95 * (0.65 * programs + 0.35 * pictures);
  }

  private draw(camera: Camera): void {
    // Covered from edge to edge: the canvas keeps its last picture.
    if (this.shirtDrawing) return;
    const renderer = this.engine.renderer;
    // Not until the warm-up has readied it with the rest of the park.
    if (this.parkWarmup.ready) this.world.castleShow.showFor(camera);
    // The suite telly's picture, into its own target, before anything is
    // drawn to the screen — so it is this frame's picture on the glass.
    if (!this.miniGames.hidesPark) this.world.hotel.renderTv(renderer);
    // With the ink line on, clearing waits until its hidden picture is taken
    // (`InkPass.render`): nothing touches the screen before then. The sky is
    // drawn after everything solid, where that has left room.
    const inked = !this.miniGames.hidesPark;
    if (!inked) {
      if (renderer.getScissorTest()) clearBlack(renderer);
      renderer.clear(true, true, true);
    }
    // A mini-game paints its own sky, so the park's passes are skipped entirely
    // while one is on screen — the frame costs no more than it would at home.
    if (!this.miniGames.hidesPark) {
      // Mist and rays go over the lines, from the same picture of how far
      // everything is; what they draw for themselves goes in before the screen.
      const pass = inkPassOf(renderer);
      const air = pass !== null && this.world.layAir(!shutIn.nothingOutside);
      if (pass) pass.keepFar = air;
      const backdrop = (): void => {
        this.world.water.beforeScreen(renderer, this.engine.scene, camera);
        if (pass?.depth) this.world.ferrisWheel.beforeAir(renderer, camera as PerspectiveCamera, pass.depth);
        if (air && pass.depth) this.world.beforeAir(renderer, camera as PerspectiveCamera, pass.depth);
        if (inked) {
          // Behind shut doors it is dark: no sky, and none of the canvas's own colour in a crack.
          if (renderer.getScissorTest() || shutIn.nothingOutside) clearBlack(renderer);
          renderer.clear(!shutIn.nothingOutside, true, true);
        }
      };
      const behind = (): void => {
        if (!shutIn.nothingOutside) this.sky.render(renderer, camera, !this.world.parkAway && this.world.parkDrawn);
      };
      // The crowd was culled for `camera` in `render`, before the hold; every
      // other item is culled here, and put back the moment the pass is drawn.
      const itemCull = this.itemCull?.enabled ? this.itemCull : null;
      // The culler watches its hinges' world matrices for movement, so this
      // frame's are computed first — here rather than inside render, which is
      // told not to do it twice (`apply` turns the scene's auto-update off
      // for the pass and `restore` puts it back): the same work, done once.
      if (itemCull) this.engine.scene.updateMatrixWorld();
      itemCull?.apply(this.engine.scene, camera, renderer);
      try {
        renderInked(renderer, this.engine.scene, camera, backdrop, behind);
      } finally {
        this.world.layAir(false);
        itemCull?.restore();
      }
      // The ferris wheel's car, drawn a second time over the finished frame.
      // The camera is bolted inside it, so nothing outside it should ever be in
      // front — but the ride flies through twelve-metre cloud puffs, and while
      // one is passing, parts of it really are nearer than parts of the car.
      // The depth buffer is right and the picture is wrong. So the car is a
      // viewmodel: clear the depth and put it back on top, where it still sorts
      // correctly against itself. See `FerrisWheelRide.drawsCarInFront`.
      if (this.world.ferrisWheel.drawsCarInFront && this.cameraOverride && camera === this.cameraOverride) {
        renderer.clearDepth();
        this.cameraOverride.layers.set(VIEWMODEL_LAYER);
        renderInked(renderer, this.engine.scene, this.cameraOverride);
        this.cameraOverride.layers.set(0);
      }
    }
    this.miniGames.render(renderer, this.picturing ?? this.selfie?.view ?? null);
    // A library book, open over everything else — its own scene and camera,
    // on a cleared depth buffer, in front of its own dim vignette.
    this.bookReader.render(renderer);
  }
}

/** All of the screen black, whatever part of it is being drawn on. */
function clearBlack(renderer: WebGLRenderer): void {
  const within = renderer.getScissorTest();
  const colour = renderer.getClearColor(new Color());
  const alpha = renderer.getClearAlpha();
  renderer.setScissorTest(false);
  renderer.setClearColor(0x000000, 1);
  renderer.clear(true, false, false);
  renderer.setClearColor(colour, alpha);
  renderer.setScissorTest(within);
}

/**
 * Internal mutable twin of {@link FrameContext}.
 *
 * The context object is allocated once and rewritten each frame — systems see
 * it as fully readonly, which stops anyone stashing and mutating it.
 */
/**
 * Where a continued game puts her, from the save file's space id plus local
 * offset (`world/spaces.ts`) — **any space this build knows**: the garden, a
 * hotel room, a castle deck, the Reptile House, the library, the arcade.
 * Being *in* a room is a position plus its building's adoption
 * (`adoptRestoredPlayer`), which runs once she is stood here; the put-down
 * rule then decides the exact spot ({@link Game.restorePlace}).
 *
 * `null` for a space this build has never heard of — a save older than the
 * castle's floor split names `castle`, which no longer exists. The caller
 * then sends her to that building's front door (`World.doorOfLostSpace`),
 * and only past that to the gate. Everything *else* in the save loads either
 * way — her character, her hat, her whole Cute-o-dex.
 *
 * The castle used to be left out of this on purpose — being inside it was "not
 * just a coordinate", and a continued game started on the plaza instead. Since
 * the floors became disjoint spaces it is exactly a coordinate plus an
 * adoption, the hotel's shape, and leaving it out meant every reload or update
 * on a deck took her back to the gate (Jim, 20 Dec 2026).
 */
function resolveSpawn(place: SavedPlace | undefined): Vector3 | null {
  if (!place) return DEFAULT_SPAWN;
  const world = localToWorld(place.space, place.x, place.y, place.z);
  if (!world) return null;
  return new Vector3(world.x, world.y, world.z);
}

/**
 * How far a restored save's put-down may look for a spot she fits, metres,
 * when the usual reach (`world/dismount.ts`'s `SEARCH_REACH`) finds none: the
 * new build has put something big on the spot she saved at. Wide enough to
 * get out from under any single building the park places; a restored save is
 * one put-down per boot, so the wider search costs nothing anyone sees.
 */
const RESTORE_SEARCH_REACH = 16;

interface MutableFrameContext {
  dt: number;
  timeScale: number;
  elapsed: number;
  frame: number;
  readonly input: InputSystem;
  readonly playerPosition: Vector3;
  readonly cameraForward: Readonly<Vector3>;
}

/** The scene's linear fog as `[near, far]`, metres, or null if it has none. */
function fogDistances(scene: Scene): readonly [number, number] | null {
  const fog = scene.fog;
  return fog instanceof Fog ? [Math.round(fog.near * 10) / 10, Math.round(fog.far * 10) / 10] : null;
}

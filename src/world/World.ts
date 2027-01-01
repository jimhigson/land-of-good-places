import { Vector3, Box3, Mesh, Sphere, type Material, type Object3D, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer } from 'three';
import { GARDEN_PLAY_BOUNDARY, type ParkBoundary } from './boundary';
import { playBoundsAt } from './spaceBounds';
import type { WarmLighting } from '../boot/shaderWarmup';
import type { DoorwayExit } from '../entities/doorwayTap';
import { LOBBY, hotelDoorBands } from './hotel/layout';
import { reptileExitBand } from './reptileHouse/shell';
import { libraryExitBand } from './library/shell';
import { castleEntranceBand, castleExitBand } from './building/Building';
import type { PortalBand } from './tapSpacing';
import type { Parade } from '../entities/parade/Parade';
import { LabelManager } from '../ui/LabelManager';
import { Physics } from '../physics/Physics';
import { Garden } from './Garden';
import { Scenery } from './Scenery';
import { SoftBushes } from './SoftBushes';
import { FarScenery } from './farScenery';
import type { TreeObstacle } from './farTrees';
import { Flowers } from './Flowers';
import { Fountain } from './Fountain';
import { KeebHouseHost } from './keebHouse/host';
import { FountainAxolotlHome } from './fountainAxolotlHome';
import { Headlights } from './fastCoaster/headlights';
import { StatueLights } from './StatueLights';
import { woundRuns } from './woundTrees';
import { FairyBulbs } from './FairyBulbs';
import { FairyLights } from './FairyLights';
import { LampPosts } from './LampPosts';
import { TreeLights } from './TreeLights';
import { BulbLight } from './BulbLight';
import { Footprints } from './Footprints';
import { blowLawn } from './lawnWind';
import { windInWeather } from './wind';
import { fallingSnow, lyingSnow } from './lyingSnow';
import { eaves, laySnowOnTops, snowSettlesOnTopsOf } from './snowOnTops';
import type { Snowballs } from './snowballs/Snowballs';
import type { Snowfall } from './Snowfall';
import { ICICLES_PART } from './iciclesPart';
import { WEATHER_PART } from './weather/part';
import type { WeatherShow } from './weather/show';
import type { Spray } from './weather/sprayBow';
import type { Weather } from './weather/weather';
import { isChristmas } from '../core/season';
import { LAMPS_TAKE } from '../core/oneLight';
import { castLampShadows, type Figure } from './lampShadows';
import { clamp } from '../core/mathUtils';
import { PALETTE } from '../core/palette';
import { Fireflies } from './Fireflies';
import { AnchorPlots } from './AnchorPlots';
import { placedEntry } from './parkLayout';
import { DayNight } from './DayNight';
import { shutIn } from '../core/shutIn';
import { DrawnSpaces } from './DrawnSpaces';
import { Building, type InteriorControls } from './building';
import { ParkTrain } from './train';
import { PlatformWait } from './platformWait';
import { Coaster } from './coaster/Coaster';
import { CastleShow } from './building/castleShow/CastleShow';
import { FerrisWheelRide } from './ferrisWheel/FerrisWheelRide';
import { CAR_REACH, SolidCars } from './coaster/SolidCars';
import { FAST_CAR_LENGTH, FAST_ENVELOPE } from './fastCoaster/dimensions';
import { herUpThere, lookForHerUpThere, nearHerUpThere } from './upThere';
import { COASTER_PLANS } from './coaster/plan';
import { RailRace } from './railRace/RailRace';
import { RideLifts } from './lift/RideLifts';
import type { RideLift } from './lift/RideLift';
import { railRaceLiftSite } from './railRace/station';
import { Hotel } from './hotel/Hotel';
import { towerWindowsAt } from './hotel/towerWindows';
import { ReptileHouse } from './reptileHouse/ReptileHouse';
import { Library } from './library/Library';
import { Arcade } from './arcade/Arcade';
import { arcadeHabitat, askForWildKeebKerb } from './arcade/wildKeebKerb';
import { PenguinHouse } from './penguinHouse/PenguinHouse';
import { Planetarium } from './planetarium/Planetarium';
import { ARCADE_ROOM } from './interiors';
import { WildPets } from './building/WildPets';
import type { ShopStand } from './building/shops/Shops';
import { MiniGameStalls } from '../minigames';
import { dressWaterFightPlot, paddlingPools } from '../minigames/waterFight/plot';
import { buildDodgemsPlot, type DodgemsPlot } from '../minigames/dodgems/plot';
import type { InteractZone } from './interact';
import { PLAZA } from './paths';
import type { Sky } from './Sky';
import { atOnce, type Slices } from '../core/slices';
import type { FrameContext, FramePlayer, GameSystem } from '../core/types';
import type { Player } from '../entities/Player';
import type { OpenAreaPoint, PutDownSpace } from './dismount';
import type { LeavableBuilding, WayOut } from './wayOut';
import type { VisitorHost } from './occupancy';
import type { SpaceTransitionControls } from './SpaceManager';
import type { AnchorId } from './anchors';
import type { RouteConnector } from './NavGrid';
import { groundNear } from './building/ground';
import { castleFloorFor } from './building/floors';
import { roomFor } from './hotel/layout';
import { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } from './entrance/layout';
import {
  SPACE_GARDEN,
  SPACE_LIBRARY,
  SPACE_ARCADE,
  SPACE_PENGUIN_HOUSE,
  SPACE_PLANETARIUM,
  SPACE_REPTILE_FORECOURT,
  SPACE_REPTILE_HOUSE,
  spaceAt,
  type SpaceId,
} from './spaces';
import { spaceIsIndoors } from './indoors';
import { occupiedSpaces, spaceStem, stemIn } from './occupied';
import type { IsoCamera } from '../core/IsoCamera';
import { KeeperFaces } from './KeeperFaces';
import type { NpcCharacter } from '../entities/npc/NpcCharacter';
import { parkAir } from '../entities/npc/together/parkAir';
import { NpcSystem } from '../entities/npc';
// Face painting stall (additive — see FacePaintStall.ts's own file-ownership
// note). Not a mini-game, so it is wired in here rather than through
// `minigames/`.
import { FacePaintStall } from './FacePaintStall';
// The keychain stall (#119/#225) — FacePaintStall's sibling, wired the same way.
import { KeychainShop } from './KeychainShop';
import { ChipStall } from './chipStall/ChipStall';
import type { OpenStallView } from './StallView';
import { Entrance, type EntranceOptions } from './entrance/Entrance';
import { ARRIVAL_KID_COUNT } from './entrance/ArrivalSequence';
import { terrainHeight } from './terrain';
import { bridgePavingHeightAt } from './train/bridges';
import { drapePathsOverBridges, layPaths, layStationApproaches, settlePaths } from './pathGraph';
import type { Claim, GroundClaims } from '../boot/groundClaims';
import { PARK_LAYOUT } from './parkLayout';
import { worldPlanClaims } from './parkPlan';
import { TICKET_BOOTH_STAND } from './ticketBooth/dimensions';
import { decideDesirePaths, decideWorldPhase } from './worldPhase';
import { ROAD_FEATURE, entranceRoadClaims } from './entrance/roadCorridor';
import { CRUISER_WALK_FEATURE } from './coaster/stationPlot';
import { BalloonRide } from './balloon/BalloonRide';
import { STONE_RADIUS } from './balloon/steppingStones';
import { lateTapTargets, placeBalloon, readDrawnPark } from './balloon/placement';
import { FAST_COASTER_PART } from './fastCoaster/part';
import { LOG_FLUME_PART } from './flume/part';
import { ParkWater } from './parkWater/ParkWater';
import type { ThrillRideSystem } from './thrillRide/types';
import { PackFires } from '../art/effects/packFires';
import { WORN_PACKS } from '../art/models/jetpack';
import { FireworksShow } from './fireworks/FireworksShow';
import { parkPicnicSite } from './fireworks/site';

export interface WorldOptions {
  /** Passed straight to {@link Entrance} — see `EntranceOptions.arriveByBus`. */
  readonly entrance?: EntranceOptions;
}

/** The round of the ferris wheel, for whatever has to see past it: its middle, and half its height. */
function ferrisSphere(wheel: Object3D): Sphere {
  const box = new Box3().setFromObject(wheel);
  const sphere = box.getBoundingSphere(new Sphere());
  // flat-ok: the wheel's own size, however it leans
  sphere.radius = (box.max.y - box.min.y) / 2;
  return sphere;
}

/** The weather's own chunk, which `main.ts`'s `loadGame()` fetches with the game. */
function weatherKit(): typeof import('./weather/show') {
  if (!WEATHER_PART.loaded) throw new Error('World: the weather is not loaded');
  return WEATHER_PART.loaded;
}

/** How far a ride's track, and a bulb on a string, hide what is behind them, metres round ({@link World.seenNotSolid}). */
const TRACK_HIDES = 0.9;
const BULB_HIDES = 0.3;

/** The rides got onto at a ticket booth: their picture on the park map, and the booth's zone. */
const BOOTH_ON_THE_MAP: Readonly<Record<string, string>> = {
  dodgems: 'stall:dodgems',
  waterFight: 'stall:waterFight',
  ferrisWheel: 'stall:spaceFerrisWheel',
  hotAirBalloon: 'hotAirBalloon-booth',
};

/**
 * The park itself: ground, scenery, fountain, lights, reserved plots and the
 * clock.
 *
 * World owns the build order, which matters — every builder registers its solid
 * bits with the shared {@link Physics} world, so it must be constructed first
 * and handed to each of them.
 *
 * Adding a new piece of world: build it in its own file, take `Physics`
 * in the constructor if it is solid, expose a `group`, then add it here. If it
 * animates, implement `GameSystem` and call its `update` below.
 */
export class World implements GameSystem {
  readonly name = 'world';

  /**
   * **The park's physics** (`physics/Physics.ts`): every solid, every moving
   * body and every character's capsule. Stepped once a frame by `Game`,
   * after everything has moved.
   */
  readonly physics = new Physics();

  /**
   * **The ground every placer claims against** — the registry side of
   * {@link physics}, and threaded exactly as it is: one instance, owned here,
   * handed to whoever needs it rather than imported.
   *
   * The round-robin generator (`boot/parkGeneration.ts`) makes the park's
   * registry and claims the road's corridor into it while the cat bus is still
   * on screen, then leaves it in `boot/groundClaimsPrewarm.ts`'s letterbox.
   * Taking it here rather than making a fresh one is what makes the claims a
   * built park holds the *same* claims the generator negotiated over —
   * `World.groundClaims === ParkGeneration.groundClaims`, asserted by
   * `check:park-boot`.
   *
   * Nothing pre-warms in Node, so a headless park (the harness, `check:park`,
   * `test:procgen`) gets a fresh registry and fills it from its own builders.
   * That is the honest result either way: the registry describes the park in
   * this `World`, never a previous one — and a second `World` in the same
   * process gets its own copy of the plan's registry, never the first one's
   * (`worldPlanClaims`).
   */
  readonly groundClaims: GroundClaims = worldPlanClaims();

  readonly garden!: Garden;
  readonly scenery!: Scenery;
  /** The bushes' leaves, giving way round whoever is in them. */
  readonly softBushes!: SoftBushes;
  readonly flowers!: Flowers;
  readonly fountain!: Fountain;
  /** The axolotl living in it, until it is her pet (#1070). */
  readonly fountainAxolotl!: FountainAxolotlHome;
  /** Keeb-Kerb at his front door, asking her in for dinner. */
  readonly keebHouse!: KeebHouseHost;
  /** The paddling pools on the water fight's lawn. */
  readonly pools = paddlingPools();
  readonly fairyLights!: FairyLights;
  /** The bulbs of every string of fairy lights, wherever it hangs. */
  readonly fairyBulbs!: FairyBulbs;
  readonly statueLights!: StatueLights;
  readonly lampPosts!: LampPosts;
  readonly treeLights!: TreeLights;
  /** The colour both kinds of string throw on what is near them. */
  readonly bulbLight!: BulbLight;
  /** How far the street lamps have come on, 0 to 1, and the time of day that was at: one that has jumped is not waited for. */
  private lampsOn = 0;
  private lampsSeen = -1;
  readonly fireflies!: Fireflies;
  /** What the weather is (`weather/weather.ts`), and the rain and umbrellas it brings. */
  readonly weather: Weather = new (weatherKit().Weather)();
  readonly weatherShow!: WeatherShow;
  /** The snow falling, whenever the weather has any. */
  readonly snowfall: Snowfall = new (weatherKit().Snowfall)();
  /** Her footprints in it, and her pets'. */
  readonly footprints = new Footprints();
  readonly snowballs!: Snowballs;
  readonly anchorPlots!: AnchorPlots;
  readonly building!: Building;
  readonly hotel!: Hotel;
  /** The Reptile House (Jim, 2 Oct 2026): snakes behind glass and over walls, one expansive floor. */
  readonly reptileHouse!: ReptileHouse;
  /** The Library (#714/#716): a pillared building whose door leads to a dim one-floor reading room. */
  readonly library!: Library;
  /** The video game arcade (#791): a giant walk-in arcade cabinet whose door leads to a room of cabinets. */
  readonly arcade!: Arcade;
  /** The planetarium: a dome whose door leads to a show of the real constellations. */
  readonly planetarium!: Planetarium;
  /** The Penguin House: penguins, a slide of ice and feeding time. */
  readonly penguinHouse!: PenguinHouse;
  /**
   * **The Keeb-Kerb wandering the arcade's room** (#799): the roof
   * garden's `WildPets`, in the arcade's habitat (`arcade/wildKeebKerb.ts`).
   * Hung off the room's root in room-local metres; lives while she is in the
   * room and banks the time while she is not, as the roof's do.
   */
  readonly arcadeWildlife!: WildPets;

  /**
   * **Every place pets potter about** — the roof garden's and the arcade's — for
   * `Game` to install how one is asked to join her (`WildPets.invite`) on all
   * of them at once, rather than on whichever it remembered.
   */
  get wildPets(): readonly WildPets[] {
    return [this.building.wildPets, this.arcadeWildlife];
  }

  /**
   * **Every doorway she goes through by walking into it**, park side and
   * inside: each building's way in and way out, the Spooky House's door, the
   * hotel's front door and the doors of the hotel room she is in. Each is
   * asked of its own building, the same band its own trigger walks.
   *
   * For what a click on a door would do (`game/pointer/clickIntent.ts`),
   * which asks on every move of the mouse: the fixed ones are listed once,
   * when first asked for, and the hotel's are its own to keep.
   */
  get walkThroughDoors(): readonly PortalBand[] {
    this.fixedDoors ??= [
      castleEntranceBand(),
      castleExitBand(),
      ...this.reptileHouse.doorBands(),
      // Not its third: the den's doorway is a gap inside the one room.
      ...this.library.doorBands().slice(0, 2),
      ...this.arcade.doorBands(),
      ...this.planetarium.doorBands(),
      ...this.penguinHouse.doorBands(),
      ...this.stalls.doorBands(),
      this.hotel.towerDoorBand(),
    ];
    const here = this.hotel.doorsHere();
    if (here.length === 0) return this.fixedDoors;
    if (here !== this.doorsWith) {
      this.doorsWith = here;
      this.allDoors = [...this.fixedDoors, ...here];
    }
    return this.allDoors;
  }
  private fixedDoors: PortalBand[] | null = null;
  private doorsWith: readonly PortalBand[] | null = null;
  private allDoors: readonly PortalBand[] = [];

  /**
   * **Every interior's way out to the park**: its doorway frame and its
   * trigger band, each asked of its own room — what a tap in a doorway is
   * steered through (`entities/doorwayTap.ts`) and `check:doorframes` walks.
   *
   * **Each only once its room is furnished.** The frame is stood with the
   * room's furnishings, fetched on the way in (`world/interiors.ts`), and this is asked on every tap, in the park as well
   * as indoors: until the room is there it has no way out to tap, and she
   * cannot be standing in it. `check:doorframes` holds this list to all four
   * on a park built with every room furnished.
   */
  get doorwayExits(): readonly DoorwayExit[] {
    const lobbyExit = hotelDoorBands(LOBBY).find((band) => band.kind === 'exit');
    if (!lobbyExit) throw new Error('World: the hotel lobby has no exit band');
    return [
      ...(this.hotel.furnished ? [{ placed: this.hotel.exitDoorFrame, band: lobbyExit }] : []),
      ...(this.reptileHouse.furnished ? [{ placed: this.reptileHouse.exitDoorFrame, band: reptileExitBand() }] : []),
      ...(this.library.furnished ? [{ placed: this.library.exitDoorFrame, band: libraryExitBand() }] : []),
      ...(this.building.furnished ? [{ placed: this.building.exitDoorFrame, band: castleExitBand() }] : []),
    ];
  }
  readonly stalls!: MiniGameStalls;
  readonly train!: ParkTrain;
  readonly coaster!: Coaster;
  /** What the Skyride flies past inside the castle. */
  readonly castleShow!: CastleShow;
  /** The two big rides (#1073): the rollercoaster and, on its own plot, the log flume. */
  readonly thrillRides!: readonly ThrillRideSystem[];
  private fastCars!: SolidCars;
  /** What the fountain's water and the log flume's reflect. */
  readonly water!: ParkWater;
  private headlights!: Headlights;
  readonly railRace!: RailRace;
  /**
   * **Every ride's lift**, beside the stairs up to it (Jim, 19 Dec 2026):
   * built by each ride with its station, kept here for the frame, the tap
   * targets and `Game`'s panels.
   */
  readonly rideLifts!: RideLifts;
  /** The Rail Race's, among them (the Skyride's two are `coaster.lifts`). */
  readonly railRaceLift!: RideLift;
  readonly dodgems!: DodgemsPlot;
  /** The Space Ferris Wheel, ridden in the park itself. See its own header. */
  readonly ferrisWheel!: FerrisWheelRide;
  /** The hot air balloon and its launch deck (`balloon/`), or null on a park with no open lawn for the deck. */
  readonly balloon!: BalloonRide | null;
  /** The picnic area and the fireworks watched from it (`fireworks/`), or null on a park with no lawn for the tables. */
  readonly fireworks!: FireworksShow | null;
  /** What comes out of every jet pack in the park. */
  readonly packFires = new PackFires(WORN_PACKS);
  readonly dayNight!: DayNight;
  readonly npcs!: NpcSystem;
  /** Everyone behind a counter, turning to whoever is nearest. */
  readonly keeperFaces!: KeeperFaces;
  /**
   * **The one owner of every text label drawn over the park** — chips, name
   * pills, speech bubbles. See `ui/LabelManager.ts` and `docs/design/LABELS.md`.
   * Everything below registers its labels here; `Game` registers the chips and
   * calls `resolve` once a frame, after every system and before the render.
   */
  readonly labels = new LabelManager();
  /** The face-painting stall (additive). See `FacePaintStall.ts`. */
  readonly facePaintStall!: FacePaintStall;
  /** The keychain stall (additive). See `KeychainShop.ts`. */
  readonly keychainShop!: KeychainShop;
  /** The giant carton of chips (`chipStall/ChipStall.ts`). */
  readonly chipStall!: ChipStall;
  /** The park's front gate, its bus-stop shelter, and the cat bus arrival. */
  readonly entrance!: Entrance;
  /** The far ground, the road round the planet and the countryside's trees: see `farScenery.ts`. */
  readonly farScenery!: FarScenery;
  /** Every group that makes up the park itself. See {@link setParkVisible}. */
  private parkGroups!: readonly Object3D[];
  /**
   * **The park, as a space** (120 fps plan, steps 2 and 3): every park group
   * but the crowd's, each registered with {@link drawnSpaces} as a root of the
   * `garden` space. The space is shown while she is in the garden and taken
   * out of the scene graph while she is anywhere else — see {@link update},
   * which says so from where she stands, and {@link parkDrawn}.
   *
   * **Each group its own root, not one root over them.** Every group stays a
   * child of the scene, exactly where it always was, so no park mesh's scene
   * path changes: those paths are what `check:coplanar`'s ratchet and every
   * checked-in park's acceptance are keyed by, and a `the-park` group over
   * them (this branch's first shape) renamed all of them — `validate:parks`
   * rejected seed 5 for it. And their owners keep `visible` for their own
   * reasons (the fireflies by day, the lamp posts behind the keychain view,
   * the ferris wheel's clouds), which is why the space is hidden whole
   * (`DrawnSpaces.showSpace`) rather than written on each group.
   *
   * The crowd's group is **not** one of them, because the crowd is not only
   * the park's: children of the crowd go shopping in the castle's mall, and
   * every child's name pill and speech bubble — the hotel's guests' and the
   * library children's included — hangs under that one group. It stays in the
   * graph everywhere, as it always has; the crowd's own culling
   * (`cullCrowdsFor`) already draws only the children the camera can see.
   */
  readonly parkRoots!: readonly Object3D[];
  /**
   * Which spaces are in the graph the renderer walks — the one owner
   * (`DrawnSpaces.ts`, 120 fps plan steps 2 and 3). Every root that is not the
   * park is registered with it in the constructor.
   */
  readonly drawnSpaces!: DrawnSpaces;
  /** False while {@link setParkVisible} has the park away: the children go with it. */
  private parkShown = true;
  /** What {@link setElsewhereVisible} hid, to put back exactly that. */
  private elsewhereWas: boolean | null = null;

  /**
   * `later`, when given, is handed the building of the park to do a part at a
   * time ({@link Slices}), so that whatever covers it can go on moving; until
   * that has been run through there is no park here. Left out, it is all built
   * now.
   */
  constructor(
    scene: Scene,
    sky: Sky,
    interiorControls: InteriorControls,
    camera: IsoCamera,
    options: WorldOptions = {},
    later?: (building: Slices<void>) => void,
  ) {
    this.follows = camera;
    const building = this.build(scene, sky, interiorControls, camera, options);
    if (later) later(building);
    else atOnce(building);
  }

  /** Everything in the park, in its order. A `yield` stands between two parts. */
  private *build(scene: Scene, sky: Sky, interiorControls: InteriorControls, camera: IsoCamera, options: WorldOptions): Slices<void> {
    // Its own first writing of what nobody else may write.
    const own = this as { -readonly [K in keyof World]: World[K] };
    own.garden = new Garden(this.physics);
    // The scenery, fountain, fairy lights and lamp posts are decided by the
    // world phase below, after every fixed structure has registered its
    // colliders, and drawn from those decisions; the flowers come after them.
    // Tap zones the flowers must keep clear of are collected meanwhile.
    const tapZones: { x: number; z: number; pickRadius: number }[] = [];
    yield;
    own.anchorPlots = new AnchorPlots(this.physics);
    yield;
    // Built into the reserved plots, so it must come after AnchorPlots.
    // Owned, so a measure can ask what a solid is (`Physics.ownedBy`).
    own.building = this.physics.ownedBy('castle', () => new Building(this.physics, this.anchorPlots, interiorControls, camera));
    yield;
    // The Land Hotel (issue #236): a crystal tower near the castle whose door
    // leads to rooms that are each their own space. It declares its stair's
    // way between levels to the building's `LevelConnectors`; its floor plates
    // and mattress tops are ordinary solids in the physics world.
    // The camera sizes the receptionist's speech bubble on screen; the clock is
    // read as a closure because `dayNight` is built further down this
    // constructor and a time read eagerly here would be dawn for ever.
    own.hotel = this.physics.ownedBy('hotel', () => new Hotel(
      this.physics,
      this.anchorPlots,
      interiorControls,
      this.building.connectors,
      { camera, clock: () => this.dayNight.timeOfDay },
    ));
    // The hotel's exterior tap target (`hotel-entrance`) reaches out from the
    // tower's true centre as far as the map pin at `entranceX`/`entranceZ` —
    // deliberately wide, per `Hotel.exteriorEntranceZone`'s own doc comment,
    // so a tap on the pin always finds it. The meadow was already planted
    // (built above) with no knowledge of that reach, so on a seed where the
    // pin sits far from the tower a flower can land inside the zone's own
    // pick radius (PR #315, seed 18: `hotel-entrance` and a flower 0.33 m
    // apart, inside the tap-spacing clearance). Same pattern as the train
    // stations and the welcome sign (#303): tell the meadow after the fact
    // and let it replant anything caught underneath, rather than shrinking
    // the zone back down and losing the pin's reachability fix.
    tapZones.push(...this.hotel.interactZones());
    yield;
    // The Reptile House: a hall that is its own space, and an exterior that is
    // just another building in the park — Sunny on her plinth on the
    // `reptileHouse` plot, her mouth the door. Its solids are owned like the
    // hotel's, so a measure can ask what a collider is. The night is a closure
    // for the reason the hotel's clock is: `dayNight` is built further down
    // this constructor.
    own.reptileHouse = this.physics.ownedBy('reptile house', () => new ReptileHouse(this.physics, interiorControls, {
      plot: placedEntry('reptileHouse'),
      anchorPlots: this.anchorPlots,
      camera,
      nightFactor: () => this.dayNight.nightFactor,
    }));
    tapZones.push(...this.reptileHouse.interactZones());
    yield;
    // The Library (#716): the pillared building on the `library` plot, its door
    // the way into a reading room that is its own space. Owned like the
    // hotel's solids, so a measure can ask what a collider is.
    own.library = this.physics.ownedBy('library', () => new Library(this.physics, interiorControls, {
      plot: placedEntry('library'),
      anchorPlots: this.anchorPlots,
      camera,
    }));
    tapZones.push(...this.library.interactZones());
    yield;
    // The arcade (#791): the walk-in cabinet on the `arcade` plot, its
    // coin-door the way into a room of cabinets that is its own space.
    own.arcade = this.physics.ownedBy('arcade', () => new Arcade(this.physics, interiorControls, {
      plot: placedEntry('arcade'),
      anchorPlots: this.anchorPlots,
      camera,
    }));
    tapZones.push(...this.arcade.interactZones());
    yield;
    own.planetarium = this.physics.ownedBy('planetarium', () => new Planetarium(this.physics, interiorControls, {
      plot: placedEntry('planetarium'),
      anchorPlots: this.anchorPlots,
      camera,
    }));
    tapZones.push(...this.planetarium.interactZones());
    own.penguinHouse = this.physics.ownedBy('penguinHouse', () => new PenguinHouse(this.physics, interiorControls, {
      plot: placedEntry('penguinHouse'),
      anchorPlots: this.anchorPlots,
      camera,
      paint: () => this.facePaintStall.paintAt(['penguin']),
    }));
    tapZones.push(...this.penguinHouse.interactZones());
    yield;
    // No collider: a creature she may ask home is not furniture, on the roof or here.
    own.arcadeWildlife = new WildPets(arcadeHabitat(this.physics), camera);
    this.arcade.roomRoot.add(this.arcadeWildlife.root);
    // The water-fight garden's shop window: takes the "coming soon" sign off the
    // `waterFight` plot and lays it out as a water-fight corner — pools, hedges,
    // a sprinkler and a rack of very big water guns. The fight itself is a
    // mini-game in its own world, entered from the stall standing in that plot.
    dressWaterFightPlot(this.anchorPlots, this.physics);

    yield;
    // Fun-fair stalls: each one is a doorway into a mini-game (see
    // `minigames/stalls.ts`). They stand on open lawn rather than in an anchor
    // plot, so they are built last and simply keep out of everyone's way.
    own.stalls = new MiniGameStalls(this.physics);
    // A chip may be a picture of a ride standing in an anchor plot (`ui/thingIcon.ts`).
    this.stalls.live = (anchor) => this.anchorPlots.getGroup(anchor);

    yield;
    // The park train. Built after everything solid, because it does not have a
    // route until it has one: it solves its loop against the finished collision
    // world, so a tree planted across the park edge bends the track rather than
    // growing through it (see `train/route.ts`). Built before the NPCs, so the
    // waypoint graph is validated against its station posts too.
    // No tree exists yet when the railway builds — the world phase plants
    // them afterwards, against the bridges' footprints — so there is nothing
    // to fell and nothing fellable.
    own.train = new ParkTrain(
      this.physics,
      () => 0,
      () => false,
    );
    // On board by standing on a platform when it comes in (Jim, 17 Dec 2026);
    // the bubble saying she is waiting is a label like any other.
    this.train.platformWait = new PlatformWait('train', 'Waiting for the train…', camera);
    this.labels.add(this.train.platformWait.label);
    // The platforms are tap targets, which the meadow — planted before the
    // loop was solved — must keep its pickable blooms out of (the tap-spacing
    // rule, `world/tapSpacing.ts`). Any flower already inside is replanted.
    // (Standing on them, the carriage floors and the bridges is the physics
    // world's: each is solid as drawn.)
    tapZones.push(...this.train.stationTapAreas());

    yield;
    // Two rollercoasters (family ruling, 28 July): the Sky Cruiser, a
    // serene first-person ride, and the Rail Race, third person with
    // barriers to duck. Both routes are solved already — `coaster/plan.ts`
    // grows the cruiser first and the race avoiding it (loop-over-loop),
    // at module load — so this just *builds* them, same as the train's
    // stations. Still built after the train, for the rail-over-rail assert.
    //
    // Built **before** `TreeLights` just below, and that order is now load-
    // bearing rather than incidental (issue #301): the cruiser's pylon search
    // fells a tree standing on an otherwise-good support spot instead of
    // skipping it (`coaster/pylons.ts`), and a tree felled after `TreeLights`
    // had already strung a garland to it would leave that garland's end
    // hanging in mid-air over a stump nobody can see. Building the coaster
    // first means every garland below is generated from the trees the park
    // actually keeps.
    own.rideLifts = new RideLifts(() => interiorControls.cancelWalk());
    own.thrillRides = this.buildThrillRides();
    // The flume's logs are solid of their own.
    this.fastCars = this.physics.ownedBy('fastCoaster', () => new SolidCars(this.physics, this.thrillRides.flatMap((ride) => (ride.name === 'fastCoaster' ? ride.cars : [])), { ...FAST_ENVELOPE, length: FAST_CAR_LENGTH }, 'rollercoaster car', (car) => nearHerUpThere(car, CAR_REACH), herUpThere));
    yield;
    this.headlights = new Headlights(this.thrillRides.flatMap((ride) => (ride.name === 'fastCoaster' ? ride.frontCars : [])));
    yield;
    own.coaster = new Coaster(this.physics, this.train, {
      plan: COASTER_PLANS.cruiser,
      camera: 'firstPerson',
      clearTreesNear: () => 0,
      lifts: this.rideLifts,
    });
    yield;
    // Her "Waiting for the next car…" on the deck, until there is one to choose (Jim, 17-18 Dec 2026).
    own.castleShow = new CastleShow(this.coaster.route, this.coaster, this.physics);
    this.building.ballPit.hiddenFrom = (camera, where) => this.castleShow.hides(where, camera);
    if (this.coaster.stationPose) {
      this.coaster.platformWait = new PlatformWait('skyCruiser', 'Waiting for the next car\u2026', camera);
      this.labels.add(this.coaster.platformWait.label);
    }
    // Her walk from the end of the Sky Cruiser's path to its station's stairs
    // is ground she must be able to walk: claimed before the world phase plants the
    // scenery, which keeps off it as off any walkable claim.
    this.groundClaims.commit(CRUISER_WALK_FEATURE, { claims: this.coaster.walkClaims() });
    // …and paved, right up to the foot of each staircase (Jim, 17 Dec 2026:
    // "the sky ride also needs a path right up to its entrance and exit"):
    // decided with the station, so laid now that it stands, before anything
    // that keeps off paving is planted.
    const approaches = this.coaster.stationApproaches();
    if (approaches.edges.length > 0) {
      layStationApproaches(approaches.nodes, approaches.edges);
      layPaths();
    }

    // Garlands of lights strung tree to tree. Nothing about them is authored:
    // they are generated from where `Scenery` actually planted the trees and
    // from the railway's *solved* centre line, so both the next tree scatter
    // and Decision 4's replanned railway move them on their own. That is what
    // puts it here — it needs the train's route, and the train does not have
    // one until it has solved for it against the finished collision world.
    // It registers no collision itself; the wires hang overhead.
    // (Constructed after the world phase below, which plants the trees.)

    // The Rail Race used to be built here. It is built below, after the
    // entrance — see the note there.

    // The dodgems, standing in their own anchor plot: bumper wall, fairy lights
    // and the fake wooden tree, visible from right across the garden. Built
    // after AnchorPlots (it fills that plot and retires its "coming soon"
    // dressing); the ride you climb into is the mini-game behind the kiosk.
    own.dodgems = buildDodgemsPlot(this.anchorPlots, this.physics);
    yield;
    own.dayNight = new DayNight(scene, sky);

    yield;
    // The ferris wheel's ride. Built after `anchorPlots` (whose wheel it stands
    // in for while somebody is aboard) and after `dayNight` (whose sky it takes
    // past night and into space). Both are handed in as narrow closures rather
    // than whole objects: this ride needs to raise a sky and hide a wheel, and
    // nothing else.
    own.ferrisWheel = new FerrisWheelRide(this.physics, {
      setSpaceFactor: (value) => this.dayNight.setSpaceFactor(value),
      lightFrom: (into) => void into.copy(this.dayNight.castingFrom),
      setParkWheelVisible: (visible) => this.anchorPlots.setFerrisWheelVisible(visible),
      poseAtHub: (target) => this.anchorPlots.standAtFerrisHub(target),
      carAtThePad: () => this.anchorPlots.ferrisCarAtThePad,
      bringCar: (kind) => this.anchorPlots.bringFerrisCar(kind),
      bringingCar: () => this.anchorPlots.bringingFerrisCar,
      standWheelAt: (car) => this.anchorPlots.standFerrisWheelAt(car),
      showWholeWheel: () => {
        camera.snapZoomTarget(0);
        if (this.her) camera.snapToPlayer(this.her.position);
      },
      setParkVisible: (visible) => this.setParkVisible(visible),
      setElsewhereVisible: (visible) => this.setElsewhereVisible(visible),
    });

    yield;
    // The face-painting stall (additive): built here, before the NPCs, because
    // it makes its solids in the physics world and `NpcSystem` must be
    // built last of all (see below) — the order genuinely matters for the
    // waypoint graph's edge validation, even though the wander-target registry
    // it also registers with (`wanderDriver.ts`) does not care which order the
    // two are constructed in, since every `WanderDriver` reads that
    // module-level target on its own next update regardless.
    own.facePaintStall = new FacePaintStall(this.physics);

    yield;
    // The keychain stall (#119/#225): same reasoning, same build-order
    // requirement — it makes its own solids before `NpcSystem`'s waypoint
    // graph is validated against the finished physics world.
    own.keychainShop = new KeychainShop(this.physics);
    yield;
    own.chipStall = new ChipStall(this.physics);

    yield;
    // The front gate, its bus-stop shelter, and — for a player who has not
    // arrived yet — the cat bus that brings her in. Built before the NPCs for
    // the same reason the stall above is: the arch's piers and the shelter
    // are solid, and the waypoint graph is validated against the *finished*
    // physics world.
    //
    // This is where the arrival lives, and deliberately not in `Game`: `Game`
    // builds a real `WebGLRenderer` and so cannot be constructed in a test,
    // while `World` is built headlessly by `scripts/park-harness.mts` on every
    // CI run. A cat bus hung off `Game` would be visible to no check at all,
    // which is precisely how the original shipped dead and stayed dead for
    // twelve days. See `entrance/ArrivalSequence.ts`.
    //
    // `this.train.route` is handed in so the welcome sign can be placed
    // against the train's own *solved* centre line rather than a coordinate
    // picked before the loop existed (issue #303 QA) — see
    // `Entrance.findWelcomeSignSpot`. `this.train` above is built well before
    // this line for exactly that reason.
    own.entrance = new Entrance(this.physics, this.train.route, options.entrance ?? {});

    // **The road claims its ground, from the road's own owner.**
    //
    // `boot/parkGeneration.ts`'s `roadCorridor` task already claimed this
    // corridor during the round-robin, but it ran before any path was drawn —
    // and the spur's inner end is measured against the plaza's paving, which
    // `Garden` publishes inside this very constructor. So the claim is made
    // again here, from the same `entranceRoadClaims()` the ribbons above were
    // built from, now that the park it is measured against exists.
    //
    // Re-committing is the registry's own mechanism, not a workaround:
    // `GroundClaims.commit` keeps a feature's original commit order across a
    // re-commit, so the road's place in the backjumping order is unchanged.
    // What it buys is that the registry a built park carries describes the
    // road that was actually drawn, rather than a snapshot taken before the
    // paths existed.
    // The road as the Entrance actually drew it replaces the plan's `road`
    // decision in the registry (`parkPlan.ts` committed the same corridor at
    // plan time for the plan's own askers); `test/procgen`'s
    // theRoadClaimIsTheRoadItDrew holds the registry to the drawn road.
    this.groundClaims.commit(ROAD_FEATURE, { claims: entranceRoadClaims() });
    // The welcome sign's spot is chosen dynamically against the *solved*
    // train route (see above), which the meadow — planted long before this
    // line — could not have known about either. Same pattern as the train's
    // own stations just above: tell the meadow after the fact and let it
    // replant anything that landed underneath.
    tapZones.push(...this.entrance.interactZones());

    yield;
    // The Rail Race is no longer a coaster at all (reform of 31 July 2026): it
    // is four parallel rails round the park's rim, raced side-on with the park
    // itself as the backdrop. Its own module owns the route, the physics, the
    // geometry and the camera — see `railRace/RailRace.ts`.
    //
    // **Built after the road's realised claim, on purpose** (stage 3, step 2).
    // Its trestle legs are claims asked of `groundClaims`, and the road's
    // corridor is the thing they most need to see. It was built above, before
    // the entrance, until step 2 — but a headless park (the harness behind
    // every check and invariant) takes no registry from the generator, so at
    // that point its registry held nothing and the legs would have stood in a
    // road the played park's legs avoid: two different parks, one of them the
    // one every instrument measures. Here, in both the played and the headless
    // park, the registry holds the road exactly as drawn — the spur trimmed to
    // the plaza's paving — so the legs answer to the same road in both. The
    // brief's alternative was to prove the spur's 3.9 m end move reaches no
    // foot; this makes the question moot instead.
    //
    // Still before the NPCs, for the reason everything above is: the walk-past
    // ring's posts are solid, and the waypoint graph is validated against the
    // finished physics world.
    // **The world phase** (`worldPhase.ts`): the stalls, the fountain, walls,
    // trees, bushes, fairy-light poles, lamp posts and the rail race's
    // trestles each decide through the one driver against the registry — now
    // that every fixed structure has registered its colliders — and are then
    // drawn.
    //
    // The stalls are the exception to "and are then drawn": their booths were
    // built above, before the railway had a route to solve against them, so
    // the phase is handed a way to *move* one instead. Six of the eight are a
    // single rigid group and four wall colliders, and `MiniGameStalls`
    // relocates both together. The face-paint and keychain booths answer
    // `null` — they do not move — and `stallsFeature.ts` turns that into an
    // ordinary refusal, so the feature that wanted the space is forgone
    // exactly as it is today rather than anything being left inconsistent.
    // **The desire paving first** (`worldPhase.ts`): streets where the walks
    // between destinations cut across the grass, laid now that every fixed
    // structure stands to route round, and before the scenery is planted, so
    // the trees and bushes and lamps keep off them as off any path.
    decideDesirePaths({
      physics: this.physics,
      bridges: this.train.bridges,
      routeConnectors: this.routeConnectors,
      relay: layPaths,
    });
    yield;
    // The network has its last street: drawn now, once. It goes up and over
    // each bridge, rather than a bridge growing its own separate floor (Jim,
    // 2026-08-24): the paving is the same mesh either side of the ramp feet.
    const bridgeAt = (x: number, z: number): number | null => bridgePavingHeightAt(this.train.bridges, x, z);
    this.garden.drawPaths({ bridgeAt, crossings: this.train.crossings });
    drapePathsOverBridges(bridgeAt);
    settlePaths();
    // The big rides' ground, before anything asks where it may stand.
    this.groundClaims.commit('thrillRides', {
      claims: (['fastCoaster', 'logFlume'] as const).flatMap((id): Claim[] => {
        const plot = PARK_LAYOUT.entries.get(id);
        return plot ? [{ kind: 'footprint', shape: { shape: 'disc', x: plot.x, z: plot.z, radius: plot.boundingRadius } }] : [];
      }),
    });
    yield;
    const phase = decideWorldPhase(
      this.physics,
      this.groundClaims,
      this.coaster.route,
      (id) => this.stalls.boothPlacement(id),
    );
    yield;
    own.scenery = new Scenery(this.physics, phase.scenery);
    yield;
    own.softBushes = new SoftBushes(this.scenery);
    yield;
    own.fountain = new Fountain(this.physics, PLAZA.x, PLAZA.z);
    yield;
    own.water = new ParkWater(
      {
      sky: sky.uniforms,
      shining: () => {
        const { sunDirectionVector: sun, moonDirectionVector: moon, sunLight, moonLight } = this.dayNight;
        const byNight = sun.y < 0;
        const light = byNight ? moonLight : sunLight;
        return { from: byNight ? moon : sun, colour: light.color, strength: Math.min(0.8, light.intensity * 0.5) };
      },
      rain: () => this.weather.mix.rain,
      her: () => this.her?.position ?? null,
      others: () => this.walkingAbout(),
      },
      [this.fountain.pool, ...this.thrillRides.flatMap((ride) => ride.waters ?? [])],
    );
    this.penguinHouse.joinWater(this.water);
    own.fountainAxolotl = new FountainAxolotlHome(this.fountain, camera);
    own.keebHouse = new KeebHouseHost(this.stalls, camera, this.physics);
    own.fairyLights = new FairyLights(this.physics, phase.fairyPoles, (point) => this.rideLifts.all.some((lift) => lift.encloses(point, 0.3)));
    own.railRace = phase.railRace;
    yield;
    // Up on the platforms too, the Rail Race's first: those on its platform go when it does (`update`).
    own.lampPosts = new LampPosts(this.physics, phase.lamps, [...this.railRace.lampFeet, ...this.coaster.lampFeet(), ...this.thrillRides.flatMap((ride) => ride.lampFeet())]);
    yield;
    // The Rail Race's lift, beside its tower's top landing (Jim, 19 Dec 2026).
    own.railRaceLift = this.physics.ownedBy('rail race', () => this.rideLifts.build(this.physics, railRaceLiftSite()));
    yield;
    // Living, pickable flowers — no collision, and they re-seat themselves
    // against the finished park below, so they come after everything solid.
    own.flowers = new Flowers(this.physics);
    this.flowers.keepClearOfTapZones([...tapZones, ...this.rideLifts.interactZones()]);
    own.treeLights = new TreeLights(this.scenery.foliageOccluders, this.train.route);
    own.fireflies = new Fireflies(this.scenery, [...this.fairyLights.bulbPoints, ...this.treeLights.bulbPoints]);
    own.fairyBulbs = new FairyBulbs([
      { points: this.fairyLights.bulbPoints, lights: true },
      { points: this.treeLights.bulbPoints, lights: true },
      ...this.treeLights.wound.flatMap(woundRuns),
      ...this.arcade.bulbs,
    ]);
    this.fairyLights.group.add(this.fairyBulbs.group);
    yield;
    own.statueLights = new StatueLights(this.physics, this.fountain, this.groundClaims);
    this.fairyLights.group.add(this.statueLights.group);
    own.bulbLight = new BulbLight(this.fairyBulbs, this.lampPosts.lanterns, [...this.keebHouse.windowLight(), ...this.chipStall.windowLight()], this.statueLights.spills);
    yield;

    yield;
    // The hot air balloon's launch deck, on open lawn in the park as it now
    // stands — everything solid and everything drawn is here but the crowd,
    // who are built after it and walk round the deck like anything else.
    // Chosen, not solved: see `balloon/placement.ts`.
    const drawnPark = readDrawnPark(this);
    yield;
    own.balloon = placeBalloon(this, tapZones, drawnPark);
    if (this.balloon) {
      const { x, z } = this.balloon.site;
      const [boothX, boothZ] = this.balloon.site.booth;
      this.flowers.keepClearOfTapZones([
        { x, z, pickRadius: this.balloon.deckRadius },
        { x: boothX, z: boothZ, pickRadius: TICKET_BOOTH_STAND },
        ...this.balloon.site.stones.map(([stoneX, stoneZ]) => ({ x: stoneX, z: stoneZ, pickRadius: STONE_RADIUS })),
      ]);
    }

    yield;
    // The fireworks' picnic area, on the best lawn left once the balloon has
    // its deck. Chosen the same way: see `fireworks/site.ts`.
    const picnicSite = parkPicnicSite(() => ({
      physics: this.physics,
      claims: this.groundClaims,
      drawn: drawnPark.drawn,
      rails: drawnPark.skyride,
      buildings: (['building', 'hotel'] as const).map((id) => new Box3().setFromObject(this.anchorPlots.getGroup(id))),
      screens: [ferrisSphere(this.anchorPlots.getGroup('ferrisWheel'))],
      targets: [
        ...lateTapTargets(this, tapZones),
        ...(this.balloon ? [{ x: this.balloon.site.x, z: this.balloon.site.z, pickRadius: this.balloon.deckRadius }] : []),
        ...(this.balloon ? [{ x: this.balloon.site.booth[0], z: this.balloon.site.booth[1], pickRadius: TICKET_BOOTH_STAND }] : []),
        ...(this.balloon?.site.stones ?? []).map(([stoneX, stoneZ]) => ({ x: stoneX, z: stoneZ, pickRadius: STONE_RADIUS })),
      ],
    }));
    own.fireworks = picnicSite ? new FireworksShow(this.physics, this.dayNight, camera, picnicSite) : null;
    if (picnicSite) {
      this.flowers.keepClearOfTapZones([{ x: picnicSite.x, z: picnicSite.z, pickRadius: picnicSite.layout.radius }]);
    }

    yield;
    // The other children in the park. Built last, because the waypoint graph
    // they wander is validated against the finished collision world — every
    // route is walked at build time and dropped if a wall or a tree is in the
    // way, which is exactly why the stall above has to come first — and
    // because they walk the building's ground floor, so they need the same
    // ground sampler the player gets.
    //
    // `scenery.climbableTrees` is threaded straight through to every wander
    // driver (see `entities/npc/wanderDriver.ts`), which is what lets an NPC
    // occasionally climb one — the actual climbing (posing, hiding the body)
    // is `world/TreeClimbing.ts`, built in `Game.ts` alongside the player.
    //
    // The fifth argument is the cat bus's eleven passengers. They are **park
    // NPCs from birth** — not extra children, and not children converted into
    // NPCs when the cutscene ends. `NPC_COUNT` is untouched: eleven of the
    // park's own twenty-four simply begin the game sitting on a bus outside the
    // gate. That is the only shape the code allows anyway, `KidCrowd` being a
    // fixed-capacity `InstancedMesh` that throws rather than growing.
    //
    // …and last, the hotel's guests, who are these same children:
    // `NpcCharacter` bodies with the same walk cycle, the same collision and
    // the same push-apart, pinned to a circuit inside their own room rather
    // than wandering the park's graph. Jim, having played the hotel: *"even
    // other children can be walked through even though in the park NPCs are
    // solid — they should be the same code."* This is where that stops being
    // two implementations. The hotel is built above, before this, precisely
    // so it has guests to offer by the time the crowd is made.
    // Every solid is in, and nobody has planned a walk yet.
    this.scenery.clearTightStems();
    this.garden.walkOnPaths(this.physics);
    // The ball pit's heap, laid clear of every solid: the slide's chute comes
    // in low over it (`BallPit.fitToWorld`). Before the crowd: each child put
    // down steps the engine, and eleven hundred balls still awake took longer
    // over it than she did.
    this.building.ballPit.fitToWorld();
    yield;
    own.npcs = new NpcSystem(
      this.physics,
      camera,
      (x, z, y) => groundNear(this.physics, x, z, y),
      this.scenery.climbableTrees,
      this.entrance.arrival ? ARRIVAL_KID_COUNT : 0,
      // …and the library's three children (#718), residents in the same sense:
      // their models and drivers are the Library's, their bodies the crowd's.
      [...this.hotel.residents, ...this.library.residents],
      // The ways between the castle's decks, and the castle's shops as places
      // to go (issue #350). The building is built far above, so both exist.
      () => this.building.connectors.all,
      this.building.shops.stands,
    );
    // …and the air over all of it, for the ones who go by jet pack.
    this.npcs.openAir(parkAir(this, drawnPark.drawn, this.anchorPlots.getGroup('ferrisWheel')));

    own.keeperFaces = new KeeperFaces(
      [this.building.shops, this.hotel, this.reptileHouse, this.stalls, this.facePaintStall, this.chipStall, this.penguinHouse],
      {
        player: () => this.her,
        others: this.npcs.all,
        isAway: (child) => this.npcs.isHeldStill(child as NpcCharacter),
      },
    );

    // The mall's stalls come with the castle's interior: a child who was
    // walking where one now stands is before its counter instead.
    this.building.onFurnished = () => {
      for (const child of this.npcs.all) {
        const stand = this.building.shops.outOfAStall(child.position);
        if (stand) child.stepThroughDoor(stand.x, stand.y, stand.z, child.facingAngle);
      }
    };

    // A hotel interior fetched later, when she first walks in, brings its
    // guests then: they join the same crowd (`NpcSystem.addResidents`).
    this.hotel.onLateResidents = (residents) => this.npcs.addResidents(residents);

    // …and now that both exist, introduce them. `Entrance` is built before
    // `NpcSystem` (the waypoint graph needs the finished collision world), so
    // this cannot be a constructor argument in either direction — it is the
    // same late-binding `attachPlayer` has always used.
    this.entrance.attachNpcs(this.npcs.all.slice(0, ARRIVAL_KID_COUNT));
    // The Library meets its children's bodies the same way (#718): it handed
    // the crowd their drivers above, and recognises them by those.
    this.library.attachNpcs(this.npcs.all);
    // The train stops for anyone on the line ahead of it (Jim, 19 Oct 2026),
    // the crowd as much as her — `Game` tells it of her and her parade.
    this.train.keepClearOf(() => this.npcs.onTheLine());

    // Every world label, into the one manager. A label that is not here is
    // never drawn, so a new owner that forgets this line is found on sight.
    for (const label of [
      ...this.npcs.screenLabels,
      ...this.hotel.screenLabels,
      ...this.reptileHouse.screenLabels,
      ...this.library.screenLabels,
      ...this.penguinHouse.screenLabels,
      ...this.building.screenLabels,
      ...this.arcadeWildlife.screenLabels,
      ...this.fountainAxolotl.screenLabels,
      ...this.keebHouse.screenLabels,
      ...this.chipStall.screenLabels,
      ...(this.fireworks?.screenLabels ?? []),
    ]) {
      this.labels.add(label);
    }

    yield;
    // The park is complete, so the meadow can finally be asked the one question
    // it could not answer when it was sown two hundred lines above: is any
    // flower standing inside something solid? The lamp posts, the stalls, the
    // rides and the entrance are all built after it, and a flower planted where
    // a lamp post later goes ends up inside the post. Same late-binding as the
    // `keepClearOfTapZones` calls above, for the same reason — see
    // `Flowers.settleAgainstTheFinishedPark`.
    this.flowers.settleAgainstTheFinishedPark();

    yield;
    // **The countryside past the park** (`farScenery.ts`): built last, from the
    // park as it stands — its trees give way to the treeline as planted, and
    // its road starts on the kerb ribbon's own corners, in the kerb's own
    // material, so it is the same road.
    own.farScenery = new FarScenery(this.garden.farGround, entranceRoadMaterial(this.entrance.group), treelineObstacles(this.scenery.group));

    yield;
    own.snowballs = new (weatherKit().Snowballs)(this.physics, this.npcs.children);
    yield;
    own.weatherShow = new (weatherKit().WeatherShow)(this.physics, this.npcs.children, this.fireworks, this.sprays(), this.train.trains.flatMap((train) => train.cars.map((car) => car.root)));
    this.dayNight.setWeather(this.weather);
    this.weatherShow.pollen.lightsFrom(this.lampPosts.positions, PALETTE.fairyWarm, [this.fairyBulbs.bulbs]);

    // Everything the park *is*, as far as the scene is concerned. Kept as a
    // list rather than only spread into `scene.add` so {@link setParkVisible}
    // can take the whole park off screen in one go — see its own note. The
    // ferris wheel's ride is deliberately **not** in here: it is the one thing
    // that has to stay when the park goes.
    this.parkGroups = [
      this.garden.group,
      this.scenery.group,
      this.softBushes.group,
      this.flowers.group,
      this.fountain.group,
      this.fountainAxolotl.root,
      this.keebHouse.root,
      this.fairyLights.group,
      this.lampPosts.group,
      this.treeLights.group,
      this.fireflies.group,
      this.anchorPlots.group,
      this.npcs.group,
      this.stalls.group,
      this.facePaintStall.group,
      // The painted children's face decals: a root of their own beside the
      // booth's, never inside it — they are wherever the children are (#797).
      this.facePaintStall.npcDecalRoot,
      this.keychainShop.group,
      this.chipStall.group,
      this.train.group,
      this.coaster.group,
      this.castleShow.root,
      this.castleShow.doors.root,
      this.railRace.group,
      this.rideLifts.group,
      this.entrance.group,
      ...(this.balloon ? [this.balloon.group] : []),
      ...(this.fireworks ? [this.fireworks.group] : []),
      ...this.thrillRides.map((ride) => ride.group),
      this.snowfall.group,
      this.footprints.group,
      this.snowballs.group,
      ...this.weatherShow.groups,
      this.packFires.root,
      // Everything past the park, out to the horizon — the far ground, the
      // road carrying on round the planet, the countryside's trees
      // (`farScenery.ts`): last, so every older root keeps its place in the
      // scene, and a root of its own rather than under the garden's group —
      // see `Garden.farGround`.
      this.farScenery.root,
    ];
    yield;
    // **Each of these is a space of its own, and is in the graph only while it
    // is drawn** (120 fps plan, step 2). Registered rather than `scene.add`ed:
    // from here on the `visible` its owner already writes on the way in and
    // out *is* its membership of the scene — see `DrawnSpaces.ts`. Nothing is
    // taken out of the graph until `Game` calls `drawnSpaces.detachUndrawn()`,
    // so a headless `World` (every Node check) is one graph, as it always was.
    //
    // The labels are the stems `spaces.ts` gives each place's space id
    // (`garden`, `castle.`, `hotel.`, `reptileHouse…`, `library`), which is
    // what lets `check:render-budget` ask, in every space, that nothing
    // registered under another stem is in the graph. A space added later
    // registers its root on this list and is covered by that check without
    // anything else being told.
    own.drawnSpaces = new DrawnSpaces(scene);
    // The park first, each group a `garden` root of its own (see
    // {@link parkRoots}) — all but the crowd's, which is everywhere the crowd
    // is — added in the order the scene always had them, so a headless park
    // is the graph it always was, path for path and mesh for mesh.
    //
    // The building is bigger on the inside: its interior is its own place, six
    // hundred metres from the park rather than inside the plot the facade
    // stands on. Deliberately **not** one of the park groups above — it is not
    // the park, and {@link setElsewhereVisible} is what hides it.
    const parkRoots: Object3D[] = [];
    for (const group of this.parkGroups) {
      if (group === this.npcs.group) {
        scene.add(group);
        continue;
      }
      this.drawnSpaces.register(SPACE_GARDEN, group);
      parkRoots.push(group);
    }
    own.parkRoots = parkRoots;
    scene.add(this.ferrisWheel.group);
    this.drawnSpaces.register('castle', this.building.interiorRoot);
    this.drawnSpaces.register('hotel', this.hotel.hotelRoot);
    this.drawnSpaces.register('reptileHouse', this.reptileHouse.hallRoot, this.reptileHouse.forecourtRoot);
    // The library's children's models hang under a root of their own, at an
    // identity transform beside the room (an `NpcCharacter` writes world
    // positions onto its model's root); the Library shows and hides them with
    // the room, so they come and go with it here too.
    this.drawnSpaces.register('library', this.library.roomRoot, this.library.kidsRoot);
    this.drawnSpaces.register('arcade', this.arcade.roomRoot);
    this.drawnSpaces.register('planetarium', this.planetarium.roomRoot);
    this.drawnSpaces.register('penguinHouse', this.penguinHouse.roomRoot);
    // The show hall decides for each camera whether it is seen: with more than one picture on the screen, by a mask.
    this.castleShow.leaveOutOfPicture = (out) => this.drawnSpaces.leaveOutOfPicture(this.castleShow.root, out);
    yield;
    // **The park's solids are built now**, from every drawing where it was
    // built: the live game goes straight on to merge its static meshes into
    // batches (`batchParkStatics`), which takes each one out of the group it
    // was drawn in, and a solid read from it after that would be built from
    // nothing, or at the wrong place.
    this.physics.flush();
  }

  /**
   * **Is the park drawn?** — she is in the garden, so the park's space is
   * shown and its groups are in the graph the renderer walks. What every park
   * updater in {@link update} is gated on: the fountain's ripples, the fairy
   * lights, the rides, the flowers — none of them is worth a frame while she
   * is in a room the park cannot be seen from. It is written once a frame by
   * {@link update}, from {@link spaceAt}, and read from `DrawnSpaces`, which
   * takes the park out of the graph on the same word.
   *
   * The space, not any one group: a group can be out of the picture while she
   * is in the garden — the fireflies by day, everything above the ferris
   * wheel's clouds. For those see {@link parkAway}.
   */
  /** The mist and rays, for the picture about to be drawn: shown or not, and whether they want everything's distance however far off. */
  layAir(on: boolean): boolean {
    const wanted = on && this.parkDrawn && this.weatherShow.inTheAir;
    this.weatherShow.layAir(wanted);
    return wanted;
  }

  /** See `WeatherShow.beforeAir`. */
  beforeAir(renderer: WebGLRenderer, camera: PerspectiveCamera, depth: Texture): void {
    this.weatherShow.beforeAir(renderer, camera, depth, this.dayNight.keyLight);
  }

  /** Has snow settle on the tops of everything out of doors but the living. Before anything is merged: what is merged keeps it. */
  letSnowSettle(): void {
    const bare = new Set<Object3D>([
      this.npcs.group,
      this.fountainAxolotl.root,
      this.snowfall.group,
      this.footprints.group,
      this.snowballs.group,
      ...this.weatherShow.groups,
    ]);
    for (const root of this.parkRoots) snowSettlesOnTopsOf(root, bare);
  }

  /** All of the park is put away and stands still, she being above the ferris wheel's clouds: nothing in it moves, and nobody. */
  get parkAway(): boolean {
    return !this.parkShown;
  }

  get parkDrawn(): boolean {
    return this.drawnSpaces.isShown(SPACE_GARDEN);
  }

  /**
   * Shows or hides the places that are not the park.
   *
   * Today that is the castle interior, which sits at (600, 600) — 848 m out on
   * a 45 degree bearing — because it is bigger on the inside and has to live
   * somewhere. Nothing ever saw it from the park, for one accidental reason:
   * fog closed long before it. The ferris wheel pushes fog out past everything
   * so a child can look down at the park from three hundred metres, and the
   * castle's insides duly appeared, floating in the middle distance, when Jim
   * turned about 135 degrees.
   *
   * So the ride hides it outright for the whole climb. Safe by construction:
   * you cannot board a ferris wheel from indoors.
   */
  setElsewhereVisible(visible: boolean): void {
    // **Hide, then put back what was there — never simply "show".** This used
    // to write `visible` straight through, so stepping off the wheel turned
    // the castle's insides *on* in the park, where they had been off since
    // boot: fog hid them, so nobody saw, but they were drawn-and-traversed for
    // the rest of the session and the banquet was posed for nobody again. With
    // `visible` now meaning "in the graph" (`DrawnSpaces`) that leak would be
    // 1,837 objects re-attached by every ride.
    const root = this.building.interiorRoot;
    if (!visible) {
      if (this.elsewhereWas === null) this.elsewhereWas = root.visible;
      root.visible = false;
    } else if (this.elsewhereWas !== null) {
      root.visible = this.elsewhereWas;
      this.elsewhereWas = null;
    }
  }

  /**
   * Shows or hides the whole park.
   *
   * There is exactly one caller and it is the ferris wheel
   * (`ferrisWheel/FerrisWheelRide.ts`), for the stretch of the ride spent above
   * the cloud band. Up there the Earth is out — three hundred metres of it,
   * against a park a hundred and ten metres across — and the two cannot share a
   * frame: looking straight down through the gondola's glass floor otherwise
   * showed the real park sitting in front of the planet it is supposed to be
   * part of.
   *
   * The change happens **inside the cloud**, which is the whole reason the band
   * is there, so nothing is ever seen to vanish. Nothing is disposed; the
   * park stands still meanwhile, as it does while she is indoors (see
   * {@link update}), and goes on when the clouds part again on the way down. In the live game the hidden groups are out of
   * the scene graph meanwhile (each is a `garden` root of `DrawnSpaces`, whose
   * `visible` is membership), and back in it, matrices current, the moment
   * this shows them.
   */
  setParkVisible(visible: boolean): void {
    this.parkShown = visible;
    for (const group of this.parkGroups) group.visible = visible;
  }

  /**
   * **A ride is lighting the scene its own way** — the Rail Race's headlamps,
   * the ferris wheel's ride, with the park away under the clouds. Every
   * other ride, the cat bus's arrival among them, leaves the park's lights as
   * they are. The park's warm-up waits while this is true: its programs are
   * keyed on {@link parkLightings}, and a ride's lights would key them on a
   * count the park is never walked under.
   */
  get rideLightsTheScene(): boolean {
    return this.railRace.lightsTheScene || !this.parkShown;
  }

  /**
   * **The ways the park is lit, for the shader warm-up** (`boot/shaderWarmup.ts`). Every program's key holds the number
   * of lights in the scene, and that is the same by day and by night: the lamps and the fairy lights are a picture
   * (`BulbLight`), so there is only the one.
   */
  parkLightings(): WarmLighting[] {
    return [{ name: 'park', during: (fn) => fn() }];
  }

  private her: Player | null = null;
  /** The camera that follows her. */
  private readonly follows: IsoCamera;
  private parade: Parade | null = null;

  /**
   * The local players as of this frame (`FrameContext.players`), player one
   * first, or null with one: what serves every child on foot asks here for
   * the ones after the first, who is {@link her}.
   */
  private players: readonly FramePlayer[] | null = null;
  /**
   * The spaces with a child in them (`occupied.ts`), **with two players only**:
   * filled at the top of {@link update}. With one it is never filled, and
   * {@link isOccupied} asks where she stands.
   */
  private readonly occupied = new Set<string>();
  /** The children in the park other than the one its detail follows, with two players: one list, refilled in {@link update}. */
  private readonly othersInPark: Readonly<Vector3>[] = [];

  /** Whether any player is in `space` this frame. */
  isOccupied(space: string): boolean {
    if (this.players) return this.occupied.has(space);
    return this.her !== null && spaceAt(this.her.position.x, this.her.position.z) === space;
  }

  /** Whether any player is in the building `stem` (`castle`, `hotel`, `arcade`: `spaceStem`), in any of its rooms. */
  stemOccupied(stem: string): boolean {
    if (this.players) return stemIn(this.occupied, stem);
    return this.her !== null && spaceStem(spaceAt(this.her.position.x, this.her.position.z)) === stem;
  }

  /** The feet of everybody else on foot in the park: the crowd's children, her own pets and any other player. */
  private *walkingAbout(): Iterable<Readonly<Vector3>> {
    for (const child of this.npcs.children) yield child.position;
    if (this.parade) yield* this.parade.standing();
    const { players } = this;
    if (players) for (let i = 1; i < players.length; i += 1) yield players[i]!.position;
  }

  /** Everybody whose shadow a street lamp casts, and their size beside a child's. */
  private *figures(): Iterable<Figure> {
    if (this.her) yield { at: this.her.position, size: 1 };
    const { players } = this;
    if (players) for (let i = 1; i < players.length; i += 1) yield { at: players[i]!.position, size: 1 };
    for (const child of this.npcs.children) if (child.onOwnFeet) yield { at: child.position, size: 1 };
    if (this.parade) for (const at of this.parade.standing()) yield { at, size: 0.5 };
  }

  /**
   * **Is the player in an interior — any interior?**
   *
   * The one question `DayNight.setIndoors` is asked, and the reason it is a
   * question rather than a field: it used to read `building.playerInRoofedInterior`
   * directly, which quietly meant "indoors" was defined as *the castle*. Then
   * the hotel arrived with four more indoor spaces, and Jim, having played it:
   * *"the hotel shouldn't have a night/day cycle like outdoors."* It was not
   * that the hotel had been forgotten — it was that there was nowhere for it to
   * be remembered. Anything with an inside adds itself to this line, and gets
   * the whole indoor rule (a still sun, no travelling shadows, daytime fog)
   * without knowing that any of that is what it is asking for.
   *
   * Each space owns what "inside" means for itself, which is not the same
   * answer twice: the castle's roof terrace is genuinely outdoors and excluded
   * by `playerInRoofedInterior`, while every hotel room counts, because a
   * hotel room being open-topped is a *camera* decision (the iso view looks
   * in) rather than a claim that it is outside.
   *
   * Each interior is also responsible for lighting itself once the sky's own
   * lights go out — `building/InteriorLighting.ts` for the castle,
   * `hotel/lighting.ts` for the hotel.
   */
  get playerInAnyInterior(): boolean {
    return (
      this.building.playerInRoofedInterior ||
      this.hotel.playerIsInside ||
      this.reptileHouse.playerIsInside ||
      this.library.playerIsInside ||
      this.arcade.playerIsInside ||
      this.planetarium.playerIsInside ||
      this.penguinHouse.playerIsInside
    );
  }

  /** The stall she is looking into — the key ring stand or one of the mall's — or null. */
  get stallView(): OpenStallView | null {
    if (this.keychainShop.viewOpen) return this.keychainShop.stallView;
    if (this.chipStall.view.isOpen) return this.chipStall.view;
    return this.building.shops.openStall?.view ?? null;
  }

  /**
   * Every shop counter in the game, for `Shopping.openShopById` — the castle's
   * seven and the Reptile House's stall and nursery. One list, so a chip in
   * either building finds its panel.
   */
  shopStands(): readonly ShopStand[] {
    return [...this.building.shops.stands, ...this.reptileHouse.stands];
  }

  update(context: FrameContext): void {
    // **The park is drawn while she is in the garden, and only then** — the
    // one statement of it, from `spaceAt`, the one owner of which space a
    // point is in. First, so every gate below reads this frame's answer. A
    // door changes her space behind a closed iris, so the frame this lags one
    // by (a door crossed later in this same update) is never seen.
    // Or while the suite's telly is showing it (`SuiteTv.showsPark`): the park
    // tour is the real park, drawn live, and it has to be in the graph for that.
    // With two players, while either of them is: a second child's picture is
    // of the park she is standing in, whatever room the first has gone into.
    const players = (this.players = context.players ?? null);
    const playerOneInGarden = spaceAt(context.playerPosition.x, context.playerPosition.z) === SPACE_GARDEN;
    // Every space with a child in it (`occupied.ts`): with one player, hers, and nothing is asked of it.
    const inGarden = players ? occupiedSpaces(players, context.playerPosition, this.occupied).has(SPACE_GARDEN) : playerOneInGarden;
    this.drawnSpaces.showSpace(SPACE_GARDEN, inGarden || this.hotel.showsParkOnTv);
    // **Where the park's own detail is centred**: its near grass, lamp shadows,
    // statue beams, headlights and weather. Player one, as ever; but with her
    // in a room six hundred metres off and another child out in the park, that
    // child. With one player this is `context.playerPosition` itself. (Both in
    // the park: player one's, so the other has no near grass or rain of her own.)
    let parkAt = context.playerPosition;
    if (players && !playerOneInGarden) {
      for (let i = 1; i < players.length; i += 1) {
        if (players[i]!.space !== SPACE_GARDEN) continue;
        parkAt = players[i]!.position;
        break;
      }
    }
    // Read before `building.update()` runs this frame, so it is a frame behind
    // — invisible in practice, since every doorway crossing already happens
    // behind a closed iris (see `world/SpaceManager.ts`).
    this.dayNight.setIndoors(this.playerInAnyInterior);
    // The nap's own sky, over `DayNight.setIndoors`'s frozen backdrop — see
    // `DayNight.setNapSkyOverride`'s own doc comment (PR #279's follow-up,
    // 18 Aug 2026: the hotel's nap sky has to be the real sky shader at
    // night-time uniforms, not a separate hand-built moon and stars). The
    // Library's reading room asks for the same night (#716, Jim's brief: dim,
    // no day or night indoors): its walls are open-topped for the camera, and
    // a noon sky over a lamplit room read as a lit room with the lamps on.
    this.dayNight.setNapSkyOverride(this.hotel.isNapping || this.library.playerIsInside);
    this.weather.update(
      context.dt,
      this.dayNight.dayCount + this.dayNight.timeOfDay,
      this.fireworks?.showing ? 1 : 0,
      !this.parkDrawn,
    );
    lyingSnow.value = this.weather.mix.lying;
    windInWeather(this.weather.mix);
    blowLawn(context.dt);
    fallingSnow.value = this.weather.mix.snow;
    laySnowOnTops(this.parkDrawn ? this.weather.mix.lying : 0);
    this.weather.bow.update(context.dt, this.weather.mix, this.dayNight.sunDirectionVector, this.dayNight.spaceFactor);
    // With two players the park's own light keeps time while any child is out
    // of doors, whatever room player one is in (`DayNight.update`'s `parkLit`).
    if (players) {
      let outdoors = !this.playerInAnyInterior;
      for (let i = 1; i < players.length && !outdoors; i += 1) outdoors = !spaceIsIndoors(players[i]!.space);
      this.dayNight.update(context, outdoors);
    } else this.dayNight.update(context);

    // Fan the time-of-day out to everything that changes with it. Systems read
    // a plain number rather than subscribing, which keeps the ordering obvious.
    const night = this.dayNight.nightFactor;
    // The strings flick on, and the street lamps come on once, over some seconds (`core/oneLight.ts`): by the night's
    // own factor both jumped from a quarter to all of it in the frame `lightsOn` came.
    const eveningGlow = this.dayNight.lightsOn || this.dayNight.spaceFactor > 0.5 ? 1 : 0;
    this.lampsOn = Math.abs(this.dayNight.timeOfDay - this.lampsSeen) > 0.01 ? eveningGlow : clamp(this.lampsOn + (Math.sign(eveningGlow - this.lampsOn) * context.dt) / LAMPS_TAKE, 0, 1);
    this.lampsSeen = this.dayNight.timeOfDay;
    this.bulbLight.lamps = this.lampsOn;
    if (this.her) castLampShadows(this.lampsOn > 0 && this.parkDrawn ? this.lampPosts.lanterns : [], parkAt === context.playerPosition ? this.her.position : parkAt, this.figures());
    this.fairyLights.nightFactor = eveningGlow;
    this.lampPosts.nightFactor = this.lampsOn;
    this.treeLights.nightFactor = eveningGlow;
    // Fireflies follow the real night rather than the park's lighting-up
    // time — they are not part of the fairy-light rig, they are wildlife.
    // None in the snow, but in the Christmas snow, which is every night's.
    this.fireflies.nightFactor = isChristmas() ? night : night * (1 - Math.max(this.weather.mix.snow, this.weather.mix.lying));

    this.train.nightFactor = night;
    towerWindowsAt(this.dayNight);

    // **Nothing of the park is updated while it is not drawn** (120 fps plan,
    // step 3) — its water, its lights, its rides, its flowers, its gate. She
    // is in a room six hundred metres away; the park stands exactly as she
    // left it and carries on from there the frame she is back, behind the
    // door's iris. What it shows on that frame is right without a catch-up:
    // the ripples, twinkles and turning wheels are functions of the clock,
    // which never stopped (`DayNight`, above), and what is stepped rather
    // than derived — a ride's cycle, the train on its loop, the crowd — is
    // where it was, mid-cycle, which is a park she could have left a moment
    // ago. Measured in the hotel lobby: the park's updaters were ~0.7 ms of a
    // 4.7 ms frame on the M4 Pro (`docs/perf/undrawn-indoors/`).
    //
    // Two things are not the park's to stop. Wading writes her own speed and
    // mood (`Fountain.wade`), and is asked wherever she is, so being taken out
    // of the water any way but on foot cannot leave her wading through a room
    // indoors. And the crowd lives where it lives (`NpcSystem.crowdLiveAt`):
    // the castle's mall as well as the garden, so the train its children ride
    // and wait for keeps the crowd's hours, not the park's.
    //
    // The same above the ferris wheel's clouds, where she is still in the garden
    // but all of it is put away: only the wheel she is on goes on.
    const parkDrawn = this.parkDrawn;
    const parkRuns = parkDrawn && this.parkShown;
    ICICLES_PART.loaded?.growIcicles(this, context, parkRuns ? this.weather.mix.lying : 0, eaves);
    // The crowd lives while any child is where it lives: the method is asked once a player (`check:undrawn-still` patches it).
    let crowdLive = this.parkShown && this.npcs.crowdLiveAt(context.playerPosition.x, context.playerPosition.z);
    if (players && this.parkShown) for (let i = 1; i < players.length && !crowdLive; i += 1) crowdLive = this.npcs.crowdLiveAt(players[i]!.position.x, players[i]!.position.z);
    if (parkDrawn && !parkRuns) this.ferrisWheel.update(context);
    lookForHerUpThere(parkRuns ? this.her : null);
    if (parkRuns) {
      this.garden.update(parkAt, 1 / this.follows.worldUnitsPerPixel);
      this.fountain.update(context);
      this.softBushes.update(context.dt, this.her, this.walkingAbout());
      this.fountainAxolotl.update(context);
      this.keebHouse.update(context);
      this.fairyLights.update(context);
      for (let i = 0; i < this.railRace.platformLamps; i += 1) this.lampPosts.setRaisedShown(i, this.railRace.platformShown);
      this.fairyBulbs.update(eveningGlow, context);
      this.lampPosts.update();
      this.treeLights.update(context);
      this.bulbLight.update(eveningGlow, context.elapsed);
      this.statueLights.update(eveningGlow, parkAt, () => this.walkingAbout(), this.bulbLight);
      this.fireflies.update(context);
      this.snowfall.update(isChristmas() ? context.elapsed : this.weather.time, this.weather.mix.snow, night, this.dayNight.spaceFactor);
      this.footprints.update(parkAt, players);
      this.anchorPlots.update(context);
    } else if (!parkDrawn) {
      this.fountain.wade(context.dt);
      this.softBushes.notHere(this.her);
      this.bulbLight.rest(this.library.shelfLight ?? this.penguinHouse.lampLight);
    }
    this.building.update(context);
    this.hotel.update(context);
    this.reptileHouse.update(context);
    this.library.update(context);
    this.arcade.update(context);
    this.planetarium.update(context);
    this.penguinHouse.update(context);
    // The Keeb-Kerb's body is a lazy file: asked for once the arcade's
    // room has been (she came within its prefetch radius), so it is usually
    // here before the iris opens.
    if (ARCADE_ROOM.loaded) askForWildKeebKerb();
    // Player one in there, or (with two) any child: the other's arcade has its wildlife too.
    if (this.arcade.playerIsInside || (players !== null && stemIn(this.occupied, 'arcade'))) this.arcadeWildlife.update(context);
    else this.arcadeWildlife.passUnseen(context.dt);

    // The train runs before the children, and it has to: it carries the ones
    // who are aboard by writing their position, and their own movement code —
    // which runs inside `npcs.update` — is what commits it to the crowd's
    // instance buffer. The other way round they would ride a frame behind.
    if (crowdLive) this.train.update(context);
    if (parkRuns) {
      this.coaster.update(context);
      if (players) {
        // Every other child out in the park: the show hall's doors open for each, and it is drawn for each.
        const others = this.othersInPark;
        others.length = 0;
        for (let i = 1; i < players.length; i += 1) if (players[i]!.space === SPACE_GARDEN && players[i]!.position !== parkAt) others.push(players[i]!.position);
        this.castleShow.update(context.dt, parkAt, parkAt === context.playerPosition ? this.her : null, others);
      } else this.castleShow.update(context.dt, context.playerPosition, this.her);
      this.railRace.update(context);
      this.rideLifts.update(context.dt);
      this.ferrisWheel.update(context);
      if (this.balloon) {
        this.balloon.nightFactor = eveningGlow;
        this.balloon.update(context);
        this.bulbLight.flame = this.balloon.flameLight;
      }
      this.fireworks?.update(context);
      for (const ride of this.thrillRides) ride.update(context);
      this.fastCars.update(context.dt);
      this.water.update(context.dt, context.elapsed);
      this.headlights.update(eveningGlow, parkAt, this.bulbLight.beams);
    } else if (!parkDrawn) {
      this.balloon?.passUnseen();
      this.bulbLight.flame = 0;
      this.bulbLight.beams.fill(0);
    }
    if (crowdLive) this.train.carryPassengers(this.npcs.riders);
    // The Sky Cruiser's riders likewise, after its cars have moved and she has had first go at one.
    if (parkRuns) this.coaster.carryRiders(this.npcs.riders, context.dt);
    if (parkRuns) for (const ride of this.thrillRides) ride.carryRiders(this.npcs.riders, context.dt);
    // The castle roof's, and the ginormous slide's (`slide/roofRiders.ts`).
    if (parkRuns) this.building.carryRoofRiders(this.npcs.riders, context.dt);

    // The arrival runs **before** the children, for exactly the reason the
    // train does: it writes the position of eleven of them, and their own
    // update is what commits that to the crowd's instance buffer. After it,
    // every passenger would be drawn a frame behind the bus they are sitting
    // in — fine up a tree, very much not fine through a window.
    if (parkRuns) this.entrance.update(context);

    if (this.parkShown) this.npcs.update(context);
    if (parkRuns) this.packFires.update(context.elapsed);
    if (parkRuns) {
      this.weatherShow.update(context.dt, this.weather.time, this.weather.mix, night, this.dayNight.spaceFactor, this.snowfall.falling);
      const { sunDirectionVector: sun, sunLight } = this.dayNight;
      this.snowballs.update(context.dt);
      this.weatherShow.updateSunlit(context.dt, this.weather.time, this.weather.mix, sun, sunLight.color, parkAt);
      this.weatherShow.updateAir(
        context.dt, this.weather.time, this.weather.mix, this.dayNight.spaceFactor, sun, sunLight, this.dayNight.haze, parkAt, this.dayNight.timeOfDay,
      );
      this.stalls.update(context);
      this.facePaintStall.update(context);
      this.keychainShop.update(context);
      this.chipStall.update(context);
      // Only to look at: they rest while no camera could see one.
      if (!shutIn.nothingOutside || (players !== null && shutIn.othersSeeOut)) this.flowers.update(context);
      this.dodgems.update(context);
    } else if (this.facePaintStall.painting) this.facePaintStall.update(context);
    if (!parkRuns && !parkDrawn) {
      this.weatherShow.passUnseen();
      this.snowballs.passUnseen();
    }

    // After everybody has moved: they look at where she is, not where she was.
    this.keeperFaces.update(context.dt);

    // The keychain rack's pop-up screen (`KeychainShop.buildViewBackdrop`)
    // only ever hides the world *behind* the cart — it cannot hide anything
    // standing, or wandering, on the same camera-facing side as the player,
    // however wide it is built. Jim, 24 August 2026: "in view: only the
    // charms, and the player's model" — measured against the real zoomed
    // shot, a nearby lamp post sat squarely in that camera-facing gap no
    // width of screen could ever reach (it is beside the player, not behind
    // her), and a crowd member can wander into the same gap at any moment.
    // Both fold away for the same beat: the one system whose whole job is
    // roaming loose around the park, and the one piece of fixed street
    // furniture this stall's own generous placement (`stallPlacement.ts`)
    // still turned out to sit close enough to matter. Not a general "hide
    // everything" — see `buildViewBackdrop`'s own doc comment for why that
    // is the wrong fix — two named systems, each found by actually looking
    // at the rendered shot, not guessed in advance.
    const hideBehindKeychainView = this.keychainShop.viewOpen;
    // Nor a shopper between her and a mall counter.
    const lookingIn = this.stallView !== null;
    // While the fireworks are on, the children watching them are the crowd.
    const fireworksOn = this.fireworks?.showing ?? false;
    this.npcs.group.visible = !lookingIn && !fireworksOn && this.parkShown;
    // Nor over a big ride's own shots: a name on the child behind her covers her pet.
    this.labels.quiet = fireworksOn || this.thrillRides.some((ride) => ride.isRiding);
    // Its posts, not its lights: see `LampPosts.setHiddenBehindView`.
    this.lampPosts.setHiddenBehindView(hideBehindKeychainView);
    // Last: the arrival moves the player, and everything above has already had
    // its frame, so nothing overwrites where the sequence just put her. The
    // pose itself was computed above, with the children's; this only re-asserts
    // it, so the two can never disagree about where she is this frame.
    this.entrance.reassertPlayerPose();
  }

  /**
   * **The open area of whichever space `(x, z)` is in** — the points the
   * put-down rule's flood may reach (`world/dismount.ts`), each from its own
   * owner: the park's arrival at the gate and the doormats of the buildings
   * standing in it; a castle floor's lift and `keepOutsFor`; a hotel room's
   * entry; the Reptile House's arrival or doormat; the library's
   * `libraryStandSpots`. Kept per space, once built: none of them moves.
   */
  openAreaAt(x: number, z: number): readonly OpenAreaPoint[] {
    const space = spaceAt(x, z);
    let points = this.openAreas.get(space);
    if (!points) {
      points = this.openAreaOf(space);
      // An empty answer is not memoised: a lazy interior asked before it is
      // built has no open area *yet*, and keeping that would leave the
      // put-down rule nothing to aim at in a room for the rest of the session.
      if (points.length > 0) this.openAreas.set(space, points);
    }
    return points;
  }

  private readonly openAreas = new Map<SpaceId, readonly OpenAreaPoint[]>();

  /**
   * **The declared ways between levels** — the lobby's sweeping stair and
   * whatever else declares a connector (`LevelConnectors`). One of the
   * two things the route lattice is built from beyond the collision world, and
   * the one owner of where they come from: `Game`'s router, the put-down rule's
   * window of that lattice ({@link putDownSpace}) and the checks that build a
   * router "as Game does" all read this.
   */
  readonly routeConnectors = (): readonly RouteConnector[] => this.building.connectors.all;

  /**
   * **The edge of the space she is in now** (`playBoundsAt` where she
   * stands) — what a route map that follows her (`playerNavGrid`) is laid
   * over. The garden's until she is attached.
   */
  readonly spaceBounds = (): ParkBoundary => {
    const her = this.herFeet;
    return her ? playBoundsAt(her.x, her.z) : GARDEN_PLAY_BOUNDARY;
  };

  /** Where she stands, once attached ({@link attachPlayer}): read live by {@link spaceBounds}. */
  private herFeet: { readonly x: number; readonly z: number } | null = null;

  /**
   * **Over a railway bridge's deck or ramps?** (issue #116, Decision 8) — the
   * other thing the route lattice is built from, with the same readers as
   * {@link routeConnectors}.
   */
  readonly routeBridgeCovers = (x: number, z: number): boolean =>
    this.train.bridges.some((bridge) => bridge.covers(x, z));

  /**
   * **What the put-down rule asks of the space she is put down in** — its open
   * area ({@link openAreaAt}) and the router's own stairs and bridges. The one
   * object every asker of the rule passes: `Player` (`attachPlayer`), the
   * procgen facts and `check:exits`.
   */
  readonly putDownSpace: PutDownSpace = {
    openArea: (x, z) => this.openAreaAt(x, z),
    connectors: this.routeConnectors,
    bridgeCovers: this.routeBridgeCovers,
  };

  private openAreaOf(space: SpaceId): readonly OpenAreaPoint[] {
    if (space === SPACE_GARDEN) {
      const points: OpenAreaPoint[] = [{ x: ENTRANCE_PLAYER_X, z: ENTRANCE_PLAYER_Z }];
      // Each building's own doormat, through its one owner (`wayOut`), rather
      // than the plot's numbers read again by hand here.
      for (const building of [this.hotel, this.reptileHouse, this.library, this.arcade, this.planetarium, this.penguinHouse]) {
        const out = building.wayOut();
        if (out) points.push({ x: out.x, z: out.z });
      }
      return points;
    }
    const floor = castleFloorFor(space);
    if (floor) return this.building.openArea(floor);
    const room = roomFor(space);
    if (room) return this.hotel.openArea(room);
    if (space === SPACE_REPTILE_HOUSE || space === SPACE_REPTILE_FORECOURT) return this.reptileHouse.openArea(space);
    if (space === SPACE_LIBRARY) return this.library.openArea();
    if (space === SPACE_ARCADE) return this.arcade.openArea();
    if (space === SPACE_PLANETARIUM) return this.planetarium.openArea();
    if (space === SPACE_PENGUIN_HOUSE) return this.penguinHouse.openArea();
    return [];
  }

  /**
   * **The building whose space `space` is** — the castle for any of its floors,
   * the hotel for any of its rooms, the Reptile House for its hall and its
   * forecourt, the library for its reading room and den, the arcade for its
   * room — or `null` for the
   * garden and for a space no building owns. What the park map asks of it is
   * its way out (#789); the dispatch is {@link openAreaOf}'s, by the same
   * owners of which spaces exist (`floors.ts`, `hotel/layout.ts`, `spaces.ts`).
   */
  buildingOf(space: SpaceId): LeavableBuilding | null {
    if (space === SPACE_GARDEN) return null;
    if (castleFloorFor(space)) return this.building;
    if (roomFor(space)) return this.hotel;
    if (space === SPACE_REPTILE_HOUSE || space === SPACE_REPTILE_FORECOURT) return this.reptileHouse;
    if (space === SPACE_LIBRARY) return this.library;
    if (space === SPACE_ARCADE) return this.arcade;
    if (space === SPACE_PLANETARIUM) return this.planetarium;
    if (space === SPACE_PENGUIN_HOUSE) return this.penguinHouse;
    return null;
  }

  /** Whether `space` is a room of a building whose doors open for every child, so one may be left in it alone. */
  visitorServedIn(space: SpaceId): boolean {
    return (this.buildingOf(space) as Partial<VisitorHost> | null)?.servesVisitors === true;
  }

  /** A child who is not player one has been taken somewhere by something that is not a door: no building has her inside. */
  releaseVisitor(player: Player): void {
    for (const host of this.visitorHosts()) host.releaseVisitor?.(player);
  }

  /**
   * **The door outside a space that no longer exists** — where a save names a
   * room this build has never heard of (the single `castle` id from before
   * the floors split, a hotel floor taken away), the nearest thing to where
   * she was is the front door of the building it was in, which still stands.
   * The building is the one its id's stem names (`castle.…`, `hotel.…`,
   * `reptileHouse…`, `library`, `arcade` — `spaces.ts`'s own naming), and the
   * door is that building's own way out ({@link LeavableBuilding.wayOut}), so
   * it cannot drift from the door she would have walked out of. `null` for an
   * id from no building at all.
   */
  doorOfLostSpace(space: SpaceId): WayOut | null {
    const stem = space.split('.')[0];
    const building =
      stem === 'castle'
        ? this.building
        : stem === 'hotel'
          ? this.hotel
          : stem === 'reptileHouse'
            ? this.reptileHouse
            : stem === 'library'
              ? this.library
              : stem === 'arcade'
                ? this.arcade
                : stem === 'planetarium'
                  ? this.planetarium
                  : stem === 'penguinHouse'
                    ? this.penguinHouse
                    : null;
    return building?.wayOut() ?? null;
  }

  /**
   * **Every building with a door, by the plot it stands on** — the anchor the
   * park map draws it from (its worn-grass footprint and its picture), paired
   * with the building itself, whose door a tap on that ground leads to. The
   * map's question "which building did that tap land on?" (#794's re-QA,
   * #810) joins here, so a plot and the door it leads to are paired once.
   */
  get leavableBuildings(): readonly { readonly anchor: AnchorId; readonly building: LeavableBuilding }[] {
    return [
      { anchor: 'building', building: this.building },
      { anchor: 'hotel', building: this.hotel },
      { anchor: 'library', building: this.library },
      { anchor: 'reptileHouse', building: this.reptileHouse },
      { anchor: 'arcade', building: this.arcade },
      { anchor: 'planetarium', building: this.planetarium },
      { anchor: 'penguinHouse', building: this.penguinHouse },
    ];
  }

  /**
   * **Board a world ride by its id** — the Rail Race (`railRacer`, boarded
   * from its station's platform prompt, `RailRace.interactZones`), the Sky
   * Cruiser (no booth either, Jim, 17-18 Dec 2026: its "Ride Skyride" is on its
   * station's deck, `Coaster.interactZones`), and the space ferris wheel, whose
   * booth sells it. The one owner of which id is which ride: `Game` wires the
   * chips (`MiniGameHost.boardRide`) through it, the deep links board through
   * it, and `check:exits` boards every one the same way. `null` when the id is
   * not a world ride (a curtain game is `MiniGameHost`'s).
   */
  boardStallRide(stallId: string): boolean | null {
    const board = this.stallRides.get(stallId);
    return board ? board() : null;
  }

  /**
   * Where she goes to get on a ride, by its id on the park map: a deck up its
   * stairs or its lift, or the ticket booth beside it. Null for anything else.
   */
  rideDeck(id: string): { readonly x: number; readonly y: number; readonly z: number } | null {
    if (id === 'railRace') return this.railRace.platform;
    if (id === 'skyCruiser') return this.coaster.boardingSpot();
    const booth = BOOTH_ON_THE_MAP[id];
    return booth === undefined ? null : (this.interactZones().find((zone) => zone.id === booth) ?? null);
  }

  /** Whether `stallId` is a world ride ({@link boardStallRide}) rather than a curtain game. */
  sellsARide(stallId: string): boolean {
    return this.stallRides.has(stallId);
  }

  private buildThrillRides(): readonly ThrillRideSystem[] {
    const coaster = FAST_COASTER_PART.loaded;
    const flume = LOG_FLUME_PART.loaded;
    if (!coaster || !flume) {
      const missing = [FAST_COASTER_PART, LOG_FLUME_PART].filter((part) => !part.loaded).map((part) => part.name);
      throw new Error(
        `World: ${missing.join(' and ')} not loaded — main.ts's loadGame() fetches them with the game, ` +
          'and a headless build provides them (scripts/lib/eagerInteriors.mts)',
      );
    }
    const built = {
      fastCoaster: coaster.createFastCoaster(this.physics, this.rideLifts),
      logFlume: flume.createLogFlume(this.physics, this.rideLifts),
    } as const;
    const rides: ThrillRideSystem[] = [];
    for (const id of ['fastCoaster', 'logFlume'] as const) {
      const ride = built[id];
      if (!ride) continue;
      this.anchorPlots.setPlaceholderVisible(id, false);
      rides.push(ride);
    }
    return rides;
  }

  /**
   * **What a camera cannot see her past and no solid stands for**, a ball round each piece, in the world: leaves,
   * bushes, the rides' tracks, the big wheel and its cars, the strings of lights. For whoever plans a camera's way (`selfie/Selfie.ts`).
   */
  seenNotSolid(): { readonly at: Vector3; readonly radius: number }[] {
    const { scenery, coaster } = this;
    const tracks = this.thrillRides.flatMap((ride) => ride.sweep(1.2).map(({ position }) => position));
    for (let along = 0; along < coaster.route.length; along += 1.2) tracks.push(coaster.route.pointAt(along, new Vector3()));
    return [
      ...this.anchorPlots.ferrisWheelHides(),
      ...scenery.foliageOccluders.map(({ x, centreY, z, radius }) => ({ at: new Vector3(x, centreY, z), radius })),
      ...scenery.bushes.map((_, i) => {
        const { center, radius } = scenery.bushBounds(i, new Sphere());
        return { at: center, radius };
      }),
      ...tracks.map((at) => ({ at, radius: TRACK_HIDES })),
      ...this.fairyBulbs.runs.flatMap((run) => run.points.map((at) => ({ at, radius: BULB_HIDES }))),
    ];
  }

  /** Where there is spray in the air for a small rainbow: the fountain, always, and the log flume's pool as a log comes down. */
  private sprays(): readonly Spray[] {
    const { centre } = this.fountain;
    const waves = this.thrillRides.map((ride) => ride.group.getObjectByName('logFlume:waves')).find((found) => found !== undefined);
    const fountain: Spray = {
      at: new Vector3(centre.x, this.fountain.waterLevel, centre.z),
      radius: 3.4,
      ahead: 2.6,
      amount: () => 1,
    };
    if (!waves) return [fountain];
    const at = waves.getWorldPosition(new Vector3());
    return [
      fountain,
      {
        at,
        radius: 3.2,
        ahead: 1.2,
        amount: () => {
          if (!waves.visible) return 0;
          waves.getWorldPosition(at);
          return 1;
        },
      },
    ];
  }

  private thrillRide(name: string): ThrillRideSystem | undefined {
    return this.thrillRides.find((ride) => ride.name === name);
  }

  /** {@link boardStallRide}'s rides, by id. */
  private readonly stallRides: ReadonlyMap<string, () => boolean> = new Map([
    ['railRacer', () => this.railRace.requestBoard()],
    ['skyCruiser', () => this.coaster.requestBoard()],
    // The same ride, put just short of the castle as it sets off (`/skyride-castle`).
    ['skyCruiserCastle', () => this.coaster.requestCastlePass()],
    // …and put on its way home, with another car stood in the station (`/skyride-queue`).
    ['skyCruiserQueue', () => this.coaster.requestQueue()],
    ['spaceFerrisWheel', () => this.ferrisWheel.requestBoard()],
    // A short run from its booth, to be seen running up to it (`/ferris`).
    ['spaceFerrisWheelWalkUp', () => this.ferrisWheel.requestWalkUp()],
    // In front of it, looking (`/ferris-wheel`).
    ['spaceFerrisWheelStand', () => this.ferrisWheel.requestStand()],
    // The hot air balloon has no booth; this id is its deep link's (`/balloon`).
    ['hotAirBalloon', () => this.balloon?.requestBoard() ?? false],
    // The same balloon, jumping out under a parachute on its own once it is up
    // over the park (`/parachute`; Jim, 21 Dec 2026).
    ['hotAirBalloonJump', () => this.balloon?.requestBoard({ jumpWhenHigh: true }) ?? false],
    // The fireworks have no booth either: `/fireworks`, and `/picnic` beside the bench they are watched from.
    ['fireworks', () => this.fireworks?.requestWatch() ?? false],
    // The rollercoaster's and the log flume's deep links, `/rollercoaster` and `/log-flume`.
    ['logFlume', () => this.thrillRide('logFlume')?.requestBoard() ?? false],
    ['fastCoaster', () => this.thrillRide('fastCoaster')?.requestBoard() ?? false],
    ['fireworksPicnic', () => this.fireworks?.requestStand() ?? false],
    // Beside the fountain, where the axolotl lives (`/axolotl`, #1070).
    ['fountainAxolotl', () => this.fountainAxolotl.requestStand()],
    // In front of two children about to fly, or to walk, together (`/jetpacks`, `/together`).
    ['jetpacks', () => this.npcs.showTogether(true, this.standPlayer)],
    ['together', () => this.npcs.showTogether(false, this.standPlayer)],
    // On the grass among the children (`/snowballs`).
    ['snowballs', () => this.snowballs.requestStand(this.leavesAndWheel())],
    // On the doormat of Keeb-Kerb's house (`/keeb-house`).
    ['keebHouseDoor', () => this.keebHouse.requestStand()],
  ]);

  private readonly standPlayer = (x: number, z: number, facing: number): void => {
    this.her?.teleport(x, z, facing);
  };

  /** What may stand before somebody and has nothing solid to it: bushes, treetops, and the ferris wheel. */
  private leavesAndWheel(): Sphere[] {
    const { bushes, foliageOccluders } = this.scenery;
    return [
      ferrisSphere(this.anchorPlots.getGroup('ferrisWheel')),
      ...bushes.map(({ x, z, radius }) => new Sphere(new Vector3(x, terrainHeight(x, z), z), radius * 1.4)),
      ...foliageOccluders.map(({ x, z, centreY, radius }) => new Sphere(new Vector3(x, centreY, z), radius)),
    ];
  }

  /**
   * Every tap target in the park (see `world/interact.ts`).
   *
   * Only the building has any for now; garden rides add theirs here as they are
   * built, which is why this lives on World rather than on Building.
   */
  interactZones(): InteractZone[] {
    return [
      ...this.building.interactZones(),
      ...this.hotel.interactZones(),
      ...this.reptileHouse.interactZones(),
      ...this.library.interactZones(),
      ...this.arcade.interactZones(),
      ...this.planetarium.interactZones(),
      ...this.penguinHouse.interactZones(),
      ...(this.arcade.playerIsInside ? this.arcadeWildlife.interactZones() : []),
      ...this.stalls.interactZones(),
      ...this.railRace.interactZones(),
      ...this.facePaintStall.interactZones(),
      ...this.keychainShop.interactZones(),
      ...this.chipStall.interactZones(),
      ...this.train.interactZones(),
      // The Sky Cruiser's "Ride Skyride", on its entry platform: the car there for her.
      ...this.coaster.interactZones(),
      // Each ride's lift, at both its doors: a tap walks her there and calls it.
      ...this.rideLifts.interactZones(),
      // "Ride Balloon", on the basket standing on its deck.
      ...(this.balloon?.interactZones() ?? []),
      // "Watch Fireworks", anywhere in the picnic area.
      ...(this.fireworks?.interactZones() ?? []),
      // "Ride Rollercoaster", on its platform with the train in.
      ...this.thrillRides.flatMap((ride) => ride.interactZones()),
      ...(this.parkDrawn ? this.fountainAxolotl.interactZones() : []),
      ...this.flowers.interactZones(),
      ...this.entrance.interactZones(),
    ];
  }

  /**
   * Mounts the HUD belonging to anything in the world that owns some.
   *
   * Separate from the constructor because `Hud` empties `#ui-root` when it is
   * built, and the world is built first — see `FacePaintStall.mountUi`, whose
   * panel and hint were being wiped out of the document exactly that way.
   * `Game` calls this once, after the HUD exists.
   */
  mountUi(uiRoot: HTMLElement): void {
    this.facePaintStall.mountUi(uiRoot);
    // The keychain stall still has no 2D panel — the rack itself is the
    // picker — but the zoomed view it opens into does need its own ✕
    // (`world/KeychainShop.ts`'s own header).
    this.keychainShop.mountUi(uiRoot);
    this.chipStall.mountUi(uiRoot);
    this.building.shops.mountUi(uiRoot);
    // The arcade's claw machine (#825): its words and its ✕ while she plays.
    this.arcade.mountUi(uiRoot);
    this.planetarium.mountUi(uiRoot);
    this.penguinHouse.mountUi(uiRoot);
  }

  /**
   * Gives the building, the face-painting stall and the fountain the player.
   * Must be called once, after the player is constructed: the building
   * installs the ground sampler that makes floors walkable, the stall hangs
   * the paint overlay on the player's actual head, and the fountain then
   * wraps the sampler with its own shallow-water dip inside the rim so
   * wading works without either system knowing about the other.
   */
  attachPlayer(player: Player): void {
    this.herFeet = player.position;
    this.her = player;
    this.labels.add(player.label);
    // What her put-downs ask of the space — see `putDownSpace`.
    player.putDownSpace = this.putDownSpace;
    this.building.attachPlayer(player);
    this.hotel.attachPlayer(player);
    this.reptileHouse.attachPlayer(player);
    this.library.attachPlayer(player);
    this.arcade.attachPlayer(player);
    this.planetarium.attachPlayer(player);
    this.penguinHouse.attachPlayer(player);
    // So she can walk into the Spooky House's door — see `MiniGameStalls.checkDoors`.
    this.stalls.attachPlayer(player);
    this.facePaintStall.attachPlayer(player);
    this.keychainShop.attachPlayer(player);
    this.chipStall.attachPlayer(player);
    this.building.shops.attachPlayer(player);
    this.train.attachPlayer(player);
    this.train.platformWait?.attachPlayer(player);
    this.coaster.attachPlayer(player);
    this.rideLifts.attachPlayer(player);
    this.coaster.platformWait?.attachPlayer(player);
    this.railRace.attachPlayer(player);
    this.ferrisWheel.attachPlayer(player);
    this.balloon?.attachPlayer(player);
    this.fireworks?.attachPlayer(player);
    for (const ride of this.thrillRides) ride.attachPlayer(player);
    // Lets the crowd push gently apart from the player instead of walking
    // through them (design feedback #31d) — see `NpcSystem.attachPlayer`.
    this.npcs.attachPlayer(player);
    this.weatherShow.attachPlayer(player);
    this.snowballs.attachPlayer(player);
    // So the meadow can ask her to bend, pick and smell — see `Flowers.pick`.
    this.flowers.attachPlayer(player);

    const groundBeforeFountain = player.groundSampler;
    player.groundSampler = (x, z, y) =>
      this.fountain.groundLevel(
        x,
        z,
        groundBeforeFountain ? groundBeforeFountain(x, z, y) : terrainHeight(x, z),
      );
    this.fountain.attachPlayer(player);
    this.fountainAxolotl.attachPlayer(player);
    this.keebHouse.attachPlayer(player);
    // Puts her aboard the cat bus, if one is bringing her in.
    this.entrance.attachPlayer(player);
  }

  /**
   * **A second child, put in the park** (`game/session/secondPlayer.ts`): the
   * park's ground under her feet, its put-down rule, her name among its
   * labels, and every building whose doors open for each child
   * ({@link VisitorHost}) told of her, with the `controls` its doors move her
   * by. Rides, stalls and the crowd still serve player one ({@link attachPlayer}).
   */
  attachVisitor(player: Player, controls: SpaceTransitionControls): void {
    this.labels.add(player.label);
    player.putDownSpace = this.putDownSpace;
    player.groundSampler = (x, z, y) => this.fountain.groundLevel(x, z, this.building.walkersGround(x, z, y));
    // Aboard the cat bus with player one, if one is bringing them in.
    this.entrance.arrival?.attachSecond(player);
    for (const host of this.visitorHosts()) host.attachVisitor?.(player, controls);
  }

  /** Every building that could serve a second child: those that do have {@link VisitorHost}'s members. */
  private visitorHosts(): readonly Partial<VisitorHost>[] {
    const hosts: readonly object[] = [this.arcade, this.penguinHouse, this.planetarium, this.library, this.reptileHouse, this.building, this.hotel];
    return hosts;
  }

  /**
   * **Her parade, introduced to the park** — the one call, from `Game` once it
   * has built her line (and from the checks, which build it the same way):
   *
   * - the hotel's seam for a nap, to send each pet to its own bed
   *   (`Hotel.PetParadeLink`), and the castle's for the banquet's pets' table
   *   and the ginormous slide (#449, #468) — one-way, both: the place says
   *   where, the parade walks the animals there and owns their bodies;
   * - the train, which stops for any of them on the line as it does for her
   *   (Jim, 19 Oct 2026) — and whose line her companions, coming back out of
   *   her backpack after a ride, never form up on;
   * - the ferris wheel, whose gondola seats her companion — the front of her
   *   line — in a chair of its own (`CompanionRide`'s `'drawn by the ride'`);
   * - the Skyride, whose car seats her companion behind her — and with none
   *   out, keeps that seat for a child of the crowd to ride with her;
   * - the library's owl, who waits for any of them in her way as she does for
   *   her: never flown into, never landed on (#718);
   * - the arcade's claw machine, whose close-up fades them out with her (#825);
   * - the Reptile House's, of a baby snake just found (#1071);
   * - the Penguin House, whose ice slide they go down by themselves.
   */
  attachParade(parade: Parade): void {
    this.parade = parade;
    this.weatherShow.attachPets(parade.group.children);
    this.footprints.parade = parade;
    this.hotel.petParade = parade;
    this.building.petParade = parade;
    for (const ride of this.thrillRides) ride.attachPets?.(parade);
    this.train.attachParade(parade);
    this.ferrisWheel.attachParade(parade);
    this.coaster.attachParade(parade);
    this.library.attachParade(parade);
    this.balloon?.attachParade(parade);
    this.fireworks?.attachParade(parade);
    this.arcade.attachCompanions(parade.group);
    this.reptileHouse.attachCompanions(parade.group);
    this.penguinHouse.attachParade(parade);
    parade.playInBushes(this.softBushes);
    parade.keepOff((x, y, z, radius) => this.train.onTheLine(x, y, z, radius));
  }

  dispose(): void {
    this.farScenery.dispose();
    this.reptileHouse.dispose();
    this.library.dispose();
    this.arcade.dispose();
    this.planetarium.dispose();
    this.penguinHouse.dispose();
    this.arcadeWildlife.dispose();
    this.fountainAxolotl.dispose();
    this.keebHouse.dispose();
    this.fountain.dispose();
    this.water.dispose();
    this.fairyLights.dispose();
    this.fairyBulbs.dispose();
    this.lampPosts.dispose();
    this.treeLights.dispose();
    this.statueLights.dispose();
    this.bulbLight.dispose();
    this.fireflies.dispose();
    this.snowfall.dispose();
    this.weatherShow.dispose();
    this.packFires.dispose();
    this.footprints.dispose();
    this.snowballs.dispose();
    this.stalls.dispose();
    this.facePaintStall.dispose();
    this.keychainShop.dispose();
    this.chipStall.dispose();
    this.train.dispose();
    this.coaster.dispose();
    this.building.dispose();
    this.railRace.dispose();
    this.ferrisWheel.dispose();
    this.balloon?.dispose();
    this.fireworks?.dispose();
    this.headlights.dispose();
    for (const ride of this.thrillRides) ride.dispose();
    this.flowers.dispose();
    this.dodgems.dispose();
  }
}

/** The kerb ribbon's own material, so the road round the planet is drawn in it. */
function entranceRoadMaterial(entrance: Object3D): Material {
  const kerb = entrance.getObjectByName('entrance-road-kerb');
  if (!(kerb instanceof Mesh) || Array.isArray(kerb.material)) throw new Error('World: the entrance has no kerb ribbon to carry the road on from');
  return kerb.material;
}

/**
 * Every treeline tree as built, each as the sphere round its drawn trunk and
 * canopy in the world: what the far trees must not grow through.
 */
function treelineObstacles(scenery: Object3D): TreeObstacle[] {
  scenery.updateMatrixWorld(true);
  const obstacles: TreeObstacle[] = [];
  const sphere = new Sphere();
  scenery.traverse((object) => {
    if (!(object instanceof Mesh) || object.name !== 'treeline-tree') return;
    if (!object.geometry.boundingSphere) object.geometry.computeBoundingSphere();
    sphere.copy(object.geometry.boundingSphere as Sphere).applyMatrix4(object.matrixWorld);
    obstacles.push({ x: sphere.center.x, y: sphere.center.y, z: sphere.center.z, radius: sphere.radius });
  });
  return obstacles;
}

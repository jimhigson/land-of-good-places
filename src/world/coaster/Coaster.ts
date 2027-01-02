import { trackSolid } from '../rail/trackSolid';
import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
} from 'three';
import { CoasterRoute, checkCoasterClearances } from './route';
import { CHAIN_SPEED, cruiserFreeSpeed } from './cruiserSpeed';
import { buildCruiserStation, type BuiltCruiserStation } from './stationBuild';
import { CRUISER_STATION_PLOT_ID, STATION_PLOT_RADIUS } from './stationPlot';
import type { Claim } from '../../boot/groundClaims';
import { PLAYER_RADIUS } from '../../core/constants';
import { PARK_LAYOUT } from '../parkLayout';
import { StationFrame } from './stationFrame';
import {
  STATION_HEIGHT,
  STATION_PLATFORM_HALF_LENGTH,
  STATION_PLATFORM_INNER_X,
  STATION_PLATFORM_OUTER_X,
} from './cruiserStationDimensions';
import type { PathEdge, PathNode, RouteDefinition } from '../paths';
import {
  SIDE_SIGN,
  STATION_DOOR,
  STATION_ENTRY_SPOT,
  STATION_LAMPS,
  STATION_LIFT,
  STATION_RISER,
  STATION_SIDES,
  STATION_WAY_OUT,
  STATION_FOOT,
  STATION_STAIRS_TOP,
  nearTheGate,
  overThePlatform,
  stationFloorAt,
  stationFromWorld,
  stationToWorld,
  type CruiserStationPose,
  type StationSide,
} from './cruiserStation';
import { pavedWalk, STATION_APPROACH_WIDTH, walkLegs, type WalkPoint } from './stationWalks';
import { BOARD_X, CruiserRiders, HOP_LIFT, HOP_SECONDS } from './cruiserRiders';
import { setCruiserService } from './cruiserService';
import type { NpcCharacter } from '../../entities/npc/NpcCharacter';
import { stationRoute, stationWorld } from './stationWorld';
import type { PlatformWait, PlatformWaitRide } from '../platformWait';
import { PerPlayer, type Actor, type ParkPlayers } from '../players';
import { aboard, lookWith, Riders, type Boarding } from '../rides/aboard';
import { Passenger } from '../rides/passenger';
import { TrainOutsideView } from './outsideView';
import { movesUp } from '../moveUp';
import { pressAction, type InteractZone } from '../interact';
import type { ModelThing } from '../../ui/thingIcon';
import { highlightObject } from '../highlight';
import { CASTLE_WINDOWS, checkCastleWindows, inTheDoorsSwing } from './castleWindows';
import { CART_BODY_LENGTH, CART_ENVELOPE, CART_EYE_HEIGHT, CART_RIDER_DROP, CART_ROW_PITCH, CART_ROWS, CART_SEAT_HEIGHT, cartSeatTop } from './cart';
// A type only: the model itself is a chunk of its own, fetched with the game (`cruiserCarModel.ts`).
import type { CruiserCarPaint } from '../../art/models/cruiserCar';
import { CRUISER_CAR_MODEL } from './cruiserCarModel';
import { KID_HIP_HEIGHT } from '../../art/models/kid';
import {
  drawnOnSphere,
  railFrameAt,
  railTurn,
  sweptRails,
  type RailFrame,
  type RailSampler,
} from '../rail/sweptRail';
import { HallRun, type HallPass, type HallWait, type KnightStop } from './hallRun';
import { decideBuilt } from '../prebuilt/built';
import { RAIL_GAUGE } from './cruiserDimensions';
import type { CruiserPylon } from './pylons';
import { POST_FOOT_RADIUS, POST_TOP_RADIUS } from '../railRace/trestleGeometry';
import type { PlannedCoaster } from './plan';
import { RideCamera } from '../../core/RideCamera';
import { toonMaterial } from '../../art/style/materials';
import { angleDelta, clamp01, damp, lerp, smoothstep } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import { placeOnSphere, terrainHeight } from '../terrain';
import { KID_HEIGHT } from '../../art/models/kidHeight';
import type { Collider, Physics } from '../../physics/Physics';
import type { RideLifts } from '../lift/RideLifts';
import type { RideLift } from '../lift/RideLift';
import { RIDE_LIFT_HALF_DEPTH } from '../lift/rideLiftDimensions';
import type { FrameContext, GameSystem } from '../../core/types';
import type { CompanionSeat, Player, RideHolder } from '../../entities/Player';

/**
 * **Where her companion rides**, in the cart's frame: on the back row's
 * cushion ({@link CART_ROWS}), behind her, its feet on the seat as the train's
 * and the Rail Race's companions sit. Before the car had seats it stood on the
 * floor of a solid box, 0.7 m behind her, buried to the ears; now it is a row
 * {@link CART_ROW_PITCH} behind.
 */
const COMPANION_SEAT = { y: cartSeatTop(KID_HIP_HEIGHT), z: CART_ROWS.back } as const;
const COMPANION_AT = /* @__PURE__ */ new Vector3();
import type { ParkTrain } from '../train';

/**
 * The rollercoaster — the **Sky Cruiser** (Decision 4 C4/C5).
 *
 * A serene, passive ride on a track the solver grew (`coaster/route.ts`),
 * ridden in first person through the same shared {@link RideCamera} as the
 * ferris wheel and the train — with the coaster's one difference, a ±120° yaw
 * limit, so a child looks *along* the ride the way the real thing insists you
 * do.
 *
 * It used to be two rides in one class: passing `race: true` turned it into the
 * Rail Race, with barriers, a rival and a countdown bolted on. That ended on
 * 31 July 2026, when the family asked for the Rail Race to become a side-on
 * four-lane race round the park's perimeter — a different track, a different
 * camera and a different game, which now lives in `world/railRace/`. What is
 * left here is the ride this class was always actually good at.
 *
 * The cart is honest, gentle physics: a chain lift to the first crest, then
 * energy trade the rest of the way round, braked into the station. You
 * cannot fall out, fall off, or lose — this is still Land of Good Places.
 */

/**
 * Rail centre-to-centre, re-exported from its owner (`cruiserDimensions.ts`) so
 * `scripts/check-tie-frame.mts` keeps finding it where it always did.
 */
export { RAIL_GAUGE };
/**
 * Metres between sleepers.
 *
 * Jim, 5 August 2026: "the sky ride and race should have cross-bars like
 * railway sleepers between the tracks at about 1m intervals". It was 1.4.
 *
 * Costed before changing it: a 217 m loop at 1 m is 217 ties against 155, so
 * +62 boxes and +744 triangles on a scene that already draws 2.37 M. It is one
 * `InstancedMesh` either way, so the draw call count does not move at all.
 */
export const TIE_STEP = 1;
/** A sleeper: how long across the track, how thick, and how far its middle is under the rails', metres; and a rail's radius. */
const TIE_LENGTH = 1.5;
const TIE_THICK = 0.08;
const TIE_UNDER = 0.12;
const RAIL_RADIUS = 0.075;
/** Metres of track beyond the castle's walls that go with the stretch inside: room to fly in at a window from. */
export const WINDOW_ROOM = 5;
/** The Skyride's track in the physics world. */
export const SKYRIDE_TRACK_SOLID = 'sky cruiser track';

const STATION_SPEED = 2.6;
/** How far before the station a car starts to brake for it, metres. */
const BRAKES_FROM = 24;
/**
 * **Each car's colours, and so how many cars run on the loop at once** — one
 * list, so a car more or fewer, or a different colour, is one edit.
 *
 * Jim, 17 Dec 2026: *"seems like we could have 3 or 4 cars on the sky ride at
 * once, let's try 4 first"*, and *"change the colours of the cars to be
 * different - pink, yellow, green, and red"*. Each paints over the drawn car
 * (`createCruiserCar`: pink tub, lemon trim, mint seats) only what it must.
 * The yellow car's trim is sky, as lemon on lemon is no trim at all; the green
 * car's seats are pink, as mint on green barely shows (CIELAB ΔE 32, against
 * the pink car's 87). The green is the park's deep leaf green, not grass
 * green, so the car does not sink into the lawn it flies over (ΔE 24 to the
 * grass, where `leafMid` is 11).
 */
const CAR_PAINT: readonly CruiserCarPaint[] = [
  { tub: PALETTE.markerPink },
  { tub: PALETTE.markerLemon, trim: PALETTE.markerSky },
  { tub: PALETTE.leafDeep, seats: PALETTE.markerPink },
];

/**
 * **The Skyride's chip is a picture of its car** (`ui/thingIcon.ts`): the
 * first car's paint, from the very model every car on the line is built from.
 */
const SKYRIDE_CAR_THING: ModelThing = {
  kind: 'model',
  id: 'ride:skyride:car',
  build: () => {
    const model = CRUISER_CAR_MODEL.loaded;
    return model ? { root: model.createCruiserCar(CAR_PAINT[0]), height: 1 } : null;
  },
};
/**
 * **How many cars run on the loop at once**: one per colour in
 * {@link CAR_PAINT}. They run in block sections, as a real coaster's do: one
 * stands in the station, the others go round spaced apart, and a car coming
 * home queues just short of the station until it is clear.
 *
 * Three, as the castle's hall takes one at a time for as long as its pauses
 * last: a fourth carries no more children, and stands half a minute of every lap.
 */
export const CAR_COUNT = CAR_PAINT.length;
/**
 * A car's seats, along it: the rows the Sculta car's cushions are built under
 * ({@link CART_ROWS}) — hers at the front, and behind it her companion's, or,
 * in a car she is not in, a second child's.
 */
const SEAT_Z = [CART_ROWS.front, CART_ROWS.back] as const;
/**
 * **Cars to a train.** Jim, 19 Dec 2026: *"make the sky ride multi-car
 * trains, using the same car model … and fill up with waiting children."*
 * Then, the same day, *"make the cars bigger so two NPCs don't overlap"*: the
 * car grew to seat its rows {@link CART_ROW_PITCH} apart, and three of them
 * would no longer stand along the deck, so a train is two (his choice of the
 * two ways it could go). Each train is {@link TRAIN_CARS} of the one car
 * model, coupled {@link COUPLING} apart, one colour to a train
 * ({@link CAR_PAINT}). Its seats are numbered front to back, two to a car:
 * hers the front car's front row, her companion's the row behind her.
 */
const TRAIN_CARS = 2;
/** Seats in a train: two rows in each car. */
const TRAIN_SEATS = TRAIN_CARS * SEAT_Z.length;
/**
 * Along the track from one car's middle to the next one's behind it, metres:
 * the next car's front row a whole {@link CART_ROW_PITCH} behind this car's
 * back row, so the two children either side of the coupling clear each other
 * as the two in one car do — every seat of the train the same pitch apart.
 * It leaves 0.35 m between the cars' bodies.
 */
const COUPLING = CART_ROWS.front - CART_ROWS.back + CART_ROW_PITCH;
/**
 * How far ahead of the middle of the deck the front car stops, metres, so the
 * train's seats stand centred along the 6 m platform (±2.78 m), every one of
 * them beside it to step in and out from. The train is longer than the
 * platform (7.05 m to 6 m): the front car's nose and the back car's tail stand
 * a little past its ends, over track that is clear of the station.
 */
const LEAD_AHEAD = ((TRAIN_CARS - 1) * COUPLING - CART_ROWS.front - CART_ROWS.back) / 2;
/**
 * Each seat of a train, along it from the front car's middle, metres, on
 * straight track, front to back: the one owner `scripts/measure-rider-depth.mts`
 * asks how far apart the riders sit.
 */
export const TRAIN_SEAT_ALONG: readonly number[] = Array.from(
  { length: TRAIN_SEATS },
  (_, seat) => -Math.floor(seat / SEAT_Z.length) * COUPLING + SEAT_Z[seat % SEAT_Z.length]!,
);
/** Front car to front car, the nearest one train comes to the train ahead of it, metres: a train's length and a gap a child can see between them. */
const CAR_SPACING = (TRAIN_CARS - 1) * COUPLING + CART_BODY_LENGTH + 2.3;
/** How hard a car slows for the one ahead of it — a queue at the station — m/s². */
const CAR_BRAKING = 6;
/**
 * How far ahead along the track the car in front must be before the station's
 * car may set off, metres — the station's block. Every car then runs the same
 * profile (its speed is a function of where it is), so the gap it leaves with
 * is the gap it keeps all the way round.
 */
const DISPATCH_GAP = 25;
/**
 * …and when it goes to let one behind it in (`moveUp.ts`): 4.4 s ahead, which
 * at the slowest any car goes ({@link STATION_SPEED}) is still 11.5 m,
 * further than two trains ever come together ({@link CAR_SPACING}).
 */
const MOVE_UP_GAP = 15;
/**
 * How long the children who came round in a car may take to start getting out
 * of it, seconds, with another waiting behind. Whoever has found no room on the
 * platform by then stays in for another go.
 */
const OUT_PATIENCE = 3;
/** How far short of the castle `/skyride-castle` puts her, metres: some seven seconds. */
const CASTLE_LINK_LEAD = 34;
/** How far short of the queue at the station `/skyride-queue` puts her, metres. */
const QUEUE_LINK_LEAD = 45;
/**
 * How long a car stands in the station, seconds, before it goes without
 * whoever is still on the way to it: everyone out, and the children on the
 * deck in. Jim, 17 Dec 2026: *"npcs or the player get the next car"*.
 */
const STATION_DWELL = 5;
/** …and how long a child walking from the deck to a seat she was given may keep it waiting, seconds. */
const BOARD_TIMEOUT = 9;
/**
 * How far below the deck's top her feet may be and still count as on it,
 * metres — she is on the deck or a riser below it, never on the ground under
 * it (2.7 m down), where she must not be put in a car.
 */
const ON_THE_DECK_BELOW = 0.4;
/**
 * From the entry platform's middle to anywhere on it, and a little, metres:
 * where the car offered to her is selected by being near it
 * (`Coaster.interactZones`). Half the platform's diagonal is 3.97 m.
 */
const OFFER_REACH = 4.2;
/**
 * **Getting in and out, seen** — Jim, 19 Dec 2026: *"zoom into the player when
 * getting on to smoothly show them getting on the ride and them transition via
 * camera movement to first person. When getting off, the camera zooms in on
 * the player again and they auto-walk off the stairs to the bottom"*.
 *
 * Getting in, she walks from where she chose the car to the deck's edge beside
 * her seat at this pace, metres a second — her own walk, not the crowd's
 * dawdle — and hops in as the crowd's children do (`cruiserRiders.ts`'s hop).
 */
const STEP_TO_THE_CAR_SPEED = 3.2;
/** …taking at most this long over it, seconds, however far along the deck she chose the car from. */
const STEP_TO_THE_CAR_LONGEST = 1;
/**
 * **How long the view takes from close on her, sat in, into her eyes**,
 * seconds (`Game`'s glide) — and so how long her car waits for it after she
 * is in. Part of the getting-in, so its one owner is here with the rest.
 */
export const INTO_HER_EYES_SECONDS = 0.9;
/** Home, how long she sits on while the view draws back out of her eyes, seconds, before she hops out. */
const SIT_ON_SECONDS = 0.3;
/** Getting out, how far onto the exit platform from its edge she lands, metres: her body clear of its track-side rail (`STATION_DOOR`'s note). */
const LAND_IN_FROM_THE_EDGE = 0.85;

/** With her head turned this far by herself, radians, she is looking at something else, and is left to. */
const HER_OWN_LOOK = [0.12, 0.35] as const;
/** How long her train waits in the station for the other child, stood on the entry platform, to get in behind her, seconds. */
const FRIEND_WAIT = 12;
/** How near the car a tap must land to pick it, metres — about its length. */
const OFFER_PICK_RADIUS = 2.4;
/**
 * Who is in a seat. `'claimed'`: a child on the deck was given it and is on
 * her way to it; `'aboard'`: she is in it; `'off'`: the car has come home and
 * she is climbing out. `'her'` and `'companion'` are the player and the
 * companion who rides behind her.
 */
export type Seat = 'empty' | 'her' | 'companion' | 'claimed' | 'aboard' | 'off';
/**
 * One train on the loop ({@link TRAIN_CARS} cars, coupled): its models
 * (`buildCar`), where its front car is, and who is in each seat.
 */
export interface Car {
  readonly index: number;
  /** The front car — hers, with the seat mount and the eye on it. The first of {@link bodies}. */
  readonly body: Group;
  /** Every car of the train, front to back, each placed on the rails where it is ({@link COUPLING} apart). */
  readonly bodies: readonly Group[];
  /** Each car's yaw, as `yaw` is the front one's. */
  readonly yaws: number[];
  /** The whole train, to outline in the rainbow when it is offered to her. */
  readonly train: Group;
  /** The seat: +Z along the direction of travel, like every model in the park. */
  readonly mount: Group;
  /** The eye, turned to face the camera's convention — see `buildCar`. */
  readonly eye: Group;
  distance: number;
  speed: number;
  phase: 'station' | 'chain' | 'coasting' | 'braking';
  yaw: number;
  /** Its way to where it waits its turn for the castle, while it does. */
  wait: HallWait | null;
  /** Its way through the castle, while it is on it. */
  hall: HallPass | null;
  /** Seconds this visit to the station has lasted. */
  dwell: number;
  /** Seconds it has stood still behind the car ahead, short of the station. */
  held: number;
  readonly seats: Seat[];
  /** When each seat was claimed (`dwell`), for {@link BOARD_TIMEOUT}. */
  readonly claimedAt: number[];
}
/**
 * **Her getting into her car, or out of it**, carried by the ride: `'in'`,
 * from where she chose it, a walk to the edge beside her seat (`walk`
 * seconds) and a hop in; `'out'`, home, a moment sat on and a hop out onto
 * the exit platform. `from`, `edge` and `to` are her feet at each.
 */
interface HerMove {
  readonly kind: 'in' | 'out';
  readonly car: Car;
  t: number;
  walk: number;
  readonly from: Vector3;
  readonly edge: Vector3;
  readonly to: Vector3;
}

/**
 * **How far through getting in she is, for the camera** (`Game`): `climb`, her
 * walk to the car and hop in (0 to 1) — the park camera comes in close on her
 * over it — and `intoEyes`, after it, the view's move into her eyes.
 */
export interface BoardingShot {
  climb: number;
  intoEyes: number;
}

// The eye within the seat. Written as the difference so that the two numbers
// `cart.ts` publishes — where the seat is and where the eye ends up — cannot
// disagree with where this actually puts the camera.
const EYE = { x: 0, y: CART_EYE_HEIGHT - CART_SEAT_HEIGHT, z: 0 };

/** Somewhere for `placeOnSphere`'s rotation to go when only its point is wanted. */
const DISCARDED_SPIN = /* @__PURE__ */ new Quaternion();
const DRAWN_ALONG = /* @__PURE__ */ new Vector3();

/** Scratch for the cart's own up, used to seat the rider down into the tub. */
const SEAT_DROP = /* @__PURE__ */ new Vector3();

export interface CoasterOptions {
  /**
   * The solved plan (`coaster/plan.ts`) — route, station stall and exit
   * point, all decided before any scene object exists. `Coaster` builds what
   * was planned; it no longer solves its own route.
   */
  readonly plan: PlannedCoaster;
  /**
   * 'firstPerson': the eye in her head, model hidden (the Sky Cruiser).
   * 'chase': the camera just behind and above her head, model visible.
   *   Nothing uses it since the Rail Race moved out; kept because it is three
   *   lines and the next ride that wants a chase view should not re-derive it.
   */
  readonly camera: 'firstPerson' | 'chase';
  /**
   * Fells every tree standing in a disc at (x, z, radius) and reports how
   * many it actually felled — `Scenery.clearTreesNear`, threaded through
   * rather than reaching for `Scenery` directly, so this file only ever
   * touches the collision world and the trees through the one door the park
   * already keeps for it. See `pylons.ts`'s search for why it needs one.
   */
  readonly clearTreesNear: (x: number, z: number, radius: number) => number;
  /** Where the station's lifts are kept (`World.rideLifts`): one beside each platform's stairs. */
  readonly lifts: RideLifts;
}

export class Coaster implements GameSystem {
  readonly name: string;
  /** True when the camera style leaves her model on screen. */
  readonly playerStaysVisible: boolean;
  readonly group = new Group();
  readonly route: CoasterRoute;
  /** The route as drawn — what the rails are swept through and the cart sits on. */
  private readonly drawn: RailSampler;
  /** The solid of the track's stretch through the castle, and up to both its windows. */
  trackInCastle: Collider | null = null;

  rideView: RideCamera | null = null;
  /** Radians to the right her seat turns her view, whatever she does with it herself: for the knight who is waving at her ({@link HallRun.turn}). */
  private glance = 0;
  /**
   * She is in a car (`true`, as she starts to get in), or out of it: `home`
   * when the car brought her back and she is getting out at the station, seen
   * close (`Game` glides the view out of her eyes); not when she is let go.
   */
  onRideChange: ((riding: boolean, home: boolean) => void) | null = null;
  /**
   * **Out of her car, home, and on her feet on the exit platform**: `Game`
   * walks her `way` — through the gate and down the stairs to the ground at
   * their foot — and then gives her the controls. `null` when she was let go
   * there instead.
   */
  onOut: ((way: readonly Vector3[] | null) => void) | null = null;
  /** Her getting in or out, while she is ({@link HerMove}). */
  private move: HerMove | null = null;
  private readonly moveFrom = new Vector3();
  private readonly moveEdge = new Vector3();
  private readonly moveTo = new Vector3();
  private readonly wayOut = STATION_WAY_OUT.map(() => new Vector3());
  private readonly boardingNow: BoardingShot = { climb: 0, intoEyes: 0 };
  /** The cars on the loop ({@link CAR_COUNT}), all built by `buildCar`. */
  private readonly cars: Car[] = [];
  /** The car she is in, or null. */
  private herCar: Car | null = null;
  /**
   * Her "Waiting for the next car…" on the entry platform. Given by `World`,
   * which owns the camera and the labels; `null` with no station.
   */
  platformWait: PlatformWait | null = null;
  /**
   * What the Sky Cruiser answers {@link platformWait} each frame: waiting, on
   * the deck while no car stands there for her. It never boards her itself —
   * Jim, 18 Dec 2026, of the ride taking her on its own: *"we actually want a
   * voluntary action to use the car after all"* — so once a car is there to
   * choose ({@link interactZones}) she is no longer waiting, and the bubble
   * gives way to the chip.
   */
  private readonly platformRide: PlatformWaitRide = {
    onPlatform: (player) => this.herOnPlatform('entry', player) && !this.offeredCar(player) && !this.mayJoin(player),
    tryBoard: () => false,
  };
  /**
   * She asked for the ride from off the deck — the `/sky-cruiser` deep link,
   * `check:exits` ({@link requestBoard}) — and no car could take her then: the
   * next car in is hers, for as long as she stays on the entry platform.
   */
  private boardWhenIn = false;
  /** Who asked, for {@link boardWhenIn} and while {@link requestBoard} stands her on the platform. */
  private asking: Actor | null = null;
  /** `/skyride-castle`, `/skyride-queue`: where her car is put once it leaves the station. A developer's links only. */
  private putNext: 'castle' | 'queue' | null = null;
  /** Scratch for {@link interactZones}. */
  private readonly offerAt = new Vector3();
  private readonly offerReach = new Vector3();
  private readonly offerStand = new Vector3();
  /** The crowd's children on the ride, from the foot of its stairs back to it — null with no station. */
  private riders: CruiserRiders | null = null;
  /**
   * Her line, to ask whether a pet of hers will ride in the seat behind her
   * (`Parade.frontOfLine`) — given by `World.attachParade`. Null headless,
   * where nobody walks behind her.
   */
  private parade: { frontOfLine(): unknown } | null = null;
  /** Where the ride's eye sits in a seat, for moving it to whichever car she boards. */
  private eyeOffset: { readonly x: number; readonly y: number; readonly z: number } = EYE;
  /** Kept so `buildTrack`'s pylon search can ask each real, already-built
   * bridge's own footprint — see that method's own note. */
  private readonly train: ParkTrain;
  private riding = false;
  private readonly point = new Vector3();
  private readonly tangent = new Vector3();
  private crestDistance = 0;
  /**
   * Seconds between one car setting off and the next — a lap, stood in the
   * station once, shared among the {@link CAR_COUNT} cars — so they go round
   * evenly spaced rather than in a bunch with a long empty gap behind it.
   */
  private headway = 0;
  /** How it goes through the castle; null on a loop that misses it. */
  private hall: HallRun | null = null;
  /** Seconds since a car last left the station. */
  private sinceDispatch = Infinity;
  /** How long the car in the station has been offered to her, seconds, or null while it is not. */
  private offeredFor: number | null = null;
  /**
   * Where the cart stops: under the middle of the station's deck
   * ({@link CruiserStationPose.at}) — the loop's own station metre where a park
   * has no station.
   */
  private stopDistance: number;
  /** Where the station stands, or null on a park decided before it existed. */
  readonly stationPose: CruiserStationPose | null;
  /** The station as drawn — where a point of its flat placement stands — or null with no station. */
  private stationFrame: StationFrame | null = null;
  /** The station as built — its gate — or null with no station. */
  private station: BuiltCruiserStation | null = null;
  /** Each platform's lift, with the station (`lift/RideLift.ts`). */
  readonly lifts: Partial<Record<StationSide, RideLift>> = {};
  /**
   * She is leaving the ride: on the exit platform, or just through its gate.
   * The one-way gate opens for her only then (Jim, 17 Dec 2026: *"the exit
   * should have a one-way gate that only opens when leaving the ride"*).
   */
  private herLeaving = false;
  /** The same for a child after the first: each is let out by the gate for herself. */
  private readonly othersLeaving = new PerPlayer(() => ({ leaving: false }));
  /** Who is playing: either child may ride, one at a time (first come, first served: a train has one seat for a child). */
  private readonly who = new Riders();
  /** The child it has: riding, or getting out. Null while it is free. */
  private rider: Actor | null = null;
  /** What her screen is told while she rides (`rides/aboard.ts`). */
  private boarding: Boarding | null = null;
  /** A child after the first's own view from the seat, made the first time she rides. */
  private readonly otherViews = new PerPlayer(() => this.makeView());

  /**
   * **The other child, in the seat behind her** (two playing): both in one
   * train is one picture of both from outside. With two playing that seat is
   * always the other child's, and each one's pets ride in her backpack.
   */
  private friend: Passenger | null = null;
  /** The train {@link friend} is in: hers still if the first child gets off and she rides on. */
  private friendsCar: Car | null = null;
  /** The one picture of both, fixed to their train. Made the first time two are in one. */
  private outside: TrainOutsideView | null = null;

  /** The child it has, or the one asking, or else player one. */
  private get player(): Player | null {
    return (this.rider ?? this.asking ?? this.who.first)?.player ?? null;
  }

  /** The view from the seat of the child it has. */
  private get viewNow(): RideCamera | null {
    const { rider } = this;
    return !rider || rider.index === 0 ? this.rideView : this.otherViews.of(rider);
  }
  /** Scratch for her own flat-frame point, and for the deck's drawn spots. */
  private readonly flatAt = new Vector3();
  private readonly doorAt = new Vector3();

  private readonly options: CoasterOptions;

  constructor(physics: Physics, train: ParkTrain, options: CoasterOptions) {
    this.options = options;
    this.train = train;
    this.name = options.plan.name;
    this.playerStaysVisible = options.camera === 'chase';
    this.group.name = options.plan.name;
    // Solved already, at module load (`coaster/plan.ts`) — built here, not
    // re-solved. Mirrors `ParkTrain` taking `TRAIN_PLAN.route` as given.
    this.route = options.plan.route;
    this.drawn = drawnOnSphere(this.route);
    this.stopDistance = this.route.stationDistance;

    // Boot assert, in the claim-versus-fact tradition: report loudly and
    // refuse to pretend, never quietly adjust.
    const complaints = checkCoasterClearances(this.route, (x, z) => {
      const d = train.route.distanceNear(x, z);
      const p = train.route.pointAt(d, new Vector3());
      return { y: p.y, distance: Math.hypot(p.x - x, p.z - z) };
    });
    for (const complaint of complaints) console.warn(`${options.plan.name}: ${complaint}`);
    for (const complaint of checkCastleWindows(this.route, CASTLE_WINDOWS)) {
      console.warn(`${options.plan.name}: ${complaint}`);
    }

    // The station first, so a pylon searched after it keeps off its steps.
    // Read from the park file; searched only in build tooling
    // (`procgen/world/coaster/station.ts`). A park decided before the station
    // existed has none, and the cart stops where its loop always did.
    this.stationPose = decideBuilt(
      'cruiserStation',
      (solver) => {
        // The ground the layout kept for it, on a park laid out since it had one.
        const plot = PARK_LAYOUT.entries.get(CRUISER_STATION_PLOT_ID);
        return solver.cruiserStation(
          stationRoute(this.route),
          // Where the path that brings her here ends: she walks from there to the stairs.
          { x: options.plan.exitX, z: options.plan.exitZ },
          CART_ENVELOPE.halfWidth,
          stationWorld(physics, train.bridges),
          plot ? { x: plot.x, z: plot.z } : undefined,
        );
      },
      { value: null },
    );
    if (this.stationPose) {
      this.stopDistance = this.stationPose.at;
      this.stationFrame = new StationFrame(this.stationPose.x, this.stationBase(), this.stationPose.z);
      this.station = buildCruiserStation(physics, this.route, this.stationPose);
      this.group.add(this.station.root);
      // A lift off each platform's far end, for anyone the stairs are not the
      // way up for (Jim, 19 Dec 2026) — built with the station, so a pylon
      // searched after it keeps off the shaft too.
      for (const side of STATION_SIDES) {
        this.lifts[side] = physics.ownedBy('sky cruiser', () => options.lifts.build(physics, this.liftSite(side)));
      }
      // The crowd's riders, up its stairs and back down them (Jim, 17 Dec 2026).
      this.riders = new CruiserRiders({
        floorAt: (x, z, into) => this.stationFloor(x, z, into),
        toStation: (world) => this.toStation(world),
        stationCar: () => this.stationCar(),
        seatAt: (car, seat, into) => this.seatAt(car, seat, into),
        mayClaim: (car, seat) => this.mayClaim(car, seat),
        herFeet: () => (this.player && !this.player.riding ? this.player.position : null),
        seatTurn: (car, seat, into) => this.seatTurn(car, seat, into),
        lift: (side) => this.lifts[side] ?? null,
      });
      setCruiserService(this.riders);
    }

    this.buildTrack(physics);

    // Find the highest crest's distance, for the chain phase.
    //
    // **Highest above the ground, not highest `y`** — same fault as the energy
    // drop in `update`, and worse in its way. A bare `y` over a loop that spans
    // 100 m of park finds the point where the sphere's *cap* is highest, which
    // is simply whichever part of the circuit passes nearest the park's origin.
    // The chain then hauls the cart to there and lets go, rather than letting go
    // at the top of the lift hill.
    let bestClearance = -Infinity;
    for (let d = 0; d < this.route.length; d += 1) {
      const clearance = this.route.clearanceAt(d);
      if (clearance > bestClearance) {
        bestClearance = clearance;
        this.crestDistance = d;
      }
    }

    this.hall = HallRun.of(this.route, {
      ownSpeed: (distance) => this.ownSpeedAt(distance),
      eyeAhead: CART_ROWS.front,
      spacing: CAR_SPACING,
      station: this.stopDistance,
      slows: BRAKES_FROM,
    });
    // No sooner than the castle takes them, one at a time: else they would wait outside it on every lap.
    this.headway = Math.max(this.lapSeconds() / CAR_COUNT, (this.hall?.block ?? 0) + 1);

    // --- the cars --------------------------------------------------------
    // All queued at the station to begin with, the first in it: they set off
    // one by one as the block ahead of each clears, and spread round the loop.
    for (let index = 0; index < CAR_COUNT; index += 1) {
      const car = this.buildCar(index);
      car.distance = this.route.wrap(this.trainStop() - index * CAR_SPACING);
      car.phase = index === 0 ? 'station' : 'braking';
      this.cars.push(car);
      this.placeCar(car);
    }
  }

  /** How far along the route the middle of every car of every train is, metres. */
  carsAlong(): readonly number[] {
    this.along.length = 0;
    for (const car of this.cars) for (let k = 0; k < car.bodies.length; k += 1) this.along.push(this.route.wrap(car.distance - k * COUPLING));
    return this.along;
  }
  private readonly along: number[] = [];

  /** Where a train pauses in the castle: a stop for each knight, in their order. */
  get knightStops(): readonly KnightStop[] {
    return this.hall?.stops ?? [];
  }

  /** How far along the route the front car of each train is, or of hers alone while she is on it. */
  fronts(): readonly number[] {
    this.atFront.length = 0;
    if (this.riding && this.herCar) this.atFront.push(this.herCar.distance);
    else for (const { distance } of this.cars) this.atFront.push(distance);
    return this.atFront;
  }
  private readonly atFront: number[] = [];

  /** Every car of every train, as drawn. */
  trainCars(): Group[] {
    return this.cars.flatMap((car) => [...car.bodies]);
  }

  /**
   * **One car, as drawn** — the one place a car is built, so a new model (the
   * Sculta car, #938) is swapped in here for every car at once. Named so an
   * instrument can find the thing that actually gets drawn, rather than
   * re-deriving where it thinks the cart ought to be — the difference
   * `check:swept-bus` was written to make, after a check measured trestle
   * *feet* and reported a confident, wrong zero.
   */
  private buildCar(index: number): Car {
    const body = new Group();
    // The car itself is modelled in Sculta (`art/models/cruiserCar.ts`): its
    // seats are built under `CART_ROWS`, so the riders hung off `mount` (hers)
    // and `seatAt` (a second child's) sit on them.
    const carModel = CRUISER_CAR_MODEL.loaded;
    if (!carModel) {
      throw new Error(
        `Coaster: ${CRUISER_CAR_MODEL.name} has not loaded — main.ts's loadGame() fetches it with the game, ` +
          'and a Node build provides it (scripts/lib/eagerInteriors.mts)',
      );
    }
    const paint = CAR_PAINT[index % CAR_PAINT.length];
    body.add(carModel.createCruiserCar(paint));
    const train = new Group();
    const bodies: Group[] = [body];
    for (let k = 1; k < TRAIN_CARS; k += 1) {
      const coupled = new Group();
      coupled.add(carModel.createCruiserCar(paint));
      coupled.name = `${this.options.plan.name}-cart-${index}-${k}`;
      bodies.push(coupled);
    }
    const mount = new Group();
    mount.position.set(0, CART_SEAT_HEIGHT, CART_ROWS.front);
    body.add(mount);
    // The eye's own mount, turned half a turn — and the reason the ride used
    // to look backwards (family report, 28 July). Everything modelled in this
    // park faces **+Z** and `placeCar` points a car's +Z along the direction of
    // travel, but a three.js `PerspectiveCamera` looks down its own local
    // **−Z**: bolt an unrotated camera into the seat and it faces the way you
    // have just come (measured at `dot(cameraForward, travel) = -1.000`). The
    // flip belongs here, not in `core/RideCamera.ts` (parity-gated by
    // `check:ride-camera`) nor on the seat itself, whose meaning every rider's
    // pose hangs off — so camera offsets are written in camera terms: +Z is
    // behind the car.
    const eye = new Group();
    eye.rotation.y = Math.PI;
    mount.add(eye);
    body.name = index === 0 ? `${this.options.plan.name}-cart` : `${this.options.plan.name}-cart-${index}`;
    for (const car of bodies) train.add(car);
    this.group.add(train);
    return {
      index,
      body,
      bodies,
      yaws: bodies.map(() => 0),
      train,
      mount,
      eye,
      distance: this.trainStop(),
      speed: 0,
      wait: null,
      hall: null,
      phase: 'station',
      yaw: 0,
      dwell: 0,
      held: 0,
      seats: Array.from({ length: TRAIN_SEATS }, (): Seat => 'empty'),
      claimedAt: Array.from({ length: TRAIN_SEATS }, () => 0),
    };
  }

  /** Lazily, as the train does: the headless park has no player and no DOM. */
  attachPlayer(player: Player): void {
    this.who.attachFirst(player);
    this.rideView = this.makeView();
  }

  /** The park's list of players, once: whoever asks is the one who rides. */
  attachPlayers(players: ParkPlayers): void {
    this.who.attach(players);
  }

  /** A child's view from the seat, mounted in the first train until she boards one. */
  private makeView(): RideCamera {
    let view: RideCamera;
    if (this.options.camera === 'firstPerson') {
      // **First person, so the view is unbounded and the phone can drive it.**
      // Jim's rule, 3 August 2026: tilt-to-look belongs to first-person rides
      // and to nothing else, and a first-person ride does not fence off part of
      // its own sky. It used to stop at ±2.1 rad, which is most of the way
      // round and therefore reads as a fault rather than as a limit.
      view = new RideCamera({ startPitch: -0.06 });
      this.eyeOffset = EYE;
    } else {
      // The chase view: the same shared camera, mounted behind and above the
      // seat, looking along the track with only a little look-around — the
      // point of this view is watching her duck, not steering the eye.
      //
      // `z` is **positive** because a car's eye faces the camera's way round:
      // +Z here is behind the cart, which is where a chase camera goes.
      // **Not first person, so no tilt-to-look at all.** This is the chase
      // camera: it looks at the child from behind rather than out of her own
      // eyes, so turning the phone should move nothing — a third-person view
      // that swings with the handset is a camera that has come loose. Its yaw
      // stays clamped for the same reason: the ride is ahead of you.
      view = new RideCamera({
        yawLimit: 0.55,
        startPitch: -0.14,
        fov: 60,
        sensorLook: false,
      });
      this.eyeOffset = { x: 0, y: 2.1, z: 3.4 };
    }
    view.mountOn(this.cars[0]!.eye, this.eyeOffset);
    return view;
  }

  /**
   * Her line, for the seat behind her: a pet of hers rides in it, and with
   * none out the seat is the crowd's to fill ({@link seatHer}). Given by
   * `World.attachParade`.
   */
  attachParade(parade: { frontOfLine(): unknown }): void {
    this.parade = parade;
  }

  /** Will a pet of hers ride in the seat behind her — is anyone at the front of her line? */
  private petRides(): boolean {
    const { rider } = this;
    // Player one's line is the one `attachParade` gave; another child's is her own.
    const parade = !rider || rider.index === 0 ? this.parade : rider.parade;
    return (parade?.frontOfLine() ?? null) !== null;
  }

  /** Whoever rides the coaster is held by this — and let go by arriving back now. */
  private get holder(): RideHolder {
    return this.who.shared ? this.withFriend : this.withPet;
  }

  /** With two playing the seat behind her is the other child's: her pets ride in her backpack. */
  private readonly withFriend: RideHolder = { holding: 'the coaster', letGo: () => this.letHerOff(), companion: 'in her backpack' };

  private readonly withPet: RideHolder = {
    holding: 'the coaster',
    letGo: () => this.letHerOff(),
    // Her companion rides on the back seat behind her
    // ({@link COMPANION_SEAT}) — inside the cart, so inside the swept envelope
    // the track's clearances are proved against (`CART_ENVELOPE`): she fills
    // its width, and nothing may ride outside it.
    companion: { beside: (seat) => this.companionSeat(seat) },
  };

  /** Her companion's place on the back seat this frame ({@link COMPANION_SEAT}), turned as the cart is. */
  private companionSeat(seat: CompanionSeat): boolean {
    const car = this.herCar;
    if (!this.riding || !car) return false;
    car.body.updateMatrixWorld();
    car.body.localToWorld(COMPANION_AT.set(0, COMPANION_SEAT.y, COMPANION_SEAT.z));
    seat.x = COMPANION_AT.x;
    seat.y = COMPANION_AT.y;
    seat.z = COMPANION_AT.z;
    seat.facing = car.yaw;
    seat.turn.copy(car.body.quaternion);
    return true;
  }

  /**
   * **Her walks on the ground between the end of the path and the stairs** —
   * to the foot of the entry stairs, and back from the foot of the exit stairs
   * — as legs, flat (x, z). Decided with the station (`stationWalks.ts`) and
   * paved (`pathGraph.ts`'s `layStationApproaches`). On a park decided before
   * the station had two staircases, the straight walk to its foot. Empty with
   * no station.
   */
  walkLegs(): readonly (readonly [WalkPoint, WalkPoint])[] {
    const pose = this.stationPose;
    if (!pose) return [];
    if (pose.walks) return walkLegs(pose.walks);
    const foot = stationToWorld(pose, STATION_FOOT.x, STATION_FOOT.z, { x: 0, z: 0 });
    return [[[this.options.plan.exitX, this.options.plan.exitZ], [foot.x, foot.z]]];
  }

  /**
   * **Her walks, as paving** — Jim, 17 Dec 2026: *"the sky ride also needs a
   * path right up to its entrance and exit"*. Each staircase's foot becomes a
   * place the network goes to (an `exit` node: she arrives there, and leaves
   * from there), joined to the end of the ride's own spur by its walk, paved
   * the flight's width so it meets the whole bottom step. The last stretch,
   * from the foot onto the step, is where the station draws it — it leans with
   * the planet (`StationFrame`) — so the paving meets the drawn riser. Laid by
   * `World` (`pathGraph.ts`'s `layStationApproaches`); empty with no station,
   * or on a park decided before the station had two staircases.
   */
  stationApproaches(): { readonly nodes: PathNode[]; readonly edges: PathEdge[] } {
    const pose = this.stationPose;
    const frame = this.stationFrame;
    if (!pose || !frame || !pose.walks) return { nodes: [], edges: [] };
    const name = this.options.plan.name;
    // Foot and riser are the station's; the rest is the park's flat ground.
    const ground = { frame, base: this.stationBase(), groundAt: terrainHeight };
    const entry = pavedWalk(pose.walks.entry, 'entry', ground).map((point) => [point[0], point[1]] as [number, number]);
    const exit = pavedWalk(pose.walks.exit, 'exit', ground).map((point) => [point[0], point[1]] as [number, number]);
    const entryFoot = entry[entry.length - 2]!;
    const exitFoot = exit[1]!;
    const spur = `exit-${name}`;
    const nodes: PathNode[] = [
      { id: `stairs-${name}-entry`, kind: 'exit', x: entryFoot[0], z: entryFoot[1] },
      { id: `stairs-${name}-exit`, kind: 'exit', x: exitFoot[0], z: exitFoot[1] },
    ];
    const route = (which: StationSide, points: [number, number][]): RouteDefinition => ({
      name: `approach-${name}-${which}`,
      width: STATION_APPROACH_WIDTH,
      closed: false,
      points,
    });
    const edges: PathEdge[] = [
      { from: spur, to: nodes[0]!.id, paved: true, route: route('entry', entry) },
      { from: nodes[1]!.id, to: spur, paved: true, route: route('exit', exit) },
    ];
    return { nodes, edges };
  }

  /** Would a solid `radius` round (x, z) stand on {@link walkLegs} — within her radius of them? */
  private onHerWalk(x: number, z: number, radius: number): boolean {
    for (const [a, b] of this.walkLegs()) {
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t)) < radius + PLAYER_RADIUS) return true;
    }
    return false;
  }

  /**
   * **That walk, as ground a child must be able to walk**
   * (`boot/groundClaims.ts`'s `walkable`): a capsule her width, so the scenery
   * planted after the ride — trees, lamps, fairy-light poles — keeps off it,
   * and the registry's overlap law holds anything solid to it. Only outside
   * the station's own plot, whose ground is the station's already.
   */
  walkClaims(): Claim[] {
    const plot = PARK_LAYOUT.entries.get(CRUISER_STATION_PLOT_ID);
    const outside = (x: number, z: number): boolean =>
      !plot || Math.hypot(x - plot.x, z - plot.z) > STATION_PLOT_RADIUS + PLAYER_RADIUS;
    const claims: Claim[] = [];
    for (const [[ax, az], [bx, bz]] of this.walkLegs()) {
      const a = { x: ax, z: az };
      const b = { x: bx, z: bz };
      const samples = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1));
      let from: { x: number; z: number } | null = null;
      let to: { x: number; z: number } | null = null;
      for (let k = 0; k <= samples; k += 1) {
        const point = { x: a.x + ((b.x - a.x) * k) / samples, z: a.z + ((b.z - a.z) * k) / samples };
        if (outside(point.x, point.z)) {
          from ??= point;
          to = point;
        }
      }
      if (from && to) {
        claims.push({ kind: 'walkable', shape: { shape: 'capsule', x1: from.x, z1: from.z, x2: to.x, z2: to.z, halfWidth: PLAYER_RADIUS } });
      }
    }
    return claims;
  }

  /**
   * **Where a platform's lift stands** ({@link STATION_LIFT}): its shaft's
   * middle and its turn as the station draws them, at its base (the lift
   * stands its own foot on the lawn down the planet's up through that,
   * `rideLiftFoot`), its top door turned onto the deck's far end and rising
   * to the deck as drawn.
   */
  private liftSite(side: StationSide): Parameters<RideLifts['build']>[1] {
    const pose = this.stationPose!;
    const frame = this.stationFrame!;
    const x = SIDE_SIGN[side] * STATION_LIFT.x;
    const base = this.stationBase();
    const at = (lx: number, lz: number, y: number): Vector3 => {
      const flat = stationToWorld(pose, x + lx, STATION_LIFT.z + lz, { x: 0, z: 0 });
      return frame.drawn({ x: flat.x, y, z: flat.z }, new Vector3());
    };
    const middle = at(0, 0, base);
    // The top door opens towards the deck: along the station's +Z.
    const towards = at(0, 1, base);
    const topSill = at(0, RIDE_LIFT_HALF_DEPTH, base + STATION_HEIGHT);
    return {
      what: `the Skyride's ${side} lift`,
      middle: { x: middle.x, y: middle.y, z: middle.z },
      towards: { x: towards.x, y: towards.y, z: towards.z },
      topSill: { x: topSill.x, y: topSill.y, z: topSill.z },
      bottomName: 'Ground',
      topName: side === 'entry' ? 'Skyride' : 'Skyride exit',
      isUp: (px, py, pz) => this.onPlatform(side, px, py, pz),
      onStairs: (px, py, pz) => this.onStairs(side, px, py, pz),
      ...(side === 'exit' ? { boardAt: () => this.boardingSpot() } : {}),
      // Away from the track, where the crowd waits on the deck too.
      outer: at(SIDE_SIGN[side], 0, base),
    };
  }

  /** The feet of the platforms' street lamps ({@link STATION_LAMPS}), in the world. */
  lampFeet(): Vector3[] {
    const { stationPose: pose, stationFrame: frame } = this;
    if (!pose || !frame) return [];
    return STATION_LAMPS.map(({ x, z }) => {
      const flat = stationToWorld(pose, x, z, { x: 0, z: 0 });
      return frame.drawn({ x: flat.x, y: this.stationBase() + STATION_HEIGHT, z: flat.z }, new Vector3());
    });
  }

  /** Is a world point up on platform `side`, not on the ground under it nor on its stairs? */
  private onPlatform(side: StationSide, x: number, y: number, z: number): boolean {
    const pose = this.stationPose;
    const frame = this.stationFrame;
    if (!pose || !frame) return false;
    const flat = frame.flat({ x, y, z }, new Vector3());
    const local = stationFromWorld(pose, flat.x, flat.z, { x: 0, z: 0 });
    return flat.y >= this.stationBase() + STATION_HEIGHT - ON_THE_DECK_BELOW && overThePlatform(side, local.x, local.z);
  }

  /** Is a world point on side `side`'s stairs or their landing, off the ground? */
  private onStairs(side: StationSide, x: number, y: number, z: number): boolean {
    const pose = this.stationPose;
    const frame = this.stationFrame;
    if (!pose || !frame) return false;
    const flat = frame.flat({ x, y, z }, new Vector3());
    const local = stationFromWorld(pose, flat.x, flat.z, { x: 0, z: 0 });
    if (local.x * SIDE_SIGN[side] < 0 || local.z <= STATION_PLATFORM_HALF_LENGTH) return false;
    return stationFloorAt(local.x, local.z) > 0 && flat.y > this.stationBase() + STATION_RISER / 2;
  }

  /** The station's base: the rail's flat height at the stop, less the deck's. */
  private stationBase(): number {
    return this.route.pointAt(this.stopDistance, this.point).y - STATION_HEIGHT;
  }

  /**
   * **The cart's door on the deck, as drawn** ({@link STATION_DOOR}), and the
   * way she faces standing there to walk off: towards the top of the stairs.
   * Null with no station.
   */
  private door(into: Vector3): { readonly at: Vector3; readonly facing: number } | null {
    const pose = this.stationPose;
    const frame = this.stationFrame;
    if (!pose || !frame) return null;
    const door = stationToWorld(pose, STATION_DOOR.x, STATION_DOOR.z, { x: 0, z: 0 });
    const top = stationToWorld(pose, STATION_STAIRS_TOP.x, STATION_STAIRS_TOP.z, { x: 0, z: 0 });
    frame.drawn({ x: door.x, y: this.stationBase() + STATION_HEIGHT, z: door.z }, into);
    return { at: into, facing: Math.atan2(top.x - door.x, top.z - door.z) };
  }

  /**
   * **Where she stands in the station's own frame, on foot** — and whether up
   * at its platforms' height, not on the ground under them nor on the stairs
   * below. Null while she rides, or with no station.
   */
  private herInTheStation(player: Player | null = this.player): { readonly x: number; readonly z: number; readonly up: boolean } | null {
    const pose = this.stationPose;
    const frame = this.stationFrame;
    // The child it has, while she rides; another child, while she is on any ride.
    if (!pose || !frame || !player || (player === this.player ? this.riding : player.riding)) return null;
    const flat = frame.flat(player.position, this.flatAt);
    const local = stationFromWorld(pose, flat.x, flat.z, { x: 0, z: 0 });
    return { x: local.x, z: local.z, up: flat.y >= this.stationBase() + STATION_HEIGHT - ON_THE_DECK_BELOW };
  }

  /** **Is she standing on a platform** — the entry, where she waits and boards, or the exit? */
  private herOnPlatform(side: StationSide, player: Player | null = this.player): boolean {
    const her = this.herInTheStation(player);
    return her !== null && her.up && overThePlatform(side, her.x, her.z);
  }

  /** Is any child standing on the entry platform? One turn with one player. */
  private anyOnEntry(): boolean {
    const all = this.who.all;
    if (all.length < 2) return this.herOnPlatform('entry');
    for (let i = 0; i < all.length; i += 1) if (this.herOnPlatform('entry', all[i]!.player)) return true;
    return false;
  }

  /**
   * **The exit's one-way gate, one frame**: open while someone leaving the
   * ride is at it — her, once she is on the exit platform (where every ride
   * puts her down), until she is past it; or one of the crowd going down —
   * and shut otherwise, so nobody walks in by the exit. Jim, 17 Dec 2026:
   * *"the exit should have a one-way gate that only opens when leaving the
   * ride"*.
   *
   * Public for one other caller: `check:exits`' walk-outs, which step her
   * body and her companions but not the world, and must still step this —
   * frozen shut, the gate makes the exit platform a cage that the game never
   * has (measured: both of the ride's put-downs "trapped", 93.6 m from the way
   * out, on seed 5).
   */
  swingGate(dt: number): void {
    const gate = this.station?.gate;
    if (!gate) return;
    const her = this.herInTheStation();
    let herAtIt = false;
    if (her) {
      if (her.up && overThePlatform('exit', her.x, her.z)) this.herLeaving = true;
      const near = nearTheGate(her.x, her.z, PLAYER_RADIUS);
      if (!near && !overThePlatform('exit', her.x, her.z)) this.herLeaving = false;
      herAtIt = this.herLeaving && near;
    }
    // Every other child the same, for herself: nobody is caged on the exit platform.
    const all = this.who.all;
    for (let i = 0; i < all.length; i += 1) {
      const other = all[i]!.player;
      if (other === this.player) continue;
      const at = this.herInTheStation(other);
      if (!at) continue;
      const state = this.othersLeaving.of(all[i]!);
      if (at.up && overThePlatform('exit', at.x, at.z)) state.leaving = true;
      const near = nearTheGate(at.x, at.z, PLAYER_RADIUS);
      if (!near && !overThePlatform('exit', at.x, at.z)) state.leaving = false;
      herAtIt ||= state.leaving && near;
    }
    gate.swing(herAtIt || (this.riders?.leavingAtTheGate() ?? false), dt);
  }

  /** **The cars' door on the exit platform, as drawn** — where she is put down off a ride — or null with no station. */
  doorSpot(): { readonly x: number; readonly y: number; readonly z: number } | null {
    return this.door(new Vector3())?.at ?? null;
  }

  /**
   * **Where she is stood to wait on the entry platform** ({@link STATION_ENTRY_SPOT}),
   * as drawn, facing the track — the `/sky-cruiser` deep link's — or null with
   * no station.
   */
  private entrySpot(into: Vector3): { readonly at: Vector3; readonly facing: number } | null {
    const pose = this.stationPose;
    const frame = this.stationFrame;
    if (!pose || !frame) return null;
    const spot = stationToWorld(pose, STATION_ENTRY_SPOT.x, STATION_ENTRY_SPOT.z, { x: 0, z: 0 });
    const track = stationToWorld(pose, 0, STATION_ENTRY_SPOT.z, { x: 0, z: 0 });
    frame.drawn({ x: spot.x, y: this.stationBase() + STATION_HEIGHT, z: spot.z }, into);
    return { at: into, facing: Math.atan2(track.x - spot.x, track.z - spot.z) };
  }

  /** Where she waits on the entry platform, on its deck, or null with no station: where the park map sends her for the ride. */
  boardingSpot(): Vector3 | null {
    return this.entrySpot(new Vector3())?.at ?? null;
  }

  /** Where the cart stops at the station — the station model's own origin — or null with no station: the park map draws the ride here. */
  stationAt(): { readonly x: number; readonly z: number } | null {
    return this.stationPose ? { x: this.stationPose.x, z: this.stationPose.z } : null;
  }

  /**
   * Put her down on the exit platform, facing the stairs: by the cart's door,
   * or where she `landed` hopping out ({@link landHer}). The one put-down off
   * a station's car, so `check:exits`' let-go drives it for both.
   */
  private offOnTheDeck(landed?: Vector3): void {
    if (!this.player) return;
    const door = this.door(this.doorAt);
    if (!door) return;
    const at = landed ?? door.at;
    this.player.endRide({ x: at.x, y: at.y, z: at.z, facing: door.facing });
  }

  /**
   * **Her way off the ride, as drawn** ({@link onOut}): the crowd's way down
   * (`STATION_WAY_OUT`) — from just inside the exit's gate, through it, down
   * its stairs, and a step off their bottom tread onto the ground.
   */
  private wayDown(): readonly Vector3[] {
    STATION_WAY_OUT.forEach((point, i) => this.stationFloor(point.x, point.z, this.wayOut[i]!));
    return this.wayOut;
  }

  /**
   * **The `/sky-cruiser` deep link, and `check:exits`** (`World.boardStallRide`):
   * an ask to ride made from anywhere, as if she had pressed "Ride Skyride".
   * Stood on the entry platform, so she is seen getting in from it; in now if
   * a car standing in the station has room, else the next car in is hers
   * ({@link boardWhenIn}). Walking
   * up onto the platform asks nothing (Jim, 18 Dec 2026): there she chooses
   * the car herself ({@link interactZones}).
   */
  requestBoard(by?: Actor): boolean {
    // The other child is in a train still standing in the station: into the seat behind her.
    const beside = this.who.or(by);
    if (beside && this.roomBeside(beside, false)) return this.sitBeside(beside);
    // Else first come, first served.
    if (this.riding || this.move || this.rider) return false;
    this.asking = beside;
    if (!this.player) return false;
    if (this.stationPose && !this.herOnPlatform('entry')) {
      const spot = this.entrySpot(this.doorAt);
      if (spot) this.player.teleportTo(spot.at.x, spot.at.y, spot.at.z, spot.facing);
    }
    if (this.tryBoard()) return true;
    if (!this.stationPose) return false;
    this.boardWhenIn = true;
    return true;
  }

  /**
   * **The ride, from just before the castle** (`/skyride-castle`): she boards as
   * ever, and as the train sets off it is put {@link CASTLE_LINK_LEAD} metres short of
   * the wall, already coasting. For a developer to look at the pass without
   * the climb; false on a park whose loop misses the castle.
   */
  requestCastlePass(): boolean {
    if (!this.route.castleSpan) return false;
    this.putNext = 'castle';
    return this.requestBoard();
  }

  /**
   * **The end of the ride, with a car stood in the station** (`/skyride-queue`):
   * she boards as ever, and as she sets off the next car is in the station and
   * hers is {@link QUEUE_LINK_LEAD} metres short of it, coming home.
   */
  requestQueue(): boolean {
    this.putNext = 'queue';
    return this.requestBoard();
  }

  /** Puts the cars where a developer's link asked for them, as hers leaves the station. */
  private putCars(hers: Car): void {
    const { putNext } = this;
    const span = this.route.castleSpan;
    this.putNext = null;
    if (putNext === 'castle' && span) {
      hers.distance = this.route.wrap(span.from - CASTLE_LINK_LEAD);
      hers.phase = 'coasting';
    } else if (putNext === 'queue') {
      const others = this.cars.filter((car) => car !== hers);
      others.forEach((car, i) => {
        car.phase = 'chain';
        car.distance = this.route.wrap(this.trainStop() + i * CAR_SPACING * 2);
      });
      if (others[0]) this.arrive(others[0]);
      hers.distance = this.route.wrap(this.trainStop() - CAR_SPACING - QUEUE_LINK_LEAD);
      hers.phase = 'coasting';
    }
  }

  /**
   * **"Ride Skyride"** — Jim, 18 Dec 2026: *"show a 'Ride Skyride' option when
   * near an unloaded car, with the car getting the rainbow highlight like other
   * selectable items"*. The car offered to her ({@link offeredCar}), outlined
   * in the rainbow, its chip pressed by E or the touch button like every other.
   * Nothing while no car is there for her: then the platform wait's bubble
   * says she is waiting for one.
   */
  interactZones(by?: Actor): InteractZone[] {
    const asks = this.who.or(by);
    const car = this.offeredCar(asks?.player ?? null) ?? (asks && this.roomBeside(asks, true) ? this.herCar : null);
    const pose = this.stationPose;
    const frame = this.stationFrame;
    if (!car || !pose || !frame) return [];
    const deck = this.stationBase() + STATION_HEIGHT;
    const middle = stationToWorld(pose, (STATION_PLATFORM_INNER_X + STATION_PLATFORM_OUTER_X) / 2, 0, { x: 0, z: 0 });
    const reach = frame.drawn({ x: middle.x, y: deck, z: middle.z }, this.offerReach);
    const stand = this.entrySpot(this.offerStand)?.at ?? reach;
    const at = car.body.getWorldPosition(this.offerAt);
    return [
      {
        id: `${this.name}-car`,
        label: 'Skyride',
        x: at.x,
        y: reach.y,
        z: at.z,
        pickRadius: OFFER_PICK_RADIUS,
        standX: stand.x,
        standZ: stand.z,
        reachX: reach.x,
        reachZ: reach.z,
        standRadius: OFFER_REACH,
        // Up here there is nothing else to want; a flower below the deck must not win.
        selectRank: 1,
        verb: 'Ride',
        highlight: highlightObject(car.train),
        actions: () => pressAction('Ride Skyride', (who) => this.boardOffered(who), 'lift', SKYRIDE_CAR_THING),
        // Whoever presses is the one who rides: nothing under it is player one's alone.
        everyone: true,
      },
    ];
  }

  /**
   * **The car offered to her**: the one standing in the station with every
   * seat empty — nobody still climbing out, nobody of the crowd given a seat
   * in it — while she is on foot on the entry platform. The crowd may not take
   * it ({@link mayClaim}), and it stays for as long as she does, or, with
   * children sat waiting behind it, for long enough to choose it
   * (`moveUp.ts`): then it goes, and the next one is hers to choose.
   */
  private offeredCar(player?: Player | null): Car | null {
    // To one child by name, and to none while it has another; or, with none named, to any child there.
    if (player !== undefined ? this.rider !== null || !this.herOnPlatform('entry', player) : !this.anyOnEntry()) return null;
    const car = this.stationCar();
    return car && car.seats.every((seat) => seat === 'empty') ? car : null;
  }

  /** "Ride Skyride", pressed: into the car offered to her, if it still is. */
  private boardOffered(by?: Actor): void {
    const her = this.who.or(by);
    const car = this.offeredCar(her?.player ?? null);
    if (car && her) this.seatHer(car, her);
    else if (her && this.roomBeside(her, true)) this.sitBeside(her);
  }

  /**
   * May `her` sit behind the child riding? Two playing, the seat free, their
   * train still standing in the station, and (`onDeck`) her on the entry
   * platform beside it.
   */
  private roomBeside(her: Actor, onDeck: boolean): boolean {
    const car = this.herCar;
    if (!this.who.shared || !this.riding || !car || car.phase !== 'station' || this.friend || her === this.rider || her.player.riding) return false;
    return !onDeck || this.herOnPlatform('entry', her.player);
  }

  /** Is the seat behind the child riding there for `player` to take? Then she is not waiting for a car. */
  private mayJoin(player: Player): boolean {
    const her = this.who.shared ? (this.who.players?.of(player) ?? null) : null;
    return her !== null && this.roomBeside(her, true);
  }

  /** Into the seat behind the child riding: carried with her train, and put down by the cars' door as she is. */
  private sitBeside(her: Actor): boolean {
    const car = this.herCar;
    if (!car) return false;
    car.seats[1] = 'companion';
    this.friendsCar = car;
    const outside = (this.outside ??= this.makeOutsideView());
    const { camera } = outside;
    outside.update(car.body, car.distance);
    if (this.boarding) this.boarding.outside = camera;
    this.friend = new Passenger(her, {
      holding: this.withPet.holding,
      vehicle: car,
      outside: camera,
      fit: (shape) => outside.fit(shape),
      seat: (at, turn) => {
        this.seatAt(car, 1, at);
        return this.seatTurn(car, 1, turn);
      },
      exit: () => {
        const door = this.door(this.doorAt);
        if (door) return { x: door.at.x, y: door.at.y, z: door.at.z, facing: door.facing };
        const { exitX: x, exitZ: z } = this.options.plan;
        return { x, y: terrainHeight(x, z), z, facing: 0 };
      },
      left: () => {
        // Her seat is the crowd's again, unless the first child is still in the train (then it is kept for nobody).
        if (car !== this.herCar && car.seats[1] === 'companion') car.seats[1] = 'empty';
        this.friend = null;
        this.friendsCar = null;
      },
    });
    return true;
  }

  private makeOutsideView(): TrainOutsideView {
    const span = this.route.castleSpan;
    const castle = {
      walls: CASTLE_WINDOWS.map(({ trackAt }) => trackAt),
      inside: (at: number) => span !== null && at > span.from && at < span.to,
    };
    return new TrainOutsideView(new Group(), castle, (rig, at) => this.placeBody(rig, this.route.wrap(at)));
  }

  /** The one picture of the two in their train, a frame on. Their names would lie over their faces. */
  private showBoth(): void {
    const car = this.friendsCar;
    if (!car) return;
    this.outside?.update(car.body, car.distance);
    this.friend?.player.label.withhold();
    if (car === this.herCar) this.player?.label.withhold();
  }

  /** Is the other child on the entry platform, with the seat behind the one riding still free? Her train waits a little for her. */
  private friendComing(car: Car): boolean {
    if (!this.who.shared || this.friend || car !== this.herCar || car.dwell > FRIEND_WAIT) return false;
    const all = this.who.all;
    for (let i = 0; i < all.length; i += 1) if (all[i] !== this.rider && this.herOnPlatform('entry', all[i]!.player)) return true;
    return false;
  }

  /**
   * **In she gets, if she can** — for an ask made from anywhere
   * ({@link requestBoard}), never by itself. A car standing in the station
   * with every seat empty — nobody still climbing out, nobody of the crowd on
   * the way to it — is hers, and her companion's behind her: true once she is
   * aboard.
   */
  tryBoard(): boolean {
    if (this.riding) return true;
    if (!this.player || this.move || this.rider) return false;
    const car = this.stationCar();
    if (!car) return false;
    // Every seat empty: not one still being climbed out of, nor promised to a child of the crowd.
    if (!car.seats.every((seat) => seat === 'empty')) return false;
    this.seatHer(car, this.asking ?? this.who.first);
    return true;
  }

  /**
   * **Carries the crowd's riders** — up the stairs, into a seat, round and back
   * down (`cruiserRiders.ts`). Once a frame after {@link update} (so she has
   * had first go at a car that came in) and before the crowd's own update,
   * which commits each child's pose: the train's order, for the same reason.
   */
  carryRiders(characters: readonly NpcCharacter[], dt: number): void {
    this.riders?.carry(characters, dt);
  }

  /** The children the ride has, by what each is doing — for instruments. */
  riderPhases(): readonly string[] {
    return this.riders?.phases() ?? [];
  }

  /**
   * **May a child of the crowd take this seat?** An empty one in the car
   * standing in the station — but never while she is on the entry platform:
   * *"npcs or the player get the next car"* (Jim, 17 Dec 2026), and the one
   * standing there while she is, or coming in, is hers to choose (Jim, 18 Dec:
   * it *"mustn't … be taken by an NPC while she is being offered it"*). A car
   * she is in is hers and her companion's. And nobody starts for one that is
   * about to go because somebody is waiting to come in behind it.
   */
  private mayClaim(car: Car, seat: number): boolean {
    if (car.phase !== 'station' || car === this.herCar || car.seats[seat] !== 'empty') return false;
    return !this.anyOnEntry() && !this.waitingBehind().behind;
  }

  /** Where a rider's feet go in a seat of a car: down into it along the car's own up, as hers do. */
  private seatAt(car: Car, seat: number, into: Vector3): Vector3 {
    const body = car.bodies[Math.floor(seat / SEAT_Z.length)] ?? car.body;
    body.updateMatrixWorld();
    return body.localToWorld(into.set(0, CART_SEAT_HEIGHT - CART_RIDER_DROP, SEAT_Z[seat % SEAT_Z.length] ?? 0));
  }

  /** How a seat of a train faces — its own car's yaw, and that car's whole turn into `into`. */
  private seatTurn(car: Car, seat: number, into: Quaternion): number {
    const k = Math.min(Math.floor(seat / SEAT_Z.length), car.bodies.length - 1);
    into.copy(car.bodies[k]!.quaternion);
    return car.yaws[k] ?? car.yaw;
  }

  /** Where the front car stops: {@link LEAD_AHEAD} past the middle of the deck, so the train stands centred along it. */
  private trainStop(): number {
    return this.route.wrap(this.stopDistance + LEAD_AHEAD);
  }

  /** The station's floor at a point of its own frame, as drawn: ground, tread, landing or deck. */
  private stationFloor(x: number, z: number, into: Vector3): Vector3 {
    const pose = this.stationPose;
    const frame = this.stationFrame;
    if (!pose || !frame) return into.set(x, 0, z);
    const flat = stationToWorld(pose, x, z, { x: 0, z: 0 });
    return frame.drawn({ x: flat.x, y: this.stationBase() + stationFloorAt(x, z), z: flat.z }, into);
  }

  /** A world point in the station's own frame. */
  private toStation(world: Vector3): { readonly x: number; readonly z: number } {
    const pose = this.stationPose;
    const frame = this.stationFrame;
    if (!pose || !frame) return { x: world.x, z: world.z };
    const flat = frame.flat(world, this.flatAt);
    return stationFromWorld(pose, flat.x, flat.z, { x: 0, z: 0 });
  }

  /** The car standing in the station, if one is. */
  private stationCar(): Car | null {
    return this.cars.find((car) => car.phase === 'station') ?? null;
  }

  /**
   * Into her train: the front car's front seat hers, the one behind her her
   * pet's, if she has one out. The rest are the crowd's (Jim, 19 Dec 2026:
   * *"fill up with waiting children. If nobody waiting, on the player riding,
   * summon a few NPCs instantly to move onto it"*): everyone waiting on the
   * deck hops in, or with nobody there a few of the crowd are seated at once —
   * the seat beside her first, then the cars behind (`CruiserRiders.fillTrain`).
   * It goes as soon as they are in and the block ahead is clear.
   */
  private seatHer(car: Car, by: Actor | null): void {
    if (!by) return;
    this.rider = by;
    this.asking = null;
    if (!this.player) return;
    car.seats[0] = 'her';
    // With two playing the seat behind her is kept for the other child.
    if (car.seats[1] === 'empty' && (this.who.shared || this.petRides())) car.seats[1] = 'companion';
    // Beside her first, then each car's front row behind, then their back rows.
    const order: number[] = [1];
    for (let row = 0; row < SEAT_Z.length; row += 1) {
      for (let k = 1; k < TRAIN_CARS; k += 1) order.push(k * SEAT_Z.length + row);
    }
    this.riders?.fillTrain(car, order);
    this.herCar = car;
    this.riding = true;
    const view = this.viewNow;
    view?.mountOn(car.eye, this.eyeOffset);
    lookWith(view, by, this.who.shared);
    this.player.beginRide(this.holder);
    this.startGettingIn(car);
    // Her train is the vehicle.
    this.boarding = aboard.board(by, { camera: view?.camera ?? null, vehicle: car, showsHer: this.playerStaysVisible, end: () => this.endRide(), fit: (shape) => (view?.resize(shape, 1), this.outside?.fit(shape)) });
    if (by.index === 0) this.onRideChange?.(true, false);
    // Arms the phone-tilt look, which takes "forward" from here. iOS grants
    // the sensors only from a gesture: "Ride Skyride" pressed is one; the next
    // car taking her after a deep link is not, and there it may be refused —
    // harmless, and the drag-look still works.
    view?.board();
  }

  /** The child it had is off, or out of her seat: her screen is told, and it is free for the next. */
  private freeOf(by: Actor | null, free: boolean): void {
    if (by && this.boarding) aboard.leave(by, this.boarding);
    this.boarding = null;
    if (free) this.rider = null;
  }

  /**
   * **Off the ride**: home at the end of a lap, or let go (`letGo`). She is
   * put down on the deck by the door and walks down the stairs herself; let
   * go mid-lap, her car runs on round, empty, rather than jumping home.
   */
  private letHerOff(): void {
    // Let go while getting out: down where she was hopping to, and no walk.
    if (this.move?.kind === 'out') {
      this.landHer(false);
      return;
    }
    this.move = null;
    const car = this.herCar;
    this.herCar = null;
    if (car) {
      for (let i = 0; i < car.seats.length; i += 1) {
        const seat = car.seats[i];
        // The other child rides on in the seat behind: it stays hers.
        if (seat === 'her' || (seat === 'companion' && car !== this.friendsCar)) car.seats[i] = 'empty';
      }
    }
    if (!this.riding || !this.player) return;
    this.riding = false;
    if (this.stationPose) {
      this.herLeaving = true;
      this.offOnTheDeck();
    } else {
      // No station (a park decided before it existed): the planned exit, beside
      // where the car stops, checked by `endRide`'s put-down rule.
      const { exitX: x, exitZ: z } = this.options.plan;
      this.player.endRide({ x, y: terrainHeight(x, z), z, facing: 0 });
    }
    const her = this.rider;
    if (her && her.index !== 0) this.othersLeaving.of(her).leaving = true;
    this.freeOf(her, true);
    if (!her || her.index === 0) this.onRideChange?.(false, false);
  }

  /**
   * **She starts to get in** ({@link HerMove} `'in'`): from where she stands,
   * a walk to the deck's edge beside her seat and a hop in. Not with no
   * station: there she is simply in, as ever.
   */
  private startGettingIn(car: Car): void {
    const player = this.player;
    if (!player || !this.stationPose) return;
    const from = this.moveFrom.copy(player.position);
    const seat = this.seatAt(car, 0, this.moveTo);
    const edge = this.stationFloor(BOARD_X, this.toStation(seat).z, this.moveEdge);
    const walk = Math.min(STEP_TO_THE_CAR_LONGEST, Math.hypot(edge.x - from.x, edge.z - from.z) / STEP_TO_THE_CAR_SPEED);
    this.move = { kind: 'in', car, t: 0, walk, from, edge, to: seat };
    this.boardingNow.climb = 0;
    this.boardingNow.intoEyes = 0;
  }

  /** How far through getting in she is ({@link BoardingShot}), for the camera — null unless she is. */
  get boardingShot(): Readonly<BoardingShot> | null {
    return this.move?.kind === 'in' ? this.boardingNow : null;
  }

  /**
   * **A frame of her getting in**: walking to the deck's edge beside her
   * seat, then hopping in over the rail to `seat` as the crowd's children do.
   * True while it poses her; once she is in, false, and the ride seats her as
   * ever — her car waiting on while the view reaches her eyes
   * ({@link INTO_HER_EYES_SECONDS}, {@link mayLeave}).
   */
  private stepIn(dt: number, seat: Vector3, car: Car): boolean {
    const move = this.move;
    const player = this.player;
    if (move?.kind !== 'in' || move.car !== car || !player) return false;
    move.t += dt;
    const seatedAt = move.walk + HOP_SECONDS;
    this.boardingNow.climb = clamp01(move.t / seatedAt);
    this.boardingNow.intoEyes = clamp01((move.t - seatedAt) / INTO_HER_EYES_SECONDS);
    if (move.t >= seatedAt + INTO_HER_EYES_SECONDS) this.move = null;
    if (move.t >= seatedAt) {
      player.ridePosture = 'seated';
      return false;
    }
    player.ridePosture = 'walking';
    const { from, edge } = move;
    if (move.t < move.walk) {
      const u = move.t / move.walk;
      const across = Math.hypot(edge.x - from.x, edge.z - from.z);
      player.setScriptedWalk(across / move.walk);
      // flat-ok: a straight lerp between two of her footfalls on the one deck
      player.setRidePose(lerp(from.x, edge.x, u), lerp(from.y, edge.y, u), lerp(from.z, edge.z, u), Math.atan2(edge.x - from.x, edge.z - from.z));
      return true;
    }
    player.setScriptedWalk(0);
    this.hop(edge, seat, (move.t - move.walk) / HOP_SECONDS, car.yaw);
    return true;
  }

  /**
   * **Home, and out she gets, seen** ({@link HerMove} `'out'`): her seat
   * stays hers, `'off'`, so the car waits, while she sits on a moment as the
   * view draws back out of her eyes (`Game`); then she hops out onto the exit
   * platform beside it ({@link stepOut}). With no station, off as ever.
   */
  private homeHer(car: Car): void {
    const player = this.player;
    if (!this.stationPose || !player || !this.riding) {
      this.letHerOff();
      return;
    }
    for (let i = 0; i < car.seats.length; i += 1) {
      if (car.seats[i] === 'her') car.seats[i] = 'off';
      else if (car.seats[i] === 'companion') car.seats[i] = 'empty';
    }
    this.herCar = null;
    this.riding = false;
    this.herLeaving = true;
    const from = this.moveFrom.copy(player.position);
    const to = this.stationFloor(-(BOARD_X + LAND_IN_FROM_THE_EDGE), this.toStation(from).z, this.moveTo);
    this.move = { kind: 'out', car, t: 0, walk: 0, from, edge: this.moveEdge.copy(from), to };
    // Out of her seat and seen getting out: it is still hers until she lands.
    const her = this.rider;
    this.freeOf(her, false);
    if (!her || her.index === 0) this.onRideChange?.(false, true);
  }

  /** A frame of her getting out: sat on for {@link SIT_ON_SECONDS}, then the hop over the rail, and down ({@link landHer}). */
  private stepOut(dt: number): void {
    const move = this.move;
    const player = this.player;
    if (move?.kind !== 'out' || !player) return;
    move.t += dt;
    const u = (move.t - SIT_ON_SECONDS) / HOP_SECONDS;
    // Sat on, where the ride left her.
    if (u <= 0) return;
    player.ridePosture = 'walking';
    player.setScriptedWalk(0);
    const door = this.door(this.doorAt);
    this.hop(move.from, move.to, u, door?.facing ?? player.facing);
    if (u >= 1) this.landHer(true);
  }

  /**
   * **Down on the exit platform where she hopped to**: her seat free, her
   * feet hers, and `Game` told ({@link onOut}) — with the stairs' foot to walk
   * her to, unless she was let go mid-hop.
   */
  private landHer(walk: boolean): void {
    const move = this.move;
    this.move = null;
    if (!move) return;
    if (move.car.seats[0] === 'off') move.car.seats[0] = 'empty';
    this.offOnTheDeck(move.to);
    const her = this.rider;
    if (her && her.index !== 0) this.othersLeaving.of(her).leaving = true;
    this.freeOf(her, true);
    // Player one is walked down the stairs by the game; another child walks down herself.
    if (!her || her.index === 0) this.onOut?.(walk ? this.wayDown() : null);
  }

  /**
   * **Her hop over the deck's rail**, a share `u` of the way from `from` to
   * `to`: the crowd's hop (`cruiserRiders.ts`, its time and lift), turning
   * from the way she jumps to `facing` as she comes down.
   */
  private hop(from: Vector3, to: Vector3, u: number, facing: number): void {
    const k = clamp01(u);
    const s = smoothstep(0, 1, k);
    const across = Math.atan2(to.x - from.x, to.z - from.z);
    this.player?.setRidePose(
      lerp(from.x, to.x, s),
      // flat-ok: a straight lerp between two world points, and her hop's lift over the rail
      lerp(from.y, to.y, s) + Math.sin(Math.PI * k) * HOP_LIFT,
      lerp(from.z, to.z, s),
      across + angleDelta(across, facing) * s,
    );
  }

  /** True while she is in a car. */
  get isRiding(): boolean {
    return this.riding && (this.rider?.index ?? 0) === 0;
  }

  /**
   * "Let me off", mid-ride: Escape, Start or B, or the touch screen's end-ride
   * button, all read as one press by `Game.tick`. She is put down on the deck
   * by the door, exactly as at the end of a lap, and walks down herself
   * ({@link letHerOff}, the one way her ride ends). Her car runs on round
   * empty rather than jumping home: with others on the loop, home may have a car
   * standing in it.
   */
  endRide(): void {
    if (this.riding) this.letHerOff();
  }

  update(context: FrameContext): void {
    const { dt } = context;
    this.sinceDispatch += dt;
    for (const car of this.cars) this.moveCar(car, dt);
    const station = this.stationCar();
    this.offeredFor = this.offeredCar() ? (this.offeredFor ?? 0) + dt : null;
    if (station) {
      station.dwell += dt;
      if (this.mayLeave(station)) this.dispatch(station);
    }
    this.lookAtKnights(dt);
    for (const car of this.cars) this.placeCar(car);
    // An ask from off the deck takes the next car in, while she stays for it.
    if (this.boardWhenIn && (this.riding || !this.herOnPlatform('entry') || this.tryBoard())) {
      this.boardWhenIn = false;
      this.asking = null;
    }
    this.platformWait?.update(this.platformRide);
    this.swingGate(dt);

    const car = this.herCar;
    if (this.riding && this.player && car) {
      this.viewNow?.update(dt, context.elapsed);
      const seat = car.mount.getWorldPosition(this.point);
      // Down **into the seat**, along the car's own up rather than along world
      // `+Y`: the car leans with the track (see `placeCar`), so a bare
      // `seat.y - 0.55` would drop her vertically out of a tub that is no
      // longer vertical. The yaw is carried in `car.yaw`, not read back off
      // `rotation.y`, which stopped meaning "the way the car points" the moment
      // its quaternion began carrying a lean; and her turn is the car's own
      // frame, handed over whole, so on every climb she sits pitched with the
      // tub rather than bolt upright in it.
      // flat-ok: local axis, leant by the car's own quaternion
      const down = SEAT_DROP.set(0, 1, 0).applyQuaternion(car.body.quaternion);
      seat.addScaledVector(down, -CART_RIDER_DROP);
      if (!this.stepIn(dt, seat, car)) this.player.setRideFrame(seat, car.body.quaternion, car.yaw);
    }
    this.friend?.carry();
    this.showBoth();
    this.stepOut(dt);
  }

  /** Turns her seat's view to the knight she stands at, as far as her picture needs; not while she looks about by herself. */
  private lookAtKnights(dt: number): void {
    const view = this.riding ? this.viewNow : null;
    let want = 0;
    if (view && this.herCar && this.hall) {
      const { fov, aspect } = view.camera;
      const half = Math.atan(Math.tan((fov * Math.PI) / 360) * aspect);
      want = this.hall.turn(this.herCar.distance, half) * smoothstep(HER_OWN_LOOK[1], HER_OWN_LOOK[0], Math.abs(view.heading));
    }
    this.glance = Math.abs(want - this.glance) < 1e-4 ? want : damp(this.glance, want, 0.12, dt);
  }

  /**
   * **One car's move along the loop this frame.** Up the chain at its pace,
   * coasting on the energy it has fallen, braking into the station — and never
   * nearer the car ahead than {@link CAR_SPACING}: that is the queue just
   * short of the station while a car stands in it, and it is the only place a
   * car is ever held. Everywhere else every car runs the same profile, so the
   * gap a car leaves the station with ({@link DISPATCH_GAP}) is the gap it
   * keeps.
   */
  private moveCar(car: Car, dt: number): void {
    if (car.phase === 'station') return;
    const toStation = this.route.wrap(this.trainStop() - car.distance);
    if (car.phase === 'chain') {
      const pastCrest =
        this.route.wrap(car.distance - this.stopDistance) > this.route.wrap(this.crestDistance - this.stopDistance);
      if (pastCrest) car.phase = 'coasting';
    } else if (car.phase === 'coasting' && toStation < BRAKES_FROM) car.phase = 'braking';
    // Through the castle, and as it waits its turn to go in, the hall's own plan has it.
    let far = car.phase === 'braking' ? null : (this.hall?.step(car, this.cars, dt) ?? null);
    if (far === null) {
      car.speed = car.phase === 'braking' ? Math.max(STATION_SPEED, car.speed - 9 * dt) : this.ownSpeedAt(car.distance);
      far = car.speed * dt;
    }
    // Standing at a knight, or for its turn in the castle, is not standing behind another at the station.
    const wouldGo = far > STATION_SPEED * dt * 0.1;
    let room = this.gapAhead(car) - CAR_SPACING;
    if (car.phase === 'braking') room = Math.min(room, toStation);
    room = Math.max(0, room);
    const most = Math.sqrt(2 * CAR_BRAKING * room);
    if (car.speed > most) {
      car.speed = most;
      far = Math.min(far, most * dt);
      this.hall?.held(car);
    }
    const step = Math.min(far, room);
    car.held = wouldGo && step < STATION_SPEED * dt * 0.1 ? car.held + dt : 0;
    car.distance = this.route.wrap(car.distance + step);
    if (car.phase === 'braking' && toStation - step < 0.02) this.arrive(car);
  }

  /** How fast a car goes past a point of the track by itself: at the chain's pace to the crest, and on the energy it has fallen from there. */
  private ownSpeedAt(distance: number): number {
    const along = this.route.wrap(distance - this.stopDistance);
    return along <= this.route.wrap(this.crestDistance - this.stopDistance) ? CHAIN_SPEED : this.freeSpeedAt(distance);
  }

  /**
   * A car's own speed, on the energy it has fallen from the crest.
   *
   * **Height above the GROUND, not world `y`** — a car's energy is how far
   * it has fallen, and since #511 those are different numbers by tens of
   * metres: the route's `y` carries the sphere's own cap (23 m down at the
   * loop's far side), which once handed the cart 23 m of free drop going
   * out and took it back coming home. `clearanceAt` subtracts the terrain
   * under each point, which removes the cap, and `placeOnSphere` preserves
   * a height above the ground — so it is the drawn car's real altitude.
   */
  private freeSpeedAt(distance: number): number {
    return cruiserFreeSpeed(this.route.clearanceAt(this.crestDistance) - this.route.clearanceAt(this.route.wrap(distance)));
  }

  /** How far along the track the next car ahead of this one is, metres. */
  private gapAhead(car: Car): number {
    let gap = Infinity;
    for (const other of this.cars) {
      if (other !== car) gap = Math.min(gap, this.route.wrap(other.distance - car.distance));
    }
    return gap;
  }

  /**
   * **Who is coming in behind the station's car to get off**, and how long
   * they have stood there: her from the moment her car brakes for the station,
   * children once theirs has had to stop.
   */
  private waitingBehind(): { readonly behind: 'her' | 'children' | null; readonly waited: number } {
    const hers = this.herCar;
    if (hers && hers.phase !== 'station' && (hers.phase === 'braking' || hers.held > 0)) return { behind: 'her', waited: hers.held };
    let waited = 0;
    for (const car of this.cars) if (car.seats.includes('aboard')) waited = Math.max(waited, car.held);
    return { behind: waited > 0 ? 'children' : null, waited };
  }

  /**
   * **May the station's car go?** When the block ahead is clear, everyone off
   * it is off, and — unless it is hers, which goes as soon as the crowd
   * filling it is in ({@link seatHer}) — it has stood its
   * {@link STATION_DWELL} and the children given its seats are in them (or
   * have had their {@link BOARD_TIMEOUT}). Not while it is offered to her
   * ({@link offeredCar}). And sooner than all that when somebody is waiting
   * behind it to get off (`moveUp.ts`): empty, or with whoever is in it.
   */
  private mayLeave(car: Car): boolean {
    // Hers waits while she gets in and the view reaches her eyes, and while she gets out.
    if (this.move?.car === car) return false;
    for (let i = 0; i < car.seats.length; i += 1) {
      const seat = car.seats[i];
      if (seat === 'claimed' && car.dwell - car.claimedAt[i]! >= BOARD_TIMEOUT) car.seats[i] = 'empty';
    }
    const gap = this.gapAhead(car);
    const { behind, waited } = this.waitingBehind();
    const boarding = car.seats.includes('claimed') || (this.riders?.hopping(car) ?? false) || (car.seats.includes('off') && car.dwell < OUT_PATIENCE);
    if (car !== this.herCar && movesUp({ behind, waited, boarding, offered: this.offeredFor })) return gap >= MOVE_UP_GAP;
    if (this.offeredFor !== null || gap < DISPATCH_GAP) return false;
    if (car.seats.includes('off') || car.seats.includes('claimed')) return false;
    if (car === this.herCar) return !(this.riders?.fillPending ?? false) && !this.friendComing(car);
    return car.dwell >= STATION_DWELL && this.sinceDispatch >= this.headway;
  }

  /** Off it goes, up the chain. A seat given to a child who never reached it is nobody's, and one still sat in hers goes round again. */
  private dispatch(car: Car): void {
    for (let i = 0; i < car.seats.length; i += 1) {
      if (car.seats[i] === 'claimed') car.seats[i] = 'empty';
      else if (car.seats[i] === 'off') car.seats[i] = 'aboard';
    }
    car.held = 0;
    car.phase = 'chain';
    car.speed = CHAIN_SPEED;
    car.dwell = 0;
    this.sinceDispatch = 0;
    if (car === this.herCar) this.putCars(car);
  }

  /**
   * **How long a lap takes**, seconds, on the speed profile `moveCar` runs —
   * up the chain at its pace, coasting on the height fallen from the crest,
   * braking into the station — with nobody ahead, and its stand in the
   * station. Integrated along the loop a quarter-metre at a time.
   */
  private lapSeconds(): number {
    const step = 0.25;
    let seconds = STATION_DWELL;
    let speed = CHAIN_SPEED;
    if (this.hall) seconds += this.hall.seconds;
    for (let along = 0; along < this.route.length; along += step) {
      const toStation = this.route.length - along;
      const at = this.route.wrap(this.stopDistance + along);
      if (this.hall?.covers(at)) continue;
      if (toStation >= BRAKES_FROM) speed = this.ownSpeedAt(at);
      else speed = Math.max(STATION_SPEED, speed - (9 * step) / speed);
      seconds += step / speed;
    }
    return seconds;
  }

  /** Home, into the station: everyone in it climbs out onto the deck. */
  private arrive(car: Car): void {
    car.phase = 'station';
    car.distance = this.trainStop();
    car.speed = 0;
    car.dwell = 0;
    car.held = 0;
    for (let i = 0; i < car.seats.length; i += 1) if (car.seats[i] === 'aboard') car.seats[i] = 'off';
    // Home: the child in the seat behind is out by the door, whether or not the first is still aboard.
    if (car === this.friendsCar) {
      this.placeCar(car);
      this.friend?.off();
    }
    if (car === this.herCar) {
      this.placeCar(car);
      this.homeHer(car);
    }
  }

  /**
   * **On the rails, not merely near them.**
   *
   * The route is solved flat and the rails are drawn through `drawnOnSphere`
   * (see `buildTrack`). The cart has to make the same journey, or it rides a
   * track that is no longer where it is. It used to make neither half of it —
   * flat position, flat Euler — and on seed 428 that left it **10.83 m from its
   * own rails** at the worst point of the 213.5 m circuit, 3.42 m on average.
   *
   * So: the position through `placeOnSphere`, exactly as `drawnOnSphere` maps
   * each drawn rail point, and the orientation from **the direction the rails
   * are drawn in there** (`drawnOnSphere`'s `tangentAt`, which is
   * `drawnDirection`) — stood up by
   * `railTurn`, the side/up convention the rails and ties are swept with.
   * Everything hung off a car — its seat, its eye, and so both ride
   * cameras — inherits this for free, which is why there is nothing to change
   * in `RideCamera`.
   *
   * **Not `rideFrame`, which it used to be.** That leans a flat heading about
   * the flat column: yaw and pitch off the flat tangent, then the sphere's tilt
   * on top. Measured every 0.5 m round the canonical loop against the rails as
   * drawn, with the heading composed `XYZ` (pitch about the world's X) the nose
   * was **29.4°** off and the up **40.6°**; composed `YXZ` the up came right
   * (0.88°) and the nose was still **17.3°** off, because the flat tangent here
   * already runs where the drawn rails do (0.26° apart) and the tilt turns it a
   * second time. Taking the drawn direction itself has no heading to compose
   * and nothing to lean twice. `check:tie-frame` holds it to a degree.
   */
  private placeCar(car: Car): void {
    // Each car of the train on the rails where it is, the front one at the
    // train's own distance and each behind it a coupling further back.
    for (let k = 0; k < car.bodies.length; k += 1) {
      car.yaws[k] = this.placeBody(car.bodies[k]!, this.route.wrap(car.distance - k * COUPLING));
    }
    car.yaw = car.yaws[0]!;
    car.eye.rotation.y = Math.PI - (car === this.herCar ? this.glance : 0);
  }

  /** One car's model on the rails at `distance`; its yaw. */
  private placeBody(body: Group, distance: number): number {
    this.route.pointAt(distance, this.point);
    this.route.tangentAt(distance, this.tangent);
    const yaw = Math.atan2(this.tangent.x, this.tangent.z);
    // `placeOnSphere` is asked only for the position; the spare quaternion is
    // thrown away rather than written to the car, so nothing reads as though
    // the rotation were set twice.
    placeOnSphere(this.point, yaw, body.position, DISCARDED_SPIN);
    // The rails as drawn, from the one owner of their direction — the same
    // `drawnOnSphere` sampler `buildTrack` sweeps them and lays the ties from.
    this.drawn.tangentAt(distance, DRAWN_ALONG);
    railTurn(body.position, DRAWN_ALONG, body.quaternion);
    return yaw;
  }

  private buildTrack(physics: Physics): void {
    const railMaterial = toonMaterial(PALETTE.markerPink);
    const tieMaterial = toonMaterial(PALETTE.woodLight);
    const pylonMaterial = toonMaterial(PALETTE.stonePinkLight);

    const step = TIE_STEP;
    const segments = Math.ceil(this.route.length / step);

    // The rails are **swept**, not chopped (family note, 28 July): a rail built
    // from one straight box per 1.4 m read as a row of disjointed sticks
    // wherever the loop bends, which on a coaster is most of it.
    //
    // The sweep itself lives in `world/rail/sweptRail.ts` — the park's one way
    // of turning a route into rail geometry, shared with the Rail Race's four
    // lanes. This used to be its own copy of the same twenty lines, which had
    // already drifted: it called its offset `railGauge = 0.55` and applied it as
    // a **half**-offset, while the shared helper (and `train/track.ts` before
    // it) take `gauge` to mean the railway's own centre-to-centre. Hence 1.1
    // here: the same rails, the standard name for the number.
    // **Drawn on the sphere, solved flat.** `drawnOnSphere` leans every sampled
    // point as it is drawn; the route object itself stays in the flat frame,
    // which is where its clearance solve, its physics and its invariants all
    // want to be. See that function for why the two frames give the same
    // answers to every question except "where does this get drawn".
    const drawn = this.drawn;
    const railGeometries = sweptRails(drawn, {
      gauge: RAIL_GAUGE,
      radius: RAIL_RADIUS,
      // Denser than the 1.4 m this used to sample at, and a real fix rather than
      // a tidy-up. Measured against the solved track, the old sweep's rails
      // strayed up to 224 mm from it through the tightest bends — three times
      // the rail's own radius, so the rail visibly left the ties it is supposed
      // to be bolted to. At 0.45 m that is 20 mm, comfortably invisible. It
      // costs control points, not vertices: the tube's segment count is set by
      // `tubularPerMetre` and is unchanged, so this is the same two draw calls.
      step: 0.45,
    });
    // The rails cast (ARCHITECTURE.md, *rendering notes*: shadow casting is
    // opt-out and every caster is drawn twice). A coaster is a thing in the
    // sky, and without a shadow on the lawn under it there is nothing telling
    // a child how high up it is — which is the whole feeling of the ride. Two
    // tubes is two extra draw calls for the entire loop, which is exactly the
    // "shapes doing the silhouette's work" the note asks for.
    const rails: Mesh[] = [];
    for (const geometry of railGeometries) {
      const rail = new Mesh(geometry, railMaterial);
      rail.castShadow = true;
      rails.push(rail);
      this.group.add(rail);
    }

    const ties = new InstancedMesh(new BoxGeometry(TIE_LENGTH, TIE_THICK, 0.3), tieMaterial, segments);
    // Named so `scripts/check-tie-frame.mts` can find the real instance
    // buffer in a headless build rather than guessing at group order.
    ties.name = 'ties';
    const matrix = new Matrix4();
    const basis = new Matrix4();
    const rotation = new Quaternion();
    const position = new Vector3();
    const one = new Vector3(1, 1, 1);
    // A tie's long (1.5 m) axis is local X, its along-track thickness is
    // local Z — so it must be oriented with local X on the rails' own
    // horizontal `side` and local Z on `forward`, not by a minimal rotation
    // onto `forward` alone. A minimal rotation only pins Z; it leaves X free
    // to roll wherever the route climbs or dives, and a tie that rolls off
    // horizontal stops bridging both rails. `railFrameAt` hands back exactly
    // the horizontal `side` the rails themselves are swept with (see
    // `sweptRail.ts`), so the ties land on the rails by shared construction,
    // not by coincidence.
    const mid = new Vector3();
    const frame: RailFrame = {
      position: mid,
      forward: new Vector3(),
      side: new Vector3(),
      up: new Vector3(),
    };

    for (let i = 0; i < segments; i += 1) {
      const d = i * step;
      railFrameAt(drawn, d, frame);
      basis.makeBasis(frame.side, frame.up, frame.forward);
      rotation.setFromRotationMatrix(basis);
      // **Dropped along the frame's own up, not along world `−Y`.** The 0.12 m
      // is the tie sitting under the rail so the rail visibly rests on top of
      // the sleeper — a distance across the track's own cross-section, which is
      // what `frame.up` is. `setY(mid.y - 0.12)` was the same thing only while
      // the world was flat; out at the park's edge the track leans by up to 40°
      // and a plumb drop slides the tie 29 mm sideways off the rails it is
      // meant to be bolted to.
      matrix.compose(position.copy(mid).addScaledVector(frame.up, -TIE_UNDER), rotation, one);
      ties.setMatrixAt(i, matrix);
    }
    ties.instanceMatrix.needsUpdate = true;

    // Where the pylons stand is now `pylons.ts`'s job — a pure planner, the way
    // `slide/supports.ts` splits `planSlideLegs` out of building the meshes, so
    // `test/procgen/invariants.ts` can measure the choice. It also fixes the
    // reason this ride had **four** supports on 217 m of track: see that file's
    // header.
    //
    // The ground is clear where nothing built stands on it up to a child's
    // height (`Physics.groundClear`: the physics world as it stands, every
    // solid built so far). A bridge's real deck and ramps are solids too —
    // `Coaster` is built *after* `ParkTrain` (`World.ts`'s own build order) —
    // and keep their own margin besides: a Sky Cruiser pylon
    // (`POST_FOOT_RADIUS`, 0.68 m) once landed 0.08 m from a ramp edge that
    // had cleared everything the bridge's own planner could see at *its* plan
    // time, because the pylon did not exist yet then either (issue #319).
    //
    // Asks each real, built `Bridge.footprintNear` rather than
    // `bridgeKeepout.ts`'s `isInBridgeFootprint` — that keepout is sized for
    // callers built *before* a single bridge exists (`Scenery`, `LampPosts`)
    // and pads a crossing's reservation by its own full lateral-shift
    // budget, which can run to several dozen metres across on a wide,
    // oblique crossing. Asked here, after every bridge is already built for
    // real, that padding excludes far more ground than the bridge actually
    // standing there occupies — found reviewing PR #330, seed 11: a 37 m
    // stretch of track with no legitimate obstacle at all. `footprintNear`
    // is the bridge's own real, final edge plus this file's own
    // `GROUND_CLEARANCE`-derived margin, nothing more.
    // Read from the park file; searched only in build tooling
    // (`procgen/world/coaster/pylons.ts`, `docs/design/PREBUILT-PARKS.md`).
    const pylonSpots: readonly CruiserPylon[] = decideBuilt('pylons', (solver) =>
      solver.cruiserPylons(
        this.route,
        (x, z, radius, height) =>
          physics.groundClear(x, z, radius, height ?? KID_HEIGHT) &&
          !this.train.bridges.some((bridge) => bridge.footprintNear(x, z, radius)) &&
          // Off her walk from the end of the path to the stairs: planted after
          // the station, a post is the one solid its planner cannot see there.
          !this.onHerWalk(x, z, radius) &&
          // Nor where the castle's doors swing.
          !inTheDoorsSwing(this.route, x, z, radius),
        this.options.clearTreesNear,
      ),
    );
    const pylons = new InstancedMesh(
      // Straight and vertical, and the **same thickness as the Rail Race's base
      // post** — Jim, 5 August 2026: "the skyride also needs supports, same
      // thickness as the rail ride but straight up vertical". Imported rather
      // than copied, so "same as the rail ride" stays true when that changes.
      new CylinderGeometry(POST_TOP_RADIUS, POST_FOOT_RADIUS, 1, 8),
      pylonMaterial,
      Math.max(1, pylonSpots.length),
    );
    // Named so `test/procgen/invariants.ts` can find the real instance buffer.
    // It had no name at all, which is why nothing had ever measured it.
    pylons.name = 'skyCruiser:pylons';
    pylons.count = pylonSpots.length;
    const stretch = new Vector3();
    const PYLON_UP = new Vector3(0, 1, 0);
    const pylonFoot = new Vector3();
    const pylonFlatTop = new Vector3();
    const pylonTop = new Vector3();
    const pylonSpan = new Vector3();
    pylonSpots.forEach((spot, index) => {
      // Top at `ground + height` exactly, which `pylons.ts` derives as
      // `route.pointAt(d).y` — **the middle of the track**, the same rule the
      // Rail Race's branches now end on.
      //
      // This used to subtract 0.15, sinking the top below the centre line.
      // Measured off the built scene on 7 August, that left the tops 0.131 to
      // 0.152 m under the track while the ties occupy 0.08–0.16 m below it: an
      // overlap of about a centimetre at best, and at the far end of the range
      // no overlap at all. A support whose contact with what it carries is
      // measured in millimetres and varies by pylon is not joined on purpose —
      // it is joined by luck, which is the fault Jim reported on the Rail Race.
      // **A strut from its foot to where the track now is**, not a vertical
      // cylinder. The track is drawn leant onto the sphere, so its centre line
      // out at the ride's radius stands metres further out than the flat frame
      // put it; a pylon left plumb to world `+Y` would no longer reach the
      // thing it carries. The foot stays exactly where the planner found clear
      // ground — `tryPlace` checked *that* square metre against the paving and
      // the plots — and the lean falls out of the two ends, which is also how
      // the Rail Race's trestles are drawn.
      pylonFoot.set(spot.x, spot.ground, spot.z);
      pylonFlatTop.set(spot.x, spot.ground + spot.height, spot.z);
      placeOnSphere(pylonFlatTop, 0, pylonTop, rotation);
      pylonSpan.subVectors(pylonTop, pylonFoot);
      const pylonLength = pylonSpan.length() || spot.height;
      position.copy(pylonFoot).addScaledVector(pylonSpan, 0.5);
      rotation.setFromUnitVectors(PYLON_UP, pylonSpan.divideScalar(pylonLength));
      stretch.set(1, pylonLength, 1);
      matrix.compose(position, rotation, stretch);
      pylons.setMatrixAt(index, matrix);
    });
    pylons.instanceMatrix.needsUpdate = true;
    // Each pylon as drawn: a strut from its foot to the track, leant with it.
    // Made solid here rather than inside the planner, so a pure function
    // stays pure and the world gains a post exactly once.
    physics.solidInstances(pylons, 'hull', 'sky cruiser pylon');
    // The pylons cast too: they are what plants the track on the ground, and
    // an `InstancedMesh` is one draw call however many posts there are, so the
    // whole colonnade costs one more.
    //
    // The **ties do not**, and that is a judgement rather than a saving: they
    // are 8 cm slats every 1.4 m, and a shadow of them is a fine stripey comb
    // that `VSMShadowMap`'s soft edges turn to mush at this scale. Nobody looks
    // for the shadow of a sleeper — see the station canopy's note in
    // `train/station.ts` and ARCHITECTURE.md's *rendering notes*.
    pylons.castShadow = true;
    this.group.add(ties, pylons);

    // After the pylons are decided: what they are kept clear of is the ground's, not the track's.
    // Its stretch through the castle on its own: she goes in and out of the windows through it (`CastleShow.update`).
    const solid = (stretch?: { from: number; to: number }): Collider =>
      physics.addStatic(
        trackSolid(physics.R, drawn, {
          halfWidth: TIE_LENGTH / 2,
          top: TIE_THICK / 2 - TIE_UNDER,
          bottom: -TIE_THICK / 2 - TIE_UNDER,
          gauge: RAIL_GAUGE,
          railRadius: RAIL_RADIUS,
          step: 0.7,
          ...(stretch ? { stretch } : {}),
        }),
        SKYRIDE_TRACK_SOLID,
        { track: true, drawn: [...rails, ties].map((object) => ({ object })) },
      );
    const span = this.route.castleSpan;
    if (!span) solid();
    else {
      const { length } = drawn;
      const from = this.route.wrap(span.from - WINDOW_ROOM);
      const to = from + this.route.wrap(span.to - span.from) + 2 * WINDOW_ROOM;
      this.trackInCastle = solid({ from, to });
      solid({ from: to, to: from + length });
    }
  }

  dispose(): void {
    this.friend?.off();
    this.rideView?.dispose();
    this.platformWait?.dispose();
    if (this.riders) {
      this.riders.dispose();
      setCruiserService(null);
    }
  }
}

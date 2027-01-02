import { Group, PointLight, Vector3 } from 'three';
import { PARADE_MEMBER_RADIUS, PLAYER_RADIUS } from '../../core/constants';
import { GROUND_SPHERE_RADIUS } from '../parkSize';
import { KID_HEIGHT } from '../../art/models/kidHeight';
import { clamp01 } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import type { FrameContext, GameSystem } from '../../core/types';
import type { Player } from '../../entities/Player';
import type { NpcCharacter } from '../../entities/npc/NpcCharacter';
import type { Physics } from '../../physics/Physics';
import { PRIMARY_ACTION, type InteractZone, type ZoneAction } from '../interact';
import { TrainRoute } from './route';
import { distanceToRailCorridor, TRAIN_PLAN } from './plan';
import { FENCE_HALF_THICKNESS, FENCE_OFFSET } from './clearance';
import { planetRadiusAt, terrainHeight } from '../terrain';
import { PARK_BOUNDARY } from '../boundary';
import { buildTrack, type Track } from './track';
import { Station, type Platform } from './station';
import { RideCamera } from '../../core/RideCamera';
import { computeCrossings, type LevelCrossing } from './crossings';
import { buildRailFence } from './fence';
import { Barriers, barrierLine } from './barrier';
import { buildBridges, type Bridge } from './bridges';
import { BLUE_YELLOW_LIVERY, CAR_FLOOR_Y, LOCO_LENGTH, RED_LIVERY } from './trainModel';
import { ON_THE_LINE, PLATFORM_HAND, RIDER_EYE, SEATS_PER_TRAIN, STOP_OFFSET, Train, type Railway } from './Train';
import { setTrainService, type TrainService, type TrainStop } from './service';
import type { PlatformWait, PlatformWaitRide } from '../platformWait';

export { DWELL_SECONDS, TRAIN_KEEPS_BACK, TRAIN_STOPS_SHORT } from './Train';

/**
 * The park railway, and the two trains on it.
 *
 * A loop round the edge of the park, calling at two stations, with **two
 * trains** on it (Jim, 19 Dec 2026: *"make it so there are two trains on the
 * train track, starting opposite from each other. Make the trains different
 * colours and one of them should be blue and yellow"*): the red engine with
 * lemon, mint and lilac carriages, and a blue-and-yellow one, starting half
 * the loop apart and going the same way. Each is a {@link Train}; this owns the
 * line they share — the track, the stations, the bridges, the fence — and the
 * question of who is standing on it, which both trains stop for.
 *
 * **They never meet.** Each stops at every station and for anybody on the
 * line, so the gap between them changes; a train whose nose comes within
 * `TRAIN_KEEPS_BACK` of the back of the one ahead holds back, or waits at its
 * station, until it has drawn away ({@link gapAhead}).
 *
 * **You** get on by standing on a platform when a train comes in
 * (`platformWait`) — whichever train it is — and off by the "Get off" chip,
 * a hop, or ending the ride.
 */

/** Shared empty list: "nothing you can do with this train from here, just now". */
const NO_ACTIONS: readonly ZoneAction[] = [];
/**
 * **How far over the train's highest top a body's feet may be and still be on
 * the line**, metres: a body standing on its funnel's rim is on it, one on a
 * bridge's deck over it is not (every soffit clears the train by
 * `RIDER_HEADROOM`, 0.4 m, and more).
 */
const ON_TOP_SLACK = 0.05;

/** Something the train must not run into — her, or something following her — at its feet, with its body's radius. */
export interface OnTheLine {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
}

export class ParkTrain implements GameSystem, TrainService, Railway {
  readonly name = 'parkTrain';
  readonly group = new Group();

  readonly route: TrainRoute;
  readonly stations: Station[] = [];
  readonly stops: TrainStop[] = [];
  /**
   * **The trains on the line**: the red one, which starts standing at the
   * first station, and the blue-and-yellow one, half the loop ahead of it.
   */
  readonly trains: readonly Train[];
  /** Which of each stop's places to wait a child of the crowd holds — see {@link claimWait}. */
  private readonly waitsTaken: boolean[][] = [];
  /** The level crossings — exported so `check:park` knows where feet may cross. */
  readonly crossings: readonly LevelCrossing[] = [];
  /** The bridge built at every crossing (issue #116, Decision 8) — exported
   * so `check:park`, `NavGrid` and `PoiGraph` can all route across them. */
  readonly bridges: readonly Bridge[] = [];
  /** Takes the bridges out of the level-of-detail choice (`bridgeLod.ts`). */
  private readonly forgetBridgeLevels: () => void = () => {};

  /**
   * The first-person view from her seat (Decision 4 C2), built on C1's shared
   * {@link RideCamera}. One view, mounted in whichever train she boards
   * (`Train.requestBoard`). Created lazily in {@link attachPlayer} because it
   * attaches pointer listeners, and the headless park has no DOM and no player.
   */
  rideView: RideCamera | null = null;
  /** Game wires this: entered/left first person, wrap it in the iris. */
  onRideChange: ((riding: boolean) => void) | null = null;

  /** 0 by day, 1 at night. Set by `World`, like the fountain's. */
  nightFactor = 0;

  /** The arms along the platforms' edges, up while a train is near. */
  readonly barriers: Barriers;
  private readonly track: Track;
  /**
   * **One headlight for the whole railway**, in the engine nearer her. A real
   * light costs every lit fragment in the park (`FairyLights`' ration), so a
   * second train does not get a second one: the one she can see the beam of
   * carries it.
   */
  private readonly headlight: PointLight;
  /**
   * Ahead of the train beside a platform, how far off the line's middle a body
   * is in its way, metres: the engine's widest as drawn (the cab's eaves,
   * `trainBodies.ts`) and a hand.
   */
  readonly platformAhead: number;
  /** The highest any car stands, car-local metres: a body's feet up to this (and {@link ON_TOP_SLACK}) are on a train. */
  private readonly trainTop: number;
  private readonly physics: Physics;

  /** Everyone the trains stop for: asked every frame ({@link keepClearOf}). */
  private readonly clearOf: (() => Iterable<OnTheLine>)[] = [];
  /** Her line — see {@link attachParade}. */
  private parade: { standing(): Iterable<Readonly<Vector3>> } | null = null;
  /** Allocated once each: an action list is immutable and is rebuilt every frame otherwise. */
  private readonly getOffActions = new Map<Platform, (readonly ZoneAction[])[]>();
  /** This frame's game clock, kept so {@link requestBoard} can stamp a boarding from outside the frame. */
  private boardedAtElapsed = 0;
  /**
   * Boarding by standing on a platform (Jim, 17 Dec 2026: *"just entering the
   * platform should be enough"*, *"no explicit ride button"*). Given by
   * `World`, which owns the camera and the labels; `null` until then.
   */
  platformWait: PlatformWait | null = null;
  /** What the railway answers {@link platformWait} each frame. */
  private readonly platformRide: PlatformWaitRide = {
    onPlatform: (player) => this.stations.some((station) => standsOn(station, player)),
    tryBoard: () => this.requestBoard(),
  };

  private player: Player | null = null;
  private readonly point = new Vector3();
  private readonly tangent = new Vector3();
  /** Where she stands, for {@link lookout}. */
  private readonly standing = new Vector3();

  constructor(
    physics: Physics,
    clearTreesNear?: (x: number, z: number, radius: number) => number,
    hasFellableTreeNear?: (x: number, z: number, radius: number) => boolean,
  ) {
    this.group.name = 'park-train';
    this.physics = physics;

    this.route = TRAIN_PLAN.route;
    this.track = buildTrack(this.route);
    this.group.add(this.track.group);

    // Level crossings first (they come out of the solved curve and the drawn
    // paths) — each one gets a bridge, below, and the fence gaps only for
    // boarding at a station now (whose spots were fixed in `train/plan.ts`).
    this.crossings = computeCrossings(
      this.route,
      TRAIN_PLAN.stations.map((station) => station.distance),
    );

    // --- the stations ----------------------------------------------------
    // Planned in `train/plan.ts`; only *built* here — and built **before** the
    // bridges, not after: a station's canopy posts are solid as drawn, and the
    // bridge footprint search below asks the physics world for exactly this
    // kind of thing (issues #317, #319).
    for (const planned of TRAIN_PLAN.stations) {
      const station = new Station(
        {
          index: planned.index,
          name: planned.name,
          accent: planned.accent,
          distance: planned.distance,
        },
        this.route,
        physics,
      );
      this.stations.push(station);
      this.group.add(station.group);
      for (const platform of station.platforms) {
        this.stops.push({
          index: this.stops.length,
          station: planned.index,
          name: planned.name,
          x: platform.standX,
          z: platform.standZ,
          waitX: platform.waitX,
          waitZ: platform.waitZ,
          waits: platform.waits,
        });
        this.waitsTaken.push(platform.waits.map(() => false));
      }
    }

    // A bridge at every crossing (issue #116, Decision 8) — built before the
    // fence, which needs to know where every deck stands. `collision` is handed
    // in as `real` (issues #317, #319), so the footprint search backtracks
    // against what is actually there.
    const built = buildBridges(this.route, this.crossings, {
      physics,
      railCorridorDistance: distanceToRailCorridor,
      ...(clearTreesNear ? { clearTreesNear } : {}),
      ...(hasFellableTreeNear ? { hasFellableTreeNear } : {}),
    });
    this.bridges = built.bridges;
    this.forgetBridgeLevels = built.forgetLevels;
    this.group.add(built.group);
    // **Each bridge is its own drawn faces, as a mesh** — deck, ramps, parapets,
    // masonry and the tunnel open. The line runs on under it.
    for (const bridge of built.solids) physics.solid(bridge, 'mesh', 'railway bridge');
    // **The track's stone bed is solid as drawn**: a hand's height off the
    // ground, so she steps up onto it if she hops the fence and walks the line.
    for (const bed of this.track.beds) physics.solid(bed, 'mesh', 'railway ballast');

    // --- the trains ------------------------------------------------------
    // The red one starts standing at the first station, so the first thing a
    // child sees is a train waiting for them; the blue-and-yellow one half the
    // loop ahead of it, running, the same way round.
    const first = this.stations[0];
    const red = new Train(this, physics, RED_LIVERY, (first?.distance ?? 0) + STOP_OFFSET, first ? 0 : null);
    const blue = new Train(this, physics, BLUE_YELLOW_LIVERY, red.distance + this.route.length / 2, null);
    this.trains = [red, blue];
    for (const train of this.trains) {
      for (const car of train.cars) this.group.add(car.root);
      this.group.add(train.group);
    }
    // --- the fence (Decision 4 §6: keeping feet off the track) -------------
    // Built last of all the trackside furniture, so it can seam around every
    // bridge and gap for every platform; and after the trains, since a
    // platform's barriers, which it comes in to, keep clear of the engine.
    const engine = { half: Math.max(...this.trains.map((train) => train.widest)), long: LOCO_LENGTH / 2 };
    const lines = new Map(this.stations.flatMap(({ platforms }) => platforms.map((platform) => [platform, barrierLine(platform, this.route, engine)] as const)));
    this.group.add(
      buildRailFence(
        this.route,
        physics,
        this.bridges,
        this.stations.map(({ distance, platforms }) => ({ distance, platforms: platforms.map((platform) => ({ side: platform.side, posts: lines.get(platform)!.posts })) })),
      ),
    );

    this.barriers = new Barriers(this.stations, lines, this.route, physics);
    this.barriers.settle(this.trains);
    this.group.add(this.barriers.group);
    this.trainTop = Math.max(...this.trains.map((train) => train.top));
    this.platformAhead = Math.max(...this.trains.map((train) => train.widest)) + PLATFORM_HAND;

    this.headlight = new PointLight(PALETTE.fairyWarm, 0, 16, 1.7);
    this.headlight.name = 'train-headlight';
    this.headlight.position.set(0, CAR_FLOOR_Y + 0.35, LOCO_LENGTH / 2 + 0.3);
    red.carryHeadlight(this.headlight);

    setTrainService(this);
  }

  /** Her, once given — what a {@link Train} asks of its railway. */
  get rider(): Player | null {
    return this.player;
  }

  /**
   * **How far `train`'s nose is behind the back of the nearest other train
   * ahead of it on the loop**, metres, or `Infinity` with no other train. The
   * one answer both trains keep their distance by (`Train.drive`).
   */
  gapAhead(train: Train): number {
    const nose = train.noseDistance();
    let gap = Infinity;
    for (const other of this.trains) {
      if (other === train) continue;
      gap = Math.min(gap, this.route.forwardGap(nose, other.tailDistance()));
    }
    return gap;
  }

  /** The train waiting for the platform `train` stands at, or `null` — `train` then does not stand there long (`Train.movesUp`). */
  behind(train: Train): Train | null {
    const stop = train.stoppedAt();
    return stop === null ? null : (this.trains.find((other) => other !== train && other.waitsFor(stop)) ?? null);
  }

  /**
   * **The trains stop for her** (Jim, 19 Oct 2026: *"jumping onto the train
   * tracks sounds ok so long as the train stops if there's someone on the
   * tracks"*). `bodies` is asked every frame for everyone who may be on the
   * line, and when any of them is on the line ahead of a train, within its
   * stopping distance, that train brakes smoothly to stand `TRAIN_STOPS_SHORT`
   * short of them, toots, waits, and moves on once the line is clear. One
   * owner — `Train.wayAhead` — and nothing else in the game decides it.
   */
  keepClearOf(bodies: () => Iterable<OnTheLine>): void {
    this.clearOf.push(bodies);
  }

  /**
   * **Her line, for the trains to look out for** — given by
   * `World.attachParade`. One riding with her is aboard, and a train never
   * waits for anybody aboard it.
   */
  attachParade(parade: { standing(): Iterable<Readonly<Vector3>> }): void {
    this.parade = parade;
  }

  /**
   * **Is a body standing here on the line?** — within reach of the line's
   * middle, down on the track bed or up on a train, never on a bridge's deck
   * over it. Asked from outside too: her line, coming back out of her
   * backpack, forms up off it (`Parade`).
   */
  onTheLine(x: number, y: number, z: number, radius: number): boolean {
    return this.lineAt(x, y, z, radius) !== null;
  }

  /**
   * **Is a body down on the track itself** — on the line, and not on a
   * platform beside it: a child of the crowd pushed off a platform's edge, who
   * must be got off it (`NpcSystem.offTheLine`).
   */
  downOnTheLine(x: number, y: number, z: number, radius: number): boolean {
    const near = this.nearLine(x, y, z);
    return near !== null && !near.onPlatform && near.lateral <= ON_THE_LINE + radius;
  }

  private lineAt(x: number, y: number, z: number, radius: number): number | null {
    const near = this.nearLine(x, y, z);
    if (!near) return null;
    return near.lateral > (near.onPlatform ? this.platformAhead : ON_THE_LINE) + radius ? null : near.at;
  }

  private readonly nearScratch = { at: 0, lateral: 0, onPlatform: false };

  /**
   * Where along the route a body near the line is, metres, how far from its
   * middle, and whether it stands on a platform — `null` only above or below
   * the line's level.
   *
   * **Measured in the frame a train stands in, never in world `y`.** The
   * railway lies on the planet and its cars lean with it, so where along the
   * line a body is and how far off it are asked down the planet's radius
   * through the body, and how high it is, up on a car, in that car's own frame
   * (check:solids-line, #895, seed 5).
   */
  nearLine(x: number, y: number, z: number): { at: number; lateral: number; onPlatform: boolean } | null {
    const cy = y + GROUND_SPHERE_RADIUS;
    const reach = Math.hypot(x, cy, z);
    // Where along the line she is, to the centimetre: the route's nearest
    // sample, then onto the line itself along its tangent there.
    let at = this.route.distanceNear(x, z);
    let scale = 1;
    for (let k = 0; k < 3; k += 1) {
      this.route.pointAt(at, this.point);
      scale = planetRadiusAt(this.point.x, this.point.y, this.point.z) / reach;
      this.route.tangentAt(at, this.tangent);
      at = this.route.wrap(at + (x * scale - this.point.x) * this.tangent.x + (z * scale - this.point.z) * this.tangent.z);
    }
    this.route.pointAt(at, this.point);
    const rails = planetRadiusAt(this.point.x, this.point.y, this.point.z);
    // Feet anywhere from the track bed up to a train's highest top — on the
    // line, beside it, or up on a train — and never a bridge's deck.
    const over = this.heightOnCar(at, x, y, z) ?? reach - rails;
    if (over > this.trainTop + ON_TOP_SLACK || over < -1.5) return null;
    scale = rails / reach;
    const near = this.nearScratch;
    near.at = at;
    near.lateral = Math.hypot(x * scale - this.point.x, cy * scale - GROUND_SPHERE_RADIUS - this.point.y, z * scale - this.point.z);
    // The deck's own top in her column: a platform leans with the planet (#805).
    near.onPlatform = this.stations.some((station) => station.covers(x, z) && y >= station.surfaceYAt(x, z) - 0.05);
    return near;
  }

  /** How high `(x, y, z)` is in the frame of whichever train's car spans `at` — `null` where none does. */
  private heightOnCar(at: number, x: number, y: number, z: number): number | null {
    for (const train of this.trains) {
      const over = train.heightOnCar(at, x, y, z);
      if (over !== null) return over;
    }
    return null;
  }

  /** Everybody the trains look out for: her, her line, and whoever else {@link keepClearOf} was given. */
  *lookout(): Iterable<OnTheLine> {
    const player = this.player;
    // Where she stands, not where she is drawn: mid-jump on its roof she is
    // on its roof (`Player.feetSurfaceAt`).
    if (player && !player.riding) {
      const stands = player.feetSurfaceAt(this.standing);
      yield { x: stands.x, y: stands.y, z: stands.z, radius: PLAYER_RADIUS };
    }
    if (this.parade) for (const at of this.parade.standing()) yield { x: at.x, y: at.y, z: at.z, radius: PARADE_MEMBER_RADIUS };
    for (const source of this.clearOf) yield* source();
  }

  /**
   * One zone per platform, each offering whatever a train can do for you
   * *right now*. Only ever "Get off", while she rides and her train stands at
   * that platform: getting on is standing on the platform ({@link platformWait}).
   */
  interactZones(): InteractZone[] {
    return this.stations.flatMap((station, index) =>
      station.platforms.map((platform) => ({
        ...platform.interactZone(),
        actions: () => this.stationActions(index, platform),
      })),
    );
  }

  /** The platforms' tap areas, for the flower scatter to keep its blooms out of. */
  stationTapAreas(): readonly { x: number; z: number; pickRadius: number }[] {
    return this.stations.flatMap(({ platforms }) => platforms.map((platform) => {
      const zone = platform.interactZone();
      return { x: zone.x, z: zone.z, pickRadius: zone.pickRadius };
    }));
  }

  /** "Get off" on to this platform, or nothing. Nothing to press to get on (Jim, 17 Dec 2026). */
  private stationActions(index: number, platform: Platform): readonly ZoneAction[] {
    const train = this.trains.find((each) => each.canAlightAt(index));
    if (!train) return NO_ACTIONS;
    const actions = this.getOffActions.get(platform) ?? [];
    this.getOffActions.set(platform, actions);
    return (actions[this.trains.indexOf(train)] ??= [
      { id: PRIMARY_ACTION, label: 'Get off', glyph: 'hand', run: () => train.requestAlight(platform) },
    ]);
  }

  /**
   * "Get on, please" — asked every frame she waits on a platform
   * ({@link platformWait}), and true once she is aboard: whichever train is
   * standing at the platform she is on.
   */
  requestBoard(): boolean {
    const player = this.player;
    if (!player) return false;
    return this.trains.some((train) => train.requestBoard(player, this.boardedAtElapsed, (station) => standsOn(station, player)));
  }

  /** The train she is on, or `null`. */
  get ridden(): Train | null {
    return this.trains.find((train) => train.isRiding) ?? null;
  }

  /** True while she is aboard either train. */
  get isRiding(): boolean {
    return this.ridden !== null;
  }

  /**
   * "Let me off", any time: Escape, Start, B, Backspace or the touch screen's
   * ✕ on the screen, read as one press by `Game.tick` (`Train.endRide`).
   */
  endRide(): void {
    this.ridden?.endRide();
  }

  /** "Get off, please." Ignored while her train is moving. */
  requestAlight(): void {
    this.ridden?.requestAlight();
  }

  // --------------------------------------------------------------- the frame

  update(context: FrameContext): void {
    const { dt } = context;
    this.boardedAtElapsed = context.elapsed;
    if (dt <= 0) return;

    for (const train of this.trains) {
      train.drive(dt, context.playerPosition);
      train.placeCars();
    }
    this.barriers.update(dt, this.trains);
    this.platformWait?.update(this.platformRide);
    for (const train of this.trains) train.updateRider(context);
    this.updateEffects(context);
  }

  /**
   * Carries the children who are aboard either train. Called from `World`
   * **before** `NpcSystem.update`. A seat number is the train's own seat plus
   * {@link SEATS_PER_TRAIN} for each train before it.
   */
  carryPassengers(characters: readonly NpcCharacter[]): void {
    this.trains.forEach((train, t) => train.carryPassengers(characters, t * SEATS_PER_TRAIN));
  }

  dispose(): void {
    setTrainService(null);
    this.platformWait?.dispose();
    this.forgetBridgeLevels();
    this.track.dispose();
    for (const train of this.trains) train.dispose();
  }

  // ------------------------------------------------------------ TrainService

  nearestStop(x: number, z: number): TrainStop | null {
    let best: TrainStop | null = null;
    let bestDistance = Infinity;
    for (const stop of this.stops) {
      const distance = (stop.x - x) ** 2 + (stop.z - z) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = stop;
      }
    }
    return best;
  }

  claimSeat(at: number): number | null {
    const stop = this.stops[at]?.station ?? -1;
    for (let t = 0; t < this.trains.length; t += 1) {
      const seat = this.trains[t]!.claimSeat(stop);
      if (seat !== null) return t * SEATS_PER_TRAIN + seat;
    }
    return null;
  }

  /** The train a seat number is on, and its own seat on it. */
  private seatOn(seat: number): { train: Train; local: number } | null {
    const train = this.trains[Math.floor(seat / SEATS_PER_TRAIN)];
    return train ? { train, local: seat % SEATS_PER_TRAIN } : null;
  }

  seatValid(seat: number): boolean {
    const on = this.seatOn(seat);
    return on !== null && on.train.seatValid(on.local);
  }

  stoppedAt(seat: number): number | null {
    return this.seatOn(seat)?.train.stoppedAt() ?? null;
  }

  leaveSeat(seat: number): void {
    const on = this.seatOn(seat);
    on?.train.leaveSeat(on.local);
  }

  claimWait(stop: number): number | null {
    const taken = this.waitsTaken[stop];
    if (!taken) return null;
    const free = taken.indexOf(false);
    if (free < 0) return null;
    taken[free] = true;
    return free;
  }

  releaseWait(stop: number, wait: number): void {
    const taken = this.waitsTaken[stop];
    if (taken && wait >= 0 && wait < taken.length) taken[wait] = false;
  }

  wayOff(x: number, z: number, radius: number): { readonly x: number; readonly z: number } {
    const at = this.route.distanceNear(x, z);
    this.route.pointAt(at, this.point);
    this.route.tangentAt(at, this.tangent);
    // Square off the line, out past its fence, on either side; the side she
    // is on first.
    const acrossX = this.tangent.z;
    const acrossZ = -this.tangent.x;
    const onSide = (x - this.point.x) * acrossX + (z - this.point.z) * acrossZ >= 0 ? 1 : -1;
    const out = FENCE_OFFSET + FENCE_HALF_THICKNESS + radius + 0.3;
    for (const side of [onSide, -onSide]) {
      const ox = this.point.x + acrossX * side * out;
      const oz = this.point.z + acrossZ * side * out;
      const y = terrainHeight(ox, oz);
      if (
        this.physics.groundClear(ox, oz, radius, KID_HEIGHT) &&
        PARK_BOUNDARY.distanceToEdge(ox, oz) >= radius &&
        !this.onTheLine(ox, y, oz, radius)
      ) {
        return { x: ox, z: oz };
      }
    }
    // Hemmed in either side: the nearest platform's waiting spot.
    let best = { x: this.stops[0]?.waitX ?? x, z: this.stops[0]?.waitZ ?? z };
    let nearest = Infinity;
    for (const stop of this.stops) {
      const gap = Math.hypot(stop.waitX - x, stop.waitZ - z);
      if (gap < nearest) {
        nearest = gap;
        best = { x: stop.waitX, z: stop.waitZ };
      }
    }
    return best;
  }

  // ------------------------------------------------------------ the player

  /** Given the player once, by `World.attachPlayer`. */
  attachPlayer(player: Player): void {
    this.player = player;
    // The eye rides her seat: a mount parented into each train's carriage at
    // the seat's local spot, so three.js composes the motion. One view, moved
    // into whichever train she boards.
    this.rideView = new RideCamera({ startPitch: -0.05 });
    for (const train of this.trains) {
      const mount = train.makeSeatMount();
      if (mount && train === this.trains[0]) this.rideView.mountOn(mount, RIDER_EYE);
    }
  }

  // ------------------------------------------------------------- the trimmings

  private updateEffects(context: FrameContext): void {
    const { dt, playerPosition } = context;
    const lit = clamp01(this.nightFactor);
    const glow = 0.32 + lit * 0.68;
    for (const train of this.trains) train.updateEffects(dt, glow);
    // The one headlight goes with her train, or else the engine nearer her.
    let nearest = this.ridden;
    if (!nearest) {
      let best = Infinity;
      for (const train of this.trains) {
        const gap = train.distanceTo(playerPosition.x, playerPosition.z);
        if (gap < best) {
          best = gap;
          nearest = train;
        }
      }
    }
    nearest?.carryHeadlight(this.headlight);
    this.headlight.intensity = lit * 7;
    for (const station of this.stations) {
      for (const lamp of station.lamps) lamp.color.setScalar(glow);
    }
  }
}

/** How far her feet may be off a platform's deck and still be standing on it, metres. */
const ON_DECK = 0.5;

/** Is she standing on this platform's deck? */
function standsOn(station: Station, player: Player): boolean {
  const { x, y, z } = player.position;
  return station.covers(x, z) && Math.abs(y - station.surfaceYAt(x, z)) <= ON_DECK;
}

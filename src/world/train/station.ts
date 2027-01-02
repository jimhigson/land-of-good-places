import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  type Matrix4,
  Mesh,
  type MeshToonMaterial,
  type Object3D,
  SphereGeometry,
  Vector3,
} from 'three';
import { PALETTE } from '../../core/palette';
import { woodTexture } from '../../core/textures';
import { toonMaterial, GLOW } from '../../art/style/materials';
import { ART } from '../../art/style/artPalette';
import { CHILD_FOOTPRINT, TALLEST_CHILD_HEIGHT } from '../../art/models/kid';
import { createStationSign } from '../../art/models/stationSign';
import { CAMERA_FACING_YAW } from '../../core/constants';
import { standOnSphere, terrainHeight } from '../terrain';
import type { Physics } from '../../physics/Physics';
import type { InteractZone } from '../interact';
import { DrawnPlate } from '../drawnPlate';
import type { TrainRoute } from './route';
import { PLATFORM_LENGTH, PLATFORM_OFFSET } from './clearance';

/**
 * A little station: a platform, a stripy canopy, lamps, a bench, and its
 * badge up on the canopy (`art/models/stationSign.ts`).
 *
 * Two stations, at opposite ends of the loop, each with a platform on both
 * sides of the track (Jim, 1 January 2027), so a child walks up to one from
 * wherever she is. The badge stands on the one nearer the middle of the park.
 *
 * Everything here is solid as drawn: she walks up onto the platform, sits on
 * the bench and bumps the canopy posts, and a jump meets the roof.
 */

/**
 * How high the platform stands, in its own frame: its deck's top over the
 * ground at the stand point, along the up there.
 *
 * Has to stay under `BUILDING_STEP_UP` (0.62) *including* the roll of the
 * ground under it, or a child walks into the side of it and stops. 0.34 leaves
 * room for a quarter-metre of hillside.
 */
export const PLATFORM_HEIGHT = 0.34;

export const PLATFORM_WIDTH = 2.6;

/** Where the railway's fence ends beside a platform: in from the edge, and off its end, metres. */
const FENCE_IN = 0.4;
const FENCE_OFF_END = 0.2;

/**
 * How much of {@link PLATFORM_WIDTH} the painted edge stripe takes.
 *
 * One constant rather than a `0.3` in the stripe's size and a `0.15` in its
 * position: the deck now has to stop exactly where the stripe starts, so three
 * places have to agree, and CLAUDE.md's most common bug in this repo is two
 * definitions of one thing kept in step by hand.
 */
const STRIPE_WIDTH = 0.3;

const BENCH_LENGTH = 2.0;
const BENCH_ALONG = -1.4;
const BENCH_SEAT_DEPTH = 0.52;
const BENCH_SEAT_THICKNESS = 0.1;
const BENCH_SEAT_IN = 0.55;
const BENCH_SEAT_Y = 0.42;
const BENCH_BACK_DEPTH = 0.1;
const BENCH_BACK_HEIGHT = 0.44;
const BENCH_BACK_IN = 0.32;
const BENCH_BACK_Y = 0.66;

/** The awning: wider than the platform, set towards the track, tipped to shed rain. */
const ROOF_WIDTH = PLATFORM_WIDTH + 0.5;
const ROOF_THICKNESS = 0.16;
const ROOF_OFFSET = 0.1;
const ROOF_TILT = 0.06;
/**
 * How much the planet's lean could take off the room under the canopy at a
 * station's far end, metres — measured 0.04 on seed 5 while the walk surface
 * was flat. Since #805 she walks the deck where it is drawn, parallel to the
 * roof, so the lean takes nothing off and this is spare headroom; kept, so
 * the canopy stands where it always has.
 */
const CANOPY_LEAN_ALLOWANCE = 0.1;
/**
 * **The highest thing a child can stand on under the canopy, over the deck**:
 * the bench's back, not its seat. Jim, 8 December 2026: *"she may stand on
 * anything she can climb"* — the seat is a 0.47 m step and the back a further
 * 0.41 m, so she climbs both and stands on the back's top, 0.88 m up, on her
 * rounded body's balance (`check:solids` clause 13 finds her there, at both
 * stations, with 2.73 m of room under a roof built for a child on the seat).
 */
const BENCH_STAND_TOP = BENCH_BACK_Y + BENCH_BACK_HEIGHT / 2;
/**
 * **The canopy's height over the platform, at its middle** — high enough that
 * the tallest child the park builds (`TALLEST_CHILD_HEIGHT`, hat and hair)
 * stands on the highest part of the bench under it ({@link BENCH_STAND_TOP})
 * with daylight over her hat, at the roof's low edge, tilt and lean and all. It
 * was 2.9 m: once she could step up onto the bench, her party hat came up
 * through the roof (QA on PR #742); then 3.75 m, derived from the seat — and
 * her hat came up through it again once she could climb on to the back (9 Dec
 * 2026, #891: 2.73 m of room against 2.97 m). Derived, so a taller hat raises
 * the roof rather than going through it, and so is a taller bench.
 */
const CANOPY_HEIGHT =
  BENCH_STAND_TOP + TALLEST_CHILD_HEIGHT + 0.05 + ROOF_THICKNESS / 2 + (ROOF_WIDTH / 2) * Math.sin(ROOF_TILT) + CANOPY_LEAN_ALLOWANCE;

/** The bench at the back of the sheltered end: its seat and its back, in from the platform's back edge. */
/**
 * The waiting spots ({@link Station.waits}): 0.45 m behind the platform's
 * middle line, along it towards the open end — the canopy's posts stand at
 * −2.6 and −0.2 along and the bench from −2.4 to −0.4, so the open end is the
 * only clear stretch. With the crowd's arrival radius (0.6 m, `trainTrip.ts`)
 * a child waits at least 2.0 m from the line's middle: her body a metre clear
 * of the engine's eaves.
 *
 * Two of them, a child's width ({@link CHILD_FOOTPRINT}) apart, the far one
 * first: 2.7 m along, the child's body (`CHILD_FOOTPRINT / 2`) ending at the
 * platform's end (`PLATFORM_LENGTH / 2`), and 0.9 m along, her collision circle
 * (`NPC_RADIUS`, 0.5 m) 0.49 m clear of the post's (0.22 m, at −0.2 along and
 * 0.95 across). One child to a spot (`TrainService.claimWait`):
 * two sent to one spot pushed each other, and the first there was shoved a
 * metre across the platform and off its edge onto the track, where the train she
 * was waiting for stood for her.
 *
 * The nearer spot is 1.0 m from where the player's chip stands her ({@link
 * Station.standX}). She is not shoved while she stands still, so a child walking
 * up to it is held 1.52 m from her (`NpcSystem.PLAYER_SEPARATION`) — 0.5 m
 * short of the spot, inside the 0.6 m that counts as arrived: she waits there,
 * and does not walk into the player's back for a minute.
 */
const WAIT_ACROSS = 0.45;
const WAIT_ALONG = 2.7;
const WAIT_ALONGS: readonly number[] = [WAIT_ALONG, WAIT_ALONG - CHILD_FOOTPRINT];


/**
 * **Which drawn part of a station a mesh is** — `'deck'`, `'stripe'` (the
 * painted edge, which is the rest of the deck's width) or `'bench seat'` —
 * kept in `userData` under this key so a measure can find the drawn deck and
 * seat in the built scene (`test/procgen/invariants.ts`'s
 * `stationPlatformsAreWalkedWhereTheyAreDrawn`). A tag rather than a name:
 * the meshes' names are what `check:coplanar`'s baseline keys them by.
 */
export const STATION_PART = 'stationPart';

/** The sheltered end: how much of the platform it covers, and where. */
const CANOPY_LENGTH = 3.4;
const CANOPY_CENTRE = -1.4;

export interface StationOptions {
  /** The platform across the track from the one on the park's side. */
  readonly far: boolean;
  readonly index: number;
  readonly name: string;
  readonly accent: number;
  /** Where on the loop it stands, in metres along the route. */
  readonly distance: number;
}

/** **A station: one stop, and a platform either side of the track.** What is asked of its stand is answered by the platform on the park's side. */
export class Station {
  readonly group = new Group();
  readonly name: string;
  readonly index: number;
  /** Distance along the route the train stops at. */
  readonly distance: number;
  /** The park's side first. */
  readonly platforms: readonly [Platform, Platform];
  readonly lamps: readonly MeshToonMaterial[];
  /** The badge, on the canopy of the park's side ({@link Platform.sign}). */
  readonly sign: Object3D;

  constructor(options: Omit<StationOptions, 'far'>, route: TrainRoute, physics: Physics) {
    this.name = options.name;
    this.index = options.index;
    this.distance = options.distance;
    this.platforms = [new Platform({ ...options, far: false }, route, physics), new Platform({ ...options, far: true }, route, physics)];
    this.lamps = this.platforms.flatMap(({ lamps }) => lamps);
    this.sign = this.platforms[0].sign!;
    for (const platform of this.platforms) this.group.add(platform.group);
  }

  get standX(): number { return this.platforms[0].standX; }
  get standZ(): number { return this.platforms[0].standZ; }
  get surfaceY(): number { return this.platforms[0].surfaceY; }

  /** World `y` of the drawn top of whichever deck is in this column, or nearer it. */
  surfaceYAt(x: number, z: number): number {
    return this.platformNear(x, z).surfaceYAt(x, z);
  }

  /** Is either deck's drawn top over this world column? */
  covers(x: number, z: number): boolean {
    return this.platforms.some((platform) => platform.covers(x, z));
  }

  /** The platform on this side of the track. */
  platformNear(x: number, z: number): Platform {
    const [a, b] = this.platforms;
    return Math.hypot(a.standX - x, a.standZ - z) <= Math.hypot(b.standX - x, b.standZ - z) ? a : b;
  }
}

export class Platform {
  /** Which side of the track it is on, going the train's way: 1 is the right. */
  readonly side: 1 | -1;
  /** The way she faces set down here: off the platform, with the track behind her. */
  readonly facing: number;
  private readonly far: boolean;
  readonly group = new Group();
  readonly name: string;
  readonly index: number;

  /** Distance along the route the train stops at. */
  readonly distance: number;

  /** Centre of the platform, where a child waits. */
  readonly standX: number;
  readonly standZ: number;

  /**
   * **Top of the platform at its stand point**, world `y` — where the chip
   * stands her and where she is set down off the train. The deck leans, so
   * anywhere else on it ask {@link surfaceYAt}.
   */
  readonly surfaceY: number;

  /**
   * **Where a child of the crowd waits for the train**: on the platform's open
   * end and back half — {@link WAIT_ACROSS} behind its middle line and
   * {@link WAIT_ALONG} along from its middle, clear of the canopy's posts and
   * the bench — so a child waiting is never in the way of the train she is
   * waiting for (it stops for anybody in its way: `ParkTrain.wayAhead`). The
   * first of {@link waits}.
   */
  readonly waitX: number;
  readonly waitZ: number;
  /**
   * **Every place to wait**, a child's width apart along the open end, the far
   * one first (`TrainStop.waits`): one child to a place, so no two are sent to
   * the same spot to push each other across the platform.
   */
  readonly waits: readonly { readonly x: number; readonly z: number }[];

  /** Lamp materials, brightened after dark. */
  readonly lamps: MeshToonMaterial[] = [];

  /**
   * **The station's badge on its canopy**, posts and all — what `Game` fades
   * out of her way when it stands between her and the camera, as the big
   * buildings do (`world/buildingOccluder.ts`): at seven metres up it can. One
   * to a station, on the park's side; `null` on the other.
   */
  readonly sign: Object3D | null;

  private readonly cosYaw: number;
  private readonly sinYaw: number;
  /**
   * **The station's drawing, as the group stands** — the group's own matrix
   * once it is yawed and leaned onto the sphere, which is its world matrix:
   * the group's parent, `ParkTrain.group`, is never moved. Its origin is the
   * ground at the stand point; its local +X runs across the platform and +Z
   * along it. One owner: the deck and the bench are drawn in it, and the
   * deck's top ({@link deck}) is read off it.
   */
  private readonly drawing: Matrix4;
  /** The deck's drawn top, read off {@link drawing} (#805, #832): where the train asks whether someone is up on the platform. */
  private readonly deck: DrawnPlate;

  constructor(options: StationOptions, route: TrainRoute, physics: Physics) {
    this.index = options.index;
    this.name = options.name;
    this.distance = options.distance;
    this.far = options.far;

    const centre = route.pointAt(options.distance, new Vector3());
    const tangent = route.tangentAt(options.distance, new Vector3());

    // The first platform goes on whichever side of the track faces the middle
    // of the park, and the far one on the other.
    //
    // Local +X of the station group maps to world (cos yaw, -sin yaw), which is
    // (tangent.z, -tangent.x): the track's right-hand side. `trackSide` is the
    // local X direction the *rails* end up in once the platform has moved off
    // the centre line, and everything below is placed relative to it.
    const rightX = tangent.z;
    const rightZ = -tangent.x;
    // Park to the right of the track means the platform goes right, which puts
    // the rails away to its left — hence the flip.
    const parkIsRight = rightX * -centre.x + rightZ * -centre.z >= 0;
    const trackSide = parkIsRight !== options.far ? -1 : 1;
    this.side = trackSide === -1 ? 1 : -1;
    this.facing = Math.atan2(rightX * this.side, rightZ * this.side);

    this.standX = centre.x - rightX * trackSide * PLATFORM_OFFSET;
    this.standZ = centre.z - rightZ * trackSide * PLATFORM_OFFSET;

    const ground = terrainHeight(this.standX, this.standZ);

    const yaw = Math.atan2(tangent.x, tangent.z);
    this.cosYaw = Math.cos(yaw);
    this.sinYaw = Math.sin(yaw);
    this.waits = WAIT_ALONGS.map((along) => this.local(-trackSide * WAIT_ACROSS, along));
    const wait = this.waits[0]!;
    this.waitX = wait.x;
    this.waitZ = wait.z;

    this.group.name = `train-station-${options.index}${options.far ? '-far' : ''}`;
    this.group.position.set(this.standX, ground, this.standZ);
    this.group.rotation.y = yaw;
    // The whole station is one group standing on one ground point, so leaning
    // the group leans the platform, the canopy, the benches and the sign
    // together — the cheapest correct answer, and the one to prefer whenever
    // the parts are already parented.
    standOnSphere(this.group);
    this.group.updateMatrix();
    this.drawing = this.group.matrix.clone();
    // Deck and stripe together: the stripe is the rest of the deck's width.
    this.deck = new DrawnPlate(this.drawing, { halfX: PLATFORM_WIDTH / 2, halfZ: PLATFORM_LENGTH / 2, top: PLATFORM_HEIGHT });
    this.surfaceY = this.deck.surfaceYAt(this.standX, this.standZ);

    this.sign = this.build(options, trackSide, yaw, physics);
  }

  /** A point in the station's own frame (`across`, `along`), at `stand + yawed local` — where its colliders are counted from. */
  private local(across: number, along: number): { x: number; z: number } {
    return {
      x: this.standX + across * this.cosYaw + along * this.sinYaw,
      z: this.standZ - across * this.sinYaw + along * this.cosYaw,
    };
  }

  /**
   * **Where the railway's fence comes in to this platform's ends**, the near
   * end to the train first: just off the deck, on the ground, at the edge its
   * barrier shuts ({@link FENCE_IN}) — so there is no way round the barrier.
   */
  get fenceFeet(): readonly [{ x: number; z: number }, { x: number; z: number }] {
    const across = -this.side * (PLATFORM_WIDTH / 2 - FENCE_IN);
    return [this.local(across, -(PLATFORM_LENGTH / 2 + FENCE_OFF_END)), this.local(across, PLATFORM_LENGTH / 2 + FENCE_OFF_END)];
  }

  /** **World `y` of the deck's drawn top in column `(x, z)`** — {@link DrawnPlate.surfaceYAt}. */
  surfaceYAt(x: number, z: number): number {
    return this.deck.surfaceYAt(x, z);
  }

  /** **Is the deck's drawn top over this world column?** — {@link DrawnPlate.covers}. */
  covers(x: number, z: number): boolean {
    return this.deck.covers(x, z);
  }

  /**
   * The platform as a tap target. `ParkTrain` adds the action — "Get off" —
   * because only the train knows whether it is standing here. Getting on is
   * standing on the platform (`world/platformWait.ts`).
   */
  interactZone(): Omit<InteractZone, 'actions'> {
    return {
      id: `train-station-${this.index}${this.far ? '-far' : ''}`,
      label: this.name,
      x: this.standX,
      y: this.surfaceY,
      z: this.standZ,
      pickRadius: 4.2,
      standX: this.standX,
      standZ: this.standZ,
      // Wider than the default three metres, and measured from the middle of a
      // 7.2 m platform: a child at either end of it, or sitting in the far
      // carriage, is still "at this station" as far as the chip is concerned.
      standRadius: 5.5,
      // Above everything else in the park, and only ever *while* the train is
      // standing here — a station with no train offers no actions at all, so it
      // is not selectable and the rank never comes up. The eight seconds it is
      // in are eight seconds when "Get on" beats the flower growing beside the
      // platform, which is exactly what QA found it losing to.
      selectRank: 1,
      // So that "Get off" is on screen while the ride owns her — see
      // `InteractZone.selectableWhileRiding`.
      selectableWhileRiding: true,
    };
  }

  // ---------------------------------------------------------------- internals

  /** `trackSide` is the local X direction the rails lie in; `yaw` is the group's own. Returns the sign. */
  private build(options: StationOptions, trackSide: number, yaw: number, physics: Physics): Object3D | null {
    const deckMaterial = toonMaterial(ART.cream);
    const edgeMaterial = toonMaterial(options.accent);
    const postMaterial = toonMaterial(PALETTE.wood);
    const roofMaterial = toonMaterial(options.accent);
    const boardMaterial = toonMaterial(0xffffff, { map: woodTexture(1, 1) });

    // --- the deck ------------------------------------------------------------
    // The deck stops where the edge stripe starts, rather than running the
    // platform's full width with the stripe laid on top of it.
    //
    // Flush is what the stripe used to be: a 0.3 m box whose outer face landed
    // *exactly* on the deck's own outer face, so 2.45 m² — the deck's whole
    // trackside face, 7.2 m × 0.34 m — was two surfaces in one plane at 1e-16 m,
    // on both stations. `ART_DIRECTION.md` §7's answer is to delete the face
    // that is never seen, and the deck's trackside face is never seen: the
    // stripe is in front of every square centimetre of it.
    //
    // So the two boxes abut instead of overlapping. They meet along one plane,
    // but their touching faces point *opposite* ways (culling draws one) and
    // their top faces share only an edge — which is how every tiled floor in
    // this game is built, and is not a finding. Nothing is nudged and nothing
    // moved: `covers()` still spans the full `PLATFORM_WIDTH`, because deck plus
    // stripe still add up to it.
    const deck = new Mesh(
      new BoxGeometry(PLATFORM_WIDTH - STRIPE_WIDTH, PLATFORM_HEIGHT, PLATFORM_LENGTH),
      deckMaterial,
    );
    deck.position.set(-trackSide * (STRIPE_WIDTH / 2), PLATFORM_HEIGHT / 2, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    deck.userData[STATION_PART] = 'deck';
    this.group.add(deck);

    // A painted stripe along the platform edge, the side the train comes to.
    const stripe = new Mesh(
      new BoxGeometry(STRIPE_WIDTH, PLATFORM_HEIGHT + 0.02, PLATFORM_LENGTH),
      edgeMaterial,
    );
    stripe.position.set(trackSide * (PLATFORM_WIDTH / 2 - STRIPE_WIDTH / 2), PLATFORM_HEIGHT / 2, 0);
    stripe.castShadow = false;
    stripe.receiveShadow = true;
    stripe.userData[STATION_PART] = 'stripe';
    this.group.add(stripe);
    // The deck she walks and the stripe at its edge, each the box it is drawn.
    physics.solid(deck, 'box', 'station platform');
    physics.solid(stripe, 'box', 'station platform');

    // --- canopy --------------------------------------------------------------
    // A shelter over one end of the platform, not a roof over all of it.
    //
    // The camera is fixed at 38° and the park has two stations on opposite
    // sides, so whichever way a full-length canopy faces, one of them ends up
    // with its roof between the camera and the child standing under it. Half a
    // platform of shelter reads exactly as well and always leaves somewhere to
    // watch the train come in from.
    //
    // Only the deck and the roof cast: every caster is drawn twice, and a
    // station's shadow is a slab and an awning. Nobody looks for the shadow of
    // a bench leg (ARCHITECTURE.md, *rendering notes*).
    const postGeometry = new CylinderGeometry(0.1, 0.12, CANOPY_HEIGHT, 8);
    // Along the back of the platform, so the canopy never stands between the
    // train and the child waiting for it.
    const postX = -trackSide * (PLATFORM_WIDTH / 2 - 0.35);
    for (const along of [-2.6, -0.2] as const) {
      const post = new Mesh(postGeometry, postMaterial);
      post.position.set(postX, PLATFORM_HEIGHT + CANOPY_HEIGHT / 2, along);
      post.castShadow = false;
      post.receiveShadow = true;
      this.group.add(post);
      // Solid as drawn, so nobody walks through the canopy support.
      physics.solid(post, 'hull', 'station canopy post');
    }

    const roof = new Mesh(
      new BoxGeometry(ROOF_WIDTH, ROOF_THICKNESS, CANOPY_LENGTH),
      roofMaterial,
    );
    roof.name = 'station-canopy';
    roof.position.set(trackSide * ROOF_OFFSET, PLATFORM_HEIGHT + CANOPY_HEIGHT, CANOPY_CENTRE);
    // Tipped down towards the track, the way a platform awning sheds rain.
    roof.rotation.z = trackSide * ROOF_TILT;
    roof.castShadow = true;
    roof.receiveShadow = true;
    this.group.add(roof);
    // A solid her head meets, tilt and all: far over it on the platform, but
    // a jump reaches it.
    physics.solid(roof, 'box', 'station canopy');

    // --- the sign ------------------------------------------------------------
    // The station's badge — the park railway's own roundel, its name on the
    // bar (Jim, 19 Dec 2026) — standing on the middle of the canopy's roof,
    // where it is seen from across the park and stands on nothing she walks.
    // Turned, as every sign in the park is, to face the one camera
    // (`CAMERA_FACING_YAW`) whichever way the station lies: in the group's own
    // frame that is the camera's yaw less the group's. Its posts sink half the
    // roof's thickness from its top at the middle, so they stay inside the
    // slab across the roof's tilt — 0.03 m either way at the posts' 0.55 m.
    const sign = options.far ? null : createStationSign(options.name, options.accent, ROOF_THICKNESS / 2);
    if (sign) {
      sign.root.position.set(trackSide * ROOF_OFFSET, PLATFORM_HEIGHT + CANOPY_HEIGHT + ROOF_THICKNESS / 2, CANOPY_CENTRE);
      sign.root.rotation.y = CAMERA_FACING_YAW - yaw;
      // A handle, so the browser's static passes leave it live and whole
      // (`world/staticBatch.ts`): it fades as itself, never as part of a batch.
      sign.root.userData.fadesOutOfHerWay = true;
      this.group.add(sign.root);
      for (const part of sign.solids) physics.solid(part.drawn, part.shape, part.what);
    }

    // Scalloped valance along the front — the one detail that turns a slab of
    // roof into a seaside station.
    const valance = new Mesh(
      new BoxGeometry(0.12, 0.34, CANOPY_LENGTH),
      toonMaterial(ART.cream),
    );
    valance.position.set(
      trackSide * (PLATFORM_WIDTH / 2 + 0.14),
      PLATFORM_HEIGHT + CANOPY_HEIGHT - 0.2,
      CANOPY_CENTRE,
    );
    valance.castShadow = false;
    this.group.add(valance);
    physics.solid(valance, 'box', 'station canopy');

    // --- bench ---------------------------------------------------------------
    const benchSeat = new Mesh(new BoxGeometry(BENCH_SEAT_DEPTH, BENCH_SEAT_THICKNESS, BENCH_LENGTH), boardMaterial);
    benchSeat.position.set(-trackSide * (PLATFORM_WIDTH / 2 - BENCH_SEAT_IN), PLATFORM_HEIGHT + BENCH_SEAT_Y, BENCH_ALONG);
    benchSeat.castShadow = false;
    benchSeat.receiveShadow = true;
    benchSeat.userData[STATION_PART] = 'bench seat';
    this.group.add(benchSeat);

    const benchBack = new Mesh(new BoxGeometry(BENCH_BACK_DEPTH, BENCH_BACK_HEIGHT, BENCH_LENGTH), boardMaterial);
    benchBack.position.set(-trackSide * (PLATFORM_WIDTH / 2 - BENCH_BACK_IN), PLATFORM_HEIGHT + BENCH_BACK_Y, BENCH_ALONG);
    benchBack.castShadow = false;
    this.group.add(benchBack);
    // Seat and back as drawn. Her body cannot stand clear of the back on a
    // 0.52 m seat, but a capsule stands on the seat's front edge (9° off level).
    physics.solid(benchSeat, 'box', 'station bench');
    physics.solid(benchBack, 'box', 'station bench');

    for (const along of [-2.3, -0.5] as const) {
      const leg = new Mesh(new BoxGeometry(0.44, 0.42, 0.12), postMaterial);
      leg.position.set(-trackSide * (PLATFORM_WIDTH / 2 - 0.55), PLATFORM_HEIGHT + 0.21, along);
      leg.castShadow = false;
      this.group.add(leg);
    }

    // The little name board on its post went on 28 July 2026 (family ruling:
    // in-world signs were hard to read). The name came back, large, on the
    // badge on the canopy (above): Jim asked for it, 19 Dec 2026.

    // --- lamps ---------------------------------------------------------------
    for (const along of [-2.6, -0.2] as const) {
      const lampMaterial = toonMaterial(PALETTE.fairyWarm, { glow: GLOW });
      const lamp = new Mesh(new SphereGeometry(0.15, 10, 5), lampMaterial);
      lamp.position.set(postX, PLATFORM_HEIGHT + CANOPY_HEIGHT - 0.32, along);
      // Its colour follows the dusk (`ParkTrain`): a handle, so the browser's
      // static passes leave it live (`world/staticBatch.ts`).
      lamp.userData.glows = true;
      this.group.add(lamp);
      this.lamps.push(lampMaterial);
    }
    return sign?.root ?? null;
  }
}

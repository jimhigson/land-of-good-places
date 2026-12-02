import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { PALETTE } from '../../core/palette';
import { woodTexture } from '../../core/textures';
import { toonMaterial } from '../../art/style/materials';
import { ART } from '../../art/style/artPalette';
import { CHILD_FOOTPRINT, TALLEST_CHILD_HEIGHT } from '../../art/models/kid';
import { solidInFrame, standOnSphere, terrainHeight } from '../terrain';
import type { CollisionWorld } from '../Collision';
import type { InteractZone } from '../interact';
import type { MovingPlatform } from '../building/surfaces';
import type { TrainRoute } from './route';
import { PLATFORM_LENGTH } from './clearance';

/**
 * A little station: a platform, a stripy canopy, lamps and a bench.
 *
 * Two of them, at opposite ends of the loop. They sit on the *inside* of the
 * track — the side the park is on — so a child walks up to one from the park
 * rather than from the boundary wall.
 *
 * The platform is walkable the way the lift car is: it registers as a
 * {@link MovingPlatform} with `WalkSurfaces`, which is the game's whole answer
 * to "how high is the ground?" (ARCHITECTURE.md, *the big building*). It never
 * actually moves, but a platform that answers a question every frame is exactly
 * the same interface as one that answers a different answer every frame.
 */

/**
 * How high the platform stands, in its own frame: its deck's top over the
 * ground at the stand point, along the up there.
 *
 * Has to stay under `BUILDING_STEP_UP` (0.62) *including* the roll of the
 * ground under it, or a child walks into the side of it and stops. 0.34 leaves
 * room for a quarter-metre of hillside.
 */
const PLATFORM_HEIGHT = 0.34;

const PLATFORM_WIDTH = 2.6;

/**
 * How much of {@link PLATFORM_WIDTH} the painted edge stripe takes.
 *
 * One constant rather than a `0.3` in the stripe's size and a `0.15` in its
 * position: the deck now has to stop exactly where the stripe starts, so three
 * places have to agree, and CLAUDE.md's most common bug in this repo is two
 * definitions of one thing kept in step by hand.
 */
const STRIPE_WIDTH = 0.3;

/** Centre of the platform, out from the track centre line. */
const PLATFORM_OFFSET = 2.15;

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
 * **The canopy's height over the platform, at its middle** — high enough that
 * the tallest child the park builds (`TALLEST_CHILD_HEIGHT`, hat and hair)
 * stands on the bench under it with daylight over her hat, at the roof's low
 * edge, tilt and lean and all. It was 2.9 m: once she could step up onto the
 * bench, her party hat came up through the roof (QA on PR #742). Derived, so
 * a taller hat raises the roof rather than going through it.
 */
const CANOPY_HEIGHT =
  BENCH_SEAT_Y + BENCH_SEAT_THICKNESS / 2 + TALLEST_CHILD_HEIGHT + 0.05 + ROOF_THICKNESS / 2 + (ROOF_WIDTH / 2) * Math.sin(ROOF_TILT) + CANOPY_LEAN_ALLOWANCE;
/** Its underside at its low edge, and its top at its high one, over the platform's foot. */
const ROOF_UNDERSIDE = PLATFORM_HEIGHT + CANOPY_HEIGHT - ROOF_THICKNESS / 2 - (ROOF_WIDTH / 2) * Math.sin(ROOF_TILT);
const ROOF_TOP = PLATFORM_HEIGHT + CANOPY_HEIGHT + ROOF_THICKNESS / 2 + (ROOF_WIDTH / 2) * Math.sin(ROOF_TILT);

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
  readonly index: number;
  readonly name: string;
  readonly accent: number;
  /** Where on the loop it stands, in metres along the route. */
  readonly distance: number;
}

export class Station {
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
  readonly lamps: MeshBasicMaterial[] = [];

  private readonly halfLength = PLATFORM_LENGTH / 2;
  private readonly halfWidth = PLATFORM_WIDTH / 2;
  private readonly cosYaw: number;
  private readonly sinYaw: number;
  /**
   * **The station's own frame, as the group stands** — its origin is the
   * ground at the stand point (`standX`, {@link groundY}, `standZ`), and these
   * are its local up, across (+X) and along (+Z) in the world, read off the
   * group's own quaternion once it is leaned. One owner: the deck is drawn in
   * this frame, its colliders are placed in it (`solidInFrame`), and the walk
   * surface is answered in it ({@link surfaceYAt}, {@link covers}).
   */
  private readonly groundY: number;
  private readonly up: Vector3;
  private readonly across: Vector3;
  private readonly along: Vector3;

  constructor(options: StationOptions, route: TrainRoute, collision: CollisionWorld) {
    this.index = options.index;
    this.name = options.name;
    this.distance = options.distance;

    const centre = route.pointAt(options.distance, new Vector3());
    const tangent = route.tangentAt(options.distance, new Vector3());

    // The platform goes on whichever side of the track faces the middle of the
    // park, so a child walks up to it from the park rather than from the wall.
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
    const trackSide = parkIsRight ? -1 : 1;

    this.standX = centre.x - rightX * trackSide * PLATFORM_OFFSET;
    this.standZ = centre.z - rightZ * trackSide * PLATFORM_OFFSET;

    const ground = terrainHeight(this.standX, this.standZ);
    this.groundY = ground;

    const yaw = Math.atan2(tangent.x, tangent.z);
    this.cosYaw = Math.cos(yaw);
    this.sinYaw = Math.sin(yaw);
    this.waits = WAIT_ALONGS.map((along) => this.local(-trackSide * WAIT_ACROSS, along));
    const wait = this.waits[0]!;
    this.waitX = wait.x;
    this.waitZ = wait.z;

    this.group.name = `train-station-${options.index}`;
    this.group.position.set(this.standX, ground, this.standZ);
    this.group.rotation.y = yaw;
    // The whole station is one group standing on one ground point, so leaning
    // the group leans the platform, the canopy, the benches and the sign
    // together — the cheapest correct answer, and the one to prefer whenever
    // the parts are already parented.
    standOnSphere(this.group);
    // flat-ok: the group's own local +Y, carried into the world by its leaned quaternion — the frame's up
    this.up = new Vector3(0, 1, 0).applyQuaternion(this.group.quaternion);
    this.across = new Vector3(1, 0, 0).applyQuaternion(this.group.quaternion);
    this.along = new Vector3(0, 0, 1).applyQuaternion(this.group.quaternion);
    this.surfaceY = this.surfaceYAt(this.standX, this.standZ);

    this.build(options, trackSide, collision);
  }

  /** A point in the station's own frame (`across`, `along`), at `stand + yawed local` — where its colliders are counted from. */
  private local(across: number, along: number): { x: number; z: number } {
    return {
      x: this.standX + across * this.cosYaw + along * this.sinYaw,
      z: this.standZ - across * this.sinYaw + along * this.cosYaw,
    };
  }

  /**
   * The platform deck, for `WalkSurfaces.addPlatform` — **walked where it is
   * drawn** (#805).
   *
   * The deck is drawn in the station's leaned frame, and so are the bench and
   * its solid. Its walk surface used to be one flat height, the ground at the
   * stand point plus {@link PLATFORM_HEIGHT}, so how high the bench's seat
   * stood over her feet depended on the station's lean and which way it
   * faced: 0.11–0.81 m over where she walked on the shipped parks for a seat
   * drawn 0.47 m over the deck, and on a station 60 m out (#792's seed 5)
   * 0.08 m — she stepped up onto it, walked off its back and came down 0.31 m
   * inside it. And at a platform's ends she walked up to 0.75 m over the
   * boards, or with her feet inside them. So the deck answers its own leaned
   * top, the bridges' way (`bridges.ts`): one height-varying platform.
   */
  asPlatform(): MovingPlatform {
    return {
      surfaceY: this.surfaceY,
      covers: (x: number, z: number): boolean => this.covers(x, z),
      surfaceYAt: (x: number, z: number): number => this.surfaceYAt(x, z),
    };
  }

  /**
   * **World `y` of the deck's drawn top in column `(x, z)`** — the plane
   * {@link PLATFORM_HEIGHT} up the station's own up from its origin, which is
   * exactly where the deck's top face is drawn (the group is rigid). Solved in
   * closed form: the plane's height in a world column is the bridges'
   * `tangentY`, `rise / up.y` because stepping up the world `y` axis by `δ`
   * gains only `δ · up.y` of height over the plane.
   */
  surfaceYAt(x: number, z: number): number {
    // flat-ok: WalkSurfaces asks a world y over a world (x, z); this is the deck's leaned plane read in that column
    const up = this.up;
    return this.groundY + (PLATFORM_HEIGHT - (x - this.standX) * up.x - (z - this.standZ) * up.z) / up.y;
  }

  /**
   * **Is the deck's drawn top over this world column?** The deck's point in
   * that column ({@link surfaceYAt}), taken into the station's own frame and
   * asked against the platform's length and width — so the footprint she
   * walks is the one drawn, leaned out from the park by the deck's height and
   * shortened across the lean, not the plan rectangle at the stand point.
   */
  covers(x: number, z: number): boolean {
    const dx = x - this.standX;
    const dy = this.surfaceYAt(x, z) - this.groundY;
    const dz = z - this.standZ;
    // Its length runs along +Z local.
    const along = dx * this.along.x + dy * this.along.y + dz * this.along.z;
    const across = dx * this.across.x + dy * this.across.y + dz * this.across.z;
    return Math.abs(along) <= this.halfLength && Math.abs(across) <= this.halfWidth;
  }

  /**
   * The platform as a tap target. `ParkTrain` adds the actions — "Get on",
   * "Get off" — because only the train knows whether it is standing here.
   */
  interactZone(): Omit<InteractZone, 'actions'> {
    return {
      id: `train-station-${this.index}`,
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

  /** `trackSide` is the local X direction the rails lie in. */
  private build(options: StationOptions, trackSide: number, collision: CollisionWorld): void {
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

      // Solid, so nobody walks through the canopy support — up to the roof.
      const footX = this.standX + postX * this.cosYaw + along * this.sinYaw;
      const footZ = this.standZ - postX * this.sinYaw + along * this.cosYaw;
      const standing = solidInFrame(this.standX, this.standZ, footX, footZ, PLATFORM_HEIGHT, ROOF_TOP);
      collision.kinded('station canopy post', () => collision.addCircle(footX, footZ, 0.22, standing.top, false, true));
    }

    const roof = new Mesh(
      new BoxGeometry(ROOF_WIDTH, ROOF_THICKNESS, CANOPY_LENGTH),
      roofMaterial,
    );
    roof.position.set(trackSide * ROOF_OFFSET, PLATFORM_HEIGHT + CANOPY_HEIGHT, CANOPY_CENTRE);
    // Tipped down towards the track, the way a platform awning sheds rain.
    roof.rotation.z = trackSide * ROOF_TILT;
    // A solid her head meets: far over it on the platform, but a jump reaches
    // it. From its underside to its top, tilt and all.
    {
      const centre = this.local(trackSide * ROOF_OFFSET, CANOPY_CENTRE);
      const roofSolid = solidInFrame(this.standX, this.standZ, centre.x, centre.z, ROOF_UNDERSIDE, ROOF_TOP);
      const roofBase = solidInFrame(this.standX, this.standZ, centre.x, centre.z, ROOF_UNDERSIDE, ROOF_UNDERSIDE);
      collision.kinded('station canopy', () =>
        collision.addBox(
          roofSolid.x,
          roofSolid.z,
          ROOF_WIDTH / 2,
          CANOPY_LENGTH / 2,
          Math.atan2(-this.sinYaw, this.cosYaw),
          0,
          roofSolid.top,
          false,
          true,
          roofBase.top,
        ),
      );
    }
    roof.castShadow = true;
    roof.receiveShadow = true;
    this.group.add(roof);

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

    // The bench is solid: **one solid, to the seat**, over the seat and its
    // back together — the hotel sofa's rule (`hotel/dressing.ts`'s
    // `sofaPlan`). Her body is `PLAYER_RADIUS` (0.62 m) round and the seat
    // 0.52 m deep, so with the back solid to its own top there was nowhere on
    // the seat her body fit: walking at it, the step-up met the back first and
    // stopped her, and a hop under the canopy is capped (QA on PR #722: every
    // other bench in the park she could stand on, these two not). So the back
    // above the seat is open to her, as a sofa's is: she steps up onto the
    // seat from the platform and stands on it, her knees at the back.
    //
    // **Stood where the seat's top is drawn**, not where the bench's middle
    // is. The solid is upright and the bench leans with the planet, so the
    // seat's top is drawn its height times the lean out from the middle's
    // column: a footprint stood at the middle left 0.1 m of solid behind the
    // drawn seat at a station 74 m out, under the back leaning over it, where
    // she stood on nothing drawn (seed 11, #805). The seat is where she stands;
    // the legs under it lean back the other way, a few centimetres inside her
    // reach.
    {
      const yaw = Math.atan2(-this.sinYaw, this.cosYaw);
      const front = BENCH_SEAT_IN + BENCH_SEAT_DEPTH / 2;
      const rear = BENCH_BACK_IN - BENCH_BACK_DEPTH / 2;
      const seatAt = this.local(-trackSide * (PLATFORM_WIDTH / 2 - (front + rear) / 2), BENCH_ALONG);
      const seatTop = PLATFORM_HEIGHT + BENCH_SEAT_Y + BENCH_SEAT_THICKNESS / 2;
      const seat = solidInFrame(this.standX, this.standZ, seatAt.x, seatAt.z, seatTop, seatTop);
      collision.kinded('station bench', () => {
        collision.addBox(seat.x, seat.z, (front - rear) / 2, BENCH_LENGTH / 2, yaw, 0, seat.top, false, true);
      });
    }

    for (const along of [-2.3, -0.5] as const) {
      const leg = new Mesh(new BoxGeometry(0.44, 0.42, 0.12), postMaterial);
      leg.position.set(-trackSide * (PLATFORM_WIDTH / 2 - 0.55), PLATFORM_HEIGHT + 0.21, along);
      leg.castShadow = false;
      this.group.add(leg);
    }

    // The name board on its post is gone (family ruling, 28 July 2026: in-world
    // signs are hard to read). It used to have to be turned to cancel the
    // group's own yaw and face the camera's one fixed angle, which is a fair
    // sign in itself that a board seen from a fixed 45° was never going to be
    // easy reading. The name travels on the platform's interact zone now — see
    // {@link Station.sign} — and the platform keeps its canopy, bench and lamps.

    // --- lamps ---------------------------------------------------------------
    for (const along of [-2.6, -0.2] as const) {
      const lampMaterial = new MeshBasicMaterial({ color: PALETTE.fairyWarm, fog: true });
      const lamp = new Mesh(new SphereGeometry(0.15, 12, 9), lampMaterial);
      lamp.position.set(postX, PLATFORM_HEIGHT + CANOPY_HEIGHT - 0.32, along);
      // Its colour follows the dusk (`ParkTrain`): a handle, so the browser's
      // static passes leave it live (`world/staticBatch.ts`).
      lamp.userData.glows = true;
      this.group.add(lamp);
      this.lamps.push(lampMaterial);
    }
  }
}

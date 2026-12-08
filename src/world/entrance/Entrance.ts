import {
  BoxGeometry,
  type BufferAttribute,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  type MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  Vector3,
} from 'three';
import { PALETTE } from '../../core/palette';
import {
  WELCOME_SIGN_CANVAS_HEIGHT,
  WELCOME_SIGN_CANVAS_WIDTH,
  welcomeSignTexture,
  woodTexture,
} from '../../core/textures';
import { addOutline, decal, solid, toonMaterial } from '../../art/style/materials';
import { solidInFrame, standOnSphere, terrainHeight, yAtAltitude } from '../terrain';
import type { FrameContext, GameSystem } from '../../core/types';
import type { CollisionWorld } from '../Collision';
import type { Player } from '../../entities/Player';
import { buildPawPrint } from './catBus';
import { buildGateArch } from './gateArch';
import { ROAD_HALF_WIDTH, ROAD_TILE_METRES, roadMaterial } from './road';
import {
  entranceRoadAt,
  entranceRoadInnerEdgeAcross,
  entranceRoadInnerEdgeRing,
  entranceRoadInnerNormal,
  entranceRoadStations,
  type RoadStation,
} from './roadRoute';
import { entranceGatewayReach, type GatewayReach } from './roadCorridor';
import { PATH_KERB_OVERHANG } from '../../core/constants';
import {
  addPathQuilt,
  GeometryBuilder,
  PATH_KERB_LIFT,
  PATH_SURFACE_LIFT,
  pathKerbMaterial,
  pathSurfaceMaterial,
} from '../pathSurface';

import { type DrawnPathLayer, pointIsOnDrawnPath } from '../paving';
import { ArrivalSequence, arrivalIsDue } from './ArrivalSequence';
import type { NpcCharacter } from '../../entities/npc/NpcCharacter';
import { highlightObject } from '../highlight';
import { pressAction, type InteractZone } from '../interact';
import { playOpenChime } from '../../ui/chime';
import {
  ENTRANCE_ANGLE,
  ENTRANCE_CLEAR_RADIUS,
  ENTRANCE_CLEAR_X,
  ENTRANCE_CLEAR_Z,
  ENTRANCE_GATE_X,
  ENTRANCE_GATE_Z,
} from './layout';
import { TRACK_CLEARANCE, type TrainRoute } from '../train/route';
import { BALLAST_HALF_WIDTH } from '../train/track';
import { TRAIN_PLAN } from '../train/plan';
import { CARRIAGE_BODY_HALF_WIDTH } from '../train/trainDimensions';

/** Candy colours for the welcome sign's bulbs — the fairground palette used everywhere else in the park. */
const WELCOME_SIGN_BULB_COLOURS = [
  PALETTE.fairyWarm,
  PALETTE.fairyPink,
  PALETTE.fairyMint,
  PALETTE.fairyBlue,
] as const;

/**
 * Where the welcome sign **prefers** to stand: just inside the gate, off to
 * the east of the gate-approach path (`paths.ts`'s `gate-approach` is 3.2 m
 * wide, centred on x = 0, so anything past |x| ≈ 1.6 is clear of it) and well
 * inside `ENTRANCE_CLEAR_RADIUS`'s scenery-free pocket around the gate, so no
 * bush or tree scatter can land on it. Mirrors the bus shelter's offset on
 * the west side, so the gate reads as symmetric even though only one side has
 * a prop.
 *
 * **Not where it always ends up.** {@link findWelcomeSignSpot} searches
 * outward from here for the nearest point that clears the train's *solved*
 * centre line — see that function's own comment for why a fixed coordinate
 * cannot be right here.
 */
const WELCOME_SIGN_PREFERRED_X = 7;
const WELCOME_SIGN_PREFERRED_Z = 56;
/** Near the +45° every sign and anchor in the park uses — the one angle the fixed isometric camera reads square-on (ARCHITECTURE.md). */
const WELCOME_SIGN_YAW = Math.PI * 0.25;

/** Local x-offsets of the sign's two posts from its own centre — see {@link buildWelcomeSign}. */
const WELCOME_SIGN_POST_OFFSETS = [-1.9, 1.9] as const;
/** Collision radius of each post, as actually built below. */
const WELCOME_SIGN_POST_RADIUS = 0.35;
/** The sign's board: the height of its middle, and how tall it is. */
const WELCOME_SIGN_BOARD_Y = 2.6;
const WELCOME_SIGN_BOARD_HEIGHT = 1.9;

/**
 * The bus shelter: its posts (the canopy sits on top of them), its canopy —
 * offset towards the road, tilted to shed rain — and the bench beneath it.
 */
const SHELTER_POST_HEIGHT = 2.3;
const SHELTER_CANOPY_X = 0.3;
const SHELTER_CANOPY_WIDTH = 1.6;
const SHELTER_CANOPY_THICKNESS = 0.14;
const SHELTER_CANOPY_LENGTH = 2.3;
const SHELTER_CANOPY_TILT = 0.1;
const SHELTER_BENCH_LENGTH = 1.4;
const SHELTER_BENCH_HEIGHT = 0.42;
const SHELTER_BENCH_DEPTH = 0.5;
/** Half the board's own width (it is 4.4 m across), for sampling its far corners. */
const WELCOME_SIGN_BOARD_HALF_WIDTH = 2.2;

/**
 * What the board says — the one owner of this string. Both the painted
 * plaque ({@link Entrance.buildWelcomeSign}) and its interact chip read from
 * here, so the two can never say something different from each other.
 */
const WELCOME_SIGN_TEXT = 'Welcome to the Land of Good Places.';

/**
 * **How far the sign's board and posts must clear the train's centre line.**
 *
 * `TRACK_CLEARANCE` (`train/route.ts`) is the half-width anything is "inside
 * the train" within; `CARRIAGE_BODY_HALF_WIDTH` (`train/trainDimensions.ts`)
 * is the carriage's own real body half-width, and a prop closer than their
 * sum (2.1 m) is standing where the carriage's body actually passes. This
 * asks for a metre more than that sum on top: "clears" means clears with
 * room, not sits a centimetre outside one of the two numbers — which is
 * exactly what happened before this fix (issue #303 QA: the nearest post
 * measured 0.63 m off the centre line, inside *both* numbers at once).
 */
const WELCOME_SIGN_TRACK_MARGIN = 1.0;
export const WELCOME_SIGN_MIN_TRACK_CLEARANCE =
  TRACK_CLEARANCE + CARRIAGE_BODY_HALF_WIDTH + WELCOME_SIGN_TRACK_MARGIN;

/**
 * The closest distance any sampled point of the welcome sign's real footprint
 * — both posts (less their own collision radius) and the board's full width —
 * comes to the train's *solved* centre line, were the sign centred at (x, z).
 *
 * Sampled rather than measured from the centre alone because the board is
 * 4.4 m wide: a centre point can clear the line by metres while one end of
 * the board does not, which is exactly the shape of bug this function exists
 * to catch rather than repeat.
 */
function welcomeSignFootprintClearance(route: TrainRoute, x: number, z: number): number {
  let worst = Infinity;
  const point = new Vector3();
  const sample = (localX: number, radius: number): void => {
    const px = x + Math.cos(WELCOME_SIGN_YAW) * localX;
    const pz = z - Math.sin(WELCOME_SIGN_YAW) * localX;
    route.pointAt(route.distanceNear(px, pz), point);
    const gap = Math.hypot(point.x - px, point.z - pz) - radius;
    if (gap < worst) worst = gap;
  };
  for (const offset of WELCOME_SIGN_POST_OFFSETS) sample(offset, WELCOME_SIGN_POST_RADIUS);
  // Five samples across the board's own width — wider spacing than the posts
  // themselves catch, and the part actually likely to clip the train if the
  // two posts happened to straddle it.
  for (let t = -WELCOME_SIGN_BOARD_HALF_WIDTH; t <= WELCOME_SIGN_BOARD_HALF_WIDTH; t += 1.1) {
    sample(t, 0);
  }
  return worst;
}

/**
 * **Finds somewhere for the welcome sign that genuinely clears the train.**
 *
 * The QA finding on issue #303 (PR #303): the sign's preferred spot put its
 * nearest post 0.63 m from the rail centre line, inside both `TRACK_CLEARANCE`
 * (1.3 m) and the carriage's own body half-width (0.8 m). Cause: `train/route.ts`
 * solves the train's loop from `PARK_LAYOUT` alone (see that module's own doc),
 * and the entrance — the welcome sign included — is built afterwards, from a
 * fixed coordinate the solver never knew existed. **The gate itself is the one
 * fixed thing in the park** (`entrance/layout.ts`), but the train's loop is not:
 * `TRAIN_LENGTH_FRACTIONS`'s ladder, the search's own restarts and `PARK_SEED`
 * all mean the *solved* centre line runs somewhere different — sometimes close
 * to the gate, sometimes not — on every one of the five CI seeds. A single
 * hand-placed coordinate could only ever be checked against one of them.
 *
 * So this asks the *actual, already-solved* route the same question
 * `test/procgen`'s new invariant asks of the built park: searching outward
 * from the sign's preferred spot, in the scenery-free pocket `Scenery.ts`
 * already keeps clear around the gate (`ENTRANCE_CLEAR_X/Z/RADIUS`) and clear
 * of the gate-approach path, for the nearest point whose whole footprint
 * clears the centre line by {@link WELCOME_SIGN_MIN_TRACK_CLEARANCE}. On a
 * seed where the preferred spot is already clear (most of them), this returns
 * it unchanged — the search is a safety net, not a redesign.
 */
function findWelcomeSignSpot(route: TrainRoute): { x: number; z: number } {
  let bestPassing: { x: number; z: number; distance: number } | null = null;
  // Kept in case *no* candidate clears — which should never happen given the
  // search area, but a best-effort spot is a better failure than a crash, and
  // the new invariant is what would catch it actually happening.
  let bestOverall = { x: WELCOME_SIGN_PREFERRED_X, z: WELCOME_SIGN_PREFERRED_Z, clearance: -Infinity };

  for (let dz = -6; dz <= 4; dz += 0.5) {
    for (let dx = -3; dx <= 4; dx += 0.5) {
      const x = WELCOME_SIGN_PREFERRED_X + dx;
      const z = WELCOME_SIGN_PREFERRED_Z + dz;

      // Off the gate-approach path (half-width 1.6 m, see the preferred spot's
      // own comment), and inside the scenery-free pocket with margin left for
      // the sign's own ~2.5 m reach — straying outside it risks a tree or bush
      // nobody re-scattered to make room.
      if (x < 3) continue;
      if (Math.hypot(x - ENTRANCE_CLEAR_X, z - ENTRANCE_CLEAR_Z) > ENTRANCE_CLEAR_RADIUS - 3) continue;

      const clearance = welcomeSignFootprintClearance(route, x, z);
      if (clearance > bestOverall.clearance) bestOverall = { x, z, clearance };
      if (clearance < WELCOME_SIGN_MIN_TRACK_CLEARANCE) continue;

      const distance = Math.hypot(x - WELCOME_SIGN_PREFERRED_X, z - WELCOME_SIGN_PREFERRED_Z);
      if (!bestPassing || distance < bestPassing.distance) bestPassing = { x, z, distance };
    }
  }

  return bestPassing ?? bestOverall;
}

export interface EntranceOptions {
  /**
   * Whether the cat bus brings her in.
   *
   * **Defaults to {@link arrivalIsDue}** — i.e. to the arrival *happening* —
   * so that forgetting to wire this up fails loud (a bus turns up when it
   * should not) rather than silent (no bus, ever, and nobody notices for
   * twelve days). Only a caller that positively knows better passes `false`:
   * a ride deep link, or `/view`'s debug camera.
   */
  readonly arriveByBus?: boolean;
}

/**
 * The park entrance: a gated arch in the boundary wall, and a little bus stop
 * with a shelter just inside — always present, whether or not the cat bus is
 * mid-arrival. See `Garden.ts`'s `buildBoundaryWall` for the matching gap left
 * in the wall itself, and `paths.ts`'s `spur-entrance` route for the path that
 * leads up to it.
 *
 * **The park's name is no longer painted on a board under the arch itself.**
 * The family had every sign in the park taken out on 28 July 2026 — a canvas
 * face on a rectangle seen from the camera's one fixed angle is hard to read,
 * which is exactly why it needed a full-screen reader to go with it. The name
 * is not lost: `ui/Hud.ts`'s park pill has said it, in ordinary DOM text at
 * the ordinary minimum size, since long before this. The arch keeps its
 * posts, its caps, its paw prints and its crossbar, which is what makes it a
 * gate.
 *
 * **There is a welcome sign, just inside it, and it does carry words** —
 * painted, on the board itself, readable on approach rather than only after
 * a button press. That is a deliberate, one-off exception to the 28 July
 * ruling against painted signage (Jim, 23 August 2026, on PR #303: the board
 * shipped blank, with the words hiding on its interact chip, which was not
 * what "make the sign have actual text on it" meant) — see the note on
 * {@link welcomeSignTexture} in `core/textures.ts` for why this one board
 * gets to break the rule. The interact chip still says the same words
 * (`world/interact.ts`), for a player who reads it that way instead. It is
 * the board that used to stand, blank and unreachable, at the dodgems' own
 * doorway on a dead-end path spur that led nowhere a child could read or
 * press (issue #298, Jim playing 18 August 2026). Moved here rather than
 * rebuilt: same posts, same candy-coloured bulbs, same little pennant, just
 * given somewhere to stand and something to say. See {@link buildWelcomeSign}.
 */
export class Entrance implements GameSystem {
  readonly name = 'entrance';
  readonly group = new Group();

  /**
   * The cat bus arrival, or `null` if she has already arrived on this save.
   *
   * Built here rather than in `Game` on purpose — see `ArrivalSequence`'s own
   * note. `Game` cannot be constructed in a test (it builds a real
   * `WebGLRenderer`); `World`, and therefore this, can, which is what puts the
   * bus inside reach of the invariant suite CI blocks the merge on.
   */
  readonly arrival: ArrivalSequence | null;

  /** The welcome sign's bulbs, twinkling on `elapsed` like every other fairy light in the park. */
  private readonly welcomeSignBulbs: Mesh[] = [];
  /** The welcome sign's own tap target — see {@link interactZones}. */
  private readonly welcomeSignZone: InteractZone;

  /**
   * @param trainRoute The park train's already-*solved* route
   * (`World.ts` builds `ParkTrain` — and therefore this — before `Entrance`,
   * precisely so the welcome sign can be placed against the real centre line
   * rather than a coordinate the solver never knew about). See
   * {@link findWelcomeSignSpot}.
   */
  constructor(collision: CollisionWorld, trainRoute: TrainRoute, options: EntranceOptions = {}) {
    this.group.name = 'entrance';

    // --- the gate arch ---------------------------------------------------
    // One owner, `gateArch.ts`: the bus ride builds this same gate at the end
    // of its lane, and the cut between the two lands squarely on it. It used
    // to be built twice, and the copies drifted — issue #480.
    //
    // **Which way it faces is the outward radial**, `(cos A, sin A)`: straight
    // out of the park, down the road the cat bus comes in on, so the lettered
    // face and the ferris-wheel roundel are pointed at the child arriving
    // rather than at the fountain. `gateArch.ts` derives the piers from the
    // perpendicular to it, so the gate reads as a gap cut straight through the
    // boundary ring whatever angle the entrance is at, and the sign cannot end
    // up 180° out while the piers still look right.
    const arch = buildGateArch({
      centreX: ENTRANCE_GATE_X,
      centreZ: ENTRANCE_GATE_Z,
      outward: { x: Math.cos(ENTRANCE_ANGLE), z: Math.sin(ENTRANCE_ANGLE) },
      groundAt: terrainHeight,
      // The arch's root is named `park-gate-arch` so `scripts/check-park-map.mts`
      // can ask the *scene* where the gate stands, rather than re-reading the
      // constant the park map already read. The asset's origin is the middle of
      // the gateway on the ground, so that node's world position *is* the gate —
      // independent truth for the map's `gate` feature.
      //
      // **`park-gate-`, not just `entrance-`, and that is not fussiness.** The
      // obvious name `entrance-arch` is already taken, by the archway over the
      // castle's own front door in `building/facade.ts`. `getObjectByName`
      // walks the scene and returns the *first* match, and the castle is added
      // under `anchor-plots` before the entrance group is added at all — so
      // the check silently measured the park gate against the castle door and
      // reported the map 65.65 m wrong. Caught the same hour the check was
      // written, which is the argument for scene names being qualified by what
      // owns them.
      namePrefix: 'park-gate',
      // This gate is on the park's own ground, ninety-odd metres out from its
      // centre, so it leans with it. `BusJourney`'s copy of the same arch does
      // not — see the option's own note.
      onParkSphere: true,
    });
    this.group.add(arch.group);

    // **The gate is solid at its feet and open above them.** A collider on
    // each pier, sized by the arch itself — `footRadius` is
    // `GATE_ARCH_PIER_KEEP_OUT`, measured off the shipped `.glb` rather than
    // written down here — and deliberately nothing under the span. That span
    // is the way into the park: `GATE_ARCH_CLEAR_WIDTH` (7.00 m) of floor
    // between the two circles, and `GATE_ARCH_CLEAR_HEIGHT` of air over a
    // child's head. A collider there would shut the park's own front door,
    // which is the worst thing a solidity fix can do. Proved both ways by
    // `theParkGateArchStandsOverItsGateway` in `test/procgen/invariants.ts`
    // and across the whole seed pool by `scripts/probe-gate-pool.mts`.
    //
    // **The two paw prints that used to be stuck on the posts are gone.** They
    // were positioned 0.46 m off each cylinder's centre by a formula that had
    // to track that cylinder's surface — the floating-appliqué mistake
    // `src/art/models/CLAUDE.md` is about — and the authored piers are not
    // cylinders. Jim approved this arch as it was rendered, and it was
    // rendered without them. The bus's own paws (below, and on the bus) are
    // untouched.
    for (const foot of arch.feet) {
      collision.kinded('park gate pier', () =>
        collision.addCircle(foot.x, foot.z, arch.footRadius, yAtAltitude(foot.x, foot.z, arch.footTop), false, true),
      );
    }
    // Both piers are one node of the authored arch: their own triangles, so
    // the gateway between them stays open (a hull or a box would shut it).
    const piers = arch.group.getObjectByName('gate-arch-piers');
    if (!piers) throw new Error('Entrance: the gate arch has no gate-arch-piers node to be solid');
    collision.physics.solid(piers, 'mesh', 'park gate pier');

    // --- the welcome sign ----------------------------------------------------
    this.welcomeSignZone = this.buildWelcomeSign(collision, trainRoute);

    // --- the bus stop shelter ----------------------------------------------
    // **On the pavement, outside the gate** — because that is where the bus
    // stops. It used to stand at `ENTRANCE_STOP_X + 3.5, ENTRANCE_STOP_Z`,
    // 8 m *inside* the park, under a comment claiming the bus's kerb-side door
    // opened onto it. That was only ever true of a bus parked inside the park,
    // which is exactly the thing Jim saw and objected to on 7 August 2026.
    //
    // Now it sits between the wall and the kerb the bus pulls up along, off to
    // one side of the opening so it never blocks the way in, and clear of the
    // bus's own footprint.
    const shelterX = -9;
    // Halfway between the arch and where the bus's door actually comes to rest,
    // asked of the road rather than of a constant that used to describe it.
    const shelterZ = (ENTRANCE_GATE_Z + entranceRoadAt(0).z) / 2;
    const shelterGround = terrainHeight(shelterX, shelterZ);
    const woodMaterial = toonMaterial(0xffffff, { map: woodTexture(2, 1) });

    // **The shelter is one group, and that is what makes it lean in one
    // piece.** Its posts, canopy and bench used to be three siblings each
    // placed at its own world position; out here, ninety-odd metres from the
    // park's centre, "up" leans several degrees, and leaning three separate
    // objects about their own centres would slide the canopy off the posts
    // holding it up. Parented, they lean as the one object a child sees.
    const shelter = new Group();
    shelter.name = 'bus-shelter';
    shelter.position.set(shelterX, shelterGround, shelterZ);
    this.group.add(shelter);

    const shelterPostGeometry = new CylinderGeometry(0.14, 0.16, SHELTER_POST_HEIGHT, 8);
    for (const dz of [-1, 1] as const) {
      const post = new Mesh(shelterPostGeometry, woodMaterial);
      post.position.set(0, SHELTER_POST_HEIGHT / 2, dz * 0.9);
      post.castShadow = true;
      post.receiveShadow = true;
      shelter.add(post);
      collision.physics.solid(post, 'hull', 'bus shelter post');
      // The collider is asked of the plan, not of `post.position`, which is
      // now local to the shelter. Collision is a flat (x, z) world either way.
      // Solid up to the canopy it holds.
      collision.kinded('bus shelter post', () =>
        collision.addCircle(
          shelterX,
          shelterZ + dz * 0.9,
          0.2,
          yAtAltitude(shelterX, shelterZ + dz * 0.9, SHELTER_POST_HEIGHT),
          false,
          true,
        ),
      );
    }

    const canopy = new Mesh(
      new BoxGeometry(SHELTER_CANOPY_WIDTH, SHELTER_CANOPY_THICKNESS, SHELTER_CANOPY_LENGTH),
      toonMaterial(PALETTE.buildingTrim),
    );
    canopy.position.set(SHELTER_CANOPY_X, SHELTER_POST_HEIGHT, 0);
    canopy.rotation.z = SHELTER_CANOPY_TILT;
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    shelter.add(canopy);

    const bench = new Mesh(new BoxGeometry(SHELTER_BENCH_LENGTH, SHELTER_BENCH_HEIGHT, SHELTER_BENCH_DEPTH), woodMaterial);
    bench.position.set(0, SHELTER_BENCH_HEIGHT / 2, 0);
    bench.castShadow = true;
    bench.receiveShadow = true;
    shelter.add(bench);
    collision.physics.solid(canopy, 'box', 'bus shelter canopy');
    collision.physics.solid(bench, 'box', 'bus shelter bench');

    // The bench is a solid she steps up onto, and the canopy a solid her head
    // meets: its underside (lowest at its low edge, 3 cm over her head) to its
    // top, so she walks under it and bumps it jumping — and, with her head
    // inside it, cannot stand on the bench beneath it (`solidStepCeiling`).
    // Each where the shelter's lean draws it (`solidInFrame`).
    {
      const seat = solidInFrame(shelterX, shelterZ, shelterX, shelterZ, 0, SHELTER_BENCH_HEIGHT);
      collision.kinded('bus shelter bench', () =>
        collision.addBox(seat.x, seat.z, SHELTER_BENCH_LENGTH / 2, SHELTER_BENCH_DEPTH / 2, 0, 0, seat.top, false, true),
      );
      const slope = (SHELTER_CANOPY_WIDTH / 2) * Math.sin(SHELTER_CANOPY_TILT);
      const half = (SHELTER_CANOPY_THICKNESS / 2) * Math.cos(SHELTER_CANOPY_TILT);
      const underside = SHELTER_POST_HEIGHT - half - slope;
      const roof = solidInFrame(
        shelterX,
        shelterZ,
        shelterX + SHELTER_CANOPY_X,
        shelterZ,
        underside,
        SHELTER_POST_HEIGHT + half + slope,
      );
      const roofBase = solidInFrame(shelterX, shelterZ, shelterX + SHELTER_CANOPY_X, shelterZ, underside, underside);
      collision.kinded('bus shelter canopy', () =>
        collision.addBox(
          roof.x,
          roof.z,
          SHELTER_CANOPY_WIDTH / 2,
          SHELTER_CANOPY_LENGTH / 2,
          0,
          0,
          roof.top,
          false,
          true,
          roofBase.top,
        ),
      );
    }

    // The little "Bus Stop 🚌" lollipop went with every other sign, and its
    // post went with it rather than being left standing on the verge holding
    // nothing. The shelter, the bench and the cat's paw prints are what say
    // "the bus comes here", and the bus itself says the rest.

    const pawB = buildPawPrint(toonMaterial(PALETTE.stonePinkDark));
    pawB.position.set(0, 0.02, -1.1);
    pawB.rotation.x = -Math.PI / 2;
    pawB.scale.setScalar(2.1);
    shelter.add(pawB);

    // Set once the whole shelter is assembled: `standOnSphere` reads the
    // group's position and pre-multiplies its rotation, so a lean applied here
    // leaves every child's own placement above meaning exactly what it says.
    standOnSphere(shelter);

    // --- the road ------------------------------------------------------------
    for (const mesh of buildEntranceRoad()) this.group.add(mesh);

    // --- the arrival ---------------------------------------------------------
    // Built last, and added to this group, so the whole sequence lives under
    // the gate it happens at and goes away with it.
    const arriving = options.arriveByBus ?? arrivalIsDue();
    this.arrival = arriving ? new ArrivalSequence({ collision }) : null;
    if (this.arrival) {
      // A handle on a driven subtree: the cat bus drives, its driver and
      // passengers move, and the lot is taken away at the end. A node carrying
      // `userData` is left live, with all below it, by the browser's static
      // passes (`world/staticFreeze.ts`, `world/staticBatch.ts`).
      this.arrival.group.userData.arrives = true;
      this.group.add(this.arrival.group);
    }
  }

  /**
   * The player, once `Game` has built her — reached through
   * `World.attachPlayer`, same as every other system that needs her.
   *
   * She is put aboard the bus the moment she exists, so there is never a frame
   * in which she stands in the park watching her own bus arrive without her.
   */
  attachPlayer(player: Player): void {
    this.arrival?.attachPlayer(player);
  }

  /**
   * The eleven children riding in, once `World` has built the crowd.
   *
   * These are ordinary park NPCs — the arrival borrows them, it does not own
   * them and never disposes of them. When the sequence ends they carry on
   * being exactly what they already were, which is the whole point of Jim's
   * ruling: *"These are the park NPCs, and should continue as such when they
   * are in the park."*
   */
  attachNpcs(children: readonly NpcCharacter[]): void {
    this.arrival?.attachNpcs(children);
  }

  /**
   * Re-applies the pose {@link update} already computed for the player.
   *
   * Called at the very end of `World.update` because several systems in
   * between may nudge her, while {@link update} itself has to run *before* the
   * crowd so its passengers reach the instance buffer on the right frame. One
   * pose, computed once, applied at both points — never two.
   */
  reassertPlayerPose(): void {
    this.arrival?.reassertPlayerPose();
  }

  /**
   * Drives the arrival, and twinkles the welcome sign's bulbs.
   *
   * The stonework is stonework and does not move; `Entrance` was already a
   * {@link GameSystem} with an empty `update` against the day something here
   * wanted a frame, and the cat bus was the first thing to need one — the
   * sign's bulbs are the second, on the same `elapsed`-driven sine every other
   * string of fairy lights in the park uses (`minigames/dodgems/plot.ts`,
   * `world/TreeLights.ts`).
   */
  update(context: FrameContext): void {
    this.arrival?.update(context);
    for (let i = 0; i < this.welcomeSignBulbs.length; i += 1) {
      const bulb = this.welcomeSignBulbs[i];
      if (!bulb) continue;
      bulb.scale.setScalar(0.82 + 0.3 * Math.sin(context.elapsed * 3 + i * 0.7));
    }
  }

  /** The welcome sign's own tap target — the park's one piece of readable text. */
  interactZones(): InteractZone[] {
    return [this.welcomeSignZone];
  }

  /**
   * Builds the welcome sign and its interact zone.
   *
   * The prop itself — two posts, a board, a lintel of candy-coloured bulbs and
   * a little pennant — is the one that used to stand at the dodgems' own
   * doorway, unread and unreachable (issue #298). It carries no painted text
   * (the TEXT RULE took every canvas face off a board on 28 July 2026): the
   * words live on the interact chip instead, exactly where every other sign in
   * the park keeps its words now.
   *
   * **The action has to be real**, not a bare label with nothing behind it —
   * `Selection` drops any zone whose `actions()` comes back empty, so a sign
   * with no press was a sign nobody could ever select (`world/hotel/Hotel.ts`'s
   * "your door" zone hit this exact bug on 7 August 2026). A soft chime is a
   * small thing to press for, but it is a real one — the same one the shop
   * counter and the backpack already use for "something opened", not a new
   * sound invented for a one-off prop.
   *
   * **Two more bugs fixed here, both found by QA on PR #303:**
   *
   * 1. The zone's `y` used to be the board's *visual centre height*
   *    (`ground + 2.6`), not a ground-level surface like every other interact
   *    zone in the codebase (`minigames/stalls.ts`, `FacePaintStall.ts`) — so it
   *    sat outside `ZONE_HEIGHT_TOLERANCE` (2.2 m) of a standing player's own
   *    `y` and the chip could never be selected in normal play. Fixed by using
   *    `ground` itself, the same pattern everywhere else.
   * 2. The sign's position used to be the fixed preferred spot outright, which
   *    on the canonical seed put a post 0.63 m from the train's centre line.
   *    Fixed by {@link findWelcomeSignSpot} — see its own comment.
   */
  private buildWelcomeSign(collision: CollisionWorld, trainRoute: TrainRoute): InteractZone {
    const { x: signX, z: signZ } = findWelcomeSignSpot(trainRoute);
    const ground = terrainHeight(signX, signZ);
    const signGroup = new Group();
    signGroup.name = 'welcome-sign';
    signGroup.position.set(signX, ground, signZ);
    signGroup.rotation.y = WELCOME_SIGN_YAW;
    // Posts, board, both plaques, the lintel bulbs and the topper are all
    // children, so the sign leans as one board on two posts rather than a
    // board that has slid off them. The colliders below stay on the flat plan.
    standOnSphere(signGroup);
    this.group.add(signGroup);

    const bulbMaterials = WELCOME_SIGN_BULB_COLOURS.map((colour) =>
      toonMaterial(colour, { emissive: colour, emissiveIntensity: 0.85 }),
    );
    const bulbGeometry = new SphereGeometry(0.16, 10, 8);

    // 1.9 m out: the nav lattice fattens each post by the walker radius, and
    // any tighter than this the gap between the two posts inflates shut (the
    // dodgems arch this was moved from found that the hard way).
    const postGeometry = new CylinderGeometry(0.14, 0.16, 2.6, 8);
    for (const offset of WELCOME_SIGN_POST_OFFSETS) {
      const post = solid(new Mesh(postGeometry, toonMaterial(PALETTE.wood)));
      post.position.set(offset, 1.3, 0);
      signGroup.add(post);
      collision.physics.solid(post, 'hull', 'welcome sign post');
      // Solid up to the top of the board it carries — the drawn top over it.
      const postX = signX + Math.cos(WELCOME_SIGN_YAW) * offset;
      const postZ = signZ - Math.sin(WELCOME_SIGN_YAW) * offset;
      collision.kinded('welcome sign post', () =>
        collision.addCircle(
          postX,
          postZ,
          WELCOME_SIGN_POST_RADIUS,
          yAtAltitude(postX, postZ, WELCOME_SIGN_BOARD_Y + WELCOME_SIGN_BOARD_HEIGHT / 2),
          false,
          true,
        ),
      );
    }

    const board = solid(new Mesh(new BoxGeometry(4.4, WELCOME_SIGN_BOARD_HEIGHT, 0.16), toonMaterial(PALETTE.woodLight)));
    board.position.y = WELCOME_SIGN_BOARD_Y;
    signGroup.add(board);
    addOutline(board, 0.02);

    // The plaque: a cream mount recessed into the board's own face, with the
    // greeting painted onto a flush plane in front of that — the same
    // frame/mount/canvas layering `world/hotel/dressing.ts`'s
    // `paintedPicture` uses for the hotel's paintings. Each layer pokes a
    // few centimetres past the one behind it (board → mount → text plane) so
    // nothing z-fights and the text sits flush against real wood rather than
    // floating off it on a formula of its own — the exact trap CLAUDE.md's
    // note on painted faces warns against.
    //
    // Built on **both** faces of the board, not just the one a box's
    // default winding calls "front": the sign stands astride the path a
    // player walks in both directions (arriving through the gate, and later
    // heading back out to it), and a plaque only one soul could ever read is
    // exactly the kind of bug this file's own doc comment on debug cameras
    // warns is invisible until someone stands on the wrong side of it. The
    // second copy is the mirror image of the first — z negated, yawed 180°
    // — so the text reads correctly rather than backwards from that side.
    //
    // This is the one board in the park allowed a painted face: see the
    // "deliberate, one-off exception" note on `welcomeSignTexture` itself.
    const plaqueWidth = 3.9;
    const plaqueHeight = plaqueWidth * (WELCOME_SIGN_CANVAS_HEIGHT / WELCOME_SIGN_CANVAS_WIDTH);
    const plaqueTexture = welcomeSignTexture(WELCOME_SIGN_TEXT);

    for (const faceSide of [1, -1] as const) {
      const mount = decal(
        new Mesh(
          new BoxGeometry(plaqueWidth + 0.2, plaqueHeight + 0.2, 0.08),
          toonMaterial(PALETTE.signBoard),
        ),
      );
      mount.position.set(0, 2.6, faceSide * 0.06);
      signGroup.add(mount);

      const textPlane = decal(
        new Mesh(
          new PlaneGeometry(plaqueWidth, plaqueHeight),
          toonMaterial(0xffffff, {
            map: plaqueTexture,
            // Same self-lift `paintedPicture` gives the hotel's paintings — legible
            // walking past at dusk, not just at noon.
            emissive: 0xffffff,
            emissiveIntensity: 0.18,
          }),
        ),
      );
      textPlane.position.set(0, 2.6, faceSide * 0.105);
      // The back copy is spun 180° about Y rather than mirrored in X: that
      // flips the plane's normal (so it still faces outward, away from the
      // board) *and* its local x-axis together, which is what keeps the
      // painted words reading left-to-right instead of mirrored for someone
      // standing on that side.
      if (faceSide < 0) textPlane.rotation.y = Math.PI;
      signGroup.add(textPlane);
    }

    // Bulbs along the lintel, like a real fairground arch.
    for (let i = 0; i < 10; i += 1) {
      const t = i / 9;
      const bulb = decal(new Mesh(bulbGeometry, bulbMaterials[i % 4] ?? bulbMaterials[0]));
      bulb.position.set(-1.5 + t * 3, 3.62, 0.06);
      // A handle on a driven node: the sign's update pulses its scale every
      // frame, and a node carrying `userData` is left live by the browser's
      // static passes (`world/staticFreeze.ts`, `world/staticBatch.ts`).
      bulb.userData.twinkles = true;
      signGroup.add(bulb);
      this.welcomeSignBulbs.push(bulb);
    }

    const topper = decal(new Mesh(new ConeGeometry(0.3, 0.7, 5), toonMaterial(PALETTE.markerLemon)));
    topper.position.set(0, 3.95, 0);
    signGroup.add(topper);

    return {
      id: 'welcome-sign',
      label: 'welcome sign',
      x: signX,
      // Ground level, like every other interact zone — see this method's own
      // doc for why `ground + 2.6` (the board's visual centre) was wrong.
      y: ground,
      z: signZ,
      pickRadius: 3.2,
      // Stood between the sign and the gate-approach path, so walking up to
      // read it never means stepping behind the board.
      standX: signX - 2.4,
      standZ: signZ,
      verb: 'Read',
      highlight: highlightObject(signGroup),
      actions: () => pressAction(WELCOME_SIGN_TEXT, () => playOpenChime(), '👋'),
    };
  }
}

/**
 * **The road, arriving at the park and going in through the gate.**
 *
 * Jim, 7 August 2026, having ridden the whole thing: *"it doesn't actually drive
 * up to the park, the road needs to actually go to the park."*
 *
 * He was looking at two absences at once, and this is the second of them. The
 * bus pulled up on **grass**: there was no road at the entrance at all, so a
 * vehicle that had spent twenty seconds on a lane arrived somewhere no lane
 * reached. (The first absence — that the ride showed no park ahead of it — is
 * fixed in `BusJourney.buildParkAhead`.)
 *
 * Two ribbons, and the second is the one that answers him literally:
 *
 * 1. **The kerb**, running along the bus's own stopping line outside the wall.
 *    Built from `road.ts` — the same width, the same slab courses, the same
 *    dashed line as the lane the ride is driven down, because they are meant to
 *    be the same road and the cut between the two scenes is the one place a
 *    child's eye is on nothing else.
 * 2. **The run in through the gate**, from that kerb to the park's own paving,
 *    so you can trace a walkable surface from outside the wall to inside it
 *    without leaving it. That one is an **ordinary park path** and is built
 *    from `pathSurface.ts` — see {@link buildGatewayPath}.
 *
 * ## Grey, and only here
 *
 * Jim, 3 September 2026 (issue #477): *"the paving outside the park that the
 * bus arrives on should be grey during gameplay - don't change the intro
 * sequence."* Sandy slabs made this read as another of the park's own paths
 * laid outside the wall; a road is grey.
 *
 * The tone is asked for **at this one call site**, which is what makes the
 * second half of that sentence structural rather than a promise. `roadMaterial`
 * defaults to sand, and the only other caller is `BusJourney.ts` — the intro
 * ride, in its own scene, built before any park exists — so it takes the
 * default and draws exactly the bytes it drew before. There is no shared
 * material to accidentally repaint: each caller builds its own from the shared
 * *specification*, and the specification is dimensions, not colour.
 *
 * **The grey stops at the wall**, because that is where the road stops. This
 * used to say the opposite — that the spur through the arch had to be grey too,
 * since cutting one road surface in half at the boundary would put a sand/grey
 * seam down the middle of it, and that the apron inside the arch was bus-stop
 * rather than garden. Jim looked at it and disagreed (3 September): the run in
 * through the gate is a path, so there is no road to cut in half.
 *
 * ## The kerb's length is not decided here at all
 *
 * This block used to describe walking outward from the gate axis until the
 * road's inner edge crossed `PARK_BOUNDARY`, because a *straight* kerb close to
 * the wall dives back inside the park at both ends of its run. That algorithm is
 * gone, along with the straight kerb and `ENTRANCE_BUS_ARRIVE_X` — the road is a
 * curve at a constant outset now, so it cannot dive back in, and there is
 * nothing here to measure.
 *
 * `roadRoute.ts` owns the length instead, and takes it from `TERRAIN_APRON` —
 * the ground the terrain disc is actually built out to — so the road runs to
 * where the world stops rather than to where the boundary curves.
 */
function buildEntranceRoad(): Mesh[] {
  const material = roadMaterial('grey');

  // How far in through the gate the run goes, and how wide it is, from the
  // owner of both (`roadCorridor.ts`) — so the claim the round-robin commits
  // and the surface drawn here are one call, not two that agree.
  const reach = entranceGatewayReach();

  /**
   * The same question asked **down one column** of the gateway path rather than
   * down its middle: how far in can `x` run before the park's own paving is
   * under it?
   *
   * Asking only about the middle is not enough, and the coplanar sweep is what
   * said so. Paving arrives at the gate as a ribbon with a straight end and two
   * straight sides, and the gateway path is a few metres wide: stopping the
   * whole width where the *centre* first meets paving left 0.64 m² of the path
   * lying on `path-surface`, and its kerb 1.53 m² on `path-kerb` — two surfaces
   * in one plane, which is the thing this exists to avoid. Every column stops
   * on its own, so the join follows the shape of what it meets.
   *
   * **It asks where the network was drawn, not where the router's discs are.**
   * `forEachPavedDisc` describes the walkable paving as circles at the
   * centreline samples, which is the right shape for `NavGrid` and the wrong
   * one for abutting a surface: the circles pinch in between samples where the
   * drawn ribbon runs straight across, and they describe the surface only, so
   * a kerb band could reach it only through a margin standing in for a kerb it
   * never touches. Both were measured as real seams here — 67% of the surface
   * seam and **100%** of both kerb seams lay where the discs said clear
   * (`scripts/probe-gateway-seam.mts`). `pointIsOnDrawnPath` answers from the
   * strip `pathGraph.ts` actually drew, at the layer this band is drawn in, so
   * the two surfaces meet by construction instead of by a margin somebody has
   * to keep in step — the same move `roadRoute.ts` makes for the kerb's inner
   * edge at the other end of this path.
   */
  const columnReach = (
    x: number,
    from: number,
    ballastMargin: number,
    layer: DrawnPathLayer,
    floor: number,
  ): number => {
    /**
     * Is this point already covered by something the column must not lie on?
     *
     * Two surfaces, asked as one question because the column stops at whichever
     * it reaches first. **The railway's ballast gets here first on seed 288**,
     * where the train crosses the gate's own approach 4.5 m inside the wall, so
     * a path run to the paving beyond it is laid straight down the ballast —
     * 3.1 m² of shared plane, and it only appeared when the run became park
     * paving, because a road at its own lift cleared the sweep's one-centimetre
     * tolerance and sandy paving at the path's lift does not. The level
     * crossing paves that band itself, so stopping there leaves no grass
     * behind: one surface hands over to the next.
     *
     * `null` is "nobody drew a network" — an interior harness with no garden —
     * and is deliberately not read as "clear", which would run the column on to
     * the floor through paving that simply was not published.
     */
    const taken = (z: number): boolean | null => {
      if (distanceToTrackCentre(x, z) < BALLAST_HALF_WIDTH + ballastMargin) return true;
      return pointIsOnDrawnPath(x, z, layer);
    };

    /**
     * **The column stops on the last clear step, never on the first taken
     * one.** Returning the taken step is an off-by-one that lands the band's
     * final row *on* the surface it was trying to abut: measured, it left
     * 0.0675 m² of the run lying on `path-surface` and 0.0087/0.0157 m² of its
     * kerbs on `path-kerb`, which is one step deep along every column.
     *
     * The coarse walk brackets the boundary; the bisection then finds it to a
     * fraction of a millimetre, so the band abuts without a visible strip of
     * grass between the two surfaces. Stepping the walk itself that finely
     * instead would cost 250x the work per column for the same answer.
     */
    let lastClear = from;
    for (let z = from; z >= floor; z -= COLUMN_STEP) {
      const isTaken = taken(z);
      if (isTaken === null) return floor;
      if (isTaken) {
        let clear = lastClear;
        let hit = z;
        for (let i = 0; i < COLUMN_BISECTIONS; i += 1) {
          const middle = (clear + hit) / 2;
          if (taken(middle) === true) hit = middle;
          else clear = middle;
        }
        return clear;
      }
      lastClear = z;
    }
    // **A column that meets no paving stops level with the middle**, rather
    // than running on to the bus stop on its own. Letting it run was measured
    // and it is worse than it sounds: on seed 288 the columns off the end of
    // the path's own approach found nothing, ran twelve metres in, and laid the
    // path across the railway's ballast — 2.7 m² of shared plane where a
    // metre-long stub was wanted.
    return floor;
  };

  const meshes: Mesh[] = [];

  // --- the kerb, along the road the bus actually drives ---------------------
  //
  // **Swept along `entranceRoadStations()`, which is the same object
  // `ArrivalSequence` drives the bus along** — so the road on screen and the
  // road the bus is on cannot be two things. `check:entrance-road`'s third
  // clause holds them together: every vertex laid here has to fall inside the
  // corridor that check sweeps, and while this ribbon was still the old straight
  // chord it reported 63 to 113 stray vertices a seed, up to 6.43 m out.
  //
  // It runs the road's whole length, tails and all: away from the park, across
  // the Rail Race's line, and over the hilltop's brow, which is where a road
  // leaving a hilltop goes and is as far as the game draws in that direction.
  // Nothing here picks that length — `roadRoute.ts` takes it from `TERRAIN_APRON`,
  // the ground the terrain disc is actually built out to.
  meshes.push(curvedRoadRibbon('entrance-road-kerb', material, entranceRoadStations()));

  meshes.push(...buildGatewayPath(reach, columnReach));

  return meshes;
}

/**
 * How far this point is from the middle of the railway.
 *
 * `TRAIN_PLAN` is a module-load constant — the route is a pure pre-scene plan
 * (`train/plan.ts`) — so asking it here costs nothing and cannot depend on
 * build order, which is the same reason `Scenery.ts`'s `onRailway` asks it.
 */
function distanceToTrackCentre(x: number, z: number): number {
  const route = TRAIN_PLAN.route;
  const near = route.pointAt(route.distanceNear(x, z), trackProbe);
  return Math.hypot(near.x - x, near.z - z);
}
const trackProbe = new Vector3();

/**
 * **The short run in through the gate — an ordinary park path.**
 *
 * Jim, 3 September 2026, looking out through the arch: *"the small run of path
 * from the road into the park should be just a normal path, make that change
 * before merging that work"*.
 *
 * It used to be road: the same grey slabs as the kerb outside, running through
 * the arch to meet the park's own pink-and-cream paving at a visible seam a few
 * metres in. The note this replaces argued that cutting the surface at the
 * boundary would put a sand/grey join down the middle of a road, and that the
 * apron inside the arch was bus-stop, not garden. Jim's eye says otherwise, and
 * he is right: the road is the thing outside the wall that the bus drives on.
 * Inside the wall it is a path like every other path, and now it is drawn out
 * of `pathSurface.ts` — the same two materials, the same lifts, the same slab
 * size as the network it joins, rather than a copy of any of them.
 *
 * **Its width comes from the path it meets**, and its far end from that path's
 * own paving ({@link entranceGatewayReach}), so nothing here is a number picked to look
 * one seed: on the sixteen in the pool the run is 5.9 to 10.2 m long and the
 * paving it joins is 2.8 to 3.2 m across, and it follows both.
 *
 * **Its road end is the road's own boundary, point for point.** Not a straight
 * line at one representative `z`: the kerb is curved, and across even a path's
 * width its inner edge wanders up to 0.93 m — so a straight join lies across
 * the road (a coplanar seam, which is what the road-width spur left behind) or
 * opens a wedge of grass between the two surfaces at the one place every child
 * walks. `entranceRoadInnerEdgeAcross` hands back the kerb's own vertices and
 * the quilt is built onto them.
 */
function buildGatewayPath(
  reach: GatewayReach,
  columnReach: (x: number, from: number, ballastMargin: number, layer: DrawnPathLayer, floor: number) => number,
): Mesh[] {
  const halfWidth = reach.halfWidth;

  /**
   * One band of the run, between two signed offsets from the gate's axis, at
   * its own lift, stopping where the network's own drawn `layer` begins — so a
   * band drawn as kerb stops against the network's kerb and a band drawn as
   * surface against its surface, each asking about the thing it would
   * otherwise lie on top of. `ballastMargin` is a separate question: how far
   * clear of the railway's ballast this band has to stop.
   */
  const band = (
    name: string,
    fromX: number,
    toX: number,
    lift: number,
    ballastMargin: number,
    layer: DrawnPathLayer,
    material: MeshStandardMaterial,
  ): Mesh | null => {
    const road = densify(
      entranceRoadInnerEdgeAcross((fromX + toX) / 2, Math.abs(toX - fromX) / 2),
      GATEWAY_PATH_COLUMN,
    ).map((point) => ({ ...point, y: entranceRoadEdgeHeight(point.x, point.z) }));
    if (road.length < 2) return null;
    // **Each column stops where the paving under *it* starts**, so the far end
    // follows the edge of what it meets instead of cutting across it.
    const park = road.map((point) => ({
      x: point.x,
      z: columnReach(point.x, point.z, ballastMargin, layer, reach.z),
    }));
    // A row per metre or so of run, for the same reason the road is sampled at
    // a metre: the ground under the arch is not flat and a ribbon laid in two
    // rows cuts the corner of it.
    const rows = Math.max(2, Math.round(Math.abs((road[0] as { z: number }).z - reach.z)));
    const builder = new GeometryBuilder();
    addPathQuilt(builder, road, park, rows, lift);
    const mesh = new Mesh(builder.build(), material);
    mesh.name = name;
    mesh.receiveShadow = true;
    return mesh;
  };

  // **The kerb is the two bands you can see, not a slab under the path.** The
  // network's own kerb was rebuilt this way (`pathGraph.ts`'s `addRibbonKerb`)
  // because a full-width kerb ribbon laid 25 mm under an opaque surface only
  // 0.425 m narrower is buried everywhere except its two edges — 3.99 m² of
  // shared plane, the largest garden seam in the whole baseline. Drawing this
  // one the same way is not imitation for its own sake: built as a slab it
  // reproduced exactly that seam here, 1.53 m² of it against `path-kerb`,
  // measured. Nothing changes on screen; the deleted middle was never visible.
  const centre = ENTRANCE_GATE_X;
  return [
    band(
      'entrance-gateway-path-kerb-left',
      centre - halfWidth - PATH_KERB_OVERHANG,
      centre - halfWidth,
      PATH_KERB_LIFT,
      PATH_KERB_OVERHANG,
      'kerb',
      pathKerbMaterial(),
    ),
    band(
      'entrance-gateway-path-kerb-right',
      centre + halfWidth,
      centre + halfWidth + PATH_KERB_OVERHANG,
      PATH_KERB_LIFT,
      PATH_KERB_OVERHANG,
      'kerb',
      pathKerbMaterial(),
    ),
    band(
      'entrance-gateway-path',
      centre - halfWidth,
      centre + halfWidth,
      PATH_SURFACE_LIFT,
      0,
      'surface',
      pathSurfaceMaterial(),
    ),
  ].filter((mesh): mesh is Mesh => mesh !== null);
}

/**
 * How finely the gateway path is cut across its width, in metres.
 *
 * The far end of each column stops on its own, so the end of the path is a
 * staircase approximating the edge of the paving it meets — and the width of a
 * step is how far that approximation can be wrong. At the road ring's own
 * spacing (about a metre) the error left 0.22 m² of path lying on
 * `path-surface`; the sweep drops any overlap under a square centimetre, so the
 * step has to be small enough that no single one of them reaches that.
 */
const GATEWAY_PATH_COLUMN = 0.15;

/**
 * How far a column walks in per step while it is looking for the surface it
 * has to stop against, in metres. Coarse on purpose — it only has to *bracket*
 * the boundary, which {@link COLUMN_BISECTIONS} then pins down exactly.
 */
const COLUMN_STEP = 0.05;

/**
 * How many times the bracketed boundary is halved. Eight takes the 5 cm step
 * to **0.2 mm**, which is two orders of magnitude under the 1 cm at which the
 * coplanar sweep calls two faces the same plane — so the band lands on the
 * clear side of the join with no gap a player could see, and the number of
 * probes is fixed rather than proportional to how far the column ran.
 */
const COLUMN_BISECTIONS = 8;

/**
 * Splits a polyline so no segment is longer than `spacing`, **without moving
 * any of its points**.
 *
 * Safe on the road's inner edge specifically because a point interpolated along
 * one of its segments still lies exactly on the drawn kerb's own boundary — the
 * boundary between two ring vertices *is* that straight segment. This is the
 * distinction that made the earlier attempt fail: resampling the road's *centre
 * line* and offsetting produces points that are near the kerb rather than on
 * it, and near is a seam.
 */
function densify(
  points: readonly { readonly x: number; readonly z: number }[],
  spacing: number,
): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i] as { x: number; z: number };
    out.push({ x: a.x, z: a.z });
    const b = points[i + 1];
    if (!b) break;
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / spacing);
    for (let s = 1; s < steps; s += 1) {
      out.push({ x: a.x + ((b.x - a.x) * s) / steps, z: a.z + ((b.z - a.z) * s) / steps });
    }
  }
  return out;
}

/**
 * How many quads the road is cut into across its width.
 *
 * **This is a coplanar-seam fix, not a detail setting.** Each vertex is placed
 * at `terrainHeight + 0.06`, so the drawn road is the *chord* between those
 * heights while the ground under it is the curve — and over the hilltop's brow
 * the ground is convex, so it bulges up towards the road between vertices. At
 * eight columns the 7.78 m road spans about a metre a quad, the bulge sags the
 * surface 5.2 cm of its 6 cm lift, and the ground comes within **8.5 mm** of
 * the road: two faces the coplanar sweep rightly calls one plane, 1.434 m² of
 * it on seed 208.
 *
 * Chord error falls with the square of the spacing, so doubling the columns
 * quarters it. That is the fix ART_DIRECTION.md §7 allows — the road follows
 * the ground it is laid on more closely, and the 6 cm lift is untouched.
 * Raising the lift instead would be the stand-off §7 forbids, and it would go
 * stale the moment the terrain moved.
 */
const ROAD_COLUMNS = 16;

/**
 * How far the curved road is laid above the terrain, metres. Its own number,
 * not the park paths' `PATH_SURFACE_LIFT` (0.055): this used to be a literal
 * whose comment said it was "the same lift the park's own paths take", and it
 * was not. Nothing needs the two to agree now — the gateway path's road end
 * takes its height from {@link entranceRoadEdgeHeight}, which reads this.
 */
const ROAD_LIFT = 0.06;

/**
 * **The height of the drawn road's inner edge, at a point on that edge.**
 *
 * The road's column 0 is `entranceRoadInnerEdgeRing()`, each vertex at
 * `terrainHeight + ROAD_LIFT`, and between two of them the drawn edge is the
 * straight chord. A point anywhere on the edge — a ring vertex, a band edge
 * cut into a chord, a point `densify` added along one — therefore has exactly
 * one height on the road: the chord's, not the terrain's. The gateway path's
 * road end is laid at these heights so it meets the road on the road's own
 * edge. Laid at `terrainHeight + PATH_SURFACE_LIFT` instead it sat 5 mm below
 * the road at every shared vertex and off the chord between them, and
 * `check:coplanar` read that step as an overlap: 0.003 m² at 7.9 mm on seed
 * 131, `entrance-gateway-path|entrance-road-kerb`.
 */
function entranceRoadEdgeHeight(x: number, z: number): number {
  const ring = entranceRoadInnerEdgeRing();
  let best = terrainHeight(x, z) + ROAD_LIFT;
  let bestOff = Infinity;
  for (let i = 1; i < ring.length; i += 1) {
    const a = ring[i - 1] as { x: number; z: number };
    const b = ring[i] as { x: number; z: number };
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSquared = dx * dx + dz * dz;
    if (lengthSquared === 0) continue;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSquared));
    const off = Math.hypot(a.x + dx * t - x, a.z + dz * t - z);
    if (off >= bestOff) continue;
    bestOff = off;
    const ha = terrainHeight(a.x, a.z) + ROAD_LIFT;
    const hb = terrainHeight(b.x, b.z) + ROAD_LIFT;
    best = ha + (hb - ha) * t;
  }
  return best;
}

/**
 * **One curved ribbon of road, swept along the route's own stations.**
 *
 * The straight {@link roadRibbon} below cannot lay this: it builds an
 * axis-aligned `PlaneGeometry` and asks `applyRoadUvs` to read `u` and `v` off
 * world `x`/`z`, which only says anything while the road runs down an axis. A
 * road that turns needs its `v` measured **along itself**.
 *
 * **The scale is still owned by `road.ts`.** `u` spans `ROAD_HALF_WIDTH * 2`
 * exactly once and `v` counts `ROAD_TILE_METRES`, which are the same two
 * divisors `applyRoadUvs` uses — so the slabs, the kerbs and the centre line
 * come out the same size on this ribbon as on the straight spur it abuts, and
 * a change to either constant moves both. Writing a `repeat` here instead, or
 * a tile size of its own, is precisely the second definition CLAUDE.md warns
 * about, and it would show up as a visible step in the paving at the join.
 *
 * Vertices are placed in **world coordinates and the mesh is never moved**,
 * for the reason `applyRoadUvs` documents at length: a geometry displaced after
 * its vertices are laid describes where it used to be.
 */
function curvedRoadRibbon(
  name: string,
  material: ReturnType<typeof roadMaterial>,
  stations: readonly RoadStation[],
): Mesh {
  const across = ROAD_COLUMNS;
  const geometry = new PlaneGeometry(1, 1, across, stations.length - 1);
  const position = geometry.getAttribute('position') as BufferAttribute;
  const uv = geometry.getAttribute('uv') as BufferAttribute;

  // **Column 0 is the road's own inner edge**, taken from `roadRoute.ts`'s ring
  // rather than recomputed from the station's frame here. The path through the
  // gate is built onto that same list, so the two meshes share a boundary by
  // construction. While this loop worked the edge out for itself the agreement
  // was a measurement — 0 of 143 stations disagreed on seed 326 — and a
  // measurement is not a mechanism.
  const innerRing = entranceRoadInnerEdgeRing();
  for (let row = 0; row < stations.length; row += 1) {
    const station = stations[row] as RoadStation;
    const inner = innerRing[row] as { x: number; z: number };
    const normal = entranceRoadInnerNormal(station);
    for (let column = 0; column <= across; column += 1) {
      const t = column / across;
      const offset = t * ROAD_HALF_WIDTH * 2;
      const x = inner.x - normal.x * offset;
      const z = inner.z - normal.z * offset;
      const index = row * (across + 1) + column;
      // A hand's breadth up, so it never z-fights the lawn.
      position.setXYZ(index, x, terrainHeight(x, z) + ROAD_LIFT, z);
      uv.setXY(index, t, station.at / ROAD_TILE_METRES);
    }
  }
  position.needsUpdate = true;
  uv.needsUpdate = true;

  // **Every triangle has to be turned over, and without this the whole road is
  // invisible.**
  //
  // `PlaneGeometry` is authored in the XY plane facing **+Z**, and its index is
  // wound to be front-facing seen from there. The loop above keeps that index
  // and rewrites the vertices into the **XZ** plane — rows running along the
  // road, columns across it. Going from (right, up) to (across, along) flips the
  // handedness of the surface, so every one of those triangles ends up wound the
  // other way and the finished road faces the *ground*.
  //
  // Nothing about that is visible to a check that reads vertex positions —
  // `check:entrance-road` proved all 1287 of them were inside the corridor and
  // 0.06 m above the lawn, on all sixteen seeds, while the road could not be seen
  // at all: `MeshToonMaterial` is `FrontSide`, so a road facing down is culled
  // and you look straight through it at the grass. The only thing on screen was
  // the faint band of its own shading. Measured before the fix: 2272 of 2272
  // triangles facing down, mean vertex normal.y **-0.822**, against the gateway
  // spur beside it — a plain `roadRibbon`, built in world space — at +1.000.
  //
  // `check:entrance-road` now asserts the drawn road faces the sky, which is the
  // assertion that was missing rather than a second copy of this reasoning.
  //
  // **Whether to flip is measured off the first triangle**, not asserted once
  // and left. Which way the columns run is `roadRoute.ts`'s business now — its
  // inner normal turns round if the park is on the other side of the heading —
  // so a fixed "always reverse" would be right on the geometry it was written
  // against and silently wrong on any other. This asks.
  const index = geometry.getIndex();
  if (index && facesTheGround(position, index)) {
    for (let i = 0; i < index.count; i += 3) {
      const second = index.getX(i + 1);
      const third = index.getX(i + 2);
      index.setX(i + 1, third);
      index.setX(i + 2, second);
    }
    index.needsUpdate = true;
  }
  geometry.computeVertexNormals();

  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Does this indexed, near-horizontal geometry face downwards? Read off the
 * first triangle, which is enough for a ribbon: every quad in one is wound the
 * same way as its neighbours, and it is the *inherited* winding of the whole
 * sheet that flips, never one triangle of it.
 */
function facesTheGround(position: BufferAttribute, index: BufferAttribute): boolean {
  if (index.count < 3) return false;
  const a = index.getX(0);
  const b = index.getX(1);
  const c = index.getX(2);
  const abx = position.getX(b) - position.getX(a);
  const abz = position.getZ(b) - position.getZ(a);
  const acx = position.getX(c) - position.getX(a);
  const acz = position.getZ(c) - position.getZ(a);
  return abz * acx - abx * acz < 0;
}


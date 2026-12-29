/**
 * **Tap to go: does a long journey fast-forward the world, and is it still a
 * walk in everything but the clock?**
 *
 * ```
 * pnpm run check:tap-dash
 * ```
 *
 * Jim, 11 November 2026: *"if selecting a place on the map more than a short
 * distance away, the player should run there at super-speed … normal for
 * journeys of less than 1.5s seconds, and ramp up linearly to provide a max
 * travel time of about 4s."* And 19 December 2026: *"instead of running
 * super-fast, time should speed up when travelling a long way."* The curve is
 * `src/entities/tapDash.ts`, one owner, and it now picks how much faster the
 * whole world runs (`src/entities/timeWarp.ts` eases into it) rather than how
 * fast she runs; the name "dash" is kept for the check and its pins. This
 * proves three things about it, on the real park.
 *
 * Each journey is run the way `Game.tick` runs a frame: the navigator's
 * `timeScale` read at the frame's start, the warp turning the real frame into
 * game time, her strides, her pets and the sliced physics all given that game
 * time, and the door-to-door time counted on the wall clock.
 *
 * ## 1. The curve and the warp (pure, in the parent)
 *
 * Asked of `tapDash.ts`'s own functions over a 0.05 m grid to 1 km: real time
 * up to 1.5 s of walking; continuous at the threshold; travel time never
 * falling as the journey grows; never reaching 4 s; at or above a sprint on the
 * wall clock for every journey of 3.5 s or more at a walk; and a stride that
 * fits inside every radius the navigator steers by and inside
 * `PLAYER_LONGEST_STEP`, on the longest frame a warp ever makes. And of
 * `TimeWarp` itself, frames fed by hand: it eases in over a fraction of a
 * second, it is real time the frame a journey is taken away, and a hitch is
 * not fast-forwarded whole.
 *
 * ## 2. Real journeys on real parks (a child per seed)
 *
 * **Nobody else is in the park** (Jim, 11 Dec 2026: *"this is a test right?
 * for determinism, run this test with nobody else in the park"*). The
 * crowd's children and their pets are taken out of the world before anything
 * runs, and the journeys are walked with none of her own companions either:
 * since #891 everyone is solid, and whether a dash met a child on the way —
 * standing where it spawned, or walking on the crowd's own clock — said more
 * about the run order than about the dash. Her pets are asked about in their
 * own run (below), still with nobody else in the park.
 *
 * Each seed's park is built headlessly (`park-harness.mts`) and the **real**
 * `Player` is walked by the **real** `TapNavigator`, frame by frame, through the
 * game's own stride loop (`entities/frameStrides.ts`, which `Game.tick` runs).
 * Nothing about movement is modelled here. Journeys are drawn from the park's
 * own routes with a seeded RNG — the longest few the park has, a spread of the
 * rest, and some under the threshold — and each one is run twice, at frame
 * steps of 1/60 and 1/30: only frame rates the game targets (30 fps and up;
 * the target is 120). Jim, 11 Dec 2026, *"I don't care about 12fps
 * nonsense"* — the runs at the clamp (1/12 s, `MAX_FRAME_DELTA`) were
 * deleted. A single clamped frame is still asked about: the hitch below.
 *
 * Per journey it asserts:
 *
 * - **Short ones are walks in real time**: under the threshold she never
 *   goes faster than the walk and the world is never fast-forwarded.
 * - **She always walks**: on every journey her own speed, in game time, never
 *   passes the walk; every long one fast-forwards the world instead.
 * - **Long ones arrive in about 4 s**: every dash arrives within
 *   {@link ARRIVE_BY} seconds, and the longest route on each seed takes at
 *   least {@link LONGEST_AT_LEAST} — the cap is reached, not merely respected.
 * - **Arrival is the walk's arrival**: the same journey is also *walked*
 *   (the dash forced off — the control), and the dash must arrive wherever the
 *   walk does, come to rest no further from the marker than the walk does
 *   (+{@link REST_SLACK}), and never fail a journey the walk completes.
 * - **Her pets arrive with her**, in a run of their own: two pets bought as a
 *   child buys them, walking in her parade exactly as `Game` builds it, on
 *   every journey of {@link PET_ROUTE_METRES} or more at both frame steps —
 *   only how far behind her they are when she arrives is asserted there.
 * - **No tunnelling.** Every stride of the dash is swept at 5 cm, and at every
 *   sample her centre-line is asked of the physics (`Physics.standsClear`, a
 *   column {@link TUNNEL_PROBE_RADIUS} thick from a step over her feet to the
 *   top of her head, people aside): her body is kept a radius off everything,
 *   so anything solid on the line through her middle is her inside it — a
 *   tunnel. The step's height is left out, so a kerb she steps up onto is
 *   not one. No stride may exceed `PLAYER_LONGEST_STEP`.
 *
 * ## 3. The instrument's control, every run
 *
 * An instrument that cannot find a tunnel is not evidence there is none. So
 * every seed also sweeps a straight line across the park at foot level from
 * its longest journey's start to its end — what a dash with no collision at
 * all would trace — and the sweep must find tunnels in it; and the walked
 * journeys must give none, which says the sweep's zero on the dash is not a
 * sweep that flags everything either. Both counts are printed on every run.
 * (Switching collision off in the real player is no control: her body is
 * the physics' own, and a routed journey goes round what it would tunnel
 * through anyway.)
 *
 * Proven red — see the PR for the transcripts: the curve's clause with
 * `DASH_MAX_SECONDS` raised to 5; arrival with the brake removed
 * (`DASH_BRAKE_SECONDS = 0`); and the sweep by its own control above.
 */
import './headless-canvas.mjs';
import { execFile } from 'node:child_process';
import { cpus } from 'node:os';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import {
  DASH_BRAKE_SECONDS,
  DASH_CADENCE_SPEED,
  DASH_CRUISE_SECONDS,
  DASH_MAX_SECONDS,
  DASH_STRIDE,
  DASH_THRESHOLD_METRES,
  DASH_WALK_SECONDS,
  dashBoost,
  dashBoostNow,
  dashCruiseSpeed,
  dashSeconds,
  dashSubsteps,
  DASH_MAX_STRIDES,
} from '../src/entities/tapDash.ts';
import { GRAVITY, JUMP_SPEED, MAX_FRAME_DELTA, PLAYER_LONGEST_STEP, PLAYER_MAX_SPEED, PLAYER_SPRINT_MULTIPLIER } from '../src/core/constants.ts';
import { TimeWarp, WARP_STEADY_MAX } from '../src/entities/timeWarp.ts';
import { ARRIVE_RADIUS, WAYPOINT_RADIUS } from '../src/entities/TapNavigator.ts';
import { bandWalkedThrough, type PortalBand } from '../src/world/tapSpacing.ts';
import { SUPPORTED_PARK_SEEDS } from '../src/world/prebuilt/parkFileName.ts';
import { offeredParkFile } from '../src/world/prebuilt/parkFileStore.ts';

/** The seeds walked: the canonical park, and 0, 6 and 13 once they are in the game again. */
const SEEDS = [5, 0, 6, 13].filter((seed) => SUPPORTED_PARK_SEEDS.includes(seed));

/**
 * **Journeys walked whatever the seeded stream draws**: routes that once
 * caught a real fault, kept so a redraw cannot drop them.
 *
 * Until 13 Dec 2026 the routes were drawn from the same stream the park build
 * spends, and three.js spends it on every UUID (167,592 draws building seed 0
 * on 5688e7b0), so any PR that added a material anywhere redrew every route.
 * The draws have their own stream now (`child`), so they move only when the
 * park under them does; the faults found while they still moved are pinned
 * here all the same.
 *
 * **A pin is a journey on one park, and goes with it.** When a park is
 * re-solved its pins are re-found on the new one against a control — the fix
 * the pin guards taken out, the journey red; put back, green — and the `why`
 * says which. Re-found 13 Dec 2026 for #895's re-solve of every park: seed 0's
 * kerb pin (a 0.33 m kerb at (25.5, -38.35), its fix `stepLookahead`, which
 * #896 removed with the old engine — nothing left to re-find it against),
 * seed 13's fence pin and seed 9's fence-and-bridge pin no longer routed.
 * Their replacements below were drawn on the new parks (3000 extra draws, the
 * longest and the off-the-map starts) and each run under three controls: the
 * hop-when-blocked fix out, the dash-when-clear fix (`DASH_CLEAR_AHEAD`) out,
 * and both out.
 *
 * Re-found again 14 Dec 2026 for #906's re-solve (the ball pit grown, every
 * park solved afresh): seed 5's bridge pin and seed 9's fairy-light pin no
 * longer routed, and the rest, though they still routed, no longer ran red
 * under any control (seed 0's two, seed 9's longest, seed 13's — 3.0-4.0 s
 * with both fixes out). Five pins stand where six did, each drawn from 3500
 * extra routes on the new park (the 150 longest scanned) and each green with both fixes
 * in, and red at both 1/60 and 1/30 (over ARRIVE_BY, then 4.35 s) with the hop
 * out, the clear-dash out and both out.
 *
 * And again for park 5 alone (#909: restart 7, solved under the race camera
 * invariants): seed 5's pin no longer routed. 16,065 routes drawn across the
 * park (the 1,150 longest scanned) held none red under all three controls:
 * where the hop bit, the clear-dash added 0.15-0.2 s; where the clear-dash
 * bit, the hop did nothing, and most such routes were already late with both
 * fixes in. So the replacement's start was drawn, by the same stand test, in a
 * 2.5 m disc on the track side of the railway fence at (92, 21.7), where both
 * bite on one route. Same bar: green with both fixes in, red at both frame
 * steps under each control.
 *
 * And again for #946, the combined layout (parks 0, 5, 9 and 13 at restarts
 * 7, 20, 2 and 12): none of the five pins stood. Four no longer routed, their
 * parks being other restarts now, and seed 5's routed but no longer bit
 * (3.98 / 4.00 s whatever was taken out). The bar is {@link ARRIVE_BY}, 4.5 s
 * since #921, so a fix taken out must now cost a pin past 4.5 s. Of about
 * 2,900 routes drawn on each park (the longest 62-150 of them scanned at
 * 1/60), none ran past it with the hop out, and one each on parks 5 and 13
 * with the clear-dash out. The hop bites only on a start off her map
 * (`NavGrid.canStandAt` false: beside a knee-high barrier, which holds her),
 * so the starts were drawn there, by the same stand test: 300-400 routes a
 * park, the longest 42-114 scanned, gave one to three that bite under all
 * three at both frame steps. One pin a park, the widest margins. Scanned by a copy of this check's child
 * with each fix taken out at runtime (`player.blocked` reading false,
 * `clearAhead` answering false), and proved in this check by reversing
 * #901's two edits in the source — which is not quite the same thing: the
 * runtime hop-out held seed 0's start for 44.7 s and cost seed 9's route
 * 0.2 s, and the source edit does neither. Every number in a `why` is the
 * source edit's. Under it, with the hop out, parks 0, 5 and 13 go red
 * (4.60-4.67 s) and park 9 stays green (4.33 s); with the clear-dash out, and
 * with both out, all four go red (4.60-5.07 s).
 *
 * **Since 19 Dec 2026 the dash is a time warp** (`timeWarp.ts`): she walks
 * while the world runs faster, so there is no 60 m/s slide along a face to
 * recover from, and the clear-dash fix (`DASH_CLEAR_AHEAD`) went with the
 * dash. The pins stand as long journeys started off her map, where the hop
 * still bites; every number in a `why` below is the dash's, measured before.
 *
 * **Park 9 was retired on 25 Dec 2026** (eight parks, not sixteen) and its pin
 * went with it: it never bit under the hop, only under the clear-dash fix that
 * went with the dash, so it guarded nothing the others do not. Park 6 is
 * walked in its place.
 *
 * Re-found for park 5 on 26 Dec 2026, on the planet of 272.9 m (#1073), where
 * the old pin no longer routed. Her map now agrees with her body: of 11,202
 * spots drawn off it none was clear to stand on, so the hop bites only on
 * ground the map closes to routes, the railway's. Of 900 routes drawn from
 * there four hopped, and this one arrives only because of it.
 */
const PINNED_JOURNEYS: readonly { readonly seed: number; readonly from: { x: number; z: number }; readonly to: { x: number; z: number }; readonly why: string }[] = [
  {
    seed: 0,
    from: { x: -55.739444974757475, z: -36.99988503315264 },
    to: { x: 61.91737737685287, z: 47.264840900534054 },
    why:
      'a 231.8 m route from off her map (drawn on park 0\'s restart 7, #946): 4.38 s door to door at 1/60 and 4.40 s at 1/30; ' +
      'without the hop the moment she is blocked, 4.57 s / 4.60 s; without the dash once clear (`DASH_CLEAR_AHEAD`), 4.92 s / 4.60 s; without both, 4.60 s / 4.60 s',
  },
  {
    seed: 5,
    from: { x: 41.515231694725735, z: 32.849679215874524 },
    to: { x: -48.225516867451546, z: -53.04571617760209 },
    why:
      'a 143 m route from beside the railway at Sunny Side: 3.77 s door to door at 1/60 and 3.73 s at 1/30; ' +
      'without the hop she never arrives at 1/60, held on the ballast by a carriage, and takes 3.80 s at 1/30',
  },
  {
    seed: 5,
    from: { x: 77.23747049657237, z: -66.78986552605947 },
    to: { x: -93.08702638041193, z: 40.72662092008613 },
    why:
      'a 273.7 m route between the foot of the fast coaster\'s stair and a leg of its station, for her pets: without their slide ' +
      'along what they walk into (`ParadeMember.embody`) the kitten stands in the crease there and the bunny behind it, 14 m from her when she arrives',
  },
  {
    seed: 13,
    from: { x: 57.45362271603716, z: -12.532769922634223 },
    to: { x: 73.42252064055107, z: 45.234256023616005 },
    why:
      'a 178.4 m route from off her map (drawn on park 13\'s restart 12, #946): 4.43 s door to door at 1/60 and 1/30; ' +
      'without the hop the moment she is blocked, 4.67 s at both; without the dash once clear (`DASH_CLEAR_AHEAD`), 4.97 s at both; without both, 5.05 s / 5.07 s',
  },
];

/**
 * **The parks this run walks** — {@link SEEDS}, unless the `--import` hook
 * has bound the process to one park file (`LGP_PARK_FILE`,
 * `ts-extension-resolver-register.mjs`). Every child inherits that binding and
 * refuses any other seed before measuring anything, so the run walks the
 * file's park alone and says on stderr which seeds it did not. The hook
 * ignores the file under a park-changing switch, and then offers nothing here
 * (`builtParkFileOf` declines while `LGP_PARK_FILE` is set) — so all four are
 * walked, exactly as the children will build them.
 */
function seedsToWalk(): readonly number[] {
  const supplied = process.env['LGP_PARK_FILE'] ? offeredParkFile() : null;
  if (supplied === null) return SEEDS;
  const unwalked = SEEDS.filter((seed) => seed !== supplied.seed);
  process.stderr.write(
    `check:tap-dash: LGP_PARK_FILE is seed ${supplied.seed}'s park — walking that park only; seeds ${unwalked.join(', ')} are NOT walked this run\n`,
  );
  return [supplied.seed];
}
/** Frame steps each journey is run at: 60 and 30 fps (no 12 fps runs: Jim, 11 Dec 2026). */
const FRAME_STEPS = [1 / 60, 1 / 30];
/**
 * Every dash must have arrived by this, in seconds. "About 4 s".
 *
 * 4.5 s, raised from 4.35 for the planet's warp (Decision 13, PR #921): park
 * 5's longest route (78.6, 32.8) to (-4.9, -65.3) ran 4.43 s, half a second
 * caught on the water-fight hedge's end. Jim, 15 Dec 2026: *"just increase
 * the budget, I don't care"*.
 */
const ARRIVE_BY = DASH_MAX_SECONDS + 0.5;
/**
 * And this much more for each hop on the route it was planned: a jump is taken
 * in real time, never fast-forwarded (`TapNavigator.toNextHop`, #979), so it
 * costs the time she is in the air. Her own numbers.
 */
const HOP_ALLOWANCE = (2 * JUMP_SPEED) / GRAVITY;
/** The longest route on a seed must take at least this: the cap is reached. */
const LONGEST_AT_LEAST = 3.6;
/** How much further from the marker than the walk a dash may come to rest. */
const REST_SLACK = 0.1;
/** Metres inside something solid, at her centre, that count as a tunnel. */
const TUNNEL_PROBE_RADIUS = 0.01;
/** A phone held upright: the narrowest view the game ever has. */
const PHONE = { width: 390, height: 844 };
/**
 * How far she may drift from where she stands on screen at rest, in NDC
 * (1 = half the screen), on a dash of 250 m or more on the phone above. 0.35
 * keeps her inside the middle third of a portrait phone at 85 m/s. Before
 * `cameraLead` she was 6 m behind the focus there, about 1.1 of a 5.5 m half.
 */
const CAMERA_DRIFT_LIMIT = 0.35;
/** Routes at least this long have the on-screen camera clause asserted. */
const CAMERA_ROUTE_METRES = 250;
/** Routes at least this long have the pets clause asserted — where QA saw them left behind. */
const PET_ROUTE_METRES = 90;
/** How far her furthest pet may be when she arrives, in metres. On main they trail by at most 4.9 m. */
const PET_ARRIVAL_LIMIT = 5;
/**
 * The most a hitch frame may fast-forward, in ordinary 60 fps frames of the
 * journey's speed-up, on top of the hitch itself in real time. The check's
 * own number, not `timeWarp.ts`'s `WARP_HITCH_FRAMES`: a check that read its
 * limit off the thing under test would pass whatever that thing was set to.
 */
const HITCH_FRAMES_ALLOWED = 1.5;

const run = promisify(execFile);
const HERE = fileURLToPath(import.meta.url);

// ===================================================================== child

interface Stride {
  x: number;
  y: number;
  z: number;
  ground: number;
  hop: number;
  speed: number;
  /** How far her own speed carried her this stride: speed × the stride's time. */
  step: number;
}

interface JourneyRun {
  readonly arrived: boolean;
  readonly seconds: number;
  readonly restDistance: number;
  readonly maxSpeed: number;
  /** The longest stride her own speed made (speed × stride time). */
  readonly maxStride: number;
  /** The furthest she moved in one stride by any means — put-downs included. Reported, not asserted. */
  readonly maxMoved: number;
  readonly maxStrides: number;
  readonly tunnels: number;
  readonly firstTunnel: string | null;
  /** Frames after which `previousPosition` / the frame path did not span the frame. */
  readonly contractBroken: number;
  readonly firstContract: string | null;
  /** Where a journey that did not arrive ended, and what was within 5 cm of her body there; null if it arrived. */
  readonly stoppedAt: string | null;
  /** Whether a door-sized band was stood across this route, and whether she walked through it. */
  readonly bandTested: boolean;
  readonly bandFired: boolean;
  /** Furthest she drifted from her resting place on a 390×844 screen, in NDC (1 = the screen's half). */
  readonly cameraWorst: number;
  /** The furthest of her pets from her, in metres, the moment she arrives. */
  readonly petsAtArrival: number;
  readonly pets: number;
  /** Pets in her backpack as she arrived: nothing is measured of them. */
  readonly petsStowed: number;
  /** Metres she moved on the hitch frame, when the run had one. */
  readonly hitchTravel: number;
  /** The time scale the world ran at on the hitch frame. */
  readonly hitchScale: number;
  /** Whether the run had its hitch: false when the world never reached the journey's speed-up. */
  readonly hitchDone: boolean;
  /** The most the world was fast-forwarded on this run: 1 = real time throughout. */
  readonly maxScale: number;
}

interface JourneyReport {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly metres: number;
  readonly cruise: number;
  readonly dt: number;
  /** Hops on the route as planned. */
  readonly hops: number;
  /** One of {@link PINNED_JOURNEYS}. */
  readonly pinned: boolean;
  readonly dash: JourneyRun;
  readonly walk: JourneyRun;
}

/** One journey of the pets run: only how far behind her they are when she arrives is asked of it. */
interface PetReport {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly metres: number;
  readonly dt: number;
  readonly arrived: boolean;
  readonly petsAtArrival: number;
  readonly pets: number;
  readonly petsStowed: number;
  readonly pinned: boolean;
}

interface SeedReport {
  readonly seed: number;
  readonly longestRoute: number;
  /** Pairs drawn whose route may hop, and the hops among them on or off the railway. */
  readonly freeRoutes: number;
  readonly overTheFence: readonly string[];
  readonly journeys: readonly JourneyReport[];
  readonly controlTunnels: number;
  readonly controlSamples: number;
  readonly interior: readonly JourneyReport[];
  /** The pets run: her line with her and nobody else in the park, on every journey of {@link PET_ROUTE_METRES} or more. */
  readonly pets: readonly PetReport[];
  readonly hitch: { readonly metres: number; readonly cruise: number; readonly travel: number; readonly scale: number; readonly done: boolean; readonly arrived: boolean };
}

/** A seeded stream (mulberry32) starting from `start`. */
function seededStream(start: number): () => number {
  let state = start >>> 0 || 1;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function child(seed: number): Promise<void> {
  // Deterministic: nothing below may depend on the wall clock or Math.random.
  Math.random = seededStream(seed * 2654435761);
  /**
   * **The journeys draw from a stream of their own**, seeded by the seed
   * alone. They used to draw from `Math.random`'s, after the park build had
   * spent it — three.js spends it on every UUID, 167,592 draws building seed 0
   * on 5688e7b0 — so any PR that added a material anywhere redrew every
   * journey, and a fault could appear on one branch and vanish on the next
   * (seed 5's 191.5 m pets route, drawn only once the ball pit landed). Now a
   * journey moves only when the park under it does.
   */
  const random = seededStream((seed + 1) * 0x9e3779b1);

  const { Vector3 } = await import('three');
  const { buildHeadlessPark, quietly } = await import('./park-harness.mts');
  const { Player } = await import('../src/entities/Player.ts');
  const { TapNavigator } = await import('../src/entities/TapNavigator.ts');
  const { FrameStrides } = await import('../src/entities/frameStrides.ts');
  const { TimeWarp } = await import('../src/entities/timeWarp.ts');
  const { distanceToRailCorridor } = await import('../src/world/train/plan.ts');
  const { FENCE_OFFSET } = await import('../src/world/train/clearance.ts');
  const { substepsFor } = await import('../src/physics/Physics.ts');
  const { playerNavGrid } = await import('../src/world/playerLattice.ts');
  const { MAX_ROUTE_WAYPOINTS } = await import('../src/world/NavGrid.ts');
  const { PARK_BOUNDARY } = await import('../src/world/boundary.ts');
  const { altitudeAt, terrainHeight } = await import('../src/world/terrain.ts');
  const { PLAYER_RADIUS } = await import('../src/core/constants.ts');
  const { KID_HEIGHT } = await import('../src/art/models/kidHeight.ts');
  const { BUILDING_STEP_UP } = await import('../src/core/constants.ts');
  const { SPACE_GARDEN, spaceAt } = await import('../src/world/spaces.ts');
  const { NavGrid } = await import('../src/world/NavGrid.ts');
  const { circleBoundary } = await import('../src/world/boundary.ts');
  const { HOTEL_PLAY_RADIUS } = await import('../src/core/constants.ts');
  const { LOBBY } = await import('../src/world/hotel/layout.ts');
  const { PLAYER_PUT_DOWN } = await import('../src/entities/Player.ts');
  const { gameStore } = await import('../src/state/index.ts');
  const { SAVE_VERSION } = await import('../src/state/save.ts');
  const { shopItem } = await import('../src/world/building/shops/catalogue.ts');
  const { Parade } = await import('../src/entities/parade/Parade.ts');

  const park = quietly(() => buildHeadlessPark());
  const world = park.world;
  const physics = world.physics;
  const { Quaternion } = await import('three');
  const { upFor } = await import('../src/world/up.ts');
  /** Where she is and every solid within 5 cm of her body there, by name (her own aside): for a journey that did not arrive. */
  const stoppedHere = (): string => {
    const p = player.position;
    const up = upFor(p.x, p.y, p.z, new Vector3());
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up); // flat-ok: her capsule is built along +Y, turned onto the local up
    const half = KID_HEIGHT / 2;
    const own = (player as unknown as { body: { collider: { handle: number } } }).body.collider.handle;
    const names = new Set<string>();
    physics.world.intersectionsWithShape(
      { x: p.x + up.x * half, y: p.y + up.y * half, z: p.z + up.z * half },
      { x: turn.x, y: turn.y, z: turn.z, w: turn.w },
      new physics.R.Capsule(Math.max(0, half - PLAYER_RADIUS), PLAYER_RADIUS + 0.05),
      (collider) => {
        if (collider.handle !== own) names.add(physics.infoOf(collider)?.what ?? 'a solid');
        return true;
      },
    );
    return `(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}) round her: ${[...names].join(', ') || 'nothing'}`;
  };
  const camera = park.camera;
  const player = quietly(() => new Player(physics, camera, new Vector3(0, 0, 0)));
  park.scene.add(player.group);
  quietly(() => world.attachPlayer(player));
  // Attaching her starts the cat-bus arrival, which holds her as a ride until
  // `Game` hands her the controls. There is no arrival here: hand them over.
  if (player.riding) quietly(() => player.endRide({ x: 0, y: terrainHeight(0, 0), z: 0 } as never));
  if (player.riding) throw new Error('check:tap-dash: the player is still riding after endRide — nothing below could move her');
  const navGrid = quietly(() => playerNavGrid(world));

  /**
   * The input surface `Player` and `TapNavigator` use, with no devices behind
   * it. `setNavigationMove` clamps to the unit stick as `InputSystem`'s does.
   * `hopForNavigation()` — the navigator hopping her onto its map — is seen
   * by `justPressed` from the next frame's start, for that frame, as
   * `InputSystem.update` turns it into one frame's hop.
   */
  const input = {
    moveX: 0,
    moveY: 0,
    manualMoveActive: false,
    sprint: false,
    jumpAsked: false,
    jumpNow: false,
    hopForNavigation(): void {
      this.jumpAsked = true;
    },
    /** A frame's start: `InputSystem.update`. */
    beginFrame(): void {
      this.jumpNow = this.jumpAsked;
      this.jumpAsked = false;
    },
    setNavigationMove(x: number, y: number): void {
      const length = Math.hypot(x, y);
      this.moveX = length > 1 ? x / length : x;
      this.moveY = length > 1 ? y / length : y;
    },
    setNavigationSprint(active: boolean): void {
      this.sprint = active;
    },
    isDown(action: string): boolean {
      return action === 'sprint' && this.sprint;
    },
    justPressed(action: string): boolean {
      return action === 'jump' && this.jumpNow;
    },
  };
  const navigator = quietly(() => new TapNavigator(player, camera, input as never, navGrid));
  let strides = new FrameStrides();

  // **Nobody else in the park** (see the header): every child of the crowd and
  // every pet of theirs out of the world, before anything runs. The crowd is
  // never stepped here either, so nobody comes back.
  let outOfThePark = 0;
  physics.flush();
  physics.world.forEachCollider((collider) => {
    const what = physics.infoOf(collider)?.what ?? '';
    if (what.startsWith('child: ') || what.startsWith('pet of ')) {
      collider.setEnabled(false);
      outOfThePark += 1;
    }
  });
  if (outOfThePark === 0) throw new Error('check:tap-dash: found no crowd to take out of the park — has its naming changed? Nobody else in the park is then unproven');
  process.stderr.write(`check:tap-dash: seed ${seed}: ${outOfThePark} of the crowd (children and their pets) out of the park for every run\n`);

  // **Her pets come with her** (#745's QA: on routes over ~90 m they were
  // 40-120 m behind when she stopped) — in their own run, after the rest
  // (below). Two of them, bought as a child buys them; her parade is built
  // only for that run, so no journey before it has a companion in it.
  gameStore.hydrate({ v: SAVE_VERSION, at: 0, purchases: 0, game: {}, flags: {} });
  gameStore.earn(1000);
  for (const id of ['pet.bunny', 'pet.kitten']) {
    const spec = shopItem(id);
    if (!spec || gameStore.buy(spec).outcome !== 'kept') throw new Error(`check:tap-dash: could not buy ${id} — the pets clause would measure nobody`);
  }
  gameStore.setCarried(null);
  /** Her line, in the pets run: her parade exactly as `Game` builds it, the same `NavGrid`, fed every stride by the game's own stride loop. */
  type Line = { parade: InstanceType<typeof Parade>; followers: { root: { position: InstanceType<typeof Vector3> }; waiting: boolean }[] };
  const context = {
    dt: 1 / 60,
    timeScale: 1,
    elapsed: 0,
    input: input as never,
    playerPosition: player.position,
    cameraForward: camera.forward,
    frame: 0,
  };
  if (Math.hypot(camera.right.x, camera.right.z) < 0.5 || Math.hypot(camera.forward.x, camera.forward.z) < 0.5) {
    throw new Error('check:tap-dash: the headless camera has no ground basis — the stick would steer nowhere');
  }

  // Private state read, not modelled: the navigator's own route length and
  // target, and the player's own ground and hop height.
  const nav = navigator as unknown as {
    remainingRoute(): number;
    cruiseBoost: number;
    target: { x: number; y: number; z: number };
    route: Float32Array;
    routeLength: number;
    routeJumps: Uint8Array;
  };
  // The hotel tower door's own band: the size every check below stands across a route.
  const doorBand = world.hotel.towerDoorBand();
  const body = player as unknown as { groundHeight: number; hopClearance: number };

  // ---- the journeys, from the park's own routes
  const R = PARK_BOUNDARY.maxRadius;
  const openGround = (x: number, z: number): boolean => {
    if (PARK_BOUNDARY.distanceToEdge(x, z) < 4) return false;
    if (spaceAt(x, z) !== SPACE_GARDEN) return false;
    // Her body and a margin, stood on the ground there, clear of
    // everything — the ground itself, not a top a step up.
    const ground = terrainHeight(x, z);
    const stand = physics.standingSpot({ radius: PLAYER_RADIUS + 0.4, height: KID_HEIGHT }, x, ground, z, 0, { people: false });
    return stand !== null && Math.abs(altitudeAt(stand.x, stand.y, stand.z)) <= 0.1;
  };
  const spot = (): { x: number; z: number } | null => {
    for (let tries = 0; tries < 200; tries += 1) {
      const x = (random() * 2 - 1) * R;
      const z = (random() * 2 - 1) * R;
      if (openGround(x, z)) return { x, z };
    }
    return null;
  };
  const out = new Float32Array(MAX_ROUTE_WAYPOINTS * 2);
  interface Pair {
    from: { x: number; z: number };
    to: { x: number; z: number };
    metres: number;
  }
  const pairs: Pair[] = [];
  // **No route across the park hops onto the railway or off it.** Her own
  // routes hop (`findRoute`'s `free`), and the fence is low enough: a route
  // over it at a station put her down between the fence and the train, where
  // she stuck (#979 to 25 Dec 2026). Asked of every pair drawn that neither
  // starts nor ends on the line.
  const ofRail = (x: number, z: number): boolean => distanceToRailCorridor(x, z) < FENCE_OFFSET;
  const overTheFence: string[] = [];
  let freeRoutes = 0;
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const from = spot();
    const to = spot();
    if (!from || !to) continue;
    const fy = terrainHeight(from.x, from.z);
    const ty = terrainHeight(to.x, to.z);
    const freeCount = navGrid.findRoute(from.x, from.z, fy, to.x, to.z, ty, out, true);
    if (freeCount > 0 && !ofRail(from.x, from.z) && !ofRail(to.x, to.z)) {
      freeRoutes += 1;
      for (let i = 0; i < freeCount; i += 1) {
        if (navGrid.lastRouteJumps[i] !== 1) continue;
        const ax = i === 0 ? from.x : (out[i * 2 - 2] ?? 0);
        const az = i === 0 ? from.z : (out[i * 2 - 1] ?? 0);
        const bx = out[i * 2] ?? 0;
        const bz = out[i * 2 + 1] ?? 0;
        if (ofRail(ax, az) || ofRail(bx, bz)) {
          overTheFence.push(`(${ax.toFixed(2)}, ${az.toFixed(2)}) to (${bx.toFixed(2)}, ${bz.toFixed(2)}) on the way ${from.x.toFixed(1)}, ${from.z.toFixed(1)} to ${to.x.toFixed(1)}, ${to.z.toFixed(1)}`);
          break;
        }
      }
    }
    const count = navGrid.findRoute(from.x, from.z, fy, to.x, to.z, ty, out);
    if (count === 0 || !navGrid.lastRouteReachedGoal) continue;
    let metres = Math.hypot((out[0] ?? 0) - from.x, (out[1] ?? 0) - from.z);
    for (let i = 0; i < count - 1; i += 1) {
      metres += Math.hypot((out[i * 2 + 2] ?? 0) - (out[i * 2] ?? 0), (out[i * 2 + 3] ?? 0) - (out[i * 2 + 1] ?? 0));
    }
    pairs.push({ from, to, metres });
  }
  // **The short ones are drawn short.** Two spots drawn anywhere in the park are hardly ever within a few steps of each
  // other: none of 500 were once the park grew (26 Dec 2026), and the short clause had nothing to ask of.
  const SHORT_METRES = DASH_THRESHOLD_METRES * 0.9;
  for (let attempt = 0; attempt < 200 && pairs.filter((pair) => pair.metres < SHORT_METRES).length < 4; attempt += 1) {
    const from = spot();
    if (!from) continue;
    const bearing = random() * Math.PI * 2;
    const reach = (0.5 + random() * 0.4) * DASH_THRESHOLD_METRES;
    const to = { x: from.x + Math.cos(bearing) * reach, z: from.z + Math.sin(bearing) * reach };
    if (!openGround(to.x, to.z)) continue;
    const count = navGrid.findRoute(from.x, from.z, terrainHeight(from.x, from.z), to.x, to.z, terrainHeight(to.x, to.z), out);
    if (count === 0 || !navGrid.lastRouteReachedGoal) continue;
    let metres = 0;
    for (let i = 0; i < count; i += 1) metres += Math.hypot((out[i * 2] ?? 0) - (i === 0 ? from.x : (out[i * 2 - 2] ?? 0)), (out[i * 2 + 1] ?? 0) - (i === 0 ? from.z : (out[i * 2 - 1] ?? 0)));
    if (metres < SHORT_METRES) pairs.push({ from, to, metres });
  }
  pairs.sort((a, b) => b.metres - a.metres);
  const longest = pairs.slice(0, 4);
  const short = pairs.filter((pair) => pair.metres < SHORT_METRES).slice(0, 4);
  const rest = pairs.slice(4).filter((pair) => pair.metres >= SHORT_METRES);
  const spread: Pair[] = [];
  for (let i = 0; i < 6 && rest.length > 0; i += 1) spread.push(rest[Math.floor((i / 6) * rest.length)] as Pair);
  const chosen = [...longest, ...spread, ...short];
  for (const pin of PINNED_JOURNEYS) {
    if (pin.seed !== seed) continue;
    const fy = terrainHeight(pin.from.x, pin.from.z);
    const ty = terrainHeight(pin.to.x, pin.to.z);
    const count = navGrid.findRoute(pin.from.x, pin.from.z, fy, pin.to.x, pin.to.z, ty, out);
    if (count === 0 || !navGrid.lastRouteReachedGoal) {
      throw new Error(`check:tap-dash: seed ${seed}'s pinned journey (${pin.from.x.toFixed(2)}, ${pin.from.z.toFixed(2)}) → (${pin.to.x.toFixed(2)}, ${pin.to.z.toFixed(2)}) no longer routes — the park changed under it; re-find ${pin.why}`);
    }
    let metres = Math.hypot((out[0] ?? 0) - pin.from.x, (out[1] ?? 0) - pin.from.z);
    for (let i = 0; i < count - 1; i += 1) {
      metres += Math.hypot((out[i * 2 + 2] ?? 0) - (out[i * 2] ?? 0), (out[i * 2 + 3] ?? 0) - (out[i * 2 + 1] ?? 0));
    }
    const drawn = chosen.some((pair) => Math.hypot(pair.from.x - pin.from.x, pair.from.z - pin.from.z) < 0.01 && Math.hypot(pair.to.x - pin.to.x, pair.to.z - pin.to.z) < 0.01);
    process.stderr.write(`check:tap-dash: seed ${seed}: pinned journey of ${metres.toFixed(1)} m (${drawn ? 'drawn this run as well' : 'not drawn this run; walked anyway'}) — ${pin.why}\n`);
    if (!drawn) chosen.push({ from: { ...pin.from }, to: { ...pin.to }, metres });
  }

  // ---- one journey, one way
  /**
   * `dash`: the game's frame — the navigator asks for a time scale, the warp
   * eases into it, and the world (her, her pets, the physics) is given that
   * much game time. `walk`: the control, the warp told real time throughout.
   */
  type Mode = 'dash' | 'walk';

  /** Her centre-line, thin, from a step over her feet to the top of her head. */
  const CENTRE_LINE = { radius: TUNNEL_PROBE_RADIUS, height: KID_HEIGHT - BUILDING_STEP_UP };
  const tunnelAt = (a: Stride, b: Stride): string | null => {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const samples = Math.max(1, Math.ceil(length / 0.05));
    const probe = new Vector3();
    for (let i = 0; i <= samples; i += 1) {
      const t = i / samples;
      // flat-ok: a straight lerp between two of her own positions at most a stride (0.5 m) apart — her drawn point along the path, not a height compared across the planet
      probe.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
      // Her centre-line, from a step over her feet to the top of her head:
      // her body is kept a radius off everything solid, so anything on that
      // line is her inside it. A top within a step of her feet — a kerb, a
      // bench, a knee-high fence she steps over — is under the line, and so
      // never a tunnel. Her feet are where she was, interpolated: in the air
      // over a wall she jumped, the line starts above it.
      const feet = probe.y + BUILDING_STEP_UP;
      if (!physics.standsClear(CENTRE_LINE, probe.x, feet, probe.z, { people: false })) {
        const hit = physics.groundBelow(probe.x, probe.y + KID_HEIGHT, probe.z, KID_HEIGHT - BUILDING_STEP_UP, { people: false });
        const what = hit ? (physics.infoOf(hit.collider)?.what ?? 'a solid') : 'a solid';
        return `centre-line inside ${what} at (${probe.x.toFixed(2)}, ${probe.y.toFixed(2)}, ${probe.z.toFixed(2)})`;
      }
    }
    return null;
  };

  // `LGP_TAP_DASH_DEBUG=x,z` prints every stride within 1.5 m of a point.
  const debugAt = process.env['LGP_TAP_DASH_DEBUG']?.split(',').map(Number) ?? null;
  // The camera measured on screen, at the size a phone held upright gives it:
  // the narrowest view the game has (`CAMERA_MIN_VIEW_WIDTH` across).
  camera.resize(PHONE.width, PHONE.height);
  const onScreen = new Vector3();
  const ndcOf = (): { x: number; y: number } => {
    camera.camera.updateMatrixWorld();
    onScreen.copy(player.position).project(camera.camera);
    return { x: onScreen.x, y: onScreen.y };
  };

  interface Journey {
    from: { x: number; z: number; y?: number };
    to: { x: number; z: number; y?: number };
    metres: number;
  }

  /**
   * One journey from a clean start. **Every run starts from the same state**
   * (#745's review): a dash that went wrong used to leave her airborne, with a
   * hop clearance or a boost, and the next run — the walk control — inherited
   * it. So the navigator is cancelled, the world put back to real time and she
   * is put down fresh before every run, whatever the last one did.
   *
   * `hitch`: one frame as long as the clamp allows, the first frame the world
   * is running at the journey's full speed-up — where a hitch fast-forwarded
   * whole would carry everything furthest.
   */
  const runJourney = (pair: Journey, dt: number, mode: Mode, steer = navigator, hitch = false, line: Line | null = null) => {
    // A fresh stride loop and warp per run, the warp settled at the run's own
    // frame rate — a device steadily at 30 fps is not having a hitch every
    // frame.
    strides = new FrameStrides();
    const warp = new TimeWarp();
    warp.settleAt(dt);
    navigator.cancel();
    steer.cancel();
    context.timeScale = 1;
    input.moveX = 0;
    input.moveY = 0;
    input.sprint = false;
    input.jumpAsked = false;
    input.jumpNow = false;
    player.poseThisUpdate = true;

    if (pair.from.y === undefined) quietly(() => player.teleport(pair.from.x, pair.from.z));
    else quietly(() => player.teleportTo(pair.from.x, pair.from.y as number, pair.from.z));
    quietly(() => steer.navigateTo(pair.to.x, pair.to.y ?? terrainHeight(pair.to.x, pair.to.z), pair.to.z));
    const steerState = steer as unknown as typeof nav;
    const metres = steerState.remainingRoute();
    const cruise = steerState.cruiseBoost;
    const hops = steerState.routeJumps.subarray(0, steerState.routeLength).reduce((sum, jump) => sum + jump, 0);
    const target = { x: steerState.target.x, z: steerState.target.z };

    // **A door across her route, at full speed** — the band the hotel's own
    // tower door is, stood across the middle of the planned route, narrow side
    // along her travel. `bandWalkedThrough` is the very question every door in
    // the game asks once a frame (Hotel, Library, Reptile House); a dash must
    // be seen walking through it on some frame.
    let band: PortalBand | null = null;
    if (mode === 'dash' && metres >= 30) {
      const route = steerState.route;
      const legs = steerState.routeLength;
      let px = player.position.x;
      let pz = player.position.z;
      let walked = 0;
      for (let i = 0; i < legs && !band; i += 1) {
        const qx = route[i * 2] ?? px;
        const qz = route[i * 2 + 1] ?? pz;
        const leg = Math.hypot(qx - px, qz - pz);
        if (walked + leg >= metres / 2 && leg > 2) {
          // On this leg, or — when the middle fell on legs too short to stand a
          // door across (`leg > 2`) — at this leg's start, which is where those
          // short legs end. Never before it: unclamped, `t` went negative and
          // stood the band off the route altogether, 2.7 m beside a dash that
          // went exactly where it was planned (seed 13, once #760 shifted the
          // seeded stream these routes are drawn from: band at (54.15, -2.69),
          // the route through (54.08, 0.14)).
          const t = Math.max(0, (metres / 2 - walked) / leg);
          band = {
            what: 'a door-sized band across the route',
            centreX: px + (qx - px) * t,
            centreZ: pz + (qz - pz) * t,
            halfAlong: Math.min(doorBand.halfAlong, doorBand.halfAcross),
            halfAcross: Math.max(doorBand.halfAlong, doorBand.halfAcross),
            yaw: Math.atan2(qx - px, qz - pz),
            y: player.position.y,
          };
        }
        walked += leg;
        px = qx;
        pz = qz;
      }
    }

    const trace: Stride[] = [];
    const record = (): void => {
      trace.push({
        x: player.position.x,
        y: player.position.y,
        z: player.position.z,
        ground: body.groundHeight,
        hop: body.hopClearance,
        speed: Math.hypot(player.velocity.x, player.velocity.z),
        step: (Math.hypot(player.velocity.x, player.velocity.z) * strides.lastMoveDt) / Math.max(1, strides.lastStrides),
      });
    };
    record();
    context.dt = dt;
    camera.snapTo(player.position);
    camera.update(context, player.position, player.velocity);
    const rest = ndcOf();
    let cameraWorst = 0;
    let seconds = 0;
    let arrived = false;
    let maxStrides = 1;
    let contractBroken = 0;
    let firstContract: string | null = null;
    let bandFired = false;
    let petsAtArrival = 0;
    let petsStowed = 0;
    let hitchTravel = 0;
    let hitchScale = 0;
    let hitchDone = false;
    let maxScale = 1;
    while (steer.isNavigating && seconds < 90) {
      // The hitch: one frame as long as the clamp allows, once the world is
      // running at the journey's full speed-up.
      const hitchNow = hitch && !hitchDone && warp.scale >= cruise * 0.99 && cruise > 1;
      const realDt = hitchNow ? MAX_FRAME_DELTA : dt;
      // The frame as `Game.tick` makes it: the navigator's ask, read before
      // anything steers, eased by the warp into the frame's game time.
      context.dt = warp.advance(realDt, mode === 'walk' ? 1 : steer.timeScale);
      context.timeScale = warp.scale;
      maxScale = Math.max(maxScale, warp.scale);
      context.elapsed += context.dt;
      context.frame += 1;
      const beforeX = player.position.x;
      const beforeZ = player.position.z;
      input.beginFrame();
      strides.step(context, steer, player, line?.parade ?? null, record);
      line?.parade.update(context);
      // And the physics catches up, as `Game.tick` ends every frame: sliced
      // while the world is fast-forwarded.
      physics.step(context.dt, warp.scale > 1 ? substepsFor(context.dt) : 1);
      if (hitchNow) {
        hitchDone = true;
        hitchScale = warp.scale;
        hitchTravel = Math.hypot(player.position.x - beforeX, player.position.z - beforeZ);
      }
      context.dt = dt;
      maxStrides = Math.max(maxStrides, strides.lastStrides);
      // **The frame's line, as every door reads it.** After a frame cut into
      // strides, `previousPosition` must be where the frame began and the
      // frame path must run from there to where she is, stride by stride.
      if (strides.lastStrides > 1) {
        const path = player.framePath;
        const xz = path.xz;
        const ok =
          player.previousPosition.x === beforeX &&
          player.previousPosition.z === beforeZ &&
          path.count === strides.lastStrides + 1 &&
          xz[0] === beforeX &&
          xz[1] === beforeZ &&
          xz[path.count * 2 - 2] === player.position.x &&
          xz[path.count * 2 - 1] === player.position.z;
        if (!ok) {
          contractBroken += 1;
          firstContract ??=
            `frame ${context.frame}: started at (${beforeX.toFixed(2)}, ${beforeZ.toFixed(2)}), previousPosition ` +
            `(${player.previousPosition.x.toFixed(2)}, ${player.previousPosition.z.toFixed(2)}), path of ${path.count} point(s) for ${strides.lastStrides} strides`;
        }
      }
      if (band && bandWalkedThrough(band, player)) bandFired = true;
      camera.update(context, player.position, player.velocity, player.framePath);
      const here = ndcOf();
      // flat-ok: NDC — a position on the phone's screen, not a height in the world
      cameraWorst = Math.max(cameraWorst, Math.abs(here.x - rest.x), Math.abs(here.y - rest.y));
      // The wall clock, which is what a child waits on.
      seconds += realDt;
      if (!steer.isNavigating) {
        arrived = Math.hypot(target.x - player.position.x, target.z - player.position.z) <= ARRIVE_RADIUS + 1e-6;
        for (const pet of line?.followers ?? []) {
          // In her backpack for want of room where the run began: with her,
          // and `root` is only where it was last drawn. Said, so a run that
          // measured nobody can be heard.
          if (pet.waiting) {
            petsStowed += 1;
            process.stderr.write(`check:tap-dash: seed ${seed}: ${metres.toFixed(1)} m at dt 1/${Math.round(1 / dt)}: a pet arrives in her backpack — nothing measured of it\n`);
            continue;
          }
          petsAtArrival = Math.max(petsAtArrival, Math.hypot(pet.root.position.x - player.position.x, pet.root.position.z - player.position.z));
        }
      }
    }
    // Hands off: she comes to rest wherever she comes to rest, in real time.
    context.dt = dt;
    context.timeScale = 1;
    for (let i = 0; i < Math.ceil(1.5 / dt); i += 1) {
      context.elapsed += dt;
      input.beginFrame();
      strides.step(context, steer, player, line?.parade ?? null, record);
      line?.parade.update(context);
      physics.step(dt);
    }
    const restDistance = Math.hypot(target.x - player.position.x, target.z - player.position.z);
    if (band && !bandFired && process.env['LGP_TAP_DASH_BAND']) {
      let near = Infinity;
      let at = '';
      for (const p of trace) {
        const d = Math.hypot(p.x - band.centreX, p.z - band.centreZ);
        if (d < near) { near = d; at = `(${p.x.toFixed(2)}, ${p.z.toFixed(2)}) hop ${p.hop.toFixed(2)}`; }
      }
      process.stderr.write(`band miss: ${metres.toFixed(1)} m dt ${dt.toFixed(3)} band (${band.centreX.toFixed(2)}, ${band.centreZ.toFixed(2)}) yaw ${band.yaw.toFixed(2)} ${band.halfAlong.toFixed(2)}x${band.halfAcross.toFixed(2)}; nearest stride ${near.toFixed(2)} m at ${at}; arrived ${arrived}\n`);
    }
    let tunnels = 0;
    let firstTunnel: string | null = null;
    let maxStride = 0;
    let maxMoved = 0;
    let maxSpeed = 0;
    for (let i = 1; i < trace.length; i += 1) {
      const a = trace[i - 1] as Stride;
      const b = trace[i] as Stride;
      // **The integration step, not the displacement.** What sub-stepping
      // promises is that her own speed never carries her further than
      // `PLAYER_LONGEST_STEP` in one `Player.update`. Her displacement can
      // exceed that legitimately: squeezed at the tip of two knee-high walls,
      // `nearestFit` sets her down at the nearest place she fits — 0.98 m in
      // one stride on seed 9 (main, 12 Nov), on a stride her speed moved 0.45
      // m. Where she ends up is the tunnel sweep's question, asked below of
      // every stride whatever moved her.
      maxStride = Math.max(maxStride, b.step);
      maxMoved = Math.max(maxMoved, Math.hypot(b.x - a.x, b.z - a.z));
      maxSpeed = Math.max(maxSpeed, b.speed);
      const hit = tunnelAt(a, b);
      if (debugAt && Math.hypot(b.x - debugAt[0], b.z - debugAt[1]) < 1.5) {
        process.stderr.write(`${mode} dt=${dt.toFixed(3)} (${b.x.toFixed(2)},${b.y.toFixed(2)},${b.z.toFixed(2)}) ground=${b.ground.toFixed(2)} hop=${b.hop.toFixed(2)} speed=${b.speed.toFixed(1)} ${hit ?? ''}\n`);
      }
      if (hit) {
        tunnels += 1;
        firstTunnel ??= hit;
      }
    }
    steer.cancel();
    const run: JourneyRun = {
      arrived,
      seconds,
      restDistance,
      maxSpeed,
      maxStride,
      maxMoved,
      maxStrides,
      tunnels,
      firstTunnel,
      contractBroken,
      firstContract,
      stoppedAt: arrived ? null : stoppedHere(),
      bandTested: band !== null,
      bandFired,
      cameraWorst,
      petsAtArrival,
      pets: line?.followers.length ?? 0,
      petsStowed,
      hitchTravel,
      hitchScale,
      hitchDone,
      maxScale,
    };
    return { run, metres, cruise, hops, samples: trace.length };
  };

  const journeys: JourneyReport[] = [];
  const isPinned = (pair: { readonly from: { x: number; z: number }; readonly to: { x: number; z: number } }): boolean =>
    PINNED_JOURNEYS.some((pin) => pin.seed === seed && Math.hypot(pin.from.x - pair.from.x, pin.from.z - pair.from.z) < 0.01 && Math.hypot(pin.to.x - pair.to.x, pin.to.z - pair.to.z) < 0.01);
  /** The journeys long enough for the pets run, at the frame step each was run at. */
  const petJourneys: { pair: Journey; dt: number }[] = [];
  for (const pair of chosen) {
    for (const dt of FRAME_STEPS) {
      const dash = runJourney(pair, dt, 'dash');
      const walk = runJourney(pair, dt, 'walk');
      if (dash.metres >= PET_ROUTE_METRES) petJourneys.push({ pair, dt });
      journeys.push({
        from: [pair.from.x, pair.from.z],
        to: [pair.to.x, pair.to.z],
        metres: dash.metres,
        cruise: dash.cruise,
        dt,
        hops: dash.hops,
        pinned: isPinned(pair),
        dash: dash.run,
        walk: walk.run,
      });
    }
  }
  // **A hitch does not pop her** (#745's QA): the longest route at 60 fps with
  // one frame as long as the clamp allows, once the world is at full speed-up.
  const hitchRun = runJourney(longest[0] as Pair, 1 / 60, 'dash', navigator, true);
  const hitch = {
    metres: hitchRun.metres,
    cruise: hitchRun.cruise,
    travel: hitchRun.run.hitchTravel,
    scale: hitchRun.run.hitchScale,
    done: hitchRun.run.hitchDone,
    arrived: hitchRun.run.arrived,
  };

  // **Her pets arrive with her** — their own run, still with nobody else in
  // the park. Her parade is built only now, so every run above was her alone.
  const parade = quietly(() => new Parade(player as never, world, camera));
  park.scene.add(parade.group);
  parade.setNavGrid(navGrid);
  // As `Game` wires it: her line keeps out of where her tap route goes.
  parade.watchWayAhead((out, reach) => navigator.wayAhead(out, reach));
  const line: Line = { parade, followers: (parade as unknown as { members: Line['followers'] }).members };
  const pets: PetReport[] = petJourneys.map(({ pair, dt }) => {
    const { run, metres } = runJourney(pair, dt, 'dash', navigator, false, line);
    return { from: [pair.from.x, pair.from.z], to: [pair.to.x, pair.to.z], metres, dt, arrived: run.arrived, petsAtArrival: run.petsAtArrival, pets: run.pets, petsStowed: run.petsStowed, pinned: isPinned(pair) };
  });

  // **Indoors** (#745's review): the park's journeys never leave the park, and
  // a hotel lobby or a castle deck is where a route can still be long enough
  // to dash. The lobby, with its own play bounds exactly as `Hotel.boundTo`
  // sets them and its own lattice, as `check:nav-routes` builds it: the lobby
  // floor to the gallery deck up the stairs, and the floor to the landing.
  const lobbyGrid = quietly(() => new NavGrid(world.physics, PLAYER_PUT_DOWN, circleBoundary(HOTEL_PLAY_RADIUS, LOBBY.originX, LOBBY.originZ), world.routeConnectors));
  const indoors = quietly(() => new TapNavigator(player, camera, input as never, lobbyGrid));
  const plan = LOBBY.mezzanine;
  if (!plan) throw new Error('check:tap-dash: the lobby declares no mezzanine — choose another interior journey');
  const lobby = (x: number, z: number, y: number) => ({ x: LOBBY.originX + x, z: LOBBY.originZ + z, y });
  const lobbyFloor = lobby(0, LOBBY.halfZ - 4, 0);
  const interiorTrips: Journey[] = [
    { from: lobbyFloor, to: lobby(6, (plan.minZ + plan.maxZ) / 2, plan.height), metres: 0 },
    { from: lobby(-LOBBY.halfX + 3, LOBBY.halfZ - 3, 0), to: lobby(LOBBY.halfX - 3, LOBBY.halfZ - 3, 0), metres: 0 },
  ];
  const interior: JourneyReport[] = [];
  for (const trip of interiorTrips) {
    for (const dt of FRAME_STEPS) {
      const dash = runJourney(trip, dt, 'dash', indoors);
      const walk = runJourney(trip, dt, 'walk', indoors);
      interior.push({ from: [trip.from.x, trip.from.z], to: [trip.to.x, trip.to.z], metres: dash.metres, cruise: dash.cruise, dt, hops: dash.hops, pinned: false, dash: dash.run, walk: walk.run });
    }
  }

  // **The instrument's control.** A child walked straight across the park at
  // foot level, through whatever stands in the way, in 0.5 m strides — what a
  // dash with no collision at all would trace. The sweep must find tunnels in
  // it; switching collision off in the real player cannot give this, because
  // her wedge and drop guards keep her out of solids on their own, and a
  // routed journey goes round them anyway.
  const across = longest[0] as Pair;
  const straight: Stride[] = [];
  const acrossMetres = Math.hypot(across.to.x - across.from.x, across.to.z - across.from.z);
  for (let d = 0; d <= acrossMetres; d += DASH_STRIDE) {
    const x = across.from.x + ((across.to.x - across.from.x) * d) / acrossMetres;
    const z = across.from.z + ((across.to.z - across.from.z) * d) / acrossMetres;
    const ground = terrainHeight(x, z);
    straight.push({ x, y: ground, z, ground, hop: 0, speed: 0, step: 0 });
  }
  let controlTunnels = 0;
  for (let i = 1; i < straight.length; i += 1) {
    if (tunnelAt(straight[i - 1] as Stride, straight[i] as Stride)) controlTunnels += 1;
  }
  const control = { run: { tunnels: controlTunnels }, samples: straight.length };
  const report: SeedReport = {
    seed,
    longestRoute: pairs[0]?.metres ?? 0,
    freeRoutes,
    overTheFence,
    journeys,
    controlTunnels: control.run.tunnels,
    controlSamples: control.samples,
    interior,
    pets,
    hitch,
  };
  console.log(JSON.stringify(report));
}

// ==================================================================== parent

const failures: string[] = [];
/**
 * Where a journey ran, to full precision — what a failing one needs to be
 * pinned in {@link PINNED_JOURNEYS}, so a redraw cannot drop it.
 */
const journeyAt = (j: { readonly from: readonly [number, number]; readonly to: readonly [number, number] }): string =>
  `[from: { x: ${j.from[0]}, z: ${j.from[1]} }, to: { x: ${j.to[0]}, z: ${j.to[1]} }]`;
const check = (ok: boolean, what: string): void => {
  console.log(`${ok ? '  ok ' : 'FAIL '} ${what}`);
  if (!ok) failures.push(what);
};

function curve(): void {
  console.log('\n— the curve (tapDash.ts) —');
  const v = PLAYER_MAX_SPEED;
  const sprint = v * PLAYER_SPRINT_MULTIPLIER;
  let walkBelow = true;
  let firstNonWalk = '';
  let monotonic = true;
  let worstDrop = '';
  let underCap = true;
  let overCap = '';
  let sprintPast = true;
  let slowPast = '';
  let previous = 0;
  for (let L = 0.05; L <= 1000; L += 0.05) {
    const t = dashSeconds(L);
    const speed = dashCruiseSpeed(L);
    if (L / v <= DASH_WALK_SECONDS && speed !== v && walkBelow) {
      walkBelow = false;
      firstNonWalk = `${L.toFixed(2)} m runs at ${speed.toFixed(3)} m/s`;
    }
    if (t < previous - 1e-9 && monotonic) {
      monotonic = false;
      worstDrop = `${L.toFixed(2)} m takes ${t.toFixed(4)} s, the journey before it ${previous.toFixed(4)} s`;
    }
    if (!(t < DASH_CRUISE_SECONDS) && underCap) {
      underCap = false;
      overCap = `${L.toFixed(2)} m takes ${t.toFixed(3)} s`;
    }
    if (L / v >= 3.5 && speed < sprint - 1e-9 && sprintPast) {
      sprintPast = false;
      slowPast = `${L.toFixed(2)} m (${(L / v).toFixed(2)} s at a walk) runs at ${speed.toFixed(2)} m/s`;
    }
    previous = t;
  }
  check(walkBelow, `every journey of ${DASH_WALK_SECONDS} s or less at a walk (≤ ${DASH_THRESHOLD_METRES.toFixed(2)} m) is walked at ${v} m/s${walkBelow ? '' : ` — ${firstNonWalk}`}`);
  const jump = dashCruiseSpeed(DASH_THRESHOLD_METRES + 1e-6) - v;
  check(Math.abs(jump) < 1e-4, `continuous at the threshold: speed just past ${DASH_THRESHOLD_METRES.toFixed(2)} m differs from the walk by ${jump.toExponential(2)} m/s`);
  check(monotonic, `travel time never falls as the journey grows (0-1000 m at 5 cm)${monotonic ? '' : ` — ${worstDrop}`}`);
  check(
    underCap && DASH_CRUISE_SECONDS < DASH_MAX_SECONDS,
    `no journey cruises for ${DASH_CRUISE_SECONDS} s (1 km: ${dashSeconds(1000).toFixed(3)} s), under the ${DASH_MAX_SECONDS} s door-to-door cap${underCap ? '' : ` — ${overCap}`}`,
  );
  check(sprintPast, `every journey of 3.5 s or more at a walk covers ground at least as fast as a sprint (${sprint.toFixed(1)} m/s) on the wall clock${sprintPast ? '' : ` — ${slowPast}`}`);
  check(
    DASH_STRIDE <= PLAYER_LONGEST_STEP && DASH_STRIDE < ARRIVE_RADIUS && DASH_STRIDE < WAYPOINT_RADIUS,
    `a stride (${DASH_STRIDE} m) fits PLAYER_LONGEST_STEP (${PLAYER_LONGEST_STEP.toFixed(3)}), ARRIVE_RADIUS (${ARRIVE_RADIUS}) and WAYPOINT_RADIUS (${WAYPOINT_RADIUS})`,
  );
  // The longest frame a fast-forwarded journey ever hands her: a clamped frame
  // on a device steadily at 30 fps, the world at a 300 m journey's speed-up —
  // the hitch is not fast-forwarded past a typical frame's worth.
  const fastestScale = dashBoost(300);
  const worstFrame = MAX_FRAME_DELTA + (fastestScale - 1) * WARP_STEADY_MAX;
  const worstStrides = dashSubsteps(sprint, worstFrame);
  check(
    (sprint * worstFrame) / worstStrides <= DASH_STRIDE + 1e-9 && worstStrides <= DASH_MAX_STRIDES,
    `a 300 m journey's worst frame (${worstFrame.toFixed(3)} s of game time at ${fastestScale.toFixed(1)}x) is cut into ${worstStrides} strides of ≤ ${DASH_STRIDE} m at a sprint`,
  );
  timeWarp();
  check(dashBoostNow(dashBoost(150), 0.5) === 1, `the brake hands over to the walk by the marker (boost ${dashBoostNow(dashBoost(150), 0.5)} at 0.5 m out; brake starts ${(v * DASH_BRAKE_SECONDS).toFixed(2)} m out)`);
  check(DASH_CADENCE_SPEED > sprint, `the leg cadence cap (${DASH_CADENCE_SPEED.toFixed(1)} m/s) is above a sprint, so no real-time walk or sprint cycle changes`);
  console.log('    route   at a walk   speed-up   wall-clock speed   travel');
  for (const L of [5, DASH_THRESHOLD_METRES, 24, 50, 100, 200, 280]) {
    console.log(`  ${L.toFixed(1).padStart(6)} m ${(L / v).toFixed(2).padStart(8)} s ${dashBoost(L).toFixed(2).padStart(8)}x ${dashCruiseSpeed(L).toFixed(1).padStart(12)} m/s ${dashSeconds(L).toFixed(2).padStart(8)} s`);
  }
}

/**
 * **The warp's easing (`timeWarp.ts`), pure.** Asked of the real class with
 * frames fed by hand: it winds up rather than cuts, it is real time again the
 * frame a journey is taken away, and a hitch is not fast-forwarded whole.
 */
function timeWarp(): void {
  console.log('\n— the time warp (timeWarp.ts) —');
  const wanted = dashBoost(280);
  const frame = 1 / 60;
  const warp = new TimeWarp();
  warp.settleAt(frame);
  let previous = 1;
  let rising = true;
  let firstFrame = 0;
  let reachedAt = Infinity;
  for (let i = 1; i <= 120; i += 1) {
    const game = warp.advance(frame, wanted);
    if (i === 1) firstFrame = warp.scale;
    if (warp.scale < previous - 1e-12) rising = false;
    if (Math.abs(game - frame * warp.scale) > 1e-12) rising = false;
    if (reachedAt === Infinity && warp.scale >= wanted - 1e-9) reachedAt = i * frame;
    previous = warp.scale;
  }
  check(
    rising && firstFrame < 1.2 && reachedAt >= 0.25 && reachedAt <= 0.8,
    `it eases in: ${wanted.toFixed(2)}x asked, ${firstFrame.toFixed(3)}x on the first frame, rising every frame, reached in ${reachedAt.toFixed(2)} s (0.25-0.8 s)`,
  );
  const hitchGame = warp.advance(MAX_FRAME_DELTA, wanted);
  const hitchAllowed = MAX_FRAME_DELTA + (wanted - 1) * frame * 1.5;
  check(
    hitchGame <= hitchAllowed,
    `a ${MAX_FRAME_DELTA.toFixed(3)} s hitch at ${wanted.toFixed(2)}x is ${hitchGame.toFixed(3)} s of game time (≤ ${hitchAllowed.toFixed(3)}: the hitch in real time, and no more than 1.5 ordinary frames fast-forwarded; ${(MAX_FRAME_DELTA * wanted).toFixed(3)} s if it were fast-forwarded whole)`,
  );
  const dropped = warp.advance(frame, 1);
  check(warp.scale === 1 && dropped === frame, `taken away, it is real time that very frame (scale ${warp.scale}, ${dropped.toFixed(4)} s for a ${frame.toFixed(4)} s frame)`);
  const still = new TimeWarp();
  let untouched = true;
  for (const dt of [1 / 120, 1 / 60, 1 / 30, MAX_FRAME_DELTA]) if (still.advance(dt, 1) !== dt) untouched = false;
  check(untouched, 'a frame nobody asked to speed up is handed on exactly as it came, at every frame rate');
  // A held world (`?clock=`'s drawn frames, an iris) ticks at 0: those frames
  // are no time at all, and must not teach the typical frame — 300 of them
  // dragged it towards 0, the next real frame read as a hitch, and the
  // speed-up crawled (found by check:map-indoors' second case on #967). The
  // control: the same warp, unheld, winds up the same way on the same frames.
  const held = new TimeWarp();
  const unheld = new TimeWarp();
  held.settleAt(frame);
  unheld.settleAt(frame);
  let heldGame = 0;
  for (let i = 0; i < 300; i += 1) heldGame += held.advance(0, wanted);
  let heldUp = 0;
  let unheldUp = 0;
  for (let i = 0; i < 10; i += 1) {
    heldUp += held.advance(frame, wanted);
    unheldUp += unheld.advance(frame, wanted);
  }
  check(
    heldGame === 0 && held.scale > 1 && Math.abs(heldUp - unheldUp) < 1e-12,
    `300 held frames are no time (${heldGame} s) and change nothing: the next 10 frames are ${heldUp.toFixed(4)} s of game time, as unheld ${unheldUp.toFixed(4)} s`,
  );
  // A device steadily at 12 fps (every frame clamped at MAX_FRAME_DELTA) learns
  // that as its typical frame. The fastest journey's frames there must still be
  // no longer than a hitch at 30 fps, by this check's own allowance
  // (HITCH_FRAMES_ALLOWED of those frames fast-forwarded): every system in the
  // park is handed that frame whole. Before WARP_STEADY_MAX they were 0.675 s.
  const slow = new TimeWarp();
  slow.settleAt(MAX_FRAME_DELTA);
  const fastest = dashBoost(300);
  let longestSlow = 0;
  for (let i = 0; i < 120; i += 1) longestSlow = Math.max(longestSlow, slow.advance(MAX_FRAME_DELTA, fastest));
  const boundSlow = MAX_FRAME_DELTA + (fastest - 1) * (HITCH_FRAMES_ALLOWED / 30);
  check(
    longestSlow <= boundSlow + 1e-12 && slow.scale >= fastest - 1e-9,
    `at a steady ${(1 / MAX_FRAME_DELTA).toFixed(0)} fps, ${fastest.toFixed(1)}x: the longest frame is ${longestSlow.toFixed(3)} s of game time (≤ ${boundSlow.toFixed(3)} s, a hitch at 30 fps)`,
  );
}

async function parent(): Promise<void> {
  curve();
  const seeds = seedsToWalk();
  const lanes = Math.max(1, Math.min(Number(process.env['LGP_LANES'] ?? 2), cpus().length, seeds.length));
  process.stderr.write(`check:tap-dash: ${seeds.length} parks, ${lanes} at a time\n`);
  const queue = [...seeds];
  const reports = new Map<number, SeedReport>();
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      for (;;) {
        const seed = queue.shift();
        if (seed === undefined) return;
        const started = Date.now();
        const { stdout, stderr } = await run(process.execPath, [...process.execArgv, HERE], {
          env: { ...process.env, LGP_SEED: String(seed), LGP_TAP_DASH_CHILD: '1' },
          maxBuffer: 64 * 1024 * 1024,
        });
        // The child's own notes — who it took out of the park, which pinned
        // journeys it walked — were captured here and dropped, so no run ever
        // said them. Passed on, its lines only (the park build's chatter
        // stays behind).
        for (const note of stderr.split('\n')) if (note.startsWith('check:tap-dash:')) process.stderr.write(`${note}\n`);
        reports.set(seed, JSON.parse(stdout.trim().split('\n').pop() as string) as SeedReport);
        process.stderr.write(`  seed ${seed} walked in ${((Date.now() - started) / 1000).toFixed(1)} s\n`);
      }
    }),
  );

  let cameraCovered = 0;
  for (const seed of seeds) {
    const report = reports.get(seed);
    if (!report) {
      check(false, `seed ${seed}: the park never reported back`);
      continue;
    }
    console.log(`\n— seed ${seed}: ${report.journeys.length} runs, longest route ${report.longestRoute.toFixed(1)} m —`);
    // The instrument first: it must see tunnels where there are tunnels.
    check(
      report.controlTunnels > 0,
      `seed ${seed}: control — the sweep finds ${report.controlTunnels} tunnel stride(s) of ${report.controlSamples} on a straight line through the park`,
    );
    const walkTunnels = report.journeys.reduce((sum, j) => sum + j.walk.tunnels, 0);
    check(walkTunnels === 0, `seed ${seed}: control — the sweep finds ${walkTunnels} tunnel stride(s) on the walked journeys`);

    console.log('      route   dt     cruise  cruise s  dash s  walk s  rest dash/walk  max stride  strides  top speed  peak warp');
    const shortOnes: string[] = [];
    const gaveUp: string[] = [];
    const restWorse: string[] = [];
    const late: string[] = [];
    const tunnelled: string[] = [];
    const longStride: string[] = [];
    const ran: string[] = [];
    const unwarped: string[] = [];
    let warpedCount = 0;
    let fastestFeet = 0;
    let shortCount = 0;
    let comparable = 0;
    let arrivedCount = 0;
    let longestSeconds = Infinity;
    let longestMetres = 0;
    let longestAt = '';
    let longestBy = ARRIVE_BY;
    const pinsLost: string[] = [];
    let slowest = 0;
    for (const journey of report.journeys) {
      const { dash, walk } = journey;
      const label = `${journey.metres.toFixed(1)} m at dt 1/${Math.round(1 / journey.dt)}`;
      const at = journeyAt(journey);
      console.log(
        `   ${journey.metres.toFixed(1).padStart(7)} m 1/${String(Math.round(1 / journey.dt)).padEnd(3)} ${journey.cruise.toFixed(2).padStart(6)}x ${dashSeconds(journey.metres).toFixed(2).padStart(7)} s ${dash.seconds.toFixed(2).padStart(6)} ${walk.seconds.toFixed(2).padStart(7)} ${dash.restDistance.toFixed(2).padStart(8)}/${walk.restDistance.toFixed(2)} ${dash.maxStride.toFixed(2).padStart(9)} m (moved ${dash.maxMoved.toFixed(2)}) ${String(dash.maxStrides).padStart(5)} ${dash.maxSpeed.toFixed(2).padStart(7)} m/s ${dash.maxScale.toFixed(2).padStart(8)}x`,
      );
      if (journey.metres <= DASH_THRESHOLD_METRES) {
        shortCount += 1;
        if (!(journey.cruise === 1 && dash.maxSpeed <= PLAYER_MAX_SPEED + 1e-6 && dash.maxScale === 1)) {
          shortOnes.push(`${label}: cruise ${journey.cruise.toFixed(2)}x, top speed ${dash.maxSpeed.toFixed(2)} m/s, world at up to ${dash.maxScale.toFixed(2)}x`);
        }
      }
      // **She walks; the world speeds up** (Jim, 19 Dec 2026). Her own speed,
      // in game time, never passes the walk on any journey; a long one is
      // fast-forwarded instead. Her speed is measured off her velocity, which
      // a put-down or a carry does not write.
      fastestFeet = Math.max(fastestFeet, dash.maxSpeed);
      if (dash.maxSpeed > PLAYER_MAX_SPEED + 1e-6) ran.push(`${label}: ${dash.maxSpeed.toFixed(2)} m/s ${at}`);
      if (journey.cruise > 1.5) {
        warpedCount += 1;
        if (!(dash.maxScale > 1.5)) unwarped.push(`${label}: cruise ${journey.cruise.toFixed(2)}x asked, the world reached ${dash.maxScale.toFixed(2)}x ${at}`);
      }
      const by = ARRIVE_BY + journey.hops * HOP_ALLOWANCE;
      if (journey.pinned && !walk.arrived) pinsLost.push(`${label}: rests ${walk.restDistance.toFixed(2)} m from the marker, at ${walk.stoppedAt} ${at}`);
      if (walk.arrived) {
        comparable += 1;
        if (!dash.arrived) gaveUp.push(`${label}: the walk arrives, the dash gave up ${dash.restDistance.toFixed(2)} m out, at ${dash.stoppedAt} ${at}`);
        if (dash.restDistance > Math.max(walk.restDistance, ARRIVE_RADIUS) + REST_SLACK) {
          restWorse.push(`${label}: rests ${dash.restDistance.toFixed(2)} m from the marker, the walk ${walk.restDistance.toFixed(2)} m ${at}`);
        }
      }
      if (dash.arrived) {
        arrivedCount += 1;
        slowest = Math.max(slowest, dash.seconds);
        if (dash.seconds > by) late.push(`${label}, ${journey.hops} hop(s): ${dash.seconds.toFixed(2)} s, over ${by.toFixed(2)} s ${at}`);
        if (journey.metres > longestMetres + 1e-6) {
          longestMetres = journey.metres;
          longestSeconds = dash.seconds;
          longestAt = at;
          longestBy = by;
        } else if (Math.abs(journey.metres - longestMetres) <= 1e-6) {
          longestSeconds = Math.min(longestSeconds, dash.seconds);
        }
      }
      if (dash.tunnels > 0) tunnelled.push(`${label}: ${dash.tunnels} stride(s), first ${dash.firstTunnel} ${at}`);
      if (dash.maxStride > PLAYER_LONGEST_STEP + 1e-6) longStride.push(`${label}: ${dash.maxStride.toFixed(3)} m ${at}`);
    }
    const listed = (items: readonly string[]): string => (items.length === 0 ? '' : ` — ${items.slice(0, 4).join('; ')}${items.length > 4 ? `; and ${items.length - 4} more` : ''}`);
    check(shortCount > 0 && shortOnes.length === 0, `seed ${seed}: ${shortCount} short journeys (≤ ${DASH_WALK_SECONDS} s at a walk) never go faster than the walk, in real time${listed(shortOnes)}`);
    check(ran.length === 0, `seed ${seed}: on all ${report.journeys.length} journeys she walks — never faster than ${PLAYER_MAX_SPEED} m/s in game time (fastest ${fastestFeet.toFixed(2)} m/s)${listed(ran)}`);
    check(warpedCount > 0 && unwarped.length === 0, `seed ${seed}: all ${warpedCount} long journeys fast-forward the world instead${listed(unwarped)}`);
    check(comparable > 0 && gaveUp.length === 0, `seed ${seed}: the dash arrives on all ${comparable} runs the walk completes${listed(gaveUp)}`);
    check(pinsLost.length === 0, `seed ${seed}: the walk finishes every pinned journey${listed(pinsLost)}`);
    check(
      report.freeRoutes > 0 && report.overTheFence.length === 0,
      `seed ${seed}: of ${report.freeRoutes} routes drawn across the park, ${report.overTheFence.length} hop onto the railway or off it${listed(report.overTheFence)}`,
    );
    check(restWorse.length === 0, `seed ${seed}: the dash comes to rest no further from the marker than the walk (+${REST_SLACK} m)${listed(restWorse)}`);
    check(arrivedCount > 0 && late.length === 0, `seed ${seed}: every dash arrives within ${ARRIVE_BY} s door to door, and ${HOP_ALLOWANCE.toFixed(2)} s more for each hop on its route (slowest ${slowest.toFixed(2)} s)${listed(late)}`);
    check(
      longestSeconds >= LONGEST_AT_LEAST && longestSeconds <= longestBy,
      `seed ${seed}: the longest route walked (${longestMetres.toFixed(1)} m) takes ${longestSeconds.toFixed(2)} s — "about 4 s" (${LONGEST_AT_LEAST}-${longestBy.toFixed(2)} s)${longestSeconds >= LONGEST_AT_LEAST && longestSeconds <= longestBy ? '' : ` ${longestAt}`}`,
    );
    check(tunnelled.length === 0, `seed ${seed}: no tunnelling on any of ${report.journeys.length} dashes${listed(tunnelled)}`);
    check(longStride.length === 0, `seed ${seed}: no stride longer than PLAYER_LONGEST_STEP (${PLAYER_LONGEST_STEP.toFixed(3)} m)${listed(longStride)}`);
    // **The frame's line** — `previousPosition` and the frame path span every
    // frame a dash was cut into strides. Deleting the restore in
    // `frameStrides.ts` is what this is red against.
    const strided = report.journeys.filter((j) => j.dash.maxStrides > 1);
    const broken = report.journeys.filter((j) => j.dash.contractBroken > 0);
    check(
      strided.length > 0 && broken.length === 0,
      `seed ${seed}: on all ${strided.length} dashes cut into strides, every frame's previousPosition and stride path span the whole frame${listed(broken.map((j) => `${j.metres.toFixed(1)} m at dt 1/${Math.round(1 / j.dt)}: ${j.dash.contractBroken} frame(s), first ${j.dash.firstContract}`))}`,
    );
    // **A door across the route, at full speed.**
    // Only on journeys she finishes: a route the walk itself gives up on (3 on
    // seed 9, stuck 56 m from its middle) never reaches the band to cross.
    const banded = report.journeys.filter((j) => j.dash.bandTested && j.dash.arrived);
    const missed = banded.filter((j) => !j.dash.bandFired);
    check(
      banded.length > 0 && missed.length === 0,
      `seed ${seed}: a door-sized band stood across the middle of ${banded.length} dash routes fires on every one (bandWalkedThrough)${listed(missed.map((j) => `${j.metres.toFixed(1)} m at dt 1/${Math.round(1 / j.dt)}: never fired ${journeyAt(j)}`))}`,
    );
    // **She stays on screen** — a phone held upright, routes of 250 m or more.
    const filmed = report.journeys.filter((j) => j.metres >= CAMERA_ROUTE_METRES);
    const drifted = filmed.filter((j) => j.dash.cameraWorst > CAMERA_DRIFT_LIMIT);
    cameraCovered += filmed.length;
    if (filmed.length === 0) {
      process.stderr.write(`check:tap-dash: seed ${seed}: no route of ${CAMERA_ROUTE_METRES} m or more — the on-screen clause asserts nothing here\n`);
    } else {
      const worst = Math.max(...filmed.map((j) => j.dash.cameraWorst));
      check(
        drifted.length === 0,
        `seed ${seed}: on ${filmed.length} dashes of ${CAMERA_ROUTE_METRES} m+ at ${PHONE.width}x${PHONE.height}, she never drifts more than ${CAMERA_DRIFT_LIMIT} of the half-screen from where she stands at rest (worst ${worst.toFixed(3)})${listed(drifted.map((j) => `${j.metres.toFixed(1)} m at dt 1/${Math.round(1 / j.dt)}: ${j.dash.cameraWorst.toFixed(3)} ${journeyAt(j)}`))}`,
      );
    }
    // **Her pets arrive with her** (their own run: her line, nobody else).
    const petRuns = report.pets.filter((j) => j.arrived);
    const strays = petRuns.filter((j) => j.petsAtArrival > PET_ARRIVAL_LIMIT);
    const furthest = petRuns.length === 0 ? 0 : Math.max(...petRuns.map((j) => j.petsAtArrival));
    check(
      petRuns.length > 0 && petRuns.every((j) => j.pets === 2) && strays.length === 0,
      `seed ${seed}: on ${petRuns.length} dashes of ${PET_ROUTE_METRES} m+ with her pets, both are within ${PET_ARRIVAL_LIMIT} m of her when she arrives (furthest ${furthest.toFixed(2)} m)${listed(strays.map((j) => `${j.metres.toFixed(1)} m at dt 1/${Math.round(1 / j.dt)}: ${j.petsAtArrival.toFixed(1)} m ${journeyAt(j)}`))}`,
    );
    // Elsewhere one in her backpack is only said; a pinned journey is known to be walked by both, and the wedge it
    // is pinned for ends in the backpack as often as metres behind her.
    const stowed = report.pets.filter((j) => j.pinned && (!j.arrived || j.petsStowed > 0));
    check(stowed.length === 0, `seed ${seed}: on ${report.pets.filter((j) => j.pinned).length} pinned dashes with her pets, neither ends in her backpack${listed(stowed.map((j) => `${j.metres.toFixed(1)} m at dt 1/${Math.round(1 / j.dt)}: ${j.petsStowed} ${journeyAt(j)}`))}`);
    const unfinished = report.pets.length - petRuns.length;
    if (unfinished > 0) process.stderr.write(`check:tap-dash: seed ${seed}: ${unfinished} of ${report.pets.length} pets runs she did not finish — the pets clause asserts nothing about them\n`);
    // **A hitch does not pop her.** A walk's own hitch (the clamp at the walk,
    // which happens to anyone) plus no more than HITCH_FRAMES_ALLOWED ordinary
    // frames of the speed-up: fast-forwarded whole, the same hitch at 11x
    // would carry her and everything else seven metres.
    const allowed = PLAYER_MAX_SPEED * MAX_FRAME_DELTA + (HITCH_FRAMES_ALLOWED / 60) * (report.hitch.cruise - 1) * PLAYER_MAX_SPEED + 0.05;
    check(
      report.hitch.done && report.hitch.arrived && report.hitch.travel <= allowed,
      `seed ${seed}: a ${MAX_FRAME_DELTA.toFixed(3)} s hitch ${report.hitch.done ? `with the world at ${report.hitch.scale.toFixed(2)}x` : 'NEVER HAPPENED: the world never reached its speed-up'} on a ${report.hitch.metres.toFixed(1)} m journey at 60 fps moves her ${report.hitch.travel.toFixed(2)} m (≤ ${allowed.toFixed(2)} m; ${(PLAYER_MAX_SPEED * MAX_FRAME_DELTA * report.hitch.cruise).toFixed(2)} m if it were fast-forwarded whole)`,
    );
    // **Indoors.**
    for (const j of report.interior) {
      const label = `seed ${seed}: hotel lobby, ${j.metres.toFixed(1)} m at dt 1/${Math.round(1 / j.dt)}`;
      const ok =
        j.cruise > 1 &&
        j.walk.arrived &&
        j.dash.arrived &&
        j.dash.restDistance <= Math.max(j.walk.restDistance, ARRIVE_RADIUS) + REST_SLACK &&
        j.dash.tunnels === 0 &&
        j.dash.contractBroken === 0 &&
        j.dash.maxStride <= PLAYER_LONGEST_STEP + 1e-6;
      check(
        ok,
        `${label}: fast-forwards (${j.cruise.toFixed(2)}x), arrives with the walk (${j.dash.seconds.toFixed(2)} s against ${j.walk.seconds.toFixed(2)} s; ` +
          `${j.dash.arrived ? 'arrived' : 'GAVE UP'}/${j.walk.arrived ? 'arrived' : 'walk gave up'}), rests ${j.dash.restDistance.toFixed(2)} m (walk ${j.walk.restDistance.toFixed(2)} m), ` +
          `${j.dash.tunnels} tunnel(s), ${j.dash.contractBroken} broken frame(s), longest stride ${j.dash.maxStride.toFixed(3)} m${j.dash.firstTunnel ? ` — ${j.dash.firstTunnel}` : ''}`,
      );
    }
    const skipped = report.journeys.filter((j) => !j.walk.arrived).length;
    process.stderr.write(`check:tap-dash: seed ${seed}: ${skipped} of ${report.journeys.length} runs the walk itself could not finish — their arrival clauses assert nothing\n`);
  }

  // Asserted whenever the run walked every seed in SEEDS. A run bound to one
  // park file may hold no route that long (seed 5's longest is 243 m), so it
  // says the clause went unproven rather than claim cover it does not have.
  if (cameraCovered > 0 || seeds === SEEDS) {
    check(cameraCovered > 0, `the on-screen camera clause covered ${cameraCovered} dash(es) of ${CAMERA_ROUTE_METRES} m+ across the seeds`);
  } else {
    process.stderr.write(
      `check:tap-dash: NOT PROVEN — the on-screen camera clause covered no dash of ${CAMERA_ROUTE_METRES} m+: this run walked seed ${seeds.join(', ')} only (LGP_PARK_FILE); the full run asserts it\n`,
    );
  }

  if (failures.length > 0) {
    console.log(`\ncheck:tap-dash: ${failures.length} failure(s)`);
    process.exit(1);
  }
  console.log('\ncheck:tap-dash: all clear');
}

if (process.env['LGP_TAP_DASH_CHILD'] === '1') {
  await child(Number(process.env['LGP_SEED']));
} else {
  await parent();
}

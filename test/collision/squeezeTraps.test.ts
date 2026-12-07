import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CollisionWorld } from '../../src/world/Collision.ts';
import type { ParkBoundary } from '../../src/world/boundary.ts';
import { GROUND_SPHERE_RADIUS, LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { yAtRadius } from '../../src/world/terrain.ts';
import { bodyDepth, standingHeight, wedgeDepth } from '../../src/world/standing.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';

/**
 * **She can never be left in a space narrower than she is, and she can always
 * walk out of anywhere she can stand** — the squeeze traps (#843, #849, #741,
 * #838), held in the engine rather than in where the park puts things.
 *
 * Two solids with a gap between them narrower than her body (`2 × PLAYER_RADIUS`,
 * 1.24 m), each as the park builds it:
 *
 * - **a knee-high garden wall and a pair of bushes** (#843: seed 5's wooden
 *   wall, half-width 0.22, and two bushes of reach 0.85 standing 0.2 m off its
 *   face and 0.8 m apart), once with the wall a hop high and once a step high;
 * - **a stopped engine beside the railway fence** (#849: its footplate 0.80 m
 *   from the rail and 0.58 m tall, the body narrowing above it, and the fence's
 *   inner face 1.82 m out: a gap of 1.02 m), and a carriage (0.82 m, 1.06 m
 *   tall: 1.00 m).
 *
 * She is run at the gap from sixteen bearings and two run-ups, walking and
 * sprinting, with and without a hop on the way, steered at it every frame (the
 * way #843's sprint was measured: the stick held towards the slot, not along
 * the bearing she began on); dropped into it from above at points across it;
 * and walked off the top beside it into it — at 120, 60, 30 and 12 fps (the
 * last is `MAX_FRAME_DELTA`). Then:
 *
 * - **Never left in anything.** Settled, stick released, her body overlaps no
 *   solid she is not stood on top of by more than {@link TOLERANCE} — asked
 *   with no step ceiling, so a step-high body she stands inside counts (the
 *   wedge rescue's own measure, `wedgeDepth`, does not count those, and #843's
 *   second wedge, 0.44 m inside seed 5's wall, read as none).
 * - **Never frozen.** From wherever she ends, a sprint in at least one of the
 *   eight arrow-key directions carries her a metre, and none of the eight
 *   leaves her in anything.
 *
 * Her movement is `SimPlayer`, `Player.update`'s mirror over the real
 * `CollisionWorld`, for the sweep; the repro shapes are run through the real
 * `Player` too, with its wedge rescue counted (a rescue is a trap that was
 * entered).
 *
 * Every squeeze is built twice: at the library's origin, indoors, where up is
 * +Y and a height is a height over a flat floor at 0; and **in the garden**,
 * 50 m from the pole of the 220 m sphere the park stands on, where the ground
 * slopes at 0.23 and every top holds one radius from the planet's centre, so
 * its height follows the curve. The first version of this fix passed every
 * flat squeeze and stood her on no garden top at all: a top's height read at
 * her centre matched no top anywhere else (seed 5, a ring of bushes).
 */

/** Through a name, not a literal: the canvas shim is plain JavaScript with no types for the test project to resolve. */
const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';

const OX = LIBRARY_ORIGIN_X;
const OZ = LIBRARY_ORIGIN_Z;

/** Where a squeeze is built: its origin, and the ground there as her sampler reads it. */
interface Site {
  readonly name: string;
  readonly ox: number;
  readonly oz: number;
  readonly ground: (x: number, z: number) => number;
}
const LIBRARY: Site = { name: 'library', ox: OX, oz: OZ, ground: () => 0 };
/** The garden, 50 m from the pole: the ground is the sphere itself. */
const GARDEN: Site = { name: 'garden', ox: 40, oz: -30, ground: (x, z) => yAtRadius(x, z, GROUND_SPHERE_RADIUS) };
/** Overlap with anything she is not stood on, metres, that still counts as standing clear: float noise and a frame's step-up face. */
const TOLERANCE = 0.01;
/** The frame rates: 120, 60, 30 and `MAX_FRAME_DELTA`'s 12. */
const RATES = [120, 60, 30, 12] as const;
/** A walk out: this far in a second's sprint along one of the eight directions. */
const WALKS_OUT = 1;

function boundless(): CollisionWorld {
  const world = new CollisionWorld();
  const edge: ParkBoundary = {
    contains: () => true,
    distanceToEdge: () => 1e6,
    area: Infinity,
    perimeter: Infinity,
    maxRadius: 1e6,
    extent: { minX: -1e6, maxX: 1e6, minZ: -1e6, maxZ: 1e6 },
    outline: () => [],
  };
  world.setPlayBounds(edge);
  return world;
}

/** One squeeze, built, with the points in its gap to aim at and drop onto, and the tops beside it to walk off. */
interface Squeeze {
  readonly name: string;
  readonly site: Site;
  readonly world: CollisionWorld;
  /** Points in the gap, world plan. */
  readonly inGap: readonly (readonly [number, number])[];
  /** Points on a top beside the gap, and the way into the gap from there. */
  readonly offTops: readonly { readonly x: number; readonly z: number; readonly dx: number; readonly dz: number }[];
  /** The geometry, for the failure message. */
  readonly geometry: string;
}

/** #843: a garden wall along x, its face 0.22 off its line, and two bushes 0.2 m off that face, 0.8 m apart. */
function wallAndBushes(site: Site, wallTop: number): Squeeze {
  const world = boundless();
  const { ox, oz } = site;
  /** A top `height` over the ground at `(x, z)`, world y. */
  const over = (x: number, z: number, height: number): number => site.ground(x, z) + height;
  const half = 0.22;
  const reach = 0.85;
  const gap = 0.2;
  const bushZ = half + gap + reach;
  const bushX = 1.245;
  const top = over(ox, oz, wallTop);
  world.addWall(ox - 4, oz, ox + 4, oz, half, top, true, true, -Infinity, false, wallTop);
  world.addCircle(ox - bushX, oz + bushZ, reach, over(ox - bushX, oz + bushZ, 1.0), false, true);
  world.addCircle(ox + bushX, oz + bushZ, reach, over(ox + bushX, oz + bushZ, 1.0), false, true);
  const inGap: [number, number][] = [];
  for (const x of [-1.6, -1.0, -0.5, 0, 0.5, 1.0, 1.6]) inGap.push([ox + x, oz + half + gap / 2]);
  // Along the wall's top where she is clear of the bushes: between them, and
  // past each, where the slot opens towards its ends.
  const offTops = [-2.1, -0.3, 0, 0.3, 2.1].map((x) => ({ x: ox + x, z: oz, dx: 0, dz: 1 }));
  return {
    name: `wall ${wallTop} m and bushes, ${site.name}`,
    site,
    world,
    inGap,
    offTops,
    geometry:
      `${site.name}: wall (${ox - 4}, ${oz})-(${ox + 4}, ${oz}) half ${half} top ${wallTop} over the ground (hoppable); ` +
      `bushes r ${reach} top 1.0 over the ground at (${ox - bushX}, ${oz + bushZ}) and (${ox + bushX}, ${oz + bushZ}); ` +
      `wall face to crown ${gap} m, bush to bush ${(2 * bushX - 2 * reach).toFixed(2)} m, she is ${2 * PLAYER_RADIUS} m`,
  };
}

/**
 * #849: a stopped car along z, its pieces as `carPieces` measures the engine
 * (a footplate 0.80 m half-wide and 0.58 m tall, the body narrowing above it)
 * or a carriage (0.82 m, 1.06 m), and the railway fence's inner face 1.82 m
 * from the rail.
 */
function carAndFence(site: Site, car: 'engine' | 'carriage'): Squeeze {
  const world = boundless();
  const { ox: OX, oz: OZ } = site;
  const ground = site.ground(OX, OZ);
  const pieces =
    car === 'engine'
      ? [
          { halfX: 0.8, halfZ: 1.8, z: 0, top: 0.58 },
          { halfX: 0.5416, halfZ: 1.1, z: 0.55, top: 1.2855 },
          { halfX: 0.4553, halfZ: 1.1, z: 0.55, top: 1.4324 },
          { halfX: 0.56, halfZ: 0.4816, z: 1.62, top: 1.1624 },
          { halfX: 0.92, halfZ: 0.75, z: -1.05, top: 1.85 },
        ]
      : [{ halfX: 0.82, halfZ: 1.3, z: 0, top: 1.06 }];
  for (const p of pieces) world.addMovingBox(OX, OZ + p.z, p.halfX, p.halfZ, 0, ground + p.top, ground - 1);
  const fenceX = 2.0;
  const fenceHalf = 0.18;
  world.addWall(OX + fenceX, OZ - 6, OX + fenceX, OZ + 6, fenceHalf, site.ground(OX + fenceX, OZ) + 0.72, true, true, -Infinity, false, 0.72);
  const face = car === 'engine' ? 0.8 : 0.82;
  const inner = fenceX - fenceHalf;
  const inGap: [number, number][] = [];
  for (const z of [-1.2, -0.6, 0, 0.6, 1.2]) inGap.push([OX + (face + inner) / 2, OZ + z]);
  // Off the carriage's roof towards the fence. The engine's footplate is no
  // top to walk off: it is 0.26 m wide outside the body above it, against her
  // 0.62 m radius, so nowhere on it is she clear (she started 0.46 m inside
  // the engine there, which is #843's census bug in this file's own data).
  const offTops = car === 'engine' ? [] : [-1, 0, 1].map((z) => ({ x: OX + face - 0.1, z: OZ + z, dx: 1, dz: 0 }));
  return {
    name: `${car} and fence, ${site.name}`,
    site,
    world,
    inGap,
    offTops,
    geometry: `${site.name}, heights over the ground at (${OX}, ${OZ}): ${car}: ${pieces.map((p) => `box ±${p.halfX}×±${p.halfZ} at z ${p.z} top ${p.top}`).join(', ')}; fence x ${fenceX} half ${fenceHalf} top 0.72 (hoppable); gap ${(inner - face).toFixed(2)} m, she is ${2 * PLAYER_RADIUS} m`,
  };
}

/**
 * How deep her body is in anything she is not stood on top of —
 * `standing.ts`'s `bodyDepth`, the one owner: no step ceiling, so a step-high
 * body she stands inside counts.
 */
function overlap(world: CollisionWorld, at: Readonly<Vector3>, feet: number): number {
  return bodyDepth(world, new Vector3(at.x, feet, at.z), feet);
}

/** A failure, with enough to stand on it again. */
interface Finding {
  readonly what: string;
  readonly depth: number;
}


/** The movers this file drives: `SimPlayer` and the real `Player`, behind one face. */
interface Mover {
  readonly position: Vector3;
  /** Her feet: the surface she stands on, or her own height in the air. */
  feet(): number;
  airborne(): boolean;
  step(dt: number, dx: number, dz: number, sprint: boolean, jump: boolean): void;
  rescues(): number;
  /** The real Player behind it, for what only she has (a shove). */
  readonly player?: { nudge(dx: number, dz: number): void };
}

type MakeMover = (site: Site, world: CollisionWorld, x: number, y: number, z: number, airborne: boolean) => Promise<Mover>;

async function simMover(site: Site, world: CollisionWorld, x: number, y: number, z: number, airborne: boolean): Promise<Mover> {
  const { SimPlayer, playerHopProbe, JUMP_SPEED } = await import('../../scripts/playerSim.mts');
  const sim = new SimPlayer(world, { ground: (gx: number, gz: number) => site.ground(gx, gz), hopProbe: playerHopProbe(world) });
  sim.placeOnGround(x, z);
  if (airborne) {
    sim.position.y = y;
    sim.previousPosition.copy(sim.position);
    sim.airborne = true;
  }
  return {
    position: sim.position,
    feet: () => (sim.airborne ? sim.position.y : sim.groundHeight),
    airborne: () => sim.airborne,
    step(dt, dx, dz, sprint, jump) {
      if (jump && !sim.airborne) {
        sim.verticalVelocity = JUMP_SPEED;
        sim.airborne = true;
      }
      sim.step(dt, dx, dz, sprint);
    },
    rescues: () => 0,
  };
}

async function realMover(site: Site, world: CollisionWorld, x: number, y: number, z: number, airborne: boolean): Promise<Mover> {
  await import(HEADLESS_CANVAS);
  const { Player } = await import('../../src/entities/Player.ts');
  const { IsoCamera } = await import('../../src/core/IsoCamera.ts');
  const camera = new IsoCamera();
  const player = new Player(world, camera, new Vector3(x, 0, z));
  player.groundSampler = (gx: number, gz: number) => site.ground(gx, gz);
  if (player.riding) player.letGo();
  player.teleport(x, z);
  const insides = player as unknown as { airborne: boolean; groundHeight: number; verticalVelocity: number; wedgeRescues: number; previousPosition: Vector3 };
  if (airborne) {
    // Exactly where asked: `teleport` puts her down by the put-down rule,
    // which would rather not put her on a seat narrower than she is.
    player.position.set(x, y, z);
    insides.previousPosition.copy(player.position);
    insides.airborne = true;
    insides.verticalVelocity = 0;
  }
  const right = camera.right;
  const forward = camera.forward;
  const det = right.x * forward.z - forward.x * right.z;
  const input = {
    moveX: 0,
    moveY: 0,
    moveAmount: 0,
    manualMoveActive: false,
    sprint: false,
    jump: false,
    isDown(action: string): boolean {
      return action === 'sprint' ? this.sprint : action === 'jump' ? this.jump : false;
    },
    justPressed(action: string): boolean {
      return action === 'jump' && this.jump;
    },
    setNavigationMove(): void {},
    setNavigationSprint(): void {},
  };
  let elapsed = 0;
  let frame = 0;
  return {
    player,
    position: player.position,
    feet: () => (insides.airborne ? player.position.y : insides.groundHeight),
    airborne: () => insides.airborne,
    step(dt, dx, dz, sprint, jump) {
      const length = Math.hypot(dx, dz);
      if (length > 1e-9) {
        const ux = dx / length;
        const uz = dz / length;
        input.moveX = (ux * forward.z - forward.x * uz) / det;
        input.moveY = (right.x * uz - ux * right.z) / det;
        input.moveAmount = 1;
        input.manualMoveActive = true;
      } else {
        input.moveX = 0;
        input.moveY = 0;
        input.moveAmount = 0;
        input.manualMoveActive = false;
      }
      input.sprint = sprint;
      input.jump = jump;
      elapsed += dt;
      frame += 1;
      player.update({ dt, elapsed, frame, input, playerPosition: player.position, cameraForward: camera.forward } as never);
    },
    rescues: () => insides.wedgeRescues,
  };
}

/** Let go of the stick and let her come to rest: on her feet, a beat later. */
function settle(mover: Mover, dt: number): void {
  for (let t = 0; t < 3 && mover.airborne(); t += dt) mover.step(dt, 0, 0, false, false);
  for (let t = 0; t < 0.5; t += dt) mover.step(dt, 0, 0, false, false);
}

/**
 * Where a run ended, and whether she can walk out of it: each of the eight
 * directions sprinted for a second from there by a fresh mover of the same
 * kind, put down where she stood.
 */
async function walkOut(make: MakeMover, squeeze: Squeeze, at: Readonly<Vector3>, dt: number): Promise<{ furthest: number; worst: number }> {
  const { site, world } = squeeze;
  let furthest = 0;
  let worst = 0;
  for (let k = 0; k < 8; k += 1) {
    const a = (k * Math.PI) / 4;
    const mover = await make(site, world, at.x, at.y, at.z, at.y > site.ground(at.x, at.z) + 1e-6);
    settle(mover, dt);
    const from = mover.position.clone();
    for (let t = 0; t < 1; t += dt) mover.step(dt, Math.sin(a), Math.cos(a), true, false);
    settle(mover, dt);
    furthest = Math.max(furthest, Math.hypot(mover.position.x - from.x, mover.position.z - from.z));
    worst = Math.max(worst, overlap(world, mover.position, mover.feet()));
  }
  return { furthest, worst };
}

/** Every way in, at one frame rate, and what it left her in. */
async function runAt(squeeze: Squeeze, make: MakeMover, fps: number, full: boolean): Promise<{ runs: number; findings: Finding[]; worst: number }> {
  const dt = 1 / fps;
  const findings: Finding[] = [];
  const ends = new Map<string, Vector3>();
  let runs = 0;
  let worst = 0;
  const judge = async (what: string, mover: Mover): Promise<void> => {
    runs += 1;
    settle(mover, dt);
    const depth = overlap(squeeze.world, mover.position, mover.feet());
    worst = Math.max(worst, depth);
    const p = mover.position;
    const where = `(${p.x.toFixed(3)}, ${p.y.toFixed(3)}, ${p.z.toFixed(3)})`;
    if (depth > TOLERANCE) findings.push({ what: `${what}: ended ${depth.toFixed(3)} m in something at ${where}`, depth });
    if (mover.rescues() > 0) findings.push({ what: `${what}: the wedge rescue fired ${mover.rescues()} time(s), last at ${where}`, depth });
    const key = `${Math.round(p.x * 50)},${Math.round(p.y * 50)},${Math.round(p.z * 50)}`;
    if (!ends.has(key)) ends.set(key, p.clone());
  };
  const bearings = full ? 16 : 8;
  const runUps = full ? [1.5, 3] : [2.5];
  let insideStarts = 0;
  for (const [tx, tz] of squeeze.inGap) {
    for (let b = 0; b < bearings; b += 1) {
      const a = (b / bearings) * Math.PI * 2;
      for (const runUp of runUps) {
        const sx = tx + Math.cos(a) * runUp;
        const sz = tz + Math.sin(a) * runUp;
        // A start inside something is no start: the run-up must be standable
        // (#843's census bug, which reported the start's own wedge as the landing).
        const sy = squeeze.site.ground(sx, sz);
        if (overlap(squeeze.world, new Vector3(sx, sy, sz), sy) > 0) {
          insideStarts += 1;
          continue;
        }
        for (const sprint of [false, true]) {
          for (const hop of full ? [false, true] : [false]) {
            const mover = await make(squeeze.site, squeeze.world, sx, sy, sz, false);
            let hopped = false;
            for (let t = 0; t < 2.5; t += dt) {
              const dx = tx - mover.position.x;
              const dz = tz - mover.position.z;
              const l = Math.hypot(dx, dz);
              const jump = hop && !hopped && l < 1.2;
              if (jump) hopped = true;
              if (l > 0.05) mover.step(dt, dx / l, dz / l, sprint, jump);
              else mover.step(dt, 0, 0, sprint, jump);
            }
            await judge(`${sprint ? 'sprint' : 'walk'}${hop ? ' and hop' : ''} at (${tx.toFixed(2)}, ${tz.toFixed(2)}) from (${sx.toFixed(2)}, ${sz.toFixed(2)}), ${fps} fps`, mover);
          }
        }
      }
    }
    // Dropped in from above, and dropped in pushing towards the gap's middle.
    for (const height of [1.6, 2.4]) {
      const mover = await make(squeeze.site, squeeze.world, tx, squeeze.site.ground(tx, tz) + height, tz, true);
      for (let t = 0; t < 1.5; t += dt) mover.step(dt, 0, 0, false, false);
      await judge(`dropped from (${tx.toFixed(2)}, ${height}, ${tz.toFixed(2)}), ${fps} fps`, mover);
    }
  }
  // Walked off the top beside the gap, into it.
  for (const off of squeeze.offTops) {
    for (const sprint of [false, true]) {
      const mover = await make(squeeze.site, squeeze.world, off.x, squeeze.site.ground(off.x, off.z), off.z, false);
      const start = overlap(squeeze.world, mover.position, mover.feet());
      if (start > TOLERANCE) {
        findings.push({ what: `the test's own start on the top at (${off.x.toFixed(2)}, ${off.z.toFixed(2)}) is ${start.toFixed(3)} m inside something: no start`, depth: start });
        continue;
      }
      for (let t = 0; t < 2; t += dt) mover.step(dt, off.dx, off.dz, sprint, false);
      await judge(`${sprint ? 'sprint' : 'walk'} off the top at (${off.x.toFixed(2)}, ${off.z.toFixed(2)}) towards (${off.dx}, ${off.dz}), ${fps} fps`, mover);
    }
  }
  // Every distinct place she came to rest: never frozen, never walked into anything.
  for (const at of ends.values()) {
    const out = await walkOut(make, squeeze, at, dt);
    const where = `(${at.x.toFixed(3)}, ${at.y.toFixed(3)}, ${at.z.toFixed(3)})`;
    if (out.furthest < WALKS_OUT) findings.push({ what: `frozen at ${where}: the furthest a second's sprint in any of eight directions took her was ${out.furthest.toFixed(3)} m, ${fps} fps`, depth: 0 });
    if (out.worst > TOLERANCE) findings.push({ what: `walking out of ${where} left her ${out.worst.toFixed(3)} m in something, ${fps} fps`, depth: out.worst });
  }
  process.stderr.write(`squeeze traps: ${squeeze.name}, ${fps} fps — ${insideStarts} run-up start(s) inside a solid, not run\n`);
  return { runs, findings, worst };
}

/** The orders {@link reregistered} replays a squeeze's solids in, besides the order its builder used. */
const ORDERS: readonly { readonly name: string; readonly permute: <T>(calls: readonly T[]) => T[] }[] = [
  { name: 'reversed', permute: (calls) => [...calls].reverse() },
  ...[1, 2, 3].map((seed) => ({
    name: `shuffled (${seed})`,
    permute: <T>(calls: readonly T[]): T[] => {
      // A seeded Fisher-Yates: the same order on every run.
      let state = seed * 2654435761;
      const next = (): number => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648);
      const out = [...calls];
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j] as T, out[i] as T];
      }
      return out;
    },
  })),
];

/**
 * **The same squeeze with its solids registered in another order** (#864):
 * its builder's `add*` calls recorded, then made again into a fresh world in
 * the order `permute` gives.
 */
function reregistered(build: () => Squeeze, permute: <T>(calls: readonly T[]) => T[]): Squeeze {
  type Adder = (this: CollisionWorld, ...args: unknown[]) => unknown;
  const proto = CollisionWorld.prototype as unknown as Record<string, Adder>;
  const names = ['addCircle', 'addWall', 'addMovingBox'] as const;
  const saved = names.map((name) => proto[name] as Adder);
  const calls: { readonly name: (typeof names)[number]; readonly args: unknown[] }[] = [];
  for (const name of names) {
    proto[name] = function (...args: unknown[]): unknown {
      calls.push({ name, args });
      return 0;
    };
  }
  let squeeze: Squeeze;
  try {
    squeeze = build();
  } finally {
    names.forEach((name, i) => {
      proto[name] = saved[i] as Adder;
    });
  }
  const world = boundless();
  for (const call of permute(calls)) (proto[call.name] as Adder).apply(world, call.args);
  return { ...squeeze, world };
}

/** Where every run of {@link runAt}'s run-ups (eight bearings, walking and sprinting) ends, to the last bit. */
async function endsOf(squeeze: Squeeze, fps: number): Promise<string[]> {
  const dt = 1 / fps;
  const ends: string[] = [];
  for (const [tx, tz] of squeeze.inGap) {
    for (let b = 0; b < 8; b += 1) {
      const a = (b / 8) * Math.PI * 2;
      const sx = tx + Math.cos(a) * 2.5;
      const sz = tz + Math.sin(a) * 2.5;
      const sy = squeeze.site.ground(sx, sz);
      if (overlap(squeeze.world, new Vector3(sx, sy, sz), sy) > 0) continue;
      for (const sprint of [false, true]) {
        const mover = await simMover(squeeze.site, squeeze.world, sx, sy, sz, false);
        for (let t = 0; t < 2.5; t += dt) {
          const dx = tx - mover.position.x;
          const dz = tz - mover.position.z;
          const l = Math.hypot(dx, dz);
          if (l > 0.05) mover.step(dt, dx / l, dz / l, sprint, false);
          else mover.step(dt, 0, 0, sprint, false);
        }
        settle(mover, dt);
        const p = mover.position;
        ends.push(`${sprint ? 'sprint' : 'walk'} at (${tx.toFixed(2)}, ${tz.toFixed(2)}) from (${sx.toFixed(2)}, ${sz.toFixed(2)}): (${p.x}, ${p.y}, ${p.z})`);
      }
    }
  }
  return ends;
}

const SQUEEZES = [LIBRARY, GARDEN].flatMap((site) => [
  (): Squeeze => wallAndBushes(site, 0.7),
  (): Squeeze => wallAndBushes(site, 0.5),
  (): Squeeze => carAndFence(site, 'engine'),
  (): Squeeze => carAndFence(site, 'carriage'),
]);

describe('squeeze traps: never left in a gap narrower than she is, always able to walk out', () => {
  it('the instrument sees a squeeze: a body put down between the bushes is in them, and one in the open is not', () => {
    // The control: the measure must read a body wedged between two bushes as
    // wedged, and the same body in the open as clear — or every green below
    // means nothing.
    const squeeze = wallAndBushes(LIBRARY, 0.7);
    expect(overlap(squeeze.world, new Vector3(OX, 0, OZ + 0.32), 0)).toBeGreaterThan(0.3);
    expect(overlap(squeeze.world, new Vector3(OX, 0, OZ - 2), 0)).toBe(0);
    // Stood on the wall's top, she is on it, not in it.
    expect(overlap(squeeze.world, new Vector3(OX, 0.7, OZ), 0.7)).toBe(0);
    // And a step-high body she stands inside counts (#843's second wedge:
    // 0.44 m inside seed 5's knee-high wall). The wedge rescue's own measure
    // reads it as nothing, because the wall's top is within a step — the lie
    // this measure exists to not tell.
    const low = wallAndBushes(LIBRARY, 0.5);
    const inside = new Vector3(OX, 0, OZ + 0.4);
    expect(overlap(low.world, inside, 0)).toBeCloseTo(0.44, 6);
    expect(wedgeDepth(low.world, inside, 0)).toBe(0);
  });

  it('a seat between two rolled arms is sat in, not squeezed out of (the library armchair)', async () => {
    // The control on the squeeze rule: a crown within a step too narrow to
    // stand on (a chair's rolled arm) is leant on, never a squeeze. The seat
    // is 0.86 m between the arms, against her 1.24 m, so by bodyDepth's rule
    // without that exemption she fits nowhere on it, and the resolve would
    // escort her out of every armchair she sat in.
    await import(HEADLESS_CANVAS);
    const { libraryArmchairParts, libraryArmchairSize } = await import('../../src/art/models/libraryRoomAssets.ts');
    const world = boundless();
    for (const part of libraryArmchairParts()) world.toppedNarrow(part.topHalf ?? Number.NaN, () => world.addBox(OX + part.centreX, OZ + part.centreZ, part.halfX, part.halfZ, 0, 0, part.top, false, true));
    const chair = libraryArmchairSize();
    const seatX = OX + chair.seatCentre.x;
    const seatZ = OZ + chair.seatCentre.z;
    // The seat's own box: the lowest part, the one she sits on.
    const seat = [...libraryArmchairParts()].sort((a, b) => a.top - b.top)[0];
    if (!seat) throw new Error('an armchair has parts');
    for (const fps of RATES) {
      for (const make of [simMover, realMover]) {
        const mover = await make(LIBRARY, world, seatX, 1.5, seatZ, true);
        for (let t = 0; t < 1.5; t += 1 / fps) mover.step(1 / fps, 0, 0, false, false);
        expect(mover.position.y, `${make.name} at ${fps} fps lands on the seat`).toBeCloseTo(chair.seat, 3);
        const onSeat = Math.abs(mover.position.x - (OX + seat.centreX)) <= seat.halfX && Math.abs(mover.position.z - (OZ + seat.centreZ)) <= seat.halfZ;
        expect(onSeat, `${make.name} at ${fps} fps stays over the seat, at (${mover.position.x.toFixed(3)}, ${mover.position.z.toFixed(3)})`).toBe(true);
        expect(mover.rescues(), `${make.name} at ${fps} fps: no rescue`).toBe(0);
      }
    }
  });

  it('ties go to the geometry, never to the order the solids were registered in', () => {
    // Two worlds, the same solids, registered in opposite orders: every way
    // out the solver finds must be the same to the last bit. And a squeeze
    // exactly between two equal bushes goes to the smaller x.
    const forward = boundless();
    const reverse = boundless();
    const solids: ((w: CollisionWorld) => void)[] = [
      (w) => w.addWall(OX - 4, OZ, OX + 4, OZ, 0.22, 0.7, true, true, -Infinity, false, 0.7),
      (w) => w.addCircle(OX - 1.245, OZ + 1.27, 0.85, 1.0, false, true),
      (w) => w.addCircle(OX + 1.245, OZ + 1.27, 0.85, 1.0, false, true),
      (w) => w.addBox(OX + 3, OZ + 1.5, 0.5, 0.3, 0.4, 0.05, 2, false, true),
    ];
    for (const add of solids) add(forward);
    for (const add of [...solids].reverse()) add(reverse);
    let compared = 0;
    for (let i = -30; i <= 30; i += 1) {
      for (let j = -5; j <= 25; j += 1) {
        const at = new Vector3(OX + i * 0.13, 0, OZ + j * 0.11);
        const a = { x: 0, z: 0 };
        const b = { x: 0, z: 0 };
        const da = forward.nearestClear(at, PLAYER_RADIUS, 3, a, 0, undefined, KID_HEIGHT, 0);
        const db = reverse.nearestClear(at, PLAYER_RADIUS, 3, b, 0, undefined, KID_HEIGHT, 0);
        expect([db, b.x, b.z], `from (${at.x}, ${at.z})`).toEqual([da, a.x, a.z]);
        if (da > 0 && Number.isFinite(da)) compared += 1;
      }
    }
    process.stderr.write(`squeeze traps: ties — ${compared} ways out compared between registration orders\n`);
    expect(compared).toBeGreaterThan(200);
    const pair = boundless();
    pair.addCircle(OX - 0.7, OZ, 0.5, Infinity);
    pair.addCircle(OX + 0.7, OZ, 0.5, Infinity);
    const out = { x: 0, z: 0 };
    const d = pair.nearestClear(new Vector3(OX, 0, OZ - 0.3), PLAYER_RADIUS, 3, out);
    expect(Number.isFinite(d)).toBe(true);
    expect(out.x).toBeLessThan(OX + 1e-9);
  });

  it('a shove never carries her into a gap she does not fit (walkStepping, #826)', async () => {
    // Stood on the step-high wall's top beside the slot, shoved towards it by
    // more and more: wherever the shove leaves her, a second later she is in
    // nothing and can walk out — never left perched over the crack, never in it.
    const findings: string[] = [];
    for (const fps of RATES) {
      for (const shove of [0.1, 0.2, 0.3, 0.45, 0.6]) {
        const squeeze = wallAndBushes(LIBRARY, 0.5);
        const mover = await realMover(LIBRARY, squeeze.world, OX, 0, OZ, false);
        settle(mover, 1 / fps);
        if (!mover.player) throw new Error('realMover has a Player');
        mover.player.nudge(0, shove);
        settle(mover, 1 / fps);
        const p = mover.position.clone();
        const depth = overlap(squeeze.world, p, mover.feet());
        if (depth > TOLERANCE) findings.push(`shoved ${shove} m at ${fps} fps: ${depth.toFixed(3)} m in something at (${p.x.toFixed(3)}, ${p.y.toFixed(3)}, ${p.z.toFixed(3)})`);
        const out = await walkOut(realMover, squeeze, p, 1 / fps);
        if (out.furthest < WALKS_OUT) findings.push(`shoved ${shove} m at ${fps} fps: frozen at (${p.x.toFixed(3)}, ${p.y.toFixed(3)}, ${p.z.toFixed(3)})`);
      }
    }
    expect(findings).toEqual([]);
  });

  it('a top her feet never got over is never stood on by a pull sideways onto it (check:solids, the reptile house foyer pot)', async () => {
    // A jump's body passes over a top her feet are within the clearance grace
    // of (0.15 m), and the stand that comes down on a crack must not take
    // that as a top she came down past: pulled onto the foyer pot from 0.145 m
    // under its rim, her middle moved up to `STAND_REACH` sideways to stand
    // on it, she walked the reptile house's beds into every enclosure.
    // What main does allow stays allowed: a top within a step of her flight
    // that her middle travels over puts her on it ("a jump that has carried
    // her feet within a step of a top, over it, puts her on it",
    // `standingHeight`) — the landing frame then moves her no further than
    // her flight does. So the finding is a landing on a top over her apex
    // whose frame carried her sideways further than any frame of her flight.
    // Sprinting or walking at a post from the floor, jumping 1.5 to 2.7 m out
    // (her middle from its), at every rate, with both movers. And the control,
    // a post she can reach: she lands on it on some run, so this can see a
    // stand at all — from a walk, as on main; a sprint carries her clean over
    // a post this narrow, and coming down brushing its far rim she falls on.
    const RADIUS = 0.6;
    const findings: string[] = [];
    const landed: Record<string, number> = {};
    let overApex = 0;
    for (const [top, reachable] of [[1.33, false], [0.95, true]] as const) {
      const world = boundless();
      world.addCircle(OX, OZ, RADIUS, top, false, true);
      const geometry = `a post of radius ${RADIUS} m, top ${top} m (absolute), at (${OX}, ${OZ}), floor 0`;
      for (const make of [simMover, realMover]) {
        for (const fps of RATES) {
          const dt = 1 / fps;
          for (const bearing of [0, 2.1, 4.2]) {
            for (const jumpAt of [1.5, 1.8, 2.1, 2.4, 2.7]) for (const sprint of [true, false]) {
              const sx = OX + Math.sin(bearing) * 4.5;
              const sz = OZ + Math.cos(bearing) * 4.5;
              const mover = await make(LIBRARY, world, sx, 0, sz, false);
              let jumped = false;
              let peak = Number.NEGATIVE_INFINITY;
              let down = -1;
              let flightStride = 0;
              let landingStride = 0;
              for (let f = 0; f < 4.5 / dt; f += 1) {
                const dx = OX - mover.position.x;
                const dz = OZ - mover.position.z;
                const d = Math.hypot(dx, dz);
                const fire = !jumped && !mover.airborne() && d <= jumpAt;
                if (fire) jumped = true;
                const steer = down < 0 && d > 0.15;
                const was = mover.airborne();
                const bx = mover.position.x;
                const bz = mover.position.z;
                mover.step(dt, steer ? dx / d : 0, steer ? dz / d : 0, sprint, fire);
                const stride = Math.hypot(mover.position.x - bx, mover.position.z - bz);
                if (mover.airborne()) {
                  peak = Math.max(peak, mover.position.y);
                  flightStride = Math.max(flightStride, stride);
                }
                if (jumped && was && !mover.airborne() && down < 0) {
                  down = f;
                  landingStride = stride;
                }
                if (down >= 0 && f > down + 0.5 / dt) break;
              }
              const feet = mover.feet();
              const p = mover.position;
              const run = `${make === simMover ? 'SimPlayer' : 'Player'}, ${fps} fps, ${sprint ? 'sprinting' : 'walking'} from (${sx.toFixed(2)}, ${sz.toFixed(2)}), jumping ${jumpAt} m out`;
              const onIt = Math.hypot(p.x - OX, p.z - OZ) <= RADIUS && Math.abs(feet - top) < 0.01;
              if (!jumped || down < 0) findings.push(`${geometry}: ${run} never jumped and came down`);
              else if (!reachable && onIt && feet > peak + 1e-6) {
                if (landingStride > flightStride + 0.03) findings.push(`${geometry}: ${run} pulled ${landingStride.toFixed(3)} m sideways (her flight's longest frame ${flightStride.toFixed(3)} m) onto it at ${feet.toFixed(3)} m, her feet no higher than ${peak.toFixed(3)} m, at (${p.x.toFixed(3)}, ${p.z.toFixed(3)})`);
                else overApex += 1;
              }
              if (onIt) landed[`${top}`] = (landed[`${top}`] ?? 0) + 1;
            }
          }
        }
      }
    }
    process.stderr.write(`squeeze traps: the post over her apex stood on ${landed['1.33'] ?? 0} time(s), ${overApex} of them by her middle's own flight over it (main's step reach) and ${findings.length} by a pull; the control, a post she reaches, ${landed['0.95'] ?? 0}\n`);
    expect(landed['0.95'] ?? 0, 'the control: she lands on a post she can reach on some run').toBeGreaterThan(0);
    expect(findings.slice(0, 8), `${findings.length} finding(s)`).toEqual([]);
  });

  it('she walks off a knee-high top on her own feet, every edge, as on main (check:solids, 552 tops with no edge to walk off)', async () => {
    // Off the edge of a box, a post or a wall she stands on, her middle a
    // stride past the edge comes down inside the solid she has just left: one
    // push from open ground. The step-down hold must let her take it — held
    // there, she could get down from a bench only by jumping (seed 5: 552 of
    // 775 tops with no edge to walk off; main, 33). Two seconds' walk from
    // the middle of the top, along each of four bearings, at every rate, with
    // both movers: she ends on the floor and well clear of it.
    const findings: string[] = [];
    const shapes: readonly { what: string; add: (world: CollisionWorld, top: number) => void }[] = [
      { what: 'a 2 x 2 m box', add: (world, top) => world.addBox(OX, OZ, 1, 1, 0, 0, top, false, true) },
      { what: 'a post of radius 1 m', add: (world, top) => world.addCircle(OX, OZ, 1, top, false, true) },
      { what: 'a 4 m wall 0.6 m thick', add: (world, top) => world.addWall(OX - 2, OZ, OX + 2, OZ, 0.3, top, false, true) },
    ];
    let runs = 0;
    for (const shape of shapes) {
      for (const top of [0.45, 0.7]) {
        const world = boundless();
        shape.add(world, top);
        const geometry = `${shape.what}, top ${top} m (absolute), at (${OX}, ${OZ}), floor 0`;
        for (const make of [simMover, realMover]) {
          for (const fps of RATES) {
            const dt = 1 / fps;
            for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [Math.SQRT1_2, Math.SQRT1_2]] as const) {
              const mover = await make(LIBRARY, world, OX, top + 0.01, OZ, true);
              settle(mover, dt);
              const on = mover.feet();
              for (let t = 0; t < 2; t += dt) mover.step(dt, dx, dz, false, false);
              settle(mover, dt);
              runs += 1;
              const p = mover.position;
              const out = Math.hypot(p.x - OX, p.z - OZ);
              const run = `${make === simMover ? 'SimPlayer' : 'Player'}, ${fps} fps, walking (${dx.toFixed(2)}, ${dz.toFixed(2)})`;
              if (Math.abs(on - top) > 0.01) findings.push(`${geometry}: ${run} was never stood on it (feet ${on.toFixed(3)})`);
              else if (mover.feet() > 0.05 || out < 4) findings.push(`${geometry}: ${run} ended at (${p.x.toFixed(3)}, ${p.z.toFixed(3)}), feet ${mover.feet().toFixed(3)}, ${out.toFixed(2)} m from its middle`);
            }
          }
        }
      }
    }
    process.stderr.write(`squeeze traps: ${runs} walks off a knee-high top, ${findings.length} held on it\n`);
    expect(findings.slice(0, 8), `${findings.length} of ${runs} finding(s)`).toEqual([]);
  });

  it('she walks straight across a crack narrower than her, onto the top beyond it — and never rests over it (Jim\'s ruling, crossesCrack)', async () => {
    // Two tops with a crack between them narrower than she is: two benches
    // pushed together, a partition beside a wardrobe. She does not fit in the
    // crack, but her body spans it, and the top across it is one she may end
    // on. Held at the first top's edge, every such crack was the end of her
    // walk. Walked from the middle of the first top at the second, at every
    // rate, with both movers: she ends on the second top, in nothing; and at
    // the end of every frame on the way, and wherever she lets go of the
    // stick, her middle is over a floor her feet are on — never over the
    // crack, held up by her body's edge (seed 15's garden wall, #849).
    const findings: string[] = [];
    const pairs: readonly { from: number; onto: number; gap: number }[] = [
      { from: 0.5, onto: 0.5, gap: 0.11 },
      { from: 0.5, onto: 0.5, gap: 0.3 },
      { from: 0.5, onto: 0.5, gap: 0.6 },
      { from: 0.5, onto: 0.5, gap: 1.0 },
      { from: 0.7, onto: 0.5, gap: 0.2 },
      { from: 0.7, onto: 0.45, gap: 0.6 },
    ];
    let runs = 0;
    let frames = 0;
    let stops = 0;
    for (const { from, onto, gap } of pairs) {
      // The first top's far face at OX; the second's near face `gap` beyond it.
      const world = boundless();
      world.addBox(OX - 1, OZ, 1, 1.5, 0, 0, from, false, true);
      world.addBox(OX + gap + 1, OZ, 1, 1.5, 0, 0, onto, false, true);
      const geometry = `a 2 x 3 m box, top ${from} m, its +x face at x ${OX}; another, top ${onto} m, its -x face at x ${OX + gap} (a ${gap} m crack); floor 0`;
      /** Is her middle over the floor her feet are on? */
      const overHerFloor = (mover: Mover): boolean => mover.airborne() || Math.abs(standingHeight(LIBRARY.ground(0, 0), world, mover.position.x, mover.position.z, mover.feet()) - mover.feet()) <= 0.02;
      for (const make of [simMover, realMover]) {
        for (const fps of RATES) {
          const dt = 1 / fps;
          const run = `${make === simMover ? 'SimPlayer' : 'Player'}, ${fps} fps`;
          // Walked across, every frame watched.
          const mover = await make(LIBRARY, world, OX - 1, from + 0.01, OZ, true);
          settle(mover, dt);
          const on = mover.feet();
          let frame = 0;
          const walked: number[] = [];
          for (let t = 0; t < 3 && mover.position.x < OX + gap + 0.8; t += dt) {
            mover.step(dt, 1, 0, false, false);
            frame += 1;
            frames += 1;
            walked.push(frame);
            if (!overHerFloor(mover)) findings.push(`${geometry}: ${run}, frame ${frame}: over the crack at (${mover.position.x.toFixed(3)}, ${mover.position.z.toFixed(3)}), feet ${mover.feet().toFixed(3)}`);
          }
          settle(mover, dt);
          runs += 1;
          const p = mover.position;
          const depth = overlap(world, p, mover.feet());
          if (Math.abs(on - from) > 0.01) findings.push(`${geometry}: ${run} was never stood on the first (feet ${on.toFixed(3)})`);
          else if (Math.abs(mover.feet() - onto) > 0.02 || p.x < OX + gap || p.x > OX + gap + 2 || depth > TOLERANCE) {
            findings.push(`${geometry}: ${run} ended at (${p.x.toFixed(3)}, ${p.z.toFixed(3)}), feet ${mover.feet().toFixed(3)}, ${depth.toFixed(3)} m in something`);
          }
          // Let go of the stick on each frame of that walk in turn: wherever
          // she comes to rest, her middle is over the floor her feet are on.
          for (const stopAt of walked) {
            const stopper = await make(LIBRARY, world, OX - 1, from + 0.01, OZ, true);
            settle(stopper, dt);
            for (let k = 0; k < stopAt; k += 1) stopper.step(dt, 1, 0, false, false);
            settle(stopper, dt);
            stops += 1;
            const at = stopper.position;
            const inIt = overlap(world, at, stopper.feet());
            if (!overHerFloor(stopper) || inIt > TOLERANCE) findings.push(`${geometry}: ${run}, let go after frame ${stopAt}: rests at (${at.x.toFixed(3)}, ${at.z.toFixed(3)}), feet ${stopper.feet().toFixed(3)}, ${inIt.toFixed(3)} m in something`);
          }
        }
      }
    }
    process.stderr.write(`squeeze traps: ${runs} walks across a crack onto the next top (${frames} frames watched, ${stops} stops), ${findings.length} finding(s)\n`);
    expect(findings.slice(0, 8), `${findings.length} finding(s)`).toEqual([]);
  });

  it('pinched between a knee-high wall\'s end and a bush\'s rim, stood still, she gets out round the rim (seed 3\'s census)', async () => {
    // Seed 3's census: off the end of a stone garden wall into the gap before
    // a bush, she stood 0.61 m inside the wall and touching the bush. Every
    // straight way out clipped the bush's rim by its sagitta, 0.07 m, past
    // the brush a way may go, and the way round the rim runs a centimetre
    // nearer the wall's end than where she stood: no way out at all, and
    // there she stayed. The geometry is the census's, measured off seed 3
    // relative to where she stood: the wall's core ends 0.351 m north of her
    // middle, one bush she is touching is to the south-west, another she is
    // touching is to the east, and a third is beyond that one.
    const half = 0.34;
    const bushReach = 0.85;
    const wallEndX = OX - 0.007;
    const wallEndZ = OZ + 0.351;
    const bushes = [
      [OX - 0.374, OZ - 1.419],
      [OX + 1.465, OZ - 0.12],
      [OX + 1.837, OZ + 0.065],
    ] as const;
    const geometry =
      `wall (${wallEndX.toFixed(3)}, ${wallEndZ.toFixed(3)})-(${wallEndX.toFixed(3)}, ${(wallEndZ + 4.9).toFixed(3)}) half ${half} top 0.43 (hoppable); ` +
      `bushes r ${bushReach} top 1.2 at ${bushes.map(([x, z]) => `(${x.toFixed(3)}, ${z.toFixed(3)})`).join(', ')}; she starts at (${OX}, ${OZ}), floor 0`;
    const findings: string[] = [];
    let runs = 0;
    for (const make of [simMover, realMover]) {
      for (const fps of RATES) {
        const dt = 1 / fps;
        const world = boundless();
        world.addWall(wallEndX, wallEndZ, wallEndX, wallEndZ + 4.9, half, 0.43, true, true, -Infinity, false, 0.43);
        for (const [x, z] of bushes) world.addCircle(x, z, bushReach, 1.2, false, true);
        const mover = await make(LIBRARY, world, OX, 0, OZ, false);
        // Exactly in the pinch: the real `Player`'s `teleport` puts her down
        // by the put-down rule, which would rather not put her in a wall.
        const insides = (mover as unknown as { player?: { position: Vector3; previousPosition: Vector3; groundHeight: number } }).player;
        if (insides) {
          insides.position.set(OX, 0, OZ);
          insides.previousPosition.copy(insides.position);
          insides.groundHeight = 0;
        }
        const start = overlap(world, mover.position, mover.feet());
        for (let t = 0; t < 2; t += dt) mover.step(dt, 0, 0, false, false);
        runs += 1;
        const p = mover.position;
        const left = overlap(world, p, mover.feet());
        const run = `${make === simMover ? 'SimPlayer' : 'Player'}, ${fps} fps`;
        if (start < 0.5) findings.push(`${geometry}: ${run} did not start pinched (${start.toFixed(3)} m in): the instrument is not measuring the trap`);
        else if (left > TOLERANCE) findings.push(`${geometry}: ${run} still ${left.toFixed(3)} m in something after 2 s at (${p.x.toFixed(3)}, ${p.z.toFixed(3)})`);
      }
    }
    process.stderr.write(`squeeze traps: ${runs} stands in the wall-end and bush pinch, ${findings.length} left in it\n`);
    expect(findings, `${findings.length} of ${runs} finding(s)`).toEqual([]);
  });

  it('control: a crack up to a higher top is no crossing — she stays at its mouth, on the floor she is on', async () => {
    // Up across a crack is a step up, `walkingOntoStep`'s, and that lifts her
    // only once her middle is over the top: the crossing never carries her up.
    // A crack wider than her radius, so her middle is out over it before her
    // body meets the top beyond and the crossing is asked at all (at 0.2 m it
    // never is: the top's face stops her on the first one). Proved red with
    // both of `crossesCrack`'s refusals of it taken out — the way over at the
    // floor's height going through the top, and the ground across rising.
    const world = boundless();
    world.addBox(OX - 1, OZ, 1, 1.5, 0, 0, 0.3, false, true);
    world.addBox(OX + 0.8 + 1, OZ, 1, 1.5, 0, 0, 0.7, false, true);
    const findings: string[] = [];
    for (const make of [simMover, realMover]) {
      for (const fps of RATES) {
        const dt = 1 / fps;
        const mover = await make(LIBRARY, world, OX - 1, 0.31, OZ, true);
        settle(mover, dt);
        for (let t = 0; t < 2; t += dt) mover.step(dt, 1, 0, false, false);
        settle(mover, dt);
        const p = mover.position;
        if (Math.abs(mover.feet() - 0.3) > 0.02 || p.x > OX) findings.push(`${make === simMover ? 'SimPlayer' : 'Player'}, ${fps} fps: ended at (${p.x.toFixed(3)}, ${p.z.toFixed(3)}), feet ${mover.feet().toFixed(3)}`);
      }
    }
    expect(findings).toEqual([]);
  });

  for (const build of SQUEEZES) {
    const squeeze = build();
    it(`${squeeze.name}: registered in any order, every run ends in the same place to the last bit (#864)`, async () => {
      // The colliders' order is the build's, never the geometry's: on main
      // removing a bridge's stone and putting it back (which appended it) froze
      // her on seeds 0, 6 and 14 where the build order did not.
      const asBuilt = await endsOf(build(), 30);
      expect(asBuilt.length).toBeGreaterThan(0);
      for (const order of ORDERS) {
        const ends = await endsOf(reregistered(build, order.permute), 30);
        const moved = ends.filter((end, i) => end !== asBuilt[i]).map((end) => `${order.name}: ${end}, as built ${asBuilt[ends.indexOf(end)]}`);
        expect(moved.slice(0, 6), `${squeeze.geometry}\n${moved.length} of ${ends.length} run(s) ended elsewhere, ${order.name}`).toEqual([]);
      }
    });
  }

  for (const build of SQUEEZES) {
    const squeeze = build();
    for (const fps of RATES) {
      it(`${squeeze.name}, SimPlayer, ${fps} fps: every way in leaves her clear, and she walks out`, async () => {
        const { runs, findings, worst } = await runAt(build(), simMover, fps, true);
        process.stderr.write(`squeeze traps: ${squeeze.name}, SimPlayer, ${fps} fps — ${runs} runs, deepest end ${worst.toFixed(4)} m, ${findings.length} finding(s)\n`);
        expect(findings.map((f) => f.what).slice(0, 12), `${squeeze.geometry}\n${findings.length} finding(s)`).toEqual([]);
      });
    }
  }

  for (const build of SQUEEZES) {
    const squeeze = build();
    for (const fps of [60, 12] as const) {
      it(`${squeeze.name}, the real Player, ${fps} fps: every way in leaves her clear, no rescue fires, and she walks out`, async () => {
        const { runs, findings, worst } = await runAt(build(), realMover, fps, false);
        process.stderr.write(`squeeze traps: ${squeeze.name}, Player, ${fps} fps — ${runs} runs, deepest end ${worst.toFixed(4)} m, ${findings.length} finding(s)\n`);
        expect(findings.map((f) => f.what).slice(0, 12), `${squeeze.geometry}\n${findings.length} finding(s)`).toEqual([]);
      });
    }
  }
});

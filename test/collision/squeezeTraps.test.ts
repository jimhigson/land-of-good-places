import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CollisionWorld, JUMP_CLEARANCE_GRACE } from '../../src/world/Collision.ts';
import type { ParkBoundary } from '../../src/world/boundary.ts';
import { LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z, PLAYER_RADIUS } from '../../src/core/constants.ts';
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
 * The world stands at the library's origin: indoors, so up is +Y and a height
 * is a height, with a flat floor at 0.
 */

const OX = LIBRARY_ORIGIN_X;
const OZ = LIBRARY_ORIGIN_Z;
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
  readonly world: CollisionWorld;
  /** Points in the gap, world plan. */
  readonly inGap: readonly (readonly [number, number])[];
  /** Points on a top beside the gap, and the way into the gap from there. */
  readonly offTops: readonly { readonly x: number; readonly z: number; readonly dx: number; readonly dz: number }[];
  /** The geometry, for the failure message. */
  readonly geometry: string;
}

/** #843: a garden wall along x, its face 0.22 off its line, and two bushes 0.2 m off that face, 0.8 m apart. */
function wallAndBushes(wallTop: number): Squeeze {
  const world = boundless();
  const half = 0.22;
  const reach = 0.85;
  const gap = 0.2;
  const bushZ = half + gap + reach;
  const bushX = 1.245;
  world.addWall(OX - 4, OZ, OX + 4, OZ, half, wallTop, true, true, -Infinity, false, wallTop);
  world.addCircle(OX - bushX, OZ + bushZ, reach, 1.0, false, true);
  world.addCircle(OX + bushX, OZ + bushZ, reach, 1.0, false, true);
  const inGap: [number, number][] = [];
  for (const x of [-1.6, -1.0, -0.5, 0, 0.5, 1.0, 1.6]) inGap.push([OX + x, OZ + half + gap / 2]);
  const offTops = [-1, -0.3, 0, 0.3, 1].map((x) => ({ x: OX + x, z: OZ, dx: 0, dz: 1 }));
  return {
    name: `wall ${wallTop} m and bushes`,
    world,
    inGap,
    offTops,
    geometry:
      `wall (${OX - 4}, ${OZ})-(${OX + 4}, ${OZ}) half ${half} top ${wallTop} (hoppable); ` +
      `bushes r ${reach} top 1.0 at (${OX - bushX}, ${OZ + bushZ}) and (${OX + bushX}, ${OZ + bushZ}); ` +
      `wall face to crown ${gap} m, bush to bush ${(2 * bushX - 2 * reach).toFixed(2)} m, she is ${2 * PLAYER_RADIUS} m`,
  };
}

/**
 * #849: a stopped car along z, its pieces as `carPieces` measures the engine
 * (a footplate 0.80 m half-wide and 0.58 m tall, the body narrowing above it)
 * or a carriage (0.82 m, 1.06 m), and the railway fence's inner face 1.82 m
 * from the rail.
 */
function carAndFence(car: 'engine' | 'carriage'): Squeeze {
  const world = boundless();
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
  for (const p of pieces) world.addMovingBox(OX, OZ + p.z, p.halfX, p.halfZ, 0, p.top, -1);
  const fenceX = 2.0;
  const fenceHalf = 0.18;
  world.addWall(OX + fenceX, OZ - 6, OX + fenceX, OZ + 6, fenceHalf, 0.72, true, true, -Infinity, false, 0.72);
  const face = car === 'engine' ? 0.8 : 0.82;
  const inner = fenceX - fenceHalf;
  const inGap: [number, number][] = [];
  for (const z of [-1.2, -0.6, 0, 0.6, 1.2]) inGap.push([OX + (face + inner) / 2, OZ + z]);
  const offTops = [-1, 0, 1].map((z) => ({ x: OX + face - 0.1, z: OZ + z, dx: 1, dz: 0 }));
  return {
    name: `${car} and fence`,
    world,
    inGap,
    offTops,
    geometry: `${car}: ${pieces.map((p) => `box ±${p.halfX}×±${p.halfZ} at z ${p.z} top ${p.top}`).join(', ')}; fence x ${fenceX} half ${fenceHalf} top 0.72 (hoppable); gap ${(inner - face).toFixed(2)} m, she is ${2 * PLAYER_RADIUS} m`,
  };
}

/** How deep her body is in anything she is not stood on top of: no step ceiling, so a step-high body counts. */
function overlap(world: CollisionWorld, at: Readonly<Vector3>, feet: number): number {
  return world.deepestSolidOverlap(new Vector3(at.x, feet, at.z), PLAYER_RADIUS, 0, undefined, KID_HEIGHT, feet);
}

/** A failure, with enough to stand on it again. */
interface Finding {
  readonly what: string;
  readonly depth: number;
}

const flat = (): number => 0;

/** The movers this file drives: `SimPlayer` and the real `Player`, behind one face. */
interface Mover {
  readonly position: Vector3;
  /** Her feet: the surface she stands on, or her own height in the air. */
  feet(): number;
  airborne(): boolean;
  step(dt: number, dx: number, dz: number, sprint: boolean, jump: boolean): void;
  rescues(): number;
}

type MakeMover = (world: CollisionWorld, x: number, y: number, z: number, airborne: boolean) => Promise<Mover>;

async function simMover(world: CollisionWorld, x: number, y: number, z: number, airborne: boolean): Promise<Mover> {
  const { SimPlayer, playerHopProbe, JUMP_SPEED } = await import('../../scripts/playerSim.mts');
  const sim = new SimPlayer(world, { ground: flat, hopProbe: playerHopProbe(world) });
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

async function realMover(world: CollisionWorld, x: number, y: number, z: number, airborne: boolean): Promise<Mover> {
  await import('../../scripts/headless-canvas.mjs');
  const { Player } = await import('../../src/entities/Player.ts');
  const { IsoCamera } = await import('../../src/core/IsoCamera.ts');
  const camera = new IsoCamera();
  const player = new Player(world, camera, new Vector3(x, 0, z));
  player.groundSampler = flat;
  if (player.riding) player.letGo();
  player.teleport(x, z);
  const insides = player as unknown as { airborne: boolean; groundHeight: number; verticalVelocity: number; wedgeRescues: number };
  if (airborne) {
    player.position.y = y;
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
async function walkOut(make: MakeMover, world: CollisionWorld, at: Readonly<Vector3>, dt: number): Promise<{ furthest: number; worst: number }> {
  let furthest = 0;
  let worst = 0;
  for (let k = 0; k < 8; k += 1) {
    const a = (k * Math.PI) / 4;
    const mover = await make(world, at.x, at.y, at.z, at.y > 1e-6);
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
  for (const [tx, tz] of squeeze.inGap) {
    for (let b = 0; b < bearings; b += 1) {
      const a = (b / bearings) * Math.PI * 2;
      for (const runUp of runUps) {
        const sx = tx + Math.cos(a) * runUp;
        const sz = tz + Math.sin(a) * runUp;
        // A start inside something is no start: the run-up must be standable (#843's census bug).
        if (overlap(squeeze.world, new Vector3(sx, 0, sz), 0) > 0) continue;
        for (const sprint of [false, true]) {
          for (const hop of full ? [false, true] : [false]) {
            const mover = await make(squeeze.world, sx, 0, sz, false);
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
      const mover = await make(squeeze.world, tx, height, tz, true);
      for (let t = 0; t < 1.5; t += dt) mover.step(dt, 0, 0, false, false);
      await judge(`dropped from (${tx.toFixed(2)}, ${height}, ${tz.toFixed(2)}), ${fps} fps`, mover);
    }
  }
  // Walked off the top beside the gap, into it.
  for (const off of squeeze.offTops) {
    for (const sprint of [false, true]) {
      const mover = await make(squeeze.world, off.x, 0, off.z, false);
      for (let t = 0; t < 2; t += dt) mover.step(dt, off.dx, off.dz, sprint, false);
      await judge(`${sprint ? 'sprint' : 'walk'} off the top at (${off.x.toFixed(2)}, ${off.z.toFixed(2)}) towards (${off.dx}, ${off.dz}), ${fps} fps`, mover);
    }
  }
  // Every distinct place she came to rest: never frozen, never walked into anything.
  for (const at of ends.values()) {
    const out = await walkOut(make, squeeze.world, at, dt);
    const where = `(${at.x.toFixed(3)}, ${at.y.toFixed(3)}, ${at.z.toFixed(3)})`;
    if (out.furthest < WALKS_OUT) findings.push({ what: `frozen at ${where}: the furthest a second's sprint in any of eight directions took her was ${out.furthest.toFixed(3)} m, ${fps} fps`, depth: 0 });
    if (out.worst > TOLERANCE) findings.push({ what: `walking out of ${where} left her ${out.worst.toFixed(3)} m in something, ${fps} fps`, depth: out.worst });
  }
  return { runs, findings, worst };
}

const SQUEEZES = [(): Squeeze => wallAndBushes(0.7), (): Squeeze => wallAndBushes(0.5), (): Squeeze => carAndFence('engine'), (): Squeeze => carAndFence('carriage')];

describe('squeeze traps: never left in a gap narrower than she is, always able to walk out', () => {
  it('the instrument sees a squeeze: a body put down between the bushes is in them, and one in the open is not', () => {
    // The control: the measure must read a body wedged between two bushes as
    // wedged, and the same body in the open as clear — or every green below
    // means nothing.
    const squeeze = wallAndBushes(0.7);
    expect(overlap(squeeze.world, new Vector3(OX, 0, OZ + 0.32), 0)).toBeGreaterThan(0.3);
    expect(overlap(squeeze.world, new Vector3(OX, 0, OZ - 2), 0)).toBe(0);
    // Stood on the wall's top, she is on it, not in it.
    expect(overlap(squeeze.world, new Vector3(OX, 0.7, OZ), 0.7)).toBe(0);
    // And a step-high body she stands inside counts (#843's second wedge).
    const low = wallAndBushes(0.5);
    expect(overlap(low.world, new Vector3(OX, 0, OZ + 0.5), 0)).toBeGreaterThan(0.3);
    expect(JUMP_CLEARANCE_GRACE).toBeGreaterThan(0);
  });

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

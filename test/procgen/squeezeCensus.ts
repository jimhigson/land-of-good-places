/**
 * **Every gap in the built garden narrower than she is, run at** — the park's
 * half of the squeeze traps (#843, #849, #741, #838). The engine's half is
 * `test/collision/squeezeTraps.test.ts`, which holds four squeezes to every
 * way in at four frame rates; this finds the squeezes the park actually has
 * and runs her at each, so a solid of a kind that unit test never met — a
 * bridge's arch, a pool's rim — is measured the day it is built.
 *
 * **Measures the built park.** The gaps are read off the `CollisionWorld`
 * the park stood up (`forEachSolid`), her movement is `SimPlayer` over that
 * world and the park's own walk sampler, and "in something" is
 * `standing.ts`'s `bodyDepth`, the one owner: any body she is not stood on top
 * of, a step-high one included.
 *
 * **Imported dynamically**, after the park is built: it reaches `Collision.ts`,
 * which loads `parkManifest.ts`, and a static import from a seed's test file
 * would pin every seed to the default park (`parkFacts.ts`'s header).
 *
 * What it does, and what it leaves out — said on stderr on every run by the
 * invariant that asks it:
 *
 * - **A gap** is a place where her body, centre in the open, presses on two
 *   solids from opposite sides (their outward normals more than 120° apart):
 *   the shape of a squeeze, where the two pushes undo each other. Two solids
 *   meeting at a corner are not one: each push takes her out of both.
 * - **Garden only**, and **standing solids only**: the train moves (its slots
 *   are `check:solids` clause 13's and the unit test's), and the rooms have
 *   their own checks.
 * - **Reachable run-ups only**: a start must be clear for her and on the nav
 *   flood from the entrance (the same lattice `check:park` routes on), or no
 *   child could start there.
 */
import { Vector3 } from 'three';
import type { World } from '../../src/world/World.ts';
import type { BoxCollider, SolidView, WallCollider } from '../../src/world/Collision.ts';
import type { ReachSet } from '../../src/world/NavGrid.ts';

/** One way in that left her in something, or a place she could not get out of. */
export interface SqueezeFinding {
  readonly what: string;
  /** How deep she ended in something, metres; 0 for one she could not get out of. */
  readonly depth: number;
}

export interface SqueezeCensus {
  /** Gaps found in the garden: pairs of solids pressing on her from opposite sides. */
  readonly gaps: number;
  /** Of those, the ones with a run-up a child could stand at. */
  readonly reachableGaps: number;
  /** Runs at them. */
  readonly runs: number;
  /** Distinct places she came to rest, each walked out of. */
  readonly ends: number;
  /**
   * Runs at gaps beside a bridge run again with the bridge's walls and boxes
   * taken out and put back in the opposite order (#864): each must end where
   * it ended in build order.
   */
  readonly reordered: number;
  readonly findings: readonly SqueezeFinding[];
  readonly elapsedMs: number;
}

/** How deep she may end in something and still be clear: float noise and a frame's step-up face (the unit test's `TOLERANCE`). */
export const SQUEEZE_TOLERANCE = 0.01;
/** Got out: this far, sprinting or sprinting with a jump, in one of eight directions. */
export const GETS_OUT = 0.5;
/** The scan's lattice, metres. */
const SCAN_STEP = 0.1;
/** The scan's buckets, metres. */
const CELL = 2;
/** Normals this far apart (cosine) are opposite sides: more than 120°. */
const OPPOSED = -0.5;
/** Two gaps closer than this are one, metres. */
const SAME_GAP = 0.5;
/** How far out a run-up starts, metres. */
const RUN_UP = 2.2;
/** How close to the gap the hop is taken, metres. */
const HOP_AT = 1.2;
const FPS = 60;
/**
 * How long she is given to come down after the run, seconds: where she rests
 * is on her feet. Sprinting at a gap she cannot get into, she hops off the
 * walls either side of it, and half a second after the last hop she was still
 * in the air, grazing a bush's rim on the way down (seed 0) — a frame of a
 * hop, not a resting place. One who has not come down by then never does,
 * and that is a finding of its own.
 */
const COMES_DOWN = 3;
/** A gap this near a bridge's stone is run again with the stone re-registered (#864), metres. */
const NEAR_BRIDGE = 3;
/** What a bridge's own walls and boxes are called (`bridges.ts`'s `kinded`). */
const BRIDGE_KIND = 'bridge ';

/**
 * Runs her at every gap in the garden and says where she was left in
 * something, or could not get out. Seed-dependent modules come in through
 * `deps`, imported by the caller after the park is built.
 */
export function measureSqueezes(
  world: World,
  sample: (x: number, z: number, y: number) => number,
  reach: ReachSet,
  deps: {
    readonly SimPlayer: typeof import('../../scripts/playerSim.mts').SimPlayer;
    readonly playerHopProbe: typeof import('../../scripts/playerSim.mts').playerHopProbe;
    readonly JUMP_SPEED: number;
    readonly bodyDepth: typeof import('../../src/world/standing.ts').bodyDepth;
    readonly inGarden: (x: number, z: number) => boolean;
    readonly radius: number;
    readonly height: number;
  },
): SqueezeCensus {
  const started = performance.now();
  const { SimPlayer, playerHopProbe, JUMP_SPEED, bodyDepth, inGarden, radius: R, height } = deps;
  const collision = world.collision;
  const solids: SolidView[] = [];
  collision.forEachSolid((solid) => {
    if (!solid.moving && inGarden(solid.centreX, solid.centreZ)) solids.push(solid);
  });
  const buckets = new Map<string, number[]>();
  solids.forEach((solid, i) => {
    const r = solid.reach + R;
    for (let cx = Math.floor((solid.centreX - r) / CELL); cx <= Math.floor((solid.centreX + r) / CELL); cx += 1) {
      for (let cz = Math.floor((solid.centreZ - r) / CELL); cz <= Math.floor((solid.centreZ + r) / CELL); cz += 1) {
        const key = `${cx},${cz}`;
        const list = buckets.get(key);
        if (list) list.push(i);
        else buckets.set(key, [i]);
      }
    }
  });
  const E = 0.01;
  const normalOf = (solid: SolidView, x: number, z: number): [number, number] => {
    const gx = solid.depthAt(x - E, z) - solid.depthAt(x + E, z);
    const gz = solid.depthAt(x, z - E) - solid.depthAt(x, z + E);
    const length = Math.hypot(gx, gz) || 1;
    return [gx / length, gz / length];
  };
  // The gaps: for each pair of solids, the point in the open where both press
  // on her hardest, from opposite sides.
  const pairs = new Map<string, { a: number; b: number; x: number; z: number; score: number }>();
  for (const [key, list] of buckets) {
    if (list.length < 2) continue;
    const [cx, cz] = key.split(',').map(Number) as [number, number];
    for (let x = cx * CELL + SCAN_STEP / 2; x < (cx + 1) * CELL; x += SCAN_STEP) {
      for (let z = cz * CELL + SCAN_STEP / 2; z < (cz + 1) * CELL; z += SCAN_STEP) {
        const ground = sample(x, z, 0);
        const touching: { i: number; o: number }[] = [];
        let inside = false;
        for (const i of list) {
          const solid = solids[i] as SolidView;
          const depth = solid.depthAt(x, z);
          if (depth <= -R) continue;
          if (!(solid.topAt(x, z) > ground + 0.02) || !(solid.baseAt(x, z) < ground + height)) continue;
          if (depth >= 0) {
            inside = true;
            break;
          }
          touching.push({ i, o: R + depth });
        }
        if (inside || touching.length < 2) continue;
        let best: [number, number, number] | null = null;
        for (let p = 0; p < touching.length; p += 1) {
          for (let q = p + 1; q < touching.length; q += 1) {
            const A = touching[p] as { i: number; o: number };
            const B = touching[q] as { i: number; o: number };
            const na = normalOf(solids[A.i] as SolidView, x, z);
            const nb = normalOf(solids[B.i] as SolidView, x, z);
            if (na[0] * nb[0] + na[1] * nb[1] > OPPOSED) continue;
            const score = Math.min(A.o, B.o);
            if (!best || score > best[2]) best = [A.i, B.i, score];
          }
        }
        if (!best) continue;
        const a = Math.min(best[0], best[1]);
        const b = Math.max(best[0], best[1]);
        const pairKey = `${a},${b}`;
        const previous = pairs.get(pairKey);
        if (!previous || best[2] > previous.score) pairs.set(pairKey, { a, b, x, z, score: best[2] });
      }
    }
  }
  const gaps: { x: number; z: number; what: string }[] = [];
  for (const pair of pairs.values()) {
    if (gaps.some((gap) => Math.hypot(gap.x - pair.x, gap.z - pair.z) < SAME_GAP)) continue;
    gaps.push({ x: pair.x, z: pair.z, what: `${(solids[pair.a] as SolidView).kind} + ${(solids[pair.b] as SolidView).kind}` });
  }

  const dt = 1 / FPS;
  const make = (x: number, y: number, z: number): InstanceType<typeof SimPlayer> => {
    const sim = new SimPlayer(collision, { ground: (qx: number, qz: number, qy: number) => sample(qx, qz, qy), hopProbe: playerHopProbe(collision) });
    sim.placeOnGround(x, z);
    const ground = sample(x, z, y + 0.05);
    sim.position.set(x, ground, z);
    sim.previousPosition.copy(sim.position);
    sim.groundHeight = ground;
    (sim as unknown as { groundY: number }).groundY = ground;
    return sim;
  };
  const feetOf = (sim: InstanceType<typeof SimPlayer>): number => (sim.airborne ? sim.position.y : sim.groundHeight);
  const findings: SqueezeFinding[] = [];
  const ends = new Map<string, { at: Vector3; how: string }>();
  let runs = 0;
  let reachableGaps = 0;
  const probe = new Vector3();
  /** One run: from `(sx, sy, sz)` at the gap, sprinting, with a hop or not; where she rests, half a second on her feet ({@link COMES_DOWN}). */
  const run = (gap: { x: number; z: number }, sx: number, sy: number, sz: number, hop: boolean): InstanceType<typeof SimPlayer> => {
    const sim = make(sx, sy, sz);
    let hopped = false;
    for (let t = 0; t < 2; t += dt) {
      const dx = gap.x - sim.position.x;
      const dz = gap.z - sim.position.z;
      const l = Math.hypot(dx, dz);
      if (hop && !hopped && l < HOP_AT && !sim.airborne) {
        hopped = true;
        sim.verticalVelocity = JUMP_SPEED;
        sim.airborne = true;
      }
      // Over the gap in the air: she lets go and comes down into it.
      if (l <= 0.05 && sim.airborne) {
        sim.step(dt, 0, 0, true);
        continue;
      }
      // Got there, on her feet: the settle below is all that is left.
      if (l <= 0.05 && !sim.airborne) break;
      sim.step(dt, dx / l, dz / l, true);
    }
    // Half a second on her feet, without a break: a settle that ends in the
    // air — she coasted off a parapet as it began — has not ended.
    let onFeet = 0;
    for (let t = 0; t < COMES_DOWN + 0.5 && onFeet < 0.5; t += dt) {
      sim.step(dt, 0, 0, false);
      onFeet = sim.airborne ? 0 : onFeet + dt;
    }
    return sim;
  };
  const bridgeStone = solids.filter((solid) => solid.kind.startsWith(BRIDGE_KIND));
  const besideABridge = (gap: { x: number; z: number }): boolean => bridgeStone.some((solid) => Math.hypot(solid.centreX - gap.x, solid.centreZ - gap.z) < solid.reach + NEAR_BRIDGE);
  const again: { gap: { x: number; z: number }; sx: number; sy: number; sz: number; hop: boolean; how: string; x: number; feet: number; z: number }[] = [];
  for (const gap of gaps) {
    let reachable = false;
    const nearBridge = besideABridge(gap);
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2;
      const sx = gap.x + Math.cos(a) * RUN_UP;
      const sz = gap.z + Math.sin(a) * RUN_UP;
      const sy = sample(sx, sz, 0);
      if (bodyDepth(collision, probe.set(sx, sy, sz), sy) > 0) continue;
      if (!reach.has(sx, sz, sy)) continue;
      reachable = true;
      for (const hop of [false, true]) {
        const sim = run(gap, sx, sy, sz, hop);
        runs += 1;
        const feet = feetOf(sim);
        const how = `${hop ? 'a sprint and hop' : 'a sprint'} from (${sx.toFixed(2)}, ${sz.toFixed(2)}) at the ${gap.what} gap at (${gap.x.toFixed(2)}, ${gap.z.toFixed(2)})`;
        if (nearBridge) again.push({ gap, sx, sy, sz, hop, how, x: sim.position.x, feet, z: sim.position.z });
        const depth = bodyDepth(collision, probe.set(sim.position.x, feet, sim.position.z), feet);
        if (sim.airborne) {
          findings.push({ what: `${how} never came down: not half a second on her feet in the ${COMES_DOWN + 0.5} s after the run, at /spawn?pos=${sim.position.x.toFixed(2)},${feet.toFixed(2)},${sim.position.z.toFixed(2)}`, depth });
        } else if (depth > SQUEEZE_TOLERANCE) {
          findings.push({ what: `${how} left her ${depth.toFixed(3)} m in something at /spawn?pos=${sim.position.x.toFixed(2)},${feet.toFixed(2)},${sim.position.z.toFixed(2)}`, depth });
        }
        const key = `${Math.round(sim.position.x * 10)},${Math.round(feet * 10)},${Math.round(sim.position.z * 10)}`;
        if (!ends.has(key)) ends.set(key, { at: new Vector3(sim.position.x, feet, sim.position.z), how });
      }
    }
    if (reachable) reachableGaps += 1;
  }
  // The same runs with the bridges' stone registered in another order: the
  // same geometry, so the same answer, to the last bit (#864: removing and
  // restoring it, which appended it, froze her on seeds 0, 6 and 14 where the
  // build order did not).
  const internals = collision as unknown as { walls: readonly WallCollider[]; boxes: readonly BoxCollider[] };
  const bridgeWalls = internals.walls.filter((wall) => wall.kind.startsWith(BRIDGE_KIND));
  const bridgeBoxes = internals.boxes.filter((box) => box.kind.startsWith(BRIDGE_KIND));
  const asBuilt = { walls: [...internals.walls], boxes: [...internals.boxes] };
  for (const wall of bridgeWalls) collision.removeWall(wall);
  for (const box of bridgeBoxes) collision.removeBox(box);
  for (const wall of [...bridgeWalls].reverse()) collision.restoreWall(wall);
  for (const box of [...bridgeBoxes].reverse()) collision.restoreBox(box);
  // The lists themselves first: the same colliders, put back in another
  // order, must stand in the same order as built.
  const moved = (built: readonly unknown[], now: readonly unknown[]): number => built.filter((item, i) => now[i] !== item).length;
  const wallsMoved = moved(asBuilt.walls, internals.walls);
  const boxesMoved = moved(asBuilt.boxes, internals.boxes);
  if (wallsMoved > 0 || boxesMoved > 0) {
    findings.push({ what: `re-registering ${bridgeWalls.length} bridge wall(s) and ${bridgeBoxes.length} box(es) in another order moved ${wallsMoved} wall(s) and ${boxesMoved} box(es) in the collider lists (#864)`, depth: 0 });
  }
  for (const before of again) {
    const sim = run(before.gap, before.sx, before.sy, before.sz, before.hop);
    const feet = feetOf(sim);
    if (sim.position.x === before.x && feet === before.feet && sim.position.z === before.z) continue;
    findings.push({
      what:
        `${before.how} ended at (${before.x.toFixed(3)}, ${before.feet.toFixed(3)}, ${before.z.toFixed(3)}) in build order, and at ` +
        `(${sim.position.x.toFixed(3)}, ${feet.toFixed(3)}, ${sim.position.z.toFixed(3)}) with the same bridge stone registered in another order (#864)`,
      depth: 0,
    });
  }
  // Every place she came to rest: out of it, by a sprint or a sprint and jump.
  for (const { at, how } of ends.values()) {
    let furthest = 0;
    for (const jump of [false, true]) {
      for (let k = 0; k < 8 && furthest < GETS_OUT; k += 1) {
        const a = (k / 8) * Math.PI * 2;
        const sim = make(at.x, at.y, at.z);
        if (jump) {
          sim.verticalVelocity = JUMP_SPEED;
          sim.airborne = true;
        }
        for (let t = 0; t < (jump ? 1 : 0.5); t += dt) sim.step(dt, Math.cos(a), Math.sin(a), true);
        furthest = Math.max(furthest, Math.hypot(sim.position.x - at.x, sim.position.z - at.z));
      }
    }
    if (furthest < GETS_OUT) {
      findings.push({ what: `${how} left her where no sprint or jump in eight directions takes her ${GETS_OUT} m (the furthest, ${furthest.toFixed(3)} m), at /spawn?pos=${at.x.toFixed(2)},${at.y.toFixed(2)},${at.z.toFixed(2)}`, depth: 0 });
    }
  }
  return { gaps: gaps.length, reachableGaps, runs, ends: ends.size, reordered: again.length, findings, elapsedMs: performance.now() - started };
}

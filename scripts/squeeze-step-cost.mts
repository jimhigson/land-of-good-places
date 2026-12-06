/**
 * **What one step of hers costs, over the squeeze census** — the instrument
 * behind PR #854's frame-cost numbers and the in-trap hitch issue.
 *
 *   LGP_SEED=3 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/squeeze-step-cost.mts
 *
 * Runs the squeeze census on one seed (`measureSqueezes`, the same as
 * `test/procgen/squeeze.test.ts`: every hop, at every phase, into every gap
 * the census finds) with every `SimPlayer.step` timed in CPU time
 * (`process.cpuUsage`) and wall time. The census is adversarial: real play
 * reaches its costliest steps only inside traps.
 *
 * Prints the CPU per step (p99, p99.9, p99.99, max and where), how many
 * steps went over 2 ms and over the 8.3 ms frame budget (120 fps), and one
 * `SLOW` line per step over budget: where she was, in the air or not, and how
 * many frames into its run. Then a **trajectory hash** — sha256 over every
 * step's position and airborne flag — which an exact speed-up must leave
 * unchanged: compare it before and after a change, seed by seed.
 *
 * `COUNT=1` also counts the collision methods each slow step called.
 */
import './headless-canvas.mjs';
import { createHash } from 'node:crypto';
import { buildHeadlessPark } from './park-harness.mts';
import { SimPlayer, playerHopProbe, JUMP_SPEED } from './playerSim.mts';
import { bodyDepth } from '../src/world/standing.ts';
import { PLAYER_RADIUS } from '../src/core/constants.ts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { SPACE_GARDEN, spaceAt } from '../src/world/spaces.ts';
import { NavGrid } from '../src/world/NavGrid.ts';
import { JUMP_APEX_HEIGHT } from '../src/entities/Player.ts';
import { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } from '../src/world/entrance/layout.ts';
import { measureSqueezes } from '../test/procgen/squeezeCensus.ts';

/** The frame budget at 120 fps, ms. */
const BUDGET_MS = 1000 / 120;

const park = buildHeadlessPark();
const { world, sample } = park;
const counts = new Map<string, number>();
if (process.env['COUNT']) {
  const proto = Object.getPrototypeOf(world.collision) as Record<string, unknown>;
  for (const name of ['gatherNear', 'deepestSolidOverlap', 'nearestClear', 'resolve', 'resolveMovement', 'stepTopAt', 'highestTopAt']) {
    const f = proto[name];
    if (typeof f !== 'function') continue;
    proto[name] = function (this: unknown, ...a: unknown[]) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
      return (f as (...b: unknown[]) => unknown).apply(this, a);
    };
  }
}
const hash = createHash('sha256');
const hashed = new Float64Array(4);
const walls: number[] = [];
const cpus: number[] = [];
let worst = { ms: 0, at: '' };
const slow: string[] = [];
const runs = new WeakMap<object, { x: number; z: number; frames: number }>();
const original = SimPlayer.prototype.step;
SimPlayer.prototype.step = function (this: SimPlayer, ...args: Parameters<typeof original>) {
  const x = this.position.x;
  const z = this.position.z;
  let run = runs.get(this);
  if (!run) {
    run = { x, z, frames: 0 };
    runs.set(this, run);
  }
  run.frames += 1;
  counts.clear();
  const c0 = process.cpuUsage();
  const t0 = performance.now();
  const result = original.apply(this, args);
  const wall = performance.now() - t0;
  const c1 = process.cpuUsage(c0);
  const cpu = (c1.user + c1.system) / 1000;
  hashed[0] = this.position.x;
  hashed[1] = this.position.y;
  hashed[2] = this.position.z;
  hashed[3] = this.airborne ? 1 : 0;
  hash.update(hashed);
  walls.push(wall);
  cpus.push(cpu);
  if (cpu > worst.ms) worst = { ms: cpu, at: `(${x.toFixed(2)}, ${z.toFixed(2)})` };
  if (cpu > BUDGET_MS) {
    const called = counts.size ? ` [${[...counts].map(([k, v]) => `${k} ${v}`).join(', ')}]` : '';
    slow.push(`${cpu.toFixed(1)} ms at (${x.toFixed(2)}, ${this.position.y.toFixed(2)}, ${z.toFixed(2)}) ${this.airborne ? 'in the air' : 'on the ground'}, frame ${run.frames} of the run from (${run.x.toFixed(2)}, ${run.z.toFixed(2)})${called}`);
  }
  return result;
};
const navGrid = new NavGrid(world.collision, PLAYER_RADIUS, JUMP_APEX_HEIGHT, undefined, (x, z) => world.train.bridges.some((b) => b.covers(x, z)));
const reach = navGrid.floodFrom(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z, sample(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z, 0), sample);
if (!reach) throw new Error('squeeze-step-cost: no reach from the entrance');
const census = measureSqueezes(world, sample, reach, {
  SimPlayer,
  playerHopProbe,
  JUMP_SPEED,
  bodyDepth,
  inGarden: (x, z) => spaceAt(x, z) === SPACE_GARDEN,
  radius: PLAYER_RADIUS,
  height: KID_HEIGHT,
});
const quantile = (values: number[], f: number): string => {
  const sorted = [...values].sort((p, q) => p - q);
  return (sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * f))] ?? Number.NaN).toFixed(3);
};
const over = (values: number[], ms: number): number => values.filter((t) => t > ms).length;
console.log(`seed ${process.env['LGP_SEED'] ?? '(default)'}: ${census.findings.length} census findings over ${cpus.length} steps of hers`);
console.log(`  cpu per step: p99 ${quantile(cpus, 0.99)} p99.9 ${quantile(cpus, 0.999)} p99.99 ${quantile(cpus, 0.9999)} max ${worst.ms.toFixed(3)} ms at ${worst.at}; over 2 ms: ${over(cpus, 2)}, over ${BUDGET_MS.toFixed(1)} ms: ${over(cpus, BUDGET_MS)}; total ${(cpus.reduce((p, q) => p + q, 0) / 1000).toFixed(1)} s`);
console.log(`  wall per step: p99 ${quantile(walls, 0.99)} p99.99 ${quantile(walls, 0.9999)} ms; over ${BUDGET_MS.toFixed(1)} ms: ${over(walls, BUDGET_MS)}`);
for (const line of slow.slice(0, 80)) console.log(`  SLOW ${line}`);
if (slow.length > 80) console.log(`  ... and ${slow.length - 80} more`);
console.log(`  trajectory hash ${hash.digest('hex').slice(0, 16)}`);

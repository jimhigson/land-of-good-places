/**
 * **The census's costliest step of hers, caught and replayed** — the
 * instrument behind the in-trap hitch issue raised from PR #854. Shows what
 * the step spends its time on.
 *
 *   LGP_SEED=10 PROFILE=/tmp/step.cpuprofile node --no-warnings \
 *     --import ./scripts/ts-extension-resolver-register.mjs scripts/squeeze-step-replay.mts
 *
 * Runs the squeeze census on one seed (as `scripts/squeeze-step-cost.mts`).
 * It keeps the `SimPlayer`'s state from just before the step that cost the
 * most CPU time. Then, on a fresh `SimPlayer`, it restores that state and
 * replays that one step `REPS` times (default 200). Each replay is timed. It
 * prints the median and the least, and where the step leaves her: the replay
 * has to end where the census's step did, or it is not the same step.
 *
 * With `PROFILE=<path>` the replays run under the inspector's sampling
 * profiler (100 µs), and the profile is written there. Any `.cpuprofile`
 * reader will do (Chrome DevTools' Performance panel opens it).
 */
import './headless-canvas.mjs';
import { writeFileSync } from 'node:fs';
import { Session } from 'node:inspector/promises';
import { Vector3 } from 'three';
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

const park = buildHeadlessPark();
const { world, sample } = park;
type Snapshot = Record<string, unknown>;
const copyOf = (v: unknown): unknown => (v instanceof Vector3 ? v.clone() : Array.isArray(v) && v.every((e) => typeof e === 'number') ? [...v] : v);
const snapshot = (sim: object): Snapshot => {
  const s: Snapshot = {};
  for (const [k, v] of Object.entries(sim)) s[k] = copyOf(v);
  return s;
};
const restore = (sim: object, s: Snapshot): void => {
  for (const [k, v] of Object.entries(s)) (sim as Snapshot)[k] = copyOf(v);
};
const original = SimPlayer.prototype.step;
let worst: { cpu: number; before: Snapshot; args: Parameters<typeof original>; after: Vector3 } | null = null;
SimPlayer.prototype.step = function (this: SimPlayer, ...args: Parameters<typeof original>) {
  const before = snapshot(this);
  const c0 = process.cpuUsage();
  const result = original.apply(this, args);
  const c1 = process.cpuUsage(c0);
  const cpu = (c1.user + c1.system) / 1000;
  if (!worst || cpu > worst.cpu) worst = { cpu, before, args, after: this.position.clone() };
  return result;
};
const navGrid = new NavGrid(world.collision, PLAYER_RADIUS, JUMP_APEX_HEIGHT, undefined, (x, z) => world.train.bridges.some((b) => b.covers(x, z)));
const reach = navGrid.floodFrom(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z, sample(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z, 0), sample);
if (!reach) throw new Error('squeeze-step-replay: no reach from the entrance');
measureSqueezes(world, sample, reach, {
  SimPlayer,
  playerHopProbe,
  JUMP_SPEED,
  bodyDepth,
  inGarden: (x, z) => spaceAt(x, z) === SPACE_GARDEN,
  radius: PLAYER_RADIUS,
  height: KID_HEIGHT,
});
SimPlayer.prototype.step = original;
if (!worst) throw new Error('squeeze-step-replay: the census took no steps');
const caught: { cpu: number; before: Snapshot; args: Parameters<typeof original>; after: Vector3 } = worst;
const from = caught.before['position'] as Vector3;
console.log(`seed ${process.env['LGP_SEED'] ?? '(default)'}: costliest step ${caught.cpu.toFixed(2)} ms CPU, from (${from.x.toFixed(3)}, ${from.y.toFixed(3)}, ${from.z.toFixed(3)}) ${caught.before['airborne'] ? 'in the air' : 'on the ground'} to (${caught.after.x.toFixed(3)}, ${caught.after.y.toFixed(3)}, ${caught.after.z.toFixed(3)}); step(${caught.args.map((a) => JSON.stringify(a)).join(', ')})`);

const sim = new SimPlayer(world.collision, { ground: sample, hopProbe: playerHopProbe(world.collision) });
const once = (): number => {
  restore(sim, caught.before);
  const c0 = process.cpuUsage();
  original.apply(sim, caught.args);
  const c1 = process.cpuUsage(c0);
  return (c1.user + c1.system) / 1000;
};
for (let i = 0; i < 20; i += 1) once();
const p = sim.position;
const same = p.distanceTo(caught.after) < 1e-9;
const reps = Number(process.env['REPS'] ?? 200);
let session: Session | null = null;
if (process.env['PROFILE']) {
  session = new Session();
  session.connect();
  await session.post('Profiler.enable');
  await session.post('Profiler.setSamplingInterval', { interval: 100 });
  await session.post('Profiler.start');
}
const times: number[] = [];
for (let i = 0; i < reps; i += 1) times.push(once());
if (session && process.env['PROFILE']) {
  const { profile } = await session.post('Profiler.stop');
  writeFileSync(process.env['PROFILE'], JSON.stringify(profile));
  console.log(`  profile of ${reps} replays written to ${process.env['PROFILE']}`);
}
times.sort((a, b) => a - b);
console.log(`  replayed ${reps}: median ${(times[reps >> 1] ?? Number.NaN).toFixed(2)} ms, least ${(times[0] ?? Number.NaN).toFixed(2)} ms; ends at (${p.x.toFixed(3)}, ${p.y.toFixed(3)}, ${p.z.toFixed(3)}) — ${same ? 'where the census step ended' : 'NOT where the census step ended: the snapshot missed some state, so this is not the same step'}`);

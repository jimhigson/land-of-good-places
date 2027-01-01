/**
 * **The paths are rounded, and feet stand on what is drawn** (`src/world/pathCamber.ts`).
 *
 * On the built park, off the drawn paving's own triangles and the physics:
 *
 * - along every open path the middle stands 8-12 cm over the edges;
 * - feet are never over the drawn paving, and on open paths they are on it to a
 *   centimetre (to a door, a bridge and the railway they ease down to the sill,
 *   never further under than on the lawn);
 * - nothing of the round is left at an outside edge, where it would be a step
 *   with the lawn showing under it;
 * - a child walking straight over paths goes up and down no steeper than they
 *   are drawn, at her walking speed, and never leaves the ground.
 *
 * `--mutate=flat` lays the paving flat, `=lawn` leaves feet on the lawn and
 * `=step` lifts what feet meet by 6 cm: each goes red.
 *
 * Run: `pnpm run check:path-camber`
 */
import './headless-canvas.mjs';
import { Mesh, Object3D, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { terrainHeight } from '../src/world/terrain.ts';
import { kerbAt } from '../src/world/kerbStones.ts';
import { pathCentreline, PATH_GRAPH, type DrawnPaths } from '../src/world/pathGraph.ts';
import { PATH_SURFACE_LIFT } from '../src/core/constants.ts';
import { groundUnder } from '../src/world/building/ground.ts';
import { bridgePavingHeightAt } from '../src/world/train/bridges.ts';
import { NPC_WALK_SPEED, NpcCharacter } from '../src/entities/npc/NpcCharacter.ts';
import type { CharacterDriver, CharacterIntent, DriverContext } from '../src/entities/npc/driver.ts';
import type { NpcAvatar } from '../src/entities/npc/npcAvatar.ts';
import { worldTriangles } from './lib/groundGap.mts';

const MUTATION = process.argv.find((a) => a.startsWith('--mutate='))?.slice('--mutate='.length) ?? '';
const { world } = quietly(() => buildHeadlessPark());
const { physics } = world;
world.npcs.dispose();
physics.flush();

let surface: Mesh | null = null;
world.garden.group.traverse((object) => {
  if (object instanceof Mesh && object.name === 'path-surface') surface = object;
});
if (!surface) throw new Error('no drawn paving: this measures nothing');
const at = (surface as Mesh).geometry.getAttribute('position');
if (MUTATION === 'flat') {
  for (let i = 0; i < at.count; i += 1) at.setY(i, terrainHeight(at.getX(i), at.getZ(i)) + PATH_SURFACE_LIFT);
}
const triangles = worldTriangles(surface);
const CELL = 2;
const cells = new Map<string, number[]>();
for (let t = 0; t < triangles.length; t += 9) {
  const xs = [triangles[t]!, triangles[t + 3]!, triangles[t + 6]!];
  const zs = [triangles[t + 2]!, triangles[t + 5]!, triangles[t + 8]!];
  for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i += 1) {
    for (let j = Math.floor(Math.min(...zs) / CELL); j <= Math.floor(Math.max(...zs) / CELL); j += 1) {
      const key = `${i},${j}`;
      const list = cells.get(key);
      if (list) list.push(t);
      else cells.set(key, [t]);
    }
  }
}
/** The highest drawn paving at a point, or null off it. */
function drawnAt(x: number, z: number): number | null {
  let best: number | null = null;
  for (const t of cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = triangles.subarray(t, t + 9) as unknown as number[];
    const twice = (bx! - ax!) * (cz! - az!) - (cx! - ax!) * (bz! - az!);
    if (Math.abs(twice) < 1e-9) continue;
    const u = ((x - ax!) * (cz! - az!) - (cx! - ax!) * (z - az!)) / twice;
    const v = ((bx! - ax!) * (z - az!) - (x - ax!) * (bz! - az!)) / twice;
    if (u < -1e-4 || v < -1e-4 || u + v > 1 + 1e-4) continue;
    const y = ay! + (by! - ay!) * u + (cy! - ay!) * v;
    if (best === null || y > best) best = y;
  }
  return best;
}
const onBridge = (x: number, z: number): boolean => bridgePavingHeightAt(world.train.bridges, x, z) !== null;
const feetAt = (x: number, z: number): number =>
  MUTATION === 'lawn' ? terrainHeight(x, z) : groundUnder(physics, x, z, terrainHeight(x, z) + 0.5) + (MUTATION === 'step' ? 0.06 : 0);
/** Is there something else to stand on within a stride — a ramp, a platform, a booth's floor? */
const builtOn = (x: number, z: number): boolean =>
  [[0, 0], [0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]].some(([dx, dz]) => {
    const hit = physics.groundBelow(x + dx!, terrainHeight(x, z) + 0.6, z + dz!, 3);
    return !hit || physics.infoOf(hit.collider)?.what !== 'ground';
  });

/** Every tenth of a metre within 0.2 m of a kerb. */
const kerbs = new Set<string>();
for (const run of (world.garden as unknown as { paths: DrawnPaths }).paths.runs) for (let s = 0; s < run.long; s += 0.05) {
  const { x, z } = kerbAt(run, s);
  for (let i = -2; i <= 2; i += 1) for (let j = -2; j <= 2; j += 1) if (i * i + j * j <= 5) kerbs.add(`${Math.round(x / 0.1) + i},${Math.round(z / 0.1) + j}`);
}

const problems: string[] = [];
const samples = pathCentreline();
const place = (x: number, z: number): string => `(${x.toFixed(1)}, ${z.toFixed(1)})`;

// The middle of every open path, and feet all across it.
const crowns: number[] = [];
let judged = 0;
let onIt = 0;
let offIt = 0;
let over = { by: -Infinity, at: '' };
let under = { by: -Infinity, at: '' };
for (let i = 1; i + 1 < samples.length; i += 4) {
  const [a, s, b] = [samples[i - 1]!, samples[i]!, samples[i + 1]!];
  if (a.run !== b.run || onBridge(s.x, s.z)) continue;
  const long = Math.hypot(b.x - a.x, b.z - a.z);
  if (long < 1e-6) continue;
  const [ox, oz] = [-(b.z - a.z) / long, (b.x - a.x) / long];
  const open = PATH_GRAPH.nodes.every((n) => Math.hypot(n.x - s.x, n.z - s.z) > 6) && ![0, 1, 2, 3, 4, 5, 6, 7].some((k) => onBridge(s.x + 6 * Math.cos(k * Math.PI / 4), s.z + 6 * Math.sin(k * Math.PI / 4)));
  if (open) {
    // A little off the cross-section it is drawn from, as well as off the middle.
    const [mx, mz] = [s.x + ox * 0.02 - oz * 0.05, s.z + oz * 0.02 + ox * 0.05];
    const drawn = drawnAt(mx, mz);
    if (drawn === null) problems.push(`no paving is drawn down the middle of a path at ${place(s.x, s.z)}`);
    else crowns.push(drawn - terrainHeight(mx, mz) - PATH_SURFACE_LIFT);
  }
  // Off the middle by a little: a ray straight down a triangle's side can miss it.
  for (let share = -0.89; share <= 0.92; share += 0.3) {
    const [x, z] = [s.x + ox * s.halfWidth * share, s.z + oz * s.halfWidth * share];
    const drawn = drawnAt(x, z);
    if (drawn === null || onBridge(x, z)) continue;
    // Something else to stand on there — a ramp's foot, a step — is not the path.
    if (builtOn(x, z)) continue;
    // Nor is the way up on to its kerb (`check:kerb-stones`).
    if (kerbs.has(`${Math.round(x / 0.1)},${Math.round(z / 0.1)}`)) continue;
    const feet = feetAt(x, z);
    judged += 1;
    if (Math.abs(feet - drawn) <= 0.01) onIt += 1;
    else if (open) offIt += 1;
    if (process.env['WHERE'] && Math.abs(feet - drawn) > 0.01) console.log(place(x, z), share.toFixed(1), ((feet - drawn) * 100).toFixed(1));
    if (feet - drawn > over.by) over = { by: feet - drawn, at: place(x, z) };
    if (drawn - feet > under.by) under = { by: drawn - feet, at: place(x, z) };
  }
}
crowns.sort((a, b) => a - b);
const middle = crowns[Math.floor(crowns.length / 2)]!;
console.log(`the middle stands ${(middle * 100).toFixed(1)} cm over the edges (the half-way one of ${crowns.length}; ${(crowns[0]! * 100).toFixed(1)}-${(crowns.at(-1)! * 100).toFixed(1)})`);
console.log(`feet on the paving to a centimetre at ${onIt} of ${judged} places, ${offIt} of the rest on open paths; ${(over.by * 100).toFixed(1)} cm over it at most ${over.at}, ${(under.by * 100).toFixed(1)} cm under ${under.at}`);
if (crowns.length < 100 || judged < 1000) problems.push(`only ${crowns.length} middles and ${judged} places judged`);
if (!(middle >= 0.08 && middle <= 0.12)) problems.push(`the middle of a path stands ${(middle * 100).toFixed(1)} cm over its edges, not 8-12`);
if (over.by > 0.01) problems.push(`feet hover ${(over.by * 100).toFixed(1)} cm over the paving at ${over.at}`);
if (under.by > PATH_SURFACE_LIFT + 0.01) problems.push(`feet are ${(under.by * 100).toFixed(1)} cm under the paving at ${under.at}`);
if (offIt > judged * 0.01 || onIt < judged * 0.8) problems.push(`feet are on the paving at only ${onIt} of ${judged} places, and off it at ${offIt} on open paths`);

// Outside edges: a triangle's side with no paving a hand's breadth past it.
const sides = new Map<string, number>();
const index = (surface as Mesh).geometry.index!.array;
const spot = (i: number): string => `${at.getX(i).toFixed(3)},${at.getZ(i).toFixed(3)}`;
for (let t = 0; t < index.length; t += 3) for (const [p, q] of [[0, 1], [1, 2], [2, 0]] as const) {
  const [one, other] = [spot(index[t + p]!), spot(index[t + q]!)];
  const key = one < other ? `${one}|${other}` : `${other}|${one}`;
  sides.set(key, (sides.get(key) ?? 0) + 1);
}
let outside = 0;
let worst = { by: 0, at: '' };
for (const [key, times] of sides) {
  if (times !== 1) continue;
  const [[ax, az], [bx, bz]] = key.split('|').map((end) => end.split(',').map(Number)) as [[number, number], [number, number]];
  const long = Math.hypot(bx - ax, bz - az);
  if (long < 0.05) continue;
  const [mx, mz, nx, nz] = [(ax + bx) / 2, (az + bz) / 2, -(bz - az) / long, (bx - ax) / long];
  const [left, right] = [drawnAt(mx + nx * 0.03, mz + nz * 0.03), drawnAt(mx - nx * 0.03, mz - nz * 0.03)];
  if ((left === null) === (right === null) || onBridge(mx, mz)) continue;
  outside += 1;
  const by = (drawnAt(mx + nx * (left === null ? -0.004 : 0.004), mz + nz * (left === null ? -0.004 : 0.004)) ?? 0) - terrainHeight(mx, mz) - PATH_SURFACE_LIFT;
  if (by > worst.by) worst = { by, at: place(mx, mz) };
}
console.log(`${outside} outside edges; the most round left at one is ${(worst.by * 1000).toFixed(0)} mm ${worst.at}`);
if (outside < 300) problems.push(`only ${outside} outside edges found`);
if (worst.by > 0.025) problems.push(`the paving's outside edge stands ${(worst.by * 1000).toFixed(0)} mm too high at ${worst.at}`);

// A child straight across, at a dozen places with room.
class Ahead implements CharacterDriver {
  readonly name = 'path-camber';
  x = 0;
  z = 0;
  update(_context: DriverContext, intent: CharacterIntent): void {
    intent.moveX = this.x;
    intent.moveZ = this.z;
  }
}
const part = (): Object3D => new Object3D();
const avatar = (): NpcAvatar => ({
  rig: { root: part(), body: part(), head: part(), leftArm: part(), rightArm: part(), leftLeg: part(), rightLeg: part() },
  headBaseY: 1,
  height: 1.3,
  setExpression: () => {},
});
const DT = 1 / 60;
const nobody = new Vector3(1e5, 0, 1e5);
let walks = 0;
let step = 0;
let slowest = Infinity;
let highest = 0;
let sunk = 0;
for (let i = 20; i + 1 < samples.length && walks < 12; i += Math.floor(samples.length / 60)) {
  const [a, s, b] = [samples[i - 1]!, samples[i]!, samples[i + 1]!];
  const long = Math.hypot(b.x - a.x, b.z - a.z);
  if (a.run !== b.run || long < 1e-6) continue;
  const [ox, oz] = [-(b.z - a.z) / long, (b.x - a.x) / long];
  const reach = s.halfWidth + 1.2;
  let clear = true;
  for (let m = -reach - 1; m <= reach + 1 && clear; m += 0.5) clear = physics.groundClear(s.x + ox * m, s.z + oz * m, 0.5, 1.4);
  if (!clear) continue;
  walks += 1;
  const driver = new Ahead();
  const npc = new NpcCharacter(avatar(), driver, physics, s.x - ox * reach, s.z - oz * reach, 0, 'path-camber');
  let elapsed = 0;
  const tick = (): void => {
    npc.update(DT, (elapsed += DT), nobody, false);
    physics.step(DT);
  };
  for (let f = 0; f < 30; f += 1) tick();
  [driver.x, driver.z] = [ox, oz];
  for (let f = 0; f < 20; f += 1) tick();
  const height = (): number => npc.position.y - terrainHeight(npc.position.x, npc.position.z); // flat-ok: judged against the drawn paving in the same plan column
  for (let f = 0; f < ((2 * reach - 1.5) / NPC_WALK_SPEED) * 60; f += 1) {
    const [x, z, was] = [npc.position.x, npc.position.z, height()];
    tick();
    const moved = Math.hypot(npc.position.x - x, npc.position.z - z);
    slowest = Math.min(slowest, moved / DT);
    step = Math.max(step, Math.abs(height() - was));
    highest = Math.max(highest, height());
  }
  // Put down in the middle at the lawn's height, as the crowd is: she stands on the paving, not in it.
  [driver.x, driver.z] = [0, 0];
  npc.setDown(s.x, terrainHeight(s.x, s.z), s.z);
  for (let f = 0; f < 30; f += 1) tick();
  sunk = Math.max(sunk, Math.abs(height() - ((drawnAt(npc.position.x, npc.position.z) ?? Infinity) - terrainHeight(npc.position.x, npc.position.z))));
  npc.dispose();
}
console.log(`${walks} walks over: up to ${(highest * 100).toFixed(1)} cm, ${(step * 100).toFixed(1)} cm up or down in a frame at most, ${slowest.toFixed(2)} m/s at the slowest of ${NPC_WALK_SPEED}`);
console.log(`put down on a path she is within ${(sunk * 100).toFixed(1)} cm of the paving`);
if (sunk > 0.03) problems.push(`put down on a path she is ${(sunk * 100).toFixed(1)} cm off the paving`);
if (walks < 5) problems.push(`only ${walks} places to walk over a path`);
// Up over a kerb 13.5 cm high as well, on a bank.
if (step > 0.035) problems.push(`walking over a path she goes up or down ${(step * 100).toFixed(1)} cm in one frame: a step`);
if (slowest < NPC_WALK_SPEED * 0.8) problems.push(`walking over a path she is held back to ${slowest.toFixed(2)} m/s`);

for (const problem of problems) console.error(`check:path-camber: ${problem}`);
if (problems.length === 0) console.log('check:path-camber: OK');
process.exit(problems.length === 0 ? 0 : 1);

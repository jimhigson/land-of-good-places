/**
 * **Lab (#891): what a route lattice built from the physics world costs**, on
 * the real seed-5 park, against the lattice `playerNavGrid` lays today from
 * `CollisionWorld`'s stamps and the walk sampler.
 *
 * The physics build asks, per 0.5 m cell inside the park: the floors under it
 * (rays down, every face facing up no steeper than she climbs), and at each,
 * whether her body rests there touching nothing but people
 * (`Physics.restsAt`). A **tile pre-pass** skips most of that: a 4 m tile
 * whose box, from the ground up to her height over its highest point, meets
 * no collider but the ground's is open lawn — each cell there is one ray.
 *
 * Movers (trains, rides) are not asked about: a lattice is laid once and
 * read for minutes, so a train's pose at build time is wrong a second later.
 * Bodies meet movers when they walk; routes go where the park stands still.
 *
 * Prints: build times (old; physics per cell; physics with the pre-pass), and
 * how the free cells of the two lattices agree.
 */
import '../headless-canvas.mjs';
import { Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { playerNavGrid } from '../../src/world/playerLattice.ts';
import { PLAYER_RADIUS, BUILDING_STEP_UP } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { DEFAULT_RULES } from '../../src/physics/CharacterBody.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import { PARK_BOUNDARY } from '../../src/world/boundary.ts';
import { upFor } from '../../src/world/up.ts';

const park = quietly(() => buildHeadlessPark());
const { world } = park;
world.npcs.dispose();
const physics = world.physics;
physics.flush();
const raw = physics as unknown as { world: any; R: any };
const R = raw.R;
const her = { radius: PLAYER_RADIUS, height: KID_HEIGHT };
const CELL = 0.5;
const TILE = 8; // cells a tile side: 4 m

// ------------------------------------------------------------------ old
const sample = (x: number, z: number, y: number): number => world.building.surfaces.sample(x, z, y);
let oldMs = Infinity;
let old = playerNavGrid(world);
for (let round = 0; round < 3; round += 1) {
  old = playerNavGrid(world);
  const t = performance.now();
  old.layNow(sample);
  oldMs = Math.min(oldMs, performance.now() - t);
}

// ------------------------------------------------------------------ physics
const { minX, maxX, minZ, maxZ } = PARK_BOUNDARY.extent;
const nx = Math.ceil((maxX - minX) / CELL);
const nz = Math.ceil((maxZ - minZ) / CELL);
let ground: unknown = null;
raw.world.forEachCollider((c: unknown) => {
  if (physics.infoOf(c as never)?.what === 'ground') ground = c;
});
const steepestCos = Math.cos((DEFAULT_RULES.maxClimbDeg * Math.PI) / 180);
const up = new Vector3();
const ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
const TOP = 30;

/** Every floor under (x, z) she could stand on: heights, top first. */
function floorsAt(x: number, z: number, out: number[]): void {
  out.length = 0;
  let y = terrainHeight(x, z) + TOP;
  const bottom = terrainHeight(x, z) - 2;
  for (let guard = 0; guard < 8 && y > bottom; guard += 1) {
    upFor(x, y, z, up);
    ray.origin = { x, y, z };
    ray.dir = { x: -up.x, y: -up.y, z: -up.z };
    const hit = raw.world.castRayAndGetNormal(ray, y - bottom, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined);
    if (!hit) return;
    const hy = y - up.y * hit.timeOfImpact;
    const n = hit.normal;
    if (n.x * up.x + n.y * up.y + n.z * up.z >= steepestCos) out.push(hy);
    y = hy - 0.05;
  }
}

function physicsBuild(prePass: boolean): { ms: number; free: Uint8Array; nodes: number } {
  const free = new Uint8Array(nx * nz);
  const floors: number[] = [];
  let nodes = 0;
  const t = performance.now();
  const turn = { x: 0, y: 0, z: 0, w: 1 };
  for (let tz = 0; tz < nz; tz += TILE) {
    for (let tx = 0; tx < nx; tx += TILE) {
      let open = false;
      if (prePass) {
        // The tile's box from under its lowest ground to her height over its highest.
        let lo = Infinity;
        let hi = -Infinity;
        for (const [cx, cz] of [[0, 0], [TILE, 0], [0, TILE], [TILE, TILE], [TILE / 2, TILE / 2]] as const) {
          const h = terrainHeight(minX + (tx + cx) * CELL, minZ + (tz + cz) * CELL);
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
        const half = (TILE * CELL) / 2 + her.radius;
        const box = new R.Cuboid(half, (hi - lo + KID_HEIGHT + 1) / 2, half);
        let met = false;
        raw.world.intersectionsWithShape(
          { x: minX + (tx + TILE / 2) * CELL, y: (lo - 0.5 + hi + KID_HEIGHT + 0.5) / 2, z: minZ + (tz + TILE / 2) * CELL },
          turn,
          box,
          () => {
            met = true;
            return false;
          },
          R.QueryFilterFlags.EXCLUDE_SENSORS | R.QueryFilterFlags.EXCLUDE_KINEMATIC | R.QueryFilterFlags.EXCLUDE_DYNAMIC,
          undefined,
          ground,
        );
        open = !met;
      }
      for (let iz = tz; iz < Math.min(nz, tz + TILE); iz += 1) {
        for (let ix = tx; ix < Math.min(nx, tx + TILE); ix += 1) {
          const x = minX + (ix + 0.5) * CELL;
          const z = minZ + (iz + 0.5) * CELL;
          if (!PARK_BOUNDARY.contains(x, z)) continue;
          if (open) {
            const g = physics.groundBelow(x, terrainHeight(x, z) + 1, z, 3);
            if (g) {
              free[iz * nx + ix] = 1;
              nodes += 1;
            }
            continue;
          }
          floorsAt(x, z, floors);
          for (const fy of floors) {
            if (physics.restsAt(her, x, fy, z, BUILDING_STEP_UP / 4, DEFAULT_RULES.maxClimbDeg, { people: false })) {
              free[iz * nx + ix] = 1;
              nodes += 1;
            }
          }
        }
      }
    }
  }
  return { ms: performance.now() - t, free, nodes };
}

const plain = physicsBuild(false);
const tiled = physicsBuild(true);

// Agreement on the ground: old free (any level) vs physics free.
let both = 0;
let onlyOld = 0;
let onlyNew = 0;
let tiledDiffers = 0;
for (let iz = 0; iz < nz; iz += 1) {
  for (let ix = 0; ix < nx; ix += 1) {
    const x = minX + (ix + 0.5) * CELL;
    const z = minZ + (iz + 0.5) * CELL;
    if (!PARK_BOUNDARY.contains(x, z)) continue;
    const o = old.canStandAt(x, z, terrainHeight(x, z), sample);
    const n = plain.free[iz * nx + ix] === 1;
    if (tiled.free[iz * nx + ix] !== plain.free[iz * nx + ix]) tiledDiffers += 1;
    if (o && n) both += 1;
    else if (o) onlyOld += 1;
    else if (n) onlyNew += 1;
  }
}
console.log(`nav-lab — seed ${process.env.LGP_SEED ?? 'default'}, the park at ${CELL} m`);
console.log(`  today (playerNavGrid.layNow, CollisionWorld + walk sampler): ${oldMs.toFixed(0)} ms`);
console.log(`  physics, every cell: ${plain.ms.toFixed(0)} ms (${plain.nodes} nodes)`);
console.log(`  physics, 4 m tile pre-pass: ${tiled.ms.toFixed(0)} ms (${tiled.nodes} nodes; ${tiledDiffers} cells differ from every-cell)`);
console.log(`  free on the ground: both ${both}, only today ${onlyOld}, only physics ${onlyNew}`);

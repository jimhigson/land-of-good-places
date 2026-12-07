/**
 * SPIKE: seed 5's park in Node, and the same park as a Rapier world.
 */
import '../headless-canvas.mjs';
import './rapier-node.mts';
import RAPIER_COMPAT from '@dimforge/rapier3d-compat';
import { buildHeadlessPark, type HeadlessPark } from '../park-harness.mts';
import { KinematicWorld, type KinematicWorldOptions } from '../../src/physics/kinematicWorld.ts';
import { GARDEN_PLAY_BOUNDARY, circleBoundary, type ParkBoundary } from '../../src/world/boundary.ts';
import { HOTEL_ROOM_Z } from '../../src/world/spaces.ts';
import { CASTLE_FLOORS } from '../../src/world/building/floors.ts';
import { castleFloorBounds } from '../../src/world/building/floorBounds.ts';
import { HOTEL_ORIGIN_X, HOTEL_PLAY_RADIUS } from '../../src/core/constants.ts';
import { ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z, ARCADE_PLAY_RADIUS } from '../../src/world/arcade/layout.ts';
import { LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z, LIBRARY_PLAY_RADIUS } from '../../src/world/library/layout.ts';
import { REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z, REPTILE_HOUSE_PLAY_RADIUS } from '../../src/world/reptileHouse/layout.ts';
import type { Mesh } from 'three';

/**
 * The Rapier build: the plain compat one, or (`SPIKE_RAPIER=simd` or
 * `deterministic`) a sibling build of the same version, for comparison —
 * installed outside the repo, at `SPIKE_RAPIER_DIR`.
 */
const variant = process.env.SPIKE_RAPIER;
const RAPIER: typeof RAPIER_COMPAT = variant
  ? ((await import(`${process.env.SPIKE_RAPIER_DIR}/node_modules/@dimforge/rapier3d-${variant}-compat/dist/rapier.mjs`)) as { default: typeof RAPIER_COMPAT }).default
  : RAPIER_COMPAT;
if (variant) process.stderr.write(`rapier build: ${variant}\n`);
export { RAPIER };

export interface Setup {
  readonly park: HeadlessPark;
  readonly kw: KinematicWorld;
}

/**
 * The rooms' leashes — what `setPlayBounds` binds her to in each — so the
 * Rapier world holds her in a room the way the game does (as walls), and
 * today's engine can be handed the same leash.
 */
export const leash = new Map<string, ParkBoundary>();
for (const floor of CASTLE_FLOORS) leash.set(floor.space, castleFloorBounds(floor));
for (const [space, roomZ] of HOTEL_ROOM_Z) leash.set(space, circleBoundary(HOTEL_PLAY_RADIUS, HOTEL_ORIGIN_X, roomZ));
leash.set('arcade', circleBoundary(ARCADE_PLAY_RADIUS, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z));
leash.set('library', circleBoundary(LIBRARY_PLAY_RADIUS, LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z));
leash.set('reptileHouse', circleBoundary(REPTILE_HOUSE_PLAY_RADIUS, REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z));

export async function setup(options: KinematicWorldOptions = {}): Promise<Setup> {
  await RAPIER.init();
  const park = buildHeadlessPark();
  // The ground is the drawn terrain mesh (what she sees), unless asked otherwise.
  const terrain = park.scene.getObjectByName('terrain') as Mesh | undefined;
  const kw = new KinematicWorld(RAPIER, park.world.collision, park.world.building.surfaces, {
    boundary: GARDEN_PLAY_BOUNDARY,
    rooms: [...leash.values()],
    ...(terrain && process.env.SPIKE_GROUND !== 'heightfield' ? { groundMesh: terrain } : {}),
    ...options,
  });
  process.stderr.write(`park built in ${park.buildMs.toFixed(0)} ms; rapier world ${JSON.stringify(kw.stats)}\n`);
  return { park, kw };
}

export { rng } from './rng.mts';

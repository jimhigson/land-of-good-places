/**
 * SPIKE: seed 5's park in Node, and the same park as a Rapier world.
 */
import '../headless-canvas.mjs';
import './rapier-node.mts';
import RAPIER_COMPAT from '@dimforge/rapier3d-compat';
import { buildHeadlessPark, type HeadlessPark } from '../park-harness.mts';
import { KinematicWorld, type KinematicWorldOptions } from '../../src/physics/kinematicWorld.ts';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary.ts';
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

export async function setup(options: KinematicWorldOptions = {}): Promise<Setup> {
  await RAPIER.init();
  const park = buildHeadlessPark();
  // The ground is the drawn terrain mesh (what she sees), unless asked otherwise.
  const terrain = park.scene.getObjectByName('terrain') as Mesh | undefined;
  const kw = new KinematicWorld(RAPIER, park.world.collision, park.world.building.surfaces, {
    boundary: GARDEN_PLAY_BOUNDARY,
    ...(terrain && process.env.SPIKE_GROUND !== 'heightfield' ? { groundMesh: terrain } : {}),
    ...options,
  });
  process.stderr.write(`park built in ${park.buildMs.toFixed(0)} ms; rapier world ${JSON.stringify(kw.stats)}\n`);
  return { park, kw };
}

export { rng } from './rng.mts';

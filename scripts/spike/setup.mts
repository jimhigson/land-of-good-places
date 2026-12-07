/**
 * SPIKE: seed 5's park in Node, and the same park as a Rapier world.
 */
import '../headless-canvas.mjs';
import './rapier-node.mts';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildHeadlessPark, type HeadlessPark } from '../park-harness.mts';
import { KinematicWorld, type KinematicWorldOptions } from '../../src/physics/kinematicWorld.ts';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary.ts';

export { RAPIER };

export interface Setup {
  readonly park: HeadlessPark;
  readonly kw: KinematicWorld;
}

export async function setup(options: KinematicWorldOptions = {}): Promise<Setup> {
  await RAPIER.init();
  const park = buildHeadlessPark();
  const kw = new KinematicWorld(RAPIER, park.world.collision, park.world.building.surfaces, { boundary: GARDEN_PLAY_BOUNDARY, ...options });
  process.stderr.write(`park built in ${park.buildMs.toFixed(0)} ms; rapier world ${JSON.stringify(kw.stats)}\n`);
  return { park, kw };
}

/** A seeded uniform random number in [0, 1). */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

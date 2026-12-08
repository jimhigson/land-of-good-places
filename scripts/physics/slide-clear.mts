/**
 * **Nothing stands in the ginormous slide's chute** (#891), asked of the
 * physics world (`slide/chuteClear.ts`'s `solidsInChute`, the same function
 * the procgen invariant asks): anything solid in the trough's inside is
 * something a child sliding down hits. One park per run: `LGP_SEED=n`.
 * `--people` counts the crowd and the pets too, where they stand at build.
 *
 * `--control=pole` stands a pole in the middle of the chute: it must be found.
 */
import '../headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { solidsInChute, CHUTE_TOP_GRACE, CHUTE_MOUTH_GRACE } from '../../src/world/slide/chuteClear.ts';
import type { SlideRide } from '../../src/world/building/SlideRide.ts';

const CONTROL = process.argv.find((a) => a.startsWith('--control='))?.slice(10);
const seed = process.env['LGP_SEED'] ?? '(canonical)';

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
const slide = (park.world.building as unknown as { ginormousSlide: SlideRide }).ginormousSlide;

if (CONTROL === 'pole') {
  const p = slide.pointAt(0.5, new Vector3());
  physics.addStatic(physics.R.ColliderDesc.cylinder(3, 0.11).setTranslation(p.x, p.y, p.z), 'control pole');
  physics.stepWorld();
}

const found = solidsInChute(physics, slide, 0.25, process.argv.includes('--people'));
if (found.length === 0) console.log(`park ${seed}: the chute is clear, ${(slide.length - CHUTE_TOP_GRACE - CHUTE_MOUTH_GRACE).toFixed(0)} m of it`);
for (const { owner, what, from, to, at } of found) {
  console.log(`park ${seed}: IN THE CHUTE ${owner}: ${what}, from ${from.toFixed(1)} to ${to.toFixed(1)} m down, at (${at.x.toFixed(1)}, ${at.y.toFixed(1)}, ${at.z.toFixed(1)})`);
}
if (CONTROL === 'pole') {
  const caught = found.some((f) => f.what === 'control pole');
  console.log(caught ? 'control: the pole in the chute was found' : 'CONTROL FAILED: a pole in the chute was not found');
  process.exitCode = caught ? 0 : 1;
} else {
  process.exitCode = found.length === 0 ? 0 : 1;
}

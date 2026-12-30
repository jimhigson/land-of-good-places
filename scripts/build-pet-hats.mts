/**
 * **Builds the pets' hats in Sculta, checks them, and packs them.**
 *
 * ```
 * pnpm run sculpt:pet-hats
 * pnpm run sculpt:pet-hats --render hats.png   # and a Sculta studio render
 * ```
 *
 * `art/sculta/pet_hats.sculta` is the hats; `src/art/models/petClothesKit.ts`
 * reads them, a part `topHat_main` being the garment part `topHat.main`.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlbParts } from '../src/art/style/glb.ts';
import { triangleCount } from '../src/core/instancedLod.ts';
import { PET_GARMENTS } from '../src/art/models/petClothes.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

/** The one Sculta this project uses. */
const SCULTA = 'sculta-3d@0.4.7';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const glbPath = resolve(repo, 'src/art/assets/petHats.glb');
const renderAt = process.argv.indexOf('--render');
const renderPath = renderAt >= 0 ? process.argv[renderAt + 1] : undefined;

const args = ['dlx', SCULTA, 'eval', '--strict', '--scene', '--out', glbPath];
if (renderPath) args.push('--render', resolve(renderPath), '--view', 'iso', '--size', '900');
args.push(resolve(repo, 'art/sculta/pet_hats.sculta'));
const sculta = spawnSync('pnpm', args, { cwd: repo, stdio: 'inherit' });
if (sculta.status !== 0) {
  console.error(`\n✗ ${SCULTA} exited ${sculta.status}: the hats were not built.`);
  process.exit(1);
}

const parts = readGlbParts(new Uint8Array(readFileSync(glbPath)).buffer);
const wanted = PET_GARMENTS.filter((garment) => garment.slot === 'hat').flatMap(({ style }) => [`${style}_main`, `${style}_trim`]);
const failures = wanted.filter((name) => !parts.has(name)).map((name) => `there is no ${name}`);
if (parts.size !== wanted.length) failures.push(`the file holds ${[...parts.keys()].join(', ')}; the pets' hats are ${wanted.join(', ')}`);
for (const [name, part] of parts) {
  part.geometry.computeBoundingBox();
  const { min, max } = part.geometry.boundingBox!;
  console.log(`  ${name}: ${triangleCount(part.geometry)} triangles, up ${min.y.toFixed(3)}..${max.y.toFixed(3)}, out ${max.x.toFixed(3)}`); // flat-ok: the hats' own frame in the .glb, before one is put on a head
}
if (failures.length > 0) {
  console.error(`\n✗ build-pet-hats: not packed:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
holdToBudget(glbPath);

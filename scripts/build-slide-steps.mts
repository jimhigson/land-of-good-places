/**
 * **Builds the slide's steps in Sculta, checks them, and packs them.**
 *
 * ```
 * pnpm run sculpt:slide-steps
 * pnpm run sculpt:slide-steps --render steps.png
 * ```
 *
 * The sizes come from `src/world/slide/stepsSize.ts`; the shape is
 * `art/sculta/slide_steps.sculta`. What is checked is the `.glb` it wrote: the
 * parts the game asks for, and that a flight can be lengthened (no vertex of
 * the stringers or rails in the middle of their slope).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { base64ToArrayBuffer, readGlbParts } from '../src/art/style/glb.ts';
import * as size from '../src/world/slide/stepsSize.ts';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const SCULTA = 'sculta-3d@0.4.7';
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const glbPath = resolve(repo, 'src/art/assets/slideSteps.glb');

const constants = {
  HALF_W: size.STEPS_HALF_WIDTH,
  PLATFORM_L: size.STEPS_PLATFORM_LENGTH,
  PLATFORM_T: size.STEPS_PLATFORM_THICK,
  LIP: size.STEPS_PLATFORM_LIP,
  RAIL: size.STEPS_RAIL_HEIGHT,
  LOW: size.STEPS_LOW_RAIL_HEIGHT,
  STRINGER_D: size.STEPS_STRINGER_DEPTH,
  STRINGER_T: size.STEPS_STRINGER_THICK,
  TREAD_T: size.STEPS_TREAD_THICK,
  MODEL_RISE: size.STEPS_MODEL_RISE,
};
const header = Object.entries(constants).map(([name, value]) => `${name} = ${value}`).join('\n');

const renderAt = process.argv.indexOf('--render');
const args = ['dlx', SCULTA, 'eval', '--strict', '--scene', '--out', glbPath];
if (renderAt >= 0) args.push('--render', resolve(process.argv[renderAt + 1] ?? 'slide-steps.png'), '--view', 'iso', '--size', '900');
args.push('-');
const sculta = spawnSync('pnpm', args, {
  cwd: repo,
  input: `${header}\n${readFileSync(resolve(repo, 'art/sculta/slide_steps.sculta'), 'utf8')}`,
  encoding: 'utf8',
});
process.stdout.write(sculta.stdout);
process.stderr.write(sculta.stderr);
if (sculta.status !== 0) {
  console.error(`\n✗ ${SCULTA} exited ${sculta.status}: the steps were not built.`);
  process.exit(1);
}

const parts = readGlbParts(base64ToArrayBuffer(readFileSync(glbPath).toString('base64')));
const failures: string[] = [];
const names = [...parts.keys()].sort().join();
const wanted = ['baluster', 'platform', 'pole', 'pole_foot', 'rails', 'stringers', 'tread'].join();
if (names !== wanted) failures.push(`the .glb holds [${names}], the game asks for [${wanted}]`);
const middle = size.STEPS_PLATFORM_LENGTH + size.STEPS_MODEL_RISE / 2;
for (const name of ['stringers', 'rails']) {
  const position = parts.get(name)?.geometry.getAttribute('position');
  for (let i = 0; position && i < position.count; i += 1) {
    if (Math.abs(-position.getZ(i) - middle) < 0.3) {
      failures.push(`${name} has a vertex ${(-position.getZ(i)).toFixed(3)} m behind the front edge, in the ${middle} ± 0.3 m the game lengthens`);
      break;
    }
  }
}
if (failures.length > 0) {
  console.error(`\n✗ build-slide-steps: not packed:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}

packGlbAsset({
  glbPath,
  modulePath: resolve(repo, 'src/art/assets/slideStepsGlb.ts'),
  constantName: 'SLIDE_STEPS_GLB_BASE64',
  label: 'sculpt:slide-steps',
  budgetBytes: 60 * 1024,
  docLines: [
    'The steps up to the top of the ginormous slide, as kit pieces (Sculta).',
    '',
    '**Generated — do not edit.** `pnpm run sculpt:slide-steps` rebuilds it from',
    '`art/sculta/slide_steps.sculta` and `src/world/slide/stepsSize.ts`.',
  ],
});

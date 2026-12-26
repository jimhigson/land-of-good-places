/**
 * **Builds the baby snake in Sculta, checks it, and packs it.**
 *
 * ```
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/build-baby-snake.mts
 * node … scripts/build-baby-snake.mts --render snake.png   # and a Sculta studio render
 * ```
 *
 * The pattern is `build-santa-hat.mts`: run the pinned Sculta, measure the
 * `.glb` it wrote, and only then pack it into `src/art/assets/babySnakeGlb.ts`.
 * It takes no constants from the game: the game paints it and stands its head.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Box3, type BufferAttribute } from 'three';
import { base64ToArrayBuffer, readGlbParts } from '../src/art/style/glb.ts';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

/** The one Sculta this project uses. */
const SCULTA = 'sculta-3d@0.4.7';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scriptPath = resolve(repo, 'art/sculta/baby_snake.sculta');
const glbPath = resolve(repo, 'src/art/assets/babySnake.glb');
const modulePath = resolve(repo, 'src/art/assets/babySnakeGlb.ts');

const renderAt = process.argv.indexOf('--render');
const renderPath = renderAt >= 0 ? process.argv[renderAt + 1] : undefined;

const args = ['dlx', SCULTA, 'eval', '--strict', '--scene', '--out', glbPath];
if (renderPath) args.push('--render', resolve(renderPath), '--view', 'quad', '--size', '900');
args.push('-');
const sculta = spawnSync('pnpm', args, { cwd: repo, input: readFileSync(scriptPath, 'utf8'), encoding: 'utf8' });
process.stdout.write(sculta.stdout);
process.stderr.write(sculta.stderr);
if (sculta.status !== 0) {
  console.error(`\n✗ ${SCULTA} exited ${sculta.status}: the snake was not built.`);
  process.exit(1);
}

// Sculta's mesh is finer than a snake this size shows: 4 mm of it is a pixel and a half at her nose.
const simplify = spawnSync('pnpm', ['run', 'simplify:glb', glbPath, '0.004'], { cwd: repo, encoding: 'utf8' });
process.stdout.write(simplify.stdout);
if (simplify.status !== 0) {
  console.error(`\n✗ simplify:glb exited ${simplify.status}: ${simplify.stderr}`);
  process.exit(1);
}

// --- measure what was built, in the snake's own frame ------------------------

const parts = readGlbParts(base64ToArrayBuffer(readFileSync(glbPath).toString('base64')));
const failures: string[] = [];
const names = [...parts.keys()].sort().join();
if (names !== 'coil,coil_bands,neck,neck_bands') failures.push(`the .glb holds [${names}], the game asks for coil, coil_bands, neck and neck_bands`);
let triangles = 0;
const whole = new Box3();
for (const part of parts.values()) {
  const position = part.geometry.getAttribute('position') as BufferAttribute;
  whole.union(new Box3().setFromBufferAttribute(position).translate(part.position));
  triangles += (part.geometry.getIndex()?.count ?? position.count) / 3;
}
const { min, max } = whole;
console.log(`  the snake as built: x ${min.x.toFixed(3)}..${max.x.toFixed(3)}, up ${min.y.toFixed(3)}..${max.y.toFixed(3)}, ${triangles} triangles`); // flat-ok: the snake's own frame in the .glb, before it is stood anywhere
if (triangles > 2500) failures.push(`${triangles} triangles; a baby snake may have 2500`);
if (Math.max(-min.x, max.x) > 0.16) failures.push('the coil is wider than the hiding places it sits in');
if (min.y < -0.01 || min.y > 0.02) failures.push('the coil does not sit on the ground'); // flat-ok: the snake's own frame
if (failures.length > 0) {
  console.error(`\n✗ build-baby-snake: not packed:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}

packGlbAsset({
  glbPath,
  modulePath,
  constantName: 'BABY_SNAKE_GLB_Z85',
  label: 'build-baby-snake',
  budgetBytes: 110 * 1024,
  encoding: 'z85',
  docLines: [
    'The baby snake, as authored geometry: a coil, a neck, and their stripes.',
    '',
    '**Generated — do not edit.** `scripts/build-baby-snake.mts` rebuilds it from',
    '`babySnake.glb`, which it writes with Sculta from `art/sculta/baby_snake.sculta`.',
  ],
});

/**
 * **Writes `art/blend/glasses_fit.json`** — the kid's head, eyes and ears in
 * the glasses' frame, and the glasses' palettes — for the Blender build.
 *
 * ```
 * pnpm run export:glasses-fit
 * ```
 *
 * The first step of `pnpm run blend:glasses`. See `scripts/lib/glassesFit.mts`
 * for why the build reads a measured file rather than typed numbers;
 * `check:glasses-fit` fails if the file and the kid ever disagree.
 */
import '../scripts/headless-canvas.mjs';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GLASSES_FIT_FILE, glassesFitText, measureGlassesFit } from './lib/glassesFit.mts';

const fit = measureGlassesFit();
writeFileSync(GLASSES_FIT_FILE, glassesFitText(fit));
console.log(`export:glasses-fit: wrote ${fileURLToPath(GLASSES_FIT_FILE)}`);
console.log(`  skull centre ${fit.skull.centre.join(', ')}  radii ${fit.skull.radii.join(', ')}`);
console.log(`  eyes at ${fit.eyes.centres.map((c) => c.join(', ')).join('  |  ')}`);

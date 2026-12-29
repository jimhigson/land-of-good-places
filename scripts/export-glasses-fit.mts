/**
 * **Writes `art/sculta/glasses_constants.sculta`**: the kid's head, eyes and
 * ears in the glasses' frame, for the Sculta build.
 *
 * ```
 * pnpm run export:glasses-fit
 * ```
 *
 * The first step of `pnpm run sculpt:glasses`. See `scripts/lib/glassesFit.mts`
 * for why the build reads measured numbers;
 * `check:glasses-fit` fails if the file and the kid ever disagree.
 */
import '../scripts/headless-canvas.mjs';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GLASSES_CONSTANTS_FILE, glassesConstantsText, measureGlassesFit } from './lib/glassesFit.mts';

const fit = measureGlassesFit();
writeFileSync(GLASSES_CONSTANTS_FILE, glassesConstantsText(fit));
console.log(`export:glasses-fit: wrote ${fileURLToPath(GLASSES_CONSTANTS_FILE)}`);
console.log(`  skull centre ${fit.skull.centre.join(', ')}  radii ${fit.skull.radii.join(', ')}`);
console.log(`  eyes at ${fit.eyes.centres.map((c) => c.join(', ')).join('  |  ')}`);

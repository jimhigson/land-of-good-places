/**
 * **`check:doorframes-glb` — is the doorway-frame kit that ships the one the
 * build wrote, and does the game's reader read it the way three.js does?**
 *
 * ```
 * pnpm run check:doorframes-glb
 * ```
 *
 * The questions are `scripts/lib/check-glb-kit.mts`'s, asked of
 * `art/blend/doorframes_build.py` → `doorframes.glb`.
 * Nothing in this kit is painted, so it declares no faces
 * (and the shared check holds it to that). `check:doorframes` measures the
 * frames as the game builds them.
 */
import { modelBytes } from '../src/core/modelFile.ts';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import doorframesUrl from '../src/art/assets/doorframes.glb?url';
import { checkGlbKit } from './lib/check-glb-kit.mts';

const here = dirname(fileURLToPath(import.meta.url));

await checkGlbKit({
  label: 'check:doorframes-glb',
  title: 'the doorway-frame kit as it ships',
  glbPath: resolve(here, '../src/art/assets/doorframes.glb'),
  fileName: 'doorframes.glb',
  bytes: modelBytes(doorframesUrl),
  faces: null,
  facesName: 'faces (none in this kit)',
  closing: 'The doorway-frame kit ships as built, and both readers read it the same.',
});

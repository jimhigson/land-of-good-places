/**
 * **`check:story-props-glb` — is the story-props kit that ships the one the
 * build wrote, and does the game's reader read it the way three.js does?**
 *
 * ```
 * pnpm run check:story-props-glb
 * ```
 *
 * The four questions, and why they are asked of the bytes rather than trusted,
 * are `scripts/lib/check-glb-kit.mts`'s — the one body `check:library-glb`
 * runs too. This file only names the kit: `art/blend/story_props_build.py` →
 * `storyProps.glb` → `pnpm run models` → `STORY_FACES`.
 */
import { modelBytes } from '../src/core/modelFile.ts';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STORY_FACES } from '../src/art/assets/storyFaceFigures.ts';
import storyPropsUrl from '../src/art/assets/storyProps.glb?url';
import { checkGlbKit } from './lib/check-glb-kit.mts';

const here = dirname(fileURLToPath(import.meta.url));

await checkGlbKit({
  label: 'check:story-props-glb',
  title: 'the story-props kit as it ships',
  glbPath: resolve(here, '../src/art/assets/storyProps.glb'),
  fileName: 'storyProps.glb',
  bytes: modelBytes(storyPropsUrl),
  faces: STORY_FACES,
  facesName: 'STORY_FACES',
  closing: 'The story-props kit ships as built, and both readers read it the same.',
});

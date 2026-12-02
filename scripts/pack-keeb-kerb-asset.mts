/**
 * **Turns Keeb-Kerb's two `.glb`s into the modules the game imports.**
 *
 * ```
 * pnpm run pack:keeb-kerb
 * ```
 *
 * `art/blend/keeb_kerb_build.py` writes `keeb_kerb.blend`,
 * `keeb_kerb_export.py` writes `keebKerb.glb` (the game's hero, every look)
 * and `keebKerbLow.glb` (the pet), and `pnpm run blend:keeb-kerb` runs the
 * three steps in order; this is always the last of them. The bytes go into
 * the JavaScript, as every authored asset here does, so the service worker
 * precaches them with the game (it precaches code, not `.glb`s) and she plays
 * offline. Each module is imported only from a lazy chunk (`glbAsset.ts`), so
 * neither costs the boot a byte (`check:boot-chunk`).
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const here = dirname(fileURLToPath(import.meta.url));

const shared = [
  '',
  'Written by `pnpm run blend:keeb-kerb`, which runs',
  '`art/blend/keeb_kerb_build.py` (the authoring source), then',
  '`keeb_kerb_export.py`, then this packer. The contract is',
  '`art/blend/KEEB_KERB_CONTRACT.md`; the poses and faces it names are',
  '`keebKerbPersonas.json`. Read by `src/minigames/keebKerb/glbAsset.ts`.',
];

packGlbAsset({
  glbPath: resolve(here, '../src/art/assets/keebKerb.glb'),
  modulePath: resolve(here, '../src/art/assets/keebKerbGlb.ts'),
  constantName: 'KEEB_KERB_GLB_BASE64',
  label: 'pack:keeb-kerb',
  /**
   * 1.2 MB: the hero with all five looks and the 2048 x 1024 face atlas came
   * to 1013 KiB on the day it landed (2 December). The budget catches a
   * subdivision slip or a second atlas, not growth to be grown into.
   */
  budgetBytes: 1200 * 1024,
  docLines: ['**Keeb-Kerb, the game\'s hero, as authored: every look, skinned, with her face atlas.** Do not edit — generated.', ...shared],
});

packGlbAsset({
  glbPath: resolve(here, '../src/art/assets/keebKerbLow.glb'),
  modulePath: resolve(here, '../src/art/assets/keebKerbLowGlb.ts'),
  constantName: 'KEEB_KERB_LOW_GLB_BASE64',
  label: 'pack:keeb-kerb',
  /** 300 KB: the pet, the base look only, with the same atlas; 223 KiB on 2 December. */
  budgetBytes: 300 * 1024,
  docLines: ['**Keeb-Kerb the pet, as authored: the base look, low detail, skinned, with her face atlas.** Do not edit — generated.', ...shared],
});

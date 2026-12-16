/**
 * **Turns `src/art/assets/spookyHouse.glb` into the module the game imports.**
 *
 * ```
 * pnpm run pack:spooky-house
 * ```
 *
 * The Spooky House's outside (Jim, 16 Dec 2026: *"model in blender please"*):
 * `art/blend/spooky_house_build.py` writes `spooky_house.blend`,
 * `spooky_house_export.py` writes the `.glb`, and `pnpm run blend:spooky-house`
 * runs the three steps in order. This is always the last of them.
 *
 * See `pack-kid-asset.mts` for why an asset ships as an imported module rather
 * than a fetched file, and `scripts/lib/pack-glb-asset.mts` for the
 * file-writing and budget check every `pack:<asset>` script shares.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const here = dirname(fileURLToPath(import.meta.url));

packGlbAsset({
  glbPath: resolve(here, '../src/art/assets/spookyHouse.glb'),
  modulePath: resolve(here, '../src/art/assets/spookyHouseGlb.ts'),
  constantName: 'SPOOKY_HOUSE_GLB_BASE64',
  label: 'pack:spooky-house',
  /**
   * 200 KB. The house is about 4 600 triangles in twelve nodes and costs some
   * 36 bytes a triangle — nearly every edge is over `Part.emit`'s 46°
   * split-normal threshold, so a split normal is a duplicated vertex. The
   * trim (window frames, mullions, sills, shutters) is the biggest node.
   */
  budgetBytes: 200 * 1024,
  docLines: [
    '**The Spooky House’s outside, as authored geometry.** Do not edit — generated.',
    '',
    'Written by `pnpm run blend:spooky-house`, which runs',
    '`art/blend/spooky_house_build.py` (the authoring source), then',
    '`spooky_house_export.py`, then this packer.',
    '',
    'Twelve nodes of one house, each in the house’s own frame — origin on the',
    'ground at its middle, the door facing +Z: plinth, walls, trim, windows,',
    'door, boards, roof, roof trim, door hood, chimney, ghost and ghost face.',
    '',
    'Shape only: no colour, no material, no texture, no UVs.',
    '`src/art/models/spookyHouse.ts` owns the colour table.',
  ],
});

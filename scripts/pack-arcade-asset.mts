/**
 * **Turns the arcade's two `.glb`s (#791) into the modules the game imports.**
 *
 * ```
 * pnpm run pack:arcade
 * ```
 *
 * The last step of `pnpm run blend:arcade`, after `art/blend/arcade_build.py`
 * (the authoring source) and `arcade_export.py`. Two files, not one cut in
 * two (`pack:library`'s way), because the export already writes them apart:
 * the exterior loads with the park, the room and its cabinets are a lazy
 * chunk fetched when she goes in. See `scripts/lib/pack-glb-asset.mts` for
 * the file-writing and budget check every `pack:<asset>` script shares.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const here = dirname(fileURLToPath(import.meta.url));

packGlbAsset({
  glbPath: resolve(here, '../src/art/assets/arcade.glb'),
  modulePath: resolve(here, '../src/art/assets/arcadeGlb.ts'),
  constantName: 'ARCADE_GLB_BASE64',
  label: 'pack:arcade (exterior)',
  /**
   * 240 KB for a whole building, in family with the Reptile House's 360 KB
   * and the library's split pieces. Measured: 6 026 triangles in 166.5 KB;
   * `arcade_build.py` caps the exterior at 9 000 triangles, which this holds.
   */
  budgetBytes: 240 * 1024,
  docLines: [
    '**The video game arcade’s exterior (#791), as authored geometry.** Do not edit — generated.',
    '',
    'A giant walk-in arcade cabinet: the doorway where the coin door would be,',
    'the control deck (a giant joystick and three buttons) as the canopy over it,',
    'a leaning screen with a pixel-art star, a marquee with 3D ARCADE letters and',
    'chaser bulbs, rainbow stripes over the roof and a star on top.',
    '',
    'Written by `pnpm run blend:arcade`, which runs `art/blend/arcade_build.py`',
    '(the authoring source), then `arcade_export.py`, then this packer. Loads with',
    'the park. The contract is `art/blend/ARCADE_CONTRACT.md`; the numbers are',
    '`src/world/arcade/dimensions.ts`’s.',
    '',
    'Shape only: no colour, no material, no vertex colour. `src/art/models/',
    'arcadeStyles.ts` colours every node. Only `ext-screen` carries UVs.',
  ],
});

packGlbAsset({
  glbPath: resolve(here, '../src/art/assets/arcadeRoom.glb'),
  modulePath: resolve(here, '../src/art/assets/arcadeRoomGlb.ts'),
  constantName: 'ARCADE_ROOM_GLB_BASE64',
  label: 'pack:arcade (room)',
  /**
   * 340 KB: the room (≤ 5 000 triangles) and four cabinet models (≤ 1 500
   * each), the library reading room's 310 KB being the precedent for a lazy
   * interior kit. Measured: 7 180 triangles in 249.8 KB.
   */
  budgetBytes: 340 * 1024,
  docLines: [
    '**The video game arcade’s room and cabinets (#791), as authored geometry.** Do not edit — generated.',
    '',
    'Written by `pnpm run blend:arcade` (see `arcadeGlb.ts`). A lazy chunk,',
    'fetched when she goes in:',
    '',
    'the room (`room-*`, room-local: floor and carpet confetti, four walls each',
    'their own node, neon and spotlight cans), and four cabinet models',
    '(`cab-keeb-*` for The Adventures of Keeb-Kerb, `cab-a-*`, `cab-b-*`,',
    '`cab-c-*`), each about its own origin, so inside this file they overlap at',
    'the origin, which is expected and harmless. `ARCADE_CABINET_SLOTS` says',
    'where each one stands.',
    '',
    'Shape only: no colour, no material, no vertex colour. `src/art/models/',
    'arcadeStyles.ts` colours every node. Only the `-screen` and `-marquee` nodes',
    'carry UVs, painted through `planarUvCanvasTexture` (flipY = true).',
  ],
});

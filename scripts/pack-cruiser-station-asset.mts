/**
 * **Turns the Sky Cruiser station's `.glb` into the module the game imports.**
 *
 * ```
 * pnpm run pack:cruiser-station
 * ```
 *
 * The last step of `pnpm run blend:cruiser-station`, after
 * `art/blend/cruiser_station_build.py` (the authoring source) and
 * `cruiser_station_export.py`. See `scripts/lib/pack-glb-asset.mts`.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const here = dirname(fileURLToPath(import.meta.url));

packGlbAsset({
  glbPath: resolve(here, '../src/art/assets/cruiserStation.glb'),
  modulePath: resolve(here, '../src/art/assets/cruiserStationGlb.ts'),
  constantName: 'CRUISER_STATION_GLB_BASE64',
  label: 'pack:cruiser-station',
  /**
   * 200 KB, the Rail Race station's 152 KB being the neighbour. Measured:
   * 2 866 triangles in 122 KB, much of it the 3D letters of its sign (then
   * SKY CRUISER, now SKYRIDE). `cruiser_station_build.py` caps the kit at 14 000.
   */
  budgetBytes: 200 * 1024,
  docLines: [
    '**The Sky Cruiser’s station, as authored geometry.** Do not edit — generated.',
    '',
    'A raised deck on four posts beside the track where the cart stops, open to',
    'the sky, with a SKYRIDE sign on its railing, a switchback staircase (two',
    'flights and a landing) with railings.',
    '',
    'Written by `pnpm run blend:cruiser-station`, which runs',
    '`art/blend/cruiser_station_build.py` (the authoring source), then',
    '`cruiser_station_export.py`, then this packer. The numbers are',
    '`src/world/coaster/cruiserStationDimensions.ts`’s.',
    '',
    'Shape only: no colour, no material, no UVs. `src/art/models/cruiserStation.ts`',
    'colours every node.',
  ],
});

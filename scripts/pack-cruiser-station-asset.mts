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
   * 3 798 triangles in 161.5 KB, half of them the 3D letters of its two signs
   * (SKY CRUISER, TICKETS). `cruiser_station_build.py` caps the kit at 14 000.
   */
  budgetBytes: 200 * 1024,
  docLines: [
    '**The Sky Cruiser’s station and ticket booth, as authored geometry.** Do not edit — generated.',
    '',
    'A raised deck beside the track where the cart stops, a roof on four posts',
    'with a SKY CRUISER sign, a switchback staircase (two flights and a landing)',
    'with railings, and a ticket kiosk for the stairs’ foot.',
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

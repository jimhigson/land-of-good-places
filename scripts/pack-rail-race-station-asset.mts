/**
 * **Turns `src/art/assets/railRaceStation.glb` into the module the game imports.**
 *
 * ```
 * pnpm run pack:rail-race-station
 * ```
 *
 * The Rail Race station: `art/blend/rail_race_station_build.py` writes
 * `railRaceStation.blend`, `rail_race_station_export.py` writes the `.glb`,
 * and `pnpm run blend:rail-race-station` runs the three steps in order. This
 * is always the last of them. See `pack-kid-asset.mts` for why an asset ships
 * as an imported module rather than a fetched file.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const here = dirname(fileURLToPath(import.meta.url));

packGlbAsset({
  glbPath: resolve(here, '../src/art/assets/railRaceStation.glb'),
  modulePath: resolve(here, '../src/art/assets/railRaceStationGlb.ts'),
  constantName: 'RAIL_RACE_STATION_GLB_BASE64',
  label: 'pack:rail-race-station',
  /**
   * 170 KB on disk (measured 158 KB; 27 KB gzipped, which is what a player
   * downloads). About 3 000 triangles, nearly all of them hard-edged blocks
   * and bars, and a hard edge is a split normal, which is a whole duplicated
   * vertex: every bar ships 24 vertices for its 12 triangles. Two-thirds of the
   * bytes are the railings' ~165 bars. Fewer uprights is the step change if
   * this ever needs trimming.
   */
  budgetBytes: 170 * 1024,
  docLines: [
    '**The Rail Race station, as authored geometry.** Do not edit — generated.',
    '',
    'Written by `pnpm run blend:rail-race-station`, which runs',
    '`art/blend/rail_race_station_build.py` (the authoring source), then',
    '`rail_race_station_export.py`, then this packer.',
    '',
    'Nine nodes in the station’s own frame — origin on the ground at the middle',
    'of the tower, +Z into the park: the steps (treads and landings), the posts,',
    'the railings, the balls on the corner posts; the bridge to the edge line and',
    'its railings; and the platform out over the wall to the track, its railings',
    'and its legs. The game fits the bridge and platform to the track per park.',
    'Shape only: `src/art/models/railRaceStation.ts` owns the colours.',
  ],
});

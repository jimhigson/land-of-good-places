/**
 * **Turns `src/art/assets/bridgeShell.glb` into the module the game imports.**
 *
 * ```
 * pnpm run pack:bridge-shell
 * ```
 *
 * The one railway bridge, through the same pipeline as every other authored
 * asset. Its `.glb` is written by `pnpm run blend:bridge-shell`
 * (`art/blend/bridge_shell_build.py`, then `bridge_shell_export.py`), and this
 * is always the next step after it. See `pack-kid-asset.mts` for why an asset
 * ships as an imported module rather than a fetched file.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const here = dirname(fileURLToPath(import.meta.url));

packGlbAsset({
  glbPath: resolve(here, '../src/art/assets/bridgeShell.glb'),
  modulePath: resolve(here, '../src/art/assets/bridgeShellGlb.ts'),
  constantName: 'BRIDGE_SHELL_GLB_BASE64',
  label: 'pack:bridge-shell',
  // One bridge of 14,850 triangles, every stone cut into its one surface, and
  // its two tiling maps; and its far level, 1,316 triangles under a baked
  // colour and normal atlas: one model serves every crossing of every park,
  // so it is the bridge's whole cost. And it ships in the boot, where
  // `check:boot-chunk` holds everything to 5 MiB and main left about 1.1 MB:
  // 800 KB here is about 1.07 MB of base64. Packed (`bridge_shell_export.py`),
  // it is 567 KB: 417 KB the model up close, 149 KB the far level.
  budgetBytes: 800 * 1024,
  docLines: [
    'The railway bridge: one closed masonry shell, the canonical bridge every',
    'crossing bends (`src/world/train/bridgeDeform.ts`), with its stone grain',
    'and normal map, and its far level with its baked atlas',
    '(`src/world/train/bridgeLod.ts`).',
    '',
    '**Generated — do not edit.** `pnpm run pack:bridge-shell` rebuilds it from',
    '`bridgeShell.glb`, which is itself written by `pnpm run blend:bridge-shell`',
    '(from `art/blend/bridge_shell_build.py`, the authoring source).',
    'See `scripts/pack-kid-asset.mts` for why the bytes are imported rather',
    'than fetched.',
  ],
});

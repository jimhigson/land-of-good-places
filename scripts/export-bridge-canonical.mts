/**
 * **Writes the canonical bridge out for Blender** — the skeleton
 * `art/blend/bridge_shell_build.py` models the one railway bridge on.
 *
 * ```
 * pnpm run export:bridge-canonical      # → art/blend/bridge_shell/canonical.skeleton.json
 * ```
 *
 * Every number in it is the game's own, asked of `bridgeCanonical.ts` (which
 * builds it with the same `bridgeShape` every real crossing is built with):
 * the hump, the arch, the parapet line and its coping, the tunnel walls. The
 * game bends the model built from this onto each crossing (`bridgeDeform.ts`),
 * asking the same module what the model was authored against, so the file's
 * hash is stamped into the model and `check:bridge-shell` refuses a model
 * built from a skeleton the game no longer has.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalSkeleton } from './lib/bridgeCanonicalSkeleton.mts';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] ?? resolve(here, '../art/blend/bridge_shell/canonical.skeleton.json');

const skeleton = canonicalSkeleton();
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, `${JSON.stringify({ seed: 'canonical', bridges: [skeleton] }, null, 1)}\n`);
console.log(`export-bridge-canonical: ${skeleton.rings.length} rings, sha256 ${skeleton.sha256.slice(0, 12)} → ${OUT}`);

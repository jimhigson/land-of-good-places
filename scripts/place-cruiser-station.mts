/**
 * **One-off, run once (16 December 2026): decide where each checked-in park's
 * Sky Cruiser station stands** (`built.cruiserStation`).
 *
 * A park solved from now on decides its station while the ride is built, before
 * the scenery, so the trees, lamps and poles that come after keep off it
 * (`procgen/world/coaster/station.ts`). The sixteen checked-in parks were solved
 * before the station existed, so their scenery is already planted. This builds
 * each one exactly as the game does and asks the **same planner** the same
 * questions (`stationWorld`) against the finished park — every solid, every
 * path — so the pose it records stands clear of what is actually there.
 * Nothing else in the file changes; the manifest's `file` sha is restamped. A
 * park with no room is reported, not forced: it is re-solved
 * (`LGP_SEEDS=N pnpm run build:parks`).
 *
 * `node --import ./scripts/ts-extension-resolver-register.mjs scripts/place-cruiser-station.mts`
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parkFilePath, parkFileSha, readParksManifest, writeParksManifest } from './lib/checked-in-parks.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const here = fileURLToPath(import.meta.url);

const seedAsked = process.env['LGP_SEED'];
if (seedAsked === undefined) {
  const manifest = readParksManifest(root);
  if (!manifest) throw new Error('place-cruiser-station: there is no parks manifest');
  const seeds = { ...manifest.seeds };
  const refused: string[] = [];
  for (const seed of Object.keys(manifest.seeds).sort((a, b) => Number(a) - Number(b))) {
    const out = execFileSync(process.execPath, [...process.execArgv, here], {
      cwd: root,
      env: { ...process.env, LGP_SEED: seed },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const line = out.split('\n').find((l) => l.startsWith('{"seed"'));
    if (!line) throw new Error(`place-cruiser-station: seed ${seed} reported nothing`);
    const result = JSON.parse(line) as { seed: number; sha: string | null; pose: unknown; refused: string | null };
    if (result.sha) {
      const entry = seeds[seed];
      if (!entry) throw new Error(`place-cruiser-station: seed ${seed} has no manifest line`);
      seeds[seed] = { ...entry, file: result.sha };
      console.log(`seed ${seed}: ${JSON.stringify(result.pose)}`);
    } else {
      refused.push(seed);
      console.log(`seed ${seed}: REFUSED — ${result.refused}`);
    }
  }
  writeParksManifest(root, { format: manifest.format, seeds });
  console.log(`place-cruiser-station: manifest restamped; ${refused.length ? `no room on seeds ${refused.join(', ')} — re-solve them` : 'every park has its station'}`);
  process.exit(0);
}

const seed = Number(seedAsked);
const { buildHeadlessPark, quietly } = await import('./park-harness.mts');
const { stationRoute, stationWorld } = await import('../src/world/coaster/stationWorld.ts');
const { planCruiserStation, NoRoomForCruiserStation } = await import('../procgen/world/coaster/station.ts');
const { CART_ENVELOPE } = await import('../src/world/coaster/cart.ts');
const park = quietly(() => buildHeadlessPark());
const world = park.world;
const stall = world.stalls.stalls.find((s) => s.definition.id === 'skyCruiser');
if (!stall) throw new Error('place-cruiser-station: no Sky Cruiser booth');
const path = parkFilePath(root, seed);
const text = readFileSync(path, 'utf8');
const file = JSON.parse(text) as { features: { built: Record<string, unknown> } };
if (`${JSON.stringify(file)}\n` !== text) throw new Error(`place-cruiser-station: parks/${seed}.json does not round-trip through JSON`);
try {
  const pose = planCruiserStation(
    stationRoute(world.coaster.route),
    { x: stall.x, z: stall.z, standX: stall.standX, standZ: stall.standZ },
    CART_ENVELOPE.halfWidth,
    stationWorld(world.physics, world.train.bridges),
  );
  file.features.built['cruiserStation'] = pose;
  const out = `${JSON.stringify(file)}\n`;
  writeFileSync(path, out);
  console.log(JSON.stringify({ seed, sha: parkFileSha(out), pose, refused: null }));
} catch (error) {
  if (!(error instanceof NoRoomForCruiserStation)) throw error;
  console.log(JSON.stringify({ seed, sha: null, pose: null, refused: error.message }));
}
process.exit(0);

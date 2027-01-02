/**
 * **The plan searched from the paths on, everything before them as the park
 * file has it** — for a test that changes a path and asks what else moved
 * (`scripts/scatter-digest.mts`). Searched whole, such a park costs the whole
 * search its shipped restart took, twice: over 11 minutes on seed 5's restart 2
 * (30 Dec 2026), past the suite's time, and none of it about the paths.
 */
import { readFileSync } from 'node:fs';
import type { FeatureBuilder } from '../../procgen/boot/featureBuilder.ts';
import type { ParkFile } from '../../src/world/prebuilt/parkFile.ts';

/** Call before anything drives the plan. */
export async function replayUpToThePaths(seed: number): Promise<void> {
  const file = JSON.parse(readFileSync(new URL(`../../parks/${seed}.json`, import.meta.url), 'utf8')) as ParkFile;
  if (String(file.restart) !== process.env['LGP_PARK_RESTART']) throw new Error(`replayed plan: park ${seed} ships restart ${file.restart}, and restart ${process.env['LGP_PARK_RESTART']} is asked for`);
  // Searched, not read whole from the file.
  (globalThis as { __LGP_RESOLVE_PARK_FILE__?: unknown }).__LGP_RESOLVE_PARK_FILE__ = () => null;
  const { replayDecision } = await import('../../src/world/parkPlan.ts');
  const { setParkPlanSeams } = await import('../../procgen/world/planSolver.ts');
  // The balloon and the picnic stay on their lawns too.
  const { BALLOON_RADIUS, keepLawns } = await import('../../procgen/world/cheapestPaths/lawns.ts');
  const { PICNIC_LAYOUTS } = await import('../../src/world/fireworks/picnicPlan.ts');
  const { balloonSite, picnicSite } = file.answers as unknown as Record<'balloonSite' | 'picnicSite', { x: number; z: number; layout: number } | null>;
  keepLawns([
    ...(balloonSite ? [{ id: 'lawn-balloon' as const, x: balloonSite.x, z: balloonSite.z, radius: BALLOON_RADIUS }] : []),
    ...(picnicSite ? [{ id: 'lawn-picnic' as const, x: picnicSite.x, z: picnicSite.z, radius: PICNIC_LAYOUTS[picnicSite.layout]!.radius }] : []),
  ]);
  // `LGP_PATHS_FROM=<file.json>`: a net of paths chosen off a map, which this park's are to be.
  const from = process.env['LGP_PATHS_FROM'];
  if (from) (await import('../../procgen/world/cheapestPaths/index.ts')).beginAt((JSON.parse(readFileSync(from, 'utf8')) as { net: Parameters<typeof import('../../procgen/world/cheapestPaths/index.ts').beginAt>[0] }).net);
  const replayed = (real: FeatureBuilder): FeatureBuilder => {
    let placed = false;
    return {
      name: real.name,
      deps: real.deps,
      // eslint-disable-next-line require-yield -- a builder is a generator; this one has nothing to search
      *advance() {
        if (placed) return 'done';
        placed = true;
        return { ...replayDecision(real.name, file), label: 'as the park file has it' };
      },
      back: () => void (placed = false),
      reset: () => void (placed = false),
      supply: () => 1,
    };
  };
  setParkPlanSeams({
    builders: (real) => {
      const paths = real.findIndex((builder) => builder.name === 'pathGraph');
      return real.map((builder, i) => (i < paths ? replayed(builder) : builder));
    },
  });
}

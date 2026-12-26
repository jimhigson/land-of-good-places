import { SUPPORTED_PARK_SEEDS } from '../src/world/prebuilt/parkFileName';
import type { ParkFile } from '../src/world/prebuilt/parkFile';

/**
 * **A real planned park for a test, from the park file the game ships** — for
 * a test that needs *a* solved plan and is not about the search for one.
 *
 * The two Rail Race tests used to search live for a park pinned by hand (seed
 * and restart). Every change to the layout moved that search, and the pin went
 * stale six times: over the time limit, or out of the solver's step budget,
 * with nothing wrong in the Rail Race. The checked-in file is solved again
 * whenever the layout changes, so this never needs choosing again.
 *
 * The park is the first the game ships, asked of the list's one owner: a
 * number written here went stale when its park stopped shipping (park 1, 25 Dec).
 *
 * Call it before anything of the park is imported: the seed and restart are
 * read once, at module load. Vitest gives each test file its own process.
 */
export async function shippedPlan(): Promise<void> {
  const seed = SUPPORTED_PARK_SEEDS[0]!;
  // Through variables, so the test project's typecheck does not follow them (`node-env.d.ts`).
  const parkFile = `../parks/${seed}.json`;
  const headlessCanvas = '../scripts/headless-canvas.mjs';
  const file = ((await import(/* @vite-ignore */ parkFile)) as { default: ParkFile }).default;
  process.env['LGP_SEED'] = String(file.seed);
  process.env['LGP_PARK_RESTART'] = String(file.restart);
  await import(/* @vite-ignore */ headlessCanvas);
  await import('../procgen/install.ts');
  const { offerParkFile } = await import('../src/world/prebuilt/parkFileStore');
  offerParkFile(file);
  const { solveParkPlanNow, parkPlanHydrated } = await import('../src/world/parkPlan');
  solveParkPlanNow();
  if (!parkPlanHydrated()) throw new Error(`shippedPlan: park ${seed} was searched for, not read from its file`);
}

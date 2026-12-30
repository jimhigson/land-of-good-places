import type { PerfOverlay } from '../ui/PerfOverlay';
import type { PerfProbe } from './perfProbe';

/**
 * **`?perf=1`'s measuring tools, fetched only on such a link**: nobody playing
 * needs them, and what is fetched before the park opens is on a budget
 * (`check:boot-chunk`). `main.ts` has them in hand before it makes the game.
 */

/** 120 fps (CLAUDE.md, "The frame-rate target is 120 fps"). */
export const FRAME_BUDGET_MS = 1000 / 120;

export function perfRequested(search: string = typeof location === 'undefined' ? '' : location.search): boolean {
  return new URLSearchParams(search).get('perf') === '1';
}

interface PerfTools {
  readonly PerfProbe: typeof PerfProbe;
  readonly PerfOverlay: typeof PerfOverlay;
}

let tools: PerfTools | null = null;

export async function loadPerfTools(): Promise<void> {
  if (!perfRequested()) return;
  const [{ PerfProbe }, { PerfOverlay }] = await Promise.all([import('./perfProbe'), import('../ui/PerfOverlay')]);
  tools = { PerfProbe, PerfOverlay };
}

/** The tools, once {@link loadPerfTools} has them; null on any other link. */
export function perfTools(): PerfTools | null {
  return tools;
}

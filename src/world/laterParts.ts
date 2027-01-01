import { TOY_BALLOONS_GLB } from '../art/models/balloons';
import { BRIDGE_NEAR_GLB } from '../art/models/bridgeShell';
import { DOOR_FRAMES_GLB } from '../art/models/doorFrames';
import { GLASSES_GLB } from '../art/models/glasses';
import { HOTEL_SHARED_GLB } from '../art/models/hotelAssets';
import { REPTILE_CREATURES_GLB } from '../art/models/reptileCreaturesAssets';
import { ICICLES_PART } from './iciclesPart';
import { PENGUIN_ROOM } from './interiors';
import { KERB_STONES_GLB } from './kerbNear';
import { lazyPartsFetching, lazyPartsWanted, type LazyPart } from './LazyPart';

/**
 * **What the park opens without, likeliest first.** Fetched as soon as the
 * start has all it waits for, and kept in hand, so that nothing of it is first
 * asked for by her arriving. What she already has of it comes with the start
 * instead (`main.ts`'s `preload`). `check:boot-chunk` fails if any of it finds
 * its way back into the start.
 */
export const LATER_PARTS: readonly LazyPart<unknown>[] = [PENGUIN_ROOM, KERB_STONES_GLB, BRIDGE_NEAR_GLB, GLASSES_GLB, DOOR_FRAMES_GLB, TOY_BALLOONS_GLB, REPTILE_CREATURES_GLB, HOTEL_SHARED_GLB, ICICLES_PART];

/** How many come at once. */
const AT_ONCE = 2;
/** How often a part that did not come is asked for again: more and more seldom. */
const AGAIN_AFTER_MS = [5_000, 15_000, 60_000];
/** How often it looks whether something she is waiting for has come. */
const LOOK_MS = 200;

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Fetches `parts` in their order, `AT_ONCE` at a time, each at the browser's
 * low priority, and starts none while anything that somebody is waiting for is
 * on its way. One that does not come is asked for again for as long as it
 * takes, and says nothing to her. Resolves once each has been tried.
 */
export async function fetchQuietly(parts: readonly LazyPart<unknown>[], againAfterMs: readonly number[] = AGAIN_AFTER_MS): Promise<void> {
  let ours = 0;
  const inTurn = async (left: readonly LazyPart<unknown>[]): Promise<LazyPart<unknown>[]> => {
    const missed: LazyPart<unknown>[] = [];
    const next = left.values();
    const fetchOne = async (): Promise<void> => {
      for (;;) {
        // Its turn first, and then which one: two waiting with one in hand each could go in either order.
        while (lazyPartsWanted() > 0 || lazyPartsFetching() > ours) await pause(LOOK_MS);
        const { value: part } = next.next();
        if (!part) return;
        if (part.loaded !== null) continue;
        ours += 1;
        try {
          await part.load(true);
        } catch {
          missed.push(part);
        } finally {
          ours -= 1;
        }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, fetchOne));
    return missed;
  };
  const missed = await inTurn(parts);
  const again = async (): Promise<void> => {
    let left = missed;
    for (let time = 0; left.length > 0; time += 1) {
      await pause(againAfterMs[Math.min(time, againAfterMs.length - 1)]!);
      left = await inTurn(left);
    }
  };
  void again();
}

let started = false;

/** Once the start has everything it waits for: the rest. */
export function fetchTheRest(): void {
  if (started) return;
  started = true;
  void fetchQuietly(LATER_PARTS);
}

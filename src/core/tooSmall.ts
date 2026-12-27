import { LEVEL_SLACK } from './detail';

/**
 * **The one rule for what is too small on the screen to be drawn at all.**
 *
 * Jim, 26 December 2026: *"the general rule that items hide when the size would
 * be tiny on the screen, this should include the flowers which would lose their
 * specific rule and now fall under the general rule"*.
 *
 * By size on the screen: never by how far off a thing is, nor how high the
 * camera. A size is the radius of the thing's bound, in the pixels of
 * `core/detail.ts` (Jim's phone, 1748 tall). What is too small is drawn in no
 * pass: not the picture, the lines round things or the sun's shadows.
 *
 * Who asks, and what an item is to each:
 * - `world/itemCull.ts`, for everything the park draws: a thing, or each one of
 *   a crowd of the same thing (a bush, a flower), or a whole child wherever one
 *   is built of parts;
 * - `entities/npc/InstancedCrowd.ts`, for each child of the crowd and each of
 *   their pets. `NpcSystem` then steps a hidden one as it does one off the
 *   screen, and does not pose her.
 *
 * Never hidden: her, her pets, the balloons in her hand, the riders in the race, and whatever the rainbow
 * is round. `check:cull-audit` fails on anything smaller than this that is
 * drawn and is not one of those.
 */
export const TOO_SMALL_PX = asked() ?? 4;

/**
 * Under a pixel across nothing can be seen at all, so nothing is drawn: the
 * size for what the rule above would spoil. A light at night shows as a single
 * bright pixel, and somebody who is never hidden is made of small parts, and
 * would lose her hands before her head.
 */
export const UNSEEN_PX = 0.5;

/**
 * Whether a thing `pixels` in radius is not drawn, given whether it was not a
 * moment ago: it comes back only once {@link LEVEL_SLACK} bigger, so nothing
 * blinks as she walks.
 */
export function tooSmall(pixels: number, was: boolean, least = TOO_SMALL_PX): boolean {
  return pixels < (was ? least * LEVEL_SLACK : least);
}

/** `?tooSmall=8` on any URL tries another size: for choosing it by eye. */
function asked(): number | null {
  if (typeof location === 'undefined') return null;
  const value = new URLSearchParams(location.search).get('tooSmall');
  return value === null || !Number.isFinite(Number(value)) ? null : Number(value);
}

/**
 * **Where the park's bushes are, for whoever is planning a walk.**
 *
 * Jim, 26 December 2026: *"I think bushes shouldn't be completely blocking"*:
 * a bush is leaves she pushes through round a thin stem (`world/SoftBushes.ts`).
 * So nothing solid keeps a planned walk out of one any more, and a route laid
 * by the solids alone would run straight through every bush in its way. Leaves
 * cost more than grass instead ({@link LEAVES_COST_MULTIPLIER}): a tap, a pet
 * and a child still walk round, as they always did, and only somebody steering
 * for herself, or with no other way, goes through.
 *
 * A leaf module, as `world/paving.ts` is and for its reasons: `Scenery`
 * publishes, `NavGrid` reads, and with nothing published (a room, the park
 * generator) nothing changes.
 */

/**
 * What a metre through leaves costs, as a multiple of a metre down a path's
 * middle. Two and a half times grass's 3.2: walking round a bush is under half
 * as far again as walking through it, so round is always cheaper, and a wide
 * thicket is still crossed rather than walked round for ever.
 */
export const LEAVES_COST_MULTIPLIER = 8;

/** How far outside the leaves a route still counts as brushing them, metres: about half her body. */
export const LEAVES_MARGIN = 0.3;

/** The furthest a bush's leaves are ever moved from where they were planted, metres (`world/SoftBushes.ts`). */
export const BUSH_GIVE = 1.5;

/** How high the middle of a ball of leaves is planted, as a share of its radius. */
export const BALL_PLANTED_AT = 0.72;

type LeafyDiscSink = (x: number, z: number, radius: number) => void;

let source: ((sink: LeafyDiscSink) => void) | null = null;

/** Declares where the bushes are. `Scenery` calls this as it plants them; the reader is live. */
export function publishLeaves(reader: (sink: LeafyDiscSink) => void): void {
  source = reader;
}

/** Hands every bush's round of leaves to `sink`. */
export function forEachLeafyDisc(sink: LeafyDiscSink): void {
  source?.(sink);
}

import type { BufferGeometry } from 'three';

/**
 * **What the items of a merged geometry are**, for item culling
 * (`world/itemCull.ts`). Its own module because the culler is a lazy chunk and
 * a static batch, which declares its props, is built at boot: importing the
 * culler for this one map would put the whole culler back in the boot set
 * (`check:boot-chunk`).
 */
const declared = new WeakMap<BufferGeometry, readonly (readonly [number, number])[]>();

/**
 * Tells item culling what the items of a merged geometry are: each a run of
 * `count` index entries from `start`. A static batch calls it with the props it
 * merged, so each bench is culled as a bench rather than as a piece of ground.
 */
export function declareItems(geometry: BufferGeometry, ranges: readonly (readonly [number, number])[]): void {
  declared.set(geometry, ranges);
}

/** The items {@link declareItems} declared for `geometry`, as `[start, count]` in index entries; `undefined` if none. */
export function declaredItems(geometry: BufferGeometry): readonly (readonly [number, number])[] | undefined {
  return declared.get(geometry);
}

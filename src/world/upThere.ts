import { Vector3, type Object3D } from 'three';
import type { Player } from '../entities/Player';
import { altitudeAt } from './terrain';

/**
 * **What goes round over everybody's heads is solid only while she is up there with it.** Jim, 31 December 2026, of the
 * Skyride's track: *"should be able to land on it"*. So its cars, the Rollercoaster's and the big wheel may meet her now,
 * and none of them had to be solid before the jet pack flew so high: from the ground nobody reaches them.
 *
 * On the ground, or riding, nothing of this is in the world, so platforms, passengers and the engine's work are as they were.
 */

/** What the Skyride's station is called in the physics world. Its deck is high, but stood on it she is waiting for a car, not up among them. */
export const CRUISER_STATION = 'sky cruiser station';

/** From this far over the ground, metres: over a station's deck, and under the lowest car she might fly into. */
const UP = 2.2;

let her: Player | null = null;

/** Her, while she is up there on her own feet or her pack. */
export const herUpThere = (): Player | null => her;

/** Once a frame, before {@link nearHerUpThere} is asked. */
export function lookForHerUpThere(player: Player | null): void {
  her = player && !player.riding && player.standsOn !== CRUISER_STATION && altitudeAt(player.position.x, player.position.y, player.position.z) > UP ? player : null;
}

const _at = /* @__PURE__ */ new Vector3();

/** Is she up there, and within `reach` metres of `object`'s middle? Its world matrix is this frame's. */
export function nearHerUpThere(object: Object3D, reach: number): boolean {
  return her !== null && _at.setFromMatrixPosition(object.matrixWorld).distanceToSquared(her.position) < reach * reach;
}

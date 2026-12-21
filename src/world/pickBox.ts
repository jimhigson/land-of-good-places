import { Box3, Matrix4, Vector3, type Object3D, type Ray } from 'three';
import { highlightKey, type HighlightTarget } from './highlight';
import { boxWithoutBatches } from './staticBatch';

/**
 * **What a selectable thing's pick box covers** — the one owner (#797).
 *
 * A zone that names an object for its rainbow outline (`highlightObject`) is
 * picked by a ray against that object's world box, so a tall shop front can be
 * tapped anywhere up its awning (`world/Selection.ts`). This file is the only
 * place that box is measured. The rule it measures by:
 *
 * - **The target and everything under it, and nothing else.** Static batches
 *   are skipped (`boxWithoutBatches`): a batch draws for sources still in the
 *   graph, so the box is the one the target had before batching.
 * - **So everything under a target must *be* that thing.** A child placed
 *   elsewhere in the world — something that rides on a wandering child's head,
 *   follows the player, or is parked across the park — is not part of the
 *   thing, and must hang from a root of its own. Nothing here can tell such a
 *   child from a part: a box is a box. The face-paint stall's pool of painted
 *   faces lived under the booth's group, and the booth's box grew with every
 *   child who walked away painted — 3.8 m across at boot, 63 m x 60 m by 90 s
 *   on park 5 — until a tap on open ground anywhere across the middle of the
 *   park selected the stall instead of walking her. `check:tap-open-ground`
 *   taps a grid of open ground on every checked-in park after the crowd has
 *   run, and holds this rule to account.
 * - **It follows the thing.** A target that moves — a wild pet in the castle,
 *   the tortoise, a snake's head, the lagoon's turtle — is measured again
 *   whenever its root has moved since it was last measured. The box used to be
 *   cached for good on the first pick, on the belief that "these do not move";
 *   a pet first pointed at in one corner of the room kept its box there, and a
 *   tap on the pet where it now stood found nothing. A target moves as a whole,
 *   by its root; its parts may sway or flutter in place, and the box measured
 *   when the root last moved is close enough for that.
 *
 * Instances (the flowers) have no box here: their zone's live sphere picks
 * them, rebuilt every frame from where the instance is.
 */
export function measurePickBox(object: Object3D, out: Box3): Box3 {
  // **Round what is drawn, not round each part's own box turned with it.** A
  // part's box carried through its world matrix is boxed again at its turned
  // corners, so a long curved part standing at 45° — the Reptile House's
  // curling tail — reached metres past anything drawn, and a tap on the open
  // ground beside it selected the tail (check:tap-open-ground, park 7: 4.2 m
  // from it). Measured once per target and kept until it moves.
  return boxWithoutBatches(object, out, true);
}

/** One measured box, and where its target's root stood when it was measured. */
interface Measured {
  readonly box: Box3;
  readonly at: Matrix4;
}

/**
 * The pick boxes `Selection` rays against, measured by {@link measurePickBox}
 * and kept until the target moves.
 */
export class PickBoxes {
  private readonly measured = new Map<string, Measured>();
  private readonly hitPoint = new Vector3();

  /**
   * **How far along `ray` it first meets any one of `parts`' boxes**, each
   * measured on its own ({@link boxFor}) — null for a miss, `undefined` when
   * not one of them has a box to meet. For a thing that one box round the
   * whole would make mostly air (`InteractZone.pickParts`: the hot air
   * balloon, a basket under an envelope four times as wide).
   */
  nearestHit(ray: Ray, parts: readonly HighlightTarget[]): number | null | undefined {
    let boxed = false;
    let nearest: number | null = null;
    for (const part of parts) {
      const box = this.boxFor(part);
      if (!box) continue;
      boxed = true;
      if (!ray.intersectBox(box, this.hitPoint)) continue;
      const distance = ray.origin.distanceTo(this.hitPoint);
      if (nearest === null || distance < nearest) nearest = distance;
    }
    return boxed ? nearest : undefined;
  }

  /**
   * The world box a ray must hit to pick this target, or `null` when it has
   * none — an instance, or a target with nothing under it to measure — and
   * the zone's own sphere picks it instead.
   */
  boxFor(target: HighlightTarget): Box3 | null {
    if (target.instanceId !== undefined) return null;
    const { object } = target;
    object.updateWorldMatrix(true, false);
    const key = highlightKey(target);
    const known = this.measured.get(key);
    if (known && known.at.equals(object.matrixWorld)) return known.box;

    const box = measurePickBox(object, known?.box ?? new Box3());
    // Nothing under it yet (a part still on its way): not kept, so it is
    // measured again on the next pick rather than left boxless for good.
    if (box.isEmpty()) {
      this.measured.delete(key);
      return null;
    }
    if (known) known.at.copy(object.matrixWorld);
    else this.measured.set(key, { box, at: object.matrixWorld.clone() });
    return box;
  }

  clear(): void {
    this.measured.clear();
  }
}

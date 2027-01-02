import type { Object3D } from 'three';
import type { ViewScope } from './viewScope';

/**
 * **Things in the one scene that are for one picture only.** The spot a
 * child is walking to, the spot a click of hers would send her to, the ring
 * round what she has selected: each is hers, and the other child's half
 * must not show it.
 *
 * Each is registered with the picture it belongs to. As a picture is
 * entered (`viewScope.ts`) every registered thing is drawn only if its owner
 * wants it drawn **and** this is its picture; after the last picture each is
 * put back exactly as its owner left it, so the simulation between frames
 * finds its own flags. With one picture nothing here runs.
 */
export class ViewOnly implements ViewScope {
  private readonly objects: Object3D[] = [];
  private readonly owners: number[] = [];
  /** What each thing's owner wanted, as of the first picture entered this frame. */
  private readonly wanted: boolean[] = [];
  private entered = false;

  /** `object` is drawn in picture `index` and no other. */
  only(object: Object3D, index: number): void {
    this.objects.push(object);
    this.owners.push(index);
    this.wanted.push(object.visible);
  }

  enter(index: number): void {
    const { objects, owners, wanted } = this;
    if (!this.entered) {
      this.entered = true;
      for (let i = 0; i < objects.length; i += 1) wanted[i] = objects[i]!.visible;
    }
    for (let i = 0; i < objects.length; i += 1) objects[i]!.visible = wanted[i]! && owners[i] === index;
  }

  leave(): void {
    if (!this.entered) return;
    this.entered = false;
    const { objects, wanted } = this;
    for (let i = 0; i < objects.length; i += 1) objects[i]!.visible = wanted[i]!;
  }
}

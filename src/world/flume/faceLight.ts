import { Color, HemisphereLight, type Object3D } from 'three';

/**
 * **Light on her face as it falls.** Nose down on the drop her face points at
 * the ground, away from the sun, in the one picture she will remember. While
 * that view is up the park's own sky light is turned up, and whitened from
 * below where it is grass green. No light is added, which would cost every
 * thing drawn in the park and rebuild its shaders.
 *
 * `DayNight` sets that light afresh every frame before the rides move, so there
 * is nothing to put back.
 */
const LIFT = 1.5;
const WHITEN = 0.75;
/** Seconds to come up. */
const RISE = 0.12;
const WHITE = /* @__PURE__ */ new Color(0xffffff);

export class FaceLight {
  private light: HemisphereLight | null = null;
  private level = 0;

  update(dt: number, ride: Object3D, wanted: boolean): void {
    this.level = wanted ? Math.min(1, this.level + dt / RISE) : 0;
    // Paused, the park's light is not set afresh: nothing to turn up twice.
    if (this.level === 0 || dt <= 0) return;
    this.light ??= this.find(ride);
    if (!this.light) return;
    this.light.intensity += LIFT * this.level;
    this.light.groundColor.lerp(WHITE, WHITEN * this.level);
  }

  private find(ride: Object3D): HemisphereLight | null {
    let top = ride;
    while (top.parent) top = top.parent;
    let found: HemisphereLight | null = null;
    top.traverse((each) => {
      if (each instanceof HemisphereLight) found ??= each;
    });
    return found;
  }
}

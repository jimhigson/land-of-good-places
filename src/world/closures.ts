import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Physics } from '../physics/Physics';
import { terrainHeight } from './terrain';
import { upFor } from './up';

/**
 * **Closures: ground the routes keep off, where nothing drawn stands.**
 *
 * The railway's corridor down the middle of the track, the cars' deck under
 * the ferris wheel: places a route must never send anybody across and nothing
 * may be put, though nothing she can see stands there to stop her — Jim's
 * ruling is that what stops her is something she can see, of its real height.
 * So a closure is a **sensor** in the physics world: her body, the crowd's
 * and every question a body asks pass through it (they ask past sensors), and
 * `Physics.groundClear` — the question a placement asks — sees it.
 */

/** How far under the ground a closure reaches, and how far over it where nothing caps it. */
const CLOSURE_BELOW = 3;
const CLOSURE_ABOVE = 30;
const _closeUp = /* @__PURE__ */ new Vector3();
const _closeAlong = /* @__PURE__ */ new Vector3();
const _closeAcross = /* @__PURE__ */ new Vector3();
const _closeBasis = /* @__PURE__ */ new Matrix4();
const _closeTurn = /* @__PURE__ */ new Quaternion();

/**
 * **A closure along the ground from `a` to `b`**, `half` either side of the
 * line and running `overrun` on past each end, from under the ground up to
 * `top` (world `y`: just under a bridge's deck, say) or, `null`, well over
 * anyone's head. Stood along the up at its middle, as the ground there is.
 */
export function closeTheRoute(
  physics: Physics,
  a: { readonly x: number; readonly z: number },
  b: { readonly x: number; readonly z: number },
  half: number,
  top: number | null,
  what: string,
  overrun = half,
): void {
  const midX = (a.x + b.x) / 2;
  const midZ = (a.z + b.z) / 2;
  const midY = terrainHeight(midX, midZ);
  upFor(midX, midY, midZ, _closeUp);
  _closeAlong.set(b.x - a.x, terrainHeight(b.x, b.z) - terrainHeight(a.x, a.z), b.z - a.z);
  _closeAlong.addScaledVector(_closeUp, -_closeAlong.dot(_closeUp));
  const length = _closeAlong.length();
  if (length < 1e-6) return;
  _closeAlong.multiplyScalar(1 / length);
  _closeAcross.crossVectors(_closeAlong, _closeUp);
  _closeBasis.makeBasis(_closeAlong, _closeUp, _closeAcross);
  _closeTurn.setFromRotationMatrix(_closeBasis);
  const above = top === null ? CLOSURE_ABOVE : top - midY;
  if (!(above > -CLOSURE_BELOW)) return;
  const middle = (above - CLOSURE_BELOW) / 2;
  physics.addStatic(
    physics.R.ColliderDesc.cuboid(length / 2 + overrun, (above + CLOSURE_BELOW) / 2, half)
      .setTranslation(midX + _closeUp.x * middle, midY + _closeUp.y * middle, midZ + _closeUp.z * middle)
      .setRotation(_closeTurn)
      .setSensor(true),
    what,
  );
}

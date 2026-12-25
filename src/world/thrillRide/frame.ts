import { Group, Vector3 } from 'three';
import { PARK_LAYOUT } from '../parkLayout';
import { standOnSphere, terrainHeight, upAt } from '../terrain';
import type { AnchorId } from '../anchors';

/**
 * **A big ride's own frame**: one rigid piece standing square to the planet at
 * the middle of its plot, +z towards the path. The track inside it is exactly
 * as designed in every park — a loop bent over a sphere is no longer the loop
 * the train was run round — and only what stands on the lawn reaches down to
 * the ground as it curves away ({@link groundUnder}).
 */
export function rideFrame(id: AnchorId, middle: { readonly x: number; readonly z: number }): Group {
  const plot = PARK_LAYOUT.entries.get(id);
  if (!plot) throw new Error(`rideFrame: the park has no plot '${id}'`);
  const root = new Group();
  root.position.set(plot.x, terrainHeight(plot.x, plot.z), plot.z);
  root.rotation.y = Math.atan2(plot.entranceX - plot.x, plot.entranceZ - plot.z);
  standOnSphere(root);
  const frame = new Group();
  frame.position.set(-middle.x, 0, -middle.z);
  root.add(frame);
  root.updateMatrixWorld(true);
  return frame;
}

const _at = /* @__PURE__ */ new Vector3();
const _up = /* @__PURE__ */ new Vector3();

/** The height of the lawn, in the ride's own frame, under its point (x, z). */
export function groundUnder(frame: Group, x: number, z: number): number {
  let y = 0;
  // Down the frame's own up, which leans a little from the column terrainHeight measures: a few steps settle it.
  for (let i = 0; i < 6; i += 1) {
    frame.localToWorld(_at.set(x, y, z));
    const off = _at.y - terrainHeight(_at.x, _at.z);
    upAt(_at.x, _at.y, _at.z, _up);
    y -= off * _up.y;
  }
  return y;
}

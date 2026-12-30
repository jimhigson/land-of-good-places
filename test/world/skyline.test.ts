/**
 * **What the hills hide from the eye** (`src/world/horizon.ts`): nothing that
 * could be seen may be hidden, so each thing it hides is looked at again along
 * straight lines, over the ground itself; and it must hide a good deal, or it
 * is not worth asking.
 */
import '../shippedPark';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createRandom } from '../../src/core/mathUtils';
import { HorizonEye } from '../../src/world/horizon';
import { altitudeAt, terrainHeight } from '../../src/world/terrain';

/** Does a straight line from `eye` to `to` stay above the grass? */
function seen(eye: Vector3, to: Vector3): boolean {
  const steps = Math.ceil(eye.distanceTo(to) / 0.5);
  const p = new Vector3();
  for (let i = 1; i < steps; i += 1) {
    p.lerpVectors(eye, to, i / steps);
    if (altitudeAt(p.x, p.y, p.z) < 0) return false;
  }
  return true;
}

describe('the hills and the horizon', () => {
  it('hides nothing she could see, and a good part of what she could not', () => {
    const random = createRandom(20261230);
    const horizon = new HorizonEye();
    let behind = 0;
    let hidden = 0;
    const wrong: string[] = [];
    for (let view = 0; view < 300; view += 1) {
      const x = (random() - 0.5) * 180;
      const z = (random() - 0.5) * 180;
      const eye = new Vector3(x, terrainHeight(x, z) + 1.5 + random() * 8, z);
      horizon.set(eye);
      for (let k = 0; k < 60; k += 1) {
        const px = (random() - 0.5) * 180;
        const pz = (random() - 0.5) * 180;
        const radius = 0.2 + random() * 2.5;
        const item = new Vector3(px, terrainHeight(px, pz) + radius, pz);
        const isHidden = horizon.hidesSphere(item.x, item.y, item.z, radius);
        // Its middle, and round the edge of it as the eye sees it.
        const along = item.clone().sub(eye).normalize();
        const side = new Vector3(0, 1, 0).cross(along).normalize(); // flat-ok: any axis across the line of sight will do, to go round the ball's edge
        const up = along.clone().cross(side);
        let any = false;
        for (let a = 0; a < 17 && !any; a += 1) {
          const to = item.clone();
          if (a > 0) to.addScaledVector(side, Math.cos((a * Math.PI) / 8) * radius).addScaledVector(up, Math.sin((a * Math.PI) / 8) * radius);
          any = seen(eye, to);
        }
        if (!any) behind += 1;
        if (isHidden) hidden += 1;
        if (isHidden && any) wrong.push(`from (${eye.toArray().map((v) => v.toFixed(1))}): ${radius.toFixed(1)} m at (${item.toArray().map((v) => v.toFixed(1))})`);
      }
    }
    process.stderr.write(`[skyline] of ${behind} things behind the ground, ${hidden} are left out\n`);
    expect(wrong).toEqual([]);
    expect(hidden).toBeGreaterThan(0.6 * behind);
  });
});

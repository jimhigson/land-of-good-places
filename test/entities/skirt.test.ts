import { beforeAll, describe, expect, it } from 'vitest';
import { Mesh, Vector3 } from 'three';

/** Her legs and the shorts under it stay inside her skirt, however she stands. */
beforeAll(async () => {
  const headlessCanvas = '../../scripts/headless-canvas.mjs';
  await import(/* @vite-ignore */ headlessCanvas);
});

/** How far her legs may show through the cloth, metres. */
const TRIFLE = 0.03;

async function through(left: number, right: number): Promise<number> {
  const { createKid } = await import('../../src/art/models/kid.ts');
  const kid = createKid({ seasonalHat: false, backpack: false, clothes: { shirt: 'plain', name: '', skirt: 0x9b7bea } });
  kid.limbs.leftLeg.rotation.x = left;
  kid.limbs.rightLeg.rotation.x = right;
  kid.root.updateMatrixWorld(true);
  const skirt = kid.root.getObjectByName('skirt') as Mesh;
  const at = new Vector3();
  let worst = 0;
  for (const leg of [kid.limbs.leftLeg, kid.limbs.rightLeg]) {
    leg.traverse((part) => {
      // The leg itself: a foot is below the hem, or in front of it when she sits.
      if (!(part instanceof Mesh) || !part.visible || !/leg/i.test(part.name)) return;
      const points = part.geometry.attributes.position!;
      for (let i = 0; i < points.count; i += 1) {
        skirt.worldToLocal(part.localToWorld(at.fromBufferAttribute(points, i)));
        if (at.y < -0.165 || at.y > 0.05) continue; // flat-ok: heights in the skirt's own space, from her hips
        // The lining's radius at this height (`skirt.ts`'s ROWS).
        const radius = 0.33 + ((0.05 - at.y) / 0.215) * 0.065;
        worst = Math.max(worst, Math.hypot(at.x, at.z / 0.94) - radius);
      }
    });
  }
  return worst;
}

describe('a skirt', () => {
  it.each([
    ['standing', 0, 0],
    ['walking', -0.68, 0.68],
    ['running', 0.85, -0.85],
  ])('hides her legs %s', async (_, left, right) => {
    expect(await through(left, right)).toBeLessThan(TRIFLE);
  });
});

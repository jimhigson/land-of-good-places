import { beforeAll, describe, expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import '../../scripts/headless-canvas.mjs';
import { createKid, type KidHandle } from '../../src/art/models/kid.ts';
import { WHEELCHAIR_GLB } from '../../src/art/models/wheelchair.ts';
import { BACKPACK_KINDS } from '../../src/state/types.ts';

/** Her bag keeps off the number on her football shirt, on foot and in her wheelchair (Jim, 30 December 2026). */
beforeAll(() => WHEELCHAIR_GLB.load());

const bagOf = (kid: KidHandle): Box3 => {
  kid.root.updateMatrixWorld(true);
  const box = new Box3();
  for (const { mesh, kinds } of kid.backpackParts) if (mesh.visible && kinds.length < BACKPACK_KINDS.length) box.expandByObject(mesh, true);
  return box;
};
const mouthOf = (kid: KidHandle): Vector3 => kid.backpackAnchor.getWorldPosition(new Vector3());
const clothes = { shirt: 'football', name: 'Wren', number: 88, skirt: null } as const;

describe.each(BACKPACK_KINDS)('the %s bag and the number', (kind) => {
  it('hangs to one side on the back of her chair, off the ground, with its mouth over it', () => {
    const bag = bagOf(createKid({ backpackKind: kind, wheelchair: true, clothes }));
    // The number is on the other half of the backrest.
    expect(bag.min.x).toBeGreaterThan(-0.06);
    expect(bag.max.x).toBeLessThan(0.42);
    expect(bag.min.y).toBeGreaterThan(0.15); // flat-ok: a child alone in a test, upright at the origin
    const mouth = mouthOf(createKid({ backpackKind: kind, wheelchair: true, clothes }));
    expect(mouth.x).toBeGreaterThan(bag.min.x);
    expect(mouth.x).toBeLessThan(bag.max.x);
  });
  it('goes back to where it hangs on foot when she leaves her chair, and when she changes to it', () => {
    const want = bagOf(createKid({ backpackKind: kind, clothes }));
    const left = createKid({ backpackKind: kind, wheelchair: true, clothes });
    left.wheelchair!.setOut(false);
    const changed = createKid({ backpackKind: kind === 'satchel' ? 'ripikaHead' : 'satchel', backpackKinds: BACKPACK_KINDS, clothes });
    changed.setBackpackKind(kind);
    for (const got of [bagOf(left), bagOf(changed)]) {
      expect(got.min.distanceTo(want.min)).toBeLessThan(1e-6);
      expect(got.max.distanceTo(want.max)).toBeLessThan(1e-6);
    }
  });
});

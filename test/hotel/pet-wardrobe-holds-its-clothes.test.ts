import { describe, expect, it } from 'vitest';
import { Box3, Mesh, Vector3, type Object3D } from 'three';

// The authored clothes paint nothing, but the wardrobe's toon materials want a canvas.
const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';
await import(/* @vite-ignore */ HEADLESS_CANVAS);
const { loadPetClothes, PET_CLOTHES } = await import('../../src/art/models/petClothes.ts');
const { isOutlineMesh } = await import('../../src/art/style/materials.ts');
const { petWardrobe } = await import('../../src/world/hotel/dressing.ts');
const { SUITE_PET_WARDROBE, SUITE_PET_WARDROBE_FRONT_Z, SUITE_PET_WARDROBE_DOOR_REACH, petWardrobeFootprint } = await import(
  '../../src/world/hotel/layout.ts'
);
const { PetWardrobeErrands } = await import('../../src/world/hotel/petWardrobe.ts');
const { gameStore } = await import('../../src/state/index.ts');
const { shopItem } = await import('../../src/world/building/shops/catalogue.ts');

/**
 * **What hangs in the pets' wardrobe stays in it** (Dec 2026).
 *
 * The wardrobe shows the very garments a pet comes away wearing
 * (`displayGarment`), so when the authored clothes replaced the primitive
 * stand-ins they brought their own sizes with them — and a shoe stood with its
 * toe out through the wardrobe's side, where a child looking in sees it poke
 * through the wood. Nothing measured it: the wardrobe was built for the stand-ins
 * and the clothes were fitted to the pets.
 *
 * So: every garment it shows, authored, lies inside the cabinet — between its
 * two sides, off the floor, under its top, in front of its back and no further
 * out than its open doors reach. Measured on the drawn meshes, not the ink
 * hulls round them (an outline is meant to stand proud).
 */

/**
 * Where a garment is drawn, in the world: every vertex of its meshes, not of
 * the ink hulls round them. (`Box3.expandByObject` would walk into each mesh's
 * outline child too, and a box turned with a tilted mesh overstates it.)
 */
function drawnBox(root: Object3D): Box3 {
  const box = new Box3();
  const point = new Vector3();
  root.updateWorldMatrix(true, true);
  root.traverse((object) => {
    if (!(object instanceof Mesh) || isOutlineMesh(object)) return;
    const position = object.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) box.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld));
  });
  return box;
}

describe("the pets' wardrobe", () => {
  it('holds every garment it shows inside its own sides, floor, back and doors', async () => {
    await loadPetClothes();
    expect(PET_CLOTHES.loaded, 'the authored clothes loaded').not.toBeNull();

    const { model } = petWardrobe();
    const w = SUITE_PET_WARDROBE;
    const foot = petWardrobeFootprint();
    const ox = (foot.minX + foot.maxX) / 2;
    const oz = (foot.minZ + foot.maxZ) / 2;
    const centreX = w.x - ox;
    const inside = w.width / 2 - w.panel;
    const room = {
      minX: centreX - inside,
      maxX: centreX + inside,
      minY: 0,
      maxY: w.height,
      minZ: w.backZ - oz + w.panel,
      maxZ: SUITE_PET_WARDROBE_FRONT_Z - oz + SUITE_PET_WARDROBE_DOOR_REACH,
    };

    const garments = model.children.filter((child) => !child.name.startsWith('hotel.petWardrobe.'));
    const out: string[] = [];
    for (const garment of garments) {
      const box = drawnBox(garment);
      const over = [
        ['past its left side', room.minX - box.min.x],
        ['past its right side', box.max.x - room.maxX],
        // flat-ok: the wardrobe's own frame — `petWardrobe()` is never placed in a suite here
        ['under the floor', room.minY - box.min.y],
        // flat-ok: the wardrobe's own frame, as the line above
        ['over its top', box.max.y - room.maxY],
        ['into its back', room.minZ - box.min.z],
        ['past its doors', box.max.z - room.maxZ],
      ] as const;
      for (const [where, by] of over) {
        if (by > 1e-4) out.push(`${garment.name} ${(by * 1000).toFixed(0)} mm ${where}`);
      }
    }
    process.stderr.write(`pet wardrobe: measured ${garments.length} garments against its inside\n`);
    expect(garments.length, 'garments shown').toBeGreaterThan(10);
    expect(out, 'garments sticking out of the wardrobe').toEqual([]);
  });
});

describe('pets taking turns at their wardrobe', () => {
  // One went and her other pet stood bare for as long as anyone watched (Jim's
  // family, 29 Dec 2026): a pause of up to half a minute followed every errand.
  it('dresses every pet with her, one that cannot get there no hindrance, within half a minute each', () => {
    const pets = ['pet.ripika', 'pet.kitten', 'pet.puff', 'pet.snakeMint'].map((id) => gameStore.givePetOnce(shopItem(id)!));
    const stuck = pets[1]!;
    let at: string | null = null;
    const parade = {
      petsInLine: () => pets.filter((pet) => pet.uid !== at).map((pet) => ({ uid: pet.uid, itemId: pet.id, x: 0, z: 0 })),
      sendPetToPlace: (uid: string) => ((at = uid), true),
      petAtPlace: (uid: string) => uid === at && uid !== stuck.uid,
      callPetBack: () => void (at = null),
    };
    const errands = new PetWardrobeErrands({ x: 0, y: 0, z: 0, facing: 0 }, { minX: -1, maxX: 1, minZ: -1, maxZ: 1 });
    const bare = () => pets.filter((pet) => !gameStore.get().inventory.find((item) => item.uid === pet.uid)?.outfit);
    for (let t = 0; t < 30 * pets.length; t += 0.1) errands.update(0.1, parade, 0, 0);
    expect(bare().map((pet) => pet.id)).toEqual([stuck.id]);
  });
});

import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { PickBoxes } from '../src/world/pickBox.ts';
import { highlightInstance, highlightObject } from '../src/world/highlight.ts';

/**
 * `world/pickBox.ts` — what a selectable's pick box covers (#797), without a
 * park: the rules `Selection` rays against, one at a time. The park-wide
 * consequence (taps on open ground walk her) is `check:tap-open-ground`.
 */

const material = new MeshBasicMaterial();
const cube = (size: number): Mesh => new Mesh(new BoxGeometry(size, size, size), material);

function thingAt(x: number, z: number): Group {
  const group = new Group();
  group.add(cube(2));
  group.position.set(x, 1, z);
  group.updateMatrixWorld(true);
  return group;
}

const centre = (box: { getCenter(out: Vector3): Vector3 }): Vector3 => box.getCenter(new Vector3());

describe('PickBoxes', () => {
  it('boxes the target where it stands', () => {
    const box = new PickBoxes().boxFor(highlightObject(thingAt(10, -4)));
    expect(box).not.toBeNull();
    expect(box!.min.toArray()).toEqual([9, 0, -5]);
    expect(box!.max.toArray()).toEqual([11, 2, -3]);
  });

  it('follows a target that has moved since it was measured', () => {
    // The old cache kept the first box for good: a wandering pet first
    // pointed at in one corner of the castle kept its box in that corner.
    const boxes = new PickBoxes();
    const pet = thingAt(0, 0);
    const target = highlightObject(pet);
    expect(centre(boxes.boxFor(target)!).x).toBeCloseTo(0);

    pet.position.x = 6;
    pet.updateMatrixWorld(true);
    expect(centre(boxes.boxFor(target)!).x).toBeCloseTo(6);
  });

  it('keeps the box of a target that has not moved', () => {
    const boxes = new PickBoxes();
    const target = highlightObject(thingAt(3, 3));
    const first = boxes.boxFor(target);
    expect(boxes.boxFor(target)).toBe(first);
  });

  it('covers everything under the target — so nothing placed elsewhere may hang there', () => {
    // The shape of #797: a child of the booth's group parked on somebody's
    // head across the park. The box cannot tell it from a part, which is why
    // the rule lives with the owner rather than in the measurement: such a
    // thing hangs from a root of its own (`FacePaintStall.npcDecalRoot`).
    const booth = thingAt(0, 0);
    const decal = cube(0.5);
    decal.position.set(40, 0, 30);
    booth.add(decal);
    booth.updateMatrixWorld(true);
    const box = new PickBoxes().boxFor(highlightObject(booth))!;
    expect(box.max.x).toBeGreaterThan(40);

    const own = new Group();
    own.add(decal);
    own.updateMatrixWorld(true);
    const honest = new PickBoxes().boxFor(highlightObject(booth))!;
    expect(honest.max.x).toBe(1);
  });

  it('has no box for an instance: its zone sphere picks it', () => {
    const flowers = new InstancedMesh(new BoxGeometry(0.2, 0.2, 0.2), material, 3);
    expect(new PickBoxes().boxFor(highlightInstance(flowers, 1))).toBeNull();
  });

  it('measures a target that was empty again, rather than leaving it boxless', () => {
    const boxes = new PickBoxes();
    const late = new Group();
    late.updateMatrixWorld(true);
    const target = highlightObject(late);
    expect(boxes.boxFor(target)).toBeNull();

    late.add(cube(2));
    late.updateMatrixWorld(true);
    expect(boxes.boxFor(target)).not.toBeNull();
  });
});

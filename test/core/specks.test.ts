import { AdditiveBlending, BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, type Material } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { LEVEL_SLACK, REFERENCE_HEIGHT_PX } from '../../src/core/detail';
import { ItemCull, SPECK_LEAST_PX, SPECK_PX } from '../../src/world/itemCull';

/** What is too small on the screen is drawn in no pass: `ItemCull.isSpeck`. */
describe('specks', () => {
  const lens = new PerspectiveCamera(50, 0.46, 0.1, 5000).projectionMatrix.elements[5]!;
  const cull = new ItemCull(true);

  beforeEach(() => {
    cull.mainView.lens = lens;
    cull.mainView.w.set([0, 0, -1, 0]);
  });

  const box = (material: Material = new MeshStandardMaterial()): Mesh => new Mesh(new BoxGeometry(0.2, 0.2, 0.2), material);
  /** Whether `mesh` is a speck where its shape is `px` in radius on the phone. */
  const at = (mesh: Mesh, px: number, side = -1): boolean => {
    mesh.geometry.computeBoundingSphere();
    mesh.position.z = (side * mesh.geometry.boundingSphere!.radius * lens * REFERENCE_HEIGHT_PX) / 2 / px;
    mesh.updateMatrixWorld();
    cull.frame += 1;
    return cull.isSpeck(mesh);
  };

  it('leaves out what is under three pixels across, and nothing bigger', () => {
    expect(at(box(), SPECK_PX * 1.01)).toBe(false);
    expect(at(box(), SPECK_PX * 0.99)).toBe(true);
  });

  it('brings a thing back only once it is clearly bigger, so it does not blink', () => {
    const mesh = box();
    expect(at(mesh, SPECK_PX * 0.99)).toBe(true);
    expect(at(mesh, SPECK_PX * 1.05)).toBe(true);
    expect(at(mesh, SPECK_PX * LEVEL_SLACK * 1.01)).toBe(false);
    expect(at(mesh, SPECK_PX * 1.05)).toBe(false);
  });

  it('keeps lights, and the parts of a child, down to one pixel', () => {
    const kid = new Group();
    kid.name = 'kid';
    const hand = box();
    kid.add(hand);
    for (const mesh of [box(new MeshStandardMaterial({ emissive: 0xffeeaa })), box(new MeshStandardMaterial({ blending: AdditiveBlending })), hand]) {
      expect(at(mesh, SPECK_PX * 0.9)).toBe(false);
      expect(at(mesh, SPECK_LEAST_PX * 0.9)).toBe(true);
    }
  });

  it('goes by size alone: a thing behind her, whose shadow may be in the picture, is judged the same', () => {
    expect(at(box(), SPECK_PX * 1.01, 1)).toBe(false);
    expect(at(box(), SPECK_PX * 0.99, 1)).toBe(true);
  });

  it('measures every instance together, and leaves alone a thing whose bound is not to be trusted', () => {
    const many = new InstancedMesh(new BoxGeometry(0.2, 0.2, 0.2), new MeshStandardMaterial(), 2);
    many.setMatrixAt(0, new Matrix4());
    many.setMatrixAt(1, new Matrix4().makeTranslation(50, 0, 0));
    many.computeBoundingSphere();
    expect(at(many, SPECK_LEAST_PX * 0.5)).toBe(false);
    const flown = box();
    flown.frustumCulled = false;
    expect(at(flown, SPECK_LEAST_PX * 0.5)).toBe(false);
  });
});

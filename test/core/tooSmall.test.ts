import { AdditiveBlending, BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, type Material } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { LEVEL_SLACK, REFERENCE_HEIGHT_PX } from '../../src/core/detail';
import { lightUp } from '../../src/core/rainbowBand';
import { TOO_SMALL_PX, UNSEEN_PX } from '../../src/core/tooSmall';
import { ItemCull } from '../../src/world/itemCull';

/** What is too small on the screen is drawn in no pass: `ItemCull.isTooSmall`. */
describe('too small to draw', () => {
  const lens = new PerspectiveCamera(50, 0.46, 0.1, 5000).projectionMatrix.elements[5]!;
  const cull = new ItemCull(true);

  beforeEach(() => {
    cull.mainView.lens = lens;
    cull.mainView.w.set([0, 0, -1, 0]);
  });

  const box = (material: Material = new MeshStandardMaterial()): Mesh => new Mesh(new BoxGeometry(0.2, 0.2, 0.2), material);
  /** Whether `mesh` is too small to draw where its shape is `px` in radius on the phone. */
  const at = (mesh: Mesh, px: number, side = -1): boolean => {
    mesh.geometry.computeBoundingSphere();
    mesh.position.z = (side * mesh.geometry.boundingSphere!.radius * lens * REFERENCE_HEIGHT_PX) / 2 / px;
    mesh.updateMatrixWorld();
    cull.frame += 1;
    return cull.isTooSmall(mesh);
  };

  it('leaves out what is under the limit, and nothing bigger', () => {
    expect(at(box(), TOO_SMALL_PX * 1.01)).toBe(false);
    expect(at(box(), TOO_SMALL_PX * 0.99)).toBe(true);
  });

  it('brings a thing back only once it is clearly bigger, so it does not blink', () => {
    const mesh = box();
    expect(at(mesh, TOO_SMALL_PX * 0.99)).toBe(true);
    expect(at(mesh, TOO_SMALL_PX * 1.05)).toBe(true);
    expect(at(mesh, TOO_SMALL_PX * LEVEL_SLACK * 1.01)).toBe(false);
    expect(at(mesh, TOO_SMALL_PX * 1.05)).toBe(false);
  });

  it('keeps lights until they cannot be seen at all', () => {
    for (const mesh of [box(new MeshStandardMaterial({ emissive: 0xffeeaa })), box(new MeshStandardMaterial({ blending: AdditiveBlending }))]) {
      expect(at(mesh, TOO_SMALL_PX * 0.9)).toBe(false);
      expect(at(mesh, UNSEEN_PX * 0.9)).toBe(true);
    }
  });

  it('leaves out a child built of parts whole, never her hands before her head', () => {
    const kid = new Group();
    kid.name = 'kid';
    const hand = new Mesh(new BoxGeometry(0.2, 0.2, 0.2), new MeshStandardMaterial());
    const body = new Mesh(new BoxGeometry(0.5, 2, 0.5), new MeshStandardMaterial());
    kid.add(hand, body);
    kid.updateMatrixWorld();
    const kidAt = (px: number): boolean[] => {
      kid.position.z = -(1 * lens * REFERENCE_HEIGHT_PX) / 2 / px;
      kid.updateMatrixWorld();
      cull.frame += 1;
      return [cull.isTooSmall(hand), cull.isTooSmall(body)];
    };
    expect(kidAt(TOO_SMALL_PX * 1.2)).toEqual([false, false]);
    expect(kidAt(TOO_SMALL_PX * 0.98)).toEqual([true, true]);
  });

  it('goes by size alone: a thing behind her, whose shadow may be in the picture, is judged the same', () => {
    expect(at(box(), TOO_SMALL_PX * 1.01, 1)).toBe(false);
    expect(at(box(), TOO_SMALL_PX * 0.99, 1)).toBe(true);
  });

  it('never leaves out what the rainbow is round', () => {
    const mesh = box();
    lightUp('test', [{ object: mesh }]);
    expect(at(mesh, TOO_SMALL_PX * 0.5)).toBe(false);
    lightUp('test', []);
    expect(at(mesh, TOO_SMALL_PX * 0.5)).toBe(true);
  });

  it('measures the biggest and nearest of many of a thing, and leaves alone a thing whose bound is not to be trusted', () => {
    const many = new InstancedMesh(new BoxGeometry(0.2, 0.2, 0.2), new MeshStandardMaterial(), 2);
    many.setMatrixAt(0, new Matrix4());
    many.setMatrixAt(1, new Matrix4().makeScale(5, 5, 5).setPosition(0.5, 0, 0));
    many.computeBoundingSphere();
    expect(at(many, TOO_SMALL_PX * 0.25)).toBe(false);
    expect(at(many, TOO_SMALL_PX * 0.15)).toBe(true);
    const flown = box();
    flown.frustumCulled = false;
    expect(at(flown, UNSEEN_PX * 0.5)).toBe(false);
  });
});

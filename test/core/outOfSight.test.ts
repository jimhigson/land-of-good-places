import { BoxGeometry, DirectionalLight, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, PointLight, Scene, type Light, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { shippedPlan } from '../shippedPlan';

// What is behind the grass is asked of the ground, which a park shapes.
await shippedPlan();
const { ItemCull } = await import('../../src/world/itemCull');

/** A whole group a pass cannot see is out of the scene for that pass, and only for it: `ItemCull`'s `Whole`. */
describe('out of sight', () => {
  const scene = new Scene();
  const booth = (z: number): Group => {
    const group = new Group();
    for (let k = 0; k < 5; k += 1) group.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
    group.position.set(0, 0, z);
    scene.add(group);
    return group;
  };
  const ahead = booth(-20), behind = booth(20), hidden = booth(25), lit = booth(30), placed = booth(35);
  hidden.visible = false;
  lit.add(new PointLight());
  // One of the park's own groups: `visible` there takes it out of the scene, and must not be written.
  let writes = 0;
  Object.defineProperty(placed, 'visible', { configurable: true, get: () => true, set: () => void (writes += 1) });

  // Behind the booth behind her, low enough to throw its shadow past her into the picture.
  const sun = new DirectionalLight();
  sun.position.set(0, 12, 60);
  sun.target.position.set(0, 0, 20);
  sun.castShadow = true;
  scene.add(sun, sun.target);

  const camera = new PerspectiveCamera(50, 0.5, 0.1, 500);
  let inShadowPass: boolean[] = [];
  const renderer = {
    getContext: () => ({}),
    info: {},
    properties: {},
    extensions: { has: () => false },
    renderBufferDirect: () => undefined,
    shadowMap: { render: () => void (inShadowPass = [ahead, behind].map((group) => group.visible)) },
  } as unknown as WebGLRenderer;
  const cull = new ItemCull(true, undefined, true);
  scene.updateMatrixWorld();

  it('leaves out what is behind her, and puts it back', () => {
    // The first frame files the scene, and finds its groups at the end of it.
    for (let k = 0; k < 2; k += 1) {
      cull.apply(scene, camera, renderer);
      expect([ahead.visible, behind.visible, hidden.visible, lit.visible]).toEqual([true, false, false, true]);
      expect(placed.children.every((child) => child.visible)).toBe(false);
      cull.restore();
      expect([ahead.visible, behind.visible, hidden.visible, lit.visible]).toEqual([true, true, false, true]);
      expect(placed.children.every((child) => child.visible)).toBe(true);
    }
    expect(writes).toBe(0);
  });

  it('asks each shadow pass for itself', () => {
    cull.apply(scene, camera, renderer);
    (renderer.shadowMap.render as unknown as (lights: Light[], scene: Scene, camera: PerspectiveCamera) => void)([sun], scene, camera);
    expect(inShadowPass).toEqual([false, true]);
    expect([ahead.visible, behind.visible]).toEqual([true, false]);
    cull.restore();
  });

  // The moon's map is drawn every other frame while the park's lights have maps of
  // their own (`BulbLight`), and is read through this matrix until it is drawn again:
  // moved with her as she hopped, it striped the ground every other frame.
  it('leaves the matrix a shadow map is read through to whoever draws the map', () => {
    const drawn = sun.shadow.matrix.clone();
    sun.position.y += 0.1;
    sun.updateMatrixWorld();
    cull.apply(scene, camera, renderer);
    (renderer.shadowMap.render as unknown as (lights: Light[], scene: Scene, camera: PerspectiveCamera) => void)([sun], scene, camera);
    cull.restore();
    expect(sun.shadow.matrix.elements).toEqual(drawn.elements);
  });

  it('draws a group part by part once one of its parts has moved', () => {
    behind.children[0]!.position.set(0, 0, -40);
    scene.updateMatrixWorld();
    cull.apply(scene, camera, renderer);
    expect(behind.visible).toBe(true);
    cull.restore();
  });
});

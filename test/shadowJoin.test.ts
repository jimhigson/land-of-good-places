import { BoxGeometry, DoubleSide, FrontSide, InstancedMesh, Matrix4, Mesh, MeshDepthMaterial, Scene, type BatchedMesh, type BufferAttribute, type DataTexture } from 'three';
import { describe, expect, it } from 'vitest';
import { ShadowJoin } from '../src/world/shadowJoin';

type Inner = BatchedMesh & { _multiDrawStarts: Int32Array; _multiDrawCounts: Int32Array; _multiDrawCount: number; _matricesTexture: DataTexture; _indirectTexture: DataTexture };

describe('the shadow map in one draw', () => {
  for (const side of [FrontSide, DoubleSide]) {
    it(`draws the corners it was given, where they stand (side ${side})`, () => {
      const join = new ShadowJoin();
      const scene = new Scene();
      const material = new MeshDepthMaterial({ side });
      const box = new Mesh(new BoxGeometry(2, 4, 6));
      box.position.set(5, 1, -3);
      box.updateMatrixWorld();
      const index = box.geometry.index as BufferAttribute;
      const take = (): boolean => join.take(box.geometry, index, material, box, [0], [index.count], 1, 0, index.count);
      join.begin(scene);
      // Copied this frame, joined from the next: the card gets a buffer once a frame.
      expect(take()).toBe(false);
      join.end();
      join.begin(scene);
      expect(take()).toBe(true);
      const mesh = scene.children.find((child) => join.owns(child) && join.ready(child)) as Inner;
      expect(mesh._multiDrawCount).toBe(1);
      expect(mesh._multiDrawCounts[0]).toBe(index.count);
      // Unmarked, a texture is never sent, and the card refuses the draw.
      expect(mesh._matricesTexture.version).toBeGreaterThan(0);
      expect(mesh._indirectTexture.version).toBeGreaterThan(0);
      expect([...(mesh._matricesTexture.image.data as unknown as Float32Array)].slice(0, 16)).toEqual(box.matrixWorld.elements);
      const at = mesh.geometry.index as BufferAttribute;
      const from = box.geometry.getAttribute('position');
      const to = mesh.geometry.getAttribute('position');
      const start = mesh._multiDrawStarts[0]! / 4;
      for (let c = 0; c < index.count; c += 1) {
        for (const get of ['getX', 'getY', 'getZ'] as const) expect(to[get](at.getX(start + c))).toBe(from[get](index.getX(c)));
      }
    });
  }

  // Twenty children in the park were drawn into the castle's shadow map, 600 m away.
  it('leaves out each one of many whose shadow is no use', () => {
    const join = new ShadowJoin();
    const scene = new Scene();
    const many = new InstancedMesh(new BoxGeometry(1, 1, 1), undefined, 3);
    [0, 600, 5].forEach((x, i) => many.setMatrixAt(i, new Matrix4().makeTranslation(x, 0, 0)));
    const index = many.geometry.index as BufferAttribute;
    const take = (): boolean => join.takeInstances(many.geometry, index, new MeshDepthMaterial(), many, 1, [0], [3], 0, index.count, (placed) => placed.elements[12]! < 100);
    for (let frame = 0; frame < 2; frame += 1) {
      join.begin(scene);
      expect(take()).toBe(frame === 1);
      if (frame === 0) join.end();
    }
    const mesh = scene.children.find((child) => join.owns(child) && join.ready(child)) as Inner;
    expect(mesh._multiDrawCount).toBe(2);
    expect([0, 1].map((k) => (mesh._matricesTexture.image.data as unknown as Float32Array)[k * 16 + 12])).toEqual([0, 5]);
  });
});

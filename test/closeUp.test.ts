import '../scripts/headless-canvas.mjs';
import { ConeGeometry, Mesh, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CLOSE_UP_OFF, CloseUp } from '../src/art/closeUp';
import { GLASSES_GLB } from '../src/art/models/glasses';
import { createKid, type KidHandle, type KidOptions } from '../src/art/models/kid';
import { WHEELCHAIR_GLB } from '../src/art/models/wheelchair';
import { disposeTree } from '../src/art/style/materials';
import { rounder } from '../src/core/rounder';
import { dressKid } from '../src/entities/kidDressing';
import { BACKPACK_KINDS, GLASSES_KINDS, HAIR_STYLES, SHOE_KINDS } from '../src/state/types';
import { SHOP_ITEMS } from '../src/world/building/shops/catalogue';

/** Her smooth self for a close-up (`src/art/closeUp.ts`), in everything she can wear. */
const LOOKS: readonly (readonly [string, KidOptions, { hatId?: string; glasses?: (typeof GLASSES_KINDS)[number] }])[] = [
  ...HAIR_STYLES.map((hairStyle) => [`hair ${hairStyle}`, { hairStyle }, {}] as const),
  ...BACKPACK_KINDS.map((backpackKind) => [`bag ${backpackKind}`, { backpackKind }, {}] as const),
  ...SHOE_KINDS.map((shoeKind) => [`shoes ${shoeKind}`, { shoeKind }, {}] as const),
  ...GLASSES_KINDS.map((glasses) => [`glasses ${glasses}`, {}, { glasses }] as const),
  ...SHOP_ITEMS.filter(({ id }) => id.startsWith('hat.')).map(({ id }) => [id, {}, { hatId: id }] as const),
  ['skirt', { clothes: { shirt: 'castle', name: 'Pip', skirt: 0xffffff } }, {}],
  ['wheelchair', { wheelchair: true }, {}],
];

const trianglesOf = (geometry: BufferGeometry): number => (geometry.index ?? geometry.getAttribute('position')).count / 3;
const drawn = (kid: KidHandle): Mesh[] => {
  const out: Mesh[] = [];
  kid.root.traverseVisible((node) => {
    if (node instanceof Mesh) out.push(node);
  });
  return out;
};

/** Edges with a triangle on one side only, by place: a hole, or the rim of something open. */
function openEdges(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position');
  const at = (i: number): string => [position.getX(i), position.getY(i), position.getZ(i)].map((v) => Math.round(v * 2e4)).join();
  const sides = new Map<string, number>();
  const corners = (geometry.index ?? position).count;
  for (let i = 0; i < corners; i += 3) {
    const tri = [0, 1, 2].map((k) => at(geometry.index ? geometry.index.getX(i + k) : i + k));
    if (new Set(tri).size < 3) continue;
    for (let k = 0; k < 3; k += 1) {
      const key = [tri[k]!, tri[(k + 1) % 3]!].sort().join('|');
      sides.set(key, (sides.get(key) ?? 0) + 1);
    }
  }
  return [...sides.values()].filter((n) => n === 1).length;
}

describe('her smooth shapes for a close-up', () => {
  beforeAll(() => Promise.all([GLASSES_GLB.load(), WHEELCHAIR_GLB.load()]));

  it('puts a ball within its tolerance of a true one', () => {
    const smooth = rounder(new SphereGeometry(0.66, 16, 8), 0.002)!;
    const [position, a, b] = [smooth.getAttribute('position'), new Vector3(), new Vector3()];
    let worst = 0;
    for (let i = 0; i < smooth.index!.count; i += 1) {
      const next = i % 3 === 2 ? i - 2 : i + 1;
      a.fromBufferAttribute(position, smooth.index!.getX(i));
      b.fromBufferAttribute(position, smooth.index!.getX(next));
      worst = Math.max(worst, 0.66 - a.add(b).multiplyScalar(0.5).length());
    }
    expect(worst).toBeLessThan(0.003);
  });

  it('leaves a point of five sides as it is, and rounds a cone of sixteen', () => {
    expect(rounder(new ConeGeometry(0.27, 0.2, 5), 0.0025)).toBeNull();
    expect(rounder(new ConeGeometry(0.27, 0.2, 16), 0.0025)).not.toBeNull();
  });

  it.each(LOOKS)('%s', (_name, options, wears) => {
    const kid = createKid({ seasonalHat: false, ...options });
    dressKid(kid, { facePaint: null, hatId: '', hatColour: null, glasses: null, keychainId: '', ...wears });
    const meshes = drawn(kid);
    const built = meshes.map((mesh) => mesh.geometry);
    const holes = built.map(openEdges);
    const closeUp = new CloseUp();
    // A frame at a time, and nothing changes until all of it can.
    let frames = 0;
    while (!closeUp.update(kid.root, 0)) {
      frames += 1;
      expect(meshes.every((mesh, i) => mesh.geometry === built[i]), 'changed before all of it was ready').toBe(true);
    }
    expect(frames).toBeGreaterThan(5);

    let triangles = 0;
    meshes.forEach((mesh, i) => {
      const smooth = mesh.geometry;
      triangles += trianglesOf(smooth);
      if (smooth === built[i]) return;
      for (const [name, { array }] of Object.entries(smooth.attributes)) expect(array.every(Number.isFinite), `${mesh.name} ${name}`).toBe(true);
      // Nothing has opened, and nothing has swollen: the bounds move by no more than a flat side was out.
      if (holes[i] === 0) expect(openEdges(smooth), `holes in ${mesh.name}`).toBe(0);
      smooth.computeBoundingSphere();
      built[i]!.computeBoundingSphere();
      expect(smooth.boundingSphere!.radius).toBeLessThan(built[i]!.boundingSphere!.radius * 1.12);
    });
    expect(triangles).toBeLessThan(36_000);

    // Given back exactly as she was.
    closeUp.end();
    expect(meshes.every((mesh, i) => mesh.geometry === built[i])).toBe(true);
    disposeTree(kid.root);
  });

  it('makes her ready for a cut without changing her, and has her smooth in the first frame of it', () => {
    const kid = createKid({ seasonalHat: false });
    const meshes = drawn(kid);
    const built = meshes.map((mesh) => mesh.geometry);
    const asBuilt = (): boolean => meshes.every((mesh, i) => mesh.geometry === built[i]);
    const closeUp = new CloseUp();
    while (!closeUp.prepare(kid.root, 0)) expect(asBuilt()).toBe(true);
    expect(asBuilt()).toBe(true);
    expect(closeUp.update(kid.root, 0)).toBe(true);
    expect(asBuilt()).toBe(false);
    closeUp.prepare(kid.root);
    expect(asBuilt()).toBe(true);
    closeUp.end();
    disposeTree(kid.root);
  });

  it('frees what it made when the last scene ends, and not before', () => {
    const kid = createKid({ seasonalHat: false });
    const [one, two] = [new CloseUp(CLOSE_UP_OFF), new CloseUp(CLOSE_UP_OFF)];
    one.update(kid.root, Infinity);
    const torso = kid.root.getObjectByName('torso') as Mesh;
    let freed = 0;
    torso.geometry.addEventListener('dispose', () => (freed += 1));
    one.end();
    expect(freed).toBe(0);
    two.end();
    expect(freed).toBe(1);
  });
});

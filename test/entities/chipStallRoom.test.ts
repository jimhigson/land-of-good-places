import '../../scripts/headless-canvas.mjs';
import { BufferGeometry, DoubleSide, InstancedMesh, Matrix4, Mesh, Raycaster, Vector3, type Material } from 'three';
import { expect, it } from 'vitest';
import { createChipStall } from '../../src/art/models/chipStall.ts';
import { createKeeper } from '../../src/art/models/keeper.ts';
import { KEEPER_ROUND, KEEPER_TOP } from '../../src/art/models/keeperSize.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { CHIP_KEEPER, CHIP_WINDOW } from '../../src/world/chipStall/dimensions.ts';
import { NECK, RIGHT_ROUND } from '../../src/world/KeeperFaces.ts';

/**
 * Jim, 27 Dec 2026: *"the stallkeeper for the chips is a head hidden inside the
 * booth, body intersecting it"*. Felt for in the drawn stall: a floor under all
 * of them at their feet, and from the line they turn on out to every point of
 * them, nothing.
 */
const AIR = 0.02;

const { root: stall, solids } = createChipStall();
stall.updateMatrixWorld(true);
for (const { mesh } of solids) (mesh.material as Material).side = DoubleSide;
const walls = solids.map(({ mesh }) => mesh);
const ray = new Raycaster();
const DOWN = new Vector3(0, -1, 0); // flat-ok: the stall's own frame
const firstHit = (from: Vector3, to: Vector3, past = 0): number | null => {
  const way = to.clone().sub(from);
  ray.set(from, way.clone().normalize());
  ray.far = way.length() + past;
  return ray.intersectObjects(walls, false)[0]?.distance ?? null;
};

it('a whole shopkeeper stands in the chips stall, and turns right round in it', () => {
  const keeper = createKeeper({ colour: 0x3f7fd0 });
  keeper.root.position.set(CHIP_KEEPER.x, CHIP_KEEPER.y, CHIP_KEEPER.z);
  const points: { readonly mesh: Mesh; readonly at: Vector3 }[] = [];
  keeper.root.traverseVisible((node) => {
    if (!(node instanceof Mesh)) return;
    const position = (node.geometry as BufferGeometry).getAttribute('position');
    for (let k = 0; k < (node instanceof InstancedMesh ? node.count : 1); k += 1) {
      const own = new Matrix4();
      if (node instanceof InstancedMesh) node.getMatrixAt(k, own);
      for (let i = 0; i < position.count; i += 1) points.push({ mesh: node, at: new Vector3().fromBufferAttribute(position, i).applyMatrix4(own) });
    }
  });
  expect(points.length).toBeGreaterThan(200);

  const [from, to] = RIGHT_ROUND;
  let lowest = Infinity;
  let highest = -Infinity;
  let widest = 0;
  const through = new Set<string>();
  for (let step = 0; step <= 48; step += 1) {
    const all = from - NECK + (step / 48) * (to - from + 2 * NECK);
    keeper.body.rotation.y = Math.max(from, Math.min(to, all));
    keeper.head.rotation.y = all - keeper.body.rotation.y;
    keeper.root.updateMatrixWorld(true);
    for (const { mesh, at } of points) {
      const point = mesh.localToWorld(at.clone());
      lowest = Math.min(lowest, point.y);
      highest = Math.max(highest, point.y);
      widest = Math.max(widest, Math.hypot(point.x - CHIP_KEEPER.x, point.z - CHIP_KEEPER.z)); // flat-ok: the stall's own frame
      if (firstHit(new Vector3(CHIP_KEEPER.x, point.y, CHIP_KEEPER.z), point, AIR) !== null) through.add(`${all.toFixed(1)} round, ${point.toArray().map((v) => v.toFixed(2)).join(', ')}`);
    }
  }
  expect([...through].slice(0, 3), 'a part of them goes through the stall').toEqual([]);

  expect(highest - lowest, 'taller than keeperSize.ts says').toBeLessThan(KEEPER_TOP);
  expect(widest, 'wider than keeperSize.ts says').toBeLessThan(KEEPER_ROUND);

  // The same for the biggest that says there may be. From over the top of them down to their feet, all across the round they turn in: one free height, and then the floor.
  const tip = lowest + KEEPER_TOP;
  for (let i = 0; i < 12; i += 1) {
    for (const r of [0.02, KEEPER_ROUND / 2, KEEPER_ROUND]) {
      const top = new Vector3(CHIP_KEEPER.x + Math.cos(i * 0.5236 + 0.1) * r, tip, CHIP_KEEPER.z + Math.sin(i * 0.5236 + 0.1) * r);
      ray.set(top, DOWN);
      ray.far = 10;
      const floor = tip - (ray.intersectObjects(walls, false)[0]?.distance ?? Infinity);
      expect(Math.abs(floor - lowest), `the floor under them at ${top.x.toFixed(2)}, ${top.z.toFixed(2)} is at ${floor.toFixed(2)}, their feet at ${lowest.toFixed(2)}`).toBeLessThan(0.03);
      for (let up = 0.05; up < KEEPER_TOP; up += 0.1) {
        const line = new Vector3(CHIP_KEEPER.x, lowest + up, CHIP_KEEPER.z);
        if (r === KEEPER_ROUND) expect(firstHit(line, top.clone().setY(line.y), AIR), `a wall ${up.toFixed(2)} over their feet`).toBeNull();
      }
    }
  }
});

it('no child fits through its window', () => {
  expect(CHIP_WINDOW.head - CHIP_WINDOW.sill).toBeLessThan(KID_HEIGHT - 0.3);
});

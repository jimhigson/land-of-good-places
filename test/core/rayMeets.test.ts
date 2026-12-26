import { BackSide, DoubleSide, FrontSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Raycaster, SphereGeometry, TorusKnotGeometry, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { Rng } from '../../src/core/mathUtils';
import { rayMeets } from '../../src/core/rayMeets';

/** three's own answer is the measure: a knot, a ball, a one-sided and an inside-out one, and instances, all turned and stretched. */
function scene(): Group {
  const root = new Group();
  const knot = new Mesh(new TorusKnotGeometry(2, 0.5, 90, 10), new MeshBasicMaterial({ side: DoubleSide }));
  const ball = new Mesh(new SphereGeometry(1.2, 20, 14), new MeshBasicMaterial({ side: FrontSide }));
  const shell = new Mesh(new SphereGeometry(1, 16, 12).toNonIndexed(), new MeshBasicMaterial({ side: BackSide }));
  const many = new InstancedMesh(new SphereGeometry(0.4, 8, 6), new MeshBasicMaterial(), 2);
  many.setMatrixAt(0, new Matrix4().makeTranslation(-6, 0, 0));
  many.setMatrixAt(1, new Matrix4().makeTranslation(-6, 3, 0));
  knot.rotation.set(0.4, 1.1, 0.2);
  knot.scale.set(1, 2, 0.7);
  ball.position.set(5, 1, 0);
  shell.position.set(0, 5, 2);
  root.add(knot, ball, shell, many);
  root.position.set(3, -2, 1);
  root.rotation.y = 0.7;
  root.updateMatrixWorld(true);
  return root;
}

test('it says what three says, ray by ray', () => {
  const root = scene();
  const rng = new Rng(20261226);
  const ray = new Raycaster();
  const to = new Vector3();
  let met = 0;
  for (let i = 0; i < 6000; i += 1) {
    const from = new Vector3(rng.range(-12, 12), rng.range(-12, 12), rng.range(-12, 12));
    to.set(rng.range(-6, 8), rng.range(-6, 6), rng.range(-5, 5)).sub(from);
    ray.near = rng.chance(0.2) ? 4 : 0;
    ray.far = to.length() * rng.range(0.4, 1.4);
    ray.set(from, to.normalize());
    const threes = ray.intersectObject(root, true).length > 0;
    if (threes) met += 1;
    expect(rayMeets(ray, root), `ray ${i}`).toBe(threes);
  }
  // Both answers are really asked for.
  expect(met).toBeGreaterThan(500);
  expect(met).toBeLessThan(5000);
});

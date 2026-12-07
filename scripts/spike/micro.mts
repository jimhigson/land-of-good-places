/** SPIKE: the controller's own cost, on nothing but a floor. */
import './rapier-node.mts';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { KinematicMover } from '../../src/physics/kinematicMover.ts';
import { FLAT_UP } from '../../src/entities/movement/gravity.ts';
await RAPIER.init();
function run(name: string, build: (w: RAPIER.World) => void, options: Record<string, unknown> = {}): void {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  build(world);
  world.step();
  const m = new KinematicMover(RAPIER, world, { radius: 0.62, height: 2.12, gravity: 17, jumpSpeed: 6.6, up: FLAT_UP, ...options });
  m.place(0, 3, 0);
  const v = new Vector3();
  const times: number[] = [];
  for (let f = 0; f < 6000; f += 1) {
    let a = Math.floor(f / 60) * 2.1;
    // Stay on the field: past 60 m out, head home.
    if (Math.hypot(m.feet.x, m.feet.z) > 60) a = Math.atan2(-m.feet.z, -m.feet.x);
    m.layOnGround(Math.cos(a), Math.sin(a), 7.4, v);
    const s = performance.now();
    m.step(1 / 60, v, f % 90 === 1);
    times.push(performance.now() - s);
  }
  const t = times.slice(3000).sort((p, q) => p - q);
  console.log(`${name} (ends at ${m.feet.x.toFixed(1)}, ${m.feet.y.toFixed(2)}, ${m.feet.z.toFixed(1)}, grounded ${m.grounded}): mean ${((t.reduce((p, q) => p + q, 0) / t.length) * 1000).toFixed(0)} us, median ${((t[t.length >> 1] as number) * 1000).toFixed(0)} us`);
  m.dispose();
}
run('one box floor', (w) => w.createCollider(RAPIER.ColliderDesc.cuboid(500, 1, 500).setTranslation(0, -1, 0)));
run('one box floor, snap off', (w) => w.createCollider(RAPIER.ColliderDesc.cuboid(500, 1, 500).setTranslation(0, -1, 0)), { snap: 0 });
run('heightfield 380x380 flat', (w) => {
  const n = 380;
  w.createCollider(RAPIER.ColliderDesc.heightfield(n, n, new Float32Array((n + 1) * (n + 1)), { x: 190, y: 1, z: 190 }, RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES));
});
run('heightfield 380x380 flat, no internal-edge fix', (w) => {
  const n = 380;
  w.createCollider(RAPIER.ColliderDesc.heightfield(n, n, new Float32Array((n + 1) * (n + 1)), { x: 190, y: 1, z: 190 }));
});
run('box floor + 3000 small hulls', (w) => {
  w.createCollider(RAPIER.ColliderDesc.cuboid(500, 1, 500).setTranslation(0, -1, 0));
  for (let i = 0; i < 3000; i += 1) {
    const x = ((i * 7919) % 200) - 100, z = ((i * 104729) % 200) - 100;
    if (Math.hypot(x, z) < 3) continue;
    w.createCollider(RAPIER.ColliderDesc.cuboid(0.4, 0.5, 0.4).setTranslation(x, 0.5, z));
  }
});
function gridMesh(n: number, size: number, height: (x: number, z: number) => number): [Float32Array, Uint32Array] {
  const v = new Float32Array((n + 1) * (n + 1) * 3);
  for (let i = 0; i <= n; i += 1) for (let j = 0; j <= n; j += 1) {
    const x = -size / 2 + (size * j) / n, z = -size / 2 + (size * i) / n;
    v.set([x, height(x, z), z], (i * (n + 1) + j) * 3);
  }
  const idx = new Uint32Array(n * n * 6);
  let k = 0;
  for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) {
    const a = i * (n + 1) + j, b = a + 1, c = a + n + 1, d = c + 1;
    idx.set([a, c, b, b, c, d], k);
    k += 6;
  }
  return [v, idx];
}
const hill = (x: number, z: number): number => Math.sin(x * 0.1) * 1.5 + Math.cos(z * 0.13) * 1.2;
run('trimesh 380x380 flat', (w) => { const [v, i] = gridMesh(380, 190, () => 0); w.createCollider(RAPIER.ColliderDesc.trimesh(v, i, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)); });
run('trimesh 380x380 hills', (w) => { const [v, i] = gridMesh(380, 190, hill); w.createCollider(RAPIER.ColliderDesc.trimesh(v, i, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)); });
run('heightfield 380x380 hills', (w) => {
  const n = 380; const h = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j += 1) for (let i = 0; i <= n; i += 1) h[i + j * (n + 1)] = hill(-95 + (190 * j) / n, -95 + (190 * i) / n);
  w.createCollider(RAPIER.ColliderDesc.heightfield(n, n, h, { x: 190, y: 1, z: 190 }, RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES));
});
run('heightfield 40x40 hills (4.75 m cells)', (w) => {
  const n = 40; const h = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j += 1) for (let i = 0; i <= n; i += 1) h[i + j * (n + 1)] = hill(-95 + (190 * j) / n, -95 + (190 * i) / n);
  w.createCollider(RAPIER.ColliderDesc.heightfield(n, n, h, { x: 190, y: 1, z: 190 }, RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES));
});

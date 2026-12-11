import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
function bench(statics: number, movers: number, frames = 600) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  for (let i = 0; i < statics; i += 1) {
    const x = (i % 100) * 3 - 150;
    const z = Math.floor(i / 100) * 3 - 150;
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5).setTranslation(x, 0.5, z));
  }
  const bodies: RAPIER.RigidBody[] = [];
  for (let i = 0; i < movers; i += 1) {
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(i, 2, 0));
    world.createCollider(RAPIER.ColliderDesc.capsule(0.44, 0.62), b);
    bodies.push(b);
  }
  world.step();
  const t: number[] = [];
  for (let f = 0; f < frames; f += 1) {
    for (let i = 0; i < bodies.length; i += 1) bodies[i]!.setNextKinematicTranslation({ x: i + Math.sin(f / 30), y: 2, z: f * 0.01 });
    const s = performance.now();
    world.step();
    t.push(performance.now() - s);
  }
  t.sort((a, b) => a - b);
  const mean = t.reduce((a, b) => a + b, 0) / t.length;
  console.log(`statics ${statics} movers ${movers}: step mean ${(mean * 1000).toFixed(1)} us, median ${(t[t.length >> 1]! * 1000).toFixed(1)} us, p99 ${(t[Math.floor(t.length * 0.99)]! * 1000).toFixed(1)} us`);
  world.free();
}
for (const [s, m] of [[0, 30], [1000, 30], [5000, 30], [10000, 30], [5000, 0], [5000, 100]] as const) bench(s, m);

import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
function pipelineStep(w: RAPIER.World): void {
  w.physicsPipeline.step(w.gravity, w.integrationParameters, w.islands, w.broadPhase, w.narrowPhase, w.bodies, w.colliders, w.softBodies, w.impulseJoints, w.multibodyJoints, w.ccdSolver);
}
for (const statics of [1000, 5000, 10000]) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  for (let i = 0; i < statics; i += 1) world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5).setTranslation((i % 100) * 3 - 150, 0.5, Math.floor(i / 100) * 3 - 150));
  const bodies: RAPIER.RigidBody[] = [];
  for (let i = 0; i < 30; i += 1) {
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(i, 2, 0));
    world.createCollider(RAPIER.ColliderDesc.capsule(0.44, 0.62), b);
    bodies.push(b);
  }
  world.step();
  const t: number[] = [];
  for (let f = 0; f < 400; f += 1) {
    for (let i = 0; i < bodies.length; i += 1) bodies[i]!.setNextKinematicTranslation({ x: i + Math.sin(f / 30), y: 2, z: f * 0.01 });
    const s = performance.now();
    pipelineStep(world);
    t.push(performance.now() - s);
  }
  t.sort((a, b) => a - b);
  // Query sees the movers' new places?
  let n = 0;
  world.intersectionsWithShape({ x: 5, y: 2, z: 3.99 }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Ball(0.2), () => { n += 1; return true; });
  console.log(`statics ${statics}: pipeline step mean ${(t.reduce((a, b) => a + b, 0) / t.length * 1000).toFixed(1)} us p99 ${(t[Math.floor(t.length * 0.99)]! * 1000).toFixed(1)} us; query sees moved body: ${n}`);
  world.free();
}

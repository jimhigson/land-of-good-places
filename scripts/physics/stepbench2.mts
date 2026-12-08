import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
type Mode = 'parentless' | 'fixedBody' | 'oneTrimesh' | 'groupsNone';
function bench(mode: Mode, statics: number, movers: number, frames = 400) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  if (mode === 'oneTrimesh') {
    const v: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < statics; i += 1) {
      const x = (i % 100) * 3 - 150, z = Math.floor(i / 100) * 3 - 150;
      const b = v.length / 3;
      for (const [dx, dy, dz] of [[-.5,0,-.5],[.5,0,-.5],[.5,0,.5],[-.5,0,.5],[-.5,1,-.5],[.5,1,-.5],[.5,1,.5],[-.5,1,.5]]) v.push(x+dx!, dy!, z+dz!);
      for (const f of [[0,1,2],[0,2,3],[4,6,5],[4,7,6],[0,4,5],[0,5,1],[1,5,6],[1,6,2],[2,6,7],[2,7,3],[3,7,4],[3,4,0]]) idx.push(b+f[0]!, b+f[1]!, b+f[2]!);
    }
    const s = performance.now();
    world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(v), new Uint32Array(idx)));
    console.log(`  trimesh of ${idx.length / 3} tris built in ${(performance.now() - s).toFixed(1)} ms`);
  } else {
    for (let i = 0; i < statics; i += 1) {
      const x = (i % 100) * 3 - 150, z = Math.floor(i / 100) * 3 - 150;
      const d = RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5).setTranslation(x, 0.5, z);
      if (mode === 'groupsNone') d.setCollisionGroups(0x0001_0000);
      world.createCollider(d, mode === 'fixedBody' ? fixed : undefined);
    }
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
  console.log(`${mode} statics ${statics} movers ${movers}: step mean ${(mean * 1000).toFixed(1)} us, p99 ${(t[Math.floor(t.length * 0.99)]! * 1000).toFixed(1)} us`);
  world.free();
}
for (const m of ['parentless', 'fixedBody', 'groupsNone', 'oneTrimesh'] as Mode[]) bench(m, 5000, 30);
// Query staleness: does a query see a kinematic body moved without a step?
{
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const b = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0, 0));
  world.createCollider(RAPIER.ColliderDesc.ball(0.5), b);
  const free = world.createCollider(RAPIER.ColliderDesc.ball(0.5).setTranslation(0, 0, 0));
  world.step();
  const probe = new RAPIER.Ball(0.1);
  const hits = (x: number) => { let n = 0; world.intersectionsWithShape({ x, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, probe, () => { n += 1; return true; }); return n; };
  b.setTranslation({ x: 10, y: 0, z: 0 }, true);
  free.setTranslation({ x: 10, y: 0, z: 0 });
  console.log('without step: hits at 10 =', hits(10), ' hits at 0 =', hits(0));
  world.propagateModifiedBodyPositionsToColliders();
  console.log('after propagate: hits at 10 =', hits(10), ' hits at 0 =', hits(0));
  world.step();
  console.log('after step: hits at 10 =', hits(10), ' hits at 0 =', hits(0));
}

/** SPIKE: does a world step cost per static collider, and does a fixed parent body change that? */
import './rapier-node.mts';
import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
for (const n of [100, 1000, 10000]) {
  for (const parented of [false, true]) {
    const w = new RAPIER.World({ x: 0, y: 0, z: 0 });
    const body = parented ? w.createRigidBody(RAPIER.RigidBodyDesc.fixed()) : undefined;
    for (let i = 0; i < n; i += 1) {
      const d = RAPIER.ColliderDesc.cuboid(0.4, 0.5, 0.4).setTranslation((i % 100) * 2, 0, Math.floor(i / 100) * 2);
      w.createCollider(d, body);
    }
    w.step();
    const mover = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    w.createCollider(RAPIER.ColliderDesc.cuboid(1, 1, 1), mover);
    const t: number[] = [];
    for (let f = 0; f < 200; f += 1) {
      mover.setNextKinematicTranslation({ x: (f % 100) * 0.5, y: 0, z: 3 });
      const s = performance.now();
      w.step();
      t.push(performance.now() - s);
    }
    t.sort((a, b) => a - b);
    console.log(`${n} static colliders${parented ? ' on one fixed body' : ', parentless'}: step median ${((t[100] as number) * 1000).toFixed(0)} us`);
    w.free();
  }
}

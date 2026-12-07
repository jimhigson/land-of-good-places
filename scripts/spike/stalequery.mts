/** SPIKE: does a query see a collider moved by setTranslation before the next world step? */
import './rapier-node.mts';
import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
for (const kind of ['parentless', 'kinematic body']) {
  const w = new RAPIER.World({ x: 0, y: 0, z: 0 });
  let box: RAPIER.Collider;
  let body: RAPIER.RigidBody | undefined;
  if (kind === 'parentless') box = w.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 1, 0.5).setTranslation(50, 1, 0));
  else {
    body = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(50, 1, 0));
    box = w.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 1, 0.5), body);
  }
  w.step();
  if (body) body.setTranslation({ x: 0, y: 1, z: 0 }, true);
  else box.setTranslation({ x: 0, y: 1, z: 0 });
  const ray = w.castRay(new RAPIER.Ray({ x: -3, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }), 10, true);
  const cap = w.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.5).setTranslation(-3, 1, 0));
  const kcc = w.createCharacterController(0.01);
  kcc.computeColliderMovement(cap, { x: 6, y: 0, z: 0 });
  const m = kcc.computedMovement();
  console.log(`${kind}, moved without a step: ray hits at ${ray ? (ray.timeOfImpact - 3).toFixed(2) : 'nothing'} (box face at -0.50); controller moves ${m.x.toFixed(2)} of 6`);
  w.step();
  kcc.computeColliderMovement(cap, { x: 6, y: 0, z: 0 });
  console.log(`   after a step: controller moves ${kcc.computedMovement().x.toFixed(2)} of 6`);
}

import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
const w = new RAPIER.World({ x: 0, y: 0, z: 0 });
const body = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.3, 0));
w.createCollider(RAPIER.ColliderDesc.cuboid(2, 0.3, 2), body);
const her = w.createCollider(RAPIER.ColliderDesc.capsule(0.44, 0.62).setTranslation(0, 0.6 + 1.06 + 0.01, 0));
const kcc = w.createCharacterController(0.01);
kcc.enableSnapToGround(0.62);
w.step();
for (let i = 0; i < 5; i += 1) {
  body.setTranslation({ x: (i + 1) * 0.05, y: 0.3, z: 0 }, true);
  w.step();
  kcc.computeColliderMovement(her, { x: 0, y: -0.005, z: 0 });
  const m = kcc.computedMovement();
  console.log(i, 'asked 0,-0.005,0 got', m.x.toFixed(4), m.y.toFixed(4), m.z.toFixed(4), 'body linvel', JSON.stringify(body.linvel()));
}

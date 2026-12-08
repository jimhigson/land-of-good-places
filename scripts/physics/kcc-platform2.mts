import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
for (const mode of ['x', 'y', 'r', 'xyr']) {
  const w = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const body = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.3, 0));
  w.createCollider(RAPIER.ColliderDesc.cuboid(4, 0.3, 4), body);
  const her = w.createCollider(RAPIER.ColliderDesc.capsule(0.44, 0.62).setTranslation(1, 0.6 + 1.06 + 0.01, 0));
  const kcc = w.createCharacterController(0.01);
  kcc.enableSnapToGround(0.62);
  kcc.enableAutostep(0.62, 0.2, true);
  w.step();
  let vy = 0;
  let x = 0, y = 0.3, a = 0;
  const pos = { ...her.translation() };
  for (let i = 0; i < 120; i += 1) {
    if (mode.includes('x')) x += 3 / 60;
    if (mode.includes('y')) y += 1 / 60;
    if (mode.includes('r')) a += 0.5 / 60;
    body.setNextKinematicTranslation({ x, y, z: 0 });
    body.setNextKinematicRotation({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
    w.step();
    vy -= 17 / 60;
    kcc.computeColliderMovement(her, { x: 0, y: vy / 60, z: 0 });
    const m = kcc.computedMovement();
    pos.x += m.x; pos.y += m.y; pos.z += m.z;
    her.setTranslation(pos);
    if (kcc.computedGrounded()) vy = 0;
  }
  // Where she should be: her start point (1, feet 0.6, 0) carried by the deck's motion.
  const ex = x + Math.cos(a) * 1, ez = -Math.sin(a) * 1;
  console.log(mode.padEnd(4), 'her', pos.x.toFixed(3), (pos.y - 1.06).toFixed(3), pos.z.toFixed(3), ' expected', ex.toFixed(3), (y + 0.3).toFixed(3), ez.toFixed(3));
  w.free();
}

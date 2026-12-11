/**
 * **Does a query see a body put down since the engine last stepped?** (#891)
 *
 * Rapier's scene queries read a tree only its step rebuilds. Measured on
 * rapier3d-compat 0.21, 9 Dec 2026: a capsule moved 10 m by `setTranslation`
 * is found at neither place until the next step; a step of zero length
 * rebuilds nothing; a step of a microsecond does. `Physics.seePlaced` is
 * built on exactly that, so this prints all four and exits 1 if any changes —
 * an engine upgrade that changed it would leave that fix stepping for nothing,
 * or not enough.
 *
 *   node scripts/physics/query-after-place.mts
 */
const RAPIER = (await import('@dimforge/rapier3d-compat')).default;
await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: -9.8, z: 0 });
const body = world.createCollider(RAPIER.ColliderDesc.capsule(0.3, 0.6).setTranslation(0, 1, 0));
world.step();
const found = (x: number): boolean => {
  let n = 0;
  world.intersectionsWithShape({ x, y: 1, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Ball(0.2), () => {
    n += 1;
    return true;
  });
  return n > 0;
};
const step = (dt: number): void => {
  const keep = world.timestep;
  world.timestep = dt;
  world.step();
  world.timestep = keep;
};
const rows: [string, boolean, boolean][] = [];
rows.push(['stepped where it is', found(0), true]);
body.setTranslation({ x: 10, y: 1, z: 0 });
rows.push(['moved 10 m, no step: found where it was', found(0), false]);
rows.push(['moved 10 m, no step: found where it is', found(10), false]);
body.setTranslation({ x: 20, y: 1, z: 0 });
step(0);
rows.push(['moved again, a zero step: found where it is', found(20), false]);
body.setTranslation({ x: 30, y: 1, z: 0 });
step(1e-6);
rows.push(['moved again, a 1 µs step: found where it is', found(30), true]);
let changed = 0;
for (const [what, got, expected] of rows) {
  console.log(`${got === expected ? '  ' : '✗ '}${what}: ${got}${got === expected ? '' : ` (was ${expected})`}`);
  if (got !== expected) changed += 1;
}
if (changed) {
  console.log(`query-after-place: ${changed} of ${rows.length} changed — Physics.seePlaced's reason no longer holds as written`);
  process.exit(1);
}
console.log('query-after-place: as measured — a body put down is seen only after a step of some length');

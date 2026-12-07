import { setup, RAPIER } from './setup.mts';
import { RapierBody, bodyDepth } from './bodies.mts';
const { park, kw } = await setup();
const collision = park.world.collision;
const sample = park.sample;
const floorAt = (x: number, z: number): number => sample(x, z, sample(x, z, 1e6) + 0.1);
const cases = (process.argv[2] ?? '-67.4,44.1,-65.40,44.06;-8.8,-53.0,-4.87,-52.98;-15.6,67.6,-18.32,67.61').split(';').map((c) => c.split(',').map(Number));
for (const [cx, cz, sx, sz] of cases as [number, number, number, number][]) {
  const ux = cx - sx, uz = cz - sz, l = Math.hypot(ux, uz);
  const body = new RapierBody(RAPIER, kw.world);
  const g = floorAt(sx, sz);
  body.place(sx, g, sz);
  const near = collision.near(cx, cz, 12);
  let worst = -Infinity, at = '';
  for (let f = 0; f < 120; f += 1) {
    body.step(1 / 60, ux / l, uz / l, false, false);
    const d = bodyDepth(near, body);
    if (d.depth > worst) {
      worst = d.depth;
      // Does Rapier think the capsule overlaps anything?
      const hits: string[] = [];
      const c = body.mover.collider;
      kw.world.intersectionsWithShape(c.translation(), c.rotation(), c.shape, (other) => {
        if (other.handle === c.handle) return true;
        const raw = kw.solidOf.get(other.handle);
        hits.push(raw ? `${raw.solid.kind || raw.shape}` : 'ground/layer');
        return true;
      });
      at = `f${f} feet (${body.x.toFixed(3)}, ${body.feet.toFixed(3)}, ${body.z.toFixed(3)}) ${d.depth.toFixed(3)} into ${d.what}; rapier overlaps: ${hits.join(', ') || 'nothing'}`;
    }
  }
  console.log(`(${cx}, ${cz}) from (${sx}, ${sz}): worst ${at}`);
  // The solids there, as CollisionWorld holds them.
  near.forEachSolid((s) => {
    const d = s.depthAt(body.x, body.z, body.feet + 1);
    if (d > -1) console.log(`   ${s.shape} ${s.kind} depth ${d.toFixed(3)} top ${s.topAt(body.x, body.z).toFixed(2)} base ${s.baseAt(body.x, body.z).toFixed(2)} shear ${s.shearX.toFixed(3)},${s.shearZ.toFixed(3)} banded ${s.banded} moving ${s.moving}`);
  });
  body.dispose();
}

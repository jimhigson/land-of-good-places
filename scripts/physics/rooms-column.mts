/**
 * What the physics world holds in the columns round (x, z): for each column
 * on a `step` grid `radius` either way, the first surface met looking down
 * from high above and the first looking up from below the ground (a solid's
 * top and its underside), with what each is — for seeing what is drawn at a
 * spot. `node … scripts/physics/rooms-column.mts x z [radius] [step]`
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';

const [x, z, radius = 0, step = 0.25] = process.argv.slice(2).map(Number) as [number, number, number?, number?];
const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
const R = physics.R;
const HIGH = 2000;
for (let dz = -radius; dz <= radius + 1e-6; dz += step) {
  const row: string[] = [];
  for (let dx = -radius; dx <= radius + 1e-6; dx += step) {
    const cx = x + dx;
    const cz = z + dz;
    const parts: string[] = [];
    // Down from high, then on down under each surface met, every collider once.
    const seen = new Set<number>();
    physics.world.intersectionsWithRay(new R.Ray({ x: cx, y: HIGH, z: cz }, { x: 0, y: -1, z: 0 }), 4000, true, (hit) => {
      if (seen.has(hit.collider.handle)) return true;
      seen.add(hit.collider.handle);
      const info = physics.infoOf(hit.collider);
      parts.push(`${info?.what ?? '?'} top ${(HIGH - hit.timeOfImpact).toFixed(2)}`);
      return true;
    });
    const under = physics.world.castRay(new R.Ray({ x: cx, y: -HIGH, z: cz }, { x: 0, y: 1, z: 0 }), 4000, false);
    // From below the ground up, skipping the ground itself: the first underside over it.
    const ground = parts.find((p) => p.startsWith('ground'));
    const groundY = ground ? Number(ground.split(' top ')[1]) : -HIGH;
    const over = physics.world.castRay(new R.Ray({ x: cx, y: groundY + 0.01, z: cz }, { x: 0, y: 1, z: 0 }), 4000, false);
    if (over) parts.push(`underside ${(groundY + 0.01 + over.timeOfImpact).toFixed(2)} (${physics.infoOf(over.collider)?.what ?? '?'})`);
    void under;
    row.push(`(${cx.toFixed(2)}, ${cz.toFixed(2)}): ${parts.join(', ') || 'nothing'}`);
  }
  for (const line of row) console.log(line);
}

/**
 * What the physics world holds in the columns round (x, z): for each column
 * on a `step` grid `radius` either way, every surface a ray straight down
 * meets from 60 m up to the ground (one collider can be met many times — a
 * roof, then a floor of the same building), with what each is — for seeing
 * what is drawn at a spot. `node … scripts/physics/rooms-column.mts x z [radius] [step]`
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';

const [x, z, radius = 0, step = 0.25] = process.argv.slice(2).map(Number) as [number, number, number?, number?];
const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
const R = physics.R;
const TOP = 60;
for (let dz = -radius; dz <= radius + 1e-6; dz += step) {
  for (let dx = -radius; dx <= radius + 1e-6; dx += step) {
    const cx = x + dx;
    const cz = z + dz;
    const parts: string[] = [];
    let y = TOP;
    for (let i = 0; i < 40; i += 1) {
      // Hollow shapes: a ray from inside one meets its far side, so a closed
      // body shows as two surfaces, its top and its underside.
      const hit = physics.world.castRay(new R.Ray({ x: cx, y, z: cz }, { x: 0, y: -1, z: 0 }), y + 200, false, R.QueryFilterFlags.EXCLUDE_SENSORS);
      if (!hit) break;
      const at = y - hit.timeOfImpact;
      const what = physics.infoOf(hit.collider)?.what ?? '?';
      parts.push(`${what} ${at.toFixed(2)}`);
      if (what === 'ground') break;
      y = at - 0.002;
    }
    console.log(`(${cx.toFixed(2)}, ${cz.toFixed(2)}): ${parts.join(' | ') || 'nothing'}`);
  }
}

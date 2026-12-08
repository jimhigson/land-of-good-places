// Which old-engine walk platforms cover (x, z), and at what height; and what the physics world has down that column.
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
const [x, z] = process.argv.slice(2).map(Number) as [number, number];
const park = quietly(() => buildHeadlessPark());
const platforms = (park.world.building.surfaces as unknown as { platforms: readonly { covers(x: number, z: number): boolean; surfaceY: number; surfaceYAt?(x: number, z: number): number }[] }).platforms;
for (const p of platforms) if (p.covers(x, z)) console.log(p.constructor.name, 'surface', (p.surfaceYAt ? p.surfaceYAt(x, z) : p.surfaceY).toFixed(2), JSON.stringify(p).slice(0, 200));

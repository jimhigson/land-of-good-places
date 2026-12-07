/** SPIKE: what one world step costs, and what in the world it is paying for. */
import { setup } from './setup.mts';
import type { KinematicWorld } from '../../src/physics/kinematicWorld.ts';
const { kw } = await setup({ noLayers: process.argv.includes('--no-layers') });
function measure(w: KinematicWorld, moveCount: number): string {
  const moved: ReturnType<typeof w.world.getCollider>[] = [];
  w.world.forEachCollider((c) => {
    if (moved.length < moveCount && w.solidOf.get(c.handle)?.solid.moving) moved.push(c);
  });
  w.world.profilerEnabled = true;
  const t: number[] = [];
  let bp = 0, np = 0;
  for (let f = 0; f < 300; f += 1) {
    for (const c of moved) {
      const p = c.translation();
      c.setTranslation({ x: p.x + 0.01, y: p.y, z: p.z });
    }
    const s = performance.now();
    w.world.step();
    t.push(performance.now() - s);
    bp += w.world.timingBroadPhase();
    np += w.world.timingNarrowPhase();
  }
  t.sort((p, q) => p - q);
  return `${moved.length} moved: step mean ${((t.reduce((p, q) => p + q, 0) / t.length) * 1000).toFixed(0)} us, median ${((t[150] as number) * 1000).toFixed(0)} us (broad phase ${((bp / 300) * 1000).toFixed(0)} us, narrow ${((np / 300) * 1000).toFixed(0)} us)`;
}
console.log(`${process.argv.includes('--no-layers') ? 'no layers' : 'with layers'}: ${measure(kw, 0)}`);
console.log(`${process.argv.includes('--no-layers') ? 'no layers' : 'with layers'}: ${measure(kw, 40)}`);

/**
 * SPIKE, measurement 4: a crack between two standable tops (Jim, 6 Dec 2026:
 * "walk straight across").
 *
 * Two knee-high blocks (0.44 m, 6 x 3 m) on flat ground, a crack of 2 cm to
 * 0.8 m between them. She stands on the first and walks (or sprints) straight
 * at the second, letting go once over its middle, at 60, 30 and 12 fps.
 *
 * Read for each run: does she end on the second top; how far do her feet dip
 * below the tops while crossing (0 is "straight across"); and does she stall
 * (under 1 m/s for 0.1 s while pressing) on the way.
 *
 * Control: a crack wider than she is (0.8 m, against 1.24 m... and 1.5 m)
 * must show a dip on both engines — she drops into it — or the dip is not
 * being measured.
 */
import '../headless-canvas.mjs';
import './rapier-node.mts';
import RAPIER from '@dimforge/rapier3d-compat';
import { CollisionWorld } from '../../src/world/Collision.ts';
import type { WalkSurfaces } from '../../src/world/building/surfaces.ts';
import { KinematicWorld } from '../../src/physics/kinematicWorld.ts';
import { FLAT_UP } from '../../src/entities/movement/gravity.ts';
import { TodayBody, RapierBody, oneAtATime, type Body } from './bodies.mts';

await RAPIER.init();
const TOP = 0.44;
const gaps = [0.02, 0.05, 0.11, 0.2, 0.3, 0.5, 0.8, 1.5];
const rates = [60, 30, 12];

console.log('feet dip / drawn dip, metres, at 60 / 30 / 12 fps');
console.log('gap  | engine | walk 60/30/12            | sprint 60/30/12');
for (const gap of gaps) {
  const collision = new CollisionWorld();
  collision.addBox(-3 - gap / 2, 0, 3, 1.5, 0, 0, TOP, false, true);
  collision.addBox(3 + gap / 2, 0, 3, 1.5, 0, 0, TOP, false, true);
  const kw = new KinematicWorld(RAPIER, collision, null as unknown as WalkSurfaces, { noLayers: true, flatGroundY: 0, floorAt: () => 0 });
  const makers: Record<string, () => Body> = {
    today: () => new TodayBody(collision, null, { autoHop: false }),
    rapier: oneAtATime(() => new RapierBody(RAPIER, kw.world, { up: FLAT_UP })),
  };
  for (const [name, make] of Object.entries(makers)) {
    const cells: string[] = [];
    for (const sprint of [false, true]) {
      const parts: string[] = [];
      for (const fps of rates) {
        const dt = 1 / fps;
        const body = make();
        body.place(-2.2 - gap / 2, TOP, 0);
        let dip = 0;
        let drawnDip = 0;
        let slow = 0;
        let stalled = false;
        let lastX = body.x;
        for (let t = 0; t < 2; t += dt) {
          const pressing = body.x < 1.5 + gap / 2;
          body.step(dt, pressing ? 1 : 0, 0, sprint, false);
          if (Math.abs(body.x) < 0.62 + gap / 2) {
            dip = Math.max(dip, TOP - body.feet);
            drawnDip = Math.max(drawnDip, TOP - body.drawn);
          }
          const v = (body.x - lastX) / dt;
          lastX = body.x;
          if (t > 0.3 && body.x < 1.5 + gap / 2) {
            slow = v < 1 ? slow + dt : 0;
            if (slow >= 0.1) stalled = true;
          }
        }
        const onB = body.x > gap / 2 + 0.62 && Math.abs(body.feet - TOP) < 0.05;
        parts.push(`${onB ? 'across' : 'NOT'} ${dip.toFixed(2)}/${drawnDip.toFixed(2)}${stalled ? ' STALL' : ''}`);
      }
      cells.push(parts.join(' / '));
    }
    console.log(`${gap.toFixed(2)} | ${name.padEnd(6)} | ${cells[0]} | ${cells[1]}`);
  }
}

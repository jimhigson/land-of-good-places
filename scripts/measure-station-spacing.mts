/**
 * Where the park's stations stand, how far apart, and where the placer would
 * put them on the same loop.
 *
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/measure-station-spacing.mts
 *
 * `LGP_SOLVE=1 LGP_SEED=3` in front solves that seed's plan afresh and measures it.
 */
import { loadPhysics } from '../src/physics/rapier.ts';
import { TRAIN_PLAN, type PlannedStation } from '../src/world/train/plan.ts';
import { stationSpread } from '../src/world/train/clearance.ts';
import { planStations } from '../procgen/world/train/stations.ts';

await loadPhysics();
const { route, stations } = TRAIN_PLAN;
const say = (what: string, them: readonly PlannedStation[]): void => {
  console.log(`${what}: ${them.map((s) => `${s.name} ${s.distance.toFixed(1)} m along, stand (${s.standX.toFixed(1)}, ${s.standZ.toFixed(1)})`).join('; ')}`);
  them.forEach((a, i) => {
    for (const b of them.slice(i + 1)) {
      const ahead = route.wrap(a.distance - b.distance);
      const flat = (s: PlannedStation): { distance: number; x: number; z: number } => ({ distance: s.distance, x: s.standX, z: s.standZ });
      console.log(
        `  ${Math.min(ahead, route.length - ahead).toFixed(1)} m of ${route.length.toFixed(1)} m along, ` +
          `${Math.hypot(a.standX - b.standX, a.standZ - b.standZ).toFixed(1)} m straight: ` +
          `${(stationSpread(flat(a), flat(b), route.length, them.length) * 100).toFixed(0)}% of the minimum`,
      );
    }
  });
};
say('the park', stations);
const t = performance.now();
const placed = planStations(route);
say(`the placer (${(performance.now() - t).toFixed(1)} ms)`, placed);

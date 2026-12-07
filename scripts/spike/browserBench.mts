/**
 * SPIKE, measurement 8: the same per-step cost as `bench.mts`, in a real
 * Chromium — run by `browserRun.mts` at 1x, 4x and 6x CPU throttle (phone
 * class). Served by Vite at `/spike-physics.html?seed=5`. Results land on
 * `window.__bench`.
 */
// First, as the game's main.ts does: the park's own deterministic Math.
import '../../src/core/installDeterministicMath.ts';
import { loadPrebuiltPark } from '../../src/boot/prebuiltPark.ts';

const out = document.getElementById('out') as HTMLElement;
const say = (line: string): void => {
  out.textContent += `\n${line}`;
};

async function run(): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = {};
  let t = performance.now();
  await loadPrebuiltPark();
  const { buildHeadlessPark } = await import('../park-harness.mts');
  const RAPIER = (await import('@dimforge/rapier3d-compat')).default;
  const { KinematicWorld } = await import('../../src/physics/kinematicWorld.ts');
  const { GARDEN_PLAY_BOUNDARY } = await import('../../src/world/boundary.ts');
  const { TodayBody, RapierBody, oneAtATime } = await import('./bodies.mts');
  const { rng } = await import('./rng.mts');
  result.loadMs = performance.now() - t;
  t = performance.now();
  const park = buildHeadlessPark();
  result.parkBuildMs = performance.now() - t;
  say(`park built in ${(result.parkBuildMs as number).toFixed(0)} ms`);
  t = performance.now();
  await RAPIER.init();
  result.rapierInitMs = performance.now() - t;
  t = performance.now();
  const terrain = park.scene.getObjectByName('terrain') as import('three').Mesh;
  const kw = new KinematicWorld(RAPIER, park.world.collision, park.world.building.surfaces, { boundary: GARDEN_PLAY_BOUNDARY, groundMesh: terrain });
  result.rapierWorldMs = performance.now() - t;
  result.rapierStats = kw.stats;
  say(`rapier init ${(result.rapierInitMs as number).toFixed(0)} ms, world ${(result.rapierWorldMs as number).toFixed(0)} ms`);

  const collision = park.world.collision;
  const sample = park.sample;
  const floorAt = (x: number, z: number): number => sample(x, z, sample(x, z, 1e6) + 0.1);
  const starts: [number, number][] = [];
  const pick = rng(9);
  const solids: [number, number][] = [];
  collision.forEachSolid((s) => {
    if (!s.moving && s.centreX * s.centreX + s.centreZ * s.centreZ < 70 * 70) solids.push([s.centreX + s.reach + 1.2, s.centreZ]);
  });
  for (let tries = 0; tries < 500 && starts.length < 8; tries += 1) {
    const [x, z] = solids[Math.floor(pick() * solids.length)] as [number, number];
    if (collision.solidDepthAt(x, z).depth > -0.7) continue;
    starts.push([x, z]);
  }
  const engines = {
    today: () => new TodayBody(collision, sample),
    rapier: oneAtATime(() => new RapierBody(RAPIER, kw.world)),
  };
  for (const [name, make] of Object.entries(engines)) {
    const times: number[] = [];
    // Warm-up walk (JIT), not timed.
    for (const [k, [sx, sz]] of [...starts.entries(), ...starts.entries()]) {
      const warm = times.length === 0 && k === 0;
      const body = make();
      body.place(sx, floorAt(sx, sz), sz);
      const script = rng(100 + k);
      let bx = 0, bz = 0, sprint = false, hop = false;
      for (let f = 0; f < 600; f += 1) {
        if (f % 30 === 0) {
          const a = script() * Math.PI * 2;
          bx = Math.cos(a);
          bz = Math.sin(a);
          sprint = script() < 0.4;
          hop = script() < 0.3;
        }
        const s = performance.now();
        body.step(1 / 60, bx, bz, sprint, hop && f % 30 === 1);
        if (!warm) times.push(performance.now() - s);
      }
    }
    times.sort((p, q) => p - q);
    const mean = times.reduce((p, q) => p + q, 0) / times.length;
    const at = (q: number): number => times[Math.min(times.length - 1, Math.floor(q * times.length))] as number;
    result[name] = { steps: times.length, meanMs: mean, medianMs: at(0.5), p99Ms: at(0.99), maxMs: at(1) };
    say(`${name}: mean ${(mean * 1000).toFixed(0)} us, median ${(at(0.5) * 1000).toFixed(0)} us, p99 ${(at(0.99) * 1000).toFixed(0)} us`);
  }
  return result;
}

run().then(
  (r) => {
    (window as unknown as { __bench: unknown }).__bench = r;
    say('done');
  },
  (e: unknown) => {
    (window as unknown as { __bench: unknown }).__bench = { error: String(e instanceof Error ? e.stack : e) };
    say(`error ${String(e)}`);
  },
);

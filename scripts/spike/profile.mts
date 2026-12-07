/**
 * SPIKE: where a Rapier step's time goes. The same eight scripted walks as
 * `bench.mts`, timed a step at a time, in worlds built with parts left out.
 */
import { setup, RAPIER, rng } from './setup.mts';
import { RapierBody, TodayBody, oneAtATime, type Body } from './bodies.mts';
import { KinematicWorld, type KinematicWorldOptions } from '../../src/physics/kinematicWorld.ts';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary.ts';
import type { Mesh } from 'three';

const { park } = await setup({ noLayers: true, keepSolid: () => false });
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

function time(make: () => Body): string {
  const times: number[] = [];
  for (const [k, [sx, sz]] of [...starts.entries(), ...starts.entries()]) {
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
      times.push(performance.now() - s);
    }
  }
  const warm = times.slice(times.length / 2).sort((p, q) => p - q);
  const mean = warm.reduce((p, q) => p + q, 0) / warm.length;
  return `mean ${(mean * 1000).toFixed(0)} us, median ${((warm[Math.floor(warm.length / 2)] as number) * 1000).toFixed(0)} us, p99 ${((warm[Math.floor(warm.length * 0.99)] as number) * 1000).toFixed(0)} us`;
}

console.log(`today: ${time(() => new TodayBody(collision, sample))}`);
const terrain = park.scene.getObjectByName('terrain') as Mesh;
const variants: [string, KinematicWorldOptions, Record<string, number>][] = [
  ['everything', {}, {}],
  ['everything, ground = drawn terrain mesh', { groundMesh: terrain }, {}],
  ['drawn terrain mesh, no walk layers, no solids', { groundMesh: terrain, noLayers: true, keepSolid: () => false }, {}],
  ['no walk layers', { noLayers: true }, {}],
  ['ground and edge only', { noLayers: true, keepSolid: () => false }, {}],
  ['everything, snap off', {}, { snap: 0 }],
  ['everything, autostep 0.62', {}, { autostep: 0.62 }],
];
for (const [name, options, body] of variants) {
  const kw = new KinematicWorld(RAPIER, collision, park.world.building.surfaces, { boundary: GARDEN_PLAY_BOUNDARY, ...options });
  console.log(`rapier, ${name}: ${time(oneAtATime(() => new RapierBody(RAPIER, kw.world, body)))}`);
  kw.world.free();
}

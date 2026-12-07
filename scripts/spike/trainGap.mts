/**
 * SPIKE, measurement 2: the #849 gap between a stopped train and the railway
 * fence — 0.89–1.11 m between the engine's footplate and the fence's
 * line-side face, against her 1.24 m.
 *
 * The train is run round its loop and stopped at ten places. At each, she is
 * dropped beside the engine on both sides, 1.32 m out from the rail (the
 * middle of the gap), at five places along it, from where her body is clear
 * (1 m over the ground, raised until clear). She settles for 2.5 s, and is then
 * asked, by the solids and not the engine:
 * - **in something**: deeper than 0.05 m inside a solid below its top;
 * - **jitter**: still moving more than 2 cm in the last half-second;
 * - **frozen**: none of eight directions, walking or hopping, gets her half
 *   a metre away (each re-run from the drop).
 *
 * Control: on today's engine, #849 reports 7 of 53 stops frozen all eight
 * ways on seed 7 and most others frozen in some directions. Seed 5 is measured
 * here; if today's engine shows nothing, the drop is not reaching the gap.
 */
import { Vector3 } from 'three';
import { setup, RAPIER } from './setup.mts';
import { TodayBody, RapierBody, oneAtATime, bodyDepth, IN_SOMETHING, Restless, type Body } from './bodies.mts';
import type { FrameContext } from '../../src/core/types.ts';
import type { BoxCollider } from '../../src/world/Collision.ts';

const { park, kw } = await setup();
const collision = park.world.collision;
const train = park.world.train;
const route = train.route;
const sample = park.sample;
const STILL = { moveX: 0, moveY: 0, moveAmount: 0, manualMoveActive: false, isDown: () => false, justPressed: () => false, setMouseCaptureActive: () => {}, setNavigationMove: () => {}, setNavigationSprint: () => {} };
const clock = { dt: 1 / 30, elapsed: 0, frame: 0, input: STILL, playerPosition: new Vector3(9999, 0, 9999), cameraForward: new Vector3(0, 0, -1) };
const advance = (seconds: number): void => {
  for (let t = 0; t < seconds; t += clock.dt) {
    clock.elapsed += clock.dt;
    clock.frame += 1;
    train.update(clock as unknown as FrameContext);
  }
};

function engineCentre(): { x: number; z: number } {
  let sx = 0, sz = 0, n = 0;
  collision.forEachRawSolid((raw) => {
    if (raw.shape !== 'box' || raw.solid.kind !== 'train engine') return;
    const b = raw.solid as BoxCollider;
    sx += b.cx; sz += b.cz; n += 1;
  });
  return { x: sx / n, z: sz / n };
}

const makers: Record<string, () => Body> = {
  today: () => new TodayBody(collision, sample),
  rapier: oneAtATime(() => new RapierBody(RAPIER, kw.world)),
};

interface Drop { x: number; y: number; z: number }

function settle(body: Body, drop: Drop, dt: number, escape?: { dirX: number; dirZ: number; hop: boolean }): { far: number; rest: Restless } {
  body.place(drop.x, drop.y, drop.z, true);
  // Hands off for 4 s; the last 0.5 s is read for rest.
  const rest = new Restless();
  for (let t = 0; t < 4; t += dt) {
    body.step(dt, 0, 0, false, false);
    if (t >= 3.5) rest.see(body);
  }
  if (!escape) return { far: 0, rest };
  const rx = body.x, rz = body.z;
  let far = 0;
  for (let t = 0; t < 1.2; t += dt) {
    // A hop is pressed on the first frame she could take off and every 0.4 s.
    body.step(dt, escape.dirX, escape.dirZ, false, escape.hop && t % 0.4 < dt);
    far = Math.max(far, Math.hypot(body.x - rx, body.z - rz));
  }
  return { far, rest };
}

const results: Record<string, { drops: number; wedged: number; frozen: number; jitter: number; sliding: number; deepest: number; examples: string[]; jitterNotes: string[] }> = {};
for (const name of Object.keys(makers)) results[name] = { drops: 0, wedged: 0, frozen: 0, jitter: 0, sliding: 0, deepest: 0, examples: [], jitterNotes: [] };
let skipped = 0;
const tangent = new Vector3();
for (let stop = 0; stop < 10; stop += 1) {
  advance(stop === 0 ? 0 : 9);
  kw.syncMoving();
  const c = engineCentre();
  const d = route.distanceNear(c.x, c.z);
  route.tangentAt(d, tangent);
  const tl = Math.hypot(tangent.x, tangent.z);
  const tx = tangent.x / tl, tz = tangent.z / tl;
  const nx = tz, nz = -tx;
  const view = collision.near(c.x, c.z, 10);
  const railPoint = route.pointAt(d, new Vector3());
  for (const side of [1, -1]) {
    for (const along of [-1.5, -0.5, 0.5, 1.25, 2]) {
      const x = railPoint.x + tx * along + nx * side * 1.32;
      const z = railPoint.z + tz * along + nz * side * 1.32;
      const g = sample(x, z, sample(x, z, 1e6) + 0.1);
      let y = g + 1;
      while (y < g + 2.6 && bodyDepth(view, { x, z, feet: y, profile: () => 0.62 }).depth > 0) y += 0.1;
      if (y >= g + 2.6) { skipped += 1; continue; }
      const drop = { x, y, z };
      for (const name of Object.keys(makers)) {
        const make = makers[name] as () => Body;
        const r = results[name] as (typeof results)[string];
        const body = make();
        if (process.env.SPIKE_TRACE === `${stop},${side},${along}` && body instanceof RapierBody) {
          body.place(drop.x, drop.y, drop.z);
          const m = body.mover;
          for (let f = 0; f < 150; f += 1) {
            body.step(1 / 60, 0, 0, false, false);
            const hits: string[] = [];
            const c = (m as any).controller;
            for (let i = 0; i < c.numComputedCollisions(); i += 1) {
              const h = c.computedCollision(i);
              const raw = h.collider ? kw.solidOf.get(h.collider.handle) : undefined;
              const nUp = h.normal1.x * m.up.x + h.normal1.y * m.up.y + h.normal1.z * m.up.z;
              hits.push(`${raw ? raw.solid.kind || raw.shape : h.collider ? 'ground/layer/edge' : '?'} n.up ${nUp.toFixed(2)}`);
            }
            if (f % 5 === 0 || f > 120) console.log(`f${f} feet (${m.feet.x.toFixed(3)}, ${m.feet.y.toFixed(3)}, ${m.feet.z.toFixed(3)}) vUp ${m.vUp.toFixed(2)} grounded ${m.grounded} held ${m.held} hits: ${hits.join('; ')}`);
          }
          process.exit(0);
        }
        const s = settle(body, drop, 1 / 60);
        const depth = bodyDepth(view, body);
        r.drops += 1;
        if (s.rest.jitter) r.jitter += 1;
        if (s.rest.sliding) r.sliding += 1;
        if ((s.rest.jitter || s.rest.sliding) && r.jitterNotes.length < 6) r.jitterNotes.push(`stop ${stop}, side ${side}, along ${along} at /spawn?pos=${body.x.toFixed(2)},${body.feet.toFixed(2)},${body.z.toFixed(2)}: ${s.rest.jitter ? 'JITTER' : 'sliding'} ${s.rest}`);
        // Frozen: no way out, every one of eight directions walked and hopped.
        let out = false;
        for (let k = 0; k < 8 && !out; k += 1) {
          const a = (k / 8) * Math.PI * 2;
          for (const hop of [false, true]) {
            if (settle(make(), drop, 1 / 60, { dirX: Math.cos(a), dirZ: Math.sin(a), hop }).far > 0.5) { out = true; break; }
          }
        }
        if (!out) r.frozen += 1;
        if (depth.depth > IN_SOMETHING) { r.wedged += 1; r.deepest = Math.max(r.deepest, depth.depth); }
        if ((depth.depth > IN_SOMETHING || !out) && r.examples.length < 5) {
          r.examples.push(`stop ${stop}, side ${side}, along ${along}: rests at /spawn?pos=${body.x.toFixed(2)},${body.feet.toFixed(2)},${body.z.toFixed(2)} ${depth.depth.toFixed(3)} m into ${depth.what}${out ? '' : ', FROZEN 8/8'}`);
        }
      }
    }
  }
}
process.stderr.write(`${skipped} drop points skipped (no clear height within 2.6 m)\n`);
for (const [name, r] of Object.entries(results)) {
  console.log(`${name}: ${r.drops} drops, ${r.wedged} rest in something (deepest ${r.deepest.toFixed(3)} m), ${r.frozen} frozen all 8 ways, at rest ${r.jitter} jittering and ${r.sliding} still sliding`);
  for (const e of r.examples) console.log('   ', e);
  for (const e of r.jitterNotes) console.log('    rest:', e);
}

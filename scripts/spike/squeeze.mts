/**
 * SPIKE, measurement 1: the #843 wall-and-bush slot on seed 5, near
 * (-27.5, 61.6) — 0.2 m between a knee-high garden wall and two bushes,
 * against her 1.24 m.
 *
 * Both engines run at it from 24 bearings x 1.5 / 2.5 / 4 m, walking and
 * sprinting, with and without a hop, at 60 and 12 fps (576 runs each), plus
 * #843's own repro (a sprint from (-23.89, 59.81)). Each run presses at the
 * slot for 2.5 s, lets go for 1 s, and is then asked:
 * - **in something**: her body deeper than 0.05 m inside a solid below its
 *   top (`bodyDepth`, which asks the solids, not the engine);
 * - **jitter**: still moving more than 2 cm in the last half-second of rest;
 * - **frozen**: wedged, and none of eight directions (walking, then hopping)
 *   gets her half a metre away — re-run from scratch per direction.
 *
 * Control: today's engine must show #843 itself (one sprint wedged ~0.24 m);
 * if it does not, the instrument is not measuring the slot.
 */
import { setup, RAPIER } from './setup.mts';
import { TodayBody, RapierBody, oneAtATime, bodyDepth, IN_SOMETHING, Restless, type Body } from './bodies.mts';

const { park, kw } = await setup();
const collision = park.world.collision;
const T = { x: -27.35, z: 61.81 };
const view = collision.near(T.x, T.z, 8);
const sample = park.sample;

const makers: Record<string, () => Body> = {
  today: () => new TodayBody(collision, sample),
  rapier: oneAtATime(() => new RapierBody(RAPIER, kw.world)),
};

interface Run {
  sx: number;
  sz: number;
  sprint: boolean;
  hop: boolean;
  fps: number;
}

function groundAt(x: number, z: number): number {
  return sample(x, z, sample(x, z, 1e6) + 0.1);
}

/** Runs one approach; returns the body at rest and what it read. */
function approach(make: () => Body, run: Run, escape?: { dirX: number; dirZ: number; hop: boolean }): { body: Body; depth: number; what: string; rest: Restless } {
  const body = make();
  const dt = 1 / run.fps;
  body.place(run.sx, groundAt(run.sx, run.sz), run.sz);
  let hopped = false;
  for (let t = 0; t < 2.5; t += dt) {
    const dx = T.x - body.x;
    const dz = T.z - body.z;
    const d = Math.hypot(dx, dz);
    const jump = run.hop && !hopped && d < 1.6;
    if (jump) hopped = true;
    if (d < 0.05) body.step(dt, 0, 0, run.sprint, false);
    else body.step(dt, dx / d, dz / d, run.sprint, jump);
  }
  // Hands off for 1.5 s; the last 0.5 s is read for rest.
  const rest = new Restless();
  for (let t = 0; t < 1.5; t += dt) {
    body.step(dt, 0, 0, false, false);
    if (t >= 1) rest.see(body);
  }
  const restX = body.x;
  const restZ = body.z;
  const read = bodyDepth(view, body);
  if (escape) {
    let far = 0;
    for (let t = 0; t < 1; t += dt) {
      body.step(dt, escape.dirX, escape.dirZ, false, escape.hop && t < dt * 1.5);
      far = Math.max(far, Math.hypot(body.x - restX, body.z - restZ));
    }
    return { body, depth: far, what: read.what, rest };
  }
  return { body, depth: read.depth, what: read.what, rest };
}

const runs: Run[] = [{ sx: -23.89, sz: 59.81, sprint: true, hop: false, fps: 60 }];
let skipped = 0;
for (let b = 0; b < 24; b += 1) {
  const a = (b / 24) * Math.PI * 2;
  for (const d of [1.5, 2.5, 4]) {
    const sx = T.x + Math.cos(a) * d;
    const sz = T.z + Math.sin(a) * d;
    // A start she can stand at: her body clear of everything.
    const clear = bodyDepth(view, { x: sx, z: sz, feet: groundAt(sx, sz), profile: () => 0.62 }).depth <= 0;
    if (!clear) {
      skipped += 1;
      continue;
    }
    for (const sprint of [false, true]) for (const hop of [false, true]) for (const fps of [60, 12]) runs.push({ sx, sz, sprint, hop, fps });
  }
}
process.stderr.write(`${runs.length} runs per engine (${skipped} start points skipped: not clear)\n`);

for (const name of Object.keys(makers)) {
  const make = makers[name] as () => Body;
  let wedged = 0, jittering = 0, sliding = 0, frozen = 0, deepest = 0;
  const restNotes: string[] = [];
  const examples: string[] = [];
  const started = performance.now();
  for (const run of runs) {
    const r = approach(make, run);
    if (r.rest.jitter) jittering += 1;
    if (r.rest.sliding) sliding += 1;
    if ((r.rest.jitter || r.rest.sliding) && restNotes.length < 4) restNotes.push(`from (${run.sx.toFixed(2)}, ${run.sz.toFixed(2)}) ${run.sprint ? 'sprint' : 'walk'}${run.hop ? '+hop' : ''} @${run.fps}fps, at /spawn?pos=${r.body.x.toFixed(2)},${r.body.z.toFixed(2)}: ${r.rest.jitter ? 'JITTER' : 'sliding'} ${r.rest}`);
    const inside = r.depth > IN_SOMETHING;
    if (inside) {
      wedged += 1;
      deepest = Math.max(deepest, r.depth);
    }
    {
      // Frozen (asked of every run): no way out in any of eight directions, walking or hopping.
      let out = false;
      for (let k = 0; k < 8 && !out; k += 1) {
        const a = (k / 8) * Math.PI * 2;
        for (const hop of [false, true]) {
          if (approach(make, run, { dirX: Math.cos(a), dirZ: Math.sin(a), hop }).depth > 0.5) {
            out = true;
            break;
          }
        }
      }
      if (!out) frozen += 1;
      if ((inside || !out) && examples.length < 4) examples.push(`from (${run.sx.toFixed(2)}, ${run.sz.toFixed(2)}) ${run.sprint ? 'sprint' : 'walk'}${run.hop ? '+hop' : ''} @${run.fps}fps: rests at (${r.body.x.toFixed(2)}, ${r.body.z.toFixed(2)}) ${r.depth.toFixed(3)} m into ${r.what}${out ? '' : ', FROZEN 8/8'}`);
    }
  }
  console.log(`${name}: ${runs.length} runs, ${wedged} ended in something (deepest ${deepest.toFixed(3)} m), ${frozen} frozen 8 ways, at rest ${jittering} jittering and ${sliding} still sliding; ${(performance.now() - started).toFixed(0)} ms`);
  for (const e of examples) console.log('   ', e);
  for (const e of restNotes) console.log('    rest:', e);
}

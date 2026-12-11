/**
 * **Standing still, she stays where she stands**: on her real body, on the
 * planet's ball (the bench the collision tests stand on), at the middle and
 * out to 26° round it, at 30, 60 and 120 fps. For two seconds after a second
 * to settle, every frame: grounded, and her feet a skin over the ground
 * (`SKIN`, within half a millimetre).
 *
 * Found 8 Dec 2026 (#891): with Rapier's snap-to-ground, a body standing still
 * 96 m out had its feet anywhere from 1.8 mm *into* the ground to a skin over
 * it, frame by frame (60 fps: -0.0016..0.0101 m; 120 fps: -0.0018..0.0101),
 * and a hop test's twin with no box beside it read 7.7 mm off. With the
 * snap off it stood at the skin to a tenth of a millimetre, so her body
 * snaps herself (`CharacterBody.snapDown`).
 */
import { loadPhysics } from '../../src/physics/rapier.ts';
await loadPhysics();
import { SKIN } from '../../src/physics/Physics.ts';
import { altitudeOver, bench, groundAt, herBody, idleFrame } from '../../test/collision/physicsBench.ts';
import { RIM } from '../../test/collision/hopBeside.ts';

const TOLERANCE = 0.0005;
let bad = 0;
let asked = 0;
for (const fps of [30, 60, 120]) {
  for (const x of [0.3, 30.7, 60.1, RIM, RIM + 0.37]) {
    const { physics } = bench();
    physics.flush();
    const body = herBody(physics);
    body.place(x, groundAt(x, 0) + 2 * SKIN, 0);
    let lo = Infinity;
    let hi = -Infinity;
    let ungrounded = 0;
    for (let f = 0; f < 3 * fps; f += 1) {
      idleFrame(physics, body, 1 / fps);
      if (f < fps) continue;
      const a = altitudeOver(body.feet.x, body.feet.y, body.feet.z);
      lo = Math.min(lo, a);
      hi = Math.max(hi, a);
      if (!body.grounded) ungrounded += 1;
    }
    asked += 1;
    const ok = ungrounded === 0 && lo > SKIN - TOLERANCE && hi < SKIN + TOLERANCE;
    if (!ok) bad += 1;
    console.log(`  ${fps} fps, ${x.toFixed(1)} m out: feet ${lo.toFixed(4)}..${hi.toFixed(4)} m over the ground, ${ungrounded} frames not grounded${ok ? '' : '  ← WRONG'}`);
    physics.dispose();
  }
}
console.log(`standing still: ${bad} of ${asked} stood other than grounded and a skin (${SKIN} m) over the ground`);
process.exit(bad === 0 ? 0 : 1);

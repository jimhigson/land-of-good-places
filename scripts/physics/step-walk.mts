/**
 * **Which blocks her walk steps up onto**, on her real body, no jump.
 *
 * A bare physics world: a floor, and a block `h` tall ahead of her. She walks
 * into it for as long as her run-up takes and a second and a half more; a walk counts as stepped up when she ends a
 * move standing on its top. Every height is walked at 30, 60 and 120 fps, at a
 * slow walk, half her top speed and a sprint, head on and at 35°. Everything
 * up to her step (`BUILDING_STEP_UP`, through `CharacterBody`'s rules) must
 * be stepped onto on every one of those, and nothing over it on any; and a
 * step she stops on the moment it lifts her must hold her, not let her slide
 * back off its edge.
 *
 * `--trace=h[,speed[,fps]]`: her height frame by frame walking head on into
 * one block `h` tall (at half speed and 60 fps unless given), and what she
 * reports standing on.
 *
 * Found 8 Dec 2026 (#891): at half speed, 60 fps, head on, she got onto 0.65,
 * 0.67, 0.72 and 0.75 m blocks but not 0.70 or 0.80 (step 0.62). Rapier's own
 * autostep put her 4 cm inside the block's face for a frame (its nudge, then
 * snap-to-ground), her ground probe then found the block's corner as "the
 * floor she walked from", and the next step was measured from 0.72 m up. Her
 * body now takes its own step (`CharacterBody.stepUp`); Rapier's is off.
 */
import { Physics } from '../../src/physics/Physics.ts';
import { loadPhysics } from '../../src/physics/rapier.ts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { BUILDING_STEP_UP, PLAYER_MAX_SPEED, PLAYER_RADIUS, PLAYER_SPRINT_MULTIPLIER } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';

await loadPhysics();
const TRACE = process.argv.find((a) => a.startsWith('--trace='));
/** The block's near face is at x = 1; it is 8 m deep and 8 m wide. */
const FACE = 1;
/** Metres of floor between her front and the face, along her walk. */
const RUN_UP = 2;

/**
 * One walk at the block. `onTop`: she ended a move standing on its top (her
 * feet within 2 cm of it) while still walking on. With `stopOnStep`, the
 * stick is let go the first frame a step lifts her half its height, and
 * `held` says whether she is still most of that way up a second later — not
 * slid back off its edge.
 */
function walkInto(h: number, fps: number, speed: number, angleDeg: number, trace: boolean, stopOnStep = false): { onTop: boolean; held: boolean; y: number } {
  const dt = 1 / fps;
  const physics = new Physics();
  const R = physics.R;
  physics.addStatic(R.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0), 'floor');
  physics.addStatic(R.ColliderDesc.cuboid(4, h / 2, 4).setTranslation(FACE + 4, h / 2, 0), 'block');
  physics.flush();
  const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her');
  const a = (angleDeg * Math.PI) / 180;
  // Her run-up: floor between her front and the face, along her walk.
  body.place(FACE - PLAYER_RADIUS - RUN_UP * Math.cos(a), 0.02, -RUN_UP * Math.sin(a));
  let lastY = body.feet.y;
  let stoppedAt = -1;
  let onTop = false;
  const end = (): { onTop: boolean; held: boolean; y: number } => {
    const y = body.feet.y;
    body.dispose();
    return { onTop, held: stoppedAt >= 0 && y > h * 0.4, y };
  };
  for (let t = 0; t < RUN_UP / speed + 1.5; t += dt) {
    const walking = stoppedAt < 0;
    body.velocity.set(walking ? speed * Math.cos(a) : 0, 0, walking ? speed * Math.sin(a) : 0);
    body.move(dt);
    physics.step(dt);
    // flat-ok: the step lab's own flat course: up is +Y, and these are frame-to-frame rises printed in the trace
    if (trace && Math.abs(body.feet.y - lastY) > 1e-4) {
      const on = body.ground ? physics.infoOf(body.ground)?.what : '-';
      console.log(`  t ${t.toFixed(3)}: x ${body.feet.x.toFixed(3)} feet ${body.feet.y.toFixed(3)} (${(body.feet.y - lastY).toFixed(3)}) grounded ${body.grounded} on ${on}`); // flat-ok: as above, the step lab's own flat course
    }
    lastY = body.feet.y;
    if (stopOnStep) {
      if (stoppedAt < 0 && body.grounded && body.feet.y > h / 2) stoppedAt = t;
      if (stoppedAt >= 0 && t > stoppedAt + 1) return end();
    } else if (body.grounded && body.feet.y > h - 0.02 && body.feet.x > FACE - PLAYER_RADIUS) {
      onTop = true;
      return end();
    }
  }
  return end();
}

if (TRACE) {
  const [h, speed, fps] = TRACE.split('=')[1]!.split(',').map(Number);
  walkInto(h!, fps ?? 60, speed ?? PLAYER_MAX_SPEED / 2, 0, true);
} else {
  const HEIGHTS = [0.2, 0.3, 0.4, 0.5, 0.6, 0.62, 0.65, 0.67, 0.7, 0.72, 0.75, 0.8, 0.9];
  const FPS = [30, 60, 120];
  const SPEEDS: readonly [string, number][] = [
    ['slow walk', 1],
    ['half speed', PLAYER_MAX_SPEED / 2],
    ['sprint', PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER],
  ];
  const ANGLES = [0, 35];
  let wrong = 0;
  let walks = 0;
  for (const h of HEIGHTS) {
    const should = h <= BUILDING_STEP_UP + 0.005;
    const misses: string[] = [];
    let up = 0;
    for (const fps of FPS) {
      for (const [name, speed] of SPEEDS) {
        for (const angle of ANGLES) {
          const r = walkInto(h, fps, speed, angle, false);
          walks += 1;
          if (r.onTop) up += 1;
          if (r.onTop !== should) {
            wrong += 1;
            misses.push(`${fps} fps ${name} ${angle}° (feet ${r.y.toFixed(3)})`);
          }
          // Up a step and the stick let go: she stays up, not slid back off its edge.
          if (should) {
            const stop = walkInto(h, fps, speed, angle, false, true);
            walks += 1;
            if (!stop.held) {
              wrong += 1;
              misses.push(`${fps} fps ${name} ${angle}°, stopped on the step: slid off it (feet ${stop.y.toFixed(3)})`);
            }
          }
        }
      }
    }
    const of = FPS.length * SPEEDS.length * ANGLES.length;
    console.log(`  ${h.toFixed(2)} m: stepped onto it in ${up} of ${of} walks${misses.length ? `  ← WRONG: ${misses.join('; ')}` : ''}`);
  }
  console.log(`her step is ${BUILDING_STEP_UP} m: ${wrong} of ${walks} walks answered wrongly`);
  process.exit(wrong === 0 ? 0 : 1);
}

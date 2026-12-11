/**
 * **She walks away from anything she starts touching**: her real body, a bare
 * physics world, a companion's body (a `CrowdBody`, as her pets are) or a
 * cushion-sized box stood against her at gaps from a skin apart to 6 cm into
 * her, and the stick pushed away from it, at 45° away, and along it — at 30,
 * 60 and 120 fps. Every walk must carry her at least 90% of the way a walk on
 * open floor does in the same second.
 *
 * Why (#891, `HANDOFF-physics-891-player.md` finding 1): her pets formed up
 * 1.13 m off her middle against 1.15 m of her body and a kitten's, and "her
 * body cannot walk out of a touch it starts in" — check:library's front-door
 * sprint ran at 1.2 m/s for 4 s and never reached the steps, and after getting
 * up from a story cushion the stick moved her 0.00 m.
 *
 * **9 Dec, measured: it does not reproduce in a bare world**, on this body or
 * on the one before the step/snap rework (31e9b326): 0 of 126 walks held,
 * least 3.69 m of 3.70, both. In the park, with this body, check:library's
 * door sprint with her three companions left in gets in in 0.73 s. What held
 * her was not a touch she started in.
 *
 * `--control`: the walks pushed *into* the thing instead (the cushion a 1.2 m
 * block, over her step); they must fall short, or this cannot tell a body held
 * from a body free.
 */
import { Physics } from '../../src/physics/Physics.ts';
import { loadPhysics } from '../../src/physics/rapier.ts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';

await loadPhysics();
const { CrowdBody } = await import('../../src/entities/npc/crowdBody.ts');

const CONTROL = process.argv.includes('--control');
const FPS = [30, 60, 120];
/** Gap between her body and the other's, metres: negative is overlap. */
const GAPS = [0.01, 0.005, 0, -0.01, -0.02, -0.04, -0.06];
/** Bearing of the push, degrees from straight away from the thing: away, half away, along it. */
const PUSHES = CONTROL ? [180] : [0, 45, 90];
const PET_RADIUS = 0.55; // a kitten's body, as the parade embodies it
const SPEED = PLAYER_MAX_SPEED / 2;

type Other = 'pet' | 'cushion';

/** Metres she walks in one second from beside `other`, pushed at `bearing`. */
function walk(other: Other, gap: number, bearing: number, fps: number): number {
  const physics = new Physics();
  const R = physics.R;
  physics.addStatic(R.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0), 'floor');
  // The other thing's middle at x = 0, her middle along +x from it.
  let her = PLAYER_RADIUS + gap;
  let pet: InstanceType<typeof CrowdBody> | null = null;
  if (other === 'pet') {
    her += PET_RADIUS;
  } else {
    // A cushion: 1.2 m square, 0.25 m high, its +x face at x = 0.6; she starts
    // touching its face from the floor. For the control it is a 1.2 m block:
    // a cushion is under her step, and a walk into it walks up onto it.
    const half = CONTROL ? 0.6 : 0.125;
    her += 0.6;
    physics.addStatic(R.ColliderDesc.cuboid(0.6, half, 0.6).setTranslation(0, half, 0), 'cushion');
  }
  physics.flush();
  physics.step(1 / 60);
  if (other === 'pet') {
    pet = new CrowdBody(physics, { radius: PET_RADIUS, height: 1.1 }, 'companion');
    pet.body.place(0, 0.01, 0);
  }
  const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her');
  body.place(her, 0.01, 0);
  physics.step(0);
  const dt = 1 / fps;
  // Away is +x; the bearing turns it towards +z.
  const a = (bearing * Math.PI) / 180;
  const vx = Math.cos(a) * SPEED;
  const vz = Math.sin(a) * SPEED;
  const x0 = body.feet.x;
  const z0 = body.feet.z;
  for (let t = 0; t < 1 - 1e-9; t += dt) {
    body.velocity.set(vx, 0, vz);
    body.move(dt);
    pet?.walk(0, 0, dt);
    physics.step(dt);
  }
  const moved = Math.hypot(body.feet.x - x0, body.feet.z - z0);
  physics.dispose();
  return moved;
}

let wrong = 0;
let asked = 0;
for (const other of ['pet', 'cushion'] as const) {
  for (const bearing of PUSHES) {
    const misses: string[] = [];
    let least = Infinity;
    for (const gap of GAPS) {
      for (const fps of FPS) {
        asked += 1;
        const moved = walk(other, gap, bearing, fps);
        least = Math.min(least, moved);
        const free = moved >= SPEED * 0.9;
        if (CONTROL ? free : !free) {
          wrong += 1;
          if (misses.length < 4) misses.push(`gap ${gap} m at ${fps} fps: ${moved.toFixed(2)} m`);
        }
      }
    }
    console.log(`  ${other}, pushed ${bearing}° from away: least ${least.toFixed(2)} m of ${SPEED.toFixed(2)}${misses.length ? ` — WRONG: ${misses.join('; ')}` : ''}`);
  }
}
console.log(`${CONTROL ? 'CONTROL (pushed into it): ' : ''}${wrong} of ${asked} walks ${CONTROL ? 'went free into it' : 'held her back from walking away'}`);
process.exit(wrong === 0 ? 0 : 1);

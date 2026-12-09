/**
 * **A companion shoving her never shoves her into a wall.** Her body stands
 * beside a wall (flush within her skin, or a little off it); a companion's
 * body (a kitten's, 0.55 m) is put into her from the other side, overlapping
 * her by 0.05-0.4 m, coming at her straight or slanting; one frame of the
 * world. Her body must stay out of the wall: her middle no nearer its face
 * than her radius less 5 mm.
 *
 * Seen in check:exits: Keeb-Kerb overlapping her in hotel.breakfast pushed
 * her (0.202, 0.001, 0.247) in one frame, resting flush on the east wall,
 * and she ended 0.19 m inside it — `pushOut`'s sweep did not see a wall
 * already within its skin.
 *
 * The shove that does it is a *grazing* one: slanting 80-85° off the wall's
 * line, so the first round of `pushOut` stops a skin off the wall and the
 * next starts within its skin, where the sweep passes through. 9 Dec, before
 * `pushOut` slid off what she touches: 3 of 2520 into the wall, deepest
 * 0.032 m (gap 0.02, overlap 0.6, slant 85°, pet 0.86, wall 0.4 m); after: 0,
 * deepest 0.003 m (her own start, 3 mm in). Slants 0-50° alone never found it.
 * The real wall it was seen at (the hotel garden's north-east corner, her at
 * (-588.48, 0.01, 1646.84), a pet 0.45-0.86 m at 36 bearings, 5 overlaps):
 * 1 of 720 before (0.039 m in), 0 after.
 *
 * **Control** (`--control`): the same shoves with no wall — she must be put
 * out of the companion (moved at least half the overlap), so the instrument
 * can see a push at all.
 *
 * Run: `node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs
 * scripts/physics/shove-wall.mts [--control]`. Exits 1 when wrong.
 */
import { Physics } from '../../src/physics/Physics.ts';
import { loadPhysics } from '../../src/physics/rapier.ts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';

await loadPhysics();
const { CrowdBody } = await import('../../src/entities/npc/crowdBody.ts');

const CONTROL = process.argv.includes('--control');
const PETS = [0.55, 0.64, 0.86];
/** Wall half-thicknesses, metres. */
const WALLS = [0.05, 0.2];
/** Where the scene is built: at the origin, and out where the hotel's rooms are (float precision). */
const ORIGINS = [[0, 0], [-588, 860]] as const;
/** The wall's face is at x = 0; she is on its -x side. */
const GAPS = [0.01, 0.005, 0.02, 0.05, 0, -0.003, -0.008];
const OVERLAPS = [0.05, 0.1, 0.2, 0.4, 0.6];
/** Degrees the shove slants from straight into the wall. */
const SLANTS = [0, 30, 50, 70, 80, 85];

let wrong = 0;
let cases = 0;
let worst = -Infinity;
let worstAt = '';
for (const [ox, oz] of ORIGINS) for (const PET_RADIUS of PETS) for (const half of WALLS) for (const gap of GAPS) {
  for (const overlap of OVERLAPS) {
    for (const slant of SLANTS) {
      const physics = new Physics();
      const R = physics.R;
      physics.addStatic(R.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(ox, -0.5, oz), 'floor');
      if (!CONTROL) physics.addStatic(R.ColliderDesc.cuboid(half, 1.5, 5).setTranslation(ox + half, 1.5, oz), 'wall');
      physics.flush();
      physics.step(1 / 60);
      const herX = -PLAYER_RADIUS - gap;
      const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her');
      body.place(ox + herX, 0.01, oz);
      physics.step(0);
      // The companion comes from the far side, slanting by `slant`.
      const a = (slant * Math.PI) / 180;
      const d = PLAYER_RADIUS + PET_RADIUS - overlap;
      const pet = new CrowdBody(physics, { radius: PET_RADIUS, height: 1.1 }, 'companion');
      pet.body.place(ox + herX - Math.cos(a) * d, 0.01, oz - Math.sin(a) * d);
      physics.step(1 / 60);
      const x = body.feet.x - ox;
      const into = x + PLAYER_RADIUS; // > 0: her body past the wall's face
      cases += 1;
      if (CONTROL) {
        const moved = Math.hypot(x - herX, body.feet.z - oz);
        if (moved < overlap / 2) {
          wrong += 1;
          console.log(`  CONTROL gap ${gap} overlap ${overlap} slant ${slant}°: she moved only ${moved.toFixed(3)} m`);
        }
      } else {
        if (into > worst) {
          worst = into;
          worstAt = `gap ${gap}, overlap ${overlap}, slant ${slant}°, pet ${PET_RADIUS}, wall ${2 * half} m, at ${ox},${oz}`;
        }
        if (into > 0.005) {
          wrong += 1;
          console.log(`  at ${ox},${oz} pet ${PET_RADIUS} wall ${2 * half} m gap ${gap} overlap ${overlap} slant ${slant}°: her body ${into.toFixed(3)} m into the wall`);
        }
      }
      pet.dispose();
      body.dispose();
    }
  }
}
if (CONTROL) console.log(`control: ${wrong} of ${cases} shoves with no wall left her in the companion (must be 0)`);
else console.log(`${wrong} of ${cases} shoves put her into the wall; deepest ${worst.toFixed(3)} m (${worstAt})`);
process.exit(wrong ? 1 : 0);

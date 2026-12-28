#!/usr/bin/env node
/**
 * Numeric proof for the family's ferris-wheel note (27 July 2026): *"the pet
 * should sit on a chair that is lower than the player's so it is easier to see
 * above their head"*.
 *
 * Every cute thing that can ride, sat in its low chair, must have the top of
 * its head **below the player's eye line** — and must fit inside the car
 * without poking through the glass. The car's numbers are `carPlan.ts`'s own,
 * for each kind of car.
 *
 * The passenger sizes are **measured**, not declared: each was read off a
 * `Box3` around the built model in a headless three.js scene. That matters —
 * the same exercise is what turned up `sizeToStandard` ignoring pets' ears and
 * rendering a 2.12 m bunny. Keeb-Kerb's row is measured on every run instead
 * ({@link measuredPet}), because its size is a rule rather than the one
 * standard height, and a copy of a rule's answer passes after the rule is gone.
 * That one row needs the TypeScript resolver, hence the `--import` in its
 * `package.json` script.
 *
 * Run with: pnpm run check:gondola-sightline
 */

import {
  CAR_KINDS,
  CAR_ROOM_RADIUS,
  CAR_WINDOW,
  GONDOLA_EYE as EYE,
  PET_CHAIR_SEAT_Y,
  PET_CHAIR_X,
  PET_CHAIR_Z,
  PLAYER_SEAT_Y,
} from '../src/minigames/ferrisWheel/carPlan.ts';

/**
 * One pet's row, measured off the pet as `createPet` builds it: its visible
 * points (skin and morphs applied, ink outlines included as drawn), `top` above
 * its own origin, `width` across (X) and `depth` front to back (Z).
 */
async function measuredPet(kind) {
  await import('./headless-canvas.mjs');
  await import('./lib/keebKerbPetBody.mts');
  const { createPet } = await import('../src/art/models/pets.ts');
  const { visiblePoints } = await import('../src/art/style/measure.ts');
  const pet = createPet(kind);
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  visiblePoints(pet.root, (point) => {
    for (const axis of ['x', 'y', 'z']) {
      min[axis] = Math.min(min[axis], point[axis]);
      max[axis] = Math.max(max[axis], point[axis]);
    }
  });
  pet.dispose?.();
  const row = { id: `pet.${kind}`, top: max.y, width: max.x - min.x, depth: max.z - min.z };
  if (![row.top, row.width, row.depth].every(Number.isFinite) || row.width <= 0) {
    throw new Error(`check:gondola-sightline: measuring pet.${kind} gave ${JSON.stringify(row)} — nothing was measured`);
  }
  console.log(`pet.${kind} measured as built: top ${row.top.toFixed(3)}, width ${row.width.toFixed(3)}, depth ${row.depth.toFixed(3)}`);
  return row;
}

// ---- measured from the built models (headless three.js Box3) --------------
// `top` is metres above the model's own origin, which the asset contract puts
// at the base. Outline hulls included, so these are the true silhouettes.
const RIDERS = [
  { id: 'pet.bunny', top: 1.46, width: 0.658, depth: 0.79 },
  { id: 'pet.kitten', top: 1.46, width: 0.814, depth: 1.061 },
  { id: 'pet.mouse', top: 1.46, width: 0.866, depth: 1.01 },
  { id: 'pet.puff', top: 1.46, width: 1.201, depth: 1.264 },
  { id: 'pet.ripika', top: 1.48, width: 1.206, depth: 0.86 },
  // Keeb-Kerb (#799) is measured off the built pet, below, not copied: its
  // size is a rule (as tall as every pet unless that makes it wider than the
  // widest other companion — `sizeToWidthCap`, `WIDTH_CAPPED_PETS`), so a copied
  // row would go on passing after the rule had gone. The first pet, at the
  // game's own ear spread, measured 1.606 m wide, and an outer chair put its
  // ear 1.853 m out against the 1.8 m glass — this row is what said so.
  await measuredPet('keebKerb'),
  { id: 'toy.biscuit', top: 1.16, width: 0.984, depth: 0.892 },
  { id: 'toy.star', top: 0.37, width: 0.378, depth: 0.312 },
  // A balloon's origin is the bottom of its string, so it is tied to the
  // chair's feet rather than sat on the cushion — see `gondola.ts`.
  { id: 'balloon.corgi', top: 1.735, width: 0.892, depth: 0.659, tied: true },
];

let failures = 0;

function fail(message) {
  console.error(`FAIL: ${message}`);
  failures += 1;
}

console.log(
  `Every car a round room, ${CAR_ROOM_RADIUS} m from its middle to the glass. `
    + `Player's cushion ${PLAYER_SEAT_Y}, eye ${EYE.y}. Pets' cushion ${PET_CHAIR_SEAT_Y}.\n`,
);

// 1. The whole point: nobody's head reaches the eye line.
console.log('Head clearance under the player\'s eye:');
for (const rider of RIDERS) {
  const seatY = rider.tied ? 0 : PET_CHAIR_SEAT_Y;
  const headTop = seatY + rider.top;
  const clearance = EYE.y - headTop;
  const grazeDegrees = (Math.atan2(clearance, EYE.z - PET_CHAIR_Z) * 180) / Math.PI;
  console.log(
    `  ${rider.id.padEnd(14)} head ${headTop.toFixed(3)} m  clearance ${clearance.toFixed(3)} m`
      + `  (view clear above ${grazeDegrees.toFixed(1)}° below the horizon)`,
  );
  if (clearance <= 0) fail(`${rider.id}'s head (${headTop.toFixed(3)}) reaches the eye line (${EYE.y})`);
}

// 2. The chair is lower than the player's, which is what was actually asked for.
if (PET_CHAIR_SEAT_Y >= PLAYER_SEAT_Y) {
  fail(`the pets' cushion (${PET_CHAIR_SEAT_Y}) is not below the player's (${PLAYER_SEAT_Y})`);
} else {
  console.log(`\nPets' cushion sits ${(PLAYER_SEAT_Y - PET_CHAIR_SEAT_Y).toFixed(2)} m below the player's.`);
}

// 3. Nobody on the low chair pokes out through the round of glass.
console.log('\nFit inside the glass:');
for (const rider of RIDERS) {
  // The furthest of its round from the room's middle.
  const reach = Math.max(...Array.from({ length: 72 }, (_, i) => Math.hypot(PET_CHAIR_X + (Math.cos((i * Math.PI) / 36) * rider.width) / 2, PET_CHAIR_Z + (Math.sin((i * Math.PI) / 36) * rider.depth) / 2)));
  console.log(`  ${rider.id.padEnd(14)} reaches ${reach.toFixed(3)} / ${CAR_ROOM_RADIUS}`);
  if (!(reach <= CAR_ROOM_RADIUS)) fail(`${rider.id} reaches ${reach.toFixed(3)} from the middle, past the glass at ${CAR_ROOM_RADIUS}`);
}

// 4. In every kind of car: sky enough through the front window, and room over
//    her head. The highest thing in the space show is the alien's saucer, which
//    tops out at y = 6.2 m at a range of 21 m, about 12 degrees up.
console.log('');
for (const kind of CAR_KINDS) {
  const { sill, head } = CAR_WINDOW[kind];
  const across = CAR_ROOM_RADIUS + EYE.z;
  const up = (Math.atan2(head - EYE.y, across) * 180) / Math.PI;
  const down = (Math.atan2(EYE.y - sill, across) * 180) / Math.PI;
  console.log(`${kind.padEnd(8)} clear from ${down.toFixed(1)}° below the horizon to ${up.toFixed(1)}° above it; ${(head - EYE.y).toFixed(2)} m over her eye.`);
  if (up < 12.5) fail(`${kind}: only ${up.toFixed(1)}° of sky through the front window; the saucer sits at ~12°`);
  if (down < 12.5) fail(`${kind}: only ${down.toFixed(1)}° below the horizon through the front window`);
  if (head - EYE.y < 0.5) fail(`${kind}: only ${(head - EYE.y).toFixed(2)} m of headroom above the eye`);
}

console.log(
  failures === 0
    ? '\nPASS: every rider sits below the eye line and inside the glass.'
    : `\n${failures} FAILURE(S)`,
);
process.exit(failures === 0 ? 0 : 1);

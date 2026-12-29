#!/usr/bin/env node
/**
 * Numeric proof for architecture-review S1, re-shaped for the market (#403).
 *
 * Reads the stalls' places from their one owner, `src/world/building/layout.ts`.
 *
 * ## Why this had to be rewritten twice
 *
 * It began as **intervals along a wall**, which could only ever compare two
 * units that shared a wall. Halving the plate (#403) moved a unit to a
 * different wall and the check could not express the question, so it was
 * rewritten to compare real interior-local **rectangles** — and immediately
 * caught two shops meeting in a corner, which the interval form had been
 * structurally unable to see.
 *
 * Then the shops became a **market of free-standing stalls**, and rectangles
 * on their own stopped being enough again: a stall has no wall to be "along",
 * and its aisle is the whole point. So this now asserts the things a market
 * has and a parade of shopfronts does not — that the aisle is walkable, that
 * every serving spot is *in* its aisle rather than behind its own stall, and
 * that no stall stands in the toilets.
 *
 * ## And then the floors split (#377/#380), which is the fourth reshaping
 *
 * The market ran as **two** aisles because the great hall's hearth and the
 * stairwell's pick radius were on the same deck as it and had to be worked
 * around. Both are somewhere else now — the hall is its own space and the
 * stairwell does not exist — so it is one aisle between four stalls and three,
 * and the shaft clause is deleted because there are no shafts.
 *
 * The clause that replaces it is the one that matters most now: **every stall
 * is on the same floor.** They were on decks 0, 1, 2 and 3, which is why no
 * floor ever showed more than two of them and the grid read as a kiosk rather
 * than a market. That was invisible to every assertion here, because
 * height-blind collision made the deck irrelevant to spacing — so the check
 * happily proved a well-spaced market that a child could never see.
 *
 * **The lesson worth keeping: seven cells were clear by footprint and six were
 * clear once the queue keep-out was measured.** A check that cannot express
 * the arrangement it is checking passes vacuously, which is the failure this
 * project keeps paying for. If the layout changes shape again, change this
 * check's shape with it rather than leaving it green and blind.
 *
 * Run with: pnpm run check:shop-spacing
 */

import {
  LIFT_FRONT,
  MALL_STALLS,
  MARKET_AISLE_WIDTH as AISLE,
  MARKET_PITCH_X as PITCH_X,
  MARKET_STALL as STALL,
  SHOP_PICK_RADIUS as SHOP_PICK,
  SHOP_SCALE as SCALE,
  SHOP_STAND_Z,
  TOILET_ROOM,
} from '../src/world/building/layout.ts';
import { benchFootprints, DECK_ROUNDEL as ROUNDEL, PLANTER_RADIUS, planterRing } from '../src/world/building/dressing.ts';
import { INTERIOR_HALF_X, INTERIOR_HALF_Z } from '../src/core/constants.ts';
import { PLAYER_RADIUS } from '../src/core/constants.ts';
import { TAP_FINGER_METRES as TAP_FINGER } from '../src/world/tapSpacing.ts';

/** Two children passing, with elbow room. */
const WALK_AISLE = 2 * PLAYER_RADIUS + 1.2;
/** The perimeter ceiling beam. */
const BEAM = 0.8;
/** How far a served child sticks out into the lane. */
const QUEUE_DEPTH = SHOP_STAND_Z - STALL / 2 + PLAYER_RADIUS;

/** Every stall as it is laid out, and which way along Z it looks. */
const units = MALL_STALLS.map((u) => ({ ...u, face: Math.cos(u.yaw) > 0 ? 1 : -1 }));

const stallRect = (u) => ({
  minX: u.x - STALL / 2,
  maxX: u.x + STALL / 2,
  minZ: u.z - STALL / 2,
  maxZ: u.z + STALL / 2,
});
/**
 * The **tap target** sits on the counter itself (`interactZones.ts`) — inside
 * the stall's own half, and
 * rightly so: you tap the counter.
 */
const tapPoint = (u) => ({ x: u.x, z: u.z + u.face * 1.15 * SCALE });
const standPoint = (u) => ({ x: u.x, z: u.z + u.face * SHOP_STAND_Z });

const overlaps = (a, b) => a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;
const fmt = (r) =>
  `x[${r.minX.toFixed(2)}, ${r.maxX.toFixed(2)}] z[${r.minZ.toFixed(2)}, ${r.maxZ.toFixed(2)}]`;

console.log(`Plate ${(INTERIOR_HALF_X * 2).toFixed(2)} x ${(INTERIOR_HALF_Z * 2).toFixed(2)} m`);
console.log(
  `Market: stall ${STALL} m, along-row pitch ${PITCH_X.toFixed(2)} m, ` +
    `aisle at least ${AISLE.toFixed(2)} m\n`,
);
for (const u of units) {
  console.log(
    `  ${u.id.padEnd(12)} floor ${u.deck}  ` +
      `${fmt(stallRect(u))}  faces ${u.face > 0 ? '+Z' : '-Z'}`,
  );
}

/** What stands on the mall besides stalls. */
const fixtures = {
  toilets: TOILET_ROOM,
};

let failures = 0;
const fail = (m) => {
  console.error(`FAIL: ${m}`);
  failures += 1;
};

// 1. No two stalls occupy the same floor. Height-blind collision, so this is
//    every pair regardless of storey.
for (let i = 0; i < units.length; i += 1) {
  for (let j = i + 1; j < units.length; j += 1) {
    if (overlaps(stallRect(units[i]), stallRect(units[j]))) {
      fail(`${units[i].id} and ${units[j].id} occupy the same floor`);
    }
  }
}

// 2. **Every stall faces the walking camera, with a lane in front of it.**
//
//    Jim, of the front row, 27 and 28 December 2026: *"Rotate candy floss and
//    balloon stalls 180° so they more face the camera"*, *"ice cream also needs
//    rotating 180º"*.
//
//    - Each lane is measured to whatever is in front of that stall (the
//      nearest rank with a stall within a pitch of it, the toilets, or the
//      wall) and holds everyone who has to be in it: the child being served,
//      two more walking past, and whoever is served across it, if a stall
//      there looks back.
{
  for (const u of units) {
    const front = u.z + u.face * (STALL / 2);
    const wall = { what: 'the wall', gap: (u.face * (INTERIOR_HALF_Z - BEAM) - front) * u.face, back: false };
    const ahead = [wall];
    for (const o of units) {
      if ((o.z - u.z) * u.face <= STALL / 2 || Math.abs(o.x - u.x) >= PITCH_X) continue;
      ahead.push({ what: o.id, gap: (o.z - u.face * (STALL / 2) - front) * u.face, back: o.face === -u.face });
    }
    const wide = stallRect(u);
    for (const [what, s] of Object.entries(fixtures)) {
      const near = u.face > 0 ? s.minZ : s.maxZ;
      if (s.minX < wide.maxX && wide.minX < s.maxX && (near - front) * u.face > 0) ahead.push({ what, gap: (near - front) * u.face, back: false });
    }
    const gap = Math.min(...ahead.map((a) => a.gap));
    const nearest = ahead.filter((a) => a.gap < gap + 0.001);
    const back = nearest.some((a) => a.back);
    if (u.face < 0) fail(`${u.id} has its back to the walking camera`);
    // A millimetre of tolerance, and only that: float association, never design margin.
    const wanted = QUEUE_DEPTH + WALK_AISLE + (back ? QUEUE_DEPTH : 0) - 0.001;
    const to = nearest.map((a) => a.what).join(' and ');
    if (gap < wanted) {
      fail(
        `the lane between ${u.id} and ${to} is ${gap.toFixed(2)} m: it has to hold a child being served ` +
          `(${QUEUE_DEPTH.toFixed(2)} m)${back ? ' on each side' : ''} plus two walking past ` +
          `(${WALK_AISLE.toFixed(2)} m), so ${wanted.toFixed(2)} m`,
      );
    } else console.log(`  ${u.id.padEnd(12)} ${gap.toFixed(2)} m to ${to}, needs ${wanted.toFixed(2)} m`);
  }
}

// 2b. **Every stall is on the same floor.** The clause that would have caught
//     the market nobody could see: seven stalls spread over four decks are
//     perfectly spaced and never appear together in a frame.
{
  const floors = [...new Set(units.map((u) => u.deck))];
  if (floors.length !== 1) {
    fail(
      `the market is spread over ${floors.length} floors (${floors.join(', ')}) — no floor shows ` +
        `more than a couple of stalls, which is a kiosk, not a market`,
    );
  } else {
    console.log(`  all ${units.length} stalls on floor ${floors[0]}: one room, one market`);
  }
}

// 3. Every serving spot is IN its aisle, not behind its own stall — the thing
//    that makes a stall face the child rather than the wall.
for (const u of units) {
  const t = standPoint(u);
  const dot = { minX: t.x - 0.01, maxX: t.x + 0.01, minZ: t.z - 0.01, maxZ: t.z + 0.01 };
  for (const other of units) {
    if (overlaps(dot, stallRect(other))) {
      fail(
        other === u
          ? `${u.id}'s serving spot is inside its own stall`
          : `${u.id}'s serving spot is inside ${other.id}`,
      );
    }
  }
  const intoAisle = (t.z - u.z) * u.face;
  if (intoAisle <= STALL / 2) fail(`${u.id}'s serving spot is not in its aisle`);
}

// 4. No two tap targets crowd each other — including across an aisle, which is
//    the pairing a grid creates and a wall never did.
for (let i = 0; i < units.length; i += 1) {
  for (let j = i + 1; j < units.length; j += 1) {
    const a = tapPoint(units[i]);
    const b = tapPoint(units[j]);
    const gap = Math.hypot(a.x - b.x, a.z - b.z) - SHOP_PICK;
    if (gap < TAP_FINGER) {
      fail(
        `${units[i].id} and ${units[j].id} tap targets sit ${gap.toFixed(2)} m apart beyond the pick ` +
          `radius — a tap aimed at one does the other (rule: ${TAP_FINGER} m)`,
      );
    }
  }
}

// 5. Nothing leaves the plate or stands under a perimeter ceiling beam.
for (const u of units) {
  const r = stallRect(u);
  if (
    r.minX < -INTERIOR_HALF_X + BEAM ||
    r.maxX > INTERIOR_HALF_X - BEAM ||
    r.minZ < -INTERIOR_HALF_Z + BEAM ||
    r.maxZ > INTERIOR_HALF_Z - BEAM
  ) {
    fail(`${u.id} ${fmt(r)} leaves the plate or stands under a perimeter beam`);
  }
}

// 6. No stall stands in the toilets.
//
//    The four shafts — stairwell, escalator, trampoline, helter — were listed
//    here too. All four are gone with #377: there is nothing left on the mall
//    for a stall to stand inside except the loo.
for (const u of units) {
  for (const [name, s] of Object.entries(fixtures)) {
    if (overlaps(stallRect(u), s)) fail(`${u.id} stands in the ${name}`);
  }
}

// 7. **No stall stands on the roundel, or on its ring of planters.**
//
//    New with #446, and it is the constraint the spread actually ran into: the
//    market grew southwards until the only thing left in its way was the floor
//    medallion by the front door, which is a disc rather than a rectangle and
//    so could not be expressed as a fixture above. The planters are props, and
//    a castle prop gets no collider (indoor collision is height-blind), so
//    placement is the only thing keeping a stall from growing through one.
{
  /** The planters stand inside the disc, so the disc is the whole obstacle. */
  const reach = ROUNDEL.radius;
  for (const u of units) {
    const r = stallRect(u);
    const dx = Math.max(r.minX - ROUNDEL.x, 0, ROUNDEL.x - r.maxX);
    const dz = Math.max(r.minZ - ROUNDEL.z, 0, ROUNDEL.z - r.maxZ);
    const clear = Math.hypot(dx, dz) - reach;
    if (clear < 0) {
      fail(
        `${u.id} ${fmt(r)} overlaps the roundel (centre ${ROUNDEL.x.toFixed(2)}, ` +
          `${ROUNDEL.z.toFixed(2)}, reach ${reach.toFixed(2)} m) by ${(-clear).toFixed(2)} m`,
      );
    }
    const t = standPoint(u);
    const room = Math.hypot(t.x - ROUNDEL.x, t.z - ROUNDEL.z) - reach - PLAYER_RADIUS;
    if (room < 0) fail(`${u.id}'s serving spot is among the roundel's planters by ${(-room).toFixed(2)} m`);
  }
}

// 8. **The lift's front is clear** (Jim, 29 December 2026: *"too close to the
//    lift"*): out from its doors and past them on both sides, of stalls, of
//    whoever is being served at one, and of benches and planters.
{
  const [deck] = units.map((u) => u.deck);
  const things = [
    ...units.map((u) => ({ what: `the ${u.id} stall`, ...stallRect(u) })),
    ...units.map((u) => ({ what: `whoever is served at the ${u.id} stall`, minX: u.x - PLAYER_RADIUS, maxX: u.x + PLAYER_RADIUS, minZ: standPoint(u).z - PLAYER_RADIUS, maxZ: standPoint(u).z + PLAYER_RADIUS })),
    ...benchFootprints(deck).map((b) => ({ what: 'a bench', minX: b.x - b.halfX, maxX: b.x + b.halfX, minZ: b.z - b.halfZ, maxZ: b.z + b.halfZ })),
    ...planterRing(deck).map((p) => ({ what: 'a planter', minX: p.x - PLANTER_RADIUS, maxX: p.x + PLANTER_RADIUS, minZ: p.z - PLANTER_RADIUS, maxZ: p.z + PLANTER_RADIUS })),
  ];
  const off = (r) => Math.hypot(Math.max(r.minX - LIFT_FRONT.maxX, 0, LIFT_FRONT.minX - r.maxX), Math.max(r.minZ - LIFT_FRONT.maxZ, 0, LIFT_FRONT.minZ - r.maxZ));
  for (const thing of things) if (overlaps(thing, LIFT_FRONT)) fail(`${thing.what} ${fmt(thing)} stands in front of the lift ${fmt(LIFT_FRONT)}`);
  const near = things.reduce((a, b) => (off(b) < off(a) ? b : a));
  console.log(`  the lift's front ${fmt(LIFT_FRONT)}: the nearest of ${things.length} things is ${near.what}, ${off(near).toFixed(2)} m from it`);
}

console.log(
  failures === 0
    ? `\nPASS: ${units.length} stalls on one floor, every stall with a lane in front of it, ` +
        `every one facing the camera, every serving spot in a lane.`
    : `\n${failures} FAILURE(S)`,
);
process.exit(failures === 0 ? 0 : 1);

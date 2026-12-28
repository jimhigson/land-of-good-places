import './headless-canvas.mjs';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { roomFor, Walker, HER } from './lib/bodyProbe.mts';

// The park first, everything seed-dependent after it (CLAUDE.md, the
// test/procgen trap). Headless, the castle's interior is furnished up front
// (`lib/eagerInteriors.mts`), so the great hall stands as the game builds it.
const park = quietly(() => buildHeadlessPark());
const { CASTLE_FLOORS, CASTLE_HALL, floorX, floorZ } = await import('../src/world/building/floors.ts');
const { PLAYER_RADIUS, INTERIOR_HALF_Z, PARADE_MEMBER_RADIUS } = await import('../src/core/constants.ts');
const { BUILDING_BASE_Y, LIFT_STAND_X, LIFT_DOOR_Z, insideInterior, TOILET_BASIN_X, TOILET_DECK, TOILET_PAN_X, TOILET_ROOM, TOILET_STAND_X, TOILET_STAND_Z } = await import('../src/world/building/layout.ts');
const { CASTLE_GREAT_HALL_DECK, greatHallFreePlaces, greatHallPetPlaces, greatHallSolids } = await import(
  '../src/world/building/castleFurniture.ts'
);
const physics = park.world.physics;
physics.flush();

/**
 * **The banquet is solid, and she can still walk to a place and sit down.**
 *
 * Jim, on #453: *"Banquet hall looks good but you can walk straight through the
 * tables — they should be solid."* Making them solid is half a fix; the other
 * half is that the hall's whole point is that she can sit and eat, and a
 * collider that walls off a free place turns that action into a tease. Both
 * halves are one question — *what floor can she still reach?* — so they are one
 * check.
 *
 * Can she still walk from the lift to every place she is invited to sit in,
 * now the banquet is solid? And is the banquet actually solid?
 *
 * A flood fill over the hall's floor, at the player's own radius, from where
 * the lift puts her down. **With a control run first**, because a fill that
 * agrees with you for the wrong reason is worse than no fill: if the fill
 * cannot leave the lift alcove it will report every seat unreachable and look
 * exactly like a correct catastrophic finding.
 */

const CELL = 0.2;

/**
 * **The banquet's own solids** (#891): the physics solids the game made from
 * the drawn tables, benches and the pets' table (`castleFurniture.ts` marks
 * them where it draws them), found in the park's physics world by what they
 * are. Not a copy of them: a check that rebuilt these boxes itself would keep
 * passing after the real ones changed shape.
 */
const BANQUET = new Set(['banquet table', 'banquet bench', "the pets' table"]);
const banquetSolids: { setEnabled(on: boolean): void }[] = [];
physics.world.forEachCollider((c) => {
  const info = physics.infoOf(c);
  if (info?.owner === 'castle' && BANQUET.has(info.what)) banquetSolids.push(c);
});

/** The hall as the game built it, with the banquet's solids in it or taken out. */
function withBanquet(solid: boolean): void {
  for (const c of banquetSolids) c.setEnabled(solid);
  physics.stepWorld();
}

/**
 * Every cell of the hall's floor a body `radius` round (and `height` tall) has
 * room to stand on, flooded from the lift — asked of the physics world
 * (`bodyProbe.mts`'s `roomFor`).
 */
function fill(radius = PLAYER_RADIUS, height = HER.height): Set<string> {
  const startX = floorX(CASTLE_HALL, LIFT_STAND_X);
  const startZ = floorZ(CASTLE_HALL, LIFT_DOOR_Z);
  const key = (cx: number, cz: number): string => `${cx},${cz}`;
  // **Walkable floor, not merely clear air.** The first draft asked only
  // whether a circle was clear, and its control caught it: the fill walked
  // straight out through the lift doorway and flooded 354516 cells of the
  // empty world outside the shell, so "reachable" would have meant
  // "reachable, possibly by walking through the wall of the castle". Off the
  // plate there is no floor, so the plate is the fill's real boundary and
  // `insideInterior` is the function that owns it.
  const clear = (cx: number, cz: number): boolean => {
    const x = startX + cx * CELL;
    const z = startZ + cz * CELL;
    if (!insideInterior(x - CASTLE_HALL.originX, z - CASTLE_HALL.originZ)) return false;
    return roomFor(physics, x, z, BUILDING_BASE_Y, radius, height);
  };

  const seen = new Set<string>();
  const queue: [number, number][] = [[0, 0]];
  seen.add(key(0, 0));
  const REACH = Math.ceil(60 / CELL);
  while (queue.length > 0) {
    const [cx, cz] = queue.pop()!;
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (Math.abs(nx) > REACH || Math.abs(nz) > REACH) continue;
      const k = key(nx, nz);
      if (seen.has(k)) continue;
      if (!clear(nx, nz)) continue;
      seen.add(k);
      queue.push([nx, nz]);
    }
  }
  return seen;
}

/** Is a world point within half a cell of somewhere the fill reached? */
function reached(seen: Set<string>, x: number, z: number): boolean {
  const cx = Math.round((x - floorX(CASTLE_HALL, LIFT_STAND_X)) / CELL);
  const cz = Math.round((z - floorZ(CASTLE_HALL, LIFT_DOOR_Z)) / CELL);
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dz = -1; dz <= 1; dz += 1) {
      if (seen.has(`${cx + dx},${cz + dz}`)) return true;
    }
  }
  return false;
}

let bad = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) bad += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
};

const solids = greatHallSolids(CASTLE_GREAT_HALL_DECK);
const free = greatHallFreePlaces(CASTLE_GREAT_HALL_DECK);
const pets = greatHallPetPlaces(CASTLE_GREAT_HALL_DECK);
console.log(`banquet: ${solids.length} solids, ${free.length} free places, ${pets.length} pet places\n`);

// **#453 itself.** One run per feast row plus the pets' table: fewer than two
// solids means the hall is back to furniture you walk through, which is the
// state Jim reported and the whole reason this file exists.
say(
  solids.length >= 2,
  `the banquet lays out ${solids.length} solid footprints (a run each, plus the pets' table)`,
);
// And the game made them solid: the physics world holds the drawn tables,
// benches and pets' table as solids of their own.
say(
  banquetSolids.length >= solids.length,
  `the physics world holds ${banquetSolids.length} banquet solids, made from their drawings`,
);

// ---------------------------------------------------------------------------
// CONTROL. Run the fill on the hall with the banquet's solids taken out. If the
// instrument is sound, every free place is reachable and every table centre is
// too — because without colliders there is nothing to stop her. A control that
// fails means the fill is measuring the alcove, the wall or the grid, and
// nothing it says about the real run can be believed.
// ---------------------------------------------------------------------------
console.log('CONTROL — the same fill on the hall with the banquet\'s solids taken out:');
{
  withBanquet(false);
  const seen = fill();
  withBanquet(true);
  say(seen.size > 2000, `the fill leaves the lift alcove: ${seen.size} cells reached`);
  say(
    free.every((seat) => reached(seen, floorX(CASTLE_HALL, seat.standX), floorZ(CASTLE_HALL, seat.standZ))),
    'every free place\'s stand spot is reachable with nothing in the way',
  );
  say(
    solids.every((solid) => reached(seen, floorX(CASTLE_HALL, solid.x), floorZ(CASTLE_HALL, solid.z))),
    'the middle of every table is reachable with nothing in the way (it must be, or the fill is wrong)',
  );
  // And the fill must be able to say NO. Outside the shell there is no floor.
  say(
    !reached(seen, floorX(CASTLE_HALL, 0), floorZ(CASTLE_HALL, INTERIOR_HALF_Z + 4)),
    'a point outside the south wall is NOT reachable',
  );
}

// ---------------------------------------------------------------------------
// THE REAL RUN.
// ---------------------------------------------------------------------------
console.log('\nWITH the banquet solid:');
{
  const seen = fill();
  say(seen.size > 2000, `the fill still leaves the lift alcove: ${seen.size} cells reached`);

  for (const [i, seat] of free.entries()) {
    const sx = floorX(CASTLE_HALL, seat.standX);
    const sz = floorZ(CASTLE_HALL, seat.standZ);
    say(reached(seen, sx, sz), `free place ${i} — she can walk to its stand spot (${seat.standX.toFixed(2)}, ${seat.standZ.toFixed(2)})`);
  }
  // **A companion is 0.22 m, not 0.62 m**, so the question that matters is
  // whether its place is *inside* a solid, not whether a player-sized body
  // could flood-fill to it. The first draft asked at `PLAYER_RADIUS` and
  // failed the pet at the north end of the table, which stands 0.68 m clear
  // of the run's face: no room for a child, all the room in the world for a
  // rabbit. Its body is the least any companion's is (`Parade.ts`: never
  // squatter than it is round, so 0.44 m tall).
  const petSeen = fill(PARADE_MEMBER_RADIUS, 2 * PARADE_MEMBER_RADIUS);
  for (const [i, place] of pets.entries()) {
    say(
      reached(petSeen, floorX(CASTLE_HALL, place.x), floorZ(CASTLE_HALL, place.z)),
      `pet place ${i} — a companion can still reach its bowl`,
    );
  }
  for (const [i, solid] of solids.entries()) {
    say(
      !reached(seen, floorX(CASTLE_HALL, solid.x), floorZ(CASTLE_HALL, solid.z)),
      `solid ${i} — the middle of it is NOT walkable any more`,
    );
  }
}

// ---------------------------------------------------------------------------
// And march a body at a run from every bearing, per CLAUDE.md's "probe it from
// outside, from many bearings" rule — a fill on a lattice can miss a hole
// narrower than its own cell.
// ---------------------------------------------------------------------------
console.log('\nMARCHED at every solid from 48 bearings each:');
// **Her own body, in the physics world** (#891, `bodyProbe.mts`'s `Walker`),
// 0.12 m a frame of 1/60 s (a gap you cannot walk into at a crawl you may
// still tunnel into at a real stride; see CLAUDE.md), every march starting on
// the hall's floor. **Restated for physics:** a bench is 0.36 m and a table
// stands a bench's step above it, so she can step up onto them — anything
// solid and not too high is something she can get on top of (Jim, 17 Oct
// 2026). What must never happen is her body *in* one: her middle within its
// footprint with her feet under its top. On top of it is counted apart.
const walker = new Walker(physics, 'check:hall-solid probe');
if (solids.length === 0) {
  say(false, 'there is nothing to march at — the banquet lays out nothing solid');
} else {
  for (const [i, target] of solids.entries()) {
    const tx = floorX(CASTLE_HALL, target.x);
    const tz = floorZ(CASTLE_HALL, target.z);
    const top = BUILDING_BASE_Y + target.top;
    let inside = 0;
    let onto = 0;
    let started = 0;
    for (let b = 0; b < 48; b += 1) {
      const angle = (b / 48) * Math.PI * 2;
      const sx = tx + Math.cos(angle) * 12;
      const sz = tz + Math.sin(angle) * 12;
      // Marches start on the floor she would stand on there — the flagstones,
      // or another run's bench or table — clear where her body starts: a start
      // in a wall or off the plate is not a walk at the banquet.
      if (!insideInterior(sx - CASTLE_HALL.originX, sz - CASTLE_HALL.originZ)) continue;
      const floor = physics.floorBelow(HER, sx, BUILDING_BASE_Y + 1, sz, 1.2, { people: false });
      if (!floor) continue;
      started += 1;
      walker.body.place(sx, floor.y, sz);
      let wasIn = false;
      let wasOn = false;
      for (let step = 0; step < 200; step += 1) {
        walker.step(-Math.cos(angle) * 0.12, -Math.sin(angle) * 0.12, 1 / 60);
        const p = walker.feet;
        const within =
          Math.abs(p.x - tx) < target.halfX - PLAYER_RADIUS && Math.abs(p.z - tz) < target.halfZ - PLAYER_RADIUS;
        if (!within) continue;
        if (p.y < top - 0.1) wasIn = true;
        else wasOn = true;
      }
      if (wasIn) inside += 1;
      else if (wasOn) onto += 1;
    }
    // Most bearings must have a floor to start on, or the walks are not
    // coming at the solid from round it.
    say(
      inside === 0 && started >= 12,
      `solid ${i} (top ${target.top.toFixed(3)} m) — ${inside} of ${started} walks got inside it` +
        ` (${onto} stepped up onto it; ${48 - started} bearings start off the floor)`,
    );
  }
}

// ---------------------------------------------------------------------------
// **And nothing solid is a trap.**
//
// The old engine's `addRectangle` was four walls round a hollow middle, and a
// mover inside one was never pushed out of it — measured in the running game
// on 1 September, where a body dropped on a run's own axis had not moved
// after eleven seconds because the two side walls pushed it exactly opposite
// amounts. It was reachable (jump onto the banquet, walk off the side, land
// on the flagstones between the benches).
//
// **Restated for physics (#891).** Every solid is solid all the way through
// now — a body cannot be stood inside one, only on it — so the way she gets
// to a solid's middle is by landing there, and the rule this clause holds is:
//
//   **A body dropped on the middle of every solid lands on it, not in it,
//   and can walk off it** — its own axis, the worst case, in each of four
//   directions, at least one of which must put her back on the flagstones
//   beside it. ("On it" is on its top or on something drawn higher there: a
//   bench run's footprint takes in the table between its benches.)
// ---------------------------------------------------------------------------
console.log('\nNO SOLID IS A TRAP — a body dropped on the middle of every one lands on it and walks off:');
for (const [i, solid] of solids.entries()) {
  const cx = floorX(CASTLE_HALL, solid.x);
  const cz = floorZ(CASTLE_HALL, solid.z);
  const top = BUILDING_BASE_Y + solid.top;
  walker.stand(cx, top + 1, cz, 3);
  const landedOn = walker.feet.y;
  let off = '';
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    walker.stand(cx, top + 1, cz, 3);
    for (let step = 0; step < 180 && off === ''; step += 1) {
      walker.step(dx * 0.05, dz * 0.05, 1 / 60);
      const p = walker.feet;
      const clear = Math.abs(p.x - cx) >= solid.halfX || Math.abs(p.z - cz) >= solid.halfZ;
      if (clear && Math.abs(p.y - BUILDING_BASE_Y) < 0.1) {
        off = `walked off ${dx !== 0 ? (dx > 0 ? '+x' : '-x') : dz > 0 ? '+z' : '-z'} onto the floor ${Math.hypot(p.x - cx, p.z - cz).toFixed(2)} m from its axis`;
      }
    }
    if (off !== '') break;
  }
  const onIt = landedOn >= top - 0.1;
  say(
    onIt && off !== '',
    `solid ${i} (top ${solid.top.toFixed(3)} m, half-width ${solid.halfX.toFixed(2)} m) — ` +
      `landed at ${(landedOn - BUILDING_BASE_Y).toFixed(3)} m over the floor${onIt ? ', on it' : ' — INSIDE it'}; ` +
      (off || 'could not walk off it in any of four directions — a child who lands on it is stuck'),
  );
}

// ---------------------------------------------------------------------------
// **The mall's toilets: the walls stop her, and the way in does not.** Walked
// from outside every few centimetres along the front and both sides, then in
// at the way in and out again.
// ---------------------------------------------------------------------------
console.log("\nTHE TOILETS' WALLS — walked at from outside, and in and out by the way in:");
{
  const mall = CASTLE_FLOORS[TOILET_DECK]!;
  const at = (x: number, z: number): { x: number; y: number; z: number } => ({ x: floorX(mall, x), y: BUILDING_BASE_Y, z: floorZ(mall, z) });
  const { minX, maxX, minZ, maxZ } = TOILET_ROOM;
  const inRoom = (feet: { x: number; z: number }): boolean => {
    const x = feet.x - mall.originX;
    const z = feet.z - mall.originZ;
    return x > minX && x < maxX && z > minZ && z < maxZ;
  };
  /** How much of the front, at her middle, she gets in by; a wall's worth at each side is what stops her. */
  const enters: number[] = [];
  let fronts = 0;
  for (let x = minX - 0.5; x <= maxX + 0.5; x += 0.1) {
    fronts += 1;
    // Straight at it, and stopped as soon as she is in or has slid along it: sliding round to the way in is no hole.
    let straight = true;
    let entered = false;
    walker.march(at(x, minZ - 1.5), at(x, maxZ), 0.12, 3.5, {
      dt: 1 / 60,
      each: (feet) => {
        if (Math.abs(feet.x - mall.originX - x) > 0.05) straight = false;
        if (straight && inRoom(feet)) entered = true;
      },
    });
    if (entered) enters.push(x);
  }
  const way = enters.length > 0 ? enters.at(-1)! - enters[0]! + 2 * PLAYER_RADIUS : 0;
  const unbroken = enters.every((x, i) => i === 0 || x - enters[i - 1]! < 0.11);
  say(unbroken && way > 2.7 && way < 3.1, `${enters.length} of ${fronts} walks at the front get in, all together: a way in ${way.toFixed(1)} m wide`);
  let through = 0;
  let sides = 0;
  for (const [from, to] of [[minX - 1.5, maxX], [maxX + 1.5, minX]] as const) {
    for (let z = minZ + 0.2; z < maxZ - 0.1; z += 0.1) {
      sides += 1;
      walker.march(at(from, z), at(to, z), 0.12, 4, { dt: 1 / 60 });
      if (inRoom(walker.feet)) through += 1;
    }
  }
  say(through === 0, `${through} of ${sides} walks at the sides go through`);
  const near = (x: number, z: number): boolean => Math.hypot(walker.feet.x - floorX(mall, x), walker.feet.z - floorZ(mall, z)) < 0.2;
  walker.march(at(TOILET_STAND_X, minZ - 2), at(TOILET_STAND_X, TOILET_STAND_Z), 0.12, TOILET_STAND_Z - minZ + 2, { dt: 1 / 60 });
  say(near(TOILET_STAND_X, TOILET_STAND_Z), 'she walks in to where she stands to use the toilet');
  for (const [what, x] of [['toilet', TOILET_PAN_X], ['basin', TOILET_BASIN_X]] as const) {
    walker.march(at(TOILET_STAND_X, TOILET_STAND_Z), at(x, TOILET_STAND_Z), 0.12, Math.abs(x - TOILET_STAND_X), { dt: 1 / 60 });
    say(near(x, TOILET_STAND_Z), `and in front of the ${what}`);
  }
  walker.march(at(TOILET_STAND_X, TOILET_STAND_Z), at(TOILET_STAND_X, minZ - 2), 0.12, TOILET_STAND_Z - minZ + 2, { dt: 1 / 60 });
  say(near(TOILET_STAND_X, minZ - 2), 'and out again');
}
walker.dispose();

console.log(bad === 0 ? '\nAll clauses passed.' : `\n${bad} clause(s) FAILED.`);
process.exit(bad === 0 ? 0 : 1);

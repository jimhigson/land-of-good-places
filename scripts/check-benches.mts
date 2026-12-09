/**
 * **The castle's benches are solid, you cannot get stuck in one, and making
 * them solid did not wall anything off** — issue #459.
 *
 * ```
 * node --no-warnings \
 *      --import ./scripts/ts-extension-resolver-register.mjs \
 *      scripts/check-benches.mts
 * ```
 *
 * Jim, on the roof garden: *"Long grass needs to be longer and more dense,
 * benches need to be solid (can't walk through them) on the roof garden and
 * everywhere else."* Both halves are measured here, because both halves are
 * the same object: the meadow is placed against the benches, and the benches
 * are placed against {@link keepOutsFor}, the castle's one register of where a
 * child must be able to stand.
 *
 * ## The rule every clause obeys
 *
 * **Measure the castle that was built, never the rules that built it.** Every
 * number below comes out of the physics world the game built (#891: the
 * headless park, its castle furnished, every solid made from its drawing), or
 * off an `InstancedMesh` that the game's own builder returned — never off the
 * constants those were derived from. A clause
 * that asks `benchFootprints` whether `benchFootprints` was registered is a
 * clause that cannot fail, and this file has two former drafts to prove it.
 *
 * ## Why a bench may have a collider at all
 *
 * Six files in `world/building/` carried the same prohibition — castle props
 * get no colliders, because indoor collision is height-blind and one on deck 0
 * would wall off that square metre on every storey. It was one sentence
 * carrying two facts and only held if both did. Collision is not height-blind
 * any more (#891: every solid is its drawing, at its height), and two storeys
 * sharing an (x, z) died with the floor split (#377/#380). `dressing.ts`'s
 * `keepOutsFor` carries the full correction, and clause 5 here is the part of
 * it that is a *measurement* rather than a note: a bench's solid on one floor
 * is asked about from every other floor's plate, and must be found nowhere.
 *
 * ## What physics changed, said where it changed it
 *
 * A deck bench is 0.44 m and her step is 0.62 m (`BUILDING_STEP_UP`), so she
 * **steps up onto** a bench now rather than being stopped by it — anything
 * solid and not too high is something she can get on top of (Jim, 17 Oct
 * 2026). And a solid has no inside to stand in: it is solid all the way
 * through. So the clauses that asked "is she pushed back?" and "is she pushed
 * out of the middle?" are restated, each where it stands, as the physics
 * truths that answer the same worry: her body never goes into the wood, and a
 * body dropped on a bench lands on it and walks off.
 *
 * ## The head-on clause measured the wrong body, and the bench was never short
 *
 * It read every bench as `0.155 m into the wood` (36 failures, all 18 benches). The
 * solid was exactly the drawn wood (half extents 1.10 x 0.22 x 0.36 against a footprint of
 * 2.20 x 0.72 x 0.44); the clause worked her distance out from where her *middle* was the
 * frame her feet rose, with a capsule radius for a body standing on the floor — but a body
 * lifted onto a bench is standing on its edge, over the footprint. It now asks her body's
 * gap to the wood at that frame (0.010 m, the skin, on all 72 faces), and a separate
 * assertion pins the solid to the footprint it is drawn on, so a short solid cannot pass by
 * being measured against itself. `BENCHES_PROVE=short|fat` makes every solid 10 cm short or
 * fat for the red run (18 failures each on seed 5).
 *
 * ## The flood fill, and the two controls it is worthless without
 *
 * Clause 4 floods the walkable floor from where the lift puts her down and
 * asserts that every keep-out is still standable and every bench still has a
 * side she can walk up to. A flood fill is the single easiest instrument in
 * this repo to get a clean, decisive, wrong answer out of — a fill that cannot
 * leave its seed reports everything unreachable and looks exactly like a
 * catastrophic finding, and a fill that ignores its colliders reports
 * everything reachable and looks exactly like a pass.
 *
 * So it is run against **two controls before it is believed**, and both are
 * asserted rather than eyeballed:
 *
 * - **It can say no.** A point three metres outside the shell must come back
 *   unreachable. Fails if the fill leaks through the walls.
 * - **It can say no *for a collider's sake*.** The same fill is re-run with a
 *   ring of solids dropped round the farthest spot it reached, and that spot
 *   must go from reachable to unreachable. Fails if the fill is only ever
 *   bounded by the plate, which is what a physics world that was never
 *   actually consulted would look like.
 */
import { Box3, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import './headless-canvas.mjs';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { HER, roomFor, Walker } from './lib/bodyProbe.mts';
import { SKIN } from '../src/physics/Physics.ts';

// The park first, everything seed-dependent after it (CLAUDE.md, the
// test/procgen trap). Headless, the castle's interior is furnished up front
// (`lib/eagerInteriors.mts`): every floor stands as the game builds it.
const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
const { BuildingShell, ROOF_BATTLEMENT_TOP, ROOF_GUARD_EDGE_SOLID, ROOF_GUARD_SOLID, ROOF_GUARD_TOP, ROOF_SLIDE_GAPS } = await import(
  '../src/world/building/Shell.ts'
);
const {
  BENCH_DEPTH,
  BENCH_HEIGHT,
  BENCH_LENGTH,
  benchFootprints,
  DECK_ROUNDEL,
  keepOutsFor,
  PLANTER_TOP,
  planterRing,
} = await import('../src/world/building/dressing.ts');
const { buildRoofMeadow, roofMeadow, MEADOW_GRASS_HEIGHT } = await import('../src/world/building/roofMeadow.ts');
const { CASTLE_FLOORS, castleFloorAt, floorX, floorZ } = await import('../src/world/building/floors.ts');
type CastleFloor = (typeof CASTLE_FLOORS)[number];
const {
  BUILDING_BASE_Y,
  CASTLE_MERLON_HEIGHT,
  insideInterior,
  ROOF_PAVILION_HALF_X,
  ROOF_PAVILION_HALF_Z,
  ROOF_PAVILION_X,
  ROOF_PAVILION_Z,
  ROOF_PARAPET_THICKNESS,
  LIFT_DOOR_MAX_Z,
  LIFT_DOOR_MIN_Z,
  ROOF_EDGE_X,
  ROOF_EDGE_Z,
  roofTurretSpots,
  TOP_DECK,
  TRAMPOLINE_X,
  TRAMPOLINE_Z,
} = await import('../src/world/building/layout.ts');
const { CASTLE_TURRET_FOOTPRINT_RADIUS } = await import('../src/world/building/castleMasonry.ts');
const { PET_RENDER_HEIGHT } = await import('../src/art/models/pets.ts');
const { SLIDE_PLAN } = await import('../src/world/slide/plan.ts');
const {
  GRAVITY,
  INTERIOR_HALF_X,
  INTERIOR_HALF_Z,
  JUMP_SPEED,
  PLAYER_LONGEST_STEP,
  PLAYER_MAX_SPEED,
  PLAYER_RADIUS,
  PLAYER_SPRINT_MULTIPLIER,
  TRAMPOLINE_MAX_LAUNCH,
  TRAMPOLINE_MIN_LAUNCH,
} = await import(
  '../src/core/constants.ts'
);

/**
 * How far short of the drawn parapet a child may be stopped before it reads as
 * an invisible wall rather than as the stone she can see.
 *
 * Ten centimetres — under a fifth of her own radius, and well under the width
 * of one merlon, so nothing a player could notice. The measured figure as
 * committed is 0.075 m.
 */
const PARAPET_STANDOFF_LIMIT = 0.1;

const failures: string[] = [];
function fail(message: string): void {
  failures.push(message);
}

/**
 * **The solids this file is about**, by what the game calls them (#891): the
 * deck benches, the mall's planters, the roof pavilion and turrets, and
 * everything the dressing stood on a floor (the crates, the woodpile, the
 * troughs, the throne, the armour, the chest). The flood fill's "before" is the
 * same castle with exactly these taken out — not an empty shell: the walls,
 * the banquet and everything else stay, because a fill run against a hall with
 * no tables in it would happily report a route the real hall does not have.
 * `check:hall-solid` owns whether the banquet's own places are reachable; this
 * owns whether *these* solids took anything away — and it can only answer that
 * in the room as it really is.
 */
const THIS_FILES = new Set([
  'deck bench',
  'mall planter',
  'roof pavilion',
  'roof turret',
  'crate',
  'woodpile',
  'roof trough',
  'throne',
  'throne dais',
  'armour on its plinth',
  'fireside bench',
  'treasure chest',
]);
/**
 * Where a solid is, in the world: the middle of its drawn vertices for a mesh
 * or a hull (those are built in world coordinates, their collider sat at the
 * origin), else the collider's own place. Which floor a solid is on is asked
 * of this — a solid's `translation()` alone puts every hull at (0, 0, 0),
 * which is on no floor at all.
 */
function centreOf(c: Collider): Vector3 {
  const at = c.translation();
  const vertices = (c.shape as { vertices?: Float32Array }).vertices;
  if (!vertices || vertices.length < 3) return new Vector3(at.x, at.y, at.z);
  const sum = new Vector3();
  for (let i = 0; i < vertices.length; i += 3) sum.x += vertices[i]!, sum.y += vertices[i + 1]!, sum.z += vertices[i + 2]!;
  const r = c.rotation();
  return sum
    .divideScalar(vertices.length / 3)
    .applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w))
    .add(new Vector3(at.x, at.y, at.z));
}

/**
 * **A cuboid solid's world bounds**: its half extents turned by its own
 * rotation and put where it stands. Null for a solid that is not a cuboid
 * (a hull, a triangle mesh).
 */
function cuboidBounds(c: Collider): { min: Vector3; max: Vector3 } | null {
  // `halfExtents()`, not `shape.halfExtents`: the shape is the one the collider was made with, the method is what the world holds now.
  const half = c.halfExtents();
  if (!half) return null;
  const at = c.translation();
  const r = c.rotation();
  const turn = new Quaternion(r.x, r.y, r.z, r.w);
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const corner = new Vector3(sx * half.x, sy * half.y, sz * half.z).applyQuaternion(turn).add(new Vector3(at.x, at.y, at.z));
        min.min(corner);
        max.max(corner);
      }
    }
  }
  return { min, max };
}

/** Every castle solid that stands on a castle floor, and which floor. */
const castleSolids: { collider: Collider; what: string; floor: number }[] = [];
let unplaced = 0;
physics.world.forEachCollider((c) => {
  const info = physics.infoOf(c);
  if (info?.owner !== 'castle') return;
  const at = centreOf(c);
  const floor = castleFloorAt(at.x, at.z);
  if (floor) castleSolids.push({ collider: c, what: info.what, floor: floor.index });
  else if (THIS_FILES.has(info.what)) unplaced += 1;
});
const mine = castleSolids.filter((m) => THIS_FILES.has(m.what));

/** What she stands on in the castle: never taken out, whatever else is. */
const FLOORS = new Set(['castle floor', 'castle roof deck', 'castle lift car floor', 'castle porch']);

/**
 * **`floor` with nothing on it but its floors and `keep`** — the old engine's
 * one-kind worlds (a world of benches and nothing else), made of the park's
 * own world by taking everything else on that floor out for the length of
 * `body`, and putting back exactly what was there.
 */
function aloneWith<T>(floor: CastleFloor, keep: (what: string) => boolean, body: () => T): T {
  const out = castleSolids.filter(
    (m) => m.floor === floor.index && !FLOORS.has(m.what) && !keep(m.what) && m.collider.isEnabled(),
  );
  for (const m of out) m.collider.setEnabled(false);
  physics.stepWorld();
  try {
    return body();
  } finally {
    for (const m of out) m.collider.setEnabled(true);
    physics.stepWorld();
  }
}

/**
 * **The roof garden's guard**, as the physics world holds it (`Shell.ts`'s
 * `addRoofGuard`): the one solid up there nobody draws. Found by what the game
 * calls it, never by where it should be.
 */
const roofGuards: Collider[] = [];
/** …and its piece across the slide's gap, on the plate's edge line (it is the old roof edge there). */
const roofGuardEdge: Collider[] = [];
physics.world.forEachCollider((c) => {
  const what = physics.infoOf(c)?.what;
  if (what === ROOF_GUARD_SOLID) roofGuards.push(c);
  if (what === ROOF_GUARD_EDGE_SOLID) roofGuardEdge.push(c);
});
if (roofGuards.length === 0) {
  fail(`the physics world holds no '${ROOF_GUARD_SOLID}' — the roof garden's rampart has nothing over it, and the jump and bounce clauses below have nothing to prove`);
}
if (roofGuardEdge.length === 0) {
  fail(`the physics world holds no '${ROOF_GUARD_EDGE_SOLID}' — the slide's gap is open to the void, and the gap clause below has nothing to prove`);
}
/** Is this the roof garden's guard, either piece? */
const isRoofGuard = (what: string): boolean => what === ROOF_GUARD_SOLID || what === ROOF_GUARD_EDGE_SOLID;

/** `body` with the guard taken out of the world — the control the roof clauses are worthless without. */
function withoutGuard<T>(body: () => T): T {
  return without([...roofGuards, ...roofGuardEdge], body);
}

/** `body` with the guard's piece across the slide's gap taken out, and nothing else. */
function withoutGuardEdge<T>(body: () => T): T {
  return without(roofGuardEdge, body);
}

function without<T>(colliders: readonly Collider[], body: () => T): T {
  for (const c of colliders) c.setEnabled(false);
  physics.stepWorld();
  try {
    return body();
  } finally {
    for (const c of colliders) c.setEnabled(true);
    physics.stepWorld();
  }
}

/** Whether a castle solid on `floor` other than the floor itself is against her body now. */
function touchingSolid(floor: CastleFloor): boolean {
  return castleSolids.some((m) => {
    if (m.floor !== floor.index || FLOORS.has(m.what) || !m.collider.isEnabled()) return false;
    const contact = m.collider.contactCollider(walker.body.collider, 0.1);
    return contact !== null && contact.distance <= 3 * BODY_SKIN;
  });
}

/** The castle solid nearest her body now, and how far — for a failure that says what held her. */
function nearestTo(floor: CastleFloor): string {
  let best = { what: 'nothing within a metre', gap: Infinity };
  for (const m of castleSolids) {
    if (m.floor !== floor.index || FLOORS.has(m.what) || !m.collider.isEnabled()) continue;
    const contact = m.collider.contactCollider(walker.body.collider, 1);
    if (contact && contact.distance < best.gap) best = { what: m.what, gap: contact.distance };
  }
  return best.gap === Infinity ? best.what : `${best.what}, ${best.gap.toFixed(3)} m off her`;
}
if (unplaced > 0) fail(`${unplaced} of this file's castle solids stand on no castle floor — they are not being measured`);
for (const kind of ['deck bench', 'mall planter', 'roof pavilion', 'roof turret']) {
  if (!mine.some((m) => m.what === kind)) fail(`no '${kind}' solid in the physics world at all — nothing to measure`);
}

/** This file's solids on `floor` in the world, or taken out of it — the castle with and without them. */
function withMine(floor: CastleFloor, on: boolean): void {
  for (const m of mine) if (m.floor === floor.index) m.collider.setEnabled(on);
  physics.stepWorld();
}

/** The solids of one kind on one floor. */
function solidsOf(floor: CastleFloor, what: string): Collider[] {
  return mine.filter((m) => m.floor === floor.index && m.what === what).map((m) => m.collider);
}

/** The solid of kind `what` on `floor` holding the world point (x, y, z), if any. */
function solidAt(floor: CastleFloor, what: string, x: number, y: number, z: number): Collider | null {
  return solidsOf(floor, what).find((c) => c.containsPoint({ x, y, z })) ?? null;
}

/** Her own body, walked in the physics world (`bodyProbe.mts`). */
const walker = new Walker(physics, 'check:benches probe');

/**
 * Her body against `solid` after each step of a walk: the least gap (negative
 * when she is in it) and whether her middle was ever inside it.
 */
function watchAgainst(solid: Collider): { gap: number; inside: boolean; step(): void } {
  const watch = {
    gap: Infinity,
    inside: false,
    step(): void {
      const contact = solid.contactCollider(walker.body.collider, 0.5);
      if (contact) watch.gap = Math.min(watch.gap, contact.distance);
      const feet = walker.feet;
      if (solid.containsPoint({ x: feet.x, y: feet.y + HER.height / 2, z: feet.z })) watch.inside = true;
    },
  };
  return watch;
}

/**
 * **She starts on the floor**: stood at (x, z) on the plate from a metre over
 * it, clear where she starts — or `false`, where the start is in a wall or a
 * neighbour (then that walk is not a walk at this bench).
 */
function startAt(x: number, z: number): boolean {
  const floor = physics.floorBelow(HER, x, BUILDING_BASE_Y + 1, z, 1.2, { people: false });
  if (!floor || Math.abs(floor.y - BUILDING_BASE_Y) > 0.05) return false;
  if (!roomFor(physics, x, z, BUILDING_BASE_Y)) return false;
  walker.body.place(x, floor.y, z);
  return true;
}

/**
 * **Held, or lifted** — asked of one frame of a slow walk and the one after
 * it. Lifted is one frame: her feet rose. Held is two frames running short of
 * the stride. Either counts only with a solid actually against her
 * ({@link touchingSolid}): her body crossing open floor loses the odd frame,
 * and sometimes two running, with nothing in front of her but the floor
 * (measured with every contact listed: 1 mm on frames 22 and 23 across the
 * mall's open floor, 2 mm on frames 13 and 14 across the roof's, then 5 cm a
 * frame again) — and those frames, read as "held", put twelve invisible
 * fences round benches that have none.
 */
function heldOrLifted(before: Vector3, after: Vector3, next: Vector3, along: Vector3, stride: number): boolean {
  const moved = (a: Vector3, b: Vector3): number => (b.x - a.x) * along.x + (b.z - a.z) * along.z;
  if (after.y > before.y + 0.02) return true;
  return moved(before, after) < stride * 0.9 && moved(after, next) < stride * 0.9;
}

// ---------------------------------------------------------------------------
// 1. Every bench is solid, from every bearing, at a sprinting stride
// ---------------------------------------------------------------------------

/**
 * The margin a stop is allowed to be *inside* the drawn wood by.
 *
 * Zero, near enough: a bench's solid is its drawing (#891), so the surface she
 * meets is the surface she sees, and a body that ends up 1 cm inside the
 * plank is a body clipping through furniture. The tolerance is float slop
 * only.
 */
const CLIP_TOLERANCE = 1e-6;

/** How far outside the wood a stop may be before it reads as an invisible
 *  fence rather than a bench. Two centimetres. */
const HALO_TOLERANCE = 0.02;

/**
 * How far a bench's solid may be from the wood it is drawn as, any face, metres:
 * a millimetre — the solid is made from the drawing (#891), so this is float slop.
 */
const FOOTPRINT_TOLERANCE = 1e-3;

/** `BENCHES_PROVE=short` or `fat`: see the red-run hook in clause 1. Empty in every real run. */
const PROVE_BENCH = ['short', 'fat'].includes(process.env['BENCHES_PROVE'] ?? '') ? (process.env['BENCHES_PROVE'] as 'short' | 'fat') : '';

/**
 * The gap her body keeps off everything (`physics/Physics.ts`'s `SKIN`): a
 * character controller stops a body that far off a face by design, so a stop
 * there is on the wood, not short of it.
 */
const BODY_SKIN = SKIN;

/**
 * Bearings walked at every bench.
 *
 * **Sixteen for "never gets in", four for "stops on the wood", and the two
 * clauses are separate on purpose.** A body pushed at a wall for thirty metres
 * of accumulated movement slides along the face and off the end — which is
 * correct behaviour and exactly what a child leaning on a bench does — so
 * "where did it finish" is not a question the oblique bearings can answer.
 * The first draft asked it anyway and reported twenty-six invisible fences at
 * distances of up to 27 m, every one of them a body that had walked round the
 * bench and kept going. What the oblique bearings *can* answer, and the thing
 * that actually matters, is whether the body was ever inside the wood at any
 * point along the way.
 */
const BEARINGS = 16;
/** Head-on at each of the four faces, where sliding cannot happen. */
const HEAD_ON = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** Where she was first held or lifted, walking head-on at each bench face, for the summary. */
const firstMet: number[] = [];

for (const floor of CASTLE_FLOORS) {
  const benches = benchFootprints(floor.index);

  if (benches.length === 0) {
    // A **furnished** floor draws no scattered benches at all — the great hall
    // has a banquet where they would go, and `dressDeck` returns early on it.
    // That is a legitimate zero, so it is announced rather than failed, and
    // announced on every run: a floor that silently stopped being covered is
    // how the next person inherits a false belief about what this file proves.
    process.stderr.write(
      `check:benches — ${floor.name}: no scattered benches or planters here; this floor is ` +
        `furnished by hand (see dressing.ts's deckIsFurnished), so this file asserts nothing ` +
        `about its furniture. check:hall-solid owns it.\n`,
    );
    continue;
  }

  for (const bench of benches) {
    const cx = floorX(floor, bench.x);
    const cz = floorZ(floor, bench.z);
    const where = `on ${floor.name} the bench at [${bench.x.toFixed(2)}, ${bench.z.toFixed(2)}]`;
    const solid = solidAt(floor, 'deck bench', cx, BUILDING_BASE_Y + BENCH_HEIGHT / 2, cz);
    if (!solid) {
      fail(`${where} has no solid in the physics world at all — drawn, and walked straight through`);
      continue;
    }

    // **Red-run hook** (`BENCHES_PROVE=short|fat`): every bench's solid made 10 cm
    // shorter or fatter than its wood in plan, so the footprint clause just below
    // can be shown to fail on a bench whose collider is not its drawing.
    if (PROVE_BENCH !== '') {
      const half = solid.halfExtents() ?? { x: 0, y: 0, z: 0 };
      const grow = PROVE_BENCH === 'short' ? -0.1 : 0.1;
      solid.setHalfExtents({ x: half.x + grow, y: half.y, z: half.z + grow });
    }

    // **The solid is the wood, in plan and in height** — asked of the collider's
    // own box against the footprint the bench is drawn and placed on. The head-on
    // walk below measures her body against the *solid*, so a solid short of its
    // drawing would pass it (she is stopped a skin off a solid that is not the
    // wood); this is what keeps the two together.
    const box = cuboidBounds(solid);
    if (!box) {
      fail(`${where}: its solid is not a cuboid, so nothing says it is the wood it is drawn as`);
    } else {
      // How far each face of the solid stands **beyond** the wood's: negative is short of it.
      const sides: [string, number][] = [
        ['-x', cx - bench.halfX - box.min.x],
        ['+x', box.max.x - (cx + bench.halfX)],
        ['-z', cz - bench.halfZ - box.min.z],
        ['+z', box.max.z - (cz + bench.halfZ)],
        ['base', BUILDING_BASE_Y - box.min.y], // flat-ok: the castle's floors are indoor plates, flat, up is +Y
        ['top', box.max.y - (BUILDING_BASE_Y + bench.top)], // flat-ok: as above, a bench on an indoor plate
      ];
      const off = sides.filter(([, d]) => Math.abs(d) > FOOTPRINT_TOLERANCE);
      if (off.length > 0) {
        fail(
          `${where}: its solid is not the wood it is drawn as — ${off
            .map(([side, d]) => `${side} face ${Math.abs(d).toFixed(3)} m ${d > 0 ? 'beyond' : 'short of'} the wood`)
            .join(', ')} (drawn ${(2 * bench.halfX).toFixed(2)} x ${(2 * bench.halfZ).toFixed(2)} m, ${bench.top.toFixed(2)} m tall)`,
        );
      }
    }

    // Marched at, not merely probed: a gap a 5 cm step cannot enter may still
    // be tunnelled at PLAYER_LONGEST_STEP. **Restated for physics (#891):** a
    // 0.44 m bench is under her 0.62 m step, so a walk at it may end on top of
    // it — what must never happen is her body *in* the wood: her middle inside
    // the solid, or her body more than {@link CLIP_TOLERANCE} into it.
    let started = 0;
    for (let b = 0; b < BEARINGS; b += 1) {
      const angle = (b / BEARINGS) * Math.PI * 2;
      const dirX = Math.cos(angle);
      const dirZ = Math.sin(angle);
      // Start well outside, on the floor, so nothing is jumping — nearer in
      // where six metres out is in a wall or a neighbour.
      if (![6, 5, 4, 3, 2].some((off) => startAt(cx + dirX * off, cz + dirZ * off))) continue;
      started += 1;
      const watch = watchAgainst(solid);
      for (let step = 0; step < 20; step += 1) {
        walker.step(-dirX * PLAYER_LONGEST_STEP, -dirZ * PLAYER_LONGEST_STEP);
        watch.step();
      }
      if (watch.inside || watch.gap < -CLIP_TOLERANCE) {
        fail(
          `${where} is not solid from bearing ${((angle * 180) / Math.PI).toFixed(0)}°: a body ` +
            `walked ${watch.inside ? 'its middle into' : `${(-watch.gap).toFixed(3)} m into`} the wood`,
        );
        break;
      }
    }
    if (started < BEARINGS / 2) {
      fail(`${where}: only ${started} of ${BEARINGS} bearings had a floor to start on — it is not being walked at from round it`);
    }

    // …and it is the wood she meets, not a metre of thin air in front of it.
    //
    // **Where she is first held or lifted, walking straight at a face**, at a
    // crawl so that frame is within 5 cm of the moment it happened: her
    // body's surface then must be on the drawn wood's face (the footprint the
    // bench is drawn on), within {@link HALO_TOLERANCE} and the body's own
    // skin. Not where she ends up — a body held against a bench slides along
    // it, or steps up onto it, and twenty strides later is wherever she
    // wandered off to (the second draft of this clause measured exactly that,
    // and reported twenty-six invisible fences).
    //
    // **Among the benches alone**, as the old engine's version of this clause
    // walked a world of benches and nothing else: everything else on the
    // floor but the floor itself (a crate beside a bench, the trampoline, a
    // wall) is taken out for the walk, so the first thing she meets is this
    // bench or nothing. Whether the room round a bench is enough is clause 4's
    // question, asked with everything in.
    let faces = 0;
    aloneWith(floor, (what) => what === 'deck bench', () => {
      for (const [dirX, dirZ] of HEAD_ON) {
        const faceHalf = dirX !== 0 ? bench.halfX : bench.halfZ;
        const from = [faceHalf + PLAYER_RADIUS + 1.2, faceHalf + PLAYER_RADIUS + 0.6].find((off) =>
          startAt(cx + dirX * off, cz + dirZ * off),
        );
        if (from === undefined) continue;
        faces += 1;
        const along = new Vector3(-dirX, 0, -dirZ);
        const stride = 0.05;
        let met: number | null = null;
        /** Her body to this bench's solid right now: negative in it, the skin when she leans on it. */
        const gapNow = (): number => solid.contactCollider(walker.body.collider, 0.5)?.distance ?? Infinity;
        let before = walker.feet.clone();
        walker.step(along.x * stride, along.z * stride, 1 / 60);
        let after = walker.feet.clone();
        let gapAfter = gapNow();
        for (let step = 0; step < 80 && met === null; step += 1) {
          walker.step(along.x * stride, along.z * stride, 1 / 60);
          const next = walker.feet.clone();
          const gapNext = gapNow();
          if (heldOrLifted(before, after, next, along, stride) && touchingSolid(floor)) {
            // The gap at the frame she was held or lifted (`after`), asked of her
            // body against the wood itself. Not worked out from where her middle
            // was: a body *lifted* onto a bench is standing on its edge, over the
            // footprint, and no radius-at-bench-height sum gets that right (it
            // read every bench as 0.155 m "into the wood" — #891's old restatement).
            met = gapAfter;
          }
          before = after;
          after = next;
          gapAfter = gapNext;
        }
        if (met === null) {
          fail(`${where} never held or lifted a body walking straight at its [${dirX}, ${dirZ}] face — it is not solid at all`);
          break;
        }
        firstMet.push(met);
        if (met > HALO_TOLERANCE + BODY_SKIN) {
          fail(
            `${where} first held or lifted a body ${met.toFixed(3)} m short of the wood, walking ` +
              `straight at the [${dirX}, ${dirZ}] face — an invisible fence, not a bench ` +
              `(nearest solid to her: ${nearestTo(floor)})`,
          );
          break;
        }
        if (met < -CLIP_TOLERANCE) {
          fail(
            `${where} let a body ${(-met).toFixed(3)} m into the wood before holding or lifting it, ` +
              `walking straight at the [${dirX}, ${dirZ}] face`,
          );
          break;
        }
      }
    });
    if (faces < HEAD_ON.length) {
      fail(`${where}: only ${faces} of its ${HEAD_ON.length} faces had clear floor in front of them to walk at`);
    }
  }
}

if (firstMet.length > 0) {
  const sorted = [...firstMet].sort((a, b) => a - b);
  process.stderr.write(
    `check:benches — head-on: ${firstMet.length} bench faces walked at, her body first held or lifted ` +
      `${sorted[0]!.toFixed(3)}…${sorted[sorted.length - 1]!.toFixed(3)} m off the drawn wood ` +
      `(skin ${BODY_SKIN} m, halo allowed ${HALO_TOLERANCE} m).\n`,
  );
}

// ---------------------------------------------------------------------------
// 2. And you cannot get stuck inside one
// ---------------------------------------------------------------------------

/**
 * **A child on a bench is never stuck in it** — the soft-lock #453 nearly
 * shipped on the banquet tables, when the old engine's `addRectangle` was four
 * walls round a hollow middle that cancelled each other's pushes.
 *
 * She gets there by jumping onto the bench (or, with a 0.62 m step, by walking
 * onto it), which is exactly what a six-year-old does with a thing she has
 * just discovered she can climb. **Restated for physics (#891):** a solid is
 * solid all the way through, so there is no inside to be dropped into, and the
 * worry becomes the physics truth that answers it — a body **dropped at every
 * point over the footprint** lands *on* the bench, never in it, and from its
 * middle she walks off it, in at least one of four directions, back onto the
 * floor.
 */
const DROP_OVER = 1;

for (const floor of CASTLE_FLOORS) {
  const benchTop = BUILDING_BASE_Y + BENCH_HEIGHT;
  for (const bench of benchFootprints(floor.index)) {
    const cx = floorX(floor, bench.x);
    const cz = floorZ(floor, bench.z);
    const where = `on ${floor.name} the bench at [${bench.x.toFixed(2)}, ${bench.z.toFixed(2)}]`;
    for (let ix = -2; ix <= 2; ix += 1) {
      for (let iz = -2; iz <= 2; iz += 1) {
        const x = cx + (ix / 2) * (bench.halfX - 0.01);
        const z = cz + (iz / 2) * (bench.halfZ - 0.01);
        walker.stand(x, benchTop + DROP_OVER, z, DROP_OVER + 1);
        const landed = walker.feet.y;
        // Over the edge of the seat, her body may come down beside it rather
        // than on it; what it must never do is stop *in* the wood.
        if (landed < benchTop - 0.1 && Math.abs(landed - BUILDING_BASE_Y) > 0.1) {
          fail(`${where}: a body dropped at [${(x - cx).toFixed(2)}, ${(z - cz).toFixed(2)}] off its middle stopped ${(landed - BUILDING_BASE_Y).toFixed(3)} m over the floor — inside the wood`);
        }
      }
    }
    walker.stand(cx, benchTop + DROP_OVER, cz, DROP_OVER + 1);
    if (Math.abs(walker.feet.y - benchTop) > 0.1) {
      fail(`${where}: a body dropped on its middle came down ${(walker.feet.y - BUILDING_BASE_Y).toFixed(3)} m over the floor, not on its ${BENCH_HEIGHT} m seat`);
    }
    let off = false;
    for (const [dx, dz] of HEAD_ON) {
      walker.stand(cx, benchTop + DROP_OVER, cz, DROP_OVER + 1);
      for (let step = 0; step < 120 && !off; step += 1) {
        walker.step(dx * 0.05, dz * 0.05, 1 / 60);
        const p = walker.feet;
        const clear = Math.abs(p.x - cx) >= bench.halfX || Math.abs(p.z - cz) >= bench.halfZ;
        if (clear && Math.abs(p.y - BUILDING_BASE_Y) < 0.1) off = true;
      }
      if (off) break;
    }
    if (!off) {
      fail(`${where}: a body stood on its middle could not walk off it in any of four directions — that is a soft-lock, not a bench`);
    }
  }
}

// ---------------------------------------------------------------------------
// 3. The solid is the wood — at the height it is drawn to
// ---------------------------------------------------------------------------

/**
 * **A real top, asked as a behaviour rather than read as a flag.**
 *
 * The old engine said it with `topIsAbsolute`; the physics world has no flag
 * at all — a solid is its drawing, to the height it is drawn to (#891). So
 * the three answers that flag existed to give are asked of the world, as
 * room for her body stood at the bench's middle:
 *
 * - feet on the floor → **no room** (the bench is there);
 * - feet on the seat, stood on it → **room**, or the bench's own wood shoves
 *   her off the thing she just climbed;
 * - feet a hand's breadth above the seat, mid-jump → **room** (a solid
 *   reaching to the ceiling would make a 0.44 m bench an invisible pillar,
 *   which is the bug the hotel's furniture already paid for).
 */
for (const floor of CASTLE_FLOORS) {
  const benchTop = BUILDING_BASE_Y + BENCH_HEIGHT;
  for (const bench of benchFootprints(floor.index)) {
    const cx = floorX(floor, bench.x);
    const cz = floorZ(floor, bench.z);
    const where = `${floor.name}'s bench at [${bench.x.toFixed(2)}, ${bench.z.toFixed(2)}]`;
    if (roomFor(physics, cx, cz, BUILDING_BASE_Y)) {
      fail(`${where} leaves room for a body standing on the floor in its middle — it is not solid`);
    }
    if (!roomFor(physics, cx, cz, benchTop)) {
      fail(`${where} has no room for a body stood on its own seat — its solid reaches above the wood`);
    }
    if (!roomFor(physics, cx, cz, benchTop + 0.3)) {
      fail(
        `${where} still blocks a body 0.3 m above its seat: it is an invisible pillar to the ` +
          `ceiling, not a bench, and a jump cannot clear it`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// 3b. The planters: the pot stops her, the bush does not
// ---------------------------------------------------------------------------

/**
 * The same behaviours asked of the benches, asked of a pot — plus the one
 * that is only true here.
 *
 * A planter is a stone pot with a shrub in it, and `dressing.ts`'s
 * `planterRing` explains why only the pot is solid. That judgement is worth an
 * assertion rather than a paragraph, because it is exactly the kind of thing a
 * later "make everything solid" sweep would undo without noticing: **a body
 * whose feet are above the pot's rim must have room**, so a jump carries her
 * over the planter, leaves and all, and the bush is never an invisible hedge.
 */
for (const floor of CASTLE_FLOORS) {
  if (planterRing(floor.index).length === 0) continue;
  const potTop = BUILDING_BASE_Y + PLANTER_TOP;
  for (const planter of planterRing(floor.index)) {
    const cx = floorX(floor, planter.x);
    const cz = floorZ(floor, planter.z);
    const where = `${floor.name}'s planter at [${planter.x.toFixed(1)}, ${planter.z.toFixed(1)}]`;
    if (roomFor(physics, cx, cz, BUILDING_BASE_Y)) {
      fail(`${where} leaves room for a body walking into it — the pot is not solid`);
    }
    if (!roomFor(physics, cx, cz, potTop + 0.3)) {
      fail(
        `${where} still blocks a body 0.3 m above its rim: the shrub has become an invisible ` +
          `hedge she cannot jump, which is not what a planter is`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// 4. Nothing a child needs got walled off — with its two controls
// ---------------------------------------------------------------------------

/** Flood-fill pitch. Finer than a player's own diameter, so a gap she fits
 *  through cannot be missed between samples. */
const FILL_PITCH = 0.3;

/**
 * Every point on this floor's plate a player-sized body can walk to from
 * `seed`, as a `Set` of `"ix,iz"` keys on the {@link FILL_PITCH} lattice, in
 * the floor's own local metres.
 */
function reachable(floor: CastleFloor, seed: readonly [number, number]): Set<string> {
  const key = (ix: number, iz: number): string => `${ix},${iz}`;
  const toIndex = (v: number): number => Math.round(v / FILL_PITCH);
  // Room for her body stood on the plate there, asked of the physics world as
  // it stands (`bodyProbe.mts`'s `roomFor`).
  const walkable = (ix: number, iz: number): boolean => {
    const x = ix * FILL_PITCH;
    const z = iz * FILL_PITCH;
    if (!insideInterior(x, z)) return false;
    return roomFor(physics, floorX(floor, x), floorZ(floor, z), BUILDING_BASE_Y);
  };

  const start: [number, number] = [toIndex(seed[0]), toIndex(seed[1])];
  if (!walkable(start[0], start[1])) return new Set();
  const seen = new Set<string>([key(start[0], start[1])]);
  const queue: [number, number][] = [start];
  while (queue.length > 0) {
    const cell = queue.pop();
    if (!cell) break;
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = cell[0] + dx;
      const nz = cell[1] + dz;
      const k = key(nx, nz);
      if (seen.has(k)) continue;
      if (!walkable(nx, nz)) continue;
      seen.add(k);
      queue.push([nx, nz]);
    }
  }
  return seen;
}

/** Is any lattice cell within `radius` of this local point reachable? A
 *  keep-out's *centre* may legitimately be a lamp post; what matters is that
 *  she can get to the spot. */
function canReach(seen: Set<string>, x: number, z: number, radius: number): boolean {
  const span = Math.ceil(radius / FILL_PITCH);
  const cx = Math.round(x / FILL_PITCH);
  const cz = Math.round(z / FILL_PITCH);
  for (let ix = cx - span; ix <= cx + span; ix += 1) {
    for (let iz = cz - span; iz <= cz + span; iz += 1) {
      if (Math.hypot(ix * FILL_PITCH - x, iz * FILL_PITCH - z) > radius) continue;
      if (seen.has(`${ix},${iz}`)) return true;
    }
  }
  return false;
}

/** Where the lift puts her down on every storey — `keepOutsFor`'s first entry,
 *  asked rather than re-typed. */
const ARRIVAL: readonly [number, number] = [INTERIOR_HALF_X - 2, 5];

for (const floor of CASTLE_FLOORS) {
  const seen = reachable(floor, ARRIVAL);

  if (seen.size === 0) {
    fail(`${floor.name}: the flood fill could not even start from the lift lobby`);
    continue;
  }

  // --- control one: it can say no --------------------------------------
  const outsideX = INTERIOR_HALF_X + 3;
  if (canReach(seen, outsideX, 0, FILL_PITCH)) {
    fail(
      `${floor.name}: CONTROL FAILED — the fill reached [${outsideX.toFixed(1)}, 0], which is ` +
        `3 m outside the shell. It is leaking through the walls, so nothing else it says means ` +
        `anything.`,
    );
    continue;
  }

  // --- control two: it can say no because of a collider ------------------
  //
  // A ring of solids dropped round a spot the fill has just reached. If it is
  // genuinely consulting the physics world, that spot goes from reachable to
  // not; if it is only ever bounded by the plate, it stays reachable and every
  // green answer this file gives is worthless.
  //
  // **The spot is derived from the fill, not named.** It was
  // `keepOutsFor(deck)[1]` — the roundel, by its position in the list — and the
  // banquet (#453) added the great hall's own keep-outs, so index 1 stopped
  // being the roundel and the control failed on that floor alone. Indexing a
  // list by position is a second copy of that list's order, kept in step by
  // hand, which is the bug this repo opens its own instructions with. The
  // farthest reachable cell from the arrival is a spot the fill itself has
  // just proved it can get to, on any floor, whatever furniture arrives later.
  let control: { x: number; z: number } | null = null;
  let farthest = -Infinity;
  for (const cell of seen) {
    const parts = cell.split(',');
    const x = Number(parts[0]) * FILL_PITCH;
    const z = Number(parts[1]) * FILL_PITCH;
    const d = Math.hypot(x - ARRIVAL[0], z - ARRIVAL[1]);
    if (d > farthest) {
      farthest = d;
      control = { x, z };
    }
  }
  const roundel = control;
  if (!roundel) {
    fail(`${floor.name}: the fill reached nowhere to run the collider control on`);
    continue;
  }
  const RING = 24;
  const ringRadius = 2;
  const ring: Collider[] = [];
  for (let i = 0; i < RING; i += 1) {
    const a = ((i + 0.5) / RING) * Math.PI * 2;
    const half = Math.PI * ringRadius / RING + 0.1;
    ring.push(
      physics.addStatic(
        physics.R.ColliderDesc.cuboid(half, 2, 0.15)
          .setTranslation(
            floorX(floor, roundel.x + Math.cos(a) * ringRadius),
            BUILDING_BASE_Y + 2,
            floorZ(floor, roundel.z + Math.sin(a) * ringRadius),
          )
          // Each run of the ring tangent to it: turned about +Y by -(a + 90°)
          // so its long side lies along the circle.
          .setRotation({ x: 0, y: Math.sin(-(a + Math.PI / 2) / 2), z: 0, w: Math.cos(-(a + Math.PI / 2) / 2) }),
        'check:benches control ring',
      ),
    );
  }
  physics.stepWorld();
  const walledSeen = reachable(floor, ARRIVAL);
  for (const c of ring) physics.remove(c);
  physics.stepWorld();
  if (canReach(walledSeen, roundel.x, roundel.z, FILL_PITCH)) {
    fail(
      `${floor.name}: CONTROL FAILED — a ring of solids round [${roundel.x.toFixed(1)}, ` +
        `${roundel.z.toFixed(1)}] did not make its middle unreachable. The fill is not ` +
        `consulting the physics world at all, so its green answers are meaningless.`,
    );
    continue;
  }

  // --- the assertion itself ---------------------------------------------
  //
  const failuresBefore = failures.length;
  //
  // Every disc in the castle's register of "somewhere a child must be able to
  // stand" must still have somewhere to stand in it.
  for (const spot of keepOutsFor(floor.index)) {
    if (!canReach(seen, spot.x, spot.z, spot.radius)) {
      fail(
        `${floor.name}: the keep-out at [${spot.x.toFixed(1)}, ${spot.z.toFixed(1)}] r` +
          `${spot.radius.toFixed(1)} is not reachable from the lift lobby — making the benches ` +
          `solid walled off somewhere a child has to be able to stand`,
      );
    }
  }

  // And she can walk up to every bench and sit on it, from its long side —
  // a bench she cannot reach is worse than one she could walk through.
  for (const bench of benchFootprints(floor.index)) {
    const alongZ = bench.halfZ > bench.halfX;
    const reach = (alongZ ? bench.halfX : bench.halfZ) + PLAYER_RADIUS + 0.1;
    const sides = alongZ
      ? [
          [bench.x + reach, bench.z],
          [bench.x - reach, bench.z],
        ]
      : [
          [bench.x, bench.z + reach],
          [bench.x, bench.z - reach],
        ];
    const reachable = sides.some(([x, z]) => canReach(seen, x ?? 0, z ?? 0, FILL_PITCH * 2));
    if (!reachable) {
      fail(
        `${floor.name}: neither long side of the bench at [${bench.x.toFixed(2)}, ` +
          `${bench.z.toFixed(2)}] can be walked up to`,
      );
    }
  }

  // **The middle of the roundel, specifically.** The keep-out clause above
  // cannot see this: the roundel's disc is 7.6 m and the planters ring it at
  // 5.1 m, so a fill that reached only the outer annulus would satisfy it
  // while the meeting spot in the middle was fenced off. This asks for the
  // exact centre.
  if (planterRing(floor.index).length > 0) {
    if (!canReach(seen, DECK_ROUNDEL.x, DECK_ROUNDEL.z, FILL_PITCH * 2)) {
      fail(
        `${floor.name}: the middle of the roundel is not reachable — the ring of ten solid ` +
          `planters has become a fence round the one place on the floor that is meant to be a ` +
          `meeting spot`,
      );
    }
    // And every gap between two neighbouring pots is walkable, not merely one
    // of them. A single wide way in would satisfy the clause above while nine
    // gaps were closed.
    const ring = planterRing(floor.index);
    ring.forEach((planter, i) => {
      const next = ring[(i + 1) % ring.length];
      if (!next) return;
      const midX = (planter.x + next.x) / 2;
      const midZ = (planter.z + next.z) / 2;
      if (!canReach(seen, midX, midZ, FILL_PITCH)) {
        fail(
          `${floor.name}: the gap between the planters at [${planter.x.toFixed(1)}, ` +
            `${planter.z.toFixed(1)}] and [${next.x.toFixed(1)}, ${next.z.toFixed(1)}] is not ` +
            `walkable — two pots ${Math.hypot(next.x - planter.x, next.z - planter.z).toFixed(2)} m ` +
            `apart have closed on a ${(PLAYER_RADIUS * 2).toFixed(2)} m child`,
        );
      }
    });
  }

  // **The pavilion: solid, and its inside genuinely out of reach.**
  //
  // Jim, 1 September 2026: *"Why does the roof garden have a big shed-like
  // building on it that you can run through?"* It is solid now, and an 11 × 9 m
  // rectangle's hollow middle is exactly the size of soft-lock CLAUDE.md warns
  // about. The rule is that such an inside is either enterable *and* leavable
  // or unreachable, and this one is unreachable — so that is asserted, on the
  // **same fill** that requires every keep-out to be reachable. One instrument,
  // two opposite answers, neither of which can come out right by accident: a
  // fill that had quietly stopped consulting its colliders would fail this
  // clause, and a fill that could not leave its seed would fail the other.
  if (floor.index === TOP_DECK) {
    if (canReach(seen, ROOF_PAVILION_X, ROOF_PAVILION_Z, FILL_PITCH)) {
      fail(
        `the middle of the roof pavilion IS reachable — a child can get inside an 11 × 9 m ` +
          `building with no door, which is a soft-lock she cannot walk out of`,
      );
    }
    // …and unreachable is not the same as solid, so each of the four faces is
    // also **marched at square on**, and sampled along its length rather than
    // only at its middle: a hole in a wall could be anywhere along it, and the
    // hotel's six evenly-spaced gaps (CLAUDE.md) were all found by exactly this
    // and by nothing else. Square on, because a body approaching a corner
    // diagonally slides round it, which says nothing about the face.
    const faces = [
      { dirX: 1, dirZ: 0 },
      { dirX: -1, dirZ: 0 },
      { dirX: 0, dirZ: 1 },
      { dirX: 0, dirZ: -1 },
    ] as const;
    const samples = 9;
    let pavilionWalks = 0;
    for (const face of faces) {
      const alongHalf = face.dirX !== 0 ? ROOF_PAVILION_HALF_Z : ROOF_PAVILION_HALF_X;
      for (let s = 0; s < samples; s += 1) {
        const offset = ((s + 0.5) / samples - 0.5) * 2 * (alongHalf - PLAYER_RADIUS);
        const startX =
          ROOF_PAVILION_X + face.dirX * (ROOF_PAVILION_HALF_X + 4) + (face.dirX === 0 ? offset : 0);
        const startZ =
          ROOF_PAVILION_Z + face.dirZ * (ROOF_PAVILION_HALF_Z + 4) + (face.dirZ === 0 ? offset : 0);
        // On the floor, clear where she starts; a start in the battlement or a
        // neighbour comes in towards the face until it is not.
        const startOff = [0, 1, 2, 3].find((back) =>
          startAt(floorX(floor, startX - face.dirX * back), floorZ(floor, startZ - face.dirZ * back)),
        );
        if (startOff === undefined) continue;
        pavilionWalks += 1;
        for (let step = 0; step < 20; step += 1) {
          walker.step(-face.dirX * PLAYER_LONGEST_STEP, -face.dirZ * PLAYER_LONGEST_STEP);
        }
        const position = walker.feet;
        const insideX = Math.abs(position.x - floorX(floor, ROOF_PAVILION_X));
        const insideZ = Math.abs(position.z - floorZ(floor, ROOF_PAVILION_Z));
        if (insideX < ROOF_PAVILION_HALF_X && insideZ < ROOF_PAVILION_HALF_Z) {
          fail(
            `a body marched at the pavilion's [${face.dirX}, ${face.dirZ}] face, ` +
              `${offset.toFixed(2)} m along it, ended up inside the building — that face is not ` +
              `solid`,
          );
        }
      }
    }
    if (pavilionWalks < (faces.length * samples) / 2) {
      fail(`only ${pavilionWalks} of ${faces.length * samples} walks at the pavilion's faces had a floor to start on`);
    }
  }

  // **The rampart she can see is the thing that stops her** (#462).
  //
  // The drawn parapet and the solid that actually stops her were once two
  // definitions of one edge, kept in step by hand — the defect this repo cites
  // more than any other. They are one now (#891: the solid is the drawing),
  // and since #462 puts merlons and turrets along that edge and invites a
  // child to walk up and lean on them, that is still measured rather than
  // trusted.
  //
  // **Both sides are measured, neither is typed.** The stone comes off the
  // built `roof-parapet` group's own bounding box; the stopping surface comes
  // out of her body walked at it in the park's physics world. Comparing a
  // constant against a constant is how a clause like this passes for ever
  // while the wall drifts.
  //
  // The old engine's line held her 0.075 m off the stone. The drawing itself
  // holds her a skin off it. Being kept a whisker off the stone is right
  // (`hotel/place.ts`'s generous-*light*), being let inside it is not.
  if (floor.index === TOP_DECK) {
    const shell = new BuildingShell('interior');
    shell.group.updateMatrixWorld(true);
    const roofGroup = shell.floorGroups[TOP_DECK];
    let parapet: Object3D | null = null;
    roofGroup?.traverse((object) => {
      if (object.name === 'roof-parapet') parapet = object;
    });
    // The battlement's solids in the park's world: the kerb and every merlon.
    const stone: Collider[] = [];
    physics.world.forEachCollider((c) => {
      const info = physics.infoOf(c);
      if (info?.owner !== 'castle' || info.what !== 'castle roof battlement') return;
      const at = centreOf(c);
      if (castleFloorAt(at.x, at.z)?.index === TOP_DECK) stone.push(c);
    });
    if (!parapet || stone.length === 0) {
      fail(
        `the roof garden has ${parapet ? 'a' : 'no'} drawn \`roof-parapet\` and ${stone.length} ` +
          `battlement solids to measure, so the clause that keeps the drawn rampart and the ` +
          `solid that stops her in step is switched off`,
      );
    } else {
      const box = new Box3().setFromObject(parapet);
      const groupX = roofGroup?.position.x ?? 0;
      // The kerb is a ring, so its box is the *outer* face on every side. The
      // inner face is one band in from it, and the band is the one number
      // `Shell.ts` extrudes the ring from.
      //
      // **The +X and +Z runs only**, which is not laziness. The fixed
      // isometric shows an object's +X/+Z faces, so those two are the ramparts
      // a child ever stands at and looks over — Jim's own scoping on #462 — and
      // they are the two with an unbroken run of parapet to march at. The −X
      // run has the lift alcove cut through it: a body marched at that face
      // from the middle of the plate goes **13.5 m** straight out of the
      // doorway, which is the alcove working correctly and says nothing about
      // the stone either side of it.
      //
      // **Restated for physics (#891).** The kerb the merlons stand on is
      // 0.55 m and her step is 0.62 m, so she steps up onto it, and the merlons
      // are what stop her — a crenel is 0.85 m against a child 1.24 m across,
      // so she never fits down into one. "Inside the drawn parapet's inner
      // face" is therefore where she stands on the kerb, not a fault. The two
      // things that would be faults are asked instead, of the drawing itself:
      // where she is stopped, her body is **on the stone** — not in it, and not
      // held off it by more than {@link PARAPET_STANDOFF_LIMIT} — and it never
      // gets **past the parapet's outer face**, off the castle.
      //
      // And along each run, not down one line, with the rampart alone on the
      // roof (as the old engine's walk had only the perimeter in its way —
      // its one line out on +X now meets the trampoline, solid since #891,
      // 15 m short of the rampart). Nine lanes along each run, less any that
      // would walk out through the slide's doorway in the +Z run (the doorway
      // working, not the stone failing), and every one walked.
      // Each run's length off the same drawn box, less a turret's worth at
      // each end (the corners are the turret clause's).
      const faces = [
        { axis: 'x' as const, outer: box.max.x - groupX, mid: (box.min.z + box.max.z) / 2, half: (box.max.z - box.min.z) / 2 },
        { axis: 'z' as const, outer: box.max.z, mid: (box.min.x + box.max.x) / 2 - groupX, half: (box.max.x - box.min.x) / 2 },
      ];
      const LANES = 9;
      const jumpedOff: string[] = [];
      /** Every lane walked, so the control below can jump the very same ones with the guard gone. */
      const lanes: { start: [number, number]; stepX: number; stepZ: number; outer: number; axis: 'x' | 'z' }[] = [];
      /**
       * A lane jumped: from `start`, walking on at `(stepX, stepZ)` a frame and
       * jumping every third of a second the way a child at a wall does, until
       * she is **past the rampart's outer face** or has fallen — where her feet
       * were then, or null if she stayed on the roof.
       */
      const jumpAt = (
        start: readonly [number, number],
        stepX: number,
        stepZ: number,
        axis: 'x' | 'z',
        outer: number,
      ): Vector3 | null => {
        startAt(start[0], start[1]);
        for (let i = 0; i < 240; i += 1) {
          walker.step(stepX, stepZ, 1 / 30, { jump: i % 10 === 5 });
          const f = walker.feet;
          const out = (axis === 'x' ? f.x - floorX(floor, 0) : f.z - floorZ(floor, 0)) - outer;
          if (out > 0 || f.y < BUILDING_BASE_Y - 0.5) return f.clone();
        }
        return null;
      };
      // The rampart is the stone **and the guard over it** (`Shell.ts`'s `addRoofGuard`): the
      // jump below is asked of both together, which is how she meets them.
      aloneWith(floor, (what) => what === 'castle roof battlement' || isRoofGuard(what), () => {
        for (const face of faces) {
          const inner = face.outer - ROOF_PARAPET_THICKNESS;
          let walked = 0;
          let doorway = 0;
          for (let lane = 0; lane < LANES; lane += 1) {
            const across = face.mid + ((lane + 0.5) / LANES - 0.5) * 2 * (face.half - 3);
            if (
              face.axis === 'z' &&
              ROOF_SLIDE_GAPS.some(([start, end]) => across + PLAYER_RADIUS > start && across - PLAYER_RADIUS < end)
            ) {
              doorway += 1;
              continue;
            }
            const at = (out: number): [number, number] =>
              face.axis === 'x'
                ? [floorX(floor, out), floorZ(floor, across)]
                : [floorX(floor, across), floorZ(floor, out)];
            // Room all the way from 6 m in to a body's width off the kerb.
            let clear = true;
            for (let out = inner - 6; out <= inner - PLAYER_RADIUS - 0.05 && clear; out += 0.3) {
              const [x, z] = at(out);
              if (!roomFor(physics, x, z, BUILDING_BASE_Y)) clear = false;
            }
            if (!clear || !startAt(...at(inner - 6))) continue;
            walked += 1;
            const [stepX, stepZ] = face.axis === 'x' ? [0.12, 0] : [0, 0.12];
            for (let i = 0; i < 120; i += 1) walker.step(stepX, stepZ, 1 / 60);
            const feet = walker.feet;
            const local = face.axis === 'x' ? feet.x - floorX(floor, 0) : feet.z - floorZ(floor, 0);
            let gap = Infinity;
            for (const c of stone) {
              const contact = c.contactCollider(walker.body.collider, 1);
              if (contact) gap = Math.min(gap, contact.distance);
            }
            const where = `on the roof garden's +${face.axis} side, ${across.toFixed(1)} m along`;
            if (gap < -CLIP_TOLERANCE) {
              fail(`${where} a child's body is ${(-gap).toFixed(3)} m *inside* the drawn battlement — the stone she can see is not what stops her`);
            }
            if (gap > PARAPET_STANDOFF_LIMIT) {
              fail(
                `${where} a child is stopped ${gap === Infinity ? 'over a metre' : `${gap.toFixed(3)} m`} short of the drawn ` +
                  `battlement — that is an invisible wall standing off the rampart she is meant to ` +
                  `lean on, and the two have drifted apart`,
              );
            }
            if (local + PLAYER_RADIUS > face.outer + 0.001 || feet.y < BUILDING_BASE_Y - 0.1) {
              fail(`${where} a child walked off the castle: her body reached ${(local + PLAYER_RADIUS - face.outer).toFixed(3)} m past the parapet's outer face, feet ${(feet.y - BUILDING_BASE_Y).toFixed(2)} m from the plate`);
            }

            // **And jumping at it** — which the old engine never had to ask,
            // because its perimeter was an infinitely tall line. The same lane
            // again, jumping every third of a second the way a child at a wall
            // does. The rampart she can see must hold her *on the roof*: past
            // its outer face is 18 m of curtain wall and then nothing at all —
            // the roof garden is a space of its own, with no ground under it.
            const start = at(inner - 6);
            lanes.push({ start, stepX, stepZ, outer: face.outer, axis: face.axis });
            const over = jumpAt(start, stepX, stepZ, face.axis, face.outer);
            if (over) {
              jumpedOff.push(
                `+${face.axis} ${across.toFixed(1)} m along, feet ${(over.y - BUILDING_BASE_Y).toFixed(2)} m up`,
              );
            }
          }
          if (walked < LANES - doorway) {
            fail(`only ${walked} of ${LANES - doorway} lanes out to the roof garden's +${face.axis} rampart had room all the way to walk`);
          }
          process.stderr.write(
            `check:benches — roof garden +${face.axis} rampart: ${walked} of ${LANES} lanes walked to it` +
              `${doorway > 0 ? ` (${doorway} through the slide's doorway left out)` : ''}.\n`,
          );
        }
        // **The control: the jump instrument can say yes.** The same lanes, the
        // same jumps, with the guard taken out. A jump that stays on the roof
        // proves nothing unless this same jump, one wall lighter, leaves it —
        // and "the lanes all stayed" is exactly what a start that never gets
        // going, or a jump that never leaves the ground, would also say.
        const wentOverWithout = withoutGuard(
          () => lanes.filter((lane) => jumpAt(lane.start, lane.stepX, lane.stepZ, lane.axis, lane.outer) !== null).length,
        );
        process.stderr.write(
          `check:benches — roof garden rampart, jumping: ${jumpedOff.length} of ${lanes.length} lanes go over with the ` +
            `guard; ${wentOverWithout} of ${lanes.length} with the guard taken out (the control, which must be above 0).\n`,
        );
        if (wentOverWithout === 0) {
          fail(
            `the jump control is blind: with the roof garden's guard taken out, none of the ${lanes.length} lanes jumped ` +
              `at the rampart goes over it, so "none goes over" with the guard in says nothing`,
          );
        }
      });
      if (jumpedOff.length > 0) {
        const kerb = ROOF_BATTLEMENT_TOP - CASTLE_MERLON_HEIGHT;
        fail(
          `a child jumping at the roof garden's rampart went over it and off the castle on ` +
            `${jumpedOff.length} of the lanes walked (first: ${jumpedOff[0]}), guard and all. The kerb is ` +
            `${kerb.toFixed(2)} m, under her step; from it a jump puts her feet ` +
            `${(kerb + (JUMP_SPEED * JUMP_SPEED) / (2 * GRAVITY)).toFixed(2)} m up, over the ` +
            `merlons' ${ROOF_BATTLEMENT_TOP.toFixed(2)} m tops — and there is no ground under the roof garden. ` +
            `The wall over them (\`Shell.ts\`'s \`addRoofGuard\`, ${ROOF_GUARD_TOP.toFixed(2)} m over the floor) is what ` +
            `holds her; it has gone, shrunk, or stopped where she jumps`,
        );
      }

      // **A bounce is a jump with a run-up** (Jim, 9 Dec 2026: the guard has to
      // hold her from *any* take-off on the roof, not only the kerb).
      //
      // The trampoline throws her at up to `TRAMPOLINE_MAX_LAUNCH` — 17 m/s, an
      // 8.5 m rise — and she steers in the air at a sprint. Measured unguarded,
      // from the pad on seed 5: a 13 m/s bounce crossed the +X, +Z and −X rims
      // at 1.5–1.9 m up (the merlons' tops are 1.60) and a 17 m/s one crossed
      // +X at 7.2 m, both into nothing. It is what makes the guard as tall as it
      // is (`ROOF_GUARD_TOP`), so it is asked here: from the pad, at each launch
      // the pad gives, sprinting at sixteen bearings, with the rampart and its
      // guard alone on the roof.
      //
      // **One way off the roof is a door, not stone**, and is counted rather than
      // failed: the lift's gap in the −X run, which its closed door shuts on foot
      // too. The slide's gap in the +Z run **is closed now** — by the guard's own
      // piece across it, on the plate's edge, as the old engine's play bounds
      // closed it — so a flight through it fails like any other (the clause after
      // this one walks it).
      {
        const outerX = faces[0]!.outer;
        const outerZ = faces[1]!.outer;
        const padX = floorX(floor, TRAMPOLINE_X);
        const padZ = floorZ(floor, TRAMPOLINE_Z);
        const sprint = PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER;
        const launches = [
          TRAMPOLINE_MIN_LAUNCH,
          (TRAMPOLINE_MIN_LAUNCH + TRAMPOLINE_MAX_LAUNCH) / 2,
          TRAMPOLINE_MAX_LAUNCH,
        ];
        const BEARINGS = 16;
        const FRAME = 1 / 60;
        interface Exit {
          readonly launch: number;
          readonly bearing: number;
          readonly up: number;
          readonly door: string | null;
        }
        /** Every launch at every bearing from the pad, and the ones that left the roof. */
        const flyFromPad = (): { flights: number; exits: Exit[]; barePad: number } => {
          const exits: Exit[] = [];
          let flights = 0;
          let barePad = 0;
          for (const launch of launches) {
            for (let b = 0; b < BEARINGS; b += 1) {
              const bearing = (b / BEARINGS) * 360;
              const dirX = Math.sin((bearing * Math.PI) / 180);
              const dirZ = Math.cos((bearing * Math.PI) / 180);
              walker.stand(padX, BUILDING_BASE_Y + 0.6, padZ);
              // On the pad: a flight that starts on the floor beside it is not the pad's.
              if (Math.abs(walker.feet.y - (BUILDING_BASE_Y + 0.32)) > 0.15) {
                barePad += 1;
                continue;
              }
              flights += 1;
              walker.body.vUp = launch;
              for (let i = 0; i < 300; i += 1) {
                walker.step(dirX * sprint * FRAME, dirZ * sprint * FRAME, FRAME);
                const f = walker.feet;
                const lx = f.x - floorX(floor, 0);
                const lz = f.z - floorZ(floor, 0);
                if (Math.abs(lx) > outerX || Math.abs(lz) > outerZ || f.y < BUILDING_BASE_Y - 0.5) {
                  let door: string | null = null;
                  if (lx < -outerX && lz > LIFT_DOOR_MIN_Z && lz < LIFT_DOOR_MAX_Z) door = "the lift's doorway";
                  exits.push({ launch, bearing, up: f.y - BUILDING_BASE_Y, door });
                  break;
                }
                if (i > 5 && walker.body.grounded) break;
              }
            }
          }
          return { flights, exits, barePad };
        };
        const guarded = aloneWith(
          floor,
          (what) => what === 'castle roof battlement' || isRoofGuard(what) || what.startsWith('trampoline'),
          () => ({ held: flyFromPad(), bare: withoutGuard(flyFromPad) }),
        );
        const over = guarded.held.exits.filter((e) => e.door === null);
        const bareOver = guarded.bare.exits.filter((e) => e.door === null);
        const doors = guarded.held.exits.length - over.length;
        process.stderr.write(
          `check:benches — roof garden bounce: ${guarded.held.flights} flights from the trampoline (${launches
            .map((l) => `${l} m/s`)
            .join(', ')}, sprinting at ${BEARINGS} bearings); ${over.length} left the roof over the rampart` +
            `${doors > 0 ? `, ${doors} through the lift's doorway` : ''}. ` +
            `Control, guard taken out: ${bareOver.length} of ${guarded.bare.flights} left over the rampart (must be above 0).\n`,
        );
        if (guarded.held.flights === 0 || guarded.bare.flights === 0) {
          fail(`the bounce clause launched ${guarded.held.flights} flights with the guard and ${guarded.bare.flights} without — no body stood on the trampoline's pad to launch from (${guarded.held.barePad} starts were beside it)`);
        }
        if (bareOver.length === 0) {
          fail(
            `the bounce control is blind: with the roof garden's guard taken out, none of ${guarded.bare.flights} ` +
              `trampoline flights leaves the roof, so "none leaves" with the guard in says nothing`,
          );
        }
        if (over.length > 0) {
          const first = over[0]!;
          fail(
            `${over.length} of ${guarded.held.flights} trampoline flights left the roof garden over its rampart with the guard in ` +
              `(first: a ${first.launch} m/s bounce at bearing ${first.bearing}°, ${first.up.toFixed(2)} m over the floor as it crossed). ` +
              `The guard stands ${ROOF_GUARD_TOP.toFixed(2)} m over the floor; the trampoline throws her ` +
              `${(TRAMPOLINE_MAX_LAUNCH * TRAMPOLINE_MAX_LAUNCH / (2 * GRAVITY)).toFixed(2)} m up`,
          );
        }
      }

      // **The slide's gap is closed at the plate's edge, as the old roof edge closed
      // it** (Jim, 9 Dec 2026: an invisible wall for falling off the castle).
      //
      // The gap is a door — the slide boards her by arriving within 1.9 m of its
      // pad (20, 14.56), which `Building` owns and this bare world does not run —
      // but a strip at its west end lies outside that circle, and past the plate's
      // edge is no floor: walked out of, she fell for ever (689 m at 10 s). The old
      // engine held her a body's radius inside the floor's edge, z 15.18 here.
      // Asked: walked at the gap from inside along every lane the plate gives
      // (a lane a metre either side of the edge strip, every 0.2 m), she must be
      // **stopped on the plate** — not fallen, and not held short of the edge by
      // more than a skin and a hair — and the pad she boards from must still have
      // room to stand. Control: with the guard's gap piece taken out and nothing
      // else, the same walks must fall.
      {
        // The plate's edge as the old engine held her to it: `ROOF_EDGE_Z`, the number
        // `castleFloorBounds` was made from (the parapet's own box is wider — its merlons overhang).
        const edgeZ = ROOF_EDGE_Z;
        const lastX = ROOF_EDGE_X - ROOF_PARAPET_THICKNESS - PLAYER_RADIUS;
        const lanes: number[] = [];
        for (const [start] of ROOF_SLIDE_GAPS) {
          for (let x = start + 0.1; x <= lastX + 1e-9; x += 0.2) lanes.push(x);
        }
        const walkOut = (): { fell: number; stopped: number[]; notStarted: number } => {
          const out = { fell: 0, stopped: [] as number[], notStarted: 0 };
          for (const x of lanes) {
            if (!startAt(floorX(floor, x), floorZ(floor, 10.5))) {
              out.notStarted += 1;
              continue;
            }
            for (let i = 0; i < 240; i += 1) walker.step(0, 0.12, 1 / 60);
            const f = walker.feet;
            if (f.y < BUILDING_BASE_Y - 0.5) out.fell += 1;
            else out.stopped.push(f.z - floorZ(floor, 0));
          }
          return out;
        };
        const { held, bare } = aloneWith(
          floor,
          (what) => what === 'castle roof battlement' || isRoofGuard(what),
          () => ({ held: walkOut(), bare: withoutGuardEdge(walkOut) }),
        );
        const wantZ = edgeZ - PLAYER_RADIUS;
        const worst = held.stopped.reduce((w, z) => Math.max(w, Math.abs(z - wantZ)), 0);
        process.stderr.write(
          `check:benches — roof garden slide gap: ${lanes.length} lanes (x ${lanes[0]!.toFixed(1)} to ${lanes[lanes.length - 1]!.toFixed(1)}) walked out at the plate's edge: ` +
            `${held.stopped.length} stopped on the plate (middle at z ${held.stopped.length ? Math.min(...held.stopped).toFixed(3) : 'n/a'} to ` +
            `${held.stopped.length ? Math.max(...held.stopped).toFixed(3) : 'n/a'}, the old edge's ${wantZ.toFixed(2)}), ${held.fell} fell. ` +
            `Control, the gap piece taken out: ${bare.fell} of ${lanes.length - bare.notStarted} fell (must be above 0).\n`,
        );
        if (held.stopped.length + held.fell < lanes.length / 2) {
          fail(`only ${held.stopped.length + held.fell} of ${lanes.length} lanes into the slide's gap had room to start on the plate`);
        }
        if (held.fell > 0) {
          fail(`${held.fell} of ${lanes.length} walks out through the roof garden's slide gap fell off the plate's edge, guard and all — the gap is open to the void`);
        }
        if (worst > 0.05) {  // her body rests a few skins off a face (0.03 m here), never a hand's breadth
          fail(`walking out through the slide's gap a body was stopped ${worst.toFixed(3)} m from where the old roof edge held her (middle at z ${wantZ.toFixed(2)}) — the piece across it has drifted off the plate's edge line`);
        }
        if (bare.fell === 0) {
          fail(`the slide-gap control is blind: with the guard's gap piece taken out, none of ${lanes.length - bare.notStarted} lanes walked out of the gap falls, so "none falls" with it in says nothing`);
        }
        if (!roomFor(physics, floorX(floor, SLIDE_PLAN.entryX), floorZ(floor, SLIDE_PLAN.entryZ), BUILDING_BASE_Y)) {
          fail(`the slide's pad at (${SLIDE_PLAN.entryX}, ${SLIDE_PLAN.entryZ.toFixed(2)}) has no room for a body to stand on it — the guard across the gap has walled in what she boards from`);
        }
      }
    }
  }

  // **The corner turrets: solid stone she walks round, not through, and not a
  // trap** (#462).
  //
  // Each one is tangent to the parapet's inner face, so no *straight* approach
  // can reach one — but the two perimeter runs meet at a right angle, and a
  // body pushed into that corner slides along both and ends up under the
  // turret. **Proved red** (#891, physics) by leaving the roof turrets' solid
  // marks out (`Shell.ts`'s `buildRoofTurrets`): see the handoff's red runs
  // for the numbers and the geometry they were taken against.
  //
  // That is worth stating plainly because it is the whole reason the solid
  // still earns its place after the turrets moved outboard: the parapet does
  // *not* cover them, and a clause that had gone vacuous when the geometry
  // moved would look exactly like this one does.
  //
  // Three clauses on **the one fill above**, pointing in opposite directions on
  // purpose, which is what stops any of them being true by accident:
  //
  //  1. the middle of a turret is **not** reachable — it is 2 m of masonry.
  //     This one is belt-and-braces and says so: the flood fill only ever asks
  //     about lattice points on the plate, and a turret's middle is off it, so
  //     this stays green with the turret collider removed. It is clause 3 that
  //     has the teeth;
  //  2. the paving on its **inboard** side still is — a turret that had walled
  //     off the corner of the roof would pass clause 1 and fail this;
  //  3. a body marched at it from sixteen bearings at a sprinting stride stops
  //     **outside** the drawn cone. Unreachable is not the same as solid: the
  //     fill only ever asks about lattice points, and the hotel's six
  //     evenly-spaced gaps (CLAUDE.md) were found by marching and by nothing
  //     else.
  //
  // Clause 1 needs no soft-lock clause of its own: a turret's solid is its
  // drawing, solid all the way through (#891), so there is no middle to be
  // stood in.
  if (floor.index === TOP_DECK) {
    const spots = roofTurretSpots();
    if (spots.length === 0) {
      fail('the roof garden has no corner turrets at all, so this clause asserts nothing');
    }
    for (const spot of spots) {
      if (canReach(seen, spot.x, spot.z, FILL_PITCH)) {
        fail(
          `the middle of the corner turret at [${spot.x.toFixed(1)}, ${spot.z.toFixed(1)}] IS ` +
            `reachable — a child is standing inside 2 m of castle masonry`,
        );
      }

      // Inboard along the diagonal, just clear of the drawn stone: the nearest
      // paving a child could stand on beside this turret. Derived from the
      // turret's own footprint, so a wider turret moves the probe rather than
      // silently sitting inside it.
      const inward = CASTLE_TURRET_FOOTPRINT_RADIUS + PLAYER_RADIUS + 0.2;
      const besideX = spot.x - Math.sign(spot.x) * inward * Math.SQRT1_2;
      const besideZ = spot.z - Math.sign(spot.z) * inward * Math.SQRT1_2;
      if (!canReach(seen, besideX, besideZ, FILL_PITCH * 2)) {
        fail(
          `the paving beside the corner turret at [${spot.x.toFixed(1)}, ` +
            `${spot.z.toFixed(1)}] is not reachable from the lift lobby — the turret has walled ` +
            `off the corner of the roof garden rather than standing in it`,
        );
      }

      // The same sixteen bearings the benches are marched from, asked of the
      // one constant rather than a second 16 written here. Half of each turret
      // overhangs the plate's edge, so the bearings that start in the sky (or
      // in the battlement) are not walks; the ones over the roof must be.
      let turretWalks = 0;
      for (let b = 0; b < BEARINGS; b += 1) {
        const angle = (b / BEARINGS) * Math.PI * 2;
        const dirX = Math.cos(angle);
        const dirZ = Math.sin(angle);
        // Four metres out, or nearer where that is in a trough or off the roof.
        const start = [4, 3, 2, 1.5].find((out) =>
          startAt(
            floorX(floor, spot.x + dirX * (CASTLE_TURRET_FOOTPRINT_RADIUS + out)),
            floorZ(floor, spot.z + dirZ * (CASTLE_TURRET_FOOTPRINT_RADIUS + out)),
          ),
        );
        if (start === undefined) continue;
        turretWalks += 1;
        for (let step = 0; step < 20; step += 1) {
          walker.step(-dirX * PLAYER_LONGEST_STEP, -dirZ * PLAYER_LONGEST_STEP);
        }
        const position = walker.feet;
        const stoppedAt = Math.hypot(
          position.x - floorX(floor, spot.x),
          position.z - floorZ(floor, spot.z),
        );
        // Allowed a whisker inside the widest drawn stone.
        if (stoppedAt < CASTLE_TURRET_FOOTPRINT_RADIUS - 0.05) {
          fail(
            `a body marched at the corner turret at [${spot.x.toFixed(1)}, ` +
              `${spot.z.toFixed(1)}] on bearing ${((angle * 180) / Math.PI).toFixed(0)}° ended ` +
              `${stoppedAt.toFixed(2)} m from its middle, inside its ` +
              `${CASTLE_TURRET_FOOTPRINT_RADIUS.toFixed(2)} m of stone — it is not solid from ` +
              `that approach`,
          );
        }
      }
      if (turretWalks < 3) {
        fail(`only ${turretWalks} of ${BEARINGS} walks at the corner turret at [${spot.x.toFixed(1)}, ${spot.z.toFixed(1)}] had the roof under them to start on`);
      }
    }
  }

  // What the furniture actually cost, reported whether or not anything failed —
  // a number nobody has to take on trust, and the tell if a future bench count
  // starts eating the floor.
  //
  // **Its second clause is conditional on this floor's own result.** It read
  // "…and nothing became unreachable" unconditionally, and a mutation run
  // printed exactly that on a floor whose next line was a keep-out it had just
  // walled off. A note that asserts more than the run behind it is the same
  // disease as a check that cannot fail, one layer out.
  withMine(floor, false);
  const bare = reachable(floor, ARRIVAL);
  withMine(floor, true);
  const lost = bare.size - seen.size;
  const clean = failures.length === failuresBefore;
  const dressing = mine.filter(
    (m) => m.floor === floor.index && !['deck bench', 'mall planter', 'roof pavilion', 'roof turret'].includes(m.what),
  );
  process.stderr.write(
    `check:benches — ${floor.name}: ${benchFootprints(floor.index).length} benches, ` +
      `${planterRing(floor.index).length} planters` +
      `${floor.index === TOP_DECK ? ', the pavilion and 4 corner turrets' : ''}, ` +
      `${dressing.length} dressing solids (${[...new Set(dressing.map((m) => m.what))].join(', ') || 'none'}) cost ` +
      `${lost} of ${bare.size} walkable cells (${((lost / bare.size) * 100).toFixed(2)}%), and ` +
      `${clean ? 'nothing became unreachable' : 'SOMETHING BECAME UNREACHABLE — see below'}.\n`,
  );
}

// ---------------------------------------------------------------------------
// 5. A bench on one floor is solid nowhere else
// ---------------------------------------------------------------------------

/**
 * The measurement behind the retired prohibition: the only thing making a
 * bench on the roof harmless on the mall is that the two plates are hundreds
 * of metres apart. Asserted rather than assumed, because it is the single fact
 * this whole change rests on. Each floor's own bench solids, asked whether any
 * of them is in the way of her body stood anywhere on every other floor.
 */
{
  const her = walker.body.collider;
  const upright = { x: 0, y: 0, z: 0, w: 1 };
  for (const floor of CASTLE_FLOORS) {
    const benches = solidsOf(floor, 'deck bench');
    for (const other of CASTLE_FLOORS) {
      if (other.index === floor.index) continue;
      let blocked = 0;
      let swept = 0;
      for (let ix = -Math.floor(INTERIOR_HALF_X); ix <= INTERIOR_HALF_X; ix += 1) {
        for (let iz = -Math.floor(INTERIOR_HALF_Z); iz <= INTERIOR_HALF_Z; iz += 1) {
          if (!insideInterior(ix, iz)) continue;
          swept += 1;
          const at = { x: floorX(other, ix), y: BUILDING_BASE_Y + HER.height / 2, z: floorZ(other, iz) };
          if (benches.some((c) => c.intersectsShape(her.shape, at, upright))) blocked += 1;
        }
      }
      if (blocked > 0) {
        fail(
          `${floor.name}'s benches block ${blocked} of ${swept} points swept on ${other.name} — ` +
            `the floors are no longer far enough apart for a castle prop to be solid`,
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 6. The long grass is long, and it is dense
// ---------------------------------------------------------------------------

/**
 * **Measured off the built meadow, not off its constants** — the instance
 * count and the blade geometry that `buildRoofMeadow` actually returned.
 *
 * The two thresholds are the game's, not the generator's:
 *
 * - **Long.** A wild pet is {@link PET_RENDER_HEIGHT} tall and the brief is
 *   that it be *half hidden*. Below 55% of a pet the grass is brushing its
 *   belly and reads as a lawn; above 80% the animal disappears entirely and
 *   the whole reason the meadow exists goes with it.
 * - **Dense.** "A sparse fringe" is the report, and the measurable difference
 *   between a fringe and a thicket is whether neighbouring clumps *touch*: a
 *   clump standing on its own reads as a tuft, and a clump whose blades
 *   interlock with the next one's reads as grass. So the median distance from
 *   a clump to its nearest neighbour must be no more than the width of a clump
 *   — a threshold taken from the drawn geometry rather than from a count
 *   somebody liked the look of, and one that stays honest if the clumps are
 *   ever made wider or narrower.
 *
 *   Coverage-of-ground was tried first and is the wrong model: the turf discs
 *   already cover the paving, so no threshold on bare ground can see the
 *   difference between the fringe Jim reported and the meadow that replaced
 *   it. Measured, the shipped meadow covers only 0.34× by that metric while
 *   looking (and being) thick.
 */
{
  const meadow = roofMeadow(TOP_DECK);
  const group = buildRoofMeadow(TOP_DECK);
  if (!group) {
    fail('the roof garden built no long grass at all');
  } else {
    const meshes = group.children;
    if (meshes.length !== 2) {
      fail(
        `the meadow is ${meshes.length} meshes, not the two (turf, tufts) it must stay — ` +
          `"denser" must never mean a draw call per blade`,
      );
    }
    const tufts = group.getObjectByName(`castle-roof-grass-${TOP_DECK}`);
    if (!tufts || !('count' in tufts) || !('geometry' in tufts)) {
      fail('the meadow has no instanced tuft mesh to measure');
    } else {
      const count = tufts.count as number;
      const geometry = tufts.geometry as {
        computeBoundingBox(): void;
        boundingBox: { max: { x: number; y: number }; min: { x: number } } | null;
      };
      geometry.computeBoundingBox();
      const box = geometry.boundingBox;
      const tallest = box ? box.max.y : 0;
      const clumpWidth = box ? box.max.x - box.min.x : 0;

      const low = PET_RENDER_HEIGHT * 0.55;
      const high = PET_RENDER_HEIGHT * 0.8;
      if (!(tallest >= low && tallest <= high)) {
        fail(
          `the tallest blade a clump draws is ${tallest.toFixed(2)} m, outside the ` +
            `${low.toFixed(2)}–${high.toFixed(2)} m that half-hides a ${PET_RENDER_HEIGHT} m pet ` +
            `(it is ${((tallest / PET_RENDER_HEIGHT) * 100).toFixed(0)}% of one)`,
        );
      }

      // Where every clump actually stands, read back off the instance matrices
      // — the positions that were drawn, not the loop that drew them.
      const matrix = new Matrix4();
      const spot = new Vector3();
      const spots: [number, number][] = [];
      for (let i = 0; i < count; i += 1) {
        (tufts as unknown as { getMatrixAt(i: number, m: Matrix4): void }).getMatrixAt(i, matrix);
        spot.setFromMatrixPosition(matrix);
        spots.push([spot.x, spot.z]);
      }
      const nearest = spots.map(([x, z]) => {
        let best = Infinity;
        for (const [ox, oz] of spots) {
          const d = Math.hypot(x - ox, z - oz);
          if (d > 1e-9 && d < best) best = d;
        }
        return best;
      });
      nearest.sort((a, b) => a - b);
      const median = nearest[Math.floor(nearest.length / 2)] ?? Infinity;
      if (median > clumpWidth) {
        fail(
          `the median clump stands ${median.toFixed(2)} m from its nearest neighbour, more than ` +
            `the ${clumpWidth.toFixed(2)} m a clump is wide — the blades do not interlock, so it ` +
            `reads as a fringe of separate tufts, which is what #459 is`,
        );
      }
      process.stderr.write(
        `check:benches — long grass: ${count} clumps over ${meadow.cells.length} cells, tallest ` +
          `blade ${tallest.toFixed(2)} m (${((tallest / PET_RENDER_HEIGHT) * 100).toFixed(0)}% of ` +
          `a pet), median nearest neighbour ${median.toFixed(2)} m against a ` +
          `${clumpWidth.toFixed(2)} m clump, in ${meshes.length} draw calls.\n`,
      );
    }
  }
  // The constant and the built thing must not have drifted apart either.
  if (MEADOW_GRASS_HEIGHT <= 0) fail('MEADOW_GRASS_HEIGHT is not a height');
}

// ---------------------------------------------------------------------------

if (failures.length > 0) {
  process.stderr.write(`\ncheck:benches FAILED (${failures.length}):\n`);
  for (const message of failures) process.stderr.write(`  ✗ ${message}\n`);
  process.exit(1);
}

process.stdout.write(
  `check:benches OK — ${CASTLE_FLOORS.length} floors, ` +
    `${CASTLE_FLOORS.reduce((n, f) => n + benchFootprints(f.index).length, 0)} benches ` +
    `(${BENCH_LENGTH} × ${BENCH_DEPTH} × ${BENCH_HEIGHT} m) solid from ${BEARINGS} bearings and ` +
    `none of them a trap, ` +
    `${CASTLE_FLOORS.reduce((n, f) => n + planterRing(f.index).length, 0)} planters solid to ` +
    `feet and open to a jump, a pavilion solid on all four faces with its inside out of reach, ` +
    `nothing walled off, and the long grass measured.\n`,
);

/**
 * **The castle on Rapier (#891): can she still get everywhere she must?**
 *
 * The castle's solids are made from its drawings now (`building/solidMarks.ts`).
 * Solidity must never cost a child a doorway, a ride's stand spot or a seat
 * she is invited to sit in (CLAUDE.md, `keepOutsFor`), so this walks the real
 * Rapier character body, on seed 5's real park, through every way she has to
 * get:
 *
 * 1. **Doorways, straight walks, both ways where there are two**: the mall's
 *    front door onto its porch, the lift's door on every floor into the car,
 *    and the facade's front door from the park up the steps into its band.
 *    Three lanes across each opening. A lift's doors are walked open, as the
 *    lift opens them to draw her in; shut, they must stop every lane.
 * 2. **A flood fill of every floor** from where the lift puts her down: each
 *    cell entered only by a real controller move from a neighbour (so a step
 *    up, a wall and a squeeze all count), and every `keepOutsFor` disc, every
 *    free seat at the banquet, the porch and the slide's pad must have a
 *    reached cell in them. The lift car must **not**: its doors are shut, and
 *    she only ever goes into it drawn in by the lift with them open.
 * 3. **The march's control, with the castle's floors kept.** `marches.mts
 *    --control` turns off every solid but the ground, which takes the castle's
 *    floors with it and turns every walk indoors into "no floor". This turns
 *    off every castle solid *except* what she stands on, and every castle walk
 *    with a floor must then go **through**.
 * 4. **What "no floor" means for the castle's walks**: the march looks for a
 *    floor 14 m down from 3 m over a solid's top. Here every start that found
 *    none is looked under again, 120 m down: either there is a floor (the
 *    solid is taller than the march's look reaches) or there is genuinely
 *    nothing drawn there (outside the roof garden's battlement, in the sky).
 *
 * **Every instrument here is run against a control that must come back red**
 * before its green is believed (CLAUDE.md: two flood fills once gave clean,
 * decisive, entirely wrong answers): a blocker dropped across each doorway
 * must stop every lane of it; the flood must not reach a point outside the
 * shell, and must lose a spot it reached once a ring of solids is dropped
 * round it.
 *
 * Exit code 1 on any failure. Seed 5 (the harness's default park).
 *
 * `node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/physics/castle.mts`
 */
import '../headless-canvas.mjs';
import { Box3, Quaternion, Vector3 } from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import { buildHeadlessPark, quietly } from '../park-harness.mts';

const park = quietly(() => buildHeadlessPark());
// Everything seed-dependent after the park is built (CLAUDE.md, the test/procgen trap).
const { CharacterBody } = await import('../../src/physics/CharacterBody.ts');
const { PLAYER_RADIUS, INTERIOR_HALF_X, INTERIOR_HALF_Z } = await import('../../src/core/constants.ts');
const { KID_HEIGHT } = await import('../../src/art/models/kidHeight.ts');
const { upFor } = await import('../../src/world/up.ts');
const { CASTLE_FLOORS, CASTLE_MALL, CASTLE_HALL, CASTLE_ROOF, floorX, floorZ } = await import('../../src/world/building/floors.ts');
const { planterRing, PLANTER_RADIUS } = await import('../../src/world/building/dressing.ts');
const layout = await import('../../src/world/building/layout.ts');
const { keepOutsFor } = await import('../../src/world/building/dressing.ts');
const { greatHallSeats } = await import('../../src/world/building/castleFurniture.ts');
const { castleEntranceBand } = await import('../../src/world/building/Building.ts');
const { ROOF_SLIDE_STEPS, stepsWalk } = await import('../../src/world/slide/steps.ts');

const physics = park.world.physics;
physics.flush();
// **Red-run hook**: `CASTLE_PROBE_REMOVE='roof turret,castle tower'` switches off every collider whose
// name contains one of the parts, so a clause can be shown to fail on a castle that lacks what it guards.
{
  const parts = (process.env['CASTLE_PROBE_REMOVE'] ?? '').split(',').map((part) => part.trim()).filter((part) => part !== '');
  if (parts.length > 0) {
    let off = 0;
    physics.world.forEachCollider((c) => {
      const what = physics.infoOf(c)?.what ?? '';
      if (parts.some((part) => what.includes(part))) {
        c.setEnabled(false);
        off += 1;
      }
    });
    physics.stepWorld();
    process.stderr.write(`[CASTLE_PROBE_REMOVE] ${off} collider(s) switched off for ${parts.join(' | ')}\n`);
  }
}
const R = physics.R;
const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'castle probe');
const BASE = layout.BUILDING_BASE_Y;
const DT = 1 / 60;
const WALK = 7.4;

let failures = 0;
const fail = (message: string): void => {
  failures += 1;
  console.log(`  FAIL ${message}`);
};
const say = (message: string): void => console.log(message);

const up = new Vector3();
/** The floor under (x, z), looked for `reach` metres down from `from` metres over `guess`; NaN if none. */
function floorUnder(x: number, z: number, guess: number, from = 3, reach = 14): number {
  upFor(x, guess, z, up);
  const start = { x: x + up.x * from, y: guess + up.y * from, z: z + up.z * from };
  const hit = physics.world.castRay(new R.Ray(start, { x: -up.x, y: -up.y, z: -up.z }), reach, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  return hit ? start.y - up.y * hit.timeOfImpact : Number.NaN;
}

/** Walks her straight at (tx, tz) from where she stands, for at most `seconds`; true if she got within `near` of it in plan. */
function walkTo(tx: number, tz: number, seconds: number, near = 0.12): boolean {
  for (let t = 0; t < seconds; t += DT) {
    const dx = tx - body.feet.x;
    const dz = tz - body.feet.z;
    const d = Math.hypot(dx, dz);
    if (d < near) return true;
    const speed = Math.min(WALK, d / DT);
    body.velocity.set((dx / d) * speed, 0, (dz / d) * speed);
    body.move(DT);
    physics.step();
  }
  return Math.hypot(tx - body.feet.x, tz - body.feet.z) < near;
}

/** Stands her on whatever floor is under (x, z), looking down from `over`. False if there is none. */
function standAt(x: number, z: number, over: number): boolean {
  const y = floorUnder(x, z, over, 4, 30);
  if (!Number.isFinite(y)) return false;
  body.place(x, y + 0.02, z);
  body.move(DT);
  physics.step();
  return true;
}

/** A thin static box across a doorway, for a control. Returns its collider. */
function blocker(x: number, y: number, z: number, hx: number, hz: number): ReturnType<typeof physics.addStatic> {
  const collider = physics.addStatic(R.ColliderDesc.cuboid(hx, 2, hz).setTranslation(x, y + 2, z), 'castle probe control blocker');
  physics.stepWorld();
  return collider;
}

// ------------------------------------------------------------- 1. doorways

interface Doorway {
  readonly name: string;
  /** Start and end of each lane, world metres; `over` is a height to look down for the floor from. */
  readonly lanes: readonly { readonly from: readonly [number, number]; readonly to: readonly [number, number] }[];
  readonly over: number;
  readonly twoWay: boolean;
  /** A box that shuts the opening: centre and half extents in plan. */
  readonly shut: { readonly x: number; readonly y: number; readonly z: number; readonly hx: number; readonly hz: number };
  /** A lift's door: the floor whose lift's doors are opened for the walks, and shut for a second control. */
  readonly liftOn?: number;
}

const doorways: Doorway[] = [];
{
  const f = CASTLE_MALL;
  const z0 = INTERIOR_HALF_Z;
  // Each lane's inner end where she can stand: one of the roundel's planters
  // stands on the middle lane's 3 m mark, solid to 0.7 m — over her step, as
  // it always was — so an end comes doorward until her body clears them all.
  const ring = planterRing(f.index);
  const innerZ = (x: number): number => {
    let z = z0 - 3;
    while (ring.some((p) => Math.hypot(p.x - x, p.z - z) < PLANTER_RADIUS + PLAYER_RADIUS + 0.05)) z += 0.1;
    return z;
  };
  doorways.push({
    name: "the mall's front door, onto its porch",
    lanes: [-2, 0, 2].map((x) => ({ from: [floorX(f, x), floorZ(f, innerZ(x))] as const, to: [floorX(f, x), floorZ(f, z0 + 2.4)] as const })),
    over: BASE,
    twoWay: true,
    shut: { x: floorX(f, 0), y: BASE, z: floorZ(f, z0), hx: 4, hz: 0.15 },
  });
}
// Each floor's lift alcove: its doors are opened for the walks through them.
const liftAlcoves = (park.world.building as unknown as { liftAlcoves: { setOpen(open01: number): void }[] }).liftAlcoves;
const liftDoorsOpen = (floorIndex: number, open: boolean): void => {
  const alcove = liftAlcoves[floorIndex];
  if (!alcove) throw new Error(`no lift alcove on floor ${floorIndex}`);
  alcove.setOpen(open ? 1 : 0);
  physics.step();
};
for (const f of CASTLE_FLOORS) {
  doorways.push({
    liftOn: f.index,
    name: `the lift's door on ${f.name}, into the car`,
    lanes: [-0.45, 0, 0.45].map((dz) => ({
      from: [floorX(f, layout.LIFT_WALL_X + 3), floorZ(f, layout.LIFT_DOOR_Z + dz)] as const,
      to: [floorX(f, layout.LIFT_CAR_X), floorZ(f, layout.LIFT_DOOR_Z + dz)] as const,
    })),
    over: BASE,
    twoWay: true,
    shut: { x: floorX(f, layout.LIFT_WALL_X), y: BASE, z: floorZ(f, layout.LIFT_DOOR_Z), hx: 0.15, hz: 2 },
  });
}
{
  // The facade's door, in the plumb plan the trigger band is published in.
  const band = castleEntranceBand();
  doorways.push({
    name: "the facade's front door, up the steps into its band",
    lanes: [-1, 0, 1].map((dx) => ({
      from: [band.centreX + dx, band.centreZ + 7] as const,
      to: [band.centreX + dx, band.centreZ] as const,
    })),
    over: band.y + 2,
    twoWay: false,
    shut: { x: band.centreX, y: band.y - 1, z: band.centreZ + 1.1, hx: 4, hz: 0.15 },
  });
}

function walkLane(lane: Doorway['lanes'][number], over: number, back: boolean): string | null {
  const [from, to] = back ? [lane.to, lane.from] : [lane.from, lane.to];
  if (!standAt(from[0], from[1], over)) return `no floor at (${from[0].toFixed(2)}, ${from[1].toFixed(2)})`;
  const seconds = Math.hypot(to[0] - from[0], to[1] - from[1]) / WALK + 1.5;
  if (!walkTo(to[0], to[1], seconds)) {
    return `stopped at (${body.feet.x.toFixed(2)}, ${body.feet.y.toFixed(2)}, ${body.feet.z.toFixed(2)}), ${Math.hypot(to[0] - body.feet.x, to[1] - body.feet.z).toFixed(2)} m short`;
  }
  return null;
}

say('1. doorways');
for (const door of doorways) {
  let passed = 0;
  let walks = 0;
  if (door.liftOn !== undefined) liftDoorsOpen(door.liftOn, true);
  for (const lane of door.lanes) {
    for (const back of door.twoWay ? [false, true] : [false]) {
      walks += 1;
      const problem = walkLane(lane, door.over, back);
      if (problem) fail(`${door.name}, lane ${back ? 'back' : 'in'}: ${problem}`);
      else passed += 1;
    }
  }
  // Control: the same lanes with the opening shut must all stop.
  const shut = blocker(door.shut.x, door.shut.y, door.shut.z, door.shut.hx, door.shut.hz);
  let stopped = 0;
  for (const lane of door.lanes) if (walkLane(lane, door.over, false)) stopped += 1;
  physics.remove(shut);
  physics.stepWorld();
  if (stopped !== door.lanes.length) fail(`CONTROL: ${door.name} shut by a blocker still let ${door.lanes.length - stopped} of ${door.lanes.length} lanes through — the walk cannot see a shut door`);
  // A lift's own doors, shut as they stand whenever she can walk up to them: every lane must stop.
  let doorsStopped = 0;
  if (door.liftOn !== undefined) {
    liftDoorsOpen(door.liftOn, false);
    for (const lane of door.lanes) if (walkLane(lane, door.over, false)) doorsStopped += 1;
    if (doorsStopped !== door.lanes.length) fail(`${door.name}: with the lift's doors shut, ${door.lanes.length - doorsStopped} of ${door.lanes.length} lanes still got into the car`);
  }
  say(`  ${door.name}: ${passed} of ${walks} walks through${door.liftOn !== undefined ? ' with its doors open' : ''}; control (shut): ${stopped} of ${door.lanes.length} stopped${door.liftOn !== undefined ? `; its doors shut: ${doorsStopped} of ${door.lanes.length} stopped` : ''}`);
}

// ------------------------------------------------------------ 2. the flood

const PITCH = 0.35;
type Cells = Map<string, number>;
const key = (ix: number, iz: number): string => `${ix},${iz}`;

/** Every cell of `floor` she can walk to from the lift's stand spot, each entered by a real move. */
function flood(floor: (typeof CASTLE_FLOORS)[number]): Cells {
  const minX = layout.LIFT_SHAFT.minX - 0.5;
  const maxX = INTERIOR_HALF_X + 1;
  const minZ = -INTERIOR_HALF_Z - 1;
  const maxZ = INTERIOR_HALF_Z + 4;
  const inside = (ix: number, iz: number): boolean => {
    const x = ix * PITCH;
    const z = iz * PITCH;
    return x >= minX && x <= maxX && z >= minZ && z <= maxZ;
  };
  const seedX = Math.round(layout.LIFT_STAND_X / PITCH);
  const seedZ = Math.round(layout.LIFT_DOOR_Z / PITCH);
  const cells: Cells = new Map();
  if (!standAt(floorX(floor, seedX * PITCH), floorZ(floor, seedZ * PITCH), BASE)) return cells;
  cells.set(key(seedX, seedZ), body.feet.y);
  const queue: [number, number][] = [[seedX, seedZ]];
  while (queue.length > 0) {
    const [cx, cz] = queue.pop()!;
    const y = cells.get(key(cx, cz))!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (cells.has(key(nx, nz)) || !inside(nx, nz)) continue;
      body.place(floorX(floor, cx * PITCH), y, floorZ(floor, cz * PITCH));
      const tx = floorX(floor, nx * PITCH);
      const tz = floorZ(floor, nz * PITCH);
      let ok: boolean;
      for (let frame = 0; frame < 4; frame += 1) {
        const ddx = tx - body.feet.x;
        const ddz = tz - body.feet.z;
        const d = Math.hypot(ddx, ddz);
        if (d < 0.03) break;
        const speed = Math.min(WALK, d / DT);
        body.velocity.set((ddx / d) * speed, 0, (ddz / d) * speed);
        body.move(DT);
      }
      // Got there, and there is a floor under her within a drop she could
      // take (off the roof's edge there is none: that is the sky).
      const landed = floorUnder(tx, tz, body.feet.y, 0.5, 3);
      ok = Math.hypot(tx - body.feet.x, tz - body.feet.z) < 0.05 && Number.isFinite(landed);
      if (!ok) continue;
      cells.set(key(nx, nz), landed);
      queue.push([nx, nz]);
    }
  }
  return cells;
}

function reaches(cells: Cells, x: number, z: number, radius: number): boolean {
  const span = Math.ceil(radius / PITCH);
  const cx = Math.round(x / PITCH);
  const cz = Math.round(z / PITCH);
  for (let ix = cx - span; ix <= cx + span; ix += 1) {
    for (let iz = cz - span; iz <= cz + span; iz += 1) {
      if (Math.hypot(ix * PITCH - x, iz * PITCH - z) > radius) continue;
      if (cells.has(key(ix, iz))) return true;
    }
  }
  return false;
}

say('\n2. every floor flooded from the lift');
for (const floor of CASTLE_FLOORS) {
  const started = performance.now();
  const cells = flood(floor);
  const ms = performance.now() - started;
  if (cells.size < 10) {
    fail(`${floor.name}: the flood could not leave the lift (${cells.size} cells)`);
    continue;
  }
  // Control one: it can say no. A point just outside the east wall (the
  // battlement, on the roof) is inside the flood's bounds and must stay unreached.
  if (reaches(cells, INTERIOR_HALF_X + 0.7, 0, 0.2)) fail(`${floor.name}: CONTROL — the flood reached outside the east wall; it leaks`);

  const wanted: { what: string; x: number; z: number; radius: number }[] = [];
  for (const k of keepOutsFor(floor.index)) wanted.push({ what: `keep-out at (${k.x.toFixed(1)}, ${k.z.toFixed(1)}) r ${k.radius.toFixed(1)}`, ...k });
  // The car, behind its shut doors: shut away from the flood.
  if (reaches(cells, layout.LIFT_CAR_X, layout.LIFT_DOOR_Z, 0.4)) fail(`${floor.name}: the flood walked into the lift car through its shut doors`);
  if (floor === CASTLE_MALL) wanted.push({ what: 'the porch', x: 0, z: INTERIOR_HALF_Z + 2.4, radius: 0.4 });
  if (floor === CASTLE_ROOF) wanted.push({ what: "the foot of the slide's steps", x: stepsWalk(ROOF_SLIDE_STEPS)[0]!.x, z: stepsWalk(ROOF_SLIDE_STEPS)[0]!.z, radius: 0.6 });
  if (floor === CASTLE_HALL) {
    for (const seat of greatHallSeats(floor.index)) {
      if (!seat.free) continue;
      // Where she stands to sit down there (`greatHallFreePlaces`).
      wanted.push({ what: `the free seat at (${seat.x.toFixed(1)}, ${seat.z.toFixed(1)}), stood at (${seat.standX.toFixed(1)}, ${seat.standZ.toFixed(1)})`, x: seat.standX, z: seat.standZ, radius: 0.5 });
    }
  }
  let met = 0;
  for (const w of wanted) {
    if (reaches(cells, w.x, w.z, w.radius)) met += 1;
    else fail(`${floor.name}: ${w.what} is not reachable from the lift`);
  }

  // Control two: it can say no for a solid's sake. A ring of boxes round the
  // reached cell farthest from the lift must make that cell unreachable.
  let far: [number, number] | null = null;
  let farD = -1;
  for (const k of cells.keys()) {
    const [ix, iz] = k.split(',').map(Number) as [number, number];
    const d = Math.hypot(ix * PITCH - layout.LIFT_STAND_X, iz * PITCH - layout.LIFT_DOOR_Z);
    if (d > farD) {
      farD = d;
      far = [ix * PITCH, iz * PITCH];
    }
  }
  const ring: ReturnType<typeof physics.addStatic>[] = [];
  if (far) {
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      const desc = R.ColliderDesc.cuboid(0.45, 2, 0.12)
        .setTranslation(floorX(floor, far[0] + Math.cos(a) * 1.6), BASE + 2, floorZ(floor, far[1] + Math.sin(a) * 1.6))
        .setRotation({ x: 0, y: Math.sin(-a / 2 + Math.PI / 4), z: 0, w: Math.cos(-a / 2 + Math.PI / 4) });
      ring.push(physics.addStatic(desc, 'castle probe control ring'));
    }
    physics.stepWorld();
  }
  const ringed = far ? flood(floor) : cells;
  for (const c of ring) physics.remove(c);
  physics.stepWorld();
  const ringWorked = far !== null && !reaches(ringed, far[0], far[1], 0.2);
  if (!ringWorked) fail(`${floor.name}: CONTROL — a ring of solids round (${far?.[0].toFixed(1)}, ${far?.[1].toFixed(1)}) did not make it unreachable; the flood is not consulting the world`);
  say(`  ${floor.name}: ${cells.size} cells reached in ${(ms / 1000).toFixed(1)} s; ${met} of ${wanted.length} places she must reach, reached; controls: outside unreached, ringed spot ${ringWorked ? 'unreached' : 'STILL REACHED'}`);
}

// ----------------------------------------------- 3. the march, floors kept

const FLOOR_KINDS = new Set([
  'ground',
  'castle floor',
  'castle plaza',
  'castle porch',
  'castle lift car floor',
  'castle courtyard floor',
  'castle roof deck',
  'castle entrance steps',
  'castle plinth',
  'ball pit floor',
]);
interface Walked {
  through: number;
  stopped: number;
  onto: number;
  noFloor: number;
  noFloorAtAll: number;
  /** Every start with a floor had her overlapping something already. */
  noClearStart: number;
  walks: number;
  /** Walked under a banded solid without her body ever entering its band. */
  under: number;
  /** Per kind: stopped / onto / through / under / never started (no floor or no clear start). */
  byKind: Map<string, [number, number, number, number, number]>;
  /** What she was up against at the end of each stopped walk, by its `what`. */
  stoppedBy: Map<string, number>;
}

/** Is her capsule clear of everything with its feet at (x, y, z)? (`marches.mts`'s test.) */
function clearAt(x: number, y: number, z: number): boolean {
  body.place(x, y + 0.02, z);
  let blocked = false;
  physics.world.intersectionsWithShape(
    body.collider.translation(),
    body.collider.rotation(),
    body.collider.shape,
    () => {
      blocked = true;
      return false;
    },
    R.QueryFilterFlags.EXCLUDE_SENSORS,
    undefined,
    body.collider,
  );
  return !blocked;
}

const LIST = process.argv.includes('--list');

/**
 * **A castle solid, measured off the physics world** (#891): its collider's
 * own bounds in the world — the old engine's `reach`, `topAt` and `baseAt`
 * were figures a registration carried, and a registered figure is exactly
 * what could disagree with the drawing. A hull or a mesh is built in world
 * coordinates with its collider at the origin, so its place is its vertices'
 * (`translation()` alone puts every one at (0, 0, 0)).
 */
interface Piece {
  readonly collider: Collider;
  readonly what: string;
  readonly box: Box3;
  readonly centre: Vector3;
  /** Half the longer plan side: how far from its middle a walk starts. */
  readonly reach: number;
}

function boundsOf(c: Collider): Box3 {
  const at = c.translation();
  const r = c.rotation();
  const turn = new Quaternion(r.x, r.y, r.z, r.w);
  const origin = new Vector3(at.x, at.y, at.z);
  const box = new Box3();
  const vertices = (c.shape as { vertices?: Float32Array }).vertices;
  if (vertices && vertices.length >= 3) {
    for (let i = 0; i < vertices.length; i += 3) box.expandByPoint(new Vector3(vertices[i], vertices[i + 1], vertices[i + 2]).applyQuaternion(turn).add(origin));
    return box;
  }
  const half = (c.shape as { halfExtents?: { x: number; y: number; z: number } }).halfExtents;
  if (half) {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) box.expandByPoint(new Vector3(sx * half.x, sy * half.y, sz * half.z).applyQuaternion(turn).add(origin));
    return box;
  }
  const radius = (c.shape as { radius?: number }).radius ?? 0;
  const halfHeight = (c.shape as { halfHeight?: number }).halfHeight ?? radius;
  return box.set(new Vector3(origin.x - radius, origin.y - halfHeight, origin.z - radius), new Vector3(origin.x + radius, origin.y + halfHeight, origin.z + radius));
}

/**
 * Solids she is meant to walk **in** — through the middle, by design, so a walk
 * at the middle going through them is the thing working: the entrance arch and
 * the doorway's frame are passages; the roof pavilion is open-sided, with a
 * floor to stand on; the trampoline's rim is the kerb she steps over onto the pad;
 * the toilets' two walls are one solid with the room between them.
 */
const PASSAGES = new Set(['castle entrance arch', 'door frame', 'roof pavilion', 'trampoline rim', 'toilet wall']);
/** A piece longer than this in plan is a wall or a roof, walked by the castle's other checks (benches, towers, hall, doorways), not "a thing in the way". */
const COMPACT = 12;

/** Every static castle solid a walk at its middle can be asked of, off the physics world; and what was left out, and why. */
function castlePieces(): { pieces: Piece[]; skipped: Map<string, number> } {
  const pieces: Piece[] = [];
  const skipped = new Map<string, number>();
  const skip = (why: string): void => void skipped.set(why, (skipped.get(why) ?? 0) + 1);
  physics.world.forEachCollider((c) => {
    const info = physics.infoOf(c);
    if (!info || info.owner !== 'castle') return;
    if (FLOOR_KINDS.has(info.what)) return;
    if (info.what === 'slide leg') return skip("the slide's legs (the park's)");
    if (info.what.includes('(not drawn)')) return skip('undrawn solids');
    if (physics.moverOf(c)) return skip('movers (the lift doors, the trampoline pad)');
    if (PASSAGES.has(info.what)) return skip('passages (the entrance arch)');
    const box = boundsOf(c);
    const size = box.getSize(new Vector3());
    if (Math.max(size.x, size.z) > COMPACT) return skip(`over ${COMPACT} m long in plan (walls, roofs)`);
    if (size.y < 0.2) return skip('under 0.2 m tall');  // flat-ok: a solid's own bounding-box height, not a column's
    pieces.push({ collider: c, what: info.what, box, centre: box.getCenter(new Vector3()), reach: Math.max(size.x, size.z) / 2 });
  });
  return { pieces, skipped };
}

/**
 * For `--list`: one line per walk that went through, with where the nearest
 * drawn solid actually is at her middle — the question that separates "not
 * made yet" from "drawn somewhere else than the old footprint said".
 */
function listThrough(s: Piece, sx: number, sz: number, floor: number): void {
  const mid = { x: body.feet.x, y: body.feet.y + KID_HEIGHT / 2, z: body.feet.z };
  const near = physics.world.projectPoint(mid, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  const nearest = near
    // flat-ok: a 3-D distance to the nearest solid, not a height
    ? `nearest drawn solid at her middle: ${physics.infoOf(near.collider)?.what ?? '(unlabelled)'}, ${Math.hypot(near.point.x - mid.x, near.point.y - mid.y, near.point.z - mid.z).toFixed(2)} m off at (${near.point.x.toFixed(2)}, ${near.point.y.toFixed(2)}, ${near.point.z.toFixed(2)})`
    : 'no drawn solid anywhere';
  const under = physics.world.castRay(new R.Ray({ x: body.feet.x, y: body.feet.y + 0.3, z: body.feet.z }, { x: 0, y: -1, z: 0 }), 1, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  const standing = under ? `standing on ${physics.infoOf(under.collider)?.what ?? '(unlabelled)'}` : 'standing on nothing';
  say(
    `    through: ${standing}; ${s.what} c (${s.centre.x.toFixed(2)}, ${s.centre.z.toFixed(2)}) r ${s.reach.toFixed(2)} top ${s.box.max.y.toFixed(2)} base ${s.box.min.y.toFixed(2)}; ` +  // flat-ok: printing a box's own bounds, not measuring a height
      `from (${sx.toFixed(2)}, ${floor.toFixed(2)}, ${sz.toFixed(2)}) to feet (${body.feet.x.toFixed(2)}, ${body.feet.y.toFixed(2)}, ${body.feet.z.toFixed(2)}); ${nearest}`,
  );
}

/** What her capsule meets a short way on along (dx, dz), by its `what`. */
function blockedBy(dx: number, dz: number): string {
  const d = Math.hypot(dx, dz) || 1;
  const hit = physics.world.castShape(
    body.collider.translation(),
    body.collider.rotation(),
    { x: dx / d, y: 0, z: dz / d },
    body.collider.shape,
    0,
    0.3,
    true,
    R.QueryFilterFlags.EXCLUDE_SENSORS,
    undefined,
    body.collider,
  );
  if (!hit) return '(nothing ahead: stood still or slid)';
  const info = physics.infoOf(hit.collider);
  return info ? `${info.owner}: ${info.what}` : '(unlabelled)';
}

/**
 * How far over the floor she is stood to start a walk. `marches.mts` stands
 * her 2 cm over it, which on the facade's roof — a deck that leans with the
 * castle, about 11° off level under her — puts the low side of her capsule in
 * the deck, and the start is thrown away as "no clear start": 390 of the roof
 * deck's 474 walks. 15 cm clears the lean; she drops onto the deck in a frame.
 */
const START_LIFT = 0.15;

/**
 * **Bearings a piece is walked at.** A round thing like a turret hides a gap
 * from a few bearings: `check:benches` proved its turret walk green with the
 * turrets' solids dropped at 16 bearings, and a 32-bearing walk reached 0.02 m
 * of a turret's middle. So every piece is walked on 32.
 */
const BEARINGS = 32;

/**
 * **Is this point inside that solid's own volume?** A convex hull or a box
 * answers itself (`containsPoint`); a mesh has no inside to ask, so a ray up
 * from the point is counted against that mesh alone — odd is inside. The
 * solid's bounds are no answer: a leaning tower's box reaches 0.3 m past its
 * stone at the base (the old "through" of 92 walks at the towers was exactly
 * that).
 */
function insideSolid(c: Collider, x: number, y: number, z: number): boolean {
  if ((c.shape as { type: number }).type !== R.ShapeType.TriMesh) return c.containsPoint({ x, y, z });
  let hits = 0;
  physics.world.intersectionsWithRay(
    new R.Ray({ x, y, z }, { x: 0, y: 1, z: 0 }),
    400,
    false,
    () => {
      hits += 1;
      return true;
    },
    R.QueryFilterFlags.EXCLUDE_SENSORS,
    undefined,
    undefined,
    undefined,
    (other) => other === c,
  );
  return hits % 2 === 1;
}

/** What a walk that left the floor it started on, and fell, was "up against". */
/** Walks that stopped with nothing in front of them — for the report, when there are any. */
const NOTHING: string[] = [];
const FELL = "nothing: walked off the edge of its floor and fell";

/** The march's walk (`marches.mts`), at every static castle solid the physics world holds. */
function march(list = false): Walked {
  const out: Walked = { through: 0, stopped: 0, onto: 0, under: 0, noFloor: 0, noFloorAtAll: 0, noClearStart: 0, walks: 0, byKind: new Map(), stoppedBy: new Map() };
  const { pieces } = castlePieces();
  for (const s of pieces) {
    const cx = s.centre.x;
    const cz = s.centre.z;
    const base = s.box.min.y;  // flat-ok: a piece's own bounds: the walk is judged against the solid's volume (insideSolid), the bounds only place her start and say onto/under
    const top = s.box.max.y;  // flat-ok: a piece's own bounds: the walk is judged against the solid's volume (insideSolid), the bounds only place her start and say onto/under
    /** How far inside the piece's plan bounds her middle is (negative outside). */
    const planDepth = (x: number, z: number): number => Math.min(s.box.max.x - x, x - s.box.min.x, s.box.max.z - z, z - s.box.min.z);
    for (let b = 0; b < BEARINGS; b += 1) {
      const a = (b / BEARINGS) * Math.PI * 2 + 0.1;
      out.walks += 1;
      let walked = false;
      let anyFloorFarDown = false;
      let blockedStart = false;
      for (const off of [s.reach + 1.6, s.reach + 2.6, s.reach + 3.6]) {
        const sx = cx + Math.sin(a) * off;
        const sz = cz + Math.cos(a) * off;
        const guess = Number.isFinite(base) ? base : top;
        const floor = floorUnder(sx, sz, guess);
        if (!Number.isFinite(floor)) {
          if (Number.isFinite(floorUnder(sx, sz, guess, 3, 120))) anyFloorFarDown = true;
          continue;
        }
        if (!clearAt(sx, floor + START_LIFT, sz)) {
          blockedStart = true;
          continue;
        }
        body.place(sx, floor + START_LIFT + 0.02, sz);
        let outcome: 'stopped' | 'onto' | 'through' | 'under' = 'stopped';
        // Twice the time a free walk needs (she is slower up a kerb or round a corner: 32 control
        // walks ran out of time 0.5–0.8 m short of a bench's middle with nothing in their way), and
        // given up on once she has not moved for half a second — a walk that is stopped is stopped.
        let idle = 0;
        for (let t = 0; t < (2 * (off + s.reach + 2)) / WALK && idle < 30; t += DT) {
          const dx = cx - body.feet.x;
          const dz = cz - body.feet.z;
          const d = Math.hypot(dx, dz) || 1;
          const [fromX, fromZ] = [body.feet.x, body.feet.z];
          body.velocity.set((dx / d) * WALK, 0, (dz / d) * WALK);
          body.move(DT);
          physics.step();
          idle = Math.hypot(body.feet.x - fromX, body.feet.z - fromZ) < 0.003 ? idle + 1 : 0;
          // Well into the piece's bounds — or, for one too thin to be 0.25 m
          // into anywhere (a throne's back, a shop's counter, a log pile seen
          // end on), at its very middle. Without the second, a thin solid can
          // never come out "through", and its "stopped" means nothing: the
          // control found 19 such walks reaching the middle of nothing.
          const depth = planDepth(body.feet.x, body.feet.z);
          if (depth < -0.1) continue;
          const atMiddle = depth > 0 && Math.hypot(body.feet.x - cx, body.feet.z - cz) < 0.2;
          // Her body against the piece's own height: over its top is on it, under
          // its underside (a solid over her head) is under it.
          // Standing on the piece itself — its own solid under her feet — is on it, whatever its
          // bounds say: a leaning coping's box stands 0.1–0.2 m over the stone at its middle.
          const beneath = physics.world.castRay(new R.Ray({ x: body.feet.x, y: body.feet.y + 0.3, z: body.feet.z }, { x: 0, y: -1, z: 0 }), 0.5, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
          if (beneath?.collider === s.collider) outcome = 'onto';
          else if (depth > 0.25 || atMiddle) {
            if (body.feet.y >= top - 0.1) outcome = 'onto';
            else if (body.feet.y + KID_HEIGHT <= base + 0.05 && base - floor >= 0.3) outcome = 'under';
          }
          // Through: some part of her axis — her ankles, her middle or her crown —
          // is in the solid's own volume.
          if (outcome !== 'onto' && outcome !== 'under') {
            // At the very middle of a piece with her body in its band is in it, whatever shape it is
            // (and the only answer for a mesh switched off by the control, which no ray sees).
            if (atMiddle && body.feet.y < top - 0.1 && body.feet.y + KID_HEIGHT > base + 0.05) outcome = 'through';
            for (const up of outcome === 'through' ? [] : [0.02, 0.15, KID_HEIGHT / 2, KID_HEIGHT - 0.15]) {
              if (insideSolid(s.collider, body.feet.x, body.feet.y + up, body.feet.z)) {
                outcome = 'through';
                break;
              }
            }
          }
          if (outcome === 'through') {
            if (list) listThrough(s, sx, sz, floor);
            break;
          }
        }
        out[outcome] += 1;
        const tally = out.byKind.get(s.what) ?? [0, 0, 0, 0, 0];
        tally[outcome === 'stopped' ? 0 : outcome === 'onto' ? 1 : outcome === 'through' ? 2 : 3] += 1;
        out.byKind.set(s.what, tally);
        if (outcome === 'stopped') {
          // Walked off the edge of the floor she started on (a roof with its
          // battlements out) and fell: stopped by nothing, and said so.
          const by = floor - body.feet.y > 0.8 ? FELL : blockedBy(cx - body.feet.x, cz - body.feet.z);
          if (by.startsWith('(nothing ahead') && NOTHING.length < 10) {
            NOTHING.push(`standing on ${physics.infoOf(physics.world.castRay(new R.Ray({ x: body.feet.x, y: body.feet.y + 0.3, z: body.feet.z }, { x: 0, y: -1, z: 0 }), 1, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider)?.collider as Collider)?.what ?? 'nothing'}: ${s.what} c (${cx.toFixed(1)}, ${cz.toFixed(1)}) from (${sx.toFixed(2)}, ${floor.toFixed(2)}, ${sz.toFixed(2)}) to feet (${body.feet.x.toFixed(2)}, ${body.feet.y.toFixed(2)}, ${body.feet.z.toFixed(2)}), ${Math.hypot(cx - body.feet.x, cz - body.feet.z).toFixed(2)} m short of its middle`);
          }
          out.stoppedBy.set(by, (out.stoppedBy.get(by) ?? 0) + 1);
        }
        walked = true;
        break;
      }
      if (!walked) {
        const tally = out.byKind.get(s.what) ?? [0, 0, 0, 0, 0];
        tally[4] += 1;
        out.byKind.set(s.what, tally);
        if (blockedStart) out.noClearStart += 1;
        else if (anyFloorFarDown) out.noFloor += 1;
        else out.noFloorAtAll += 1;
      }
    }
  }
  return out;
}

say('\n3. the march at the castle, and its control with the floors kept');
const covered = castlePieces();
// Said on every run, on stderr, so a measure that has stopped covering something says so (CLAUDE.md).
process.stderr.write(
  `  3. covers ${covered.pieces.length} castle solid(s) in ${new Set(covered.pieces.map((p) => p.what)).size} kind(s), ${BEARINGS} bearings each; ` +
    `NOT covered: ${[...covered.skipped].map(([why, n]) => `${n} ${why}`).join('; ')}\n`,
);
if (covered.pieces.length < 50) fail(`ASSERTS NOTHING: only ${covered.pieces.length} castle solids to walk at`);
const real = march(LIST);
say(
  `  real: ${real.walks} walks — stopped ${real.stopped}, onto ${real.onto}, through ${real.through}, under a band ${real.under}; ` +
    `no floor within the march's 14 m look ${real.noFloor + real.noFloorAtAll}: ${real.noFloor} with a floor further down (a solid taller than the look), ` +
    `${real.noFloorAtAll} with nothing drawn below at all (the sky round the roof garden); no clear start ${real.noClearStart}`,
);
say(`  by kind (stopped / onto / through / under / never started): ${[...real.byKind].sort((a, b) => a[0].localeCompare(b[0])).map(([k, [st, on, th, un, ns]]) => `${k || '(no kind)'} ${st}/${on}/${th}/${un}/${ns}`).join('; ')}`);
// A walk at a castle solid's middle never ends in it. (The old engine's 36 "through" were
// footprint artefacts: a registered figure the drawing did not match. Asked of the solid's own
// volume — `insideSolid` — there are none, and one would be a hole.)
if (real.through > 0) fail(`${real.through} walk(s) at a castle solid's middle ended inside it — run with --list for where`);
const turnedOff: ReturnType<typeof physics.addStatic>[] = [];
physics.world.forEachCollider((c) => {
  const info = physics.infoOf(c);
  if (info && info.owner === 'castle' && !FLOOR_KINDS.has(info.what)) {
    c.setEnabled(false);
    turnedOff.push(c);
  }
});
physics.stepWorld();
NOTHING.length = 0; // what follows is the control's alone
const control = march();
for (const c of turnedOff) c.setEnabled(true);
physics.stepWorld();
const floored = control.through + control.stopped + control.onto + control.under;
// With the solids gone, a walk may still stop — at the edge of a floor it was
// kept for (the mall's sunken plaza, a deck's rim, the porch's step). What it
// must never do is stop at nothing, or at anything else: that is a walk that
// cannot see a missing solid, which is what this control is for. (It caught
// one: before `atMiddle`, 19 walks reached the middle of a thin footprint and
// came out "stopped".)
let unexplained = 0;
for (const [by, n] of control.stoppedBy) {
  const what = by.startsWith('castle: ') ? by.slice('castle: '.length) : '';
  if (by !== FELL && !FLOOR_KINDS.has(what)) unexplained += n;
}
if (unexplained > 0 || control.through === 0) {
  fail(`CONTROL: with every castle solid but its floors turned off, ${unexplained} of ${floored} walks with a floor stopped at something that is not a kept floor (through ${control.through})`);
}
say(
  `  control (${turnedOff.length} castle solids off, floors kept): ${floored} walks with a floor — through ${control.through}, ` +
    `under a band ${control.under}, onto ${control.onto}, stopped ${control.stopped} (${control.stopped - unexplained} at the edge of a kept floor, ${unexplained} at anything else)`,
);
if (NOTHING.length > 0) say(`    stopped with nothing ahead, e.g.:\n      ${NOTHING.join('\n      ')}`);
if (control.stopped > 0) say(`    what the stopped ones were up against: ${[...control.stoppedBy].sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w} ×${n}`).join('; ')}`);

say(failures === 0 ? '\ncastle: all clear' : `\ncastle: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);

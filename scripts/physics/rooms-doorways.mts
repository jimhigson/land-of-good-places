/**
 * **Can she still get in, get out, and get to everything she is invited to?**
 * The doorway and stand-spot probe for the reptile house, the library and the
 * arcade (#891 step 2, the rooms slice), walked with the Rapier character
 * body alone — the old engine plays no part.
 *
 * For each building:
 *
 * - **The front door**: she is stood on the doormat (and half a metre either
 *   side of it) and walked at the door's entry band; it passes if her path
 *   crosses the band (`bandCrossed`, the trigger the game itself asks).
 * - **The room**: a flood from the arrival spot, every cell half a metre on,
 *   each step walked by the body (so a kerb she can step, a doorway she fits
 *   through and a seat she can step onto all count, and a wall or a gap too
 *   narrow for her does not). Every band she crossed on the way is reached:
 *   the exit, and the library's den doorway. The way out is where she
 *   leaves (the game takes her back to the park as she crosses it), so the
 *   flood counts it crossed and goes no further that way: past it, round the
 *   outside of the library's own space, it once walked into the den from
 *   behind. The den doorway is walked once with the secret shelf
 *   shut, when the doorway and the baby dragon behind it must **not** be
 *   reached (the leaf is a solid turning on its hinge, #891 step 5), and once
 *   with it open, when they must.
 * - **Every stand spot**: each interact zone's `standX/standZ` (an exhibit's
 *   viewing spot, a hidden baby's, the stall, a story cushion, the claw
 *   machine, a book…): from the nearest cells the flood reached she is walked
 *   at it, and the closest she got is the answer. Within `NEAR` metres passes.
 *
 * `--control` builds, before anything is walked, a closed box round every
 * stand spot and a block filling every band (invisible `addStatic` cuboids,
 * 4 m tall) — so **every** line must then fail. Run it first: a flood that
 * reports a walled-in spot reachable is measuring something else.
 *
 * `--only=reptile|library|arcade` to run one building (`library` is both
 * the shelf's states). `--trace-to=x,z` prints the flood's path to the cell
 * it reached nearest that point: how it got somewhere it should not have.
 */
import '../headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { PLAYER_RADIUS, LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z, LIBRARY_FLOOR_Y } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { upFor } from '../../src/world/up.ts';
import { bandCrossed, type PortalBand } from '../../src/world/tapSpacing.ts';
import type { InteractZone } from '../../src/world/interact.ts';
import { REPTILE_ARRIVAL_X, REPTILE_ARRIVAL_Z, REPTILE_HOUSE_FLOOR_Y, REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z } from '../../src/world/reptileHouse/layout.ts';
import { LIBRARY_ARRIVAL } from '../../src/world/library/layout.ts';
import { PENGUIN_ARRIVAL, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z } from '../../src/world/penguinHouse/dimensions.ts';
import { PLANETARIUM_ARRIVAL, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_X, PLANETARIUM_ORIGIN_Z } from '../../src/world/planetarium/layout.ts';
import { ARCADE_ARRIVAL, ARCADE_FLOOR_Y, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z } from '../../src/world/arcade/layout.ts';

const CONTROL = process.argv.includes('--control');
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1];
const TRACE_TO = process.argv.find((a) => a.startsWith('--trace-to='))?.split('=')[1]?.split(',').map(Number) as [number, number] | undefined;
const DT = 1 / 60;
const WALK = 7.4;
/** The flood's cell, metres. */
const CELL = 0.5;
/** How close to a stand spot counts as at it, metres. */
const NEAR = 0.3;
/** How far from the arrival the flood may spread, metres (each room is well inside). */
const SPREAD = 40;
/** A flood this big has got out of the room; it stops and says so. */
const MAX_CELLS = 20000;

const park = quietly(() => buildHeadlessPark());
const w = park.world;
const physics = w.physics;
physics.flush();
const R = physics.R;
const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'prober');
const up = new Vector3();

interface Building {
  readonly name: string;
  readonly doormat: { readonly x: number; readonly z: number };
  readonly bands: readonly PortalBand[];
  readonly arrival: { readonly x: number; readonly y: number; readonly z: number };
  readonly zones: readonly InteractZone[];
  /** Made so before it is walked (the secret shelf shut, or open), with the world stepped so what moves is posed. */
  readonly before?: () => void;
  /** Bands (by `what`) and zones (by `id`) that must **not** be reached: shut away. */
  readonly sealed?: { readonly bands: readonly string[]; readonly zones: readonly string[] };
}

/** Every zone a building offers inside, read with its `inside` flag set the way the game sets it. */
function zonesInside(building: { interactZones(): InteractZone[] }, extra: readonly InteractZone[] = []): InteractZone[] {
  const open = building as unknown as { inside: boolean };
  const was = open.inside;
  open.inside = true;
  const zones = building.interactZones();
  open.inside = was;
  return [...zones, ...extra];
}

const libraryRoom = (w.library as unknown as { room: { dragonZone: InteractZone; secretShelf: { openInstantly(): void; closeInstantly(): void } } | null }).room;
const denBand = w.library.doorBands().find((band) => band.what === "the secret den's doorway");
if (!libraryRoom || !denBand) throw new Error('no library room or den doorway to walk');
const arcadeRoom = (w.arcade as unknown as { room: { keebZone: InteractZone } | null }).room;
const buildings: Building[] = [
  {
    name: 'reptile',
    doormat: w.reptileHouse.doormat,
    bands: w.reptileHouse.doorBands(),
    arrival: { x: REPTILE_HOUSE_ORIGIN_X + REPTILE_ARRIVAL_X, y: REPTILE_HOUSE_FLOOR_Y, z: REPTILE_HOUSE_ORIGIN_Z + REPTILE_ARRIVAL_Z },
    zones: zonesInside(w.reptileHouse),
  },
  {
    name: 'library, the secret shelf shut',
    doormat: w.library.doormat,
    bands: w.library.doorBands(),
    arrival: { x: LIBRARY_ORIGIN_X + LIBRARY_ARRIVAL.x, y: LIBRARY_FLOOR_Y, z: LIBRARY_ORIGIN_Z + LIBRARY_ARRIVAL.z },
    // The baby dragon's zone is offered only once the secret shelf is open; asked for anyway.
    zones: zonesInside(w.library, [libraryRoom.dragonZone]),
    before: () => {
      libraryRoom.secretShelf.closeInstantly();
      physics.step();
    },
    sealed: { bands: [denBand.what], zones: [libraryRoom.dragonZone.id] },
  },
  {
    name: 'library, the secret shelf open',
    doormat: w.library.doormat,
    bands: w.library.doorBands(),
    arrival: { x: LIBRARY_ORIGIN_X + LIBRARY_ARRIVAL.x, y: LIBRARY_FLOOR_Y, z: LIBRARY_ORIGIN_Z + LIBRARY_ARRIVAL.z },
    zones: zonesInside(w.library, [libraryRoom.dragonZone]),
    before: () => {
      libraryRoom.secretShelf.openInstantly();
      physics.step();
    },
  },
  {
    name: 'arcade',
    doormat: w.arcade.doormat,
    bands: w.arcade.doorBands(),
    arrival: { x: ARCADE_ORIGIN_X + ARCADE_ARRIVAL.x, y: ARCADE_FLOOR_Y, z: ARCADE_ORIGIN_Z + ARCADE_ARRIVAL.z },
    zones: zonesInside(w.arcade, arcadeRoom ? [arcadeRoom.keebZone] : []),
  },
  {
    name: 'planetarium',
    doormat: w.planetarium.doormat,
    bands: w.planetarium.doorBands(),
    arrival: { x: PLANETARIUM_ORIGIN_X + PLANETARIUM_ARRIVAL.x, y: PLANETARIUM_FLOOR_Y, z: PLANETARIUM_ORIGIN_Z + PLANETARIUM_ARRIVAL.z },
    zones: zonesInside(w.planetarium, []),
  },
  {
    name: 'penguin house',
    doormat: w.penguinHouse.doormat,
    bands: w.penguinHouse.doorBands(),
    arrival: { x: PENGUIN_ORIGIN_X + PENGUIN_ARRIVAL.x, y: PENGUIN_FLOOR_Y, z: PENGUIN_ORIGIN_Z + PENGUIN_ARRIVAL.z },
    zones: zonesInside(w.penguinHouse, []),
  },
].filter((b) => !ONLY || b.name.startsWith(ONLY));

/** The floor under `(x, z)` in the physics world, looked for from `from` down ten metres; `from` with none. */
const groundAt = (x: number, z: number, from: number): number => physics.groundBelow(x, from, z, 10)?.y ?? from;

// The control: a closed box round every stand spot, a block filling every band.
if (CONTROL) {
  const block = (x: number, y: number, z: number, hx: number, hz: number, yaw: number): void => {
    const q = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    physics.addStatic(R.ColliderDesc.cuboid(hx, 2, hz).setTranslation(x, y + 2, z).setRotation(q), 'control block');
  };
  for (const b of buildings) {
    for (const zone of b.zones) {
      // The floor under the spot (a room's floor, the park's ground).
      const y = groundAt(zone.standX, zone.standZ, zone.y + 1);
      const half = 0.8;
      block(zone.standX + half, y, zone.standZ, 0.05, half + 0.05, 0);
      block(zone.standX - half, y, zone.standZ, 0.05, half + 0.05, 0);
      block(zone.standX, y, zone.standZ + half, half + 0.05, 0.05, 0);
      block(zone.standX, y, zone.standZ - half, half + 0.05, 0.05, 0);
    }
    for (const band of b.bands) block(band.centreX, groundAt(band.centreX, band.centreZ, band.y + 1) - 0.5, band.centreZ, band.halfAcross + 0.1, band.halfAlong + 0.1, band.yaw);
  }
  physics.flush();
}
physics.stepWorld();


function floorAt(x: number, z: number, guess: number): number {
  upFor(x, guess, z, up);
  const from = { x: x + up.x * 3, y: guess + up.y * 3, z: z + up.z * 3 };
  const hit = physics.world.castRay(new R.Ray(from, { x: -up.x, y: -up.y, z: -up.z }), 8, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  return hit ? from.y - up.y * hit.timeOfImpact : Number.NaN;
}

/** Walks her from where she stands towards (x, z) for up to `seconds`; calls `each` with every frame's step. Returns the closest she came. */
function walkTo(x: number, z: number, seconds: number, each?: (fromX: number, fromZ: number) => void): number {
  let closest = Math.hypot(x - body.feet.x, z - body.feet.z);
  for (let t = 0; t < seconds; t += DT) {
    const dx = x - body.feet.x;
    const dz = z - body.feet.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.04) break;
    const speed = Math.min(WALK, d / DT);
    body.velocity.set((dx / d) * speed, 0, (dz / d) * speed);
    const fromX = body.feet.x;
    const fromZ = body.feet.z;
    body.move(DT);
    each?.(fromX, fromZ);
    closest = Math.min(closest, Math.hypot(x - body.feet.x, z - body.feet.z));
  }
  // Settle: stop and let her land.
  body.velocity.set(0, 0, 0);
  for (let i = 0; i < 6; i += 1) body.move(DT);
  return closest;
}

let failures = 0;
const line = (ok: boolean, text: string): void => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`);
};

for (const b of buildings) {
  console.log(`\n${b.name}`);
  b.before?.();
  const [entry, ...inside] = b.bands;
  // Every building's bands are its front door, its way out, then any other ways through.
  const wayOut = inside[0];
  // The front door, from the doormat and half a metre either side of it.
  if (entry) {
    const toX = entry.centreX - b.doormat.x;
    const toZ = entry.centreZ - b.doormat.z;
    const length = Math.hypot(toX, toZ) || 1;
    const results: string[] = [];
    let crossedAll = true;
    for (const side of [0, -0.5, 0.5]) {
      const sx = b.doormat.x + (-toZ / length) * side;
      const sz = b.doormat.z + (toX / length) * side;
      // From the floor there (the park's ground on the planet, the
      // forecourt's lawn), as the game puts her on the doormat.
      const floor = floorAt(sx, sz, entry.y);
      if (!Number.isFinite(floor)) {
        results.push(`${side}: no floor`);
        crossedAll = false;
        continue;
      }
      body.place(sx, floor + 0.02, sz);
      let crossed = false;
      walkTo(entry.centreX + (-toZ / length) * side, entry.centreZ + (toX / length) * side, 4, (fx, fz) => {
        if (bandCrossed(entry, fx, fz, body.feet.x, body.feet.z)) crossed = true;
      });
      results.push(`${side >= 0 ? '+' : ''}${side}: ${crossed ? 'crossed' : `not crossed, stopped ${Math.hypot(entry.centreX - body.feet.x, entry.centreZ - body.feet.z).toFixed(2)} m from its middle`}`);
      crossedAll &&= crossed;
    }
    line(crossedAll, `${entry.what}, walked from the doormat (${b.doormat.x.toFixed(1)}, ${b.doormat.z.toFixed(1)}): ${results.join('; ')}`);
  }

  // The room: a flood from the arrival.
  type Node = { x: number; y: number; z: number };
  const key = (x: number, y: number, z: number): string => `${Math.round(x / CELL)},${Math.round(z / CELL)},${Math.round(y / 0.4)}`;
  const startFloor = floorAt(b.arrival.x, b.arrival.z, b.arrival.y + 1);
  if (!Number.isFinite(startFloor)) {
    line(false, `no physics floor under the arrival (${b.arrival.x.toFixed(2)}, ${b.arrival.z.toFixed(2)}): the room cannot be flooded`);
    continue;
  }
  body.place(b.arrival.x, startFloor + 0.02, b.arrival.z);
  walkTo(b.arrival.x, b.arrival.z, 0.1);
  const start: Node = { x: body.feet.x, y: body.feet.y, z: body.feet.z };
  const seen = new Map<string, Node>([[key(start.x, start.y, start.z), start]]);
  const cameFrom = new Map<Node, Node>();
  const queue: Node[] = [start];
  const crossedBands = new Set<PortalBand>();
  const started = performance.now();
  while (queue.length > 0 && seen.size < MAX_CELLS) {
    const node = queue.shift()!;
    const cx = Math.round(node.x / CELL) * CELL;
    const cz = Math.round(node.z / CELL) * CELL;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const tx = cx + dx * CELL;
      const tz = cz + dz * CELL;
      if (Math.hypot(tx - b.arrival.x, tz - b.arrival.z) > SPREAD) continue;
      body.place(node.x, node.y, node.z);
      let left = false;
      walkTo(tx, tz, 0.4, (fx, fz) => {
        for (const band of inside) {
          if (!bandCrossed(band, fx, fz, body.feet.x, body.feet.z)) continue;
          crossedBands.add(band);
          if (band === wayOut) left = true;
        }
      });
      if (left) continue;
      if (!body.grounded || Math.hypot(tx - body.feet.x, tz - body.feet.z) > 0.15) continue;
      // flat-ok: the rooms are indoor spaces: flat, up is +Y
      if (Math.abs(body.feet.y - b.arrival.y) > 6) continue;
      const k = key(body.feet.x, body.feet.y, body.feet.z);
      if (seen.has(k)) continue;
      const reached: Node = { x: body.feet.x, y: body.feet.y, z: body.feet.z };
      seen.set(k, reached);
      cameFrom.set(reached, node);
      queue.push(reached);
    }
  }
  if (seen.size >= MAX_CELLS) line(false, `the flood passed ${MAX_CELLS} cells: it has got out of the room`);
  if (TRACE_TO) {
    let nearest: Node | null = null;
    for (const n of seen.values()) if (!nearest || Math.hypot(n.x - TRACE_TO[0], n.z - TRACE_TO[1]) < Math.hypot(nearest.x - TRACE_TO[0], nearest.z - TRACE_TO[1])) nearest = n;
    const path: string[] = [];
    for (let n: Node | undefined = nearest ?? undefined; n; n = cameFrom.get(n)) path.push(`(${n.x.toFixed(2)}, ${n.y.toFixed(2)}, ${n.z.toFixed(2)})`);
    console.log(`  the flood's path to (${TRACE_TO.join(', ')}), from the arrival: ${path.reverse().join(' → ')}`);
  }
  console.log(`  (flood: ${seen.size} cells reached from the arrival in ${((performance.now() - started) / 1000).toFixed(1)} s)`);
  for (const band of inside) {
    const sealed = b.sealed?.bands.includes(band.what) ?? false;
    const crossed = crossedBands.has(band);
    line(crossed !== sealed, `${band.what}: ${crossed ? 'crossed' : 'never crossed'} by the flood${sealed ? ' (shut away: must not be)' : ''}`);
  }

  // Every stand spot.
  const nodes = [...seen.values()];
  for (const zone of b.zones) {
    const nearest = nodes
      .map((n) => ({ n, d: Math.hypot(n.x - zone.standX, n.z - zone.standZ) }))
      .sort((p, q) => p.d - q.d)
      .slice(0, 4);
    let best = nearest[0]?.d ?? Infinity;
    for (const { n } of nearest) {
      if (best < 0.05) break;
      body.place(n.x, n.y, n.z);
      best = Math.min(best, walkTo(zone.standX, zone.standZ, 1.5));
    }
    const radius = zone.standRadius ?? 3;
    const sealed = b.sealed?.zones.includes(zone.id) ?? false;
    line((best <= NEAR) !== sealed, `${zone.id} (${zone.label}) stand (${zone.standX.toFixed(2)}, ${zone.standZ.toFixed(2)}): closest ${best.toFixed(2)} m${best > NEAR ? `, ${best <= radius ? 'inside' : 'outside'} its ${radius} m stand radius` : ''}${sealed ? ' (shut away: must not be reached)' : ''}`);
  }
}

console.log(`\n${CONTROL ? 'CONTROL (every stand spot boxed in, every band blocked): ' : ''}${failures} failing`);
process.exitCode = CONTROL ? (failures > 0 ? 0 : 1) : failures > 0 ? 1 : 0;

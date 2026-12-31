/**
 * **Does every room still hold her in, now that nothing but its solids do?**
 * The play-bound probe for #891: the rooms used to be held by a play bound,
 * a circle (or the castle roof's plan) the old engine clamped her centre to,
 * whatever was drawn. The physics world has no such clamp — what holds her is
 * what is solid — so this walks and jumps her everywhere she can get to in
 * each room and asks whether she ever got out of that old bound.
 *
 * For each space (the Reptile House, the library, the arcade, every hotel
 * room and every castle floor):
 *
 * - **A flood** from a standing spot near the space's middle, every cell half
 *   a metre on, each step walked by her own body (`CharacterBody`, the
 *   world's queries, as `rooms-doorways.mts` walks), and wherever a walk is
 *   stopped short (a wall, a kerb, a ledge) a **jump** that way too, at 60
 *   frames a second, landing wherever it lands: so a kerb she can step, a
 *   ledge she can jump onto and a wall she can jump up are all counted. Open
 *   floor is not jumped from — a jump there lands on floor the walks reach. Crossing any building's door band ends that branch, because the
 *   game takes her through the door there.
 * - **The leash**: at every frame of every walk and jump, her middle must be
 *   inside the space's old play bound (`playBoundsAt` at the start: the edge
 *   the old engine held her to), and her feet no more than `FALL` under the
 *   floor she started on — a room is a plate floating in its own far-off
 *   space, so walking off its edge is falling out of the room.
 *
 * `--control` takes out every solid of the space's walls (any solid whose
 * name has 'wall' in it, within the space's bound) before flooding, so every
 * space must then fail: a flood that cannot see her walk out of a room with
 * no walls is measuring something else. Run it first.
 *
 * `--only=<prefix>` floods the spaces whose name starts so (`reptile`,
 * `library`, `arcade`, `hotel`, `castle`). Coverage — cells, walks, jumps,
 * the closest she came to each edge — is printed for every space.
 *
 * ```
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/physics/rooms-leash.mts [--control] [--only=…]
 * ```
 */
import '../headless-canvas.mjs';
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { JUMP_SPEED, LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z, LIBRARY_FLOOR_Y, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { bandCrossed, type PortalBand } from '../../src/world/tapSpacing.ts';
import { playBoundsAt } from '../../src/world/spaceBounds.ts';
import { spaceAt } from '../../src/world/spaces.ts';
import { REPTILE_ARRIVAL_X, REPTILE_ARRIVAL_Z, REPTILE_HOUSE_FLOOR_Y, REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z } from '../../src/world/reptileHouse/layout.ts';
import { LIBRARY_ARRIVAL } from '../../src/world/library/layout.ts';
import { PENGUIN_ARRIVAL, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z } from '../../src/world/penguinHouse/dimensions.ts';
import { PLANETARIUM_ARRIVAL, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_X, PLANETARIUM_ORIGIN_Z } from '../../src/world/planetarium/layout.ts';
import { ARCADE_ARRIVAL, ARCADE_FLOOR_Y, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z } from '../../src/world/arcade/layout.ts';
import { ROOMS, hotelDoorBands } from '../../src/world/hotel/layout.ts';
import { CASTLE_FLOORS } from '../../src/world/building/floors.ts';

const CONTROL = process.argv.includes('--control');
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1];
/** A walk's frame, and a jump's: a jump is where the frame rate matters. */
const WALK_DT = 1 / 30;
const JUMP_DT = 1 / 60;
const WALK = 7.4;
/** The flood's cell, metres. */
const CELL = 0.5;
/** A flood this big has got out of the room; it stops and says so. */
const MAX_CELLS = 25000;
/** Feet this far under the floor she started on: she has fallen off the room's plate. */
const FALL = 1.5;

const park = quietly(() => buildHeadlessPark());
const w = park.world;
const physics = w.physics;
physics.flush();
const R = physics.R;
const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'leash');

/** Every door band of every building: crossing one, the game takes her through that door. */
const bands: PortalBand[] = [
  ...w.reptileHouse.doorBands(),
  ...w.library.doorBands(),
  ...w.arcade.doorBands(),
  ...w.planetarium.doorBands(),
  ...w.penguinHouse.doorBands(),
  ...w.building.doorBands(),
  ...ROOMS.flatMap((room) => hotelDoorBands(room)),
];

interface Space {
  readonly name: string;
  /** Where to look for a floor to start on, and the floor's height there. */
  readonly start: { readonly x: number; readonly y: number; readonly z: number };
  /** Made so before it is flooded, with the world stepped so what moves is posed. */
  readonly before?: () => void;
}

const libraryRoom = (w.library as unknown as { room: { secretShelf: { openInstantly(): void } } | null }).room;
const spaces: Space[] = [
  { name: 'reptile house', start: { x: REPTILE_HOUSE_ORIGIN_X + REPTILE_ARRIVAL_X, y: REPTILE_HOUSE_FLOOR_Y, z: REPTILE_HOUSE_ORIGIN_Z + REPTILE_ARRIVAL_Z } },
  {
    name: 'library, the secret shelf open',
    start: { x: LIBRARY_ORIGIN_X + LIBRARY_ARRIVAL.x, y: LIBRARY_FLOOR_Y, z: LIBRARY_ORIGIN_Z + LIBRARY_ARRIVAL.z },
    before: () => {
      libraryRoom?.secretShelf.openInstantly();
      physics.step();
    },
  },
  { name: 'arcade', start: { x: ARCADE_ORIGIN_X + ARCADE_ARRIVAL.x, y: ARCADE_FLOOR_Y, z: ARCADE_ORIGIN_Z + ARCADE_ARRIVAL.z } },
  { name: 'planetarium', start: { x: PLANETARIUM_ORIGIN_X + PLANETARIUM_ARRIVAL.x, y: PLANETARIUM_FLOOR_Y, z: PLANETARIUM_ORIGIN_Z + PLANETARIUM_ARRIVAL.z } },
  { name: 'penguin house', start: { x: PENGUIN_ORIGIN_X + PENGUIN_ARRIVAL.x, y: PENGUIN_FLOOR_Y, z: PENGUIN_ORIGIN_Z + PENGUIN_ARRIVAL.z } },
  ...ROOMS.map((room) => ({ name: `hotel ${room.space}`, start: { x: room.originX, y: 0, z: room.originZ } })),
  ...CASTLE_FLOORS.map((floor) => ({ name: `castle ${floor.name}`, start: { x: floor.originX, y: 0, z: floor.originZ } })),
].filter((s) => !ONLY || s.name.startsWith(ONLY));

/** The floor under (x, z), looked for from 1.5 m over `y` down 4 m; NaN with none. */
function floorAt(x: number, z: number, y: number): number {
  const hit = physics.world.castRay(new R.Ray({ x, y: y + 1.5, z }, { x: 0, y: -1, z: 0 }), 4, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  return hit ? y + 1.5 - hit.timeOfImpact : Number.NaN;
}

/** A spot near `start` she stands clear on: the nearest, out to 12 m. */
function standingStart(start: Space['start']): { x: number; y: number; z: number } | null {
  for (let r = 0; r <= 12; r += 0.5) {
    const n = Math.max(1, Math.round((2 * Math.PI * r) / 0.5));
    for (let i = 0; i < n; i += 1) {
      const x = start.x + Math.sin((i / n) * 2 * Math.PI) * r;
      const z = start.z + Math.cos((i / n) * 2 * Math.PI) * r;
      const y = floorAt(x, z, start.y);
      if (!Number.isFinite(y) || Math.abs(y - start.y) > 0.5) continue;
      if (physics.standsClear({ radius: PLAYER_RADIUS, height: KID_HEIGHT }, x, y + 0.1, z, { people: false, exclude: body.collider })) return { x, y, z };
    }
  }
  return null;
}

let failures = 0;
const line = (ok: boolean, text: string): void => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`);
};

for (const space of spaces) {
  console.log(`\n${space.name}`);
  space.before?.();
  const at = standingStart(space.start);
  if (!at) {
    line(false, `no clear floor within 12 m of (${space.start.x.toFixed(1)}, ${space.start.z.toFixed(1)}): nothing to flood`);
    continue;
  }
  const id = spaceAt(at.x, at.z);
  const bound = playBoundsAt(at.x, at.z);
  const floorY = at.y;
  let removed = 0;
  const putBack: { what: string; collider: RAPIER_NS.Collider }[] = [];
  if (CONTROL) {
    physics.world.forEachCollider((c) => {
      const info = physics.infoOf(c);
      if (!info || !/wall/.test(info.what) || !c.isEnabled()) return;
      const t = c.translation();
      if (bound.distanceToEdge(t.x, t.z) < -40) return;
      c.setEnabled(false);
      putBack.push({ what: info.what, collider: c });
      removed += 1;
    });
    physics.stepWorld();
    console.log(`  CONTROL: ${removed} wall solid(s) taken out`);
  }

  type Node = { x: number; y: number; z: number; on?: string };
  const key = (x: number, y: number, z: number): string => `${Math.round(x / CELL)},${Math.round(z / CELL)},${Math.round(y / 0.4)}`;
  let worstEdge = Infinity;
  let worstAt = '';
  let escaped: string | null = null;
  let walks = 0;
  let jumps = 0;
  /** Moves her from where she is towards (x, z) for `seconds`, jumping first if `jump`; false once she has left the space, true otherwise. */
  const go = (x: number, z: number, seconds: number, jump: boolean): 'left' | 'door' | 'ok' => {
    const DT = jump ? JUMP_DT : WALK_DT;
    if (jump) body.vUp = JUMP_SPEED;
    let airborne = false;
    for (let t = 0; t < seconds; t += DT) {
      const dx = x - body.feet.x;
      const dz = z - body.feet.z;
      const d = Math.hypot(dx, dz);
      const speed = d < 0.04 ? 0 : Math.min(WALK, d / DT);
      body.velocity.set(d < 0.04 ? 0 : (dx / d) * speed, 0, d < 0.04 ? 0 : (dz / d) * speed);
      const fromX = body.feet.x;
      const fromZ = body.feet.z;
      body.move(DT);
      if (!body.grounded) airborne = true;
      for (const band of bands) if (bandCrossed(band, fromX, fromZ, body.feet.x, body.feet.z)) return 'door';
      const edge = bound.distanceToEdge(body.feet.x, body.feet.z);
      if (edge < worstEdge) {
        worstEdge = edge;
        // flat-ok: the rooms are indoor plates, flat, up is +Y
        worstAt = `(${body.feet.x.toFixed(2)}, ${(body.feet.y - floorY).toFixed(2)} up, ${body.feet.z.toFixed(2)})`;
      }
      // flat-ok: the rooms are indoor plates, flat, up is +Y
      const fell = body.feet.y < floorY - FALL;
      if (edge < 0 || fell) {
        // flat-ok: the rooms are indoor plates, flat, up is +Y
        escaped ??= `${fell ? `fell ${(floorY - body.feet.y).toFixed(2)} m under the floor` : `got ${(-edge).toFixed(2)} m past the old bound`} at (${body.feet.x.toFixed(2)}, ${body.feet.z.toFixed(2)}), ${jump ? 'jumping' : 'walking'} from (${fromX.toFixed(2)}, ${fromZ.toFixed(2)})`;
        return 'left';
      }
      if (!jump && d < 0.04) break;
      if (jump && airborne && body.grounded) break; // landed
    }
    return 'ok';
  };

  body.place(at.x, at.y + 0.02, at.z);
  go(at.x, at.z, 0.2, false);
  const start: Node = { x: body.feet.x, y: body.feet.y, z: body.feet.z };
  const seen = new Map<string, Node>([[key(start.x, start.y, start.z), start]]);
  const queue: Node[] = [start];
  const started = performance.now();
  while (queue.length > 0 && seen.size < MAX_CELLS && !escaped) {
    const node = queue.shift()!;
    const cx = Math.round(node.x / CELL) * CELL;
    const cz = Math.round(node.z / CELL) * CELL;
    const settleAndAdd = (): void => {
      // Stop and let her land.
      body.velocity.set(0, 0, 0);
      for (let i = 0; i < 30 && !body.grounded; i += 1) body.move(WALK_DT);
      if (!body.grounded || body.feet.y < floorY - FALL) return; // flat-ok: an indoor plate
      const k = key(body.feet.x, body.feet.y, body.feet.z);
      if (seen.has(k)) return;
      const on = body.ground ? physics.infoOf(body.ground)?.what : undefined;
      const reached: Node = on === undefined ? { x: body.feet.x, y: body.feet.y, z: body.feet.z } : { x: body.feet.x, y: body.feet.y, z: body.feet.z, on };
      seen.set(k, reached);
      queue.push(reached);
    };
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const tx = cx + dx * CELL;
      const tz = cz + dz * CELL;
      body.place(node.x, node.y, node.z);
      walks += 1;
      const walked = go(tx, tz, 0.4, false);
      if (escaped) break;
      if (walked !== 'ok') continue;
      // flat-ok: an indoor plate, up is +Y
      const clear = Math.hypot(tx - body.feet.x, tz - body.feet.z) <= 0.15 && Math.abs(body.feet.y - node.y) < 0.2;
      settleAndAdd();
      if (clear) continue;
      // Stopped short, or stepped up or down: jump at it.
      body.place(node.x, node.y, node.z);
      jumps += 1;
      const jumped = go(cx + dx * CELL * 3, cz + dz * CELL * 3, 1.2, true);
      if (escaped) break;
      if (jumped === 'ok') settleAndAdd();
    }
  }
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  const nodes = [...seen.values()];
  const highest = Math.max(...nodes.map((n) => n.y - floorY)); // flat-ok: the rooms are indoor plates, flat, up is +Y
  // What she stood on highest, by name: the tops a jump got her onto.
  const tops = new Map<string, number>();
  for (const n of nodes) if (n.on && n.y - floorY > 0.7) tops.set(n.on, Math.max(tops.get(n.on) ?? 0, n.y - floorY)); // flat-ok: an indoor plate
  if (tops.size > 0) console.log(`  stood over 0.7 m up on: ${[...tops].sort((a, b) => b[1] - a[1]).map(([what, h]) => `${what} ${h.toFixed(2)} m`).join('; ')}`);
  console.log(
    `  (${id}: ${seen.size} cells from (${start.x.toFixed(1)}, ${start.z.toFixed(1)}), ${walks} walks and ${jumps} jumps in ${seconds} s; ` +
      `highest stood ${highest.toFixed(2)} m over the floor; closest to the old bound ${worstEdge.toFixed(2)} m at ${worstAt})`,
  );
  if (seen.size >= MAX_CELLS) line(false, `the flood passed ${MAX_CELLS} cells: it has got out of the room`);
  line(!escaped, escaped ? `she left the room: ${escaped}` : `never left the old bound (${bound.maxRadius.toFixed(1)} m) nor fell off the floor`);

  for (const { collider } of putBack) collider.setEnabled(true);
  if (putBack.length > 0) physics.stepWorld();
}

console.log(`\n${failures === 0 ? 'every room held her' : `${failures} failing`}${CONTROL ? ' (CONTROL: every room must fail)' : ''}`);
process.exit(CONTROL ? (failures === spaces.length ? 0 : 1) : failures === 0 ? 0 : 1);

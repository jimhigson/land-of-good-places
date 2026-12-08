// The canvas shim every model-building check uses. First import, so it is in
// place before any art module paints a texture at load.
import '../../scripts/headless-canvas.mjs';
import { describe, expect, it } from 'vitest';
import { Group } from 'three';
import { Physics } from '../../src/physics/Physics';
import { CharacterBody } from '../../src/physics/CharacterBody';
import { bandCrossed } from '../../src/world/tapSpacing';
import { MAX_FRAME_DELTA, PLAYER_LONGEST_STEP, PLAYER_RADIUS } from '../../src/core/constants';
import { KID_HEIGHT } from '../../src/art/models/kidHeight';
import { furnishArcadeRoom, type ArcadeRoomContent } from '../../src/world/arcade/room';
import { CLAW_MACHINE_HALF_X, CLAW_MACHINE_HALF_Z } from '../../src/world/arcade/clawMachineDimensions';
import { arcadeExitBand } from '../../src/world/arcade/shell';
import { ARCADE_CABINET_SLOTS, ARCADE_ROOM_HALF_X, ARCADE_ROOM_HALF_Z } from '../../src/world/arcade/dimensions';
import {
  ARCADE_ARRIVAL,
  ARCADE_CABINET_HALF_X,
  ARCADE_CLAW_MACHINE,
  ARCADE_CLAW_STAND,
  ARCADE_CLAW_YAW,
  ARCADE_CABINET_HALF_Z,
  ARCADE_FLOOR_Y,
  ARCADE_ORIGIN_X,
  ARCADE_ORIGIN_Z,
  arcadeStandSpots,
  slotYaw,
} from '../../src/world/arcade/layout';

/**
 * **The arcade's room is solid where it is drawn, and every spot she is
 * invited to stand on is one she can walk to — and from** (#791).
 *
 * The room is seed-independent (its own space at its own origin), so it is
 * built here on its own, in a physics world of its own, and walked by her
 * body (`CharacterBody`, the game's own):
 *
 * 1. **Reachability, by a flood fill her body walks.** Cells {@link CELL}
 *    apart; a cell joins the flood when her body, stood on a flooded
 *    neighbour and walked one cell, actually arrives. Every spot in
 *    `arcadeStandSpots` (the one owner of where she must be able to stand)
 *    must be flooded, and from the arrival she must be able to walk out
 *    through the exit band.
 * 2. **The control on the instrument first** (CLAUDE.md: two agents once got
 *    clean, wrong answers from a flood measuring the wrong thing): the same
 *    flood, with a wall laid right across the room between the arrival and
 *    Keeb-Kerb's cabinet, must *not* reach the cabinet's stand — and a
 *    cabinet's own middle must never be flooded.
 * 3. **Every cabinet is solid from every side**: her body marched at each
 *    from sixteen bearings, at 5 cm a frame and at {@link PLAYER_LONGEST_STEP},
 *    never has its middle inside the cabinet's footprint.
 * 4. **The claw machine (#825) likewise**: its middle and its footprint are
 *    never flooded — and, the control, they *are* once its solid is taken
 *    away, so the flood can see it — it is solid from sixteen bearings at both
 *    strides, and from its stand spot she can walk back to the arrival.
 */

const CELL = 0.2;
const DT = 1 / 60;

interface Room {
  readonly physics: Physics;
  readonly content: ArcadeRoomContent;
  readonly body: CharacterBody;
}

function buildFurnished(): Room {
  const physics = new Physics();
  const roomRoot = new Group();
  // Where `Arcade` stands the room: its own origin, far from everything.
  roomRoot.position.set(ARCADE_ORIGIN_X, ARCADE_FLOOR_Y, ARCADE_ORIGIN_Z);
  const content = furnishArcadeRoom({ roomRoot, physics });
  roomRoot.updateMatrixWorld(true);
  physics.flush();
  const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her');
  return { physics, content, body };
}

/** Stands her at room-local `(x, z)`, on the floor. */
function stand(room: Room, x: number, z: number): void {
  room.body.place(ARCADE_ORIGIN_X + x, ARCADE_FLOOR_Y + 0.06, ARCADE_ORIGIN_Z + z);
}

/** One frame of her walking by `(dx, dz)` metres over `dt`, the world stepped after it as `Game.tick` steps it. */
function walk(room: Room, dx: number, dz: number, dt: number): void {
  room.body.velocity.set(dx / dt, 0, dz / dt);
  room.body.move(dt);
  room.physics.step(dt);
}

/** The flooded cells (room-local, keyed "i,j") her body can walk to from `from`. */
function flood(room: Room, from: { readonly x: number; readonly z: number }): Set<string> {
  const reached = new Set<string>();
  // The room to its walls' centre lines, and a hand's breadth out of the
  // doorway: a flood that leaves by the door must not walk round the outside.
  const halfI = Math.ceil(ARCADE_ROOM_HALF_X / CELL);
  const minJ = -Math.ceil(ARCADE_ROOM_HALF_Z / CELL);
  const maxJ = Math.ceil((ARCADE_ROOM_HALF_Z + 0.3) / CELL);
  const key = (i: number, j: number): string => `${i},${j}`;
  const start = [Math.round(from.x / CELL), Math.round(from.z / CELL)] as const;
  const queue: (readonly [number, number])[] = [start];
  reached.add(key(start[0], start[1]));
  while (queue.length > 0) {
    const [i, j] = queue.pop()!;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di;
      const nj = j + dj;
      if (Math.abs(ni) > halfI || nj < minJ || nj > maxJ) continue;
      const k = key(ni, nj);
      if (reached.has(k)) continue;
      stand(room, i * CELL, j * CELL);
      walk(room, di * CELL, dj * CELL, DT);
      const feet = room.body.feet;
      const arrived =
        Math.hypot(feet.x - (ARCADE_ORIGIN_X + ni * CELL), feet.z - (ARCADE_ORIGIN_Z + nj * CELL)) < 0.02 &&
        Math.abs(feet.y - ARCADE_FLOOR_Y) < 0.1;
      if (!arrived) continue;
      reached.add(k);
      queue.push([ni, nj]);
    }
  }
  return reached;
}

function flooded(reached: Set<string>, x: number, z: number): boolean {
  return reached.has(`${Math.round(x / CELL)},${Math.round(z / CELL)}`);
}

/**
 * Marches her at room-local `(x, z)` from 2.5 m on sixteen bearings at both
 * strides; `depth` is how deep a room-local point is inside the thing. A
 * bearing whose start is not on the room's floor (behind a wall, out over the
 * void) is not walked.
 */
function march(room: Room, x: number, z: number, near: number, depth: (x: number, z: number) => number): { fouls: string[]; stopped: number; walked: number } {
  const fouls: string[] = [];
  let stopped = 0;
  let walked = 0;
  for (const stride of [0.05, PLAYER_LONGEST_STEP]) {
    for (let b = 0; b < 16; b += 1) {
      const bearing = (b / 16) * Math.PI * 2;
      const sx = x + Math.sin(bearing) * 2.5;
      const sz = z + Math.cos(bearing) * 2.5;
      const floor = room.physics.floorBelow(room.body.shape, ARCADE_ORIGIN_X + sx, ARCADE_FLOOR_Y + 0.3, ARCADE_ORIGIN_Z + sz, 0.5, { exclude: room.body.collider });
      if (!floor) continue;
      walked += 1;
      stand(room, sx, sz);
      let deepest = 0;
      let nearest = Infinity;
      for (let step = 0; step * stride < 4; step += 1) {
        walk(room, -Math.sin(bearing) * stride, -Math.cos(bearing) * stride, MAX_FRAME_DELTA);
        const px = room.body.feet.x - ARCADE_ORIGIN_X;
        const pz = room.body.feet.z - ARCADE_ORIGIN_Z;
        deepest = Math.max(deepest, depth(px, pz));
        nearest = Math.min(nearest, Math.hypot(px - x, pz - z));
      }
      if (deepest > 1e-3) fouls.push(`from ${((bearing * 180) / Math.PI).toFixed(0)}° at ${stride.toFixed(3)} m strides: ${deepest.toFixed(3)} m inside`);
      if (nearest < near) stopped += 1;
    }
  }
  return { fouls, stopped, walked };
}

/** How deep a room-local point is inside a cabinet's footprint (0 when outside it). */
function depthInCabinet(slot: (typeof ARCADE_CABINET_SLOTS)[number], x: number, z: number): number {
  const yaw = slotYaw(slot);
  const dx = x - slot.x;
  const dz = z - slot.z;
  // Cabinet-local: +Z out of its screen, +X to its right.
  const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  const across = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  return Math.max(0, Math.min(ARCADE_CABINET_HALF_X - Math.abs(across), ARCADE_CABINET_HALF_Z - Math.abs(along)));
}

/** How deep a room-local point is inside the claw machine's footprint (0 when outside it). */
function depthInClawMachine(x: number, z: number): number {
  const dx = x - ARCADE_CLAW_MACHINE.x;
  const dz = z - ARCADE_CLAW_MACHINE.z;
  // Machine-local: +Z out through its glass, +X to its right as she faces it.
  const along = dx * Math.sin(ARCADE_CLAW_YAW) + dz * Math.cos(ARCADE_CLAW_YAW);
  const across = dx * Math.cos(ARCADE_CLAW_YAW) - dz * Math.sin(ARCADE_CLAW_YAW);
  return Math.max(0, Math.min(CLAW_MACHINE_HALF_X - Math.abs(across), CLAW_MACHINE_HALF_Z - Math.abs(along)));
}

/** Flooded cells whose centre is inside the claw machine's footprint. */
function floodedInClawMachine(reached: Set<string>): number {
  let inside = 0;
  for (const cell of reached) {
    const [i, j] = cell.split(',').map(Number);
    if (depthInClawMachine(i! * CELL, j! * CELL) > 1e-6) inside += 1;
  }
  return inside;
}

describe("the arcade's room", () => {
  it('CONTROL: a wall laid across the room cuts the flood off from the cabinets', () => {
    const room = buildFurnished();
    // Right across the room, between the arrival (z 4.6) and the north wall's cabinets (z -6).
    room.physics.addStatic(
      room.physics.R.ColliderDesc.cuboid(ARCADE_ROOM_HALF_X, 2, 0.3).setTranslation(ARCADE_ORIGIN_X, ARCADE_FLOOR_Y + 2, ARCADE_ORIGIN_Z - 1),
      'control wall',
    );
    room.physics.stepWorld();
    const reached = flood(room, ARCADE_ARRIVAL);
    const keeb = arcadeStandSpots().find((spot) => spot.what.includes('keeb-kerb'));
    expect(keeb, 'no Keeb-Kerb stand spot in arcadeStandSpots').toBeDefined();
    expect(flooded(reached, ARCADE_ARRIVAL.x, ARCADE_ARRIVAL.z), 'the flood did not even hold its start').toBe(true);
    expect(reached.size, 'the flood never left its start cell').toBeGreaterThan(50);
    expect(flooded(reached, keeb!.x, keeb!.z), 'the flood crossed a wall laid right across the room — it is not measuring walls').toBe(false);
  });

  it('every spot she is invited to stand on is walkable from the arrival, and the way out is too', () => {
    const room = buildFurnished();
    const reached = flood(room, ARCADE_ARRIVAL);
    process.stderr.write(`  arcade room flood: ${reached.size} cells of ${CELL} m reached from the arrival\n`);
    for (const spot of arcadeStandSpots()) {
      expect(flooded(reached, spot.x, spot.z), `${spot.what} (${spot.x.toFixed(2)}, ${spot.z.toFixed(2)}) is not reachable from the arrival`).toBe(true);
    }
    for (const slot of ARCADE_CABINET_SLOTS) {
      expect(flooded(reached, slot.x, slot.z), `the flood reached the middle of cabinet ${slot.id} — it is not solid`).toBe(false);
    }
    // And out: from the arrival, straight at the exit band, she crosses it.
    const band = arcadeExitBand();
    stand(room, ARCADE_ARRIVAL.x, ARCADE_ARRIVAL.z);
    let crossed = false;
    for (let step = 0; step < 200 && !crossed; step += 1) {
      const fromX = room.body.feet.x;
      const fromZ = room.body.feet.z;
      walk(room, 0, 0.05, DT);
      crossed = bandCrossed(band, fromX, fromZ, room.body.feet.x, room.body.feet.z);
    }
    expect(crossed, 'walking from the arrival at the way out never crossed the exit band').toBe(true);
  });

  it('every cabinet is solid from every side, at a walk and at a sprint on a slow frame', () => {
    const room = buildFurnished();
    const fouls: string[] = [];
    let stopped = 0;
    let walked = 0;
    for (const slot of ARCADE_CABINET_SLOTS) {
      const run = march(room, slot.x, slot.z, 2, (x, z) => depthInCabinet(slot, x, z));
      fouls.push(...run.fouls.map((foul) => `cabinet ${slot.id} ${foul}`));
      stopped += run.stopped;
      walked += run.walked;
    }
    process.stderr.write(`  arcade cabinets: ${walked} of ${ARCADE_CABINET_SLOTS.length * 32} marches started on the floor; ${stopped} came within 2 m of a cabinet's middle\n`);
    expect(stopped, 'no march got near a cabinet — this asserts nothing').toBeGreaterThan(0);
    expect(fouls).toEqual([]);
  });

  it('CONTROL: without its solid, the flood walks right into the claw machine', () => {
    const room = buildFurnished();
    room.physics.removeSolid(room.content.clawMachine.solid);
    room.physics.stepWorld();
    const reached = flood(room, ARCADE_ARRIVAL);
    expect(flooded(reached, ARCADE_CLAW_MACHINE.x, ARCADE_CLAW_MACHINE.z), "the flood never reached the machine's middle with nothing there — it cannot see this solid").toBe(true);
    const inside = floodedInClawMachine(reached);
    const footprintCells = (4 * CLAW_MACHINE_HALF_X * CLAW_MACHINE_HALF_Z) / (CELL * CELL);
    process.stderr.write(`  claw machine CONTROL: its solid taken away, the flood reached ${inside} cells inside its footprint (${footprintCells.toFixed(0)} cells)\n`);
    expect(inside, 'too few flooded cells in the empty footprint').toBeGreaterThan(footprintCells / 2);
  });

  it('the claw machine is solid: its footprint is never flooded, and she can walk from its stand spot back to the arrival', () => {
    const room = buildFurnished();
    const reached = flood(room, ARCADE_ARRIVAL);
    expect(flooded(reached, ARCADE_CLAW_STAND.x, ARCADE_CLAW_STAND.z), 'the claw stand is not reachable from the arrival').toBe(true);
    expect(floodedInClawMachine(reached), 'flooded cells inside the claw machine').toBe(0);
    // And back out: a body that has stood at the controls is never shut in.
    const back = flood(room, ARCADE_CLAW_STAND);
    expect(flooded(back, ARCADE_ARRIVAL.x, ARCADE_ARRIVAL.z), 'from the claw stand she cannot walk back to the arrival').toBe(true);
    process.stderr.write(`  claw machine: ${back.size} cells reached from its stand spot, 0 inside its ${(2 * CLAW_MACHINE_HALF_X).toFixed(1)} x ${(2 * CLAW_MACHINE_HALF_Z).toFixed(1)} m footprint\n`);
  });

  it('the claw machine is solid from every side, at a walk and at a sprint on a slow frame', () => {
    const room = buildFurnished();
    const run = march(room, ARCADE_CLAW_MACHINE.x, ARCADE_CLAW_MACHINE.z, 1.5, depthInClawMachine);
    process.stderr.write(`  claw machine: ${run.stopped} of 32 marches came within 1.5 m of its middle, none inside it\n`);
    expect(run.stopped, 'no march got near the claw machine — this asserts nothing').toBeGreaterThan(0);
    expect(run.fouls).toEqual([]);
  });
});

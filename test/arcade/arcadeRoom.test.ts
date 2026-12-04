// The canvas shim every model-building check uses. First import, so it is in
// place before any art module paints a texture at load.
import '../../scripts/headless-canvas.mjs';
import { describe, expect, it } from 'vitest';
import { Group, Vector3 } from 'three';
import { CollisionWorld } from '../../src/world/Collision';
import { WalkSurfaces } from '../../src/world/building/surfaces';
import { circleBoundary } from '../../src/world/boundary';
import { bandCrossed } from '../../src/world/tapSpacing';
import { MAX_FRAME_DELTA, PLAYER_LONGEST_STEP, PLAYER_RADIUS } from '../../src/core/constants';
import { furnishArcadeRoom } from '../../src/world/arcade/room';
import { arcadeExitBand } from '../../src/world/arcade/shell';
import { ARCADE_CABINET_SLOTS, ARCADE_ROOM_HALF_X, ARCADE_ROOM_HALF_Z } from '../../src/world/arcade/dimensions';
import {
  ARCADE_ARRIVAL,
  ARCADE_CABINET_HALF_X,
  ARCADE_CABINET_HALF_Z,
  ARCADE_ORIGIN_X,
  ARCADE_ORIGIN_Z,
  ARCADE_PLAY_RADIUS,
  arcadeStandSpots,
  slotYaw,
} from '../../src/world/arcade/layout';

/**
 * **The arcade's room is solid where it is drawn, and every spot she is
 * invited to stand on is one she can walk to — and from** (#791).
 *
 * The room is seed-independent (its own space at its own origin), so it is
 * measured here on its own, through the real `CollisionWorld`:
 *
 * 1. **Reachability, by a flood fill a player-sized body walks.** Cells 10 cm
 *    apart; a cell joins the flood when a {@link PLAYER_RADIUS} body moved
 *    from a flooded neighbour by `resolveMovement` actually arrives. Every
 *    spot in `arcadeStandSpots` (the one owner of where she must be able to
 *    stand) must be flooded, and from the arrival she must be able to walk
 *    out through the exit band.
 * 2. **The control on the instrument first** (CLAUDE.md: two agents once got
 *    clean, wrong answers from a flood measuring the wrong thing): the same
 *    flood, with a wall laid right across the room between the arrival and
 *    Keeb-Kerb's cabinet, must *not* reach the cabinet's stand — and a
 *    cabinet's own middle must never be flooded.
 * 3. **Every cabinet is solid from every side**: a body marched at each from
 *    sixteen bearings, at 5 cm and at {@link PLAYER_LONGEST_STEP}, never has
 *    its centre inside the cabinet's footprint.
 */

const CELL = 0.1;

function buildRoom(): CollisionWorld {
  const collision = new CollisionWorld();
  collision.setPlayBounds(circleBoundary(ARCADE_PLAY_RADIUS, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z));
  furnishArcadeRoom({ roomRoot: new Group(), collision, surfaces: new WalkSurfaces() });
  return collision;
}

/** The flooded cells (room-local, keyed "i,j") reachable from `from` by a walking body. */
function flood(collision: CollisionWorld, from: { readonly x: number; readonly z: number }): Set<string> {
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
  const p = new Vector3();
  while (queue.length > 0) {
    const [i, j] = queue.pop()!;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di;
      const nj = j + dj;
      if (Math.abs(ni) > halfI || nj < minJ || nj > maxJ) continue;
      const k = key(ni, nj);
      if (reached.has(k)) continue;
      p.set(ARCADE_ORIGIN_X + i * CELL, 0, ARCADE_ORIGIN_Z + j * CELL);
      collision.resolveMovement(p, di * CELL, dj * CELL, PLAYER_RADIUS, 0, MAX_FRAME_DELTA);
      const arrived = Math.hypot(p.x - (ARCADE_ORIGIN_X + ni * CELL), p.z - (ARCADE_ORIGIN_Z + nj * CELL)) < 1e-3;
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

describe("the arcade's room", () => {
  it('CONTROL: a wall laid across the room cuts the flood off from the cabinets', () => {
    const collision = buildRoom();
    // Right across the room, between the arrival (z 4.6) and the north wall's cabinets (z -6).
    collision.addWall(ARCADE_ORIGIN_X - ARCADE_ROOM_HALF_X, ARCADE_ORIGIN_Z - 1, ARCADE_ORIGIN_X + ARCADE_ROOM_HALF_X, ARCADE_ORIGIN_Z - 1, 0.3);
    const reached = flood(collision, ARCADE_ARRIVAL);
    const keeb = arcadeStandSpots().find((spot) => spot.what.includes('keeb-kerb'));
    expect(keeb, 'no Keeb-Kerb stand spot in arcadeStandSpots').toBeDefined();
    expect(flooded(reached, ARCADE_ARRIVAL.x, ARCADE_ARRIVAL.z), 'the flood did not even hold its start').toBe(true);
    expect(flooded(reached, keeb!.x, keeb!.z), 'the flood crossed a wall laid right across the room — it is not measuring walls').toBe(false);
  });

  it('every spot she is invited to stand on is walkable from the arrival, and the way out is too', () => {
    const collision = buildRoom();
    const reached = flood(collision, ARCADE_ARRIVAL);
    process.stderr.write(`  arcade room flood: ${reached.size} cells of ${CELL} m reached from the arrival\n`);
    for (const spot of arcadeStandSpots()) {
      expect(flooded(reached, spot.x, spot.z), `${spot.what} (${spot.x.toFixed(2)}, ${spot.z.toFixed(2)}) is not reachable from the arrival`).toBe(true);
    }
    for (const slot of ARCADE_CABINET_SLOTS) {
      expect(flooded(reached, slot.x, slot.z), `the flood reached the middle of cabinet ${slot.id} — it is not solid`).toBe(false);
    }
    // And out: from the arrival, straight at the exit band, she crosses it.
    const band = arcadeExitBand();
    const p = new Vector3(ARCADE_ORIGIN_X + ARCADE_ARRIVAL.x, 0, ARCADE_ORIGIN_Z + ARCADE_ARRIVAL.z);
    let crossed = false;
    for (let step = 0; step < 200 && !crossed; step += 1) {
      const fromX = p.x;
      const fromZ = p.z;
      collision.resolveMovement(p, 0, 0.05, PLAYER_RADIUS, 0, MAX_FRAME_DELTA);
      crossed = bandCrossed(band, fromX, fromZ, p.x, p.z);
    }
    expect(crossed, "walking from the arrival at the way out never crossed the exit band").toBe(true);
  });

  it('every cabinet is solid from every side, at a walk and at a sprint on a slow frame', () => {
    const collision = buildRoom();
    const fouls: string[] = [];
    let stopped = 0;
    for (const slot of ARCADE_CABINET_SLOTS) {
      for (const stride of [0.05, PLAYER_LONGEST_STEP]) {
        for (let b = 0; b < 16; b += 1) {
          const bearing = (b / 16) * Math.PI * 2;
          const p = new Vector3(ARCADE_ORIGIN_X + slot.x + Math.sin(bearing) * 2.5, 0, ARCADE_ORIGIN_Z + slot.z + Math.cos(bearing) * 2.5);
          let deepest = 0;
          let nearest = Infinity;
          for (let step = 0; step * stride < 4; step += 1) {
            collision.resolveMovement(p, -Math.sin(bearing) * stride, -Math.cos(bearing) * stride, PLAYER_RADIUS, 0, MAX_FRAME_DELTA);
            const x = p.x - ARCADE_ORIGIN_X;
            const z = p.z - ARCADE_ORIGIN_Z;
            deepest = Math.max(deepest, depthInCabinet(slot, x, z));
            nearest = Math.min(nearest, Math.hypot(x - slot.x, z - slot.z));
          }
          if (deepest > 1e-3) fouls.push(`cabinet ${slot.id} from ${((bearing * 180) / Math.PI).toFixed(0)}° at ${stride.toFixed(3)} m strides: ${deepest.toFixed(3)} m inside`);
          if (nearest < 2) stopped += 1;
        }
      }
    }
    process.stderr.write(`  arcade cabinets: ${stopped} of ${ARCADE_CABINET_SLOTS.length * 32} probes came within 2 m of a cabinet's middle\n`);
    expect(stopped, 'no probe got near a cabinet — this asserts nothing').toBeGreaterThan(0);
    expect(fouls).toEqual([]);
  });
});

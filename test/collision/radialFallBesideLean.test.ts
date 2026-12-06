import { describe, expect, it } from 'vitest';
import { Matrix4, Vector3 } from 'three';
import { CollisionWorld } from '../../src/world/Collision.ts';
import type { ParkBoundary } from '../../src/world/boundary.ts';
import { GROUND_SPHERE_RADIUS, MAX_FRAME_DELTA, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import { WEDGE_DEPTH, wedgeDepth } from '../../src/world/standing.ts';
import { FLAT_UP } from '../../src/entities/movement/gravity.ts';
import { JUMP_SPEED, SimPlayer, type SimOptions } from '../../scripts/playerSim.mts';

/**
 * **A hop beside a solid that leans with the planet is never pushed by it**
 * (#832, the reason the sphere re-port was asked for).
 *
 * A box drawn leaning with the planet's up at the park's rim — 26 degrees out,
 * the lean the park's own solids will be drawn with once #832 lands — and a
 * child stood 1 cm from one of its faces, who hops straight up. Her hop goes
 * along the up (`entities/movement/gravity.ts`), so does the face; the box may
 * not push her on any frame, she may never read as wedged in it, and she may
 * never end up stood on it. Measured against the same hop with no box, so the
 * push is exactly what the box did and nothing else.
 *
 * Its controls go red where they must: the hop along world `y` (as it was) and
 * the rejected design whose sideways half lagged a frame both press her into
 * the downhill face; at the origin, where nothing leans, both are as clean as
 * the radial hop.
 */

const R = GROUND_SPHERE_RADIUS;
const DT = 1 / 60;
const GAP = 0.01;
const BOX = { halfX: 0.6, halfZ: 1.5, top: 2.5 } as const;

function boundless(): CollisionWorld {
  const world = new CollisionWorld();
  const edge: ParkBoundary = {
    contains: () => true,
    distanceToEdge: () => 1e6,
    area: Infinity,
    perimeter: Infinity,
    maxRadius: 1e6,
    extent: { minX: -1e6, maxX: 1e6, minZ: -1e6, maxZ: 1e6 },
    outline: () => [],
  };
  world.setPlayBounds(edge);
  return world;
}

interface Hop {
  /** The furthest the box ever had her from where the same hop with no box put her, in metres. */
  push: number;
  /**
   * The deepest she ever stood in anything that holds her as a frame ended —
   * where every question asked after the step (the landing, a wedge rescue,
   * a perch) finds her.
   */
  wedged: number;
  /** The highest the surface under her ever read above the one under the same hop with no box: stood on it. */
  perched: number;
  /** Frames she spent in the air: the hop happened. */
  airborne: number;
}

/**
 * The box leans with the planet's up at its own middle, a body's width from
 * `nearX`; she stands on the grass `GAP` clear of it — clear as the solver asks
 * it, through the box's horizontal section at her feet, which a lean stretches
 * by `1 / cos θ` — on side `side` (+1: its downhill side, further from the
 * origin; -1: its uphill side).
 */
function hopBeside(nearX: number, side: 1 | -1, options: Pick<SimOptions, 'up' | 'flightSideways'> = {}, dt = DT): Hop {
  const ground = (x: number, z: number) => terrainHeight(x, z);
  const nearY = terrainHeight(nearX, 0);
  const lean = Math.atan2(nearX, nearY + R);
  const normal = new Vector3(Math.cos(lean), -Math.sin(lean), 0).multiplyScalar(side);
  const middle = new Vector3(nearX, nearY, 0).addScaledVector(normal, -(BOX.halfX + PLAYER_RADIUS));
  const boxLean = Math.atan2(middle.x, middle.y + R);
  const drawing = new Matrix4().makeRotationZ(-boxLean).setPosition(middle);
  // Where her body would just touch it, standing on the grass: bisected on the
  // solver's own answer, then GAP back out.
  const alone = boundless();
  alone.addDrawn(drawing, { shape: 'box', ...BOX });
  const inside = (x: number): boolean => {
    const feet = terrainHeight(x, 0);
    return alone.deepestSolidOverlap(new Vector3(x, feet, 0), PLAYER_RADIUS, 0, undefined, KID_HEIGHT, feet) > 0;
  };
  let near = middle.x;
  let far = middle.x + side * 3;
  expect(inside(near) && !inside(far)).toBe(true);
  for (let i = 0; i < 60; i += 1) {
    const mid = (near + far) / 2;
    if (inside(mid)) near = mid;
    else far = mid;
  }
  const atX = far + side * GAP;
  const withBox = boundless();
  const players = [withBox, boundless()].map((collision) => {
    const player = new SimPlayer(collision, { ground, ...options });
    player.placeOnGround(atX, 0);
    return player;
  });
  const [inIt, free] = players as [SimPlayer, SimPlayer];
  // Added once she stands on the grass: leaning over her, its top overhangs
  // her column, and `placeOnGround` asks from above everything.
  withBox.addDrawn(drawing, { shape: 'box', ...BOX });
  expect(wedgeDepth(withBox, inIt.position, inIt.groundHeight)).toBe(0);
  for (const player of players) {
    player.verticalVelocity = JUMP_SPEED;
    player.airborne = true;
  }
  const hop: Hop = { push: 0, wedged: 0, perched: 0, airborne: 0 };
  for (let frame = 0; frame < 1.5 / dt; frame += 1) {
    inIt.step(dt, 0, 0, false);
    free.step(dt, 0, 0, false);
    if (inIt.airborne) hop.airborne += 1;
    hop.push = Math.max(hop.push, inIt.position.distanceTo(free.position));
    hop.wedged = Math.max(hop.wedged, wedgeDepth(withBox, inIt.position, inIt.groundHeight));
    hop.perched = Math.max(hop.perched, inIt.groundY - free.groundY);
  }
  return hop;
}

/** 26 degrees out: `R sin 26°`. */
const RIM = R * Math.sin((26 * Math.PI) / 180);

describe('a hop beside a box leaning with the planet, 26 degrees out', () => {
  for (const [face, side] of [['downhill', 1], ['uphill', -1]] as const) {
    it(`is never pushed by its ${face} face, never wedged in it, never stood on it`, () => {
      const hop = hopBeside(RIM, side);
      expect(hop.airborne).toBeGreaterThan(30);
      expect(hop.push).toBeLessThan(0.001);
      // Never inside it at a frame's end, the landing frame included: the
      // fall stops at the grass along the up (`fallStoppedAt`). It used to
      // overshoot and be clamped back up her column, and stood her 0.0119 m
      // inside the downhill face at 60 fps.
      expect(hop.wedged).toBeLessThan(0.001);
      expect(hop.perched).toBeLessThan(0.05);
    });
  }

  it('control: the hop along world y, as it was, is pushed off the downhill face', () => {
    const hop = hopBeside(RIM, 1, { up: FLAT_UP });
    process.stderr.write(`radialFallBesideLean: world-y hop beside the downhill face pushed ${hop.push.toFixed(4)} m\n`);
    expect(hop.push).toBeGreaterThan(0.05);
  });

  it('control: a sideways half a frame late is pushed off the downhill face', () => {
    const hop = hopBeside(RIM, 1, { flightSideways: 'held' });
    process.stderr.write(
      `radialFallBesideLean: held-a-frame hop beside the downhill face pushed ${hop.push.toFixed(4)} m ` +
        `(stood ${hop.wedged.toFixed(4)} m inside it)\n`,
    );
    expect(hop.push).toBeGreaterThan(0.01);
  });

  it(`is never wedged in either face, nor stood on it, at any frame clock down to MAX_FRAME_DELTA (${Math.round(1 / MAX_FRAME_DELTA)} fps)`, () => {
    // MAX_FRAME_DELTA is the longest frame the game ever simulates, so the
    // slowest phone gets exactly this. Before `fallStoppedAt` the landing's
    // overshoot, clamped back up her column, stood her 0.1475 m inside the
    // downhill face at 12 fps and 0.0618 m at 30 fps: both past WEDGE_DEPTH.
    for (const dt of [MAX_FRAME_DELTA, 1 / 30, 1 / 120]) {
      const fps = Math.round(1 / dt);
      for (const side of [1, -1] as const) {
        const face = side > 0 ? 'downhill' : 'uphill';
        const hop = hopBeside(RIM, side, {}, dt);
        expect(hop.airborne * dt, `${fps} fps, ${face}: the hop happened`).toBeGreaterThan(0.5);
        expect(hop.wedged, `${fps} fps, ${face}: stood inside it at a frame's end`).toBeLessThan(0.001);
        expect(hop.perched, `${fps} fps, ${face}: stood on it`).toBeLessThan(0.05);
        // And never pushed, at any clock. On a slower clock the box once
        // nudged her *away* from it on the hop's longest single frames (the
        // first rising frame on the downhill face, the last falling ones on
        // the uphill): 0.0331 m at 12 fps, 0.0081 m at 30 fps. Both read
        // 0.0000 m now, at every clock and both faces — measured on 6 Dec
        // with and without `Player.flightRefused` (a leaning face refuses
        // nothing, so that is not what took them away) — and this said
        // "NOT ASSERTED" over zeros. So it is asserted.
        expect(hop.push, `${fps} fps, ${face}: pushed`).toBeLessThan(0.001);
        process.stderr.write(
          `radialFallBesideLean: at ${fps} fps, ${face} face: stood ${hop.wedged.toFixed(4)} m inside it (asserted < 0.001, WEDGE_DEPTH ${WEDGE_DEPTH}); ` +
            `pushed ${hop.push.toFixed(4)} m (asserted < 0.001)\n`,
        );
      }
    }
  });

  it('control: at the origin, where nothing leans, every one of them is clean', () => {
    for (const options of [{}, { up: FLAT_UP }, { flightSideways: 'held' as const }]) {
      for (const side of [1, -1] as const) {
        const hop = hopBeside(0.5 * side, side, options);
        expect(hop.airborne).toBeGreaterThan(30);
        expect(hop.push).toBeLessThan(0.001);
        expect(hop.wedged).toBeLessThan(0.001);
      }
    }
  });
});


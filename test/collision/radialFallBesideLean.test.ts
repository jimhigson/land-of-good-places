import { describe, expect, it } from 'vitest';
import { Matrix4, Vector3 } from 'three';
import { CollisionWorld } from '../../src/world/Collision.ts';
import type { ParkBoundary } from '../../src/world/boundary.ts';
import { GROUND_SPHERE_RADIUS, PLAYER_RADIUS } from '../../src/core/constants.ts';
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
      // Inside it at a frame's end only on the landing frame, by the part of
      // the overshoot whose sideways half the next step gives back: 0.0119 m
      // at 60 fps on the downhill face, under WEDGE_DEPTH, so never a wedge.
      expect(hop.wedged).toBeLessThanOrEqual(WEDGE_DEPTH);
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

  it('says, every run, what it does not hold at a slow frame clock', () => {
    // Asserted at 60 fps only. Slower, a landing's last part-frame overshoots
    // further below the grass, the clamp back up its column lands her inside a
    // downhill face until the next frame's step gives the overshoot back, and
    // the take-off and landing frames' held halves are longer. Measured, not
    // asserted: nothing registers a leaning solid yet (#832 slice 3 will).
    for (const fps of [12, 30, 120]) {
      for (const side of [1, -1] as const) {
        const hop = hopBeside(RIM, side, {}, 1 / fps);
        expect(Number.isFinite(hop.push) && Number.isFinite(hop.wedged)).toBe(true);
        process.stderr.write(
          `radialFallBesideLean: NOT ASSERTED at ${fps} fps, ${side > 0 ? 'downhill' : 'uphill'} face: ` +
            `pushed ${hop.push.toFixed(4)} m, stood ${hop.wedged.toFixed(4)} m inside it at a frame's end ` +
            `(WEDGE_DEPTH ${WEDGE_DEPTH})\n`,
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


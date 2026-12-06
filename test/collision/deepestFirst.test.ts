import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CollisionWorld } from '../../src/world/Collision.ts';
import type { ParkBoundary } from '../../src/world/boundary.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';

/**
 * **Out of the one she is deepest inside first, where that frees her** (#867;
 * `Collision.ts`'s `freeingPush`, taken by `resolveAmong` before its two
 * passes when one push out of the deepest leaves her in nothing at all).
 *
 * The scenes are seed 11's wooden garden walls as the park builds them. Each
 * wall is 0.22 m in half-thickness, with its top {@link WALL_TOP} over the
 * floor. Where a wall meets the next one there is a post, r 0.21, on the line
 * and standing on the top; the next wall's rounded end is there too.
 *
 * She met such a wall square, 0.19 m along from the post. There was no room
 * for her on its top there, so the wall was a side to her (`standing.ts`'s
 * `roomOnStep`). Her frame took her 0.115 m into its face, and so 0.08–0.09 m
 * into the post or the next wall's end. The passes go circles first and then
 * walls in the order they were added, so she was pushed out of the post, or
 * the other wall's end, first. That came out 2 cm along the face, and it was
 * read back as 1.2 m/s sideways. She slid along the wall, and at some frame
 * clocks reached room and climbed it: `check:solids` clause 9, "every face got
 * one answer on every frame clock", red on 15 of 16 seeds.
 */

/** The wall's top over the floor, metres: knee-high, a step up. */
const WALL_TOP = 0.44;
const HALF_THICKNESS = 0.22;
const POST_RADIUS = 0.21;
/** How far along the wall from the post she meets it, metres: seed 11's own. */
const ALONG = 0.19;
/** How far her frame carried her into the wall's face, metres: seed 11's own. */
const OVERSHOOT = 0.115;
/** Where her middle stands once pushed out of the wall's face: in contact. */
const CONTACT = HALF_THICKNESS + PLAYER_RADIUS;

/** A world with no park edge to lean on (the default play bounds need the checked-in park). */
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

/**
 * The wall she meets runs along x at z = 0, from the junction at x = 0 to
 * x = 4. `add` puts in whatever stands at the junction, and it is added
 * first, as the park adds it. She is {@link OVERSHOOT} into the wall's -z
 * face, {@link ALONG} along from the junction, her feet on the floor: where
 * the frame left her. One resolve with no depenetration cap: where the pushes
 * alone put her.
 */
function pushedOut(add: (world: CollisionWorld) => void): Vector3 {
  const world = boundless();
  add(world);
  world.addWall(0, 0, 4, 0, HALF_THICKNESS, WALL_TOP, true, true);
  const her = new Vector3(ALONG, 0, -(CONTACT - OVERSHOOT));
  world.resolve(her, PLAYER_RADIUS, 0, Infinity, undefined, KID_HEIGHT, 0);
  return her;
}

/** The post at the junction, standing on the wall's top. */
const post = (radius: number) => (world: CollisionWorld): void => {
  world.addCircle(0, 0, radius, WALL_TOP + 0.92, false, true, WALL_TOP);
};
/** The next wall, running away from her along +z from the junction: only its rounded end is near her. */
const nextWall = (world: CollisionWorld): void => {
  world.addWall(0, 0, 0, 4, HALF_THICKNESS, WALL_TOP, true, true);
};

describe('pushed out of the body she is deepest inside first: square out of the wall she walked into, not along it', () => {
  it('the scene is what it says: where the frame left her she is in the wall, and less deep in the post and in the next wall\'s end', () => {
    const toJunction = Math.hypot(ALONG, CONTACT - OVERSHOOT);
    const inPost = POST_RADIUS + PLAYER_RADIUS - toJunction;
    const inNextWall = HALF_THICKNESS + PLAYER_RADIUS - toJunction;
    expect(inPost).toBeGreaterThan(0.05);
    expect(inNextWall).toBeGreaterThan(0.05);
    expect(inPost).toBeLessThan(OVERSHOOT);
    expect(inNextWall).toBeLessThan(OVERSHOOT);
  });

  it('a post on the wall: she comes out square, clear of the post', () => {
    const her = pushedOut(post(POST_RADIUS));
    expect(Math.abs(her.x - ALONG)).toBeLessThan(1e-6);
    expect(her.z).toBeCloseTo(-CONTACT, 3);
    expect(Math.hypot(her.x, her.z)).toBeGreaterThanOrEqual(POST_RADIUS + PLAYER_RADIUS - 1e-6);
  });

  it("the next wall's rounded end at a junction: she comes out square, clear of it", () => {
    const her = pushedOut(nextWall);
    expect(Math.abs(her.x - ALONG)).toBeLessThan(1e-6);
    expect(her.z).toBeCloseTo(-CONTACT, 3);
  });

  it('control: a post wider than the wall overhangs its face, she is deepest in the post, and it pushes her itself', () => {
    const wide = HALF_THICKNESS + 0.15;
    expect(wide + PLAYER_RADIUS - Math.hypot(ALONG, CONTACT - OVERSHOOT)).toBeGreaterThan(OVERSHOOT);
    const her = pushedOut(post(wide));
    expect(her.x - ALONG).toBeGreaterThan(0.005);
  });
});

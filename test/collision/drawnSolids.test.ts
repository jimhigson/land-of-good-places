import { describe, expect, it } from 'vitest';
import { Matrix4, Vector3 } from 'three';
import { CollisionWorld, solidTopAt } from '../../src/world/Collision.ts';
import type { ParkBoundary } from '../../src/world/boundary.ts';
import { DrawnPlate } from '../../src/world/drawnPlate.ts';

/**
 * `CollisionWorld.addDrawn` and `DrawnPlate` (#832) — a solid and a floor read
 * off the matrix they are drawn with, without a park. Each case is set against
 * the geometry worked out by hand from the lean, and each has its control: the
 * same question of a plumb solid, which must answer as it always did.
 *
 * The park-wide question — does every kind match what is drawn, on every seed
 * — is `check:collider-fit`'s, not this file's.
 */

const DEG = Math.PI / 180;

/** A drawing at `(x, y, z)` leaning `degrees` from plumb towards +x. */
function leaningTowardsX(degrees: number, x = 0, y = 0, z = 0): Matrix4 {
  return new Matrix4().makeRotationZ(-degrees * DEG).setPosition(x, y, z);
}

/**
 * A world with no park edge to lean on: the default play bounds are the
 * checked-in park's, which a unit test has not loaded, and a push asks them.
 */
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

/** How deep a body of `radius` stands in anything solid, her feet at `feet`. */
function depth(world: CollisionWorld, x: number, z: number, feet: number, radius = 0.3): number {
  return world.deepestSolidOverlap(new Vector3(x, feet, z), radius, 0, undefined, 0, feet);
}

describe('addDrawn: a solid that leans is met where it is drawn', () => {
  it('stands plumb exactly where addCircle would', () => {
    const drawn = boundless();
    drawn.addDrawn(leaningTowardsX(0, 4, 0, -2), { shape: 'circle', radius: 0.2, top: 2 });
    const plain = boundless();
    plain.addCircle(4, -2, 0.2, 2, false, true);
    for (const [x, feet] of [
      [4.45, 0],
      [4.55, 0],
      [4.45, 1.2],
      [3.6, 0.5],
    ] as const) {
      expect(depth(drawn, x, -2, feet)).toBeCloseTo(depth(plain, x, -2, feet), 12);
    }
  });

  it('meets a body at her feet where the drawn post is at that height', () => {
    // A 0.2 m post leaning 30° towards +x: its section at height y is centred
    // at x = y·tan 30°, and is an ellipse 0.2/cos 30° = 0.231 m along x.
    const world = boundless();
    world.addDrawn(leaningTowardsX(30), { shape: 'circle', radius: 0.2, top: 2 });
    // At her feet on the ground, a body at 0.6 is clear of it (0.231 + 0.3 < 0.6)…
    expect(depth(world, 0.6, 0, 0)).toBe(0);
    // …and a metre up the post's section has come over to x = 0.577: she is in it.
    expect(depth(world, 0.6, 0, 1)).toBeGreaterThan(0.45);
    // The slant cut is longer than the post is wide: 0.52 m out is 0.011 m in.
    expect(depth(world, 0.52, 0, 0)).toBeCloseTo(0.2 / Math.cos(30 * DEG) + 0.3 - 0.52, 2);
    // Across the lean it is the post's own width: 0.52 m out sideways is clear.
    expect(depth(world, 0, 0.52, 0)).toBe(0);
  });

  it('control: the same post plumb is in the same place at every height', () => {
    const world = boundless();
    world.addDrawn(leaningTowardsX(0), { shape: 'circle', radius: 0.2, top: 2 });
    expect(depth(world, 0.6, 0, 1)).toBe(0);
    expect(depth(world, 0.52, 0, 0)).toBe(0);
  });

  it('pushes her out of the section at her feet, not the footprint at its foot', () => {
    const world = boundless();
    world.addDrawn(leaningTowardsX(30), { shape: 'circle', radius: 0.2, top: 2 });
    const body = new Vector3(0.75, 1, 0);
    world.resolve(body, 0.3, 0, Infinity, undefined, 0, 1);
    // Out of the section centred at tan 30° = 0.577, reaching 0.231 along x: to 0.577 + 0.231 + 0.3.
    expect(body.x).toBeCloseTo(Math.tan(30 * DEG) + 0.2 / Math.cos(30 * DEG) + 0.3, 3);
    expect(body.z).toBe(0);
  });

  it('has a top square to its lean, over the drawn top face only', () => {
    // A box 2 m long (local x) leaning 20° towards +x, its top 1 m up its axis:
    // the top's middle is at x = sin 20°, y = cos 20°, and the face falls away
    // at tan 20° per metre along x; drawn, it reaches ±cos 20° in plan.
    const lean = 20 * DEG;
    const world = boundless();
    world.addDrawn(leaningTowardsX(20), { shape: 'box', halfX: 1, halfZ: 0.5, top: 1 });
    const midX = Math.sin(lean);
    const midY = Math.cos(lean);
    expect(world.highestTopAt(midX, 0, Infinity)).toBeCloseTo(midY, 9);
    expect(world.highestTopAt(midX + 0.9, 0, Infinity)).toBeCloseTo(midY - Math.tan(lean) * 0.9, 9);
    expect(world.highestTopAt(midX - 0.9, 0, Infinity)).toBeCloseTo(midY + Math.tan(lean) * 0.9, 9);
    // Past the face's drawn edge (cos 20° = 0.940 out) there is no top, though
    // the box's cut at its foot reaches 1/cos 20° = 1.064 there.
    expect(world.highestTopAt(midX + 0.97, 0, Infinity)).toBe(-Infinity);
    expect(world.highestTopAt(midX - 0.97, 0, Infinity)).toBe(-Infinity);
  });

  it('control: a plumb drawing has a level top, wherever on the planet it stands', () => {
    const world = boundless();
    const box = world.addDrawn(new Matrix4().makeTranslation(60, 3, 10), { shape: 'box', halfX: 3, halfZ: 1, top: 1.2 });
    expect(solidTopAt(box, 57.5, 10)).toBe(4.2);
    expect(solidTopAt(box, 62.5, 10)).toBe(4.2);
  });

  it('is found by a gathered query wherever its section is, not only over its foot', () => {
    // Enough colliders that queries gather from the grid (`GATHER_MIN_SOLIDS`),
    // and a post leaning 45° whose section six metres up stands six metres over.
    const world = boundless();
    for (let i = 0; i < 60; i += 1) world.addCircle(-200 - i * 3, -200, 0.3, 2, false, true);
    world.addDrawn(leaningTowardsX(45), { shape: 'circle', radius: 0.3, top: 12 });
    expect(depth(world, 6, 0, 6)).toBeGreaterThan(0.5);
    expect(depth(world, 0, 0, 6)).toBe(0);
  });

  it('refuses a drawing that does not stand up', () => {
    const world = boundless();
    expect(() => world.addDrawn(new Matrix4().makeRotationZ(Math.PI), { shape: 'circle', radius: 0.2, top: 1 })).toThrow();
  });

  // A 1 m crate drawn about its middle, as three.js's BoxGeometry is, leaning
  // 20° towards +x with its foot on the ground at the origin: the drawing's
  // origin is 0.5 m up its axis, at x = 0.5·sin 20° = 0.171. Its horizontal
  // section is 0.5 / cos 20° = 0.532 m either side of the axis along x — on the
  // ground −0.532…0.532, half-way up −0.361…0.703.
  const middleOfCrate = (): Matrix4 => leaningTowardsX(20, 0.5 * Math.sin(20 * DEG), 0.5 * Math.cos(20 * DEG), 0);
  const crate = { shape: 'box', halfX: 0.5, halfZ: 0.5, top: 0.5 } as const;

  it('plans round its drawn foot, where it is told the foot is', () => {
    const world = boundless();
    world.addDrawn(middleOfCrate(), { ...crate, foot: -0.5, base: -0.5 });
    // The planner's section is the one on the ground…
    expect(world.isClearCircle(0.6, 0, 0.05)).toBe(true);
    // …and it is planned round at all: a base at the foot is no underside, so
    // the crate is not banded and skipped.
    expect(world.isClearCircle(-0.5, 0, 0.05)).toBe(false);
  });

  it('control: told nothing, the planner reads the section at the origin, half-way up', () => {
    const world = boundless();
    world.addDrawn(middleOfCrate(), crate);
    expect(world.isClearCircle(0.6, 0, 0.05)).toBe(false);
    expect(world.isClearCircle(-0.5, 0, 0.05)).toBe(true);
  });

  it('refuses a base below its foot, which would drop it out of planning', () => {
    const world = boundless();
    expect(() => world.addDrawn(middleOfCrate(), { ...crate, base: -0.5 })).toThrow(/below the foot/);
  });

  it('names both fixes when it refuses: give the foot, or leave the base out of a sunk solid', () => {
    const world = boundless();
    // A leg drawn about its middle, sunk 0.15 m into its footing: its foot is right, its base below it.
    const refusal = ((): string => {
      try {
        world.addDrawn(middleOfCrate(), { ...crate, foot: -0.35, base: -0.5 });
      } catch (error) {
        return String(error);
      }
      return 'no refusal';
    })();
    expect(refusal).toMatch(/give `foot`/);
    expect(refusal).toMatch(/leave `base` out/);
    // And the second fix is accepted: base left out, it stands on the ground and is planned round.
    world.addDrawn(middleOfCrate(), { ...crate, foot: -0.35 });
    expect(world.isClearCircle(0, 0, 0.05)).toBe(false);
  });
});

describe('addMovingDrawn / moveDrawn: a body that moves, read off its drawing as it goes', () => {
  // A train car's tub, in its own frame: 1.64 m across (local x), 2.6 m
  // long (local z), its rim 1.06 m up, its base 0.5 m under its datum.
  const tub = { shape: 'box', halfX: 0.82, halfZ: 1.3, top: 1.06, base: -0.5 } as const;

  it('control: plumb, it is addMovingBox at the same place', () => {
    const drawn = boundless();
    const box = drawn.addMovingDrawn(new Matrix4().makeTranslation(5, 0, -3), tub);
    const plain = boundless();
    plain.addMovingBox(5, -3, 0.82, 1.3, 0, 1.06, -0.5);
    for (const [x, z, feet] of [
      [5.9, -3, 0],
      [6.2, -3, 0.5],
      [5, -1.6, 0],
      [5.5, -2, 1.2],
    ] as const) {
      expect(depth(drawn, x, z, feet)).toBeCloseTo(depth(plain, x, z, feet), 12);
    }
    expect(solidTopAt(box, 5.4, -2.5)).toBeCloseTo(1.06, 12);
  });

  it('moved to a leaning drawing, has the drawn top under her and the drawn side at her feet', () => {
    // Leant 26° towards +x, as a car is at seed 6's Bluebell Halt.
    const world = boundless();
    const box = world.addMovingDrawn(new Matrix4().makeTranslation(1e5, 0, 1e5), tub);
    const drawing = leaningTowardsX(26, 2, 0.3, 0);
    world.moveDrawn(box, drawing, tub);
    for (const [lx, lz] of [
      [0, 0],
      [0.7, 1.1],
      [-0.7, -1.1],
    ] as const) {
      const p = new Vector3(lx, 1.06, lz).applyMatrix4(drawing);
      expect(world.highestTopAt(p.x, p.z, Infinity)).toBeCloseTo(p.y, 9);
    }
    // At the drawn rim's own height the section's +x side is where the
    // drawn side is there: a body just inside it is in, just outside it out.
    const rim = new Vector3(0.82, 0.8, 0).applyMatrix4(drawing);
    expect(depth(world, rim.x - 0.31, rim.z, rim.y)).toBeGreaterThan(0);
    expect(depth(world, rim.x + 0.35, rim.z, rim.y)).toBe(0);
    // The plumb box it used to be — level top through the middle — is not it.
    const middle = new Vector3(0, 1.06, 0).applyMatrix4(drawing);
    const edge = new Vector3(0.7, 1.06, 0).applyMatrix4(drawing);
    expect(Math.abs(world.highestTopAt(edge.x, edge.z, Infinity) - middle.y)).toBeGreaterThan(0.3);
  });

  it('is passed by the planner, as any moving body is', () => {
    const world = boundless();
    world.addMovingDrawn(leaningTowardsX(10), tub);
    expect(world.isClearCircle(0, 0, 0.3)).toBe(true);
  });

  it('moves only what addMovingDrawn registered', () => {
    const world = boundless();
    const still = world.addDrawn(new Matrix4(), { shape: 'box', halfX: 1, halfZ: 1, top: 1 }) as Parameters<CollisionWorld['moveDrawn']>[0];
    expect(() => world.moveDrawn(still, new Matrix4(), tub)).toThrow(/only a body/);
  });

  it('a drawing it cannot read is refused in the name of whichever was called (#840 review)', () => {
    const world = boundless();
    const upsideDown = new Matrix4().makeRotationZ(Math.PI);
    expect(() => world.addMovingDrawn(upsideDown, tub)).toThrow(/CollisionWorld\.addMovingDrawn:/);
    const box = world.addMovingDrawn(new Matrix4(), tub);
    expect(() => world.moveDrawn(box, upsideDown, tub)).toThrow(/CollisionWorld\.moveDrawn:/);
  });
});

describe('resolveMovement: her feet rising past a solid that leans over her', () => {
  /** A thin wall along z leaning 45° towards +x — over a body standing on its +x side. */
  function leaningWall(): CollisionWorld {
    const world = boundless();
    world.addDrawn(leaningTowardsX(45), { shape: 'capsule', x1: 0, z1: -3, x2: 0, z2: 3, halfThickness: 0.05, top: 3 });
    return world;
  }

  it('is met on the way up, not jumped through', () => {
    // At her feet on the ground the wall is at x = 0 and she is clear of it at
    // 0.4; a metre up it is at x = 1, the far side of her. Counted as travel,
    // her feet's rise carries the wall's section across her in short pieces and
    // she is pushed ahead of it, staying on her own side.
    const world = leaningWall();
    const body = new Vector3(0.4, 1, 0);
    world.resolveMovement(body, 0, 0, 0.3, 0, Infinity, undefined, undefined, 0, 1, 1);
    expect(body.x).toBeGreaterThan(1);
  });

  it('control: asked only where her feet end up, she is through it', () => {
    const world = leaningWall();
    const body = new Vector3(0.4, 1, 0);
    world.resolveMovement(body, 0, 0, 0.3, 0, Infinity, undefined, undefined, 0, 1, 0);
    expect(body.x).toBeCloseTo(0.4, 12);
  });
});

describe('DrawnPlate: a floor read off its drawing', () => {
  it('is the plane of the drawn top, over the drawn rectangle only', () => {
    const lean = 22 * DEG;
    const drawing = new Matrix4().makeRotationY(0.7).premultiply(new Matrix4().makeRotationZ(-lean)).setPosition(10, 2, -4);
    const plate = new DrawnPlate(drawing, { halfX: 6, halfZ: 2, top: 0.4 });
    for (const [lx, lz] of [
      [0, 0],
      [5.9, 1.9],
      [-5.9, -1.9],
      [3, -1],
    ] as const) {
      const p = new Vector3(lx, 0.4, lz).applyMatrix4(drawing);
      expect(plate.covers(p.x, p.z)).toBe(true);
      expect(plate.surfaceYAt(p.x, p.z)).toBeCloseTo(p.y, 9);
    }
    for (const [lx, lz] of [
      [6.1, 0],
      [0, 2.1],
      [-6.1, 1],
    ] as const) {
      const p = new Vector3(lx, 0.4, lz).applyMatrix4(drawing);
      expect(plate.covers(p.x, p.z)).toBe(false);
    }
  });

  it('follows a drawing that moves', () => {
    const drawing = new Matrix4().makeTranslation(0, 1, 0);
    const plate = new DrawnPlate(() => drawing, { halfX: 1, halfZ: 1, top: 0.5 });
    expect(plate.surfaceYAt(0, 0)).toBeCloseTo(1.5, 12);
    drawing.makeRotationX(10 * DEG).setPosition(20, 3, 0);
    expect(plate.covers(0, 0)).toBe(false);
    expect(plate.covers(20, 0)).toBe(true);
    expect(plate.surfaceY).toBeCloseTo(3 + 0.5 * Math.cos(10 * DEG), 12);
  });
});

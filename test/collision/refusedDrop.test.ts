import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../../src/world/Collision.ts';
import type { ParkBoundary } from '../../src/world/boundary.ts';
import type { GroundSampler } from '../../src/entities/Player.ts';
import { feetSampler, refusedDropTally, refusesStepDown, STEP_DOWN_ASKED, walkingOntoStep } from '../../src/world/standing.ts';

/**
 * **The refused-drop rule** (#805, #807; `standing.ts`'s
 * `stepBeyondRefusedDrop`, asked by `walkingOntoStep`), without a park: a
 * station's deck, a carriage standing at it, and between them a gap down to
 * the ballast that she does not fit.
 *
 * The carriage's rim is within one step of the deck, so on its own the rim is
 * a step she walks up onto. But her middle cannot get to it: stood in the gap
 * she is wedged against the carriage's side. Called a step anyway, `resolve`
 * let her body into the carriage while the gap held her middle at the deck's
 * edge, and she stayed there 0.1–0.5 m inside it for as long as she walked.
 * In the park the gap shows on seeds 1, 7, 8 and 9: with the rule off,
 * `check:solids-park` on seed 7 ends her 0.49 m inside a carriage at Sunny
 * Side. It does not show on seed 5, the only seed that check builds in CI.
 * This file is the guard CI runs (#840's review).
 *
 * Every number is the scene's own: deck {@link DECK} m over the ballast, rim
 * {@link RIM} m (a step of {@link RIM} − {@link DECK} up from the deck, and
 * more than a step over the ballast, so it holds a body stood in the gap), and
 * a gap {@link GAP} m wide.
 */

/** The deck's top over the ballast, metres. */
const DECK = 0.5;
/** The carriage's rim, metres: 0.3 m up from the deck, well within one step. */
const RIM = 0.8;
/** The gap between the deck's edge (x = 0) and the carriage's side, metres. */
const GAP = 0.2;
/** Where she stands on the deck, walking at the carriage (+x): her front edge short of its side. */
const STAND_X = -0.44;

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

/**
 * The scene: the carriage a 2 m × 4 m body from `x = GAP`, its top at
 * {@link RIM}; the ground the deck up to `deckTo` and the ballast beyond.
 * `deckTo` 0 leaves the gap open; `deckTo` {@link GAP} fills it to the
 * carriage's side; `ballast` is how far down the gap goes.
 */
function scene(deckTo: number, ballast = 0): { collision: CollisionWorld; feetAt: (x: number, z: number) => number } {
  const collision = boundless();
  collision.addBox(GAP + 1, 0, 1, 2, 0, 0, RIM, false, true);
  const ground: GroundSampler = (x) => (x <= deckTo ? DECK : ballast);
  const feet = feetSampler(ground, collision);
  return { collision, feetAt: (x, z) => feet(x, z, DECK) };
}

/** Is walking at the carriage from {@link STAND_X} a step up onto it? */
function stepsOn(world: ReturnType<typeof scene>, judgedFromFeet = true): boolean {
  return walkingOntoStep(world.collision, STAND_X, 0, 1, 0, DECK, undefined, undefined, judgedFromFeet ? world.feetAt : undefined);
}

describe('the refused-drop rule: a step beyond a gap she will not step down into is not a step', () => {
  it('the scene is what it says: the rim is a step up from the deck, and stood in the gap she is wedged', () => {
    const { collision, feetAt } = scene(0);
    expect(feetAt(STAND_X, 0)).toBe(DECK);
    expect(feetAt(GAP / 2, 0)).toBe(0);
    // Up on the carriage (its top read in the planet's frame, so a hair off plain y here).
    expect(feetAt(GAP + 0.5, 0)).toBeCloseTo(RIM, 2);
    // Down from the deck into the middle of the gap, she does not fit.
    expect(refusesStepDown(collision, GAP / 2, 0, 0, DECK)).toBe(true);
    // On the deck itself nothing refuses her.
    expect(refusesStepDown(collision, STAND_X, 0, DECK, DECK)).toBe(false);
  });

  it('across the gap, walking at the carriage is not a step up onto it — and the refusal is counted', () => {
    const before = refusedDropTally.refused;
    expect(stepsOn(scene(0))).toBe(false);
    expect(refusedDropTally.refused - before).toBe(1);
  });

  it('control: with the gap filled to the carriage, the same walk is a step up onto it, and nothing is counted', () => {
    const before = refusedDropTally.refused;
    expect(stepsOn(scene(GAP))).toBe(true);
    expect(refusedDropTally.refused - before).toBe(0);
  });

  it('control: a dip shallower than a step down is no gap, and the rim is still a step', () => {
    expect(stepsOn(scene(0, DECK - STEP_DOWN_ASKED / 2))).toBe(true);
  });

  it('judged from where she stands (no feet to ask, as check:solids\' feet-judged proof asks), the ground between asks nothing', () => {
    expect(stepsOn(scene(0), false)).toBe(true);
  });
});

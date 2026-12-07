import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../../src/world/Collision.ts';
import type { ParkBoundary } from '../../src/world/boundary.ts';
import type { GroundSampler } from '../../src/entities/Player.ts';
import { dropWedges, feetSampler, refusedDropTally, refusesStepDown, STEP_DOWN_ASKED, walkingOntoStep } from '../../src/world/standing.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { FLAT_UP } from '../../src/entities/movement/gravity.ts';
import { SimPlayer } from '../../scripts/playerSim.mts';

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
function scene(deckTo: number, ballast = 0, gap = GAP): { collision: CollisionWorld; feetAt: (x: number, z: number) => number } {
  const collision = boundless();
  collision.addBox(gap + 1, 0, 1, 2, 0, 0, RIM, false, true);
  const ground: GroundSampler = (x) => (x <= deckTo ? DECK : ballast);
  const feet = feetSampler(ground, collision);
  return { collision, feetAt: (x, z) => feet(x, z, DECK) };
}

/** Is walking at the carriage from `standX` a step up onto it? */
function stepsOn(world: ReturnType<typeof scene>, judgedFromFeet = true, standX = STAND_X): boolean {
  return walkingOntoStep(world.collision, standX, 0, 1, 0, DECK, undefined, undefined, judgedFromFeet ? world.feetAt : undefined);
}

/**
 * A gap she would step down into, {@link WIDE_GAP} m: just over the deck's
 * edge the carriage is not yet in her. Narrower than her radius, so where her
 * body meets the carriage her middle is still on the deck, and the face is
 * judged from there (`walkingOntoStep`'s meet point): the case the meet point
 * cannot see. Walked at from {@link WIDE_STAND_X}, her front edge and a hand's
 * breadth reach past the carriage's side.
 */
const WIDE_GAP = 0.6;
const WIDE_STAND_X = -0.1;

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

  it('a wider gap, the carriage a hand inside her reach just over the deck\'s edge: the rim beyond is no step from the deck either (#842, seed 5)', () => {
    const world = scene(0, 0, WIDE_GAP);
    // The scene is what it says: the rim is within her look ahead, and 0.6 m
    // is no gap she fits. Just over the deck's edge the carriage is 0.04 m
    // into her, and the only push out of it is back up onto the deck she is
    // leaving — which undoes the drop rather than landing it (`landsBeside`),
    // so the drop is refused there too, and counted. On #842 a push that small
    // settled her and the drop was taken instead; either way the rim beyond
    // it is out of her reach, which is what this asks.
    expect(refusesStepDown(world.collision, 0.02, 0, 0, DECK, world.feetAt)).toBe(true);
    expect(WIDE_GAP - PLAYER_RADIUS).toBeLessThan(0);
    expect(WIDE_STAND_X + PLAYER_RADIUS + 0.1).toBeGreaterThan(WIDE_GAP);
    const before = refusedDropTally.refused;
    expect(stepsOn(world, true, WIDE_STAND_X)).toBe(false);
    expect(refusedDropTally.refused - before).toBe(1);
  });

  it('control: that gap filled to the carriage, the same walk is a step up onto it', () => {
    expect(stepsOn(scene(WIDE_GAP, 0, WIDE_GAP), true, WIDE_STAND_X)).toBe(true);
  });

  it('judged from where she stands (no feet to ask, as check:solids\' feet-judged proof asks), the ground between asks nothing', () => {
    expect(stepsOn(scene(0), false)).toBe(true);
  });
});

/**
 * **The mirror of the gap: off a carriage's far side onto a ledge she is
 * pushed off** (`dropWedges`, followed with her feet's sampler). Seed 3's
 * Bluebell Halt, on #842: she walked across a carriage and off its far side,
 * 0.40 m down onto ballast 0.1 m wide, the carriage's floor 0.35 m over her
 * feet and in her by 0.59 m; beyond the ballast a drop into the gap before
 * the line's fence that she does not fit. A top within a step holds nobody,
 * so the ballast was let her; the drop beyond was refused; and walking on,
 * away from the floor, `resolve` pushed her out of it, over the drop — which
 * the refusal undid, every frame. She ended the walk 0.56 m inside the
 * carriage. Nothing about it is the planet's: the same scene on the flat.
 *
 * The scene: the floor a 2 m × 4 m body to `x = 0`, its top {@link FLOOR} m
 * over the ledge; the ledge out to {@link LEDGE}; beyond it the ground
 * {@link DROP} m down; and a fence `fenceAt` m out, too close to the floor for
 * her to stand between them.
 */
const FLOOR = 0.4;
const LEDGE = 0.1;
const DROP = -0.7;
const FENCE_TOP = 1.5;

function ledgeScene(fenceAt: number, ledge = LEDGE): { collision: CollisionWorld; ground: GroundSampler; feet: GroundSampler } {
  const collision = boundless();
  collision.addBox(-1, 0, 1, 2, 0, 0, FLOOR, false, true);
  collision.addBox(fenceAt + 1, 0, 1, 2, 0, 0, FENCE_TOP, false, true);
  const ground: GroundSampler = (x) => (x <= ledge ? 0 : DROP);
  return { collision, ground, feet: feetSampler(ground, collision) };
}

/** Where a walk off the floor's edge, +x for three seconds at 60 fps, ends her — and how deep in the floor, below its top. */
function walkOff(world: ReturnType<typeof ledgeScene>): { x: number; y: number; inFloor: number } {
  const sim = new SimPlayer(world.collision, { ground: world.ground, up: FLAT_UP });
  sim.placeOnGround(-1, 0);
  for (let t = 0; t < 3; t += 1 / 60) sim.step(1 / 60, 1, 0, false);
  const { x, y } = sim.position;
  const inFloor = y < FLOOR - 0.05 ? Math.max(0, PLAYER_RADIUS - x) : 0;
  return { x, y, inFloor };
}

describe('a ledge she is pushed off, over a drop she will not take, is not somewhere she fits', () => {
  it('the scene is what it says: on the ledge the floor is in her, below its top; down in the gap she is wedged', () => {
    const { collision, feet } = ledgeScene(0.9);
    expect(feet(-1, 0, FLOOR)).toBeCloseTo(FLOOR, 2);
    expect(feet(LEDGE / 2, 0, FLOOR)).toBe(0);
    expect(feet(0.5, 0, 0)).toBe(DROP);
    // Off the ledge into the gap she does not fit, from the ledge.
    expect(refusesStepDown(collision, 0.5, 0, DROP, 0)).toBe(true);
  });

  it('off the floor onto the ledge is a drop she does not fit — followed to where the push puts her', () => {
    const { collision, feet } = ledgeScene(0.9);
    expect(dropWedges(collision, LEDGE / 2, 0, 0, FLOOR, feet)).toBe(true);
  });

  it('control: the column alone (no feet to follow her with) cannot tell the two gaps apart, and refuses both — the feet are what let her down', () => {
    // A step down is never into a body unless a push out of it can be seen
    // to end somewhere she stands (`landsBeside`), and only her feet can say
    // where that is. Without them the roomy gap is refused too, so the
    // controls below are the feet's doing, not the column's.
    expect(dropWedges(ledgeScene(0.9).collision, LEDGE / 2, 0, 0, FLOOR)).toBe(true);
    expect(dropWedges(ledgeScene(2).collision, LEDGE / 2, 0, 0, FLOOR)).toBe(true);
  });

  it('control: with room in the gap to stand, the same step down is hers', () => {
    const { collision, feet } = ledgeScene(2);
    expect(dropWedges(collision, LEDGE / 2, 0, 0, FLOOR, feet)).toBe(false);
  });

  it('control: a ledge wide enough to stand on clear of the floor is hers', () => {
    const { collision, feet } = ledgeScene(2, 0.9);
    expect(dropWedges(collision, LEDGE / 2, 0, 0, FLOOR, feet)).toBe(false);
  });

  it('walking off the floor\'s edge there, she stays up on it — never ends with it in her', () => {
    const end = walkOff(ledgeScene(0.9));
    process.stderr.write(`refusedDrop: off the floor towards a ledge she is pushed off, she ends at x ${end.x.toFixed(3)}, y ${end.y.toFixed(3)} (the floor's top ${FLOOR}), ${end.inFloor.toFixed(3)} m inside it\n`);
    expect(end.inFloor).toBe(0);
    expect(end.y).toBeCloseTo(FLOOR, 2);
    expect(end.x).toBeLessThanOrEqual(0.01);
  });

  it('control: with room in the gap, the same walk takes her off the floor and down, clear of it', () => {
    const end = walkOff(ledgeScene(2.5));
    process.stderr.write(`refusedDrop: control, room in the gap: she ends at x ${end.x.toFixed(3)}, y ${end.y.toFixed(3)}\n`);
    expect(end.y).toBeLessThan(0);
    expect(end.inFloor).toBe(0);
  });
});

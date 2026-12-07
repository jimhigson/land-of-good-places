import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../../src/world/Collision.ts';
import type { ParkBoundary } from '../../src/world/boundary.ts';
import type { GroundSampler } from '../../src/entities/Player.ts';
import { crowdedStepTally, dropWedges, feetSampler, refusedDropTally, refusesStepDown, STEP_DOWN_ASKED, walkingOntoStep } from '../../src/world/standing.ts';
import { GROUND_SPHERE_RADIUS, NPC_RADIUS, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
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
/** The two radii, hers and a riding child's: where a push between them ends. */
const PLAYER_REACH = PLAYER_RADIUS + NPC_RADIUS;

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

  it('a gap she would step down into: her middle goes down first, so the rim beyond is no step from the deck — and nothing is counted (#842, seed 5)', () => {
    const world = scene(0, 0, WIDE_GAP);
    // The scene is what it says: just over the deck's edge she would step down, and the rim is within her look ahead.
    expect(refusesStepDown(world.collision, 0.02, 0, 0, DECK)).toBe(false);
    expect(WIDE_GAP - PLAYER_RADIUS).toBeLessThan(0);
    expect(WIDE_STAND_X + PLAYER_RADIUS + 0.1).toBeGreaterThan(WIDE_GAP);
    const before = refusedDropTally.refused;
    expect(stepsOn(world, true, WIDE_STAND_X)).toBe(false);
    expect(refusedDropTally.refused - before).toBe(0);
  });

  it('control: that gap filled to the carriage, the same walk is a step up onto it', () => {
    expect(stepsOn(scene(WIDE_GAP, 0, WIDE_GAP), true, WIDE_STAND_X)).toBe(true);
  });

  it('judged from where she stands (no feet to ask, as check:solids\' feet-judged proof asks), the ground between asks nothing', () => {
    expect(stepsOn(scene(0), false)).toBe(true);
  });
});

/**
 * **The room-on-step rule** (#867; `standing.ts`'s `roomOnStep`, asked by
 * `walkingOntoStep`): the same deck and carriage with the gap filled, so the
 * rim is a step — and a child riding inside it, a body {@link NPC_RADIUS}
 * round standing a child's height over the rim, as `ParkTrain`'s rider bodies
 * do.
 *
 * Sat just inside the rim, the child leaves her no room on it where she would
 * get up: called a step anyway, `resolve` let her body into the rim while the
 * child held her middle short of it. Seed 11's Bluebell Halt, carriage 1: she
 * ended the walk 0.46 m inside the carriage's side, 1.120 m from the child —
 * the two radii — with her middle 0.16 m short of the rim. Seed 5, the only
 * seed `check:solids-park` builds in CI, has no child sat there.
 */
describe('the room-on-step rule: a step with no room for her on it where she gets up is not a step', () => {
  /** The scene with the gap filled and a child riding at `(x, z)`. */
  function crowded(x: number, z: number): ReturnType<typeof scene> {
    const world = scene(GAP);
    world.collision.addCircle(x, z, NPC_RADIUS, RIM + KID_HEIGHT, false, true, 0);
    return world;
  }
  /** How far in from the carriage's side the child sat at Bluebell Halt: her middle 0.16 m short of the side, 1.12 m from the child. */
  const NEAR = PLAYER_REACH - 0.16;

  it('a child riding just inside the rim: walking at it is not a step up onto it — and the refusal is counted', () => {
    const before = crowdedStepTally.refused;
    const drops = refusedDropTally.refused;
    expect(stepsOn(crowded(GAP + NEAR, 0))).toBe(false);
    expect(crowdedStepTally.refused - before).toBe(1);
    // It is this rule, not the gap's: there is no gap.
    expect(refusedDropTally.refused - drops).toBe(0);
  });

  it('the rule asks no feet: judged from where she stands, the child still leaves her no room', () => {
    expect(stepsOn(crowded(GAP + NEAR, 0), false)).toBe(false);
  });

  it('control: the child sat further in, with room for her on the rim, the same walk is a step and nothing is counted', () => {
    const before = crowdedStepTally.refused;
    expect(stepsOn(crowded(GAP + 1.6, 0))).toBe(true);
    expect(crowdedStepTally.refused - before).toBe(0);
  });

  it('control: a child she would stand against beside her, not ahead, pushes her along the rim, not off it — still a step', () => {
    // Where she gets up (her middle just over the rim) she is 0.12 m deep in
    // the child, more than a wedge; pushed out, she is still on the rim.
    const before = crowdedStepTally.refused;
    expect(stepsOn(crowded(GAP + 0.05, PLAYER_REACH - 0.12))).toBe(true);
    expect(crowdedStepTally.refused - before).toBe(0);
  });

  /**
   * A post standing on the top, as a garden wall's posts stand on its top:
   * r 0.21, 0.92 m tall, its middle {@link POST_IN} in from the face. Seed 10's
   * wall at (-62.5, -45.7) and seed 11's at (-40.5, 29.2) are walked at
   * 0.19 m off a post.
   */
  const POST_IN = 0.22;
  function posted(z: number, inFromFace = POST_IN): ReturnType<typeof scene> {
    const world = scene(GAP);
    world.collision.addCircle(GAP + inFromFace, z, 0.21, RIM + 0.92, false, true, RIM);
    return world;
  }

  it("a post on the top 0.19 m off her line: pushed back off the top where she gets up, walked on it pushes her along its face — still a step, as at seed 10's and seed 11's garden walls", () => {
    const world = posted(0.19);
    // The scene is what it says: where she gets up her body is deep in the
    // post, and the push out of it alone takes her middle back off the top.
    const atEdge = Math.hypot(POST_IN - 0.02, 0.19);
    expect(PLAYER_RADIUS + 0.21 - atEdge).toBeGreaterThan(0.5);
    const before = crowdedStepTally.refused;
    expect(stepsOn(world)).toBe(true);
    expect(crowdedStepTally.refused - before).toBe(0);
  });

  it("the same post where the top is lower the way it pushes her, as a garden wall's top follows the ground (seed 0's (74.7, 0.1): 0.24 m lower where she gets up): still a step", () => {
    const collision = boundless();
    // The top at RIM where she meets it; from z = -0.25 on, the way the post
    // pushes her, 0.2 m lower, and still a step over the deck.
    collision.addBox(GAP + 1, 1, 1, 1.25, 0, 0, RIM, false, true);
    collision.addBox(GAP + 1, -1.25, 1, 1, 0, 0, RIM - 0.2, false, true);
    collision.addCircle(GAP + POST_IN, 0.19, 0.21, RIM + 0.92, false, true, RIM);
    const feet = feetSampler((x) => (x <= GAP ? DECK : 0), collision);
    const before = crowdedStepTally.refused;
    expect(stepsOn({ collision, feetAt: (x, z) => feet(x, z, DECK) })).toBe(true);
    expect(crowdedStepTally.refused - before).toBe(0);
  });

  it("and where the top rises the way it pushes her, a garden wall's top climbing with the ground (seed 4's (63.9, -11.0)): she walks up onto it, still a step", () => {
    const collision = boundless();
    // A garden wall along z, its face to her at x = GAP, its top 0.25 m over
    // the deck where she meets it and climbing 0.3 m a metre the way the post
    // pushes her (-z): above her feet as she walks on, yet within a step.
    const top = (z: number): number => DECK + 0.25 - 0.3 * z;
    collision.addWall(GAP + 0.22, 0.5, GAP + 0.22, -2.5, 0.22, top(0.5), false, true, -Infinity, false, Number.NaN, top(-2.5));
    collision.addCircle(GAP + POST_IN, 0.19, 0.21, top(0.19) + 0.92, false, true, top(0.19));
    const feet = feetSampler((x) => (x <= GAP ? DECK : 0), collision);
    const before = crowdedStepTally.refused;
    expect(stepsOn({ collision, feetAt: (x, z) => feet(x, z, DECK) })).toBe(true);
    expect(crowdedStepTally.refused - before).toBe(0);
  });

  it("the same post 77 m out, where the garden leans 0.37 m a metre and its push takes her towards the middle (seed 8's wooden wall at (48.8, -59.9)): her reference carried with her, still a step", () => {
    const collision = boundless();
    // The scene moved out to z = OUT and laid on the planet: the ground, the
    // wall's top and the post all follow the garden's level surface, so to her
    // the wall is everywhere 0.5 m over the ground, as seed 8's is 0.51 m. The
    // post's push is along -z, towards the planet's middle, where that level
    // stands higher in world y by 0.37 m for every metre she is pushed.
    const OUT = 77;
    const level = (x: number, z: number): number => Math.sqrt(GROUND_SPHERE_RADIUS ** 2 - x * x - z * z) - GROUND_SPHERE_RADIUS;
    const rise = 0.5;
    const wallTop = (z: number): number => level(GAP + 0.22, z) + DECK + rise;
    collision.addWall(GAP + 0.22, OUT + 0.5, GAP + 0.22, OUT - 2.5, 0.22, wallTop(OUT + 0.5), false, true, -Infinity, false, Number.NaN, wallTop(OUT - 2.5));
    collision.addCircle(GAP + POST_IN, OUT + 0.19, 0.21, wallTop(OUT + 0.19) + 0.92, false, true, wallTop(OUT + 0.19));
    const ground: GroundSampler = (x, z) => level(x, z) + DECK;
    const feet = feetSampler(ground, collision);
    // The scene is what it says: the level climbs a third of a metre and more
    // over the metre of her push.
    expect(level(0, OUT - 1) - level(0, OUT)).toBeGreaterThan(0.35);
    const before = crowdedStepTally.refused;
    expect(walkingOntoStep(collision, STAND_X, OUT, 1, 0, ground(STAND_X, OUT, 0), undefined, undefined, (x, z) => feet(x, z, ground(x, z, 0)))).toBe(true);
    expect(crowdedStepTally.refused - before).toBe(0);
  });

  it("a wall whose top falls away along its face, below her feet where the post pushes her (seed 5's bridge parapet at (22.5, -44.2)): she walks on round its low end, clear of it — still a step", () => {
    const collision = boundless();
    // Its face to her at x = GAP, its top 0.3 m over the deck where she meets
    // it and falling a metre a metre the way the post pushes her (-z): under
    // the deck from z = -0.3 on, so where she is pushed to it is no step up,
    // and walking on she goes over its buried end, clear of all of it.
    const top = (z: number): number => DECK + 0.3 + z;
    collision.addWall(GAP + 0.22, 0.5, GAP + 0.22, -1, 0.22, top(0.5), false, true, -Infinity, false, Number.NaN, top(-1));
    collision.addCircle(GAP + POST_IN, 0.19, 0.21, top(0.19) + 0.92, false, true, top(0.19));
    const feet = feetSampler(() => DECK, collision);
    const before = crowdedStepTally.refused;
    expect(stepsOn({ collision, feetAt: (x, z) => feet(x, z, DECK) })).toBe(true);
    expect(crowdedStepTally.refused - before).toBe(0);
  });

  it("a ledge a step up, too shallow for her, in front of a block more than a step over the deck (seed 5's carriage end at Bluebell Halt): no room, not a step", () => {
    // From the ledge's top the block is a second step up, so measured from the
    // ledge it is no side. Stepping up from the deck it is one: her middle
    // never gets over the ledge, and on seed 5 she ended the walk 0.36 m inside
    // the carriage's end, not up on it.
    const collision = boundless();
    collision.addBox(GAP + 0.15, 0, 0.15, 2, 0, 0, DECK + 0.45, false, true);
    collision.addBox(GAP + 1.3, 0, 1, 2, 0, 0, DECK + 0.75, false, true);
    const feet = feetSampler((x) => (x <= GAP ? DECK : 0), collision);
    const before = crowdedStepTally.refused;
    expect(stepsOn({ collision, feetAt: (x, z) => feet(x, z, DECK) })).toBe(false);
    expect(crowdedStepTally.refused - before).toBe(1);
  });

  it("a lip a step up, 4 cm deep, in front of a block more than a step over the deck (seed 3's carriage ends at Bluebell Halt): pushed back to all but touching the lip, the next stride is into it — no room, not a step", () => {
    // Pushed out of the block where she gets up, her body ends 4 cm into the
    // lip, a hair from touching it. That is not clear: walking on, her next
    // stride is into the lip. On seed 3, counted clear, she ended her walk
    // 0.17-0.22 m inside the carriage's end, not up on it. Asked at 64
    // samples, so the lip, narrower than her walk's own sample spacing, is
    // seen and this asks the room rule rather than missing the step.
    const collision = boundless();
    collision.addBox(GAP + 0.02, 0, 0.02, 2, 0, 0, DECK + 0.45, false, true);
    collision.addBox(GAP + 1.04, 0, 1, 2, 0, 0, DECK + 0.75, false, true);
    const feet = feetSampler((x) => (x <= GAP ? DECK : 0), collision);
    const before = crowdedStepTally.refused;
    expect(walkingOntoStep(collision, STAND_X, 0, 1, 0, DECK, 64, undefined, (x, z) => feet(x, z, DECK))).toBe(false);
    expect(crowdedStepTally.refused - before).toBe(1);
  });

  it('control: the same ledge deep enough to stand on is a step', () => {
    const collision = boundless();
    collision.addBox(GAP + 0.75, 0, 0.75, 2, 0, 0, DECK + 0.45, false, true);
    collision.addBox(GAP + 2.5, 0, 1, 2, 0, 0, DECK + 0.75, false, true);
    const feet = feetSampler((x) => (x <= GAP ? DECK : 0), collision);
    const before = crowdedStepTally.refused;
    expect(stepsOn({ collision, feetAt: (x, z) => feet(x, z, DECK) })).toBe(true);
    expect(crowdedStepTally.refused - before).toBe(0);
  });

  it('control: a post dead ahead on her line, its foot clear of the edge, pushes her straight back at every stride — no room, not a step', () => {
    // Half a metre in, so its footprint leaves the edge where she gets up: a
    // post over the edge itself is the headroom rule's, not this one's.
    const before = crowdedStepTally.refused;
    expect(stepsOn(posted(0, 0.5))).toBe(false);
    expect(crowdedStepTally.refused - before).toBe(1);
  });

  it('the same answer from wherever on her walk in it is asked: room is asked at the rim, not at whichever sample first fell over it', () => {
    // A child 2 cm nearer than her body would touch, stood at the rim's
    // edge: under a wedge deep there, so room — and, a few centimetres
    // further in, more than a wedge deep, and the push out of the child ends
    // just short of the rim. Asked at the first of her samples over the rim,
    // which lies 0–9 cm in by where she stands, the answer changed with where
    // she stood.
    const world = crowded(GAP + PLAYER_REACH - 0.02, 0);
    const answers = [-0.44, -0.42, -0.4, -0.38, -0.36, -0.34, -0.32, -0.3].map((standX) =>
      walkingOntoStep(world.collision, standX, 0, 1, 0, DECK, undefined, undefined, world.feetAt),
    );
    expect(answers).toEqual(answers.map(() => true));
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

  it('control: the column alone (no feet to follow her with) lets her onto the ledge — the blind spot', () => {
    const { collision } = ledgeScene(0.9);
    expect(dropWedges(collision, LEDGE / 2, 0, 0, FLOOR)).toBe(false);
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

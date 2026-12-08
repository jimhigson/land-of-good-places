import { describe, expect, it } from 'vitest';
import { BUILDING_STEP_UP } from '../../src/core/constants';
import { bench, groundAt, HER, herBody, depthInto, plumbBox, stand, walk } from './physicsBench';

/**
 * **A gap she does not fit is never somewhere she goes down into** (#805,
 * #807, #842; the refused-drop rule, now on her body — #891).
 *
 * Two scenes, each from a seed where a child once ended up inside a carriage
 * or wedged beside one, without a park: a station's deck, a carriage standing
 * at it, and between them a gap down to the ballast.
 *
 * 1. **The gap** ({@link GAP} m, narrower than her 1.24 m). The carriage's rim
 *    is {@link RIM} − {@link DECK} up from the deck, well within one step, so
 *    she walks up onto it across the gap — and **never goes down into the
 *    slot**. In the old engine this was a rule about what counted as a step
 *    (`refusesStepDown`); her body is a capsule swept along the walk, so a gap
 *    she does not fit is simply one she cannot go down, and what is left to
 *    ask is the outcome. Its control is the same walk over a gap she fits,
 *    which she does go down into and is stopped in by the carriage's face; and
 *    the same narrow gap with the carriage taken away, which takes her off the
 *    deck's edge — so "stays up" is something this can see go wrong.
 * 2. **The ledge** (seed 3's Bluebell Halt: she walked across a carriage and
 *    off its far side onto ballast 0.1 m wide, and ended 0.56 m inside the
 *    carriage). A floor {@link FLOOR} m over a ledge, the ledge {@link LEDGE}
 *    m wide, a drop of {@link DROP} m beyond it, and a fence {@link FENCE_AT}
 *    m out — too close to the floor for her to stand between. She stays up on
 *    the floor, is never in anything on any frame, and walks back off it.
 *
 * Everything she is in is flat on the planet at the origin (the scene is a few
 * metres across; the planet falls away 8 cm over six). The same ledge 68 m out,
 * where the planet leans 18 degrees, is `dropCarried.test.ts`.
 */

/** The deck's top over the ballast, metres. */
const DECK = 0.5;
/** The carriage's rim, metres: 0.3 m up from the deck, well within one step. */
const RIM = 0.8;
/** The gap between the deck's edge (x = 0) and the carriage's side, metres. */
const GAP = 0.2;
/** A gap she fits (1.24 m wide), metres. */
const WIDE_GAP = 1.5;
/** Where she stands on the deck, walking at the carriage (+x): her front edge short of its side. */
const STAND_X = -0.44;
const WALK_SPEED = 4;

interface GapWalk {
  /** The lowest her feet were while her middle was over the gap or the carriage, metres. */
  lowest: number;
  /** Where she ended. */
  x: number;
  y: number;
  /** Frames she was at least 3 cm into anything. */
  inside: number;
}

/** Walks her at the carriage from the deck, across a gap of `gap` metres. */
function walkAtCarriage(gap: number, carriage = true): GapWalk {
  const { physics } = bench();
  plumbBox(physics, -6, 0, -4, 4, -2, DECK, 'deck');
  if (carriage) plumbBox(physics, gap, gap + 2, -2, 2, -2, RIM, 'carriage');
  const her = herBody(physics);
  stand(physics, her, STAND_X, DECK, 0);
  expect(her.feet.y).toBeCloseTo(DECK, 1);
  const walked: GapWalk = { lowest: Infinity, x: 0, y: 0, inside: 0 };
  // Half a second at a stroll: far enough to be across the gap and up on the
  // carriage (her middle ends 2 m on, over the carriage's 2 m length).
  walk(physics, her, 1, 0, WALK_SPEED, 0.5, (body) => {
    if (body.feet.x > -0.1) walked.lowest = Math.min(walked.lowest, body.feet.y);
    walked.inside = Math.max(walked.inside, depthInto(physics, body));
  });
  walked.x = her.feet.x;
  walked.y = her.feet.y;
  return walked;
}

describe('a gap she does not fit, between a deck and a carriage', () => {
  it('the scene is what it says: the rim is a step up from the deck, and she does not fit in the gap', () => {
    expect(RIM - DECK).toBeLessThan(BUILDING_STEP_UP);
    const { physics } = bench();
    plumbBox(physics, -6, 0, -4, 4, -2, DECK, 'deck');
    plumbBox(physics, GAP, GAP + 2, -2, 2, -2, RIM, 'carriage');
    const her = herBody(physics);
    physics.flush();
    // Stood in the middle of the gap, on the ballast, she is in the deck's edge and the carriage's side.
    expect(physics.standsClear(HER, GAP / 2, groundAt(GAP / 2, 0), 0, { exclude: her.collider })).toBe(false);
  });

  it('across the gap she is up on the carriage, never down in the slot, never in anything', () => {
    const walked = walkAtCarriage(GAP);
    process.stderr.write(`refusedDrop: across a ${GAP} m gap she ends at x ${walked.x.toFixed(3)}, y ${walked.y.toFixed(3)} (carriage rim ${RIM}); lowest her feet were ${walked.lowest.toFixed(3)} (deck ${DECK}); deepest into anything ${walked.inside.toFixed(4)} m\n`);
    expect(walked.lowest).toBeGreaterThan(DECK - 0.05);
    expect(walked.y).toBeCloseTo(RIM, 1);
    expect(walked.x).toBeGreaterThan(GAP);
    expect(walked.inside).toBeLessThan(0.005);
  });

  it('control: a gap she fits, she goes down into, and the carriage stops her there', () => {
    const walked = walkAtCarriage(WIDE_GAP);
    process.stderr.write(`refusedDrop: control, a ${WIDE_GAP} m gap: she ends at x ${walked.x.toFixed(3)}, y ${walked.y.toFixed(3)}; lowest ${walked.lowest.toFixed(3)}\n`);
    expect(walked.lowest).toBeLessThan(0.1);
    expect(walked.y).toBeLessThan(0.1);
    // Stopped by its face (0.62 short of it), not through it.
    expect(walked.x).toBeLessThan(WIDE_GAP - 0.6);
    expect(walked.inside).toBeLessThan(0.005);
  });

  it('control: with the carriage taken away, the same narrow gap is only the deck\'s edge, and the walk takes her down off it', () => {
    const walked = walkAtCarriage(GAP, false);
    process.stderr.write(`refusedDrop: control, no carriage: she ends at x ${walked.x.toFixed(3)}, y ${walked.y.toFixed(3)}; lowest ${walked.lowest.toFixed(3)}\n`);
    expect(walked.lowest).toBeLessThan(DECK - 0.3);
  });
});

/**
 * **The mirror of the gap: off a carriage's far side onto a ledge she is
 * pushed off.** Seed 3's Bluebell Halt, on #842: she walked across a carriage
 * and off its far side, 0.40 m down onto ballast 0.1 m wide; beyond the
 * ballast a drop into the gap before the line's fence, that she does not fit.
 * A top within a step holds nobody, so the ballast was let her; the drop
 * beyond was refused; and walking on, away from the floor, `resolve` pushed
 * her out of it, over the drop — which the refusal undid, every frame. She
 * ended the walk 0.56 m inside the carriage.
 *
 * The scene: the ledge ground to x = {@link LEDGE}, {@link LIFT} m over the
 * ballast; on it, to x = 0, the floor, {@link FLOOR} m over the ledge; a fence
 * `fenceAt` m out, {@link FENCE_TOP} m over the ledge.
 */
const LIFT = 0.7;
const FLOOR = 0.4;
const LEDGE = 0.1;
const FENCE_TOP = 1.5;
/** A fence 0.9 m from the floor: the 0.8 m between the ledge's end and it is not room for her. */
const FENCE_AT = 0.9;
const LEDGE_SPEED = 4;

interface LedgeWalk {
  /** Where the walk off the floor's edge ended her, and how high. */
  x: number;
  y: number;
  /** The deepest she was into anything over the whole walk out and back, metres. */
  inside: number;
  /** Where walking back, away from the edge, ended her. */
  backX: number;
}

function walkOffFloor(fenceAt: number): LedgeWalk {
  const { physics } = bench();
  plumbBox(physics, -6, LEDGE, -4, 4, -2, LIFT, 'ledge ground');
  plumbBox(physics, -2, 0, -2, 2, -2, LIFT + FLOOR, 'floor');
  plumbBox(physics, fenceAt, fenceAt + 2, -2, 2, -2, LIFT + FENCE_TOP, 'fence');
  const her = herBody(physics);
  stand(physics, her, -1, LIFT + FLOOR, 0);
  const walked: LedgeWalk = { x: 0, y: 0, inside: 0, backX: 0 };
  const check = (body: typeof her): void => {
    walked.inside = Math.max(walked.inside, depthInto(physics, body));
  };
  walk(physics, her, 1, 0, LEDGE_SPEED, 2, check);
  walked.x = her.feet.x;
  walked.y = her.feet.y;
  walk(physics, her, -1, 0, LEDGE_SPEED, 2, check);
  walked.backX = her.feet.x;
  return walked;
}

describe('a ledge she is pushed off, over a drop she will not take, is not somewhere she fits', () => {
  it('walking off the floor\'s edge there, she stays up on it, never in anything, and walks back', () => {
    const walked = walkOffFloor(FENCE_AT);
    process.stderr.write(`refusedDrop: off the floor towards a fence ${FENCE_AT} m out, she ends at x ${walked.x.toFixed(3)}, y ${walked.y.toFixed(3)} (the floor's top ${LIFT + FLOOR}); deepest into anything ${walked.inside.toFixed(4)} m; walking back she ends at x ${walked.backX.toFixed(3)}\n`);
    expect(walked.y).toBeGreaterThan(LIFT + FLOOR - 0.1);
    expect(walked.inside).toBeLessThan(0.005);
    // Out of the gap and back along the floor: she was never stuck there.
    expect(walked.backX).toBeLessThan(-1);
  });

  it('control: with room in the gap, the same walk takes her off the floor and down, clear of it', () => {
    const walked = walkOffFloor(2.5);
    process.stderr.write(`refusedDrop: control, room in the gap: she ends at x ${walked.x.toFixed(3)}, y ${walked.y.toFixed(3)}\n`);
    expect(walked.y).toBeLessThan(0.1);
    expect(walked.inside).toBeLessThan(0.005);
  });
});

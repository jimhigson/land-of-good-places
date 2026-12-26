import { describe, expect, it } from 'vitest';
import { BUILDING_STEP_UP } from '../../src/core/constants';
import { SKIN } from '../../src/physics/Physics';
import { altitudeOver, bench, depthInto, herBody, plantBox, stand, walk, groundAt } from './physicsBench';

/**
 * **A step is a step wherever on the planet she walks at it** (#842, seed 14's
 * wooden wall at (-55.1, -8.9), check:solids clause 9; on her body — #891).
 *
 * On the sphere a height is a distance from the planet's centre, not a
 * difference of world `y`: 55 m out a rise of 0.6 m along the up is 0.58 m of
 * `y`, and a step judged in the wrong one is one a child hops over a wall
 * for, or cannot walk up a kerb for. Her body has no reach to carry from
 * column to column: the controller steps along her own up wherever she is, so
 * what is asked is the outcome, the one a child sees — **a kerb within her
 * step is one she walks up onto, at the middle of the park and at its rim, and
 * a wall well over it stops her.**
 *
 * The kerb is a box stood on the planet's own up as the park's solids are,
 * {@link KERB_LONG} m of it along her walk, which she walks at from the
 * outside in. Controls: the same kerb at the origin, where nothing leans, and
 * a wall of {@link WALL} m, which she is stopped by and never goes into.
 *
 * **Not asserted: tops from {@link BUILDING_STEP_UP} to 0.8 m.** A wall over
 * her step by less than that is walked up onto with no jump on the planet's up
 * (`scripts/measure-hop-clearance.mts`'s open finding: 0.645–0.805 m, where the
 * same body with a flat up holds at 0.62). This file asserts either side of
 * that band, so it cannot be turned red or green by it; the band is that
 * script's.
 */

/** Her walk, metres a second. */
const SPEED = 4;
/** How far under her step a kerb she walks up is, metres. */
const UNDER = 0.03;
/** A wall well over her step, metres. */
const WALL = 1;
const KERB_LONG = 3;
/** Long enough to be a metre or two up on the kerb, short of its far end. */
const WALK_SECONDS = 0.9;

interface AtKerb {
  /** Her feet's height over the planet's surface where she ended. */
  altitude: number;
  /** Stood on the kerb. */
  onKerb: boolean;
  /** How far she is short of the kerb's near face along her walk, plan metres (negative: past it). */
  short: number;
  /** The deepest she was into anything on any frame, metres. */
  inside: number;
}

/** Walks her from 2 m outside a kerb of `height` standing at plan `x`, inwards (-x) at it. */
function walkAtKerb(x: number, height: number): AtKerb {
  const { physics } = bench();
  const kerb = plantBox(physics, x, 0, { halfX: KERB_LONG / 2, halfZ: 3, height }, 'kerb');
  const her = herBody(physics);
  const startX = x + KERB_LONG / 2 + 2;
  // Two skins over the ground, as `hopBeside` puts her down and the game does
  // (clear of it). Put exactly on the bench's planet, one ball 273 m round, she
  // starts touching it, and 1 of 150 places along it read as already inside:
  // she sank a skin into it and could not walk. A skin clear, 0 of 150. The
  // park's own ground is a mesh, not a ball.
  stand(physics, her, startX, groundAt(startX, 0) + 2 * SKIN, 0);
  let inside = 0;
  walk(physics, her, -1, 0, SPEED, WALK_SECONDS, () => {
    inside = Math.max(inside, depthInto(physics, her));
  });
  const face = x + KERB_LONG / 2;
  return {
    altitude: altitudeOver(her.feet.x, her.feet.y, her.feet.z),
    onKerb: her.ground !== null && her.ground.handle === kerb.collider!.handle,
    short: her.feet.x - face,
    inside,
  };
}

describe('a step at the rim is a step', () => {
  for (const x of [0, 55, 100]) {
    it(`${x} m out: a kerb ${UNDER} m under her step is walked up onto, a wall ${WALL} m high is not`, () => {
      const kerb = walkAtKerb(x, BUILDING_STEP_UP - UNDER);
      const wall = walkAtKerb(x, WALL);
      process.stderr.write(
        `stepAnywhere: ${x} m out: kerb ${(BUILDING_STEP_UP - UNDER).toFixed(2)} m: ${kerb.altitude.toFixed(3)} m up, on it ${kerb.onKerb}, ` +
          `${kerb.short.toFixed(2)} m past its face; wall ${WALL} m: ${wall.altitude.toFixed(3)} m up, ${wall.short.toFixed(2)} m short of its face, ` +
          `deepest into it ${wall.inside.toFixed(4)} m\n`,
      );
      expect(kerb.onKerb).toBe(true);
      expect(kerb.altitude).toBeGreaterThan(BUILDING_STEP_UP - UNDER - 0.05);
      expect(kerb.inside).toBeLessThan(0.005);
      // The wall stops her at its face, not above it: she is still on the ground, short of it.
      expect(wall.onKerb).toBe(false);
      expect(wall.altitude).toBeLessThan(0.05);
      expect(wall.short).toBeGreaterThan(0);
      expect(wall.inside).toBeLessThan(0.005);
    });
  }
});

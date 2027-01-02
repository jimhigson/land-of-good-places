import { describe, expect, it } from 'vitest';
import { SUITE, SUITE_WARDROBE_DRESSING_SPOT, SUITE_WARDROBE_STAND } from '../../src/world/hotel/layout';
import { wardrobeOpensFor, wardrobeWanted } from '../../src/world/hotel/wardrobeDoors';

/**
 * **Her wardrobe's doors, with two children in the suite**
 * (`world/hotel/wardrobeDoors.ts`). Played, 2 Jan 2027: one child dressing
 * inside it and the other standing just outside, 1.2 m to the side of where
 * "All done!" leaves her: the doors were shut and filled the dressing child's
 * half. They had been asked only about the child nearest that spot, who was
 * the one outside.
 *
 * **Seen red** with `wardrobeWanted` asking only about the child nearest the
 * stand: "open for the child inside, whoever else is nearer the stand:
 * expected false to be true".
 */

const at = (spot: { readonly x: number; readonly z: number }, dx = 0, dz = 0) => ({ x: SUITE.originX + spot.x + dx, z: SUITE.originZ + spot.z + dz });

describe("her wardrobe's doors, two children in the suite", () => {
  const inside = at(SUITE_WARDROBE_DRESSING_SPOT);
  /** Where the played child stood: beside the spot she is left at, out of the doors' reach. */
  const beside = at(SUITE_WARDROBE_STAND, 1.2);
  const far = at(SUITE_WARDROBE_STAND, -4, 4);

  it('the controls: they open for a child inside it, and not for one standing off to the side or across the room', () => {
    expect(wardrobeOpensFor(inside, false)).toBe(true);
    expect(wardrobeOpensFor(beside, false)).toBe(false);
    expect(wardrobeOpensFor(far, false)).toBe(false);
    // The child outside is the nearer of the two to the stand: the one the doors used to be asked about.
    const toStand = (her: { x: number; z: number }) => Math.hypot(her.x - at(SUITE_WARDROBE_STAND).x, her.z - at(SUITE_WARDROBE_STAND).z);
    expect(toStand(beside)).toBeLessThan(toStand(inside));
  });

  it('are open for the child inside, whichever of the two she is and wherever the other stands', () => {
    expect(wardrobeWanted([inside, beside], false), 'open for the child inside, whoever else is nearer the stand').toBe(true);
    expect(wardrobeWanted([beside, inside], false)).toBe(true);
    expect(wardrobeWanted([inside, far], false)).toBe(true);
  });

  it('shut when neither is at them, and with nobody in the room', () => {
    expect(wardrobeWanted([beside, far], true)).toBe(false);
    expect(wardrobeWanted([], true)).toBe(false);
  });
});

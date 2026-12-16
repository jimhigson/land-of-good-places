/**
 * **The Spooky House's outside, in numbers — the one owner.**
 *
 * Jim, 16 Dec 2026: *"the spooky house should look like it looks on the map,
 * currently it looks again like a stall"*. So it is a house now, modelled in
 * Blender (`art/blend/spooky_house_build.py`), and these are the numbers the
 * model and the game share. A leaf of plain literals: the build script reads
 * them with `ts_const` and asserts the emitted vertices against them, and the
 * game builds the house's ground claim (`boothFootprint.ts`), its stand point
 * (`stallPlacement.ts`) and its layout plot (`parkManifest.ts`) from them.
 *
 * House frame: origin on the ground at the middle of the house, +Z out of the
 * front door, +X to her right as she faces the door (the booths' convention).
 */

/** Half the walls' width, across the front. */
export const SPOOKY_HOUSE_HALF_WIDTH = 3.5;
/** Half the walls' depth, front to back. */
export const SPOOKY_HOUSE_HALF_DEPTH = 3;
/** Where the eaves of the walls stop and the steep roof starts. */
export const SPOOKY_HOUSE_WALL_TOP = 5.2;
/** The roof's ridge, its highest line (the chimney stands taller). */
export const SPOOKY_HOUSE_RIDGE = 10;
/**
 * **How far the house reaches out of its walls at child height** — the door
 * frame and the crossed boards on the door, the window sills and the plinth.
 * Everything that comes down to the ground stands inside the walls plus this.
 * The door's hood, its brackets, the ghost and the eaves reach further, but
 * all of them start higher than she stands (`KID_HEIGHT`, 2.12 m), so she
 * walks under them; they are solid, so a jump bumps them.
 */
export const SPOOKY_HOUSE_GROUND_REACH = 0.3;
/**
 * **The furthest any vertex reaches from the house's middle**, in plan, eaves
 * and chimney included — the circle the layout reserves holds this at any turn.
 * Asserted against the emitted mesh by the build script.
 */
export const SPOOKY_HOUSE_PLAN_REACH = 5.2;
/**
 * Where she stands to go in: in front of the door, out from the middle. The
 * walls' front plus their ground reach, then the same 1.75 m of clear ground
 * the mini-game booths leave in front of their counters (their 3.1 m stand
 * against a 1.35 m front), so the doormat stays walkable once the nav lattice
 * inflates the house by the walker radius.
 */
export const SPOOKY_HOUSE_STAND_DISTANCE = 5.05;

/**
 * **The Spooky House's outside, in numbers — the one owner.**
 *
 * Jim, 16 Dec 2026: *"the spooky house should look like it looks on the map,
 * currently it looks again like a stall"*. So it is a house now, modelled in
 * Blender (`art/blend/spooky_house_build.py`), and these are the numbers the
 * model and the game share. A leaf of plain literals: the build script reads
 * them with `ts_const` and asserts the emitted vertices against them, and the
 * game builds the house's ground claim (`boothFootprint.ts`), its plot and its
 * door (`layout.ts`, beside this) from them.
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
 * The door's hood, its brackets and the eaves reach further, but all of them
 * start higher than she stands (`KID_HEIGHT`, 2.12 m), so she walks under
 * them; they are solid, so a jump bumps them. The ghosts fly round the house
 * further out still, over her head and not solid (`art/models/spookyGhosts.ts`).
 */
export const SPOOKY_HOUSE_GROUND_REACH = 0.3;
/**
 * **The furthest any vertex reaches from the house's middle**, in plan, eaves
 * and chimney included — the circle the layout reserves holds this at any turn.
 * Asserted against the emitted mesh by the build script. Outlines aside
 * (`layout.ts` adds their allowance).
 */
export const SPOOKY_HOUSE_PLAN_REACH = 5.2;
/**
 * **How far out the porch reaches**, metres along +Z: the door's hood stands
 * just inside it. The door's paving runs in to here and on under the door
 * (`parkManifest.ts`'s `pavedTo`), so the stretch a child walks under the hood
 * and the front eaves is the door's own allowance (`pathGraph.ts`'s
 * `doorAllowances`), not paving under a building. Anything else drawn over the
 * door's path must stand out of it. (The flying ghosts pass over it, high and
 * not solid: `art/models/spookyGhosts.ts`.)
 */
export const SPOOKY_HOUSE_PORCH_FRONT = 4.1;
/**
 * **Half the door's width.** The model draws the door this wide, and walking
 * into the door is crossing a band this wide in front of it (`layout.ts`'s
 * `spookyHouseDoorBand`).
 */
export const SPOOKY_HOUSE_DOOR_HALF_WIDTH = 0.8;

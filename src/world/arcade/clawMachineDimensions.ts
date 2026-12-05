/**
 * The claw machine's game-owned numbers (#825, part of the arcade, #791).
 *
 * A leaf of plain literals, in the same spirit as `dimensions.ts`. The Blender
 * scripts read it (`art/blend/claw_machine_constants.py`, through
 * `blendkit.ts_const`) and the game imports it, so nobody types a figure
 * twice. The build asserts every figure against the vertices it emits. To
 * change one, change it here and re-run `pnpm run blend:claw-machine`.
 *
 * **Machine-local space.** The origin is on the floor at the centre of the
 * footprint. +Z points out through the front glass, towards where she stands
 * and where the controls are. +X is to her right as she faces it, and +Y is
 * up. Units are metres. Every node of `clawMachine.glb` is in this space; a
 * moving part's node origin is its pivot (see `art/blend/CLAW_MACHINE_CONTRACT.md`).
 */

// --- the footprint: collide one filled box over it ---------------------------

/** Everything stands inside x ±this. */
export const CLAW_MACHINE_HALF_X = 0.8;
/** Everything stands inside z ±this. The control ledge's front edge is at +this. */
export const CLAW_MACHINE_HALF_Z = 0.8;
/** Nothing stands higher (the star topper's tip). */
export const CLAW_MACHINE_TOP_Y = 2.8;
/** The top of the control ledge, where the joystick and the drop button stand. */
export const CLAW_MACHINE_PANEL_Y = 0.96;

// --- the glass box and the pit -----------------------------------------------

/** The inside faces of the glass. The case sits back from the ledge, so z is not symmetric. */
export const CLAW_GLASS_MIN_X = -0.7;
export const CLAW_GLASS_MAX_X = 0.7;
export const CLAW_GLASS_MIN_Z = -0.7;
export const CLAW_GLASS_MAX_Z = 0.48;
/** The glass runs up to here: the underside of the roof housing. */
export const CLAW_GLASS_TOP_Y = 2.1;
/** The top of the pit floor, where the prizes lie. */
export const CLAW_PIT_FLOOR_Y = 1.0;

// --- the claw ------------------------------------------------------------------

/** Where the claw's centre line may travel. The open prongs stay inside the glass anywhere in it. */
export const CLAW_PLAY_MIN_X = -0.48;
export const CLAW_PLAY_MAX_X = 0.48;
export const CLAW_PLAY_MIN_Z = -0.48;
export const CLAW_PLAY_MAX_Z = 0.26;
/** Where the claw rests, as built, between rounds. */
export const CLAW_REST_X = 0;
export const CLAW_REST_Z = -0.11;
/** The carriage's underside, where the cable leaves it. */
export const CLAW_GANTRY_Y = 1.96;
/** The cable's length as built. Scale `claw-cable` along Y by `length / CLAW_CABLE_REST`. */
export const CLAW_CABLE_REST = 0.16;
/** The `claw` node's pivot (the top of its head) at rest: `CLAW_GANTRY_Y − CLAW_CABLE_REST`. */
export const CLAW_REST_Y = 1.8;
/** The lowest the `claw` pivot may go: here the open prongs' tips touch the pit floor. */
export const CLAW_LOWEST_Y = 1.331;
/** Each prong turns this far about its own local X to close: the tips meet. 0 is open, as built. */
export const CLAW_PRONG_CLOSED = 0.53;
/** ... and this far to grip a prize whose centre is level with the tips. */
export const CLAW_PRONG_GRIP = 0.19;

// --- the prizes, the chute and the prize door -----------------------------------

/**
 * A prize capsule's radius. The grabbable capsule is two cups: `prize-capsule-bottom`'s
 * origin is the capsule's centre, and `prize-capsule-top` (the lid) has its origin on
 * its hinge, on the seam at the back.
 */
export const CLAW_PRIZE_RADIUS = 0.09;
/** Inside the cups: any prize fits if it stays within this of the bottom's origin. */
export const CLAW_PRIZE_ROOM = 0.083;
/** The lid opens by turning about its own local X by minus up to this. The build proves it clear of the cup. */
export const CLAW_CAPSULE_LID_OPEN = 2.4;
/** The chute: a round well in the front-left corner (her left hand), inside the play area. */
export const CLAW_CHUTE_X = -0.48;
export const CLAW_CHUTE_Z = 0.26;
/** To the outside of the chute's wall. */
export const CLAW_CHUTE_RADIUS = 0.17;
/** The chute's rim. A prize let go over the chute from above this falls in. */
export const CLAW_CHUTE_TOP_Y = 1.28;
/** The prize door (`chute-flap`), in the base's front face under the ledge, below the chute. */
export const CLAW_DOOR_X = -0.48;
export const CLAW_DOOR_HALF_WIDTH = 0.125;
export const CLAW_DOOR_BOTTOM_Y = 0.305;
/** The door hangs from a hinge along its top edge, at this height. */
export const CLAW_DOOR_TOP_Y = 0.615;
/** It swings out towards her by turning about its own local X by minus up to this, and stays inside the footprint. */
export const CLAW_DOOR_OPEN = 0.85;

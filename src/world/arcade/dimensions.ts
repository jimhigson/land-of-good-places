/**
 * **The video game arcade's dimensions (#791) — the one owner of every number
 * the drawn building and the game share.**
 *
 * A leaf module (imports nothing), like `hotel/towerDimensions.ts` and
 * `reptileHouse/layout.ts`, so the park manifest, the colliders, the checks,
 * the procgen invariant and the headless Blender build can all read the same
 * figure without dragging the building in.
 *
 * Every `export const NAME = <literal>;` on its own line is readable from
 * Python with `blendkit.ts_const('src/world/arcade/dimensions.ts', 'NAME')`;
 * `art/blend/arcade_constants.py` is the single place that does so, and every
 * `arcade_*.py` imports from there. {@link ARCADE_CABINET_SLOTS} is read by
 * that module's own regex, so keep each slot on one line in the shape it has.
 *
 * Two rules that keep that true:
 *
 * - **Plain literals only** for anything Blender needs. A regex cannot read
 *   an expression. Derived values go in the Engineer's own modules, derived
 *   from these.
 * - **Change a literal here, then re-run `pnpm run blend:arcade`.** The
 *   meshes are built to these numbers and the build asserts them against
 *   what it emits, so a stale `.glb` is caught by re-running it, not by eye.
 *
 * The asset contract that goes with this file is `art/blend/ARCADE_CONTRACT.md`.
 *
 * ## Frames
 *
 * - **Building-local** (the exterior, `arcade.glb`): origin on the ground at
 *   the plot's centre, +Z out through the front door, +X across the facade,
 *   +Y up. Stood on its plot turned so +Z is the camera's diagonal
 *   (`cameraFacing: true`), as the hotel, the Reptile House and the library are.
 * - **Room-local** (the interior, `arcadeRoom.glb`'s `room-*` nodes): origin
 *   at the floor plate's centre, floor top at y 0, +X east, +Z south (towards
 *   the camera). The doorway is in the south wall.
 * - **Cabinet-local** (each `cab-*` asset): origin on the floor at the centre
 *   of the cabinet's footprint, the screen and controls facing +Z.
 */

// ---------------------------------------------------------------------------
// The exterior — a giant arcade cabinet you walk into
// ---------------------------------------------------------------------------

/** The body's side faces: the building is 12 m across the facade. */
export const ARCADE_HALF_X = 6;

/** The body's back face, building-local z. */
export const ARCADE_BACK_Z = -4.8;

/** The facade plane the doorway is cut into, building-local z. */
export const ARCADE_FRONT_Z = 2.8;

/**
 * Half the doorway's clear width: 3.0 m, against a 1.24 m child
 * (`PLAYER_RADIUS` 0.62) and the hotel's 2.6 m `DOOR_HALF` doorway. The same
 * half-width is the interior's way out, so going in and coming out are the
 * same size of hole.
 */
export const ARCADE_DOOR_HALF = 1.5;

/**
 * The doorway's clear height at its jambs. Its top corners are rounded by
 * {@link ARCADE_DOOR_CORNER_RADIUS}, so the clear height right at a jamb is
 * the height less that radius (3.1 m) — still over `TALLEST_CHILD_HEIGHT`
 * (2.97), which the build asserts.
 */
export const ARCADE_DOOR_HEIGHT = 3.6;
export const ARCADE_DOOR_CORNER_RADIUS = 0.5;

/**
 * How deep the vestibule runs in from the facade: straight jambs at
 * ±`ARCADE_DOOR_HALF`, and the drawn inner doors (`ext-door`) as its back
 * wall at `ARCADE_FRONT_Z - ARCADE_VESTIBULE_DEPTH` (z 1.2). The entry band
 * goes in here; the back wall is what stops a sprinting child while the iris
 * closes. It has no floor of its own — the park's ground or paving shows.
 */
export const ARCADE_VESTIBULE_DEPTH = 1.6;

/**
 * The chunky frame round the doorway, the one thing at child height that
 * stands in front of the facade: two posts from the doorway's edge out to
 * this half-width, this far proud of `ARCADE_FRONT_Z`. Collide them as two
 * boxes, x in [±ARCADE_DOOR_HALF, ±ARCADE_DOOR_FRAME_HALF], z in
 * [ARCADE_FRONT_Z, ARCADE_FRONT_Z + ARCADE_DOOR_FRAME_PROUD].
 */
export const ARCADE_DOOR_FRAME_HALF = 2.1;
export const ARCADE_DOOR_FRAME_PROUD = 0.2;

/**
 * The control deck — the giant joystick-and-buttons panel — juts out over the
 * doorway as its canopy. Nothing of it comes below this height, which clears
 * the tallest hat at the top of a jump, so it needs no collider.
 */
export const ARCADE_DECK_UNDERSIDE_Y = 4.6;
export const ARCADE_DECK_FRONT_Z = 3.9;
export const ARCADE_DECK_HALF_X = 6.3;

/**
 * **The park's plot**: every vertex of the exterior, outlines aside, stands
 * within this distance of the origin in plan (the build asserts it), so a
 * camera-facing turn of any angle keeps it on its plot.
 */
export const ARCADE_FOOTPRINT_RADIUS = 8;

/** The manifest's bounding radius: the footprint plus a hand's breadth for ink outlines. */
export const ARCADE_BOUNDING_RADIUS = 8.4;

/** No vertex of the exterior stands above this (the star topper's tip is the top). */
export const ARCADE_TOP_Y = 12.2;

// ---------------------------------------------------------------------------
// The interior — one room, its own space
// ---------------------------------------------------------------------------

/** Half-extents of the 20 × 14 m floor plate, to the walls' centre lines. */
export const ARCADE_ROOM_HALF_X = 10;
export const ARCADE_ROOM_HALF_Z = 7;

/**
 * The walls' half-thickness, centred on the plate edge: inner faces at
 * x ±9.7 and z ±6.7. Drawn and collided from this one number.
 */
export const ARCADE_ROOM_WALL_HALF = 0.3;
export const ARCADE_ROOM_WALL_HEIGHT = 4.2;

// ---------------------------------------------------------------------------
// The cabinets
// ---------------------------------------------------------------------------

/**
 * Every cabinet, Keeb-Kerb's included, stands on this footprint
 * (cabinet-local x ±0.7, z ±0.6, the control panel's overhang included), so
 * one collider shape and one stand-spot rule serve them all.
 */
export const ARCADE_CABINET_WIDTH = 1.4;
export const ARCADE_CABINET_DEPTH = 1.2;

/** The cabinet's marquee top. Keeb-Kerb's star topper stands above it. */
export const ARCADE_CABINET_HEIGHT = 2.8;

/** The control panel's front edge — where her hands go. */
export const ARCADE_CABINET_PANEL_Y = 1.05;

/** The screen's centre: a little over `KID_EYE_HEIGHT` (1.52), tilted back to meet her eye. */
export const ARCADE_CABINET_SCREEN_Y = 1.75;

/** Which cabinet shape a slot holds: Keeb-Kerb's own, or one of three cheerful generic ones. */
export type ArcadeCabinetModel = 'keeb' | 'a' | 'b' | 'c';

/** A cabinet's place in the room, room-local, and which way its screen faces (`Player.facing` degrees). */
export interface ArcadeCabinetSlot {
  readonly id: string;
  readonly model: ArcadeCabinetModel;
  readonly x: number;
  readonly z: number;
  readonly facing: number;
}

/**
 * **The cabinet slots.** Backs 0.1 m off the north and west walls' inner
 * faces, screens facing into the room — the two walls the camera looks
 * towards, so every screen is seen. Keeb-Kerb's is the middle of the north
 * wall, straight ahead of the doorway. The east wall is left free for later.
 * One slot per line, in this exact shape: `arcade_constants.py` reads it.
 */
export const ARCADE_CABINET_SLOTS: readonly ArcadeCabinetSlot[] = [
  { id: 'keeb-kerb', model: 'keeb', x: 0, z: -6, facing: 0 },
  { id: 'north-1', model: 'a', x: -3.2, z: -6, facing: 0 },
  { id: 'north-2', model: 'b', x: 3.2, z: -6, facing: 0 },
  { id: 'north-3', model: 'c', x: -6.4, z: -6, facing: 0 },
  { id: 'north-4', model: 'a', x: 6.4, z: -6, facing: 0 },
  { id: 'west-1', model: 'b', x: -9, z: -2.2, facing: 90 },
  { id: 'west-2', model: 'c', x: -9, z: 1.6, facing: 90 },
];

/** The slot the playable game is in. */
export const ARCADE_KEEB_SLOT_ID = 'keeb-kerb';

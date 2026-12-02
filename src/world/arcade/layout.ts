import { PLAYER_RADIUS } from '../../core/constants';
import {
  ARCADE_BACK_Z,
  ARCADE_CABINET_DEPTH,
  ARCADE_CABINET_SLOTS,
  ARCADE_CABINET_WIDTH,
  ARCADE_DECK_UNDERSIDE_Y,
  ARCADE_DOOR_FRAME_HALF,
  ARCADE_DOOR_FRAME_PROUD,
  ARCADE_DOOR_HALF,
  ARCADE_FRONT_Z,
  ARCADE_HALF_X,
  ARCADE_KEEB_SLOT_ID,
  ARCADE_ROOM_HALF_X,
  ARCADE_ROOM_HALF_Z,
  ARCADE_ROOM_WALL_HALF,
  ARCADE_VESTIBULE_DEPTH,
  type ArcadeCabinetSlot,
} from './dimensions';

/**
 * **The arcade's own numbers (#791) — every one derived from the Artist's
 * `dimensions.ts`**, which owns the drawn building and is never copied
 * (`art/blend/ARCADE_CONTRACT.md`). This file owns what the park needs on top
 * of the drawing: where the room's space stands, where she arrives, the
 * doorway's trigger bands, where she stands to play each cabinet, and the one
 * list of spots a child must always be able to reach.
 *
 * A leaf apart from `dimensions.ts` and `core/constants`, so the park manifest
 * (`parkManifest.ts`), the router (`paths.ts`), `spaces.ts` and the checks can
 * all read it without pulling the building in.
 *
 * ## Frames
 *
 * - **Building-local** — the exterior, `dimensions.ts`'s: origin on the ground
 *   at the plot's centre, +Z out through the front door (towards the camera).
 * - **Room-local** — the interior: origin at the floor plate's centre, +X
 *   east, +Z south (towards the camera), the doorway in the south wall.
 */

// ---------------------------------------------------------------------------
// The room's space
// ---------------------------------------------------------------------------

/**
 * **The arcade's room — its own disjoint space, at its own far origin**, the
 * castle's floors' and the library's trick: the door is a teleport, and the
 * room is bigger on the inside (20 x 14 m behind a 12 m facade).
 *
 * The one place no other space uses, measured centre to centre against every
 * origin there is: the garden (0, 0) 900 m, the library (-600, -600) 671 m, the
 * Reptile House's hall (600, -600) 671 m and its forecourt (600, -900) 600 m,
 * the hotel's lobby (-600, 613) 1660 m, castle floor 0 (600, 600) 1616 m. Every
 * one is far past `FOG_FAR` (258 m) plus both spaces' reach, so nothing of one
 * is ever drawn from another, and single-precision positions stay exact to a
 * millimetre.
 */
export const ARCADE_ORIGIN_X = 0;
export const ARCADE_ORIGIN_Z = -900;
/** The room's floor: a flat plate at zero, like every room's. */
export const ARCADE_FLOOR_Y = 0;

/** How far from the origin still counts as being in the arcade (`spaces.ts`'s `spaceAt`), the library's figure. */
export const ARCADE_SPACE_RADIUS = 70;

/**
 * The soft play boundary while she is inside: past every wall's outer face
 * (the room's half-diagonal is 12.2 m), so the walls are what stop her and
 * this only ever catches something that slipped through them.
 */
export const ARCADE_PLAY_RADIUS = 18;

// ---------------------------------------------------------------------------
// The exterior's doorway
// ---------------------------------------------------------------------------

/** The vestibule's back wall — the drawn inner doors (`ext-door`), building-local z. */
export const ARCADE_DOOR_LEAVES_Z = ARCADE_FRONT_Z - ARCADE_VESTIBULE_DEPTH;

/** The door frame's front face, building-local z: the furthest out anything stands at child height. */
export const ARCADE_FRAME_FRONT_Z = ARCADE_FRONT_Z + ARCADE_DOOR_FRAME_PROUD;

/**
 * The entry band's two ends, building-local z: from a little out of the inner
 * doors to just past the door frame's front — the vestibule, where the
 * contract puts it. Crossed, not landed in (`tapSpacing.ts`'s
 * `bandWalkedThrough`).
 */
export const ARCADE_ENTRY_BAND_INNER_Z = ARCADE_DOOR_LEAVES_Z + 0.35;
export const ARCADE_ENTRY_BAND_OUTER_Z = ARCADE_FRAME_FRONT_Z + 0.2;

/**
 * **What is solid at child height outside**, building-local, exactly as the
 * contract states it: the body box minus the vestibule, and the two door-frame
 * posts. One owner for the colliders, the router's keep-off and the probes.
 */
export const ARCADE_BODY = {
  minX: -ARCADE_HALF_X,
  maxX: ARCADE_HALF_X,
  minZ: ARCADE_BACK_Z,
  maxZ: ARCADE_FRONT_Z,
} as const;
export const ARCADE_VESTIBULE = {
  minX: -ARCADE_DOOR_HALF,
  maxX: ARCADE_DOOR_HALF,
  minZ: ARCADE_DOOR_LEAVES_Z,
  maxZ: ARCADE_FRONT_Z,
} as const;
/** The east door-frame post; the west is its mirror in x. */
export const ARCADE_FRAME_POST = {
  minX: ARCADE_DOOR_HALF,
  maxX: ARCADE_DOOR_FRAME_HALF,
  minZ: ARCADE_FRONT_Z,
  maxZ: ARCADE_FRAME_FRONT_Z,
} as const;

/**
 * The plan rectangle the router keeps paths off — the body and the frame
 * posts' front together, building-local. The vestibule is inside it: the
 * door's own apron runs in to the inner doors on its own (`doorApronOf`), as
 * the Reptile House's runs up into the mouth.
 */
export const ARCADE_KEEP_OFF = {
  minX: -ARCADE_HALF_X,
  maxX: ARCADE_HALF_X,
  minZ: ARCADE_BACK_Z,
  maxZ: ARCADE_FRAME_FRONT_Z,
} as const;

/**
 * **The upper storeys' drawn heights**, building-local — the screen housing's
 * top and the marquee's. Above the deck, so nothing a walker meets; they are
 * what a jetpack meets (`shell.ts`) and what the placeholder draws
 * (`arcadeAssets.ts`). The Artist's `arcade.glb` replaces both readings at
 * once when it lands; until then this is their one owner.
 */
export const ARCADE_DECK_TOP_Y = ARCADE_DECK_UNDERSIDE_Y + 0.6;
export const ARCADE_HOUSING_TOP_Y = 9.2;
export const ARCADE_MARQUEE_TOP_Y = 10.4;

// ---------------------------------------------------------------------------
// Inside
// ---------------------------------------------------------------------------

/** A point on the room's floor, room-local, and which way she faces there (`Player.facing` degrees). */
export interface ArcadeSpot {
  readonly what: string;
  readonly x: number;
  readonly z: number;
  readonly facing: number;
}

/** The walls' inner faces, room-local. */
export const ARCADE_ROOM_INNER_X = ARCADE_ROOM_HALF_X - ARCADE_ROOM_WALL_HALF;
export const ARCADE_ROOM_INNER_Z = ARCADE_ROOM_HALF_Z - ARCADE_ROOM_WALL_HALF;

/** The exit band's half-depth across the south wall's centre line — the library's figure. */
export const ARCADE_EXIT_BAND_HALF_ALONG = 0.6;

/**
 * **Where she is put down coming in**: 2.4 m in from the south wall's centre
 * line on the door's axis (1.8 m clear of the exit band, so she is never
 * pulled straight back out), facing up the room at Keeb-Kerb's cabinet.
 */
export const ARCADE_ARRIVAL: ArcadeSpot = { what: 'the arrival', x: 0, z: ARCADE_ROOM_HALF_Z - 2.4, facing: 180 };

/** How far in front of a cabinet's footprint she stands to play it: her radius and a hand's breadth. */
export const ARCADE_CABINET_STAND_OUT = PLAYER_RADIUS + 0.3;

/** A cabinet slot's yaw in radians (`Player.facing`: 0 looks along +Z). */
export function slotYaw(slot: ArcadeCabinetSlot): number {
  return (slot.facing * Math.PI) / 180;
}

/** Where she stands to play a cabinet, room-local, facing its screen. */
export function cabinetStand(slot: ArcadeCabinetSlot): ArcadeSpot {
  const yaw = slotYaw(slot);
  const out = ARCADE_CABINET_DEPTH / 2 + ARCADE_CABINET_STAND_OUT;
  return {
    what: `in front of cabinet ${slot.id}`,
    x: slot.x + Math.sin(yaw) * out,
    z: slot.z + Math.cos(yaw) * out,
    facing: (slot.facing + 180) % 360,
  };
}

/** The playable cabinet's slot — `dimensions.ts`'s `ARCADE_KEEB_SLOT_ID`, looked up once. */
export const ARCADE_KEEB_SLOT: ArcadeCabinetSlot = (() => {
  const slot = ARCADE_CABINET_SLOTS.find((candidate) => candidate.id === ARCADE_KEEB_SLOT_ID);
  if (!slot) throw new Error(`arcade/layout: no cabinet slot '${ARCADE_KEEB_SLOT_ID}' in dimensions.ts's ARCADE_CABINET_SLOTS`);
  return slot;
})();

/** Where she stands to play Keeb-Kerb — the `/keeb-kerb` link puts her here. */
export const ARCADE_KEEB_STAND: ArcadeSpot = cabinetStand(ARCADE_KEEB_SLOT);

/** A cabinet's footprint corners' half-extents, cabinet-local — the one collider shape every cabinet has. */
export const ARCADE_CABINET_HALF_X = ARCADE_CABINET_WIDTH / 2;
export const ARCADE_CABINET_HALF_Z = ARCADE_CABINET_DEPTH / 2;

/**
 * **Every spot a child must be able to stand on in the arcade** — the single
 * owner the put-down rule (`world/dismount.ts`) and `check:arcade`'s
 * reachability ask: the arrival, the doorway, and Keeb-Kerb's play spot. The
 * "coming soon" cabinets are dressing, and invite nobody to stand anywhere.
 */
export function arcadeStandSpots(): ArcadeSpot[] {
  return [
    ARCADE_ARRIVAL,
    { what: 'the doorway', x: 0, z: ARCADE_ROOM_INNER_Z - PLAYER_RADIUS, facing: 0 },
    ARCADE_KEEB_STAND,
  ];
}

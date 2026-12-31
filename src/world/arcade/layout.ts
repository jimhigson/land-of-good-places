import { PLAYER_RADIUS } from '../../core/constants';
import {
  ARCADE_BACK_Z,
  ARCADE_CABINET_DEPTH,
  ARCADE_CABINET_SLOTS,
  ARCADE_CABINET_WIDTH,
  ARCADE_DECK_FRONT_Z,
  ARCADE_DECK_HALF_X,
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
import { CLAW_MACHINE_HALF_X, CLAW_MACHINE_HALF_Z } from './clawMachineDimensions';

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
 * The plan rectangle the router keeps paths off — the body, the frame posts
 * and the deck that stands out over them, building-local. The vestibule is inside it: the
 * door's own apron runs in to the inner doors on its own (`doorApronOf`), as
 * the Reptile House's runs up into the mouth.
 */
export const ARCADE_KEEP_OFF = {
  minX: -ARCADE_DECK_HALF_X,
  maxX: ARCADE_DECK_HALF_X,
  minZ: ARCADE_BACK_Z,
  maxZ: ARCADE_DECK_FRONT_Z,
} as const;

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
    ARCADE_CLAW_STAND,
  ];
}

// ---------------------------------------------------------------------------
// The claw machine (#825)
// ---------------------------------------------------------------------------

/**
 * **Where the claw machine stands** — room-local, its glass front turned to
 * face `facing` (`Player.facing` degrees, the cabinets' convention: 0 faces
 * +Z, down the room towards the door and the camera). The Artist's
 * `clawMachineDimensions.ts` owns its shape in its own machine-local frame;
 * this owns only where that frame is put.
 *
 * East of the middle rather than on it: the room's middle line, x 0, is the
 * walk from the arrival up to Keeb-Kerb's cabinet, and a 2.8 m machine on it
 * would hide the one real game from the door. At x 3.6 its footprint (x 2.8
 * to 4.4) clears that walk, a body's width either side of it, by more than
 * two metres, and the east wall's free floor beyond it is left to the
 * Keeb-Kerb (#801).
 */
export const ARCADE_CLAW_MACHINE = { x: 3.6, z: 0, facing: 0 } as const;

/** The claw machine's yaw in radians (`Player.facing`: 0 looks along +Z). */
export const ARCADE_CLAW_YAW = (ARCADE_CLAW_MACHINE.facing * Math.PI) / 180;

/**
 * **Where she stands to play the claw machine** — in front of its control
 * ledge by the room's one rule for every machine in it
 * ({@link ARCADE_CABINET_STAND_OUT}: her radius and a hand's breadth past
 * the footprint), facing the glass. A member of {@link arcadeStandSpots}, so
 * the put-down rule, the reachability check and the Keeb-Kerb's
 * keep-outs (#801) all hear of it from the one owner.
 */
export const ARCADE_CLAW_STAND: ArcadeSpot = (() => {
  const out = CLAW_MACHINE_HALF_Z + ARCADE_CABINET_STAND_OUT;
  return {
    what: 'in front of the claw machine',
    x: ARCADE_CLAW_MACHINE.x + Math.sin(ARCADE_CLAW_YAW) * out,
    z: ARCADE_CLAW_MACHINE.z + Math.cos(ARCADE_CLAW_YAW) * out,
    facing: (ARCADE_CLAW_MACHINE.facing + 180) % 360,
  };
})();

/**
 * A point in the claw machine's own frame (`clawMachineDimensions.ts`'s:
 * origin on the floor at its footprint's middle, +Z out through the glass)
 * as room-local metres — `out` is written and returned.
 */
export function clawMachineToRoom(x: number, z: number, out: { x: number; z: number } = { x: 0, z: 0 }): { x: number; z: number } {
  const cos = Math.cos(ARCADE_CLAW_YAW);
  const sin = Math.sin(ARCADE_CLAW_YAW);
  out.x = ARCADE_CLAW_MACHINE.x + x * cos + z * sin;
  out.z = ARCADE_CLAW_MACHINE.z - x * sin + z * cos;
  return out;
}

// ---------------------------------------------------------------------------
// The floor, for things that are not her
// ---------------------------------------------------------------------------

/**
 * How far into the room from the inner face of the south wall the doorway is
 * kept clear, metres: the doorway's own stand spot and a stride beyond it, so
 * nothing loiters in the way out.
 */
export const ARCADE_DOOR_APRON_DEPTH = 1.6;

/** One patch of the room's floor that something other than her may not stand on, room-local. */
export type ArcadeKeepOut =
  | {
      readonly what: string;
      readonly shape: 'box';
      readonly x: number;
      readonly z: number;
      readonly halfX: number;
      readonly halfZ: number;
      /** Turned about its centre, `Player.facing` radians. */
      readonly yaw: number;
    }
  | { readonly what: string; readonly shape: 'disc'; readonly x: number; readonly z: number; readonly radius: number };

/**
 * **Where nothing that wanders the room may stand** (#799) — the one owner,
 * room-local, asked by the Keeb-Kerb (`wildKeebKerb.ts`) and the check
 * that catches it:
 *
 * - **every cabinet's footprint** (`ARCADE_CABINET_SLOTS`, the drawn and solid
 *   box each one is), and **the claw machine's** ({@link ARCADE_CLAW_MACHINE}
 *   and `clawMachineDimensions.ts`'s half-extents, the box its collider is in
 *   `clawMachine.ts`), because anything a child can see is solid, and a
 *   creature half inside a cabinet is the same lie as her walking through one;
 * - **the doorway**: the gap in the south wall, the exit band across it, and
 *   {@link ARCADE_DOOR_APRON_DEPTH} in front of it, so nothing loiters in the
 *   way out;
 * - **every spot she is invited to stand** ({@link arcadeStandSpots}, the
 *   single owner of those), as a disc of her own radius: nothing may ever be
 *   standing where she has to, so Keeb-Kerb's cabinet can always be played.
 *
 * Each is the patch itself; a body asking ({@link arcadeFloorClear}) keeps its
 * own radius off it.
 */
export function arcadeFloorKeepOuts(): ArcadeKeepOut[] {
  const doorFront = ARCADE_ROOM_INNER_Z - ARCADE_DOOR_APRON_DEPTH;
  const doorBack = ARCADE_ROOM_HALF_Z + ARCADE_EXIT_BAND_HALF_ALONG;
  return [
    ...ARCADE_CABINET_SLOTS.map(
      (slot): ArcadeKeepOut => ({
        what: `cabinet ${slot.id}`,
        shape: 'box',
        x: slot.x,
        z: slot.z,
        halfX: ARCADE_CABINET_HALF_X,
        halfZ: ARCADE_CABINET_HALF_Z,
        yaw: slotYaw(slot),
      }),
    ),
    {
      what: 'the claw machine',
      shape: 'box',
      x: ARCADE_CLAW_MACHINE.x,
      z: ARCADE_CLAW_MACHINE.z,
      halfX: CLAW_MACHINE_HALF_X,
      halfZ: CLAW_MACHINE_HALF_Z,
      yaw: ARCADE_CLAW_YAW,
    },
    {
      what: 'the doorway',
      shape: 'box',
      x: 0,
      z: (doorFront + doorBack) / 2,
      halfX: ARCADE_DOOR_HALF + 0.3,
      halfZ: (doorBack - doorFront) / 2,
      yaw: 0,
    },
    ...arcadeStandSpots().map(
      (spot): ArcadeKeepOut => ({ what: spot.what, shape: 'disc', x: spot.x, z: spot.z, radius: PLAYER_RADIUS }),
    ),
  ];
}

/**
 * **May a body of `radius` stand at room-local (`x`, `z`)?** Inside the walls'
 * inner faces by its radius, and its radius clear of every
 * {@link arcadeFloorKeepOuts} patch. Plan geometry only: a caller that wants
 * the room's colliders as well asks the physics world too.
 */
export function arcadeFloorClear(x: number, z: number, radius: number): boolean {
  if (Math.abs(x) > ARCADE_ROOM_INNER_X - radius || Math.abs(z) > ARCADE_ROOM_INNER_Z - radius) return false;
  for (const patch of ARCADE_FLOOR_KEEP_OUTS) {
    if (patch.shape === 'disc') {
      if (Math.hypot(x - patch.x, z - patch.z) < patch.radius + radius) return false;
      continue;
    }
    // Into the box's own frame, then the distance from the point to the box.
    const dx = x - patch.x;
    const dz = z - patch.z;
    const cos = Math.cos(patch.yaw);
    const sin = Math.sin(patch.yaw);
    const along = Math.abs(dx * cos - dz * sin) - patch.halfX;
    const across = Math.abs(dx * sin + dz * cos) - patch.halfZ;
    const outside = Math.hypot(Math.max(along, 0), Math.max(across, 0));
    if (Math.max(along, across) < 0 || outside < radius) return false;
  }
  return true;
}

/** {@link arcadeFloorKeepOuts}, built once: every input to it is a constant. */
const ARCADE_FLOOR_KEEP_OUTS: readonly ArcadeKeepOut[] = arcadeFloorKeepOuts();

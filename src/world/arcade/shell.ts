import { Vector3 } from 'three';
import type { BoxCollider, CollisionWorld } from '../Collision';
import type { BuildingFrame } from '../buildingFrame';
import type { PortalBand } from '../tapSpacing';
import { terrainHeight } from '../terrain';
import {
  ARCADE_BACK_Z,
  ARCADE_DECK_FRONT_Z,
  ARCADE_DECK_HALF_X,
  ARCADE_DECK_UNDERSIDE_Y,
  ARCADE_DOOR_HALF,
  ARCADE_DOOR_HEIGHT,
  ARCADE_FRONT_Z,
  ARCADE_HALF_X,
  ARCADE_ROOM_HALF_Z,
  ARCADE_TOP_Y,
} from './dimensions';
import {
  ARCADE_BODY,
  ARCADE_DECK_TOP_Y,
  ARCADE_HOUSING_TOP_Y,
  ARCADE_MARQUEE_TOP_Y,
  ARCADE_DOOR_LEAVES_Z,
  ARCADE_ENTRY_BAND_INNER_Z,
  ARCADE_ENTRY_BAND_OUTER_Z,
  ARCADE_EXIT_BAND_HALF_ALONG,
  ARCADE_FLOOR_Y,
  ARCADE_FRAME_POST,
  ARCADE_ORIGIN_X,
  ARCADE_ORIGIN_Z,
  ARCADE_VESTIBULE,
} from './layout';

/**
 * **The arcade's solids and doorways (#791)** — what is solid outside, where
 * the door is crossed going in, and where it is crossed going out.
 *
 * Everything outside is asked in the building's own leaning frame
 * (`buildingFrame.ts`, the library's): a box's centre is the world plan of a
 * building-local point at its foot, its turn is the frame's, and its top is
 * the world height of the drawn top above that foot.
 *
 * ## What is solid, and why it is boxes
 *
 * The contract's statement (`ARCADE_CONTRACT.md`, `layout.ts`'s
 * `ARCADE_BODY`, `ARCADE_VESTIBULE`, `ARCADE_FRAME_POST`): at child height,
 * the body box less the vestibule, and the door frame's two posts. Nothing
 * else stands below the deck's underside (4.4 m).
 *
 * Every piece is a **filled** box (`CollisionWorld.addBox`): no hollow middle
 * to be stuck in, and a mover that ends up inside one is pushed out. The body
 * less the vestibule is three of them — the back, and a wing either side of the
 * vestibule — so the vestibule itself is open ground she walks into, with the
 * inner doors at its back made solid by the back box's front face. Above the
 * body, the deck, the screen housing and the marquee are boxes **banded** from
 * their undersides, so a jetpack that rises past the deck meets the housing,
 * and nothing is drawn she can fly through.
 */

/** One solid of the building, building-local, with its drawn underside and top. */
interface ShellBox {
  readonly what: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** Building-local underside: `-Infinity` for one that stands on the ground. */
  readonly base: number;
  readonly top: number;
}

const DECK_TOP_Y = ARCADE_DECK_TOP_Y;
const HOUSING_TOP_Y = ARCADE_HOUSING_TOP_Y;
const MARQUEE_TOP_Y = ARCADE_MARQUEE_TOP_Y;

/**
 * **Every solid of the exterior, building-local.** The one list the colliders
 * are built from and `check:arcade` probes.
 */
export function arcadeShellBoxes(): readonly ShellBox[] {
  const body = ARCADE_BODY;
  const vest = ARCADE_VESTIBULE;
  const post = ARCADE_FRAME_POST;
  return [
    { what: 'the body, behind the inner doors', minX: body.minX, maxX: body.maxX, minZ: body.minZ, maxZ: vest.minZ, base: -Infinity, top: DECK_TOP_Y },
    { what: 'the body, west of the vestibule', minX: body.minX, maxX: vest.minX, minZ: vest.minZ, maxZ: body.maxZ, base: -Infinity, top: DECK_TOP_Y },
    { what: 'the body, east of the vestibule', minX: vest.maxX, maxX: body.maxX, minZ: vest.minZ, maxZ: body.maxZ, base: -Infinity, top: DECK_TOP_Y },
    { what: 'the east door-frame post', minX: post.minX, maxX: post.maxX, minZ: post.minZ, maxZ: post.maxZ, base: -Infinity, top: ARCADE_DOOR_HEIGHT + 0.52 },
    { what: 'the west door-frame post', minX: -post.maxX, maxX: -post.minX, minZ: post.minZ, maxZ: post.maxZ, base: -Infinity, top: ARCADE_DOOR_HEIGHT + 0.52 },
    // Over her head: the lintel over the vestibule, the deck's overhang, the
    // housing and the marquee — banded, so only a flier meets them.
    { what: 'the lintel over the vestibule', minX: vest.minX, maxX: vest.maxX, minZ: vest.minZ, maxZ: vest.maxZ, base: ARCADE_DOOR_HEIGHT, top: DECK_TOP_Y },
    { what: "the control deck's overhang", minX: -ARCADE_DECK_HALF_X, maxX: ARCADE_DECK_HALF_X, minZ: ARCADE_FRONT_Z, maxZ: ARCADE_DECK_FRONT_Z, base: ARCADE_DECK_UNDERSIDE_Y, top: DECK_TOP_Y },
    { what: 'the screen housing', minX: -ARCADE_HALF_X + 0.4, maxX: ARCADE_HALF_X - 0.4, minZ: ARCADE_BACK_Z, maxZ: ARCADE_FRONT_Z - 1.2, base: DECK_TOP_Y, top: HOUSING_TOP_Y },
    { what: 'the marquee', minX: -ARCADE_HALF_X, maxX: ARCADE_HALF_X, minZ: ARCADE_BACK_Z, maxZ: ARCADE_FRONT_Z - 0.8, base: HOUSING_TOP_Y, top: Math.min(MARQUEE_TOP_Y, ARCADE_TOP_Y) },
  ];
}

export interface ArcadeShellSolid {
  readonly what: string;
  readonly box: BoxCollider;
}

/**
 * Registers the exterior's solids with the collision world. A box's top (and
 * a banded one's underside) is the drawn one over the box's centre, measured
 * in the building's frame as a world height — `topIsAbsolute`, so the top is
 * solid to feet on the ground and a jump's apex is judged against the real
 * building.
 */
export function registerArcadeShellCollision(collision: CollisionWorld, frame: BuildingFrame): ArcadeShellSolid[] {
  const solids: ArcadeShellSolid[] = [];
  const origin = frame.foot(0, 0);
  const across = frame.foot(1, 0);
  // The world angle (from +X, the way `atan2(z, x)` measures it) of the
  // building's own +X: what `addBox` turns a box by.
  const yaw = Math.atan2(across.z - origin.z, across.x - origin.x);
  const at = new Vector3();
  collision.kinded('arcade walls', () => {
    for (const piece of arcadeShellBoxes()) {
      const cx = (piece.minX + piece.maxX) / 2;
      const cz = (piece.minZ + piece.maxZ) / 2;
      const centre = frame.foot(cx, cz);
      const top = frame.toWorld(cx, piece.top, cz, at).y;
      const base = piece.base === -Infinity ? -Infinity : frame.toWorld(cx, piece.base, cz, at).y;
      const box = collision.addBox(centre.x, centre.z, (piece.maxX - piece.minX) / 2, (piece.maxZ - piece.minZ) / 2, yaw, 0, top, false, true, base);
      solids.push({ what: piece.what, box });
    }
  });
  return solids;
}

/**
 * **How far to move the building along its own up so the door's threshold
 * meets the ground** — the vestibule is open ground she walks into, so its
 * front is set level with the lawn there and the paving runs in flat.
 */
export function arcadeBaseSink(frame: BuildingFrame): number {
  const at = frame.foot(0, ARCADE_FRONT_Z);
  return frame.toLocal(at.x, terrainHeight(at.x, at.z), at.z, new Vector3()).y;
}

/**
 * **How deep the body must run below its base** to meet the lowest ground
 * round its footprint, and a hand's breadth past it — the library's skirt
 * rule, so no gap opens under a corner the planet falls away from.
 */
export function arcadeSkirtDepth(frame: BuildingFrame): number {
  const local = new Vector3();
  let lowest = 0;
  const ground = (x: number, z: number): void => {
    const at = frame.foot(x, z);
    lowest = Math.min(lowest, frame.toLocal(at.x, terrainHeight(at.x, at.z), at.z, local).y);
  };
  for (let x = -ARCADE_HALF_X; x <= ARCADE_HALF_X + 1e-6; x += 0.5) {
    ground(x, ARCADE_BACK_Z);
    ground(x, ARCADE_FRONT_Z);
  }
  for (let z = ARCADE_BACK_Z; z <= ARCADE_FRONT_Z + 1e-6; z += 0.5) {
    ground(-ARCADE_HALF_X, z);
    ground(ARCADE_HALF_X, z);
  }
  return -lowest + 0.3;
}

/** The front door's band: the vestibule, from just out of the inner doors to just past the frame. World metres. */
export function arcadeEntryBand(frame: BuildingFrame): PortalBand {
  const inner = ARCADE_ENTRY_BAND_INNER_Z;
  const outer = ARCADE_ENTRY_BAND_OUTER_Z;
  const centre = frame.foot(0, (inner + outer) / 2);
  return {
    what: "the arcade's coin-door",
    centreX: centre.x,
    centreZ: centre.z,
    halfAlong: (outer - inner) / 2,
    halfAcross: ARCADE_DOOR_HALF,
    yaw: frame.yaw,
    y: frame.toWorld(0, 0, ARCADE_DOOR_LEAVES_Z).y,
    ownZoneId: ARCADE_ENTRANCE_ZONE,
  };
}

/** The south doorway's clear gap along X, room-local. */
export function arcadeDoorGap(): readonly [number, number] {
  return [-ARCADE_DOOR_HALF, ARCADE_DOOR_HALF];
}

/** The exit band on the room's south wall — crossing it is leaving. World metres. */
export function arcadeExitBand(): PortalBand {
  return {
    what: "the arcade's way out",
    centreX: ARCADE_ORIGIN_X,
    centreZ: ARCADE_ORIGIN_Z + ARCADE_ROOM_HALF_Z,
    halfAlong: ARCADE_EXIT_BAND_HALF_ALONG,
    halfAcross: ARCADE_DOOR_HALF + 0.3,
    yaw: 0,
    y: ARCADE_FLOOR_Y,
  };
}

/** The building's entrance zone's id — the band's own handle. */
export const ARCADE_ENTRANCE_ZONE = 'arcade-entrance';
/** The playable cabinet's zone id. */
export const ARCADE_KEEB_ZONE = 'arcade-keeb-kerb';

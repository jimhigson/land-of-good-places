import { Vector3 } from 'three';
import type { BuildingFrame } from '../buildingFrame';
import type { PortalBand } from '../tapSpacing';
import { terrainHeight } from '../terrain';
import {
  ARCADE_BACK_Z,
  ARCADE_DOOR_HALF,
  ARCADE_FRONT_Z,
  ARCADE_HALF_X,
  ARCADE_ROOM_HALF_Z,
} from './dimensions';
import {
  ARCADE_DOOR_LEAVES_Z,
  ARCADE_ENTRY_BAND_INNER_Z,
  ARCADE_ENTRY_BAND_OUTER_Z,
  ARCADE_EXIT_BAND_HALF_ALONG,
  ARCADE_FLOOR_Y,
  ARCADE_ORIGIN_X,
  ARCADE_ORIGIN_Z,
} from './layout';

/**
 * **The arcade's doorways (#791)** — where the door is crossed going in, and
 * where it is crossed going out — and how the building is set down on its
 * plot. Everything outside is asked in the building's own leaning frame
 * (`buildingFrame.ts`, the library's). What is solid is what is drawn
 * (`Arcade.ts`).
 */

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

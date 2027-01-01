import { Vector3 } from 'three';
import type { BuildingFrame } from '../buildingFrame';
import type { PortalBand } from '../tapSpacing';
import { terrainHeight } from '../terrain';
import { PENGUIN_ENTRY_HALF, PENGUIN_ENTRY_INNER_Z, PENGUIN_ENTRY_OUTER_Z, PENGUIN_EXIT_HALF_ALONG, PENGUIN_FLOOR_Y, PENGUIN_LEAVES_Z, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, PENGUIN_PORCH_FRONT_Z, PENGUIN_ROOM_DOOR_HALF, PENGUIN_ROOM_RADIUS } from './dimensions';

/** The building's own tap zone. */
export const PENGUIN_ENTRANCE_ZONE = 'penguin-house-entrance';

/** How far to move the building along its own up so the tunnel's floor meets the lawn she walks in from. */
export function penguinSink(frame: BuildingFrame): number {
  const at = frame.foot(0, PENGUIN_PORCH_FRONT_Z);
  return frame.toLocal(at.x, terrainHeight(at.x, at.z), at.z, new Vector3()).y;
}

/** The way in: the tunnel, walked through. World metres. */
export function penguinEntryBand(frame: BuildingFrame): PortalBand {
  const centre = frame.foot(0, (PENGUIN_ENTRY_INNER_Z + PENGUIN_ENTRY_OUTER_Z) / 2);
  return {
    what: "the Penguin House's front door",
    centreX: centre.x,
    centreZ: centre.z,
    halfAlong: (PENGUIN_ENTRY_OUTER_Z - PENGUIN_ENTRY_INNER_Z) / 2,
    halfAcross: PENGUIN_ENTRY_HALF,
    yaw: frame.yaw,
    y: frame.toWorld(0, 0, PENGUIN_LEAVES_Z).y,
    ownZoneId: PENGUIN_ENTRANCE_ZONE,
  };
}

/** The way out, in the room's south wall. World metres. */
export function penguinExitBand(): PortalBand {
  return {
    what: "the Penguin House's way out",
    centreX: PENGUIN_ORIGIN_X,
    centreZ: PENGUIN_ORIGIN_Z + PENGUIN_ROOM_RADIUS + 0.3,
    halfAlong: PENGUIN_EXIT_HALF_ALONG,
    halfAcross: PENGUIN_ROOM_DOOR_HALF + 0.3,
    yaw: 0,
    y: PENGUIN_FLOOR_Y,
  };
}

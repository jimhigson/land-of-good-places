import { Vector3 } from 'three';
import type { BuildingFrame } from '../buildingFrame';
import type { PortalBand } from '../tapSpacing';
import { terrainHeight } from '../terrain';
import { PLANETARIUM_LEAVES_Z, PLANETARIUM_PORCH_FRONT_Z, PLANETARIUM_ROOM_DOOR_HALF, PLANETARIUM_ROOM_RADIUS } from './dimensions';
import {
  PLANETARIUM_ENTRY_HALF,
  PLANETARIUM_ENTRY_INNER_Z,
  PLANETARIUM_ENTRY_OUTER_Z,
  PLANETARIUM_EXIT_HALF_ALONG,
  PLANETARIUM_FLOOR_Y,
  PLANETARIUM_ORIGIN_X,
  PLANETARIUM_ORIGIN_Z,
} from './layout';

/** The building's own tap zone. */
export const PLANETARIUM_ENTRANCE_ZONE = 'planetarium-entrance';

/** How far to move the building along its own up so the porch's floor meets the lawn she walks in from. */
export function planetariumSink(frame: BuildingFrame): number {
  const at = frame.foot(0, PLANETARIUM_PORCH_FRONT_Z);
  return frame.toLocal(at.x, terrainHeight(at.x, at.z), at.z, new Vector3()).y;
}

/** The way in: the porch, crossed. World metres. */
export function planetariumEntryBand(frame: BuildingFrame): PortalBand {
  const centre = frame.foot(0, (PLANETARIUM_ENTRY_INNER_Z + PLANETARIUM_ENTRY_OUTER_Z) / 2);
  return {
    what: "the planetarium's front door",
    centreX: centre.x,
    centreZ: centre.z,
    halfAlong: (PLANETARIUM_ENTRY_OUTER_Z - PLANETARIUM_ENTRY_INNER_Z) / 2,
    halfAcross: PLANETARIUM_ENTRY_HALF,
    yaw: frame.yaw,
    y: frame.toWorld(0, 0, PLANETARIUM_LEAVES_Z).y,
    ownZoneId: PLANETARIUM_ENTRANCE_ZONE,
  };
}

/** The way out, in the room's south wall. World metres. */
export function planetariumExitBand(): PortalBand {
  return {
    what: "the planetarium's way out",
    centreX: PLANETARIUM_ORIGIN_X,
    centreZ: PLANETARIUM_ORIGIN_Z + PLANETARIUM_ROOM_RADIUS + 0.3,
    halfAlong: PLANETARIUM_EXIT_HALF_ALONG,
    halfAcross: PLANETARIUM_ROOM_DOOR_HALF + 0.3,
    yaw: 0,
    y: PLANETARIUM_FLOOR_Y,
  };
}

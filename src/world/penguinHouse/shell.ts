import type { PortalBand } from '../tapSpacing';
import { PENGUIN_EXIT_HALF_ALONG, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, PENGUIN_ROOM_DOOR_HALF, PENGUIN_ROOM_RADIUS } from './dimensions';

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

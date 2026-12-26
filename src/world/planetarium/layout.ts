import { PLAYER_RADIUS } from '../../core/constants';
import {
  PLANETARIUM_DOOR_HALF,
  PLANETARIUM_LEAVES_Z,
  PLANETARIUM_PORCH_FRONT_Z,
  PLANETARIUM_ROOM_DOOR_HALF,
  PLANETARIUM_ROOM_RADIUS,
  SEAT_HALF_DEPTH,
} from './dimensions';

/**
 * **Where the planetarium's room is, its doors, and its seats** — a leaf, so
 * the park's plan, `spaces.ts` and the checks can read it without the building.
 *
 * The room is a space of its own at a far origin, as the arcade's is: 600 m
 * from the library's and 671 m from the arcade's, its nearest two.
 */
export const PLANETARIUM_ORIGIN_X = -600;
export const PLANETARIUM_ORIGIN_Z = -1200;
export const PLANETARIUM_FLOOR_Y = 0;
/** How far from the origin still counts as being in it (`spaces.ts`): the library's figure. */
export const PLANETARIUM_SPACE_RADIUS = 70;
/** The soft edge, past the walls. */
export const PLANETARIUM_PLAY_RADIUS = 14;

/** The band in the porch that takes her in, building-local z. */
export const PLANETARIUM_ENTRY_INNER_Z = PLANETARIUM_LEAVES_Z + 0.3;
export const PLANETARIUM_ENTRY_OUTER_Z = PLANETARIUM_PORCH_FRONT_Z + 0.2;
export const PLANETARIUM_ENTRY_HALF = PLANETARIUM_DOOR_HALF;
export const PLANETARIUM_EXIT_HALF_ALONG = 0.6;

/** A place on the room's floor, and which way she faces there (`Player.facing`, degrees). */
export interface PlanetariumSpot {
  readonly what: string;
  readonly x: number;
  readonly z: number;
  readonly facing: number;
}

export const PLANETARIUM_ARRIVAL: PlanetariumSpot = { what: 'the arrival', x: 0, z: PLANETARIUM_ROOM_RADIUS - 2, facing: 180 };

/** The rings of seats: how far out, and where in each quarter of the circle, degrees from its middle. The four ways in between are the aisles. */
const RINGS: readonly { readonly radius: number; readonly turns: readonly number[] }[] = [
  { radius: 4.2, turns: [-20, 0, 20] },
  { radius: 6.75, turns: [-25, -12.5, 0, 12.5, 25] },
];

export interface PlanetariumSeat {
  readonly id: string;
  /** Its middle, room-local. */
  readonly x: number;
  readonly z: number;
  /** Which way whoever sits in it faces: the projector. Radians, `Player.facing`'s. */
  readonly yaw: number;
  /** Where she stands to sit down in it. */
  readonly standX: number;
  readonly standZ: number;
}

export const PLANETARIUM_SEATS: readonly PlanetariumSeat[] = RINGS.flatMap(({ radius, turns }, ring) =>
  [45, 135, 225, 315].flatMap((quarter) =>
    turns.map((turn, i): PlanetariumSeat => {
      const at = ((quarter + turn) * Math.PI) / 180;
      const out = { x: Math.sin(at), z: Math.cos(at) };
      const stand = radius - SEAT_HALF_DEPTH - PLAYER_RADIUS - 0.05;
      return {
        id: `${ring + 1}-${quarter}-${i + 1}`,
        x: out.x * radius,
        z: out.z * radius,
        yaw: Math.atan2(-out.x, -out.z),
        standX: out.x * stand,
        standZ: out.z * stand,
      };
    }),
  ),
);

/** Just outside the door: where a child on her way out is gone, and one coming in starts from. */
export const PLANETARIUM_LOBBY = { x: 0, z: PLANETARIUM_ROOM_RADIUS + 1.2 } as const;

/** Who has a seat already (`Audience.ts`): a child who stays, one who comes and goes, or a pet beside its child. */
export type SeatTaker = 'child' | 'comer' | 'pet';

/**
 * The seats that are taken when she comes in, as places in
 * {@link PLANETARIUM_SEATS}: 19 of the 32. The free ones are mostly those
 * nearest the door, on both sides of it and in both rings.
 */
export const PLANETARIUM_TAKEN: readonly { readonly seat: number; readonly by: SeatTaker }[] = (
  [
    // The inner ring, a quarter at a time: the first is on the right of the door, the last on its left.
    [2, 'child'],
    [3, 'child'], [4, 'child'],
    [6, 'child'], [7, 'pet'], [8, 'comer'],
    [9, 'child'],
    // The outer ring.
    [15, 'child'], [16, 'pet'],
    [17, 'child'], [18, 'child'], [20, 'comer'], [21, 'child'],
    [22, 'child'], [23, 'child'], [24, 'pet'], [25, 'child'],
    [27, 'comer'], [28, 'child'],
  ] as const
).map(([seat, by]) => ({ seat, by }));

/** Every spot she must be able to stand on in here: the put-down rule and the checks ask this. */
export function planetariumStandSpots(): PlanetariumSpot[] {
  return [
    PLANETARIUM_ARRIVAL,
    { what: 'the doorway', x: 0, z: PLANETARIUM_ROOM_RADIUS - PLAYER_RADIUS, facing: 0 },
    ...PLANETARIUM_SEATS.map((seat) => ({ what: `in front of seat ${seat.id}`, x: seat.standX, z: seat.standZ, facing: (seat.yaw * 180) / Math.PI })),
  ];
}

/** The wall's straight pieces, each from one angle round to the next, but for the doorway's. */
export const WALL_PIECES = 48;
export function wallPieces(): { readonly from: number; readonly to: number }[] {
  // The doorway is the pieces round +Z that its half-width touches.
  const step = (Math.PI * 2) / WALL_PIECES;
  const door = Math.ceil(Math.asin(PLANETARIUM_ROOM_DOOR_HALF / PLANETARIUM_ROOM_RADIUS) / step - 1e-6);
  return Array.from({ length: WALL_PIECES - 2 * door }, (_, i) => ({ from: (door + i) * step, to: (door + i + 1) * step }));
}

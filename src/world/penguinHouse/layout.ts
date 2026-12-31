import { CAMERA_FACING_YAW, PLAYER_RADIUS } from '../../core/constants';
import { PENGUIN_DOOR_HALF, PENGUIN_LEAVES_Z, PENGUIN_PORCH_FRONT_Z } from './dimensions';

/**
 * **Where the Penguin House's room is and what stands where in it** — a leaf of
 * numbers, so `spaces.ts`, the models' build (`scripts/sculpt-penguin-house.mts`)
 * and the checks read it without the room.
 *
 * The room is laid out **as the camera sees it**: +X to the right of the
 * picture, +Z towards the camera, metres from its middle. The whole of it is
 * then turned by the camera's own yaw ({@link toRoom}), so the penguins are at
 * the back of the picture, the people at the front, and nothing hides the slide.
 */
export const PENGUIN_ORIGIN_X = 600;
export const PENGUIN_ORIGIN_Z = -1200;
export const PENGUIN_FLOOR_Y = 0;
/** How far from the origin still counts as being in it (`spaces.ts`): the library's figure. */
export const PENGUIN_SPACE_RADIUS = 70;

export const PENGUIN_ROOM_RADIUS = 15;
/** The soft edge, past the walls. */
export const PENGUIN_PLAY_RADIUS = PENGUIN_ROOM_RADIUS + 5;
/** Over the top of the ice hill, with room for a jump on it. */
export const PENGUIN_WALL_HEIGHT = 9;
export const PENGUIN_ROOM_DOOR_HALF = 1.5;
export const PENGUIN_ROOM_DOOR_HEIGHT = 3.2;

/** A place in the room as the camera sees it. */
export interface Spot {
  readonly x: number;
  readonly z: number;
}

const C = Math.cos(CAMERA_FACING_YAW);
const S = Math.sin(CAMERA_FACING_YAW);
/** From the picture's frame to the room's own (+X east, +Z south). */
export const toRoom = (x: number, z: number): Spot => ({ x: x * C + z * S, z: -x * S + z * C });
/** And back. */
export const toPicture = (x: number, z: number): Spot => ({ x: x * C - z * S, z: x * S + z * C });

// ------------------------------------------------------------------ the wall

/** The low wall of ice between people and penguins: part of a ring round a middle far behind it. */
export const FENCE_MIDDLE_Z = -17;
export const FENCE_RADIUS = 19;
/** Too high to step over (0.62), low enough to hop onto (1.28). */
export const FENCE_HEIGHT = 0.85;
export const FENCE_HALF = 0.2;
/** Whether a place is on the penguins' side, by at least `clear` metres. */
export const amongPenguins = (x: number, z: number, clear = 0): boolean => Math.hypot(x, z - FENCE_MIDDLE_Z) < FENCE_RADIUS - FENCE_HALF - clear;
/** The wall's line at a given x. */
export const fenceZ = (x: number, radius = FENCE_RADIUS): number => FENCE_MIDDLE_Z + Math.sqrt(radius * radius - x * x);

// ------------------------------------------------------------------ the pool

export const POOL = { x: -4, z: -3, halfX: 4.3, halfZ: 2.8, depth: 0.6, water: 0.1 } as const;
/** The bowl is part of a big flat egg, whose middle is this far over the floor. */
export const POOL_EGG_OVER = 1.4;

/** How deep the bowl is at a place, metres; nothing outside it. */
export function poolDepth(x: number, z: number): number {
  const high = POOL_EGG_OVER + POOL.depth;
  const rim = Math.sqrt(1 - (POOL_EGG_OVER / high) ** 2);
  const out = Math.hypot((x - POOL.x) / POOL.halfX, (z - POOL.z) / POOL.halfZ) * rim;
  return out >= rim ? 0 : high * Math.sqrt(1 - out * out) - POOL_EGG_OVER;
}

// ----------------------------------------------------------------- the slide

/**
 * The spiral: from the back of the hill, clockwise as seen from above, out by
 * {@link SLIDE.perTurn} and down by {@link SLIDE.dropPerTurn} each turn.
 */
export const SLIDE = {
  x: 5.5,
  z: -6.6,
  top: 5,
  radius: 1.7,
  perTurn: 2,
  turns: 1.5,
  dropPerTurn: 3.03,
  /** The run-out: straight on to the left, down to this over the water's edge. */
  endX: -0.1,
  endHeight: 0.1,
} as const;
/** The trough's section: how high its ice is over its bottom, so far out from the middle, metres. */
export const TROUGH: readonly (readonly [number, number])[] = [[0.34, 0.03], [0.64, 0.15], [0.82, 0.4]];
export function troughFloor(across: number): number {
  let [out, up] = [0, 0];
  for (const [x, y] of TROUGH) {
    if (Math.abs(across) <= x) return up + ((y - up) * (Math.abs(across) - out)) / (x - out);
    [out, up] = [x, y];
  }
  return up;
}
/** The floor of the trough where it leaves the spiral. */
export const SLIDE_FOOT = SLIDE.top - SLIDE.turns * SLIDE.dropPerTurn;

/** The steps of ice up to the top, from the left; and the way across to the slide. */
export const STEPS = { count: 15, tread: 0.42, topX: 0.9, z: SLIDE.z - SLIDE.radius, half: 0.8 } as const;
export const STEPS_FOOT_X = STEPS.topX - STEPS.count * STEPS.tread;

/** The bottom of the trough, point by point from the top into the pool, in the picture's frame. */
export function slidePath(): { readonly x: number; readonly y: number; readonly z: number }[] {
  const points: { x: number; y: number; z: number }[] = [];
  const per = 24;
  for (let i = 0; i <= SLIDE.turns * per; i += 1) {
    const t = i / per;
    const r = SLIDE.radius + SLIDE.perTurn * t;
    const a = t * Math.PI * 2;
    points.push({ x: SLIDE.x + Math.sin(a) * r, y: SLIDE.top - SLIDE.dropPerTurn * t, z: SLIDE.z - Math.cos(a) * r });
  }
  const last = points[points.length - 1]!;
  for (let i = 1; i <= 6; i += 1) points.push({ x: last.x + ((SLIDE.endX - last.x) * i) / 6, y: last.y + ((SLIDE.endHeight - last.y) * i) / 6, z: last.z });
  return points;
}

// --------------------------------------------------------------- the doorways

/** Which way out of the middle the doorway is, radians in the picture's frame, from +Z towards +X: the room's south. */
export const DOOR_TURN = -CAMERA_FACING_YAW;

/** The band in the tunnel that takes her in, building-local z. */
export const PENGUIN_ENTRY_INNER_Z = PENGUIN_LEAVES_Z + 0.3;
export const PENGUIN_ENTRY_OUTER_Z = PENGUIN_PORCH_FRONT_Z + 0.2;
export const PENGUIN_ENTRY_HALF = PENGUIN_DOOR_HALF;
export const PENGUIN_EXIT_HALF_ALONG = 0.6;

/** A place on the room's own floor (+X east, +Z south), and which way she faces there (`Player.facing`, degrees). */
export interface PenguinSpot extends Spot {
  readonly what: string;
  readonly facing: number;
  /** Not on the floor: how high. */
  readonly y?: number;
}

const spot = (what: string, x: number, z: number, facing: number, y?: number): PenguinSpot => ({
  what,
  ...toRoom(x, z),
  facing: facing + (CAMERA_FACING_YAW * 180) / Math.PI,
  ...(y === undefined ? {} : { y }),
});

export const PENGUIN_ARRIVAL: PenguinSpot = { what: 'the arrival', x: 0, z: PENGUIN_ROOM_RADIUS - 2.2, facing: 180 };

/** The fish bucket, up against the wall; she throws from beside it. */
export const BUCKET: Spot = { x: 1.2, z: fenceZ(1.2) + 0.65 };
export const FEED_SPOT: PenguinSpot = spot('the bucket', 0, fenceZ(0) + FENCE_HALF + PLAYER_RADIUS + 0.35, 180);
/** At the top of the ice steps, looking along to the slide. */
export const SLIDE_TOP_SPOT: PenguinSpot = spot('the top of the ice slide', STEPS.topX + 0.9, STEPS.z, 90, SLIDE.top);
/** By the wall where the slide is best seen from. */
export const SLIDE_LOOK_SPOT: PenguinSpot = spot('beside the slide', 4.5, fenceZ(4.5) + 1.2, 180);

/** Every spot she must be able to stand on: the put-down rule and the checks ask this. */
export function penguinStandSpots(): PenguinSpot[] {
  return [
    PENGUIN_ARRIVAL,
    { what: 'the doorway', x: 0, z: PENGUIN_ROOM_RADIUS - PLAYER_RADIUS, facing: 0 },
    FEED_SPOT,
    SLIDE_LOOK_SPOT,
  ];
}

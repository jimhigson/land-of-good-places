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
/** The igloo closes over them: this is the outside of its top. */
export const PENGUIN_WALL_HEIGHT = 16.7;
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

export const POOL = { x: -4, z: -3, halfX: 4.3, halfZ: 2.8, depth: 0.6, water: 0.03 } as const;
/** The bowl is part of a big flat egg, whose middle is this far over the floor. */
export const POOL_EGG_OVER = 1.4;

/** How deep the bowl is at a place, metres; nothing outside it. */
export function poolDepth(x: number, z: number): number {
  const high = POOL_EGG_OVER + POOL.depth;
  const rim = Math.sqrt(1 - (POOL_EGG_OVER / high) ** 2);
  const out = Math.hypot((x - POOL.x) / POOL.halfX, (z - POOL.z) / POOL.halfZ) * rim;
  return out >= rim ? 0 : high * Math.sqrt(1 - out * out) - POOL_EGG_OVER;
}

/** How much of the bowl's half width its water has, that far down in it. */
const POOL_WET = ((): number => {
  const high = POOL_EGG_OVER + POOL.depth;
  return Math.sqrt(1 - ((POOL_EGG_OVER + POOL.water) / high) ** 2) / Math.sqrt(1 - (POOL_EGG_OVER / high) ** 2);
})();
/** The pool's water: a flat oval, as wide as it is wet. */
export const POOL_WATER = { x: POOL.x, z: POOL.z, halfX: POOL.halfX * POOL_WET, halfZ: POOL.halfZ * POOL_WET } as const;

/**
 * **The sheet of shallow water** (Jim, 31 December 2026: *"one big surface"*, and
 * then *"there aren't as many reflective floors, which needs fixing"*): nearly half
 * of the floor there is to walk on, on both sides of the wall of ice. It is cut into
 * the ice this deep, its water level with the pool's, so that one mirror does for
 * both. Its edge is a smooth line through these places, and there are islands of
 * ice in it, where the bucket and the snow machine stand.
 */
export const SHEET_DEPTH = 0.075;
type Through = readonly (readonly [number, number])[];
const PER_STRETCH = 5;
/** The smooth line round through these places. */
const roundThrough = (places: Through): readonly Spot[] => places.flatMap((_, i) => {
  const [a, b, c, d] = [-1, 0, 1, 2].map((k) => places[(i + k + places.length) % places.length]!) as [readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number]];
  return Array.from({ length: PER_STRETCH }, (_unused, k) => {
    const t = k / PER_STRETCH;
    const on = (n: 0 | 1): number => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t);
    return { x: on(0), z: on(1) };
  });
});
/** Its edge, place by place. */
export const SHEET = roundThrough([
  [10, 9.8], [7.6, 10.5], [5, 10.2], [2.8, 11.2], [0.6, 12.3], [-1.8, 11.4], [-3, 9.4], [-4.8, 7.7], [-7.4, 6.2], [-9.8, 5], [-12.4, 4.4], [-13.8, 1.8], [-13.9, -1.6], [-13.2, -5], [-11.6, -8.2], [-9.4, -9.2],
  [-7.2, -8.8], [-6.2, -7.2], [-4, -6.9], [-1.8, -6.8], [-2.2, -6.1], [-4, -6.3], [-6.8, -5.7], [-8.6, -4.2], [-8.9, -2.6], [-8, -0.9], [-6, 0.05], [-4, 0.35], [-1.8, 0.2], [0, -0.45],
  [2, -0.55], [4.4, -0.55], [6.6, -0.75], [8.4, -1.5], [10.2, -2.9], [11.8, -2.6], [13.4, -1.2], [13.9, 1], [13.2, 3.6], [11.9, 5], [10.4, 4.7], [8.6, 4.6], [6.8, 5.6], [6, 7.6], [7, 9.3],
]);
export const ISLANDS = [
  roundThrough([[-0.6, 3], [0.6, 4.2], [2.4, 4.8], [4.4, 4.4], [5, 2.8], [4, 1.8], [2, 1.5], [0.2, 1.8]]),
  roundThrough([[8.3, 2.9], [8.7, 3.8], [9.6, 4], [10.5, 3.4], [10.5, 2.4], [9.6, 1.8], [8.7, 2]]),
];
const within = (edge: readonly Spot[], x: number, z: number): boolean => {
  let odd = false;
  for (let i = 0, j = edge.length - 1; i < edge.length; j = i, i += 1) {
    const [a, b] = [edge[i]!, edge[j]!];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) odd = !odd;
  }
  return odd;
};
export const onSheet = (x: number, z: number): boolean => within(SHEET, x, z) && !ISLANDS.some((island) => within(island, x, z));
export const inWater = (x: number, z: number): boolean => Math.hypot((x - POOL_WATER.x) / POOL_WATER.halfX, (z - POOL_WATER.z) / POOL_WATER.halfZ) < 1 || onSheet(x, z);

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
/**
 * Its outer side goes on up past upright, as a bobsleigh's run does: at 10 m/s
 * round so small a bend she lies nearly on her side. So high over the trough's
 * bottom, metres, `by` so many turns round from the top, its rim `lip` in over
 * her; it sinks again on the straight.
 */
export const BANK = { out: 0.98, low: 0.5, high: 1.4, by: 0.14, lip: 0.14 } as const;
/**
 * How fast the ice is, for her and for the penguins (Jim, 31 December 2026:
 * *"slide still needs to be faster - about double current speed"*). Its friction
 * and the air's drag per metre are next to nothing, and falling the whole of its
 * height gives 9.8 m/s at the very end, and half that on the way: so it carries
 * whoever is on it along besides, this hard (m/s²) up to this fast (m/s).
 */
export const SLIDE_ICE = { friction: 0.002, air: 0.004, push: 13, pushBelow: 10.6 } as const;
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

// ------------------------------------------------------------- the icy floor

/**
 * **How much grip the floor gives** (Jim, 31 December 2026: *"Make the floors here
 * generally low friction to give a sliding feel"*): this share of what the ground
 * gives everywhere else, both to get going and to stop. 1 is no ice at all.
 */
export const FLOOR_GRIP = 0.5;
/** Within this of the way out, and of the stall, the snow is trodden: nobody is carried out of the door or past the counter, metres. */
const TRODDEN = 2.8;
/** The grip at a place in the picture's frame, `up` over the floor: the ice is the floor's own, and not the steps' nor the pool's. */
export function gripAt({ x, z }: Spot, up: number): number {
  if (up > 0.12 || up < -0.1) return 1;
  const door = toPicture(PENGUIN_ARRIVAL.x, PENGUIN_ARRIVAL.z);
  return Math.min(Math.hypot(x - door.x, z - door.z), Math.hypot(x - STALL.x, z - STALL.z)) < TRODDEN ? 1 : FLOOR_GRIP;
}

// ----------------------------------------------------------------- the igloo

/** How high its top would be, if it closed: an egg on end. */
export const IGLOO_TOP = 16;
/** How far its inner face is from the middle of the floor, looking up so far, radians. */
export const iglooRadius = (up: number): number => 1 / Math.hypot(Math.cos(up) / PENGUIN_ROOM_RADIUS, Math.sin(up) / IGLOO_TOP);

/**
 * **The wall is of cut blocks of snow, this thick** (Jim, 31 December 2026: *"solid
 * blocks, not just one surface, with the wall edge visible"*). The hall is a doll's
 * house: at the back its courses close in over the penguins, and they come down in
 * steps, of whole blocks, to one low course round the side the camera looks in from.
 */
export const WALL_THICK = 0.62;
/** Out past the wall, the ice the whole of it stands on, metres. */
export const GROUND_RADIUS = PENGUIN_ROOM_RADIUS + WALL_THICK + 0.4;
/** The lowest course, and each over it: radians up, seen from the middle of the floor. */
export const COURSE = { first: 0.058, each: 0.086, all: 11 } as const;
/** How many courses there are, so far `round` from the back. */
export function coursesAt(round: number): number {
  const turn = Math.abs(((round + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  const door = Math.abs(((round - DOOR_ROUND + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  const back = turn < 1 ? COURSE.all : COURSE.all - ((turn - 1) / 0.95) * (COURSE.all - 1);
  // Up again to the arch over the way out.
  return Math.max(1, Math.round(back), door < 0.3 ? 2 : 1);
}
/** The way out, round as a block's place is told. */
const DOOR_ROUND = Math.PI - CAMERA_FACING_YAW;

/** One block: each its own width, a little further in or out than the next, and a little askew. */
export interface SnowBlock {
  /** Its middle: round from the back of the picture, anticlockwise from above, and up; radians from the middle of the floor. */
  readonly round: number;
  readonly up: number;
  /** Half its width at its foot and at its head, and half its height, metres. */
  readonly low: number;
  readonly high: number;
  readonly half: number;
  /** Further from the middle of the room than it might be, metres; and askew, degrees. */
  readonly back: number;
  readonly askew: number;
  /** In the broad middle of the wall, with blocks all round it: only its face is ever seen. */
  readonly inside: boolean;
}
const BLOCK_WIDE = 2.5;

export function iglooBlocks(): SnowBlock[] {
  const blocks: SnowBlock[] = [];
  let seed = 0.37;
  const chance = (): number => (seed = (seed * 997.13 + 0.7131) % 1) * 2 - 1;
  for (let course = 0; course < COURSE.all; course += 1) {
    // The first goes in under the floor.
    const from = course === 0 ? -0.02 : COURSE.first + COURSE.each * (course - 1);
    const tall = course === 0 ? COURSE.first - from : COURSE.each;
    const up = from + tall / 2;
    const far = iglooRadius(up);
    const many = Math.round((Math.PI * 2 * far * Math.cos(up)) / BLOCK_WIDE);
    const widths = Array.from({ length: many }, () => 1 + 0.15 * chance());
    const whole = widths.reduce((sum, one) => sum + one, 0);
    // No joint over a joint.
    let gone = (course * 0.5 * Math.PI * 2) / many;
    for (const one of widths) {
      const wide = (one / whole) * Math.PI * 2;
      const round = (gone + wide / 2) % (Math.PI * 2);
      gone += wide;
      const [back, askew] = [0.028 * chance(), 0.55 * chance()];
      if (course >= coursesAt(round)) continue;
      const across = (at: number): number => (iglooRadius(at) * Math.cos(at) * wide) / 2;
      const beside = [-0.75, 0, 0.75].map((k) => round + k * wide);
      const inside = course > 0 && beside.every((at) => coursesAt(at) > course + 1);
      blocks.push({ inside, round, up, low: across(from), high: across(from + tall), half: (far * tall) / 2, back, askew });
    }
  }
  return blocks;
}

/** Icicles, hanging from the courses that lean in: round, up (as a block's), and how long, metres. */
export const ICICLES: readonly { readonly round: number; readonly up: number; readonly long: number }[] = [
  [0.9, 0.6, 0.9], [0.81, 0.68, 0.6], [0.52, 0.7, 1.1], [0.46, 0.63, 0.7], [0.14, 0.66, 0.8], [0.09, 0.74, 1.2], [-0.01, 0.69, 0.6],
  [-0.32, 0.7, 1], [-0.4, 0.62, 0.65], [-0.68, 0.66, 1.15], [-0.76, 0.72, 0.7], [-0.97, 0.6, 0.8],
].map(([round, up, long]) => ({ round: round!, up: up!, long: long! }));
/** A place on the igloo's face, in the picture's frame. */
export function onIgloo(round: number, up: number): { readonly x: number; readonly y: number; readonly z: number } {
  const far = iglooRadius(up);
  return { x: -Math.sin(round) * Math.cos(up) * far, y: Math.sin(up) * far, z: -Math.cos(round) * Math.cos(up) * far };
}
/** How high the igloo is over a place on the floor. */
export const iglooOver = (x: number, z: number): number => IGLOO_TOP * Math.sqrt(Math.max(0, 1 - (x * x + z * z) / PENGUIN_ROOM_RADIUS ** 2));

// ------------------------------------------------------------- on the floor

/** A snow machine: how far up it blows, how high its axle is, and how far from that its mouth. */
export const SNOW_MACHINE = { up: (58 * Math.PI) / 180, axle: 1.02, muzzle: 0.78 } as const;
/** Where they stand and which way they blow, from +Z towards +X: one by the wall of ice, one at the front, and the snow of the two comes down over all of the hall. */
export const SNOW_MACHINES: readonly (Spot & { readonly turn: number })[] = [{ x: 9.4, z: 2.9, turn: (-128 * Math.PI) / 180 }, { x: -5.8, z: 12.4, turn: (158 * Math.PI) / 180 }];

/** The ice chairs, in a row that looks at the penguins; far enough apart for a wheelchair to stop between, or go through. */
export const CHAIR = { half: 0.46, deep: 0.42, back: 1.02 } as const;
export const CHAIRS: readonly (Spot & { readonly turn: number })[] = [-3.4, -0.9, 1.6, 4.1].map((x) => {
  const z = 6.9 - Math.abs(x - 0.3) * 0.14;
  // Each looks at the pool and the end of the slide.
  return { x, z, turn: Math.atan2(0.6 - x, -4 - z) };
});

/**
 * The stall, on the people's side to the right: the middle of its counter's body,
 * and which way it looks (from +Z towards +X, radians), out at her and the camera.
 * It has a place `half` either way along it and `deep` before and behind, and she
 * stands {@link STALL.front} before its middle.
 */
export const STALL = { x: 9.3, z: 6.7, turn: -0.5, half: 1.7, deep: 0.9, front: 1.75 } as const;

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
/** Where the zoo keeper stands, their back to the wall and out of the feeding picture; and which way they look. */
export const ZOO_KEEPER = { x: 3.1, z: fenceZ(3.1) + 1.15, turn: -0.25 } as const;
/** Beside the zoo keeper, so that what they do is between the two of them for the camera. */
export const KEEPER_SPOT: PenguinSpot = spot('the zoo keeper', ZOO_KEEPER.x + 2, ZOO_KEEPER.z + 1.7, 230);
/** At the top of the ice steps, looking along to the slide. */
export const SLIDE_TOP_SPOT: PenguinSpot = spot('the top of the ice slide', STEPS.topX + 0.9, STEPS.z, 90, SLIDE.top);
/** By the wall where the slide is best seen from. */
export const SLIDE_LOOK_SPOT: PenguinSpot = spot('beside the slide', 5.2, fenceZ(5.2) + 1.2, 180);

/** Every spot she must be able to stand on: the put-down rule and the checks ask this. */
export function penguinStandSpots(): PenguinSpot[] {
  return [
    PENGUIN_ARRIVAL,
    { what: 'the doorway', x: 0, z: PENGUIN_ROOM_RADIUS - PLAYER_RADIUS, facing: 0 },
    FEED_SPOT,
    SLIDE_LOOK_SPOT,
    KEEPER_SPOT,
    // Before each chair, where she walks to and gets up.
    ...CHAIRS.map(({ x, z, turn }, i) => spot(`before ice chair ${i + 1}`, x + Math.sin(turn) * (CHAIR.deep + PLAYER_RADIUS), z + Math.cos(turn) * (CHAIR.deep + PLAYER_RADIUS), 180)),
  ];
}

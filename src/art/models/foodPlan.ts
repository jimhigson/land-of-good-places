/**
 * **Everything she eats, and where each bite of it is taken**: the one owner
 * of the sizes. `scripts/sculpt-foods.mts` hands them to Sculta, which cuts the
 * bites; `foods.ts` paints what comes back; `entities/eatingPose.ts` brings
 * her mouth to the place each bite is.
 *
 * Metres, a food standing on its own bottom, +Y up, at the size the shop sells it.
 */

export type Vec3 = readonly [number, number, number];
/** A ball: its middle, and its radius. */
export type Ball = readonly [number, number, number, number];

/** One bite. */
export interface Bite {
  /** Where her lips meet it, on what is left before this bite. */
  readonly at: Vec3;
  /** Which way her face is from there. */
  readonly from: Vec3;
}
/** A bite that leaves something with teeth marks: how big a mouthful. */
export interface Mouthful extends Bite {
  readonly r: number;
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: Vec3): Vec3 => {
  const long = Math.hypot(...v);
  return [v[0] / long, v[1] / long, v[2] / long];
};

/** The balls a bite takes out: three side by side, the middle one deepest, so its edge is scalloped. */
export function biteBalls({ at, from, r }: Mouthful): readonly Ball[] {
  const out = unit(from);
  const side = unit(cross([0, 1, 0], out));
  const ball = (across: number, deep: number, size: number): Ball => [
    at[0] + side[0] * across * r - out[0] * deep * r,
    at[1] + side[1] * across * r - out[1] * deep * r,
    at[2] + side[2] * across * r - out[2] * deep * r,
    size * r,
  ];
  return [ball(-0.72, 0.1, 0.62), ball(0, 0.3, 0.68), ball(0.72, 0.1, 0.62)];
}

// ---- candy floss: four lumps on a stick
export const FLOSS_STICK = { r: 0.018, high: 0.34 } as const;
export const FLOSS_LUMPS: readonly Ball[] = [
  [0, 0.4, 0, 0.13],
  [-0.08, 0.34, 0.03, 0.095],
  [0.08, 0.36, -0.03, 0.1],
  [0.01, 0.47, 0.02, 0.085],
];
export const FLOSS_BITES: readonly Mouthful[] = [
  { at: [0, 0.45, 0.125], from: [0, 0.5, 0.87], r: 0.165 },
  { at: [0.17, 0.37, -0.03], from: [0.94, 0.33, 0], r: 0.175 },
  { at: [-0.165, 0.35, 0.03], from: [-0.94, 0.33, 0.1], r: 0.17 },
];
export const FLOSS_LAST: Bite = { at: [0, 0.36, 0.1], from: [0, 0.3, 0.95] };

// ---- ice cream: scoops on a cone
export const CONE = { top: 0.085, bottom: 0.02, high: 0.2 } as const;
export const SCOOP = { r: 0.095, first: 0.24, apart: 0.145, lean: 0.012 } as const;
/** In the scoop's own frame, its middle at the origin. */
export const SCOOP_BITES: readonly Mouthful[] = [{ at: [0, 0.055, 0.075], from: [0, 0.55, 0.83], r: 0.1 }];
/** The last of the scoop, down in the cone: what this took off it. */
export const SCOOP_LAST: Ball = [0, 0.385, 0.045, 0.155];
export const CHERRY = { r: 0.032, down: 0.03 } as const;
/** Out of the cone, and what is left of the scoop in it. */
export const CONE_BITES: readonly Mouthful[] = [{ at: [0, 0.215, 0.085], from: [0, 0.4, 0.92], r: 0.13 }];

// ---- off the great hall's table
export const ROLL = { r: 0.075, high: 0.27, thick: 0.85 } as const;
export const ROLL_BITES: readonly Mouthful[] = [
  { at: [0, 0.262, 0.015], from: [0, 0.9, 0.42], r: 0.085 },
  { at: [0.005, 0.2, 0.04], from: [0.1, 0.9, 0.42], r: 0.135 },
];
export const DRUMSTICK = { meat: [0, 0.23, 0, 0.088] as Ball, tall: 1.3, bone: 0.021, high: 0.31 } as const;
export const DRUMSTICK_BITES: readonly Mouthful[] = [
  { at: [0, 0.29, 0.075], from: [0, 0.4, 0.9], r: 0.09 },
  { at: [0.075, 0.24, -0.02], from: [0.95, 0.25, -0.1], r: 0.095 },
  { at: [-0.08, 0.24, -0.01], from: [-0.95, 0.25, 0], r: 0.095 },
];
/** A slice, its point up and its crust in her hand. */
export const PIE = { high: 0.27, half: 0.095, thick: 0.085, crust: 0.05 } as const;
export const PIE_BITES: readonly Mouthful[] = [
  { at: [0, 0.268, 0], from: [0, 0.98, 0.2], r: 0.115 },
  { at: [0, 0.17, 0.035], from: [0, 0.94, 0.34], r: 0.125 },
];

export const ROLL_LAST: Bite = { at: [0, 0.11, 0.062], from: [0, 0.4, 0.92] };
export const DRUMSTICK_LAST: Bite = { at: [0, 0.23, 0.08], from: [0, 0.35, 0.94] };
export const PIE_LAST: Bite = { at: [0, 0.075, 0.045], from: [0, 0.6, 0.8] };

// ---- from the Reptile House, and the breakfast room
/** A bag, torn open, and three jelly snakes looking out of it. */
export const BAG = { half: 0.1, thick: 0.045, high: 0.2 } as const;
export const SNAKES: readonly Vec3[] = [
  [0, 0.31, 0.012],
  [0.062, 0.28, -0.008],
  [-0.062, 0.285, 0],
];
export const SNAKE_BITES: readonly Bite[] = SNAKES.map(([x, y, z]) => ({ at: [x, y + 0.012, z + 0.024], from: [0, 0.45, 0.9] }));
export const SPOON = { long: 0.3, r: 0.014, bowl: 0.05 } as const;
export const SPOON_BITE: Bite = { at: [0, 0.312, 0.095], from: [0, 0.3, 0.95] };
/** What is left of a bowl of yoghurt after each spoonful but the last: how high it stands, and how wide the bowl is there. */
export const YOGHURT: readonly { readonly high: number; readonly r: number }[] = [
  { high: 0.086, r: 0.104 },
  { high: 0.069, r: 0.094 },
  { high: 0.053, r: 0.08 },
];

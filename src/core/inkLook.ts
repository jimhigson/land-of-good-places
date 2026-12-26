import { Vector2, Vector3, type Material } from 'three';

/**
 * **How the ink line looks: the one setting.** A small leaf, so the materials
 * can ask it as they build and the crash report can name it.
 *
 * Jim, 26 Dec 2026: *"Medium black is my favourite if we can get all items
 * included"*. `?lines=off|tinted` and `?lineWeight=thin|bold` are here to
 * compare with it, and go when it is merged.
 */
export interface InkLook {
  /** What the line is drawn in. */
  readonly colour: number;
  /** How much of the surface's own colour shows through: 0 is solid ink, and more is a darker shade of what it lies on. */
  readonly keep: number;
}

export const INK_LOOKS = {
  // Darker than the plum the rest of the art is inked in, or it would be a pale line on dark clothes.
  black: { colour: 0x24152b, keep: 0 },
  tinted: { colour: 0x2a1030, keep: 0.42 },
} as const satisfies Record<string, InkLook>;

/** Half a line's width in metres on the thing, held between a least and a most on the screen (shares of half its height). */
export interface InkWeight {
  readonly metres: number;
  readonly least: number;
  readonly most: number;
}

export const INK_WEIGHTS = {
  thin: { metres: 0.007, least: 0.0009, most: 0.00325 },
  medium: { metres: 0.011, least: 0.0009, most: 0.0035 },
  bold: { metres: 0.018, least: 0.0009, most: 0.0045 },
} as const satisfies Record<string, InkWeight>;

export type LineMode = 'off' | keyof typeof INK_LOOKS;

const asked = (name: string): string | null => (typeof location === 'undefined' ? null : new URLSearchParams(location.search).get(name));

/** `off` is the old line: a dark shell round each part. */
export const LINE_MODE: LineMode = ((mode) => (mode === 'off' || mode === 'tinted' ? mode : 'black'))(asked('lines'));
export const LINE_WEIGHT: keyof typeof INK_WEIGHTS = ((weight) => (weight === 'thin' || weight === 'bold' ? weight : 'medium'))(asked('lineWeight'));
/** Whether the whole-screen line stands in for the shells. */
export const LINES_DRAWN = LINE_MODE !== 'off';

/**
 * **Why a solid thing may go without a line.** Everything opaque has one,
 * whatever it is made of, unless its material says which of these it is.
 */
export const NO_INK_REASONS = {
  ground: 'the ground, which runs on under everything',
  floor: 'a pattern painted on a floor',
  water: 'water, which has no edge of its own',
  effect: 'drops, sparks and confetti: gone in a moment, and smaller than the line',
} as const;
export type NoInk = keyof typeof NO_INK_REASONS;

/** Leaves everything in `material` without a line of its own. What stands before it still has one. */
export function withoutInk<T extends Material>(material: T, reason: NoInk): T {
  material.userData['noInk'] = reason;
  return material;
}

/**
 * **What is laid flat on the ground has a line round its outside and nowhere
 * else** (Jim, 26 Dec 2026: *"paths should have an outline too"*). It lies in
 * the ground, so it is not nearer than the grass or folded away from it: the
 * line comes from which of these it is. Two with one number have no line where
 * they meet, so a path has none at its border, a join or a crossing. Nought has
 * none at all.
 */
export const LAID = { path: 0.4, kerb: 0.4, road: 0, gravel: 0 };
export type Laid = keyof typeof LAID;

/** Says `material` is laid flat on the ground. */
export function laidOnGround<T extends Material>(material: T, as: Laid): T {
  material.userData['laid'] = as;
  return material;
}

export const laidOf = (material: Material): Laid | null => (material.userData['laid'] as Laid | undefined) ?? null;

/** Why this is drawn without a line, or null: it has one. */
export const noInkOf = (material: Material): NoInk | null => (material.userData['noInk'] as NoInk | undefined) ?? null;

/**
 * A line that ought to be this share of the thinnest that can be drawn is not
 * drawn at all, and fades in from there: so it is also where the hidden picture
 * may stop, and nothing pops.
 */
export const INK_FAINTEST = 0.15;

/** GLSL: half a line's width in pixels at `away` metres, and how strongly it is drawn once it can get no thinner. `weight` is an {@link InkWeight}. */
export const INK_WIDTH_GLSL = /* glsl */ `
  vec2 inkWidth(float away, float lens, float halfHeight, vec3 weight) {
    float wide = weight.x * lens / away;
    return vec2(clamp(wide, weight.y, weight.z) * halfHeight, clamp((wide / weight.y - ${INK_FAINTEST}) / ${1 - INK_FAINTEST}, 0.0, 1.0));
  }`;

/** What the face shader (`art/style/faceLine.ts`) needs to draw a line of the same width: lens, half the screen's height in pixels, and the weight. */
export const inkView = { lens: { value: new Vector2(1, 1) }, weight: { value: new Vector3() } };

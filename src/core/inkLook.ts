import { Vector2, Vector3, type Material, type Object3D } from 'three';

/**
 * **How the ink line looks: the one setting.** A small leaf, so the materials
 * can ask it as they build. Jim, 26 Dec 2026, from a sheet of three widths in
 * two colours: *"Medium black is my favourite"*. Darker than the plum the rest
 * of the art is inked in, or it would be a pale line on dark clothes.
 */
export const INK_COLOUR = 0x24152b;

/** Half a line's width in metres on the thing, held between a least and a most on the screen (shares of half its height). */
export interface InkWeight {
  readonly metres: number;
  readonly least: number;
  readonly most: number;
}
export const INK_WEIGHT: InkWeight = { metres: 0.011, least: 0.0009, most: 0.0035 };

/**
 * A ride's camera is close, with a wide lens, so at a set width in metres its
 * lines would be faint a few metres off. Jim wants the same medium black
 * everywhere, so the wider the lens the wider the line, up to this. `lens` is the
 * projection matrix's height term: 7.5 on foot, about 2 or less on a ride.
 */
const RIDE_METRES = 0.035;
/** 0 on foot, 1 on a ride. */
const riding = (lens: number): number => Math.min(Math.max((5 - lens) / 2.5, 0), 1);
export const inkMetres = (lens: number): number => INK_WEIGHT.metres + (RIDE_METRES - INK_WEIGHT.metres) * riding(lens);

/**
 * A thing with a radius under this share of half the screen's height has no line
 * on a ride (16 pixels of a phone's 1748): too small to miss, and there are
 * hundreds. On foot everything has one.
 */
export const inkSmallest = (lens: number): number => 0.018 * riding(lens);

/**
 * {@link inkSmallest} while the hidden picture is being drawn, else nought: one
 * thing drawn many times over (bulbs, bushes) is as many things, each asked its
 * own size by whoever draws them (`world/itemCull.ts`).
 */
export const inkCopies = { smallest: 0 };

/** On `userData`: every copy this draws is one too small on a ride for a line. */
export const COPIES_TOO_SMALL_FOR_INK = 'copiesTooSmallForInk';

/**
 * **Why a solid thing may go without a line.** Everything opaque has one,
 * whatever it is made of, unless its material says which of these it is.
 */
export type NoInk =
  /** The sky, which is behind everything. */
  | 'sky'
  /** The ground, which runs on under everything. */
  | 'ground'
  /** A pattern painted on a floor. */
  | 'floor'
  /** Water, which has no edge of its own. */
  | 'water'
  /** Drops, sparks and confetti: gone in a moment, and smaller than the line. */
  | 'effect';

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

/** Says the colours on this material's corners are shade on one surface, not many parts in one mesh: no line where they change. */
export function shadedOnly<T extends Material>(material: T): T {
  material.userData['shadedOnly'] = true;
  return material;
}
export const isShadedOnly = (material: Material): boolean => material.userData['shadedOnly'] === true;

/** Why this is drawn without a line, or null: it has one. */
export const noInkOf = (material: Material): NoInk | null => (material.userData['noInk'] as NoInk | undefined) ?? null;

/** How much of the line round whatever is drawn with `material` shows, 0..1, while it fades in (`art/style/modelFade.ts`). */
export function fadeInk(material: Material, shown: number): void {
  material.userData['inkShown'] = shown;
}
export const inkShownOf = (material: Material): number => (material.userData['inkShown'] as number | undefined) ?? 1;

/**
 * Says `material` is being got out of her way: its body fades to nothing, and
 * its line stays, drawn over whatever is behind it ({@link InkPass}).
 */
export function outlineOnly(material: Material, on: boolean): void {
  material.userData['outlineOnly'] = on;
}
export const isOutlineOnly = (material: Material): boolean => material.userData['outlineOnly'] === true;

/** The number by which a thing is told from what it touches: there is a line where two differ. */
export const inkPartOf = (object: Object3D): number => (object.userData['inkPart'] as number | undefined) ?? object.id;

/** Has `objects` drawn as one part, with no line where they meet: one surface that is in pieces only for its paint. */
export function inkedAsOne(objects: readonly Object3D[]): void {
  for (const object of objects) object.userData['inkPart'] = objects[0]!.id;
}

/** There is a line along a fold too, where the two sides' ways out have a dot product under this: 44 degrees. */
export const INK_FOLD = 0.72;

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

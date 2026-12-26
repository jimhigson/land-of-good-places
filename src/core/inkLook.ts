/**
 * **How the ink line looks: the one setting.** A small leaf, so the materials
 * can ask it as they build and the crash report can name it.
 *
 * `?lines=off|black|tinted` and `?lineWeight=thin|medium|bold` are here for
 * choosing between them on a phone, and go when the choice is made.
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
export const LINE_MODE: LineMode = ((mode) => (mode === 'black' || mode === 'tinted' ? mode : 'off'))(asked('lines'));
export const LINE_WEIGHT: keyof typeof INK_WEIGHTS = ((weight) => (weight === 'thin' || weight === 'bold' ? weight : 'medium'))(asked('lineWeight'));
/** Whether the whole-screen line stands in for the shells. */
export const LINES_DRAWN = LINE_MODE !== 'off';

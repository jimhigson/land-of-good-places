/**
 * **The park map's illustration kit** — GitHub issue #334.
 *
 * Jim's ask, in his words: *"each building should have a drawing of it on the
 * map (still labelled)"*. Since 19 December 2026 each building's picture is of
 * its real model (`modelIcon.ts`, `parkMapModels.ts`: *"a flat version of the
 * real model is perfect"*), so what is left here is the paper, the lawn and
 * its trees, the soft shadow everything stands on, and a striped booth for a
 * feature whose model could not be pictured.
 *
 * **Nothing in this file knows where anything is.** It is handed a canvas
 * point and a size and it paints; the point always comes from
 * `parkMapContent.ts`, which reads the park that was actually generated. That
 * separation is deliberate and it is the lesson of #234: the moment a drawing
 * routine is allowed to decide *where* as well as *how*, there is a second
 * description of the park's layout for the first one to fall out of step with.
 * It is also what made this restyle free — the whole look changed here and not
 * one attraction moved.
 *
 * ### The house style, read off the reference
 *
 * Jim supplied a flat vector fun-park illustration as a **style reference
 * only** — it is watermarked commercial stock, so nothing here traces, copies
 * or reproduces it, and the file is deliberately not in this repo. These are
 * the rules taken from actually looking at it, and the first is the one that
 * matters most:
 *
 * - **No outlines.** Not thin ones — none. Every object is flat colour shapes
 *   butted against each other, with *darker tones of the same hue* doing the
 *   work an outline would otherwise do: the shaded side of a tent, the far
 *   facet of a mountain, the underside of a roof. An earlier pass of this file
 *   drew a dark ink stroke round everything, which reads as a sticker set
 *   rather than as this idiom. (The pictures of real models are the exception,
 *   since 25 December 2026: they are icons, and wear the icons' line.)
 * - **One soft ellipse shadow** under each object, so it sits on the grass.
 * - **Three or four flat colours per object**, no gradients anywhere.
 * - **Generous empty lawn.** Nothing crowded; every label readable.
 */

import { ICON_LINE_EM } from '../core/icons';
import { PALETTE, hexToCss } from '../core/palette';
import { uiUnitPx } from '../core/uiScale';
import { recordSilhouette, type Silhouette } from './canvasSilhouette';

/** The size of the drawn icons beside the map, its own button's among them: `.pill--icon .emoji`, `--lgp-text-xl`. */
const ICON_BESIDE_THE_MAP = 1.55;

/** The line round every picture on the map, CSS pixels: the one on the drawn icons beside it, however big the picture. */
export function mapIconLinePx(): number {
  return ICON_LINE_EM * ICON_BESIDE_THE_MAP * uiUnitPx();
}

/**
 * The map's palette, sampled from the reference.
 *
 * Deliberately its own, and deliberately *not* `core/palette.ts`. That palette
 * describes the park in three dimensions under a warm sun — pastel, high-key,
 * tuned for toon-shaded geometry. A flat illustration read at a glance on a
 * phone needs more contrast between neighbouring flat areas than those pastels
 * give, so this is the reference's own register: a yellow-leaning olive lawn
 * on cream paper, near-white paths, and a small warm-and-cool set of object
 * colours — brick red, teal, mustard, deep indigo-purple, warm grey.
 *
 * Each object colour carries a `…Deep` partner, which is the shading tone for
 * that hue. Having them named in pairs is what keeps the no-outline rule
 * workable: a shape needs a darker version of itself far more often than it
 * needs black.
 */
export const MAP_PALETTE = {
  paper: '#f2efe2',
  lawn: '#b3c74a',
  lawnDeep: '#9db03d',
  lawnEdge: '#8ba036',
  path: '#fbf9f1',
  pathEdge: '#eae4d0',

  brick: '#b0463a',
  brickDeep: '#8e3329',
  brickLight: '#c9584a',

  teal: '#4a92a4',
  tealDeep: '#37778a',
  tealLight: '#6fb3c2',

  mustard: '#efa939',
  mustardDeep: '#d18d24',

  purple: '#4e4480',
  purpleDeep: '#3b3364',
  purpleLight: '#6a5da0',

  grey: '#8f959c',
  greyDeep: '#767d85',
  greyLight: '#a8aeb4',

  water: '#4a92a4',
  waterLight: '#6fb3c2',

  cream: '#f6f2e6',
  creamDeep: '#e2dbc7',
  white: '#ffffff',

  leaf: '#4f7a3a',
  leafDeep: '#3d612c',
  trunk: '#6b4a2f',

  // The boundary wall and its gate arch are pink stone in the park
  // (`core/palette.ts`'s `stonePink` family). Carried over here so the gate on
  // the map is recognisably the thing a child just walked through, in this
  // map's slightly quieter register.
  stone: '#e9b4c9',
  stoneDeep: '#cf92aa',
  stoneLight: '#f7d9e4',

  ink: '#3f3a34',
} as const;

export type IconDrawer = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
) => void;

// ------------------------------------------------------------------ helpers

/** Fill a polygon of [x, y] offsets scaled by `size`, flat, no stroke. */
function poly(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  colour: string,
  points: readonly (readonly [number, number])[],
): void {
  ctx.beginPath();
  const [fx, fy] = points[0] ?? [0, 0];
  ctx.moveTo(cx + fx * size, cy + fy * size);
  for (let i = 1; i < points.length; i += 1) {
    const [x, y] = points[i] as readonly [number, number];
    ctx.lineTo(cx + x * size, cy + y * size);
  }
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
}

/** A flat rectangle in object units. */
function box(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  colour: string,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  ctx.fillStyle = colour;
  ctx.fillRect(cx + x * size, cy + y * size, w * size, h * size);
}

/**
 * The soft ellipse under every object.
 *
 * Drawn by `drawIcon` before the icon itself, so the whole map shares one
 * light direction and no individual drawing has to remember it. Flat art with
 * no shadow reads as stickers scattered on a background; with it, each object
 * sits on the grass.
 */
export function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
): void {
  shadowEllipse(ctx, cx, cy + size * 0.44, size * 0.36, size * 0.1);
}

/**
 * The same soft shadow, under a picture of known width whose foot is at
 * `baseY` — a picture made from a real model (`modelIcon.ts`), which is as
 * wide as the thing is rather than a fixed share of an icon box.
 */
export function drawShadowUnder(ctx: CanvasRenderingContext2D, cx: number, baseY: number, width: number): void {
  const rx = width * 0.46;
  const ry = Math.max(1, rx * 0.22);
  shadowEllipse(ctx, cx, baseY - ry * 0.35, rx, ry);
}

function shadowEllipse(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(80, 92, 40, 0.15)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// -------------------------------------------------------------------- icons

/**
 * A poplar — tall and narrow, as in the reference, where trees stand in
 * little clusters of three or four rather than dotting the lawn evenly.
 * Drawn at real foliage positions, never scattered by us.
 */
function drawTree(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
  box(ctx, cx, cy, size, MAP_PALETTE.trunk, -0.035, 0.05, 0.07, 0.4);
  // Two leaf tones, the darker one on the left, so a cluster of these reads as
  // lit from the same side as everything else.
  poly(ctx, cx, cy, size, MAP_PALETTE.leafDeep, [
    [0, -0.5], [0.17, -0.05], [0, 0.12], [-0.17, -0.05],
  ]);
  poly(ctx, cx, cy, size, MAP_PALETTE.leaf, [
    [0, -0.5], [0.17, -0.05], [0, 0.12],
  ]);
}

/**
 * A striped fairground booth — the generic stall, and the shape of the set.
 * The reference's cafe is the model: a flat-roofed hut with a bright awning.
 */
function drawBooth(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  stripe: string,
): void {
  box(ctx, cx, cy, size, MAP_PALETTE.cream, -0.3, -0.02, 0.5, 0.4);
  box(ctx, cx, cy, size, MAP_PALETTE.creamDeep, 0.2, -0.02, 0.1, 0.4);
  // Scalloped awning.
  const half = 0.34;
  ctx.beginPath();
  ctx.moveTo(cx - half * size, cy - 0.14 * size);
  ctx.lineTo(cx + half * size, cy - 0.14 * size);
  ctx.lineTo(cx + half * size, cy - 0.02 * size);
  const scallops = 4;
  for (let i = scallops; i > 0; i -= 1) {
    const x1 = -half + ((i - 1) / scallops) * half * 2;
    const x0 = -half + (i / scallops) * half * 2;
    ctx.quadraticCurveTo(
      cx + ((x0 + x1) / 2) * size, cy + 0.08 * size,
      cx + x1 * size, cy - 0.02 * size,
    );
  }
  ctx.closePath();
  ctx.fillStyle = stripe;
  ctx.fill();
  box(ctx, cx, cy, size, MAP_PALETTE.tealLight, -0.22, 0.1, 0.28, 0.16);
}

/**
 * The drawings left, keyed by id: the trees. Every building, ride and stall on
 * the map is a picture of its real model (`modelIcon.ts`, `parkMapModels.ts`)
 * — the bespoke drawings of each that stood here were a second description of
 * what each thing looks like, and drifted from the real ones (Jim, 19 December
 * 2026: *"the train station looks nothing like in the game"*).
 */
export const ICONS: Readonly<Record<string, IconDrawer>> = {
  tree: drawTree,
};

/** The lettering every name on the map is written in, at `size` CSS pixels. */
export function mapLabelFont(size: number): string {
  return `700 ${size}px 'Baloo 2', 'Nunito', 'Trebuchet MS', 'Segoe UI', system-ui, sans-serif`;
}

/** Writes a name on the map: ink on a white edge, each line centred on `px`, from `py` down. */
export function paintMapName(
  ctx: CanvasRenderingContext2D,
  lines: readonly string[],
  px: number,
  py: number,
  size: number,
  lineHeight: number,
): void {
  ctx.save();
  ctx.font = mapLabelFont(size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.fillStyle = hexToCss(PALETTE.ink);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] as string;
    ctx.strokeText(line, px, py + i * lineHeight);
    ctx.fillText(line, px, py + i * lineHeight);
  }
  ctx.restore();
}

/**
 * Draws `id`'s picture at a canvas point, with its shadow, and answers what the
 * picture covers: its silhouette, recorded from the fills that painted it, so a
 * tap on the picture is asked of the picture itself (#794). The shadow is the
 * lawn under it, not the thing, and is left out.
 */
export function drawIcon(
  ctx: CanvasRenderingContext2D,
  id: string,
  cx: number,
  cy: number,
  size: number,
  fallbackColour: string,
): Silhouette {
  drawGroundShadow(ctx, cx, cy, size);
  return recordSilhouette(ctx, (recording) => drawPicture(recording, id, cx, cy, size, fallbackColour));
}

/**
 * Draws `id`'s picture alone, without its shadow — the thing itself, where the
 * shadow is only the lawn under it.
 *
 * Anything else falls back to a striped booth in its own accent colour rather
 * than to nothing: a feature whose model could not be pictured (the map says
 * so in the console) still has a place on the map that looks like a place.
 */
export function drawPicture(
  ctx: CanvasRenderingContext2D,
  id: string,
  cx: number,
  cy: number,
  size: number,
  fallbackColour: string,
): void {
  const icon = ICONS[id];
  if (icon) icon(ctx, cx, cy, size);
  else drawBooth(ctx, cx, cy, size, fallbackColour);
}

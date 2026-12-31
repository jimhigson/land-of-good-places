import {
  Color,
  Mesh,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector4,
  type BufferAttribute,
  type BufferGeometry,
  type CanvasTexture,
  type MeshToonMaterial,
} from 'three';
import { PALETTE } from '../../core/palette';
import { paintedTexture } from '../../core/paintedTexture';
import { FACE_PAINT_ART } from '../assets/facePaintArt';
import type * as PenguinArt from '../assets/facePaintPenguin';
import type { LazyPart } from '../../world/LazyPart';
import { chunkPart } from '../../world/lazyChunks';
import { ART } from './artPalette';
import { decal, isShared, markShared, ownTextures, showMap, toonMaterial } from './materials';
import type { IconName } from '../../core/icons';
import { edgesFor, faceStroke, flushOn, type FacePainter, type FaceFlush } from './faceLine';

/**
 * Faces are PAINTED, not built.
 *
 * Every character wears a "face patch": a thin curved shell that hugs the front
 * of the head sphere, carrying a transparent canvas texture. This is the single
 * highest-leverage decision in the art direction, because:
 *
 *  - eyes can be *far* bigger than sphere geometry allows before they start
 *    poking out of the skull, and big eyes are 80% of cuteness;
 *  - blinking and expressions are a texture swap, not an animation rig;
 *  - the shell curves with the head, so eyes wrap correctly at the iso angle
 *    instead of sliding off the way a flat decal does;
 *  - it costs one draw call and one 512² canvas per expression set.
 *
 * Canvas sizes (the whole game sticks to these):
 *   512² — hero heads (player kid, RiPika, Biscuit)
 *   256² — small creatures, muzzles, balloon animals
 *
 * Drawing style rules are in ART_DIRECTION.md; the short version is: fill with
 * warm plum ink (never black), eyes taller than wide, always two catchlights,
 * and lines with round caps at ~3.5% of the canvas width.
 */

export type Expression = 'neutral' | 'blink' | 'happy' | 'surprised' | 'sad' | 'frown' | SpeechShape;

/** The mouth part way through a word; between them it is the smile (`faceLife.ts`'s `createTalk`). */
export type SpeechShape = 'sayOo' | 'sayAh' | 'sayEe';
export const SPEECH_SHAPES: readonly SpeechShape[] = ['sayOo', 'sayAh', 'sayEe'];

export type EyeStyle = 'open' | 'wide' | 'closedHappy' | 'archHappy' | 'sly' | 'worried';
export type MouthStyle = 'smile' | 'bigSmile' | 'grin' | 'oh' | 'ah' | 'cat' | 'wobble' | 'frown' | 'none';

export interface FacePaintOptions {
  /** Canvas edge length in pixels. 512 for heroes, 256 for small things. */
  size?: number;
  /** Vertical centre of the eyes, as a fraction of the canvas. Lower = cuter. */
  eyeY?: number;
  /** Eye centre-to-centre distance, as a fraction of the canvas. Wide = cuter. */
  eyeGap?: number;
  /** Eye half-width as a fraction of the canvas. */
  eyeW?: number;
  /** Eye half-height as a fraction of the canvas. Must exceed eyeW. */
  eyeH?: number;
  eyeStyle?: EyeStyle;
  /** Optional coloured iris glow inside the lower eye. */
  iris?: number | null;
  mouth?: MouthStyle;
  /** Mouth half-width as a fraction of the canvas. */
  mouthW?: number;
  /** Distance from the eye line down to the mouth, as a fraction of the canvas. */
  mouthDrop?: number;
  /** Blush colour, or null for none. */
  blush?: number | null;
  /** `soft` = airbrushed gradient (kids, bears). `disc` = solid (RiPika). */
  blushStyle?: 'soft' | 'disc';
  /** Blush radius as a fraction of the canvas. */
  blushR?: number;
  /** Little eyebrows — used for the mini's mischief and for surprise. */
  brows?: boolean;
  /**
   * `worried` (default) raises the inner corners — puppy-dog, "surprised" or
   * "sad" brows. `angry` is the opposite slant, inner corners pulled down
   * toward the nose — furrowed, "that hurt" brows, used by `'frown'`.
   */
  browStyle?: 'worried' | 'angry';
  /** Drawn as a nose+mouth patch for a muzzle instead of a full face. */
  nose?: number | null;
  /**
   * Set false for a muzzle patch — a second, smaller patch carrying only the
   * mouth, worn on the snout of bears, pups and corgis while the eyes stay on
   * the head patch above.
   */
  eyes?: boolean;
}

const DEFAULTS: Required<Omit<FacePaintOptions, 'iris' | 'blush' | 'nose'>> = {
  eyes: true,
  size: 512,
  eyeY: 0.46,
  eyeGap: 0.44,
  // These are BIG on purpose. An eye narrower than ~0.10 of the patch stops
  // reading as an eye at gameplay distance and the character goes dead.
  eyeW: 0.118,
  eyeH: 0.152,
  eyeStyle: 'open',
  mouth: 'smile',
  mouthW: 0.075,
  mouthDrop: 0.175,
  blushStyle: 'soft',
  blushR: 0.075,
  brows: false,
  browStyle: 'worried',
};

/** A palette number as a CSS colour string, for canvas painting. */
export function css(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function newCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable — cannot paint a face.');
  return { canvas, ctx };
}

/** A face as a texture: painted when it is first shown, and again only if asked (`core/paintedTexture.ts`). */
function painted(size: number, draw: (ctx: CanvasRenderingContext2D) => void, edges: FacePainter = draw): CanvasTexture {
  const texture = paintedTexture(() => {
    const { canvas, ctx } = newCanvas(size);
    draw(ctx);
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return edgesFor(texture, size, size, edges);
}

/** One filled eye, drawn at canvas coordinates. `side` is -1 (left) or +1. */
function drawEye(
  ctx: CanvasRenderingContext2D,
  s: number,
  cx: number,
  cy: number,
  side: -1 | 1,
  o: Required<Omit<FacePaintOptions, 'iris' | 'blush' | 'nose'>> & { iris?: number | null },
): void {
  const rx = o.eyeW * s;
  const ry = o.eyeH * s;
  const ink = css(ART.ink);

  if (o.eyeStyle === 'closedHappy' || o.eyeStyle === 'archHappy') {
    // A happy closed eye is an upward arc — the "^_^" of the toy world.
    const up = o.eyeStyle === 'archHappy' ? 1 : 1;
    ctx.strokeStyle = css(faceStroke());
    ctx.lineWidth = s * 0.03;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - rx, cy + ry * 0.28 * up);
    ctx.quadraticCurveTo(cx, cy - ry * 0.72 * up, cx + rx, cy + ry * 0.28 * up);
    ctx.stroke();
    return;
  }

  if (o.eyeStyle === 'worried') {
    ctx.strokeStyle = css(faceStroke());
    ctx.lineWidth = s * 0.03;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - rx, cy - ry * 0.25);
    ctx.quadraticCurveTo(cx, cy + ry * 0.55, cx + rx, cy - ry * 0.25);
    ctx.stroke();
    return;
  }

  const wide = o.eyeStyle === 'wide';
  const sly = o.eyeStyle === 'sly';
  const ex = wide ? rx * 1.12 : rx;
  const ey = wide ? ry * 1.18 : sly ? ry * 0.62 : ry;

  // The eye itself: one solid warm-plum oval. No white sclera — cartoon toys
  // read cuter with a full dark eye and bright catchlights.
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.ellipse(cx, cy, ex, ey, 0, 0, Math.PI * 2);
  ctx.fill();

  // Optional iris: a coloured pool in the bottom two-thirds, which gives hero
  // characters a hint of eye colour without losing the solid silhouette.
  if (o.iris) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, ex, ey, 0, 0, Math.PI * 2);
    ctx.clip();
    const grad = ctx.createRadialGradient(cx, cy + ey * 0.3, 0, cx, cy + ey * 0.3, ex * 0.95);
    grad.addColorStop(0, `${css(o.iris)}ee`);
    grad.addColorStop(0.6, `${css(o.iris)}9a`);
    grad.addColorStop(1, `${css(o.iris)}00`);
    ctx.fillStyle = grad;
    ctx.fillRect(cx - ex, cy - ey, ex * 2, ey * 2);
    ctx.restore();
  }

  if (sly) {
    // A sly eye is a normal eye with a lid pulled down over the top half.
    return;
  }

  // Two catchlights, always. Big one high and outboard, tiny one low and inboard.
  ctx.fillStyle = css(ART.shine);
  ctx.beginPath();
  ctx.ellipse(cx + side * ex * 0.34, cy - ey * 0.42, ex * 0.36, ey * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx - side * ex * 0.34, cy + ey * 0.42, ex * 0.17, ey * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawMouth(
  ctx: CanvasRenderingContext2D,
  s: number,
  cx: number,
  cy: number,
  style: MouthStyle,
  w: number,
): void {
  if (style === 'none') return;
  const ink = css(ART.ink);
  const half = w * s;
  ctx.strokeStyle = css(faceStroke());
  ctx.fillStyle = ink;
  ctx.lineWidth = s * 0.026;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (style === 'smile') {
    ctx.beginPath();
    ctx.moveTo(cx - half, cy - half * 0.18);
    ctx.quadraticCurveTo(cx, cy + half * 0.85, cx + half, cy - half * 0.18);
    ctx.stroke();
    return;
  }

  if (style === 'cat') {
    // The "w" mouth. Cheapest possible cuteness.
    ctx.beginPath();
    ctx.moveTo(cx - half, cy - half * 0.1);
    ctx.quadraticCurveTo(cx - half * 0.5, cy + half * 0.6, cx, cy);
    ctx.quadraticCurveTo(cx + half * 0.5, cy + half * 0.6, cx + half, cy - half * 0.1);
    ctx.stroke();
    return;
  }

  if (style === 'oh') {
    ctx.beginPath();
    ctx.ellipse(cx, cy + half * 0.2, half * 0.44, half * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (style === 'ah') {
    // Wide open, a tongue in it.
    ctx.beginPath();
    ctx.ellipse(cx, cy + half * 0.42, half * 0.78, half * 0.98, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = css(ART.blush);
    ctx.beginPath();
    ctx.ellipse(cx, cy + half * 1.35, half * 0.6, half * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (style === 'wobble') {
    ctx.beginPath();
    ctx.moveTo(cx - half, cy);
    ctx.quadraticCurveTo(cx - half * 0.5, cy - half * 0.55, cx, cy);
    ctx.quadraticCurveTo(cx + half * 0.5, cy + half * 0.55, cx + half, cy);
    ctx.stroke();
    return;
  }

  if (style === 'frown') {
    // The mirror of `smile`'s curve, so the shape reads as a clean, deliberate
    // downturn rather than `sad`'s tremble — a wince, not a whimper. Less
    // extreme than a straight mirror (0.6 instead of `smile`'s 0.85) so it
    // reads as annoyed, not devastated.
    ctx.beginPath();
    ctx.moveTo(cx - half, cy + half * 0.18);
    ctx.quadraticCurveTo(cx, cy - half * 0.6, cx + half, cy + half * 0.18);
    ctx.stroke();
    return;
  }

  // bigSmile / grin: a filled open mouth with a tongue, and teeth for `grin`.
  ctx.beginPath();
  ctx.moveTo(cx - half, cy - half * 0.25);
  ctx.quadraticCurveTo(cx, cy + half * 1.5, cx + half, cy - half * 0.25);
  ctx.closePath();
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = css(ART.blush);
  ctx.beginPath();
  ctx.ellipse(cx, cy + half * 1.05, half * 0.62, half * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  if (style === 'grin') {
    // Two little top teeth. Mischief, but friendly mischief.
    ctx.fillStyle = css(ART.miniTooth);
    const tw = half * 0.26;
    for (const t of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + t * tw * 0.35, cy - half * 0.3);
      ctx.lineTo(cx + t * tw * 1.5, cy - half * 0.22);
      ctx.lineTo(cx + t * tw * 0.9, cy + half * 0.42);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawBlush(
  ctx: CanvasRenderingContext2D,
  s: number,
  cx: number,
  cy: number,
  colour: number,
  style: 'soft' | 'disc',
  r: number,
): void {
  const rad = r * s;
  if (style === 'disc') {
    ctx.fillStyle = css(colour);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rad, rad, 0, 0, Math.PI * 2);
    ctx.fill();
    // A soft top highlight so the disc reads as a rounded pad, not a sticker.
    ctx.fillStyle = '#ffffff3a';
    ctx.beginPath();
    ctx.ellipse(cx - rad * 0.22, cy - rad * 0.3, rad * 0.5, rad * 0.34, -0.3, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
  grad.addColorStop(0, `${css(colour)}cc`);
  grad.addColorStop(0.55, `${css(colour)}77`);
  grad.addColorStop(1, `${css(colour)}00`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rad, rad * 0.82, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** One face on a transparent canvas, as a texture. */
export function paintFace(options: FacePaintOptions = {}): CanvasTexture {
  return painted(options.size ?? DEFAULTS.size, (ctx) => drawFace(ctx, options));
}

/** Draws one face onto a clear canvas of `options.size`. */
export function drawFace(ctx: CanvasRenderingContext2D, options: FacePaintOptions): void {
  const o = { ...DEFAULTS, ...options };
  const s = o.size;

  const eyeY = o.eyeY * s;
  const gap = (o.eyeGap * s) / 2;
  const cx = s / 2;

  if (o.blush && o.eyes) {
    const blushY = eyeY + o.eyeH * s * 0.95;
    const blushX = gap + o.eyeW * s * 1.25;
    drawBlush(ctx, s, cx - blushX, blushY, o.blush, o.blushStyle, o.blushR);
    drawBlush(ctx, s, cx + blushX, blushY, o.blush, o.blushStyle, o.blushR);
  }

  if (o.brows && o.eyes) {
    ctx.strokeStyle = css(faceStroke());
    ctx.lineWidth = s * 0.022;
    ctx.lineCap = 'round';
    // `moveTo` is always the inner (nose-side) end of the brow, `lineTo` the
    // outer end. `worried` raises the inner end (puppy-dog / surprised);
    // `angry` swaps the two heights so the brows furrow down toward the nose
    // instead — the universal "that hurt" / annoyed shape.
    const angry = o.browStyle === 'angry';
    const innerY = eyeY - o.eyeH * s * (angry ? 1.25 : 1.75);
    const outerY = eyeY - o.eyeH * s * (angry ? 1.75 : 1.25);
    for (const side of [-1, 1] as const) {
      const bx = cx + side * gap;
      ctx.beginPath();
      ctx.moveTo(bx - side * o.eyeW * s * 0.95, innerY);
      ctx.lineTo(bx + side * o.eyeW * s * 0.85, outerY);
      ctx.stroke();
    }
  }

  if (o.eyes) {
    drawEye(ctx, s, cx - gap, eyeY, -1, o);
    drawEye(ctx, s, cx + gap, eyeY, 1, o);
  }

  if (o.nose) {
    const ny = eyeY + o.mouthDrop * s * 0.55;
    ctx.fillStyle = css(o.nose);
    ctx.beginPath();
    ctx.moveTo(cx - o.mouthW * s * 0.62, ny - o.mouthW * s * 0.34);
    ctx.quadraticCurveTo(cx, ny - o.mouthW * s * 0.72, cx + o.mouthW * s * 0.62, ny - o.mouthW * s * 0.34);
    ctx.quadraticCurveTo(cx + o.mouthW * s * 0.3, ny + o.mouthW * s * 0.7, cx, ny + o.mouthW * s * 0.75);
    ctx.quadraticCurveTo(cx - o.mouthW * s * 0.3, ny + o.mouthW * s * 0.7, cx - o.mouthW * s * 0.62, ny - o.mouthW * s * 0.34);
    ctx.fill();
  }

  drawMouth(ctx, s, cx, eyeY + o.mouthDrop * s, o.mouth, o.mouthW);
}

/**
 * The clear canvases {@link drawFaceOnFill} paints a face on before blitting it
 * onto its fill, one per size and used again for every face: a fresh one each
 * was 320 canvases thrown away in a boot.
 */
const scratches = new Map<number, { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }>();

function clearScratch(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  let scratch = scratches.get(size);
  if (!scratch) scratches.set(size, (scratch = newCanvas(size)));
  scratch.ctx.clearRect(0, 0, size, size);
  return scratch;
}

// =============================================================================
// Faces baked into a worn item's own surface.
//
// A face patch (above) is a transparent decal worn *over* a head. That is right
// for a head — the skull is the thing the face belongs to. It is the wrong
// shape for a face painted onto an object the child wears, like the critter
// hoods in `models/hoodShell.ts`, and the reason is worth writing down because
// it cost a whole bug:
//
// A second surface floating a fixed distance off a first one has to be kept in
// step with it by hand, and every single thing about it is a way to get that
// wrong. The hood faces were invisible in game for a fortnight because the
// patch's triangles were wound the opposite way round from the shell's, so the
// face pointed at the wearer's skull and was back-face culled. Padding the
// stand-off distance — the obvious fix, and the one that was tried — could
// never have worked. Sink it too far and it disappears into the base mesh;
// float it too far and it detaches; get the winding backwards and it is never
// drawn at all.
//
// So: **bake the face into the base surface's own UV map instead.** One
// surface, one texture, no stand-off, no winding to match, nothing to keep in
// sync. The base colour is the texture's background fill and the face is
// composited on top of it. See `hoodShellGeometry`'s face window for the other
// half of it.
// =============================================================================

/**
 * The border of plain background colour left round a baked-in face, as a
 * fraction of the canvas.
 *
 * Everything on the wearing surface that is *outside* the face window has UVs
 * outside `[0, 1]` and clamps to the texture's edge, so the edge has to be the
 * plain base colour or the whole object smears with whatever is at the canvas
 * border. This is the width of that guard band, and it has to survive
 * mip-mapping: at 0.08 of a 512² canvas it is 41 texels, against a mip block of
 * about 6 texels at gameplay distance.
 *
 * It costs the face 16% of its canvas. Do not shrink it to buy that back
 * without checking the object at a distance — the failure mode is a faint
 * bloom of eye colour over the entire surface, which reads as a lighting bug.
 */
export const FACE_FILL_INSET = 0.08;

/** Layers painted into a baked face, in the order they go down. */
export interface FaceFillLayers {
  /**
   * Beneath the face — markings belonging to the garment, not the character,
   * and face paint, which goes on the skin and so under her eyes and mouth.
   */
  under?: (ctx: CanvasRenderingContext2D, size: number) => void;
  /** Over the face — ink that must cross her features, like the cat bus's whiskers. */
  over?: (ctx: CanvasRenderingContext2D, size: number) => void;
}

/**
 * Draws a face on an opaque background **into a canvas that already exists**.
 *
 * Separate from {@link paintFaceOnFill} so a baked face can be *redrawn in
 * place* — a skin-tone change or a trip to the face-painting stall repaints the
 * same canvases and sets `needsUpdate`, rather than allocating a fresh set of
 * textures on the GPU every time a six-year-old taps a swatch.
 *
 * `under` and `over` draw in the **face window's** own coordinates (`0…size`
 * across the window), not the whole canvas, so a caller never has to know about
 * the inset.
 */
function drawFaceOnFill(
  ctx: CanvasRenderingContext2D,
  size: number,
  fill: number,
  options: FacePaintOptions,
  layers: FaceFillLayers = {},
): void {
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = css(fill);
  ctx.fillRect(0, 0, size, size);

  // The face is painted at the inset size and blitted 1:1, rather than painted
  // at full size and scaled down on the way in. Every shape in `paintFace` is a
  // fraction of the canvas, so painting it smaller draws the same picture at a
  // lower resolution — which is exactly what is wanted — whereas scaling a
  // finished canvas would resample it and soften every ink edge for nothing.
  const box = Math.round(size * (1 - 2 * FACE_FILL_INSET));
  const at = Math.round(size * FACE_FILL_INSET);
  const inWindow = (draw: (ctx: CanvasRenderingContext2D, size: number) => void): void => {
    ctx.save();
    ctx.translate(at, at);
    draw(ctx, box);
    ctx.restore();
  };

  if (layers.under) inWindow(layers.under);

  // The face on a clear canvas of its own, composited in rather than
  // re-implemented, so a change to how an eye is painted reaches a baked face
  // and a worn one alike.
  const face = clearScratch(box);
  face.ctx.save(); // what it sets (line joins, clips) is not the next face's
  drawFace(face.ctx, { ...options, size: box });
  face.ctx.restore();
  ctx.drawImage(face.canvas, at, at);

  if (layers.over) inWindow(layers.over);
}

/** The face's own edges as {@link drawFaceOnFill} places them, for its line (`faceLine.ts`): the paint under and over it has none. */
function faceOnFillEdges(ctx: CanvasRenderingContext2D, size: number, options: FacePaintOptions): void {
  const at = Math.round(size * FACE_FILL_INSET);
  ctx.translate(at, at);
  drawFace(ctx, { ...options, size: Math.round(size * (1 - 2 * FACE_FILL_INSET)) });
}

/**
 * A face painted onto an **opaque** background, for baking into the UV map of
 * the thing that wears it.
 *
 * The face is drawn inset by {@link FACE_FILL_INSET} on all four sides, leaving
 * a border of pure `fill`.
 */
export function paintFaceOnFill(
  fill: number,
  options: FacePaintOptions = {},
  under?: (ctx: CanvasRenderingContext2D, size: number) => void,
  over?: (ctx: CanvasRenderingContext2D, size: number) => void,
): CanvasTexture {
  const s = options.size ?? DEFAULTS.size;
  return painted(s, (ctx) =>
    drawFaceOnFill(ctx, s, fill, options, {
      ...(under ? { under } : {}),
      ...(over ? { over } : {}),
    }),
    (ctx) => faceOnFillEdges(ctx, s, options),
  );
}

export const EXPRESSIONS: readonly Expression[] = [
  'neutral',
  'blink',
  'happy',
  'surprised',
  'sad',
  'frown',
  ...SPEECH_SHAPES,
];

/**
 * What each expression *is*, as paint options — the one definition of the set.
 *
 * Split out from {@link paintExpressions} because a baked face has to be able to
 * **redraw** an expression later (a skin-tone change, a trip to the face-paint
 * stall) rather than only paint it once, and two copies of this table would be
 * two places for `happy` to mean different things.
 */
export function expressionPaints(base: FacePaintOptions): Record<Expression, FacePaintOptions> {
  const happyMouth: MouthStyle = base.mouth === 'grin' ? 'grin' : 'bigSmile';
  return {
    neutral: base,
    blink: { ...base, eyeStyle: 'closedHappy' },
    happy: { ...base, eyeStyle: 'archHappy', mouth: happyMouth },
    surprised: { ...base, eyeStyle: 'wide', mouth: 'oh', brows: true },
    sad: { ...base, eyeStyle: 'worried', mouth: 'wobble', blush: base.blush ?? null },
    // Distinct from `sad` on purpose: `sad` (worried brow-shaped eyes, a
    // trembling mouth) reads as about-to-cry. `frown` is a wince — furrowed
    // angry brows over ordinary open eyes, and a firm downturned mouth
    // instead of a wobble — for a sudden "that hurt"/"ow" moment (a bonk, or
    // holding through a sparking rail) rather than sustained upset.
    frown: {
      ...base,
      eyeStyle: 'open',
      mouth: 'frown',
      brows: true,
      browStyle: 'angry',
      blush: base.blush ?? null,
    },
    sayOo: { ...base, mouth: 'oh' },
    sayAh: { ...base, mouth: 'ah' },
    sayEe: { ...base, mouth: happyMouth },
  };
}

/**
 * Paints the whole expression set for one character in a single call.
 *
 * Callers keep the record and swap `material.map` — that is the entire
 * expression system. Nothing else in the game animates a face.
 */
export function paintExpressions(base: FacePaintOptions = {}): Record<Expression, CanvasTexture> {
  const paints = expressionPaints(base);
  const out = {} as Record<Expression, CanvasTexture>;
  for (const name of EXPRESSIONS) out[name] = paintFace(paints[name]);
  return out;
}

/**
 * {@link paintExpressions}' baked counterpart: the whole expression set, each
 * painted onto an opaque `fill` ({@link paintFaceOnFill}) for a head whose UVs
 * are its face window. For a face shared by every copy of one creature
 * (`sharedFace.ts`'s `sharedBakedFace`), where {@link createBakedFace}'s
 * redraw-in-place machinery has nothing to redraw.
 */
export function paintExpressionsOnFill(
  fill: number,
  base: FacePaintOptions = {},
  under?: (ctx: CanvasRenderingContext2D, size: number) => void,
): Record<Expression, CanvasTexture> {
  const paints = expressionPaints(base);
  const out = {} as Record<Expression, CanvasTexture>;
  for (const name of EXPRESSIONS) out[name] = paintFaceOnFill(fill, paints[name], under);
  return out;
}

/**
 * How finely the patch bends round the skull. It stands 1.2 % proud of it, and
 * the middle of one of these squares dips 0.8 %, so it never sinks in.
 */
const FACE_PATCH_COLUMNS = 10;
const FACE_PATCH_ROWS = 9;

/**
 * The curved shell the face is painted on.
 *
 * A spherical patch centred on +Z (the character's forward direction), built at
 * a whisker larger than the head so it never z-fights. `spreadX`/`spreadY` are
 * in radians — how much of the skull the face wraps around. 1.6 × 1.6 covers a
 * generous front third, which is what you want: at the 38° iso camera angle a
 * narrow patch makes the face disappear as soon as the character turns.
 */
export function facePatchGeometry(
  radius: number,
  spreadX = 1.7,
  spreadY = 1.7,
  tilt = 0.1,
): SphereGeometry {
  return new SphereGeometry(
    radius,
    FACE_PATCH_COLUMNS,
    FACE_PATCH_ROWS,
    Math.PI / 2 - spreadX / 2,
    spreadX,
    Math.PI / 2 - spreadY / 2 + tilt,
    spreadY,
  );
}

export interface FacePatchOptions extends FacePaintOptions {
  /** Radius of the head sphere the face sits on. */
  radius: number;
  spreadX?: number;
  spreadY?: number;
  /** Positive nudges the face down the skull. Eyes low = cute. */
  tilt?: number;
}

/** How much of a head a face wraps around, and where on it the face sits. */
export interface FaceWindow {
  spreadX?: number;
  spreadY?: number;
  tilt?: number;
}

/**
 * Rewrites a **whole head sphere's** UVs so the face window fills the texture.
 *
 * This is the sphere counterpart of `hoodShell.ts`'s `hoodFaceUv`, and it is
 * deliberately an *affine remap of three.js's own UV attribute* rather than a
 * fresh computation from vertex positions. Two reasons, both learned the hard
 * way:
 *
 * 1. **`SphereGeometry` already splits its own UV seam** — the column at the
 *    far side is built twice, once with `u = 0` and once with `u = 1`. Recomputing
 *    `u` from each vertex's azimuth would give both copies the same value and
 *    the quad between them would smear the whole texture round the head. An
 *    affine remap keeps the split three.js already made.
 * 2. **The winding stays three.js's.** The hood faces were invisible for a
 *    fortnight because a hand-rolled patch was wound inside out (see CLAUDE.md);
 *    nothing here re-triangulates anything.
 *
 * The remap is exact: `facePatchGeometry` and a full sphere parameterise
 * azimuth identically, differing only by an affine map, so a face texture
 * painted for the patch lands on precisely the same part of the head. Which is
 * why this is a like-for-like change and not a re-authoring of anybody's face.
 *
 * Where the seam lands matters and is checked rather than assumed: three.js
 * puts `u = 0.25` at `+Z` (dead front) and the seam at 90° round the side, so a
 * face spreading ±48.7° clears it by 41°. `check:baked-face` asserts it.
 */
export function remapSphereFaceUv(geometry: BufferGeometry, window: FaceWindow = {}): void {
  const { spreadX = 1.7, spreadY = 1.7, tilt = 0.1 } = window;
  const uv = geometry.getAttribute('uv') as BufferAttribute | undefined;
  if (!uv) throw new Error('remapSphereFaceUv: geometry has no uv attribute — not a SphereGeometry?');

  // u: the patch's u=0 sits at azimuth -spreadX/2, and a full sphere's u
  // advances 2π of azimuth, so the window occupies `spreadX / 2π` of it.
  const u0 = 0.25 - spreadX / (4 * Math.PI);
  const du = spreadX / (2 * Math.PI);
  // v: three.js's v is 1 at the top pole and 0 at the bottom, with polar angle
  // θ = (1 − v)·π. The window runs from θ0 at its top down to θ0 + spreadY.
  const theta0 = Math.PI / 2 - spreadY / 2 + tilt;

  const span = 1 - 2 * FACE_FILL_INSET;
  for (let i = 0; i < uv.count; i += 1) {
    const u = (uv.getX(i) - u0) / du;
    const theta = (1 - uv.getY(i)) * Math.PI;
    const v = (theta0 + spreadY - theta) / spreadY;
    uv.setXY(i, FACE_FILL_INSET + span * u, FACE_FILL_INSET + span * v);
  }
  uv.needsUpdate = true;
}

/**
 * A face baked into the head's own texture, rather than worn on a patch in
 * front of it. The sphere counterpart of the critter hoods' baked faces.
 *
 * ## When to use this, and when a patch is still right
 *
 * **Bake** when the head is a *unique* mesh with a colour of its own: the player
 * kid, RiPika, Biscuit, Mini. One surface, one texture; the face inherits the
 * head's squash and tilt for free instead of a `FACE_SQUASH` constant copied
 * beside every call, and there is no second mesh to get wrong.
 *
 * **Keep the patch** when the head's colour is *not* the head's own:
 *
 * - `entities/npc/kidCrowd.ts` and any other `InstancedCrowd` prototype. Skin
 *   tone reaches an instanced skull as an `instanceColor` multiply against a
 *   flat white material. Bake the face in and that multiply lands on the eyes
 *   too — a deep skin tone would drive the ink to near-black, and this game has
 *   no black in it. Crossing the crowd's twelve (expression × eye-colour) face
 *   variants with skin tone as well is the thing the crowd exists to avoid.
 * - `sharedFace.ts`'s cache. Its whole point is that one set of five canvases
 *   serves every shopkeeper and every shop pet; baking would need one set per
 *   *body colour*, which is the cache deleted.
 *
 * The rule in one line: **bake when the texture can carry the head's colour;
 * keep the patch when something else has to.**
 */
/**
 * `userData` key set on whatever mesh a baked face was applied to.
 *
 * See {@link isBakedFaceMesh}.
 */
const BAKED_FACE_FLAG = 'bakedFace';

/** Was this mesh's texture and UV map written by {@link createBakedFace}? */
export function isBakedFaceMesh(mesh: Mesh): boolean {
  return (mesh.userData as Record<string, unknown>)[BAKED_FACE_FLAG] === true;
}

/**
 * Flags a mesh as wearing a baked face, exactly as {@link createBakedFace}'s
 * `applyTo` does — for a head whose texture came from elsewhere (a face shared
 * by every copy of a creature, `sharedFace.ts`), so `check:baked-face` and QA
 * find it the same way.
 */
export function markBakedFace(mesh: Mesh): void {
  (mesh.userData as Record<string, unknown>)[BAKED_FACE_FLAG] = true;
  if (!mesh.name) mesh.name = 'bakedFace';
}

export interface BakedFaceOptions extends FacePaintOptions, FaceWindow {
  /** The head's own colour. It becomes the texture's background fill. */
  fill: number;
}

export interface BakedFace {
  /** Give this to the head mesh in place of its flat-colour material. */
  readonly material: MeshToonMaterial;
  readonly expressions: Record<Expression, CanvasTexture>;
  setExpression(name: Expression): void;
  /** Repaints on a new base colour — a skin-tone change. */
  setFill(colour: number): void;
  /** Paints a face-paint design over every expression, or washes it off. */
  setFacePaint(design: FacePaintDesign | null): void;
  /** Red from the chin up to `up` of the way, as strongly as `strength`, 0 to 1 each. Nothing is painted again for it. */
  flush(up: number, strength: number): void;
  /**
   * Points a head sphere at this face: its material, and its UVs remapped so
   * the face window fills the texture.
   *
   * Pass `uvsAuthored` for a head whose UVs **already are** the face window —
   * an authored asset, where the unwrap was made alongside the geometry rather
   * than computed from it afterwards. Nothing is then rewritten, which is what
   * lets an authored head geometry be shared by every child in the park.
   */
  applyTo(mesh: Mesh, options?: { uvsAuthored?: boolean }): void;
}

/** What a face of this colour is when it has gone red: brighter for a light one, and red on any. */
export function flushedSkin(skin: Readonly<Color>, into: Color): Color {
  const light = Math.min(1, (skin.r * 0.2126 + skin.g * 0.7152 + skin.b * 0.0722) * 1.3);
  return into.set(DARK_FLUSH).lerp(LIGHT_FLUSH, light);
}
const DARK_FLUSH = 0xc4211c;
const LIGHT_FLUSH = /* @__PURE__ */ new Color(0xf2503f);

export function createBakedFace(options: BakedFaceOptions): BakedFace {
  const { fill, spreadX = 1.7, spreadY = 1.7, tilt = 0.1, ...paint } = options;
  const size = paint.size ?? DEFAULTS.size;
  const host = { spreadX, spreadY, tilt };
  const paints = expressionPaints(paint);

  let colour = fill;
  let design: FacePaintDesign | null = null;

  /** One expression as she is now: her skin, or the design she is wearing. */
  const draw = (ctx: CanvasRenderingContext2D, name: Expression): void => {
    if (design) {
      // Painted: the design's base is the whole head's colour, its artwork
      // goes *under* her face so her eyes and mouth stay on top, and her own
      // blush is off because every design paints its own cheeks.
      const worn = design;
      drawFaceOnFill(ctx, size, facePaintBase(worn), { ...paints[name], blush: null }, {
        under: (into, s) => drawFacePaint(into, s, worn, host),
      });
    } else {
      drawFaceOnFill(ctx, size, colour, paints[name]);
    }
  };

  const expressions = {} as Record<Expression, CanvasTexture>;
  for (const name of EXPRESSIONS) expressions[name] = painted(size, (ctx) => draw(ctx, name), (ctx) => faceOnFillEdges(ctx, size, paints[name]));

  /**
   * Has all of `EXPRESSIONS` painted again, each when it is next shown.
   *
   * The same textures, rather than a new set: the character creator rebuilds on
   * every tap and the face stall repaints on every design, and allocating five
   * fresh 512² textures per tap is the exact leak `ownTextures` was added for.
   */
  const repaint = (): void => {
    for (const name of EXPRESSIONS) expressions[name].needsUpdate = true;
  };

  const material = toonMaterial(0xffffff, { map: expressions.neutral });
  // Opaque — no `transparent`, no `alphaTest`, nothing to sort. The head is a
  // solid object again, which is what it always was underneath the patch.
  ownTextures(material, Object.values(expressions));

  const span = 1 - 2 * FACE_FILL_INSET;
  const eyes = { ...DEFAULTS, ...paint };
  const red: FaceFlush = {
    red: new Color(),
    skin: new Color(),
    how: new Vector2(),
    eyes: new Vector4((span * eyes.eyeGap) / 2, 1 - FACE_FILL_INSET - span * eyes.eyeY, span * eyes.eyeW * 1.15, span * eyes.eyeH * 1.15),
  };
  flushOn(material, red);
  const flushFrom = (): void => {
    red.skin.set(design ? facePaintBase(design) : colour);
    flushedSkin(red.skin, red.red);
  };
  flushFrom();

  return {
    material,
    expressions,
    setExpression(name: Expression) {
      showMap(material, expressions[name]);
    },
    setFill(next: number) {
      if (next === colour) return;
      colour = next;
      flushFrom();
      repaint();
    },
    setFacePaint(next: FacePaintDesign | null) {
      if (next === design) return;
      design = next;
      flushFrom();
      repaint();
    },
    flush(up: number, strength: number) {
      red.how.set(up, strength);
    },
    applyTo(mesh: Mesh, applyOptions: { uvsAuthored?: boolean } = {}) {
      if (!applyOptions.uvsAuthored) {
        if (isShared(mesh.geometry)) {
          throw new Error(
            'createBakedFace: refusing to remap a shared geometry. A cached head ' +
              'geometry is worn by more than one character and its UVs are not this ' +
              "face's to rewrite — see sharedFace.ts.",
          );
        }
        remapSphereFaceUv(mesh.geometry, { spreadX, spreadY, tilt });
      }
      mesh.material = material;
      // Flagged, *and* named if it had no name of its own.
      //
      // `check:baked-face` and QA need to find the surface a face went into
      // without guessing which blob is the head. The name alone was not enough:
      // a head that already has a name keeps it (the kid's skull is `skull`, so
      // that the exported asset has a node to call it — see `KID_BODY_PARTS`),
      // and the check would then look for a `bakedFace` that does not exist.
      // The flag is the fact; the name is a convenience for reading a scene
      // graph dump.
      (mesh.userData as Record<string, unknown>)[BAKED_FACE_FLAG] = true;
      if (!mesh.name) mesh.name = 'bakedFace';
    },
  };
}

/**
 * A baked face for something that will **never change expression** — one canvas
 * instead of the five-expression set.
 *
 * Same two steps as {@link createBakedFace}'s `applyTo` (remap the sphere's UVs
 * onto the face window, then hand it an opaque face texture as its material),
 * and deliberately so: this is not a second way of putting a face on a head, it
 * is the same way with the expression set left off. It goes through
 * `remapSphereFaceUv` and `paintFaceOnFill` — no mesh is created, no winding is
 * decided here — so the trap that made the hood faces invisible has nothing to
 * catch on.
 *
 * The fountain statue is the case this exists for. `createBakedFace` paints
 * five 512² canvases so a character can blink and beam; a carved stone RiPika
 * does neither, and four of those five would sit on the GPU for the life of the
 * park to never be shown. The game's whole texture budget is "under 40 distinct
 * canvas textures" (ART_DIRECTION §7), so four wasted ones is a tenth of it.
 *
 * Sets the same `bakedFace` flag {@link isBakedFaceMesh} and `check:baked-face`
 * look for, so a static face is checked exactly like an animated one.
 *
 * `layers` paints extra ink into the **same canvas**, in the face window's own
 * coordinates. It exists for markings that belong to this particular face and
 * to no other — the cat bus's whiskers are the case, and the reason they are a
 * layer rather than a second mesh is the whole point of this function: a
 * whisker drawn on its own quad in front of the muzzle is one more surface
 * positioned by a formula that has to track the first one.
 */
export function applyStaticBakedFace(
  mesh: Mesh,
  options: BakedFaceOptions,
  layers: FaceFillLayers = {},
  applyOptions: { uvsAuthored?: boolean } = {},
): MeshToonMaterial {
  const { fill, spreadX = 1.7, spreadY = 1.7, tilt = 0.1, ...paint } = options;

  // An authored head's UVs already are the face window (`BakedFace.applyTo`).
  if (!applyOptions.uvsAuthored) {
    if (isShared(mesh.geometry)) {
      throw new Error(
        'applyStaticBakedFace: refusing to remap a shared geometry. A cached head ' +
          "geometry is worn by more than one character and its UVs are not this face's " +
          'to rewrite — see sharedFace.ts.',
      );
    }
    remapSphereFaceUv(mesh.geometry, { spreadX, spreadY, tilt });
  }

  const material = toonMaterial(0xffffff, {
    map: paintFaceOnFill(fill, paint, layers.under, layers.over),
  });
  mesh.material = material;
  (mesh.userData as Record<string, unknown>)[BAKED_FACE_FLAG] = true;
  if (!mesh.name) mesh.name = 'bakedFace';
  return material;
}

export interface FacePatch {
  readonly mesh: Mesh;
  readonly expressions: Record<Expression, CanvasTexture>;
  setExpression(name: Expression): void;
}

/** Builds a ready-to-parent face patch with its full expression set. */
export function createFacePatch(options: FacePatchOptions): FacePatch {
  const { radius, spreadX = 1.7, spreadY = 1.7, tilt = 0.1, ...paint } = options;
  const expressions = paintExpressions(paint);
  const material = toonMaterial(0xffffff, { map: expressions.neutral, transparent: true });
  material.alphaTest = 0.02;
  // One canvas per `EXPRESSIONS` entry painted, one in `material.map` at a
  // time. Without this the rest are invisible to `disposeTree` and leak on
  // every rebuild — which is exactly what the character creator's preview
  // does on every single tap.
  ownTextures(material, Object.values(expressions));
  const mesh = decal(new Mesh(facePatchGeometry(radius * 1.012, spreadX, spreadY, tilt), material));
  mesh.name = 'facePatch';
  mesh.renderOrder = 2;
  return {
    mesh,
    expressions,
    setExpression(name: Expression) {
      showMap(material, expressions[name]);
    },
  };
}

// =============================================================================
// Face paint — the face-painting stall's designs.
//
// Jim, 19 December 2026: *"it should take up the player's whole face, like a
// full-face tiger ... much larger, more artistic, and have full face coverage
// (not eyes, but all skin)"*. So a design is a whole face of paint, not a
// sticker on each cheek:
//
// - **Every bit of skin on her head is painted.** A baked face's background
//   fill *is* the skin everywhere outside the face window (the head's UVs clamp
//   to the canvas edge), so a worn design swaps that fill for its own base
//   colour, and its artwork goes on top. Ears and neck are their own meshes and
//   stay skin, as they do on a real child at a real face-painting stall.
// - **Never her eyes.** The paint goes *under* the face (`FaceFillLayers.under`),
//   so her eyes, mouth and brows are drawn over it in every expression, exactly
//   as they are drawn over skin. Her own blush is left off while she is painted:
//   every design paints its own cheeks.
//
// The artwork is authored in Sculta (`art/sculta/face_paint_*.sculta`), as flat
// layered shapes, and `scripts/build-face-paints.mts` packs the outlines into
// `assets/facePaintArt.ts`. This file owns the colours and the space the art is
// drawn in; the `.sculta` files own every shape.
// =============================================================================

/** The designs on offer at the face-painting stall. Ids are saved, so they never change. */
export type FacePaintDesign =
  | 'tiger'
  | 'butterfly'
  | 'catWhiskers'
  | 'unicorn'
  | 'spiderWeb'
  | 'rainbowCheeks'
  | 'flowerCheeks'
  | 'starEye'
  | 'ripikaCheeks'
  | 'penguin';

/** In the picker's order at the face-painting stall. The penguin is the Penguin House's own. */
export const FACE_PAINT_DESIGNS: readonly FacePaintDesign[] = [
  'tiger',
  'butterfly',
  'catWhiskers',
  'unicorn',
  'spiderWeb',
  'rainbowCheeks',
  'flowerCheeks',
  'starEye',
  'ripikaCheeks',
];

/** Label + glyph for the picker panel and the "wearing" chip. */
export const FACE_PAINT_INFO: Record<FacePaintDesign, { label: string; glyph: IconName }> = {
  tiger: { label: 'Tiger', glyph: 'paw' },
  butterfly: { label: 'Butterfly', glyph: 'flower' },
  catWhiskers: { label: 'Kitty', glyph: 'paw' },
  unicorn: { label: 'Unicorn', glyph: 'star' },
  spiderWeb: { label: 'Spider Web', glyph: 'sparkle' },
  rainbowCheeks: { label: 'Rainbow', glyph: 'rainbow' },
  flowerCheeks: { label: 'Flower Garden', glyph: 'flower' },
  starEye: { label: 'Star and Moon', glyph: 'moon' },
  ripikaCheeks: { label: 'RiPika', glyph: 'heart' },
  penguin: { label: 'Penguin', glyph: 'penguin' },
};

/**
 * Every colour a design may paint with, by the name its `.sculta` layers use.
 *
 * Not new colours: each is a `PALETTE` or `ART` entry under the name the paint
 * box calls it. `build-face-paints.mts` refuses a layer whose colour is not a
 * key here, and writes these into the studio preview, so the preview and the
 * game paint from the one table.
 */
export const FACE_PAINT_COLOURS = {
  ink: ART.ink,
  shine: ART.shine,
  cream: ART.cream,
  white: ART.wingWhite,
  tigerOrange: ART.cornOrange,
  tigerDeep: ART.cornSaddle,
  nosePink: PALETTE.cheek,
  pink: PALETTE.blossomPink,
  pinkDeep: PALETTE.outfitDark,
  pinkPale: PALETTE.stonePinkLight,
  red: PALETTE.flowerRed,
  lemon: PALETTE.markerLemon,
  yellow: PALETTE.flowerYellow,
  gold: ART.helmetGold,
  goldDeep: PALETTE.slideChuteDeep,
  mint: PALETTE.markerMint,
  leaf: PALETTE.leafMid,
  leafLight: PALETTE.leafLight,
  grass: PALETTE.grassLight,
  sky: PALETTE.markerSky,
  skyPale: PALETTE.skyDayBottom,
  lilac: PALETTE.markerLilac,
  violet: PALETTE.flowerViolet,
  purple: PALETTE.spookyPurpleLight,
  night: PALETTE.skyDawnTop,
  moon: PALETTE.moon,
  rainbowRed: ART.rainbow[0] ?? PALETTE.flowerRed,
  rainbowOrange: ART.rainbow[1] ?? PALETTE.flowerRed,
  rainbowYellow: ART.rainbow[2] ?? PALETTE.flowerYellow,
  rainbowGreen: ART.rainbow[3] ?? PALETTE.leafLight,
  rainbowBlue: ART.rainbow[4] ?? PALETTE.markerSky,
  rainbowViolet: ART.rainbow[5] ?? PALETTE.markerLilac,
  ripikaYellow: ART.ripikaYellow,
  ripikaCheek: ART.ripikaCheek,
  ripikaTip: ART.ripikaTip,
  ripikaBelly: ART.ripikaBelly,
  penguinCoat: 0x3d4a78,
} as const;

export type FacePaintColour = keyof typeof FACE_PAINT_COLOURS;

/**
 * One design as the game draws it: a base colour over the whole head, then
 * flat layers on top, bottom first. Each layer is one colour and a set of closed
 * outlines, filled even-odd so an outline inside another is a hole.
 *
 * Coordinates are **tenths of a face-window percent** in
 * {@link FACE_PAINT_AUTHORED}: x from -500 to 500 across the window, y from 500
 * (top) to -500, as flat `[x, y, x, y, …]` whole numbers.
 */
export interface FacePaintArt {
  readonly base: FacePaintColour;
  readonly layers: readonly { readonly colour: FacePaintColour; readonly loops: readonly (readonly number[])[] }[];
}

/**
 * The face window the designs are drawn in: the kid's own (`KID_FACE`), so on
 * her the art lands 1:1.
 *
 * It is its own constant rather than a read of `KID_FACE` on purpose, and not a
 * copy of it: it says where on a *head* the artwork lives. If the kid's face
 * window is ever retuned, the designs are transformed onto the new one
 * ({@link toAuthoredPaintSpace}) and stay where they were on her head — they are
 * never re-read against a different window, which is how the old cat whiskers
 * once ended up across her eyes.
 */
export const FACE_PAINT_AUTHORED = { spreadX: 1.7, spreadY: 1.7, tilt: 0.03 } as const;

/**
 * How far past the face window a design may paint, as a fraction of the window.
 *
 * Into the plain guard band ({@link FACE_FILL_INSET}), never to the canvas
 * edge: the edge texels are what the rest of the head clamps to, so they must
 * be the base colour alone. 0.05 of the window leaves 0.045 of it (19 texels of
 * a 512² canvas) as plain base round every design.
 */
export const FACE_PAINT_REACH = 0.05;

/** How a face window's canvas maps onto {@link FACE_PAINT_AUTHORED}'s: a scale and a translate. */
function authoredToHost(host: Required<FaceWindow>): { scaleX: number; scaleY: number; offsetX: number; offsetY: number } {
  const a = FACE_PAINT_AUTHORED;
  const theta0 = (w: { spreadY: number; tilt: number }): number => Math.PI / 2 - w.spreadY / 2 + w.tilt;
  return {
    scaleX: a.spreadX / host.spreadX,
    scaleY: a.spreadY / host.spreadY,
    offsetX: (host.spreadX - a.spreadX) / (2 * host.spreadX),
    offsetY: (theta0(a) - theta0(host)) / host.spreadY,
  };
}

/**
 * Puts the canvas into the space the paint designs were authored in.
 *
 * Both windows map canvas fractions to the same angles on a head, affinely, so
 * going from one to the other is a scale and a translate. Apply this and the
 * art lands on precisely the part of the head it was drawn for, whatever window
 * is hosting it.
 */
function toAuthoredPaintSpace(ctx: CanvasRenderingContext2D, size: number, host: Required<FaceWindow>): void {
  const m = authoredToHost(host);
  ctx.translate(m.offsetX * size, m.offsetY * size);
  ctx.scale(m.scaleX, m.scaleY);
}

/**
 * A point given as fractions of `host`'s face window, in authored face-window
 * percent — the coordinates the `.sculta` designs are written in. The build
 * uses it to tell the designs where her eyes and mouth are.
 */
export function hostToAuthoredPercent(u: number, v: number, host: Required<FaceWindow>): [number, number] {
  const m = authoredToHost(host);
  const au = (u - m.offsetX) / m.scaleX;
  const av = (v - m.offsetY) / m.scaleY;
  return [(au - 0.5) * 100, (0.5 - av) * 100];
}

/** Its artwork comes when somebody wears or is offered it, and not before. */
const PENGUIN_FACE_PAINT = /* @__PURE__ */ chunkPart<typeof PenguinArt>('the penguin face paint', 'src/art/assets/facePaintPenguin.ts', () => import('../assets/facePaintPenguin'));

/** What `design` is drawn with that is not here yet, or `null`: load it before it is painted on. */
export const facePaintToCome = (design: FacePaintDesign | null): LazyPart<unknown> | null => (design === 'penguin' && PENGUIN_FACE_PAINT.loaded === null ? PENGUIN_FACE_PAINT : null);

function artFor(design: FacePaintDesign): FacePaintArt {
  const art = design === 'penguin' ? PENGUIN_FACE_PAINT.loaded?.PENGUIN_ART : FACE_PAINT_ART[design];
  if (!art) throw new Error(`face paint '${design}' has no artwork — re-run scripts/build-face-paints.mts.`);
  return art;
}

/** The colour a design paints the whole head before its artwork goes on. */
export function facePaintBase(design: FacePaintDesign): number {
  return FACE_PAINT_COLOURS[artFor(design).base];
}

/**
 * Draws one design's artwork (everything but its base colour) over a canvas of
 * edge `s` whose `0…s` is `host`'s face window.
 *
 * Shared by the two ways paint reaches a face: under a baked face
 * (`createBakedFace`'s `setFacePaint`) and onto the transparent overlay decal the
 * instanced NPC crowd still wears. One implementation, so a design cannot come
 * out differently depending on who is wearing it.
 *
 * Plain `moveTo`/`lineTo` rather than `Path2D`, so `check:baked-face` can record
 * where every point lands.
 */
export function drawFacePaint(
  ctx: CanvasRenderingContext2D,
  s: number,
  design: FacePaintDesign,
  host: Required<FaceWindow> = FACE_PAINT_AUTHORED,
): void {
  const art = artFor(design);
  ctx.save();
  toAuthoredPaintSpace(ctx, s, host);
  const k = s / 1000;
  const mid = s / 2;
  for (const layer of art.layers) {
    ctx.fillStyle = css(FACE_PAINT_COLOURS[layer.colour]);
    ctx.beginPath();
    for (const loop of layer.loops) {
      ctx.moveTo(mid + (loop[0] ?? 0) * k, mid - (loop[1] ?? 0) * k);
      for (let i = 2; i + 1 < loop.length; i += 2) ctx.lineTo(mid + (loop[i] ?? 0) * k, mid - (loop[i + 1] ?? 0) * k);
      ctx.closePath();
    }
    ctx.fill('evenodd');
  }
  ctx.restore();
}

/** Where a crowd child's eyes are on their face patch, as canvas fractions of it. */
export interface FaceLayout {
  readonly eyeY: number;
  readonly eyeGap: number;
  readonly eyeW: number;
  readonly eyeH: number;
}

/**
 * Paints one design onto a transparent canvas, for the NPC overlay decal.
 *
 * The overlay floats over a crowd child's own face patch, so unlike the baked
 * path it cannot slip under their eyes — it would paint over them. So it leaves
 * its base off (the child's skin shows instead) and cuts their eyes back out of
 * the artwork, at `eyes`, their own face's layout.
 */
export function paintFacePaintOverlay(design: FacePaintDesign, size = 512, eyes?: FaceLayout): CanvasTexture {
  return painted(size, (ctx) => {
    drawFacePaint(ctx, size, design);
    if (eyes) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#000';
      for (const side of [-1, 1] as const) {
        ctx.beginPath();
        ctx.ellipse(
          size * (0.5 + (side * eyes.eyeGap) / 2),
          size * eyes.eyeY,
          size * eyes.eyeW * 1.12,
          size * eyes.eyeH * 1.1,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.restore();
    }
  });
}

/** Every design's overlay texture, painted once and cached. */
const overlayTextureCache = new Map<string, CanvasTexture>();

/** Cached `paintFacePaintOverlay`. Same design, size and eyes always return the same texture. */
export function facePaintOverlayTexture(design: FacePaintDesign, size = 512, eyes?: FaceLayout): CanvasTexture {
  const key = `${design}:${size}:${eyes ? `${eyes.eyeY},${eyes.eyeGap},${eyes.eyeW},${eyes.eyeH}` : '-'}`;
  let texture = overlayTextureCache.get(key);
  if (!texture) {
    texture = markShared(paintFacePaintOverlay(design, size, eyes));
    overlayTextureCache.set(key, texture);
  }
  return texture;
}

/**
 * The subset the instanced NPC crowd wears (see `world/FacePaintStall.ts`).
 *
 * Painted background children wear a floating overlay decal near their head
 * (`kidCrowd.ts`'s instanced face patch has no "painted" variant), cycling
 * through **three** pre-painted designs rather than one unique canvas per
 * child — three keeps the park's texture budget (ASSET_MANIFEST.md, "under 40
 * distinct canvas textures") and is plenty of variety for a design nobody
 * stands and stares at.
 */
export const NPC_PAINT_DESIGNS: readonly FacePaintDesign[] = ['tiger', 'butterfly', 'unicorn'];

/** Anything that can wear face paint: the baked path and the decal path alike. */
export interface FacePaintControl {
  /** Swaps the design, or removes the paint entirely for `null` ("wash off"). */
  setDesign(design: FacePaintDesign | null): void;
}

export interface FacePaintOverlayHandle extends FacePaintControl {
  /** Parent this under the character's head, alongside the base face patch. */
  readonly mesh: Mesh;
}

/**
 * A second, transparent decal patch worn over a face patch of the given
 * `radius` — the face-paint layer for the instanced crowd.
 *
 * Built from the same curved geometry as {@link createFacePatch} so it wraps
 * the skull identically, at a hair larger a radius (`× 1.02` against the base
 * patch's `× 1.012`) purely to win the z-fight, and a higher `renderOrder` so
 * it always draws after — and therefore over — whatever expression is showing.
 * `eyes` is the wearer's own face layout, cut back out of the paint.
 */
export function createFacePaintOverlay(
  radius: number,
  options: { spreadX?: number; spreadY?: number; tilt?: number; size?: number; eyes?: FaceLayout } = {},
): FacePaintOverlayHandle {
  const { spreadX = 1.7, spreadY = 1.7, tilt = 0.1, size = 512, eyes } = options;
  const material = toonMaterial(0xffffff, { map: facePaintOverlayTexture('butterfly', size, eyes), transparent: true });
  material.alphaTest = 0.02;
  const mesh = decal(new Mesh(facePatchGeometry(radius * 1.02, spreadX, spreadY, tilt), material));
  mesh.name = 'facePaintOverlay';
  mesh.renderOrder = 3;
  mesh.visible = false;

  return {
    mesh,
    setDesign(design: FacePaintDesign | null) {
      if (!design) {
        mesh.visible = false;
        return;
      }
      showMap(material, facePaintOverlayTexture(design, size, eyes));
      mesh.visible = true;
    },
  };
}

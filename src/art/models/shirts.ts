import { CanvasTexture, Color, SRGBColorSpace, type MeshToonMaterial, type Texture } from 'three';
import { paintedTexture } from '../../core/paintedTexture';
import type { ShirtKind } from '../../state/types';
import { unpackDrawing } from '../../state/shirtDrawing';
import { ART } from '../style/artPalette';
import { markShared, ownTextures, toonMaterial } from '../style/materials';
import { DRAWN, drawingCanvas } from './drawnShirt';
import { CELL_H, CELL_W, EDGE_COLOUR, EDGE_WIDTH, INK_LINE, SHIRT_PICTURES, type ShirtPicture } from './shirtPictures';

/**
 * **What is printed on a child's shirt**: a picture, or a football shirt with
 * her name on its back.
 *
 * The torso's own material prints it: where a point of the cloth is on her body
 * says where it is in the one shared sheet, so the print is the shirt's own
 * surface and there is no patch over it to drift. Every child's torso has this
 * material, plain ones too: one shader, linked with the park, whatever she puts
 * on later.
 *
 * One draw for a whole crowd: which shirt a child wears travels in her instance
 * colour ({@link shirtCode}).
 */

export interface FootballColours {
  readonly body: number;
  readonly sleeves: number;
  readonly collar: number;
  /** The name and number on the back. */
  readonly letters: number;
}

/** The football shirts, whose colours are theirs and not hers to choose. */
export const FOOTBALL: Readonly<Partial<Record<ShirtKind, FootballColours>>> = {
  arsenal: { body: ART.arsenalRed, sleeves: ART.shirtWhite, collar: ART.shirtWhite, letters: ART.shirtWhite },
  lionesses: { body: ART.shirtWhite, sleeves: ART.shirtWhite, collar: ART.englandBlue, letters: ART.englandBlue },
};

export const isFootball = (kind: ShirtKind): boolean => FOOTBALL[kind] !== undefined;

/**
 * The number on her own football shirt: 10, the playmaker's, and her name reads
 * above it. The crowd have others.
 */
export const HER_NUMBER = 10;

const PICTURES = Object.keys(SHIRT_PICTURES) as (keyof typeof SHIRT_PICTURES)[];
/** Her own drawing, after them all: it is on no sheet, and no crowd wears it. */
const MINE = PICTURES.length + 1;
const FIRST_FOOTBALL = PICTURES.indexOf('arsenal') + 1;

/** The front of the shirt a cell covers, in body metres: this wide, from here down. */
const FRONT = { wide: 0.78, top: 0.79, high: 0.39 } as const;
/** …and the part of the back a name and number go on, between rim and hem. */
const BACK = { wide: 0.5, top: 0.74, high: 0.29 } as const;
/** The torso's own place on her body (`kid.ts`), which the shader's points are measured from. */
export const TORSO = { y: 0.6, x: 1.06 } as const;
/** Below this, in body metres, her shorts show and not her shirt, when she wears a skirt. */
export const SHORTS_TOP = 0.42;

const SHEET = 1024;
const NAME_W = 160;
const NAME_H = 80;
const NAMES_FROM = CELL_H * 3;
const NAMES_ACROSS = Math.floor(SHEET / NAME_W);
/** How many different names the crowds' football shirts can carry between them. */
export const CROWD_NAMES = NAMES_ACROSS * Math.floor((SHEET - NAMES_FROM) / NAME_H);
const OWN_W = 512;
const OWN_H = Math.round((OWN_W * BACK.high) / BACK.wide);

const css = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;

function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('shirts: no 2D canvas');
  return [canvas, ctx];
}

/** Also the drawing screen's stamps (`src/drawShirt/stamps.ts`). */
export function drawPicture(ctx: CanvasRenderingContext2D, picture: ShirtPicture): void {
  ctx.lineJoin = ctx.lineCap = 'round';
  const marks = picture.marks.map((mark) => ({ ...mark, path: new Path2D(mark.d), wide: mark.width ?? INK_LINE.width }));
  if (picture.edge) {
    ctx.strokeStyle = EDGE_COLOUR;
    for (const { path, wide, line } of marks) {
      ctx.lineWidth = EDGE_WIDTH + (line === null ? 0 : wide - INK_LINE.width);
      ctx.stroke(path);
    }
  }
  for (const { path, fill, line, wide } of marks) {
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(path);
    }
    if (line === null) continue;
    ctx.strokeStyle = line ?? INK_LINE.colour;
    ctx.lineWidth = wide;
    ctx.stroke(path);
  }
}

/** What a name is printed as: capitals, as on a real shirt, and nothing for an empty one. */
export const shirtName = (name: string): string => name.trim().replace(/\s+/g, ' ').toUpperCase();

/**
 * `text` in the middle of a box, as large as fits it: narrowed a little first,
 * then made smaller, so a long name or a tall script never leaves the shirt.
 */
function fitText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, wide: number, high: number): void {
  const font = (px: number): string => `900 ${px}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
  const size = high * 1.3;
  ctx.font = font(size);
  const measured = ctx.measureText(text);
  const up = measured.actualBoundingBoxAscent || size * 0.72;
  const down = measured.actualBoundingBoxDescent || 0;
  const tall = Math.min(1, high / (up + down));
  const across = Math.min(tall, wide / Math.max(1, measured.width));
  const upright = Math.min(tall, across / 0.62);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(across, upright);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, 0, (up - down) / 2);
  ctx.restore();
}

/** The back of a football shirt: the name along the top, the number under it. No name, a plain back. */
function drawBack(ctx: CanvasRenderingContext2D, wide: number, high: number, name: string, number: number, letters: number): void {
  const text = shirtName(name);
  if (text === '') return;
  ctx.fillStyle = css(letters);
  fitText(ctx, text, wide / 2, high * 0.24, wide * 0.94, high * 0.22);
  // Low enough that her bag covers all of it or none, never half.
  fitText(ctx, String(number), wide / 2, high * 0.795, wide * 0.6, high * 0.35);
}

function printTexture(paint: () => HTMLCanvasElement): CanvasTexture {
  const texture = paintedTexture(paint);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.premultiplyAlpha = true;
  texture.anisotropy = 4;
  return texture;
}

interface CrowdName {
  readonly kind: ShirtKind;
  readonly name: string;
  readonly number: number;
}
/** Every name on a crowd's back, in the order their cells stand. */
const crowdNames: CrowdName[] = [];

let sheet: CanvasTexture | null = null;
/** The one picture sheet: every front, and the crowds' names. */
function shirtSheet(): CanvasTexture {
  sheet ??= markShared(
    printTexture(() => {
      const [canvas, ctx] = canvasOf(SHEET, SHEET);
      PICTURES.forEach((kind, i) => {
        ctx.save();
        ctx.beginPath();
        ctx.rect((i % 2) * CELL_W, Math.floor(i / 2) * CELL_H, CELL_W, CELL_H);
        ctx.clip();
        ctx.translate((i % 2) * CELL_W, Math.floor(i / 2) * CELL_H);
        drawPicture(ctx, SHIRT_PICTURES[kind]());
        ctx.restore();
      });
      crowdNames.forEach(({ kind, name, number }, i) => {
        ctx.save();
        ctx.translate((i % NAMES_ACROSS) * NAME_W, NAMES_FROM + Math.floor(i / NAMES_ACROSS) * NAME_H);
        drawBack(ctx, NAME_W, NAME_H, name, number, FOOTBALL[kind]!.letters);
        ctx.restore();
      });
      return canvas;
    }),
  );
  return sheet;
}

/** The cell that `name` stands in, from 1, printed there the first time it is asked for; 0 with none left. */
function nameCell(kind: ShirtKind, name: string, number: number): number {
  const at = crowdNames.findIndex((had) => had.kind === kind && had.name === name && had.number === number);
  if (at >= 0) return at + 1;
  if (crowdNames.length >= CROWD_NAMES) return 0;
  crowdNames.push({ kind, name, number });
  shirtSheet().needsUpdate = true;
  return crowdNames.length;
}

/** Which picture on the sheet, from 1; 0 for none. */
const pictureOf = (shirt: ShirtKind): number => (PICTURES as readonly ShirtKind[]).indexOf(shirt) + 1;

/** More than {@link MINE}. */
const NAME_STEP = 8;
const SKIRT_STEP = 128;

/** What a child of a crowd has on, as far as her clothes go. */
export interface CrowdClothes {
  readonly shirt: ShirtKind;
  /** On the back of a football shirt. */
  readonly name: string;
  readonly number: number;
  /** Her skirt's colour, or none. */
  readonly skirt: number | null;
}

/** A shirt as one whole number: which picture, whose name, and whether shorts show under it. */
export function shirtCode(clothes: CrowdClothes): number {
  const picture = pictureOf(clothes.shirt);
  const name = isFootball(clothes.shirt) ? nameCell(clothes.shirt, clothes.name, clothes.number) : 0;
  return picture + name * NAME_STEP + (clothes.skirt === null ? 0 : SKIRT_STEP);
}

/**
 * The red a crowd's instance colour carries for a shirt of `red` (linear, 0 to
 * 1) and `code`: twice the code on top of it, which the shader takes off again.
 */
export const packShirt = (red: number, code: number): number => red + 2 * code;

const f = (n: number): string => n.toFixed(4);
const shorts = /* @__PURE__ */ new Color(ART.underShorts);

const VERTEX = `#include <common>
varying vec3 vShirtAt;
varying float vShirtCode;
#ifndef USE_INSTANCING_COLOR
uniform float shirtCode;
#endif`;
const VERTEX_COLOUR = `#include <color_vertex>
vShirtAt = position;
#ifdef USE_INSTANCING_COLOR
vShirtCode = floor(instanceColor.r * 0.5);
vColor.r -= vShirtCode * 2.0;
#else
vShirtCode = shirtCode;
#endif`;
const FRAGMENT = `#include <common>
varying vec3 vShirtAt;
varying float vShirtCode;
uniform sampler2D shirtSheet;
#ifndef SHIRT_CROWD
uniform sampler2D shirtBack;
#endif`;
const FRAGMENT_COLOUR = `#include <color_fragment>
{
  vec2 shirtAt = vec2(vShirtAt.x * ${f(TORSO.x)}, vShirtAt.y + ${f(TORSO.y)});
  vec2 shirtUv = vec2(shirtAt.x / ${f(FRONT.wide)} + 0.5, (${f(FRONT.top)} - shirtAt.y) / ${f(FRONT.high)});
  vec2 shirtDx = dFdx(shirtUv);
  vec2 shirtDy = dFdy(shirtUv);
  float code = floor(vShirtCode + 0.5);
  if (code >= ${f(SKIRT_STEP)}) {
    code -= ${f(SKIRT_STEP)};
    if (shirtAt.y < ${f(SHORTS_TOP)}) diffuseColor.rgb = vec3(${f(shorts.r)}, ${f(shorts.g)}, ${f(shorts.b)});
  }
  float named = floor(code / ${f(NAME_STEP)});
  float printed = code - named * ${f(NAME_STEP)};
  if (printed > 0.5 && shirtUv.y > 0.0 && shirtUv.y < 1.0 && shirtUv.x > 0.0 && shirtUv.x < 1.0) {
    bool behind = vShirtAt.z < 0.0;
    vec4 print = vec4(0.0);
    #ifndef SHIRT_CROWD
    if (printed > ${f(MINE - 0.5)}) {
      vec2 on = vec2(${f(FRONT.wide / DRAWN.wide)}, ${f(FRONT.high / DRAWN.high)});
      vec2 uv = vec2(shirtAt.x / ${f(DRAWN.wide)} + 0.5, (${f(DRAWN.top)} - shirtAt.y) / ${f(DRAWN.high)});
      if (!behind && uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) print = textureGrad(shirtBack, uv, shirtDx * on, shirtDy * on);
    } else
    #endif
    // A football shirt's sides go all the way round.
    if (!behind || (printed > ${f(FIRST_FOOTBALL - 0.5)} && abs(shirtUv.x - 0.5) > 0.3)) {
      vec2 cell = vec2(mod(printed - 1.0, 2.0), floor((printed - 1.0) * 0.5));
      vec2 size = vec2(${f(CELL_W / SHEET)}, ${f(CELL_H / SHEET)});
      print = textureGrad(shirtSheet, (cell + shirtUv) * size, shirtDx * size, shirtDy * size);
    } else {
      vec2 on = vec2(${f(FRONT.wide / BACK.wide)}, ${f(FRONT.high / BACK.high)});
      vec2 uv = vec2(0.5 - shirtAt.x / ${f(BACK.wide)}, (${f(BACK.top)} - shirtAt.y) / ${f(BACK.high)});
      if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
        #ifdef SHIRT_CROWD
        if (named > 0.5) {
          vec2 size = vec2(${f(NAME_W / SHEET)}, ${f(NAME_H / SHEET)});
          vec2 cell = vec2(mod(named - 1.0, ${f(NAMES_ACROSS)}), floor((named - 1.0) / ${f(NAMES_ACROSS)}));
          print = textureGrad(shirtSheet, (cell + uv) * size + vec2(0.0, ${f(NAMES_FROM / SHEET)}), shirtDx * on * size, shirtDy * on * size);
        }
        #else
        if (named > 0.5) print = textureGrad(shirtBack, uv, shirtDx * on, shirtDy * on);
        #endif
      }
    }
    diffuseColor.rgb = diffuseColor.rgb * (1.0 - print.a) + print.rgb;
  }
}`;

function printed(material: MeshToonMaterial, code: number, back: Texture): MeshToonMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms['shirtSheet'] = { value: shirtSheet() };
    shader.uniforms['shirtCode'] = { value: code };
    shader.uniforms['shirtBack'] = { value: back };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', VERTEX).replace('#include <color_vertex>', VERTEX_COLOUR);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', FRAGMENT).replace('#include <color_fragment>', FRAGMENT_COLOUR);
  };
  material.customProgramCacheKey = () => 'shirt';
  return material;
}

/** The one shirt material of a whole crowd, white: each child's instance colour says the rest. */
export function crowdShirtMaterial(): MeshToonMaterial {
  const material = printed(toonMaterial(0xffffff), 0, shirtSheet());
  // three.js tells only the vertex half of a shader that it draws a crowd.
  material.defines = { ...material.defines, SHIRT_CROWD: '' };
  return material;
}

export interface Shirt {
  readonly material: MeshToonMaterial;
  /** Prints another name on her back. */
  setName(name: string): void;
}

/** {@link CrowdClothes}, and what she has drawn for her own T-shirt, packed (`state/shirtDrawing.ts`). */
export type ShirtClothes = CrowdClothes & { readonly drawing?: string };

/** One child's own shirt, `colour` where nothing is printed. */
export function createShirt(colour: number, clothes: ShirtClothes): Shirt {
  const football = FOOTBALL[clothes.shirt];
  let name = clothes.name;
  const drawing = clothes.shirt === 'mine' ? unpackDrawing(clothes.drawing) : null;
  if (drawing) {
    const picture = printTexture(() => drawingCanvas(drawing));
    const mine = printed(toonMaterial(colour), MINE + (clothes.skirt === null ? 0 : SKIRT_STEP), picture);
    ownTextures(mine, [picture]);
    return { material: mine, setName: () => {} };
  }
  const back = football
    ? printTexture(() => {
        const [canvas, ctx] = canvasOf(OWN_W, OWN_H);
        drawBack(ctx, OWN_W, OWN_H, name, clothes.number, football.letters);
        return canvas;
      })
    : null;
  const picture = pictureOf(clothes.shirt);
  const code = picture + (back ? NAME_STEP : 0) + (clothes.skirt === null ? 0 : SKIRT_STEP);
  const material = printed(toonMaterial(colour), code, back ?? shirtSheet());
  if (back) ownTextures(material, [back]);
  return {
    material,
    setName(next) {
      if (!back || shirtName(next) === shirtName(name)) return;
      name = next;
      back.needsUpdate = true;
    },
  };
}

/**
 * The shirt laid flat for {@link shirtFront}, in a box this big: its body, one
 * sleeve (the other is its mirror) with the seam between them, and its neck.
 */
export const FLAT = {
  wide: 344,
  high: 340,
  body: 'M112 10Q172 58 232 10L294 34V326Q172 342 50 326V34z',
  sleeve: 'M54 33Q20 46 4 128L54 144z',
  seam: 'M50 34V138',
  neck: 'M112 10Q172 58 232 10',
} as const;
/** Where her own drawing is on it: across her chest, all of it, in the same proportions as on her. */
export const FLAT_DRAWN = { x: 56, y: 76, wide: 232, high: (232 * DRAWN.high) / DRAWN.wide } as const;
/** The body's own left and right, which a football shirt's front fills. */
const FLAT_BODY = { left: 50, right: 294 } as const;
/** The lines inside it; the one round it is every picture's (`ui/inkOutline.ts`). */
export const FLAT_LINE = 6;
export const FLAT_RIM = 26;

/** The shade of the rim and hem of a shirt of `colour` that is not a football shirt. */
export const shirtTrim = (colour: number): number => new Color(colour).multiplyScalar(0.82).getHex();

/**
 * **A shirt's front by itself, laid flat**: what its button and its tab show,
 * `px` along its longer side. No child in it, so the print is as large as it can be.
 */
export function shirtFront(kind: ShirtKind, colour: number, sleeves: number, px: number, drawing = ''): HTMLCanvasElement {
  const football = FOOTBALL[kind];
  const scale = px / FLAT.wide;
  const [canvas, ctx] = canvasOf(px, Math.round(FLAT.high * scale));
  ctx.scale(scale, scale);
  const body = new Path2D(FLAT.body);
  const sleeve = new Path2D(FLAT.sleeve);
  const seam = new Path2D(FLAT.seam);
  const neck = new Path2D(FLAT.neck);
  const bothSides = (draw: () => void): void => {
    draw();
    ctx.save();
    ctx.transform(-1, 0, 0, 1, FLAT.wide, 0);
    draw();
    ctx.restore();
  };
  ctx.fillStyle = css(football?.sleeves ?? sleeves);
  bothSides(() => ctx.fill(sleeve));
  ctx.fillStyle = css(football?.body ?? colour);
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  const hers = kind === 'mine' ? unpackDrawing(drawing) : null;
  if (hers) ctx.drawImage(drawingCanvas(hers), FLAT_DRAWN.x, FLAT_DRAWN.y, FLAT_DRAWN.wide, FLAT_DRAWN.high);
  if (kind !== 'plain' && kind !== 'mine') {
    ctx.save();
    // A football shirt's trim runs from side to side; a picture is as big as the body holds.
    const cell = football ? (FLAT_BODY.right - FLAT_BODY.left) / (CELL_W * 0.86) : 0.92;
    ctx.translate(FLAT.wide / 2, football ? 34 : 190);
    ctx.scale(cell, cell);
    ctx.translate(-CELL_W / 2, football ? 0 : -CELL_H / 2);
    drawPicture(ctx, SHIRT_PICTURES[kind]());
    ctx.restore();
  }
  ctx.strokeStyle = INK_LINE.colour;
  ctx.lineWidth = (FLAT_RIM + FLAT_LINE) * 2;
  ctx.stroke(neck);
  ctx.strokeStyle = css(football?.collar ?? shirtTrim(colour));
  ctx.lineWidth = FLAT_RIM * 2;
  ctx.stroke(neck);
  ctx.restore();
  ctx.strokeStyle = INK_LINE.colour;
  ctx.lineWidth = FLAT_LINE;
  ctx.lineCap = 'round';
  bothSides(() => ctx.stroke(seam));
  return canvas;
}

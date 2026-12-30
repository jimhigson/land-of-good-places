import { CanvasTexture, Color, Matrix4, SRGBColorSpace, Vector4, type MeshToonMaterial, type Texture } from 'three';
import { paintedTexture } from '../../core/paintedTexture';
import { FOOTBALL_KITS, type FootballKit, type ShirtKind } from '../../state/types';
import { ART } from '../style/artPalette';
import { markShared, ownTextures, toonMaterial } from '../style/materials';
import { DRAWN, drawingCanvas, WHOLE, WORN } from './drawnShirt';
import { FLAT, FLAT_LINE, FLAT_RIM, openDrawing, wornDrawing } from './shirtCut';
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

export type KitPattern = 'plain' | 'stripes' | 'hoops';

/** One set of colours of the football shirt. Its open neck and its rim are its {@link other} colour. */
export interface Kit {
  readonly body: number;
  readonly other: number;
  /** How the other colour goes over the body, all the way round it. */
  readonly pattern: KitPattern;
  /** Sleeves in the other colour. */
  readonly otherSleeves: boolean;
  readonly letters: number;
}

const kit = (body: number, other: number, letters: number, pattern: KitPattern = 'plain', otherSleeves = false): Kit => ({ body, other, letters, pattern, otherSleeves });
const WHITE = ART.shirtWhite;

/** Every kit but the Lionesses', whose print is a picture of its own (`shirtPictures.ts`). */
export type PlainKit = Exclude<FootballKit, 'lionesses'>;
const PLAIN_KITS = FOOTBALL_KITS.filter((name): name is PlainKit => name !== 'lionesses');

/** The colours the football shirt comes in, the first of them the one it starts in. */
export const KITS: Readonly<Record<PlainKit, Kit>> = {
  redWhite: kit(ART.kitRed, WHITE, WHITE, 'plain', true),
  red: kit(ART.kitRed, ART.kitDarkRed, WHITE),
  skyWhite: kit(ART.kitSky, WHITE, ART.kitNavy),
  blueWhite: kit(ART.kitRoyal, WHITE, WHITE),
  claretBlue: kit(ART.kitClaret, ART.kitPaleBlue, WHITE, 'plain', true),
  blackWhiteStripes: kit(WHITE, ART.kitBlack, ART.kitBlack, 'stripes'),
  redWhiteStripes: kit(ART.kitRed, WHITE, WHITE, 'stripes'),
  greenWhiteHoops: kit(WHITE, ART.kitGreen, ART.kitGreen, 'hoops', true),
  whiteNavy: kit(WHITE, ART.kitNavy, ART.kitNavy),
  yellowGreen: kit(ART.kitYellow, ART.kitGreen, ART.kitGreen),
  blueRedStripes: kit(ART.kitRoyal, ART.kitDarkRed, ART.kitYellow, 'stripes'),
  redBlackStripes: kit(ART.kitRed, ART.kitBlack, WHITE, 'stripes', true),
  orange: kit(ART.kitOrange, ART.kitBlack, ART.kitBlack),
  blueWhiteStripes: kit(WHITE, ART.kitPaleBlue, ART.kitNavy, 'stripes', true),
};

const LIONESSES: FootballColours = { body: WHITE, sleeves: WHITE, collar: ART.englandBlue, letters: ART.englandBlue };

export const isFootball = (kind: ShirtKind): boolean => kind === 'football';

const isLionesses = (clothes: Pick<CrowdClothes, 'shirt' | 'kit'>): boolean => isFootball(clothes.shirt) && clothes.kit === 'lionesses';

const kitOf = ({ shirt, kit = 'redWhite' }: Pick<CrowdClothes, 'shirt' | 'kit'>): PlainKit | null => (isFootball(shirt) && kit !== 'lionesses' ? kit : null);

/** Which picture is on a shirt that has one. */
const pictureOf = (clothes: Pick<CrowdClothes, 'shirt' | 'kit'>): keyof typeof SHIRT_PICTURES | null =>
  clothes.shirt === 'plain' || clothes.shirt === 'mine' ? null : isLionesses(clothes) ? 'lionesses' : clothes.shirt;

/** The colours of a football shirt, which are its own and not the shirt colour she chose; `null` for any other. */
export function footballColours(clothes: Pick<CrowdClothes, 'shirt' | 'kit'>): FootballColours | null {
  if (isLionesses(clothes)) return LIONESSES;
  const name = kitOf(clothes);
  if (!name) return null;
  const { body, other, otherSleeves, letters } = KITS[name];
  return { body, sleeves: otherSleeves ? other : body, collar: other, letters };
}

const PICTURES = Object.keys(SHIRT_PICTURES) as (keyof typeof SHIRT_PICTURES)[];
const FIRST_FOOTBALL = PICTURES.indexOf('football') + 1;
/** The football shirt's pictures are numbered from here instead, one for each kit; all have the one badge. */
const FIRST_KIT = PICTURES.length + 1;
/** Her own drawing, after them all: it is on no sheet, and no crowd wears it. */
const MINE = FIRST_KIT + PLAIN_KITS.length;

/** How many stripes go half way round her, and how deep a hoop is, in body metres. */
const STRIPES = 9;
const HOOP = 0.085;
/** The open neck: half its width across the cell, and how far down it opens, outside and in. */
const NECK = { x: CELL_W / 2, top: 26, out: [48, 62], in: [32, 44] } as const;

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
  fitText(ctx, text, wide / 2, high * 0.15, wide * 0.94, high * 0.19);
  // Between her hair, which comes lower as she leans into a walk, and her bag, as she is seen from above.
  fitText(ctx, String(number), wide / 2, high * 0.64, wide * 0.6, high * 0.4);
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
  readonly letters: number;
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
      crowdNames.forEach(({ letters, name, number }, i) => {
        ctx.save();
        ctx.translate((i % NAMES_ACROSS) * NAME_W, NAMES_FROM + Math.floor(i / NAMES_ACROSS) * NAME_H);
        drawBack(ctx, NAME_W, NAME_H, name, number, letters);
        ctx.restore();
      });
      return canvas;
    }),
  );
  return sheet;
}

/** The cell that `name` stands in, from 1, printed there the first time it is asked for; 0 with none left. */
function nameCell(letters: number, name: string, number: number): number {
  const at = crowdNames.findIndex((had) => had.letters === letters && had.name === name && had.number === number);
  if (at >= 0) return at + 1;
  if (crowdNames.length >= CROWD_NAMES) return 0;
  crowdNames.push({ letters, name, number });
  shirtSheet().needsUpdate = true;
  return crowdNames.length;
}

/** More than {@link MINE}. */
const NAME_STEP = 32;
const SKIRT_STEP = 1024;

/** What a child of a crowd has on, as far as her clothes go. */
export interface CrowdClothes {
  readonly shirt: ShirtKind;
  /** The colours of the football shirt; red and white unless told. */
  readonly kit?: FootballKit;
  /** On the back of a football shirt. */
  readonly name: string;
  readonly number: number;
  /** Her skirt's colour, or none. */
  readonly skirt: number | null;
}

/** Which picture, from 1; 0 for a plain shirt. */
function pictureCode(clothes: Pick<CrowdClothes, 'shirt' | 'kit'>): number {
  const kit = kitOf(clothes);
  if (kit) return FIRST_KIT + PLAIN_KITS.indexOf(kit);
  const picture = pictureOf(clothes);
  return picture ? PICTURES.indexOf(picture) + 1 : 0;
}

/** A shirt as one whole number: which picture, whose name, and whether shorts show under it. */
export function shirtCode(clothes: CrowdClothes): number {
  const football = footballColours(clothes);
  const name = football ? nameCell(football.letters, clothes.name, clothes.number) : 0;
  return pictureCode(clothes) + name * NAME_STEP + (clothes.skirt === null ? 0 : SKIRT_STEP);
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
uniform mat4 shirtPart;
#endif`;
const VERTEX_COLOUR = `#include <color_vertex>
vShirtAt = position;
#ifdef USE_INSTANCING_COLOR
vShirtCode = floor(instanceColor.r * 0.5);
vColor.r -= vShirtCode * 2.0;
#else
vShirtCode = shirtCode;
vShirtAt = (shirtPart * vec4(position, 1.0)).xyz;
#endif`;
const FRAGMENT = `#include <common>
varying vec3 vShirtAt;
varying float vShirtCode;
uniform sampler2D shirtSheet;
uniform vec4 shirtKits[${PLAIN_KITS.length}];
#ifndef SHIRT_CROWD
uniform sampler2D shirtBack;
#endif`;
const FRAGMENT_COLOUR = `#include <color_fragment>
{
  vec2 shirtAt = vec2(vShirtAt.x * ${f(TORSO.x)}, vShirtAt.y + ${f(TORSO.y)});
  vec2 shirtUv = vec2(shirtAt.x / ${f(FRONT.wide)} + 0.5, (${f(FRONT.top)} - shirtAt.y) / ${f(FRONT.high)});
  vec2 shirtDx = dFdx(shirtUv);
  vec2 shirtDy = dFdy(shirtUv);
  // Stripes go round her, one in the middle of her front; hoops go down her.
  float stripe = atan(vShirtAt.x, vShirtAt.z) * ${f(STRIPES / Math.PI)};
  float hoop = (${f(FRONT.top)} - shirtAt.y) / ${f(HOOP)};
  float stripeSoft = length(fwidth(vShirtAt.xz)) / max(length(vShirtAt.xz), 0.01) * ${f(STRIPES / Math.PI)};
  float hoopSoft = fwidth(hoop);
  float code = floor(vShirtCode + 0.5);
  bool shorts = false;
  if (code >= ${f(SKIRT_STEP)}) {
    code -= ${f(SKIRT_STEP)};
    shorts = shirtAt.y < ${f(SHORTS_TOP)};
    if (shorts) diffuseColor.rgb = vec3(${f(shorts.r)}, ${f(shorts.g)}, ${f(shorts.b)});
  }
  float named = floor(code / ${f(NAME_STEP)});
  float printed = code - named * ${f(NAME_STEP)};
  vec2 backUv = vec2(0.5 - shirtAt.x / ${f(BACK.wide)}, (${f(BACK.top)} - shirtAt.y) / ${f(BACK.high)});
  bool onBack = vShirtAt.z < 0.0 && backUv.x > 0.0 && backUv.x < 1.0 && backUv.y > 0.0 && backUv.y < 1.0;
  if (printed > ${f(FIRST_KIT - 0.5)} && printed < ${f(MINE - 0.5)}) {
    vec4 other = shirtKits[int(printed - ${f(FIRST_KIT)} + 0.5)];
    printed = ${f(FIRST_FOOTBALL)};
    float band = other.w > 1.5 ? hoop : stripe;
    float soft = min(0.5, 0.75 * (other.w > 1.5 ? hoopSoft : stripeSoft));
    float much = other.w > 0.5 ? smoothstep(0.5 - soft, 0.5 + soft, abs(fract(band * 0.5) * 2.0 - 1.0)) : 0.0;
    // Her name and number are on a plain patch, so they can be read.
    if (onBack && named > 0.5) much = 0.0;
    if (vShirtAt.z > 0.0 && shirtUv.y > ${f(NECK.top / CELL_H)}) {
      vec2 neck = vec2(abs(shirtUv.x * ${f(CELL_W)} - ${f(NECK.x)}), shirtUv.y * ${f(CELL_H)} - ${f(NECK.top)});
      float px = ${f(CELL_H)} * length(shirtDy) + 0.01;
      float outside = dot(neck, vec2(${f(1 / NECK.out[0])}, ${f(1 / NECK.out[1])}));
      float inside = dot(neck, vec2(${f(1 / NECK.in[0])}, ${f(1 / NECK.in[1])}));
      much = mix(much, 1.0, 1.0 - smoothstep(1.0 - px / ${f(NECK.out[1])}, 1.0 + px / ${f(NECK.out[1])}, outside));
      much *= smoothstep(1.0 - px / ${f(NECK.in[1])}, 1.0 + px / ${f(NECK.in[1])}, inside);
    }
    if (!shorts) diffuseColor.rgb = mix(diffuseColor.rgb, other.rgb, much);
  }
  #ifndef SHIRT_CROWD
  // Her own drawing goes over all of the shirt, from sleeve to sleeve, and through to her back:
  // it is mirrored there, so what goes off one side goes on round it.
  if (printed > ${f(MINE - 0.5)}) {
    vec2 uv = vec2(shirtAt.x / ${f(DRAWN.wide)} + 0.5, (${f(DRAWN.top)} - shirtAt.y) / ${f(DRAWN.high)});
    if (!shorts && uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
      vec2 on = vec2(${f(FRONT.wide / DRAWN.wide)}, ${f(FRONT.high / DRAWN.high)});
      vec4 print = textureGrad(shirtBack, uv, shirtDx * on, shirtDy * on);
      diffuseColor.rgb = diffuseColor.rgb * (1.0 - print.a) + print.rgb;
    }
    printed = 0.0;
  }
  #endif
  if (printed > 0.5 && shirtUv.y > 0.0 && shirtUv.y < 1.0 && shirtUv.x > 0.0 && shirtUv.x < 1.0) {
    bool behind = vShirtAt.z < 0.0;
    vec4 print = vec4(0.0);
    // A football shirt's sides go all the way round.
    if (!behind || (printed > ${f(FIRST_FOOTBALL - 0.5)} && abs(shirtUv.x - 0.5) > 0.3)) {
      vec2 cell = vec2(mod(printed - 1.0, 2.0), floor((printed - 1.0) * 0.5));
      vec2 size = vec2(${f(CELL_W / SHEET)}, ${f(CELL_H / SHEET)});
      print = textureGrad(shirtSheet, (cell + shirtUv) * size, shirtDx * size, shirtDy * size);
    } else {
      vec2 on = vec2(${f(FRONT.wide / BACK.wide)}, ${f(FRONT.high / BACK.high)});
      if (onBack) {
        #ifdef SHIRT_CROWD
        if (named > 0.5) {
          vec2 size = vec2(${f(NAME_W / SHEET)}, ${f(NAME_H / SHEET)});
          vec2 cell = vec2(mod(named - 1.0, ${f(NAMES_ACROSS)}), floor((named - 1.0) / ${f(NAMES_ACROSS)}));
          print = textureGrad(shirtSheet, (cell + backUv) * size + vec2(0.0, ${f(NAMES_FROM / SHEET)}), shirtDx * on * size, shirtDy * on * size);
        }
        #else
        if (named > 0.5) print = textureGrad(shirtBack, backUv, shirtDx * on, shirtDy * on);
        #endif
      }
    }
    diffuseColor.rgb = diffuseColor.rgb * (1.0 - print.a) + print.rgb;
  }
}`;

/** Each kit's other colour, and which pattern it is in. */
const KIT_UNIFORM = /* @__PURE__ */ PLAIN_KITS.map((name) => {
  const { other, pattern } = KITS[name];
  const { r, g, b } = new Color(other);
  return new Vector4(r, g, b, pattern === 'stripes' ? 1 : pattern === 'hoops' ? 2 : 0);
});

/** The torso itself: everything printed is measured from there. */
const ON_TORSO = /* @__PURE__ */ new Matrix4();

function printed(material: MeshToonMaterial, code: number, back: Texture, part = ON_TORSO): MeshToonMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms['shirtSheet'] = { value: shirtSheet() };
    shader.uniforms['shirtKits'] = { value: KIT_UNIFORM };
    shader.uniforms['shirtCode'] = { value: code };
    shader.uniforms['shirtBack'] = { value: back };
    shader.uniforms['shirtPart'] = { value: part };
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
  /** For a shirt drawn on all over, the rest of it. */
  readonly rest?: DrawnRest;
  /** Prints another name on her back. */
  setName(name: string): void;
}

/** The other parts of a shirt she has drawn on, each with the same drawing on it, going on from one to the next. */
export interface DrawnRest {
  readonly collar: MeshToonMaterial;
  readonly hem: MeshToonMaterial;
  readonly sleeves: readonly [left: MeshToonMaterial, right: MeshToonMaterial];
  /** Where the part with this material hangs on her body while her arms are down: that is where it is drawn on. */
  hang(material: MeshToonMaterial, at: Matrix4): void;
}

/** {@link CrowdClothes}, and what she has drawn for her own T-shirt, packed (`state/shirtDrawing.ts`). */
export type ShirtClothes = CrowdClothes & { readonly drawing?: string };

/** One child's own shirt, `colour` where nothing is printed. */
export function createShirt(colour: number, clothes: ShirtClothes): Shirt {
  const football = footballColours(clothes);
  let name = clothes.name;
  const drawing = clothes.shirt === 'mine' ? wornDrawing(clothes.drawing) : null;
  if (drawing) {
    const picture = printTexture(() => drawingCanvas(drawing, WORN));
    const mine = printed(toonMaterial(colour), MINE + (clothes.skirt === null ? 0 : SKIRT_STEP), picture);
    ownTextures(mine, [picture]);
    const places = new Map<MeshToonMaterial, Matrix4>();
    const other = (shade: number): MeshToonMaterial => {
      const at = new Matrix4();
      const material = printed(toonMaterial(shade), MINE, picture, at);
      places.set(material, at);
      return material;
    };
    const trim = shirtTrim(colour);
    const rest: DrawnRest = {
      collar: other(trim), hem: other(trim), sleeves: [other(colour), other(colour)],
      hang: (material, at) => void places.get(material)?.makeScale(TORSO.x, 1, 1).setPosition(0, TORSO.y, 0).invert().multiply(at),
    };
    return { material: mine, rest, setName: () => {} };
  }
  const back = football
    ? printTexture(() => {
        const [canvas, ctx] = canvasOf(OWN_W, OWN_H);
        drawBack(ctx, OWN_W, OWN_H, name, clothes.number, football.letters);
        return canvas;
      })
    : null;
  const code = pictureCode(clothes) + (back ? NAME_STEP : 0) + (clothes.skirt === null ? 0 : SKIRT_STEP);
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

/** The back of a football shirt over the back of a wheelchair. */
export interface ChairCloth {
  readonly material: MeshToonMaterial;
  setName(name: string): void;
  /** Where the part with this material is on the chair, and how far back its middle is. */
  hang(at: Matrix4, middle: number): void;
}

/** Her name and number on the back of her chair, metres: beside her bag, and as high as the backrest. */
const ON_CHAIR = { x: -0.18, wide: 0.34, top: 0.71, high: 0.44 } as const;
const CHAIR_W = 340;

export function createChairCloth(clothes: ShirtClothes): ChairCloth | null {
  const football = footballColours(clothes);
  if (!football) return null;
  let name = clothes.name;
  const back = printTexture(() => {
    const [canvas, ctx] = canvasOf(CHAIR_W, Math.round((CHAIR_W * ON_CHAIR.high) / ON_CHAIR.wide));
    drawBack(ctx, canvas.width, canvas.height, name, clothes.number, football.letters);
    return canvas;
  });
  const part = new Matrix4();
  const material = printed(toonMaterial(football.body), FIRST_FOOTBALL + NAME_STEP, back, part);
  ownTextures(material, [back]);
  const across = BACK.wide / ON_CHAIR.wide / TORSO.x;
  const up = BACK.high / ON_CHAIR.high;
  return {
    material,
    setName(next) {
      if (shirtName(next) === shirtName(name)) return;
      name = next;
      back.needsUpdate = true;
    },
    hang: (at, middle) => void part.set(across, 0, 0, -ON_CHAIR.x * across, 0, up, 0, BACK.top - TORSO.y - ON_CHAIR.top * up, 0, 0, 1, -middle, 0, 0, 0, 1).multiply(at),
  };
}

/** The body's own left and right, which a football shirt's front fills. */
const FLAT_BODY = { left: 50, right: 294 } as const;

/** The shade of the rim and hem of a shirt of `colour` that is not a football shirt. */
export const shirtTrim = (colour: number): number => new Color(colour).multiplyScalar(0.82).getHex();

/** A kit's pattern and open neck in a picture's cell, as the shader has them on her, and on down past the cell's end. */
function drawKit(ctx: CanvasRenderingContext2D, { body, other, pattern }: Kit): void {
  ctx.fillStyle = css(other);
  const across = CELL_W * 0.86;
  const wide = across / STRIPES;
  if (pattern === 'stripes') for (let i = -4; i <= 4; i += 2) ctx.fillRect(NECK.x + (i - 0.5) * wide, -CELL_H, wide, CELL_H * 4);
  const deep = (HOOP / FRONT.high) * CELL_H;
  if (pattern === 'hoops') for (let y = -deep / 2; y < CELL_H * 3; y += deep * 2) ctx.fillRect(0, y, CELL_W, deep);
  for (const [colour, [x, y]] of [[other, NECK.out], [body, NECK.in]] as const) {
    ctx.fillStyle = css(colour);
    ctx.fill(new Path2D(`M${NECK.x - x} ${NECK.top}h${2 * x}L${NECK.x} ${NECK.top + y}z`));
  }
}

/**
 * **A shirt's front by itself, laid flat**: what its button and its tab show,
 * `px` along its longer side. No child in it, so the print is as large as it can be.
 */
export function shirtFront(clothes: Pick<ShirtClothes, 'shirt' | 'kit' | 'drawing'>, colour: number, sleeves: number, px: number): HTMLCanvasElement {
  const picture = pictureOf(clothes);
  const football = footballColours(clothes);
  const kit = kitOf(clothes);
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
  if (picture) {
    ctx.save();
    // A football shirt's trim runs from side to side; a picture is as big as the body holds.
    const cell = football ? (FLAT_BODY.right - FLAT_BODY.left) / (CELL_W * 0.86) : 0.92;
    ctx.translate(FLAT.wide / 2, football ? 34 : 190);
    ctx.scale(cell, cell);
    ctx.translate(-CELL_W / 2, football ? 0 : -CELL_H / 2);
    if (kit) drawKit(ctx, KITS[kit]);
    drawPicture(ctx, SHIRT_PICTURES[picture]());
    ctx.restore();
  }
  ctx.strokeStyle = INK_LINE.colour;
  ctx.lineWidth = (FLAT_RIM + FLAT_LINE) * 2;
  ctx.stroke(neck);
  ctx.strokeStyle = css(football?.collar ?? shirtTrim(colour));
  ctx.lineWidth = FLAT_RIM * 2;
  ctx.stroke(neck);
  ctx.restore();
  // Her own drawing goes over all of it, rim and sleeves too.
  const hers = clothes.shirt === 'mine' ? openDrawing(clothes.drawing) : null;
  if (hers) {
    ctx.save();
    const on = new Path2D(FLAT.body);
    on.addPath(sleeve);
    on.addPath(sleeve, new DOMMatrix([-1, 0, 0, 1, FLAT.wide, 0]));
    ctx.clip(on);
    ctx.drawImage(drawingCanvas(hers, WHOLE), 0, 0, FLAT.wide, (WHOLE.h / WHOLE.w) * FLAT.wide);
    ctx.restore();
  }
  ctx.strokeStyle = INK_LINE.colour;
  ctx.lineWidth = FLAT_LINE;
  ctx.lineCap = 'round';
  bothSides(() => ctx.stroke(seam));
  return canvas;
}

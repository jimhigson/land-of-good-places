import { Mesh, type BufferGeometry, type CanvasTexture, type MeshToonMaterial } from 'three';
import { decal, markShared, showMap, toonMaterial } from './materials';
import {
  facePatchGeometry,
  markBakedFace,
  EXPRESSIONS,
  expressionPaints,
  paintFace,
  paintExpressionsOnFill,
  type Expression,
  type FacePaintOptions,
  type FacePatch,
  type FacePatchOptions,
} from './faces';

/**
 * A face patch whose canvas textures are painted once and shared by every copy.
 *
 * {@link createFacePatch} paints a fresh set of `EXPRESSIONS` (see `faces.ts`)
 * per call, which is exactly right for a hero character and exactly wrong for
 * a shop full of identical shopkeepers: seven of them would each multiply the
 * expression count in 256² canvases on their own, and the whole game is
 * budgeted at forty (ASSET_MANIFEST.md, "texture budget").
 *
 * Anything that appears more than once or twice with the same face should paint
 * through here and pass a stable `key`. Materials are still one per instance —
 * only the textures and the patch geometry are shared — so the floor fader can
 * go on claiming and cloning materials per storey without one shopkeeper's fade
 * bleeding into another's.
 */
interface CachedFace {
  readonly expressions: Record<Expression, CanvasTexture>;
  readonly geometry: BufferGeometry;
}

const cache = new Map<string, CachedFace>();
/** Every face painted for {@link sharedFacePatch}, by what is painted in it. */
const pictures = new Map<string, CanvasTexture>();

/** Eyes drawn as a line, with no iris to colour (`drawEye`). */
const SHUT_EYES: ReadonlySet<FacePaintOptions['eyeStyle']> = new Set(['closedHappy', 'archHappy', 'worried']);

/**
 * One texture per picture: two keys whose faces come out the same share it.
 * Four eye colours make four open-eyed faces and one with its eyes shut.
 */
function sharedExpressions(base: FacePaintOptions): Record<Expression, CanvasTexture> {
  const paints = expressionPaints(base);
  const out = {} as Record<Expression, CanvasTexture>;
  for (const name of EXPRESSIONS) {
    const paint = SHUT_EYES.has(paints[name].eyeStyle) ? { ...paints[name], iris: null } : paints[name];
    const key = JSON.stringify(Object.entries(paint).sort(([a], [b]) => (a < b ? -1 : 1)));
    let texture = pictures.get(key);
    if (!texture) {
      texture = markShared(paintFace(paint));
      pictures.set(key, texture);
    }
    out[name] = texture;
  }
  return out;
}

export function sharedFacePatch(key: string, options: FacePatchOptions): FacePatch {
  const { radius, spreadX = 1.7, spreadY = 1.7, tilt = 0.1, ...paint } = options;

  let entry = cache.get(key);
  if (!entry) {
    entry = {
      expressions: sharedExpressions(paint),
      geometry: facePatchGeometry(radius * 1.012, spreadX, spreadY, tilt),
    };
    // This cache owns them, so no `disposeTree` may free them — every pet in the
    // park wears this one face, and the character creator's preview disposes a
    // pet on every tap. See the ownership note in `materials.ts`.
    markShared(entry.geometry);
    cache.set(key, entry);
  }

  const expressions = entry.expressions;
  const material = toonMaterial(0xffffff, { map: expressions.neutral, transparent: true });
  material.alphaTest = 0.02;
  const mesh = decal(new Mesh(entry.geometry, material));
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

/** A baked face whose textures are shared by every head of one kind. */
export interface SharedBakedFace {
  /** This head's own material: its map is one of the shared expressions. */
  readonly material: MeshToonMaterial;
  readonly expressions: Record<Expression, CanvasTexture>;
  setExpression(name: Expression): void;
  /** Gives a head whose UVs **are** the face window this face, and flags it. */
  applyTo(mesh: Mesh): void;
}

const bakedCache = new Map<string, Record<Expression, CanvasTexture>>();

/**
 * {@link sharedFacePatch}'s baked counterpart, for an **authored** head whose
 * UVs are its face window (the pets' `critter-head`, `art/blend/pets_build.py`):
 * the face is painted into the head's own texture on its own fur colour
 * (`createBakedFace`'s rule, and `src/art/models/CLAUDE.md`'s), not onto a
 * patch in front of it.
 *
 * Baking costs one texture set **per colour**, which is why `faces.ts` keeps
 * patches for heads whose colour comes from elsewhere. Here every head of a
 * `key` is one colour — every kitten is tan — so one set per key serves them
 * all, painted on first use and never freed by `disposeTree` (`markShared`).
 * The material is still one per head, so one pet blinking asleep in her bed
 * does not shut every other kitten's eyes. `under` paints a marking beneath the
 * face in the window's own coordinates (`FaceFillLayers.under`) — the puff's
 * tummy — and is part of what `key` names, so one key must always pass the same.
 */
export function sharedBakedFace(
  key: string,
  fill: number,
  paint: FacePaintOptions,
  under?: (ctx: CanvasRenderingContext2D, size: number) => void,
): SharedBakedFace {
  const cacheKey = `${key}:${fill.toString(16)}`;
  let expressions = bakedCache.get(cacheKey);
  if (!expressions) {
    expressions = paintExpressionsOnFill(fill, paint, under);
    for (const texture of Object.values(expressions)) markShared(texture);
    bakedCache.set(cacheKey, expressions);
  }
  const set = expressions;
  const material = toonMaterial(0xffffff, { map: set.neutral });
  return {
    material,
    expressions: set,
    setExpression(name: Expression) {
      showMap(material, set[name]);
    },
    applyTo(mesh: Mesh) {
      mesh.material = material;
      markBakedFace(mesh);
    },
  };
}

/** Frees every shared face. Only needed when tearing the whole game down. */
export function disposeSharedFaces(): void {
  for (const entry of cache.values()) {
    entry.geometry.dispose();
  }
  cache.clear();
  for (const texture of pictures.values()) texture.dispose();
  pictures.clear();
  for (const set of bakedCache.values()) for (const texture of Object.values(set)) texture.dispose();
  bakedCache.clear();
}

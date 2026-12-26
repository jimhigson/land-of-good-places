import {
  BackSide,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  NoColorSpace,
  type BufferGeometry,
  type MeshToonMaterial,
} from 'three';
import type * as GlassesGlbModule from '../assets/glassesGlb';
import { PALETTE } from '../style/bridge';
import { ART } from '../style/artPalette';
import { expandQuantizedPart, glbCanvasTexture, readGlbParts, z85ToArrayBuffer, type GlbPart } from '../style/glb';
import { inkTint, markShared, outlineGeometry, solid, toonMaterial } from '../style/materials';
import type { AssetHandle } from '../style/asset';
import { visibleTop } from '../style/measure';
import { chunkPart } from '../../world/lazyChunks';
import {
  GLASSES_KINDS as STATE_GLASSES_KINDS,
  defaultGlassesColours,
  type GlassesFrameColour,
  type GlassesKind,
  type GlassesLensColour,
} from '../../state/types';
import { notToon } from '../style/notToon';

/**
 * **Her glasses** — sunglasses, star glasses and heart glasses, modelled in
 * Blender (Jim, 21 December 2026: *"model them in modelling software pls. The
 * sunglasses should be like normal sunglasses with their frame colour
 * choosable. In fact, all should have frame and lens colour choosable, and have
 * transparent lenses."*).
 *
 * ## Where everything lives
 *
 * * **The shapes** are `art/blend/glasses_build.py`'s (numbers in
 *   `glasses_constants.py`), fitted to the kid's own head, eyes and ears as
 *   measured off a built kid (`art/blend/glasses_fit.json`, written by
 *   `pnpm run export:glasses-fit`). `pnpm run blend:glasses` builds, exports
 *   and packs them into `art/assets/glassesGlb.ts`. Each kind is two nodes:
 *   `<kind>.frame` (rims, bridge and the arms that run back over her ears) and
 *   `<kind>.lens` (both lenses, one see-through surface).
 * * **The colours** are here: {@link GLASSES_FRAME_SWATCHES} and
 *   {@link GLASSES_LENS_SWATCHES}, keyed by the names her save keeps
 *   (`state/types.ts`' `GLASSES_FRAME_COLOURS`/`GLASSES_LENS_COLOURS`).
 * * **Putting them on** is `kid.glassesAnchor.add(createGlasses(...).root)` —
 *   the file is authored in that anchor's frame, in metres, so there is no
 *   offset or scale to apply.
 *
 * ## See-through lenses
 *
 * A lens is one surface, drawn from both sides (so it never vanishes from a
 * camera that has swung past its edge) after everything solid, without writing
 * depth: her painted eyes show through it whatever the tint. Its UVs run across
 * each lens, and a small painted glint ({@link lensGlint}) puts the two white
 * streaks of a cartoon lens on it — in its own UV space, as ART_DIRECTION §3
 * asks of anything painted on a worn thing, rather than a second floating mesh.
 *
 * ## A chunk of its own
 *
 * The model is a lazy chunk, {@link GLASSES_GLB}: the boot set has no room
 * for it, and most children wear no glasses. `main.ts`'s `loadGame()` fetches
 * it with the game; anything that asks for a pair before then (the creator's
 * preview, the wardrobe, an icon) gets an empty `root` at once that the pair
 * is put into the moment the chunk lands — the pets' clothes do the same.
 * Node checks provide it up front (`scripts/lib/eagerInteriors.mts`).
 */
export type { GlassesKind } from '../../state/types';

export const GLASSES_KINDS: readonly GlassesKind[] = STATE_GLASSES_KINDS;

/** One colour she can paint a frame. */
export interface FrameSwatch {
  readonly colour: number;
  readonly label: string;
}

/** One tint she can give her lenses: its colour, and how much of her eyes it lets through. */
export interface LensSwatch {
  readonly colour: number;
  /** 0 clear glass … 1 opaque. Every one is well short of opaque: her eyes always show. */
  readonly opacity: number;
  readonly label: string;
}

/**
 * **Every frame colour**, by the name her save keeps. A `Record` over the whole
 * union, so a name added to `state/types.ts` and not painted here does not
 * compile. Only named colours (ART_DIRECTION §5).
 */
export const GLASSES_FRAME_SWATCHES: Readonly<Record<GlassesFrameColour, FrameSwatch>> = {
  cherry: { colour: ART.jumperRed, label: 'Cherry' },
  coral: { colour: PALETTE.flowerRed, label: 'Coral' },
  pink: { colour: ART.heartPink, label: 'Pink' },
  sunshine: { colour: PALETTE.flowerYellow, label: 'Sunshine' },
  mint: { colour: PALETTE.markerMint, label: 'Mint' },
  sky: { colour: PALETTE.markerSky, label: 'Sky' },
  lilac: { colour: ART.miniLilac, label: 'Lilac' },
  midnight: { colour: ART.glassesMidnight, label: 'Midnight' },
};

/**
 * **Every lens tint**, by the name her save keeps — see
 * {@link GLASSES_FRAME_SWATCHES}. The paler a tint, the more of it there is,
 * so each still reads as its colour over a face; none is more than about half
 * opaque, so her eyes always show through.
 */
export const GLASSES_LENS_SWATCHES: Readonly<Record<GlassesLensColour, LensSwatch>> = {
  smoke: { colour: ART.glassesSmoke, opacity: 0.5, label: 'Smoky' },
  amber: { colour: ART.glassesAmber, opacity: 0.48, label: 'Amber' },
  rose: { colour: PALETTE.blossomPink, opacity: 0.5, label: 'Rose' },
  lemon: { colour: PALETTE.flowerYellow, opacity: 0.5, label: 'Lemon' },
  sky: { colour: PALETTE.markerSky, opacity: 0.48, label: 'Sky' },
  mint: { colour: PALETTE.markerMint, opacity: 0.48, label: 'Mint' },
  lilac: { colour: PALETTE.markerLilac, opacity: 0.5, label: 'Lilac' },
  clear: { colour: PALETTE.glassTint, opacity: 0.22, label: 'Clear' },
};

/**
 * Ink outline round the frame, in metres (ART_DIRECTION §2: 0.016–0.022 on the
 * kid and props). Under that range on purpose: a rim is only a few
 * centimetres wide, and a heavier line swallows it. Exported for the review
 * renders (`art/blend/glasses_render.py`), which draw the same line.
 */
export const GLASSES_FRAME_INK = 0.012;

/** The glint's emissive strength: enough to read as a white streak on the darkest tint. */
const GLINT_EMISSIVE = ART.cream;

/**
 * **The glasses' model, a chunk of its own** — see the file header. Built on
 * {@link chunkPart}, so a fetch that fails is retried under a fresh URL.
 */
export const GLASSES_GLB = chunkPart<typeof GlassesGlbModule>(
  'the glasses',
  'src/art/assets/glassesGlb.ts',
  () => import('../assets/glassesGlb'),
);

let readParts: Map<string, GlbPart> | null = null;
const hulls = new Map<string, BufferGeometry>();

/** The model's nodes, read the first time anything asks once the chunk is here; `null` before. */
function glassesParts(): Map<string, GlbPart> | null {
  if (readParts) return readParts;
  const glb = GLASSES_GLB.loaded;
  if (!glb) return null;
  const parts = new Map<string, GlbPart>();
  for (const [name, part] of readGlbParts(z85ToArrayBuffer(glb.GLASSES_GLB_Z85))) {
    const expanded = expandQuantizedPart(part);
    // Normals are not shipped (`glasses_export.py`): derived here, smooth.
    expanded.geometry.computeVertexNormals();
    markShared(expanded.geometry);
    parts.set(name, expanded);
  }
  for (const kind of GLASSES_KINDS) {
    for (const piece of ['frame', 'lens']) {
      if (!parts.has(`${kind}.${piece}`)) {
        throw new Error(`glasses: glasses.glb has no node '${kind}.${piece}'. Re-run \`pnpm run blend:glasses\`.`);
      }
    }
  }
  readParts = parts;
  return parts;
}

function part(name: string): GlbPart {
  const parts = glassesParts();
  const found = parts?.get(name);
  if (!found) throw new Error(`glasses: no node '${name}' (has the chunk loaded?)`);
  return found;
}

/** The frame's ink hull, made once per kind and shared. */
function hullOf(kind: GlassesKind): BufferGeometry {
  let hull = hulls.get(kind);
  if (!hull) {
    hull = markShared(outlineGeometry(part(`${kind}.frame`).geometry, GLASSES_FRAME_INK));
    hulls.set(kind, hull);
  }
  return hull;
}

let glint: CanvasTexture | null = null;
let glintAlpha: CanvasTexture | null = null;

/**
 * **The lens's glint**: two white streaks across its top corner, the way a
 * cartoon draws glass. Painted once, 64², into the lenses' own UVs (u across
 * each lens from her right to her left as the camera sees her, v down from its
 * top), and used twice: as the emissive map (the white) and as the alpha map
 * (the streaks less see-through than the glass round them).
 *
 * `null` with no DOM (a Node check), where the lens is plain tinted glass.
 */
function lensGlint(): { emissive: CanvasTexture; alpha: CanvasTexture } | null {
  if (glint && glintAlpha) return { emissive: glint, alpha: glintAlpha };
  if (typeof document === 'undefined') return null;
  const paint = (background: string, streak: string): CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('glasses: no 2D context for the lens glint');
    g.fillStyle = background;
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = streak;
    g.lineCap = 'round';
    // A long streak and a short one, leaning the same way, up in the corner
    // the park's sun is in — ART_DIRECTION §3: two highlights read as alive.
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(12, 30);
    g.lineTo(26, 13);
    g.stroke();
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(22, 36);
    g.lineTo(31, 25);
    g.stroke();
    return markShared(glbCanvasTexture(canvas));
  };
  glint = paint('#000000', '#ffffff');
  // The alpha map is read off its green channel: the glass round the streaks
  // is half of the material's opacity, a streak all of it.
  glintAlpha = paint('#808080', '#ffffff');
  glintAlpha.colorSpace = NoColorSpace;
  return { emissive: glint, alpha: glintAlpha };
}

const inks = new Map<number, MeshBasicMaterial>();

/** The frame's ink: `addOutline`'s back-faced darker shade of its own colour, shared per colour. */
function inkMaterial(colour: number): MeshBasicMaterial {
  let material = inks.get(colour);
  if (!material) {
    material = markShared(notToon('ink', new MeshBasicMaterial({ color: inkTint(colour), side: BackSide })));
    inks.set(colour, material);
  }
  return material;
}

/** The see-through lens material for one tint. */
function lensMaterial(swatch: LensSwatch): MeshToonMaterial {
  const maps = lensGlint();
  // With the glint, the glass round the streaks is the alpha map's half: so
  // the material carries twice the tint's opacity, and a streak all of it.
  const material = toonMaterial(swatch.colour, {
    transparent: true,
    opacity: maps ? Math.min(1, swatch.opacity * 2) : swatch.opacity,
    side: DoubleSide,
    depthWrite: false,
  });
  if (maps) {
    material.emissive = new Color(GLINT_EMISSIVE);
    material.emissiveMap = maps.emissive;
    material.alphaMap = maps.alpha;
  }
  return material;
}

/** Puts the modelled pair into `fit`. */
function dress(fit: Group, kind: GlassesKind, frame: FrameSwatch, lens: LensSwatch): void {
  const frameMesh = solid(new Mesh(part(`${kind}.frame`).geometry, toonMaterial(frame.colour)));
  frameMesh.name = `glasses.${kind}.frame`;
  const ink = new Mesh(hullOf(kind), inkMaterial(frame.colour));
  ink.name = `glasses.${kind}.ink`;
  ink.castShadow = false;
  ink.receiveShadow = false;
  ink.renderOrder = -1;
  frameMesh.add(ink);

  const lensMesh = new Mesh(part(`${kind}.lens`).geometry, lensMaterial(lens));
  lensMesh.name = `glasses.${kind}.lens`;
  // Glass casts no shadow and catches none (a decal, ART_DIRECTION §7).
  lensMesh.castShadow = false;
  lensMesh.receiveShadow = false;
  fit.add(frameMesh, lensMesh);
}

/**
 * **A fresh pair of glasses** of `kind`, its frame painted `frame` and its
 * lenses tinted `lens` — each kind's own colours when left out
 * (`state/types.ts`' `GLASSES_DEFAULT_COLOURS`). The one builder every pair in
 * the game comes from: her own, the creator's and the wardrobe's previews, and
 * every icon of one. Parent `root` to `kid.glassesAnchor`.
 *
 * Before {@link GLASSES_GLB} has arrived, `root` is empty and the pair is put
 * into it when it lands; it is never thrown.
 */
export function createGlasses(
  kind: GlassesKind,
  frame: GlassesFrameColour = defaultGlassesColours(kind).frame,
  lens: GlassesLensColour = defaultGlassesColours(kind).lens,
): AssetHandle {
  const root = new Group();
  root.name = `glasses.${kind}`;
  const frameSwatch = GLASSES_FRAME_SWATCHES[frame];
  const lensSwatch = GLASSES_LENS_SWATCHES[lens];
  if (glassesParts()) {
    dress(root, kind, frameSwatch, lensSwatch);
    return { root, height: visibleTop(root) };
  } else {
    GLASSES_GLB.load().then(
      () => dress(root, kind, frameSwatch, lensSwatch),
      (error: unknown) => console.error('Land of Good Places: the glasses failed to load', error),
    );
  }
  // Not here yet, so nothing to measure: glasses sit on the face, well under
  // any hat or hair top, so nothing reads a worn pair's height.
  return { root, height: 0 };
}

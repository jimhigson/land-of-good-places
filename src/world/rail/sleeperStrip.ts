import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, type Material, Mesh, RepeatWrapping, SRGBColorSpace, type Vector3 } from 'three';
import { markShared, toonMaterial } from '../../art/style/materials';
import { NOT_IN_SHADOW_MAP } from '../../core/detail';
import { hexToCss } from '../../core/palette';
import { paintOnDemand } from '../../core/paintedTexture';

/**
 * **Sleepers from far off: painted on a flat strip along the track.**
 *
 * Jim, 26 December 2026: *"Railway sleepers can be replaced with a texture at
 * certain distances, comma so they turn 2D"*.
 *
 * The strip is clear between its sleepers, and lies {@link STRIP_LET_IN} under
 * the tops of the real ones, each painted sleeper inside a real one. So it is
 * always there and nothing has to be swapped for it: near by the real ones
 * cover it, and where they are too small to be worth drawing they are not drawn
 * (`withLevels(sleeper, [{ shape: null, below: SLEEPERS_FLAT_BELOW_PX }])`,
 * chosen stretch by stretch of the track by `world/itemCull.ts`) and the
 * painted ones are what is left. Two triangles a length of track, one draw a
 * strip. Used by the park railway and by the Rail Race.
 */

/** Under this size on screen (the radius of a sleeper's bound, in the pixels of `core/detail.ts`) the real sleepers are not drawn, and the strip shows. */
export const SLEEPERS_FLAT_BELOW_PX = 14;

/** How far under the sleepers' tops to lay the strip, metres: inside them, clear of flicker. */
export const STRIP_LET_IN = 0.01;

/** Where the strip lies at one place along the track, in the frame of whatever it is added to. */
export interface StripFrame {
  /** The middle of the strip: on the sleepers' tops, less {@link STRIP_LET_IN}. */
  readonly point: Vector3;
  /** Across the track and up from it, a metre long each: `side` × `up` is the way `along` counts. */
  readonly side: Vector3;
  readonly up: Vector3;
  /** Metres along the track, by the same measure the sleepers are laid by. */
  readonly along: number;
}

export interface SleeperStripOptions {
  /** Half a sleeper's length, metres. */
  readonly halfWidth: number;
  /** From one sleeper's middle to the next, metres along the track. */
  readonly pitch: number;
  /** How much of the track one sleeper covers, metres along it. */
  readonly depth: number;
  /** Where the middle of any one sleeper is, metres along the track. */
  readonly first: number;
  readonly colour: number | Color;
}

/** Dots along one pitch of the painted sleeper. */
const TEXTURE_LENGTH = 64;

/**
 * The painted sleeper's own black outline, along its two long sides: how wide,
 * in dots, and its colour before the strip's own tints it. Inside the sleeper,
 * so near by nothing but the real one's outline shows.
 */
const EDGE_DOTS = 3;
const EDGE = 0x33223c;

const materials = new Map<number, Material>();

/** One sleeper and the gap after it, for sleepers covering `share` of the track. White: the strip's own colours tint it. */
function stripMaterial(share: number): Material {
  const dots = Math.max(1, Math.round(share * TEXTURE_LENGTH));
  let material = materials.get(dots);
  if (material) return material;
  const paint = (): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = TEXTURE_LENGTH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('sleeperStrip: no 2D canvas');
    const top = Math.floor((TEXTURE_LENGTH - dots) / 2);
    ctx.fillStyle = hexToCss(EDGE);
    ctx.fillRect(0, top, canvas.width, dots);
    ctx.fillStyle = hexToCss(0xffffff);
    ctx.fillRect(0, top + EDGE_DOTS, canvas.width, dots - 2 * EDGE_DOTS);
    return canvas;
  };
  const canvas = paint();
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.wrapT = RepeatWrapping;
  map.anisotropy = 8;
  map.needsUpdate = true;
  markShared(map);
  paintOnDemand(map, paint, canvas);
  // Blended, not cut out: far off, where several sleepers share a pixel, it
  // comes to the right mix of sleeper and gap and not to all or nothing.
  material = markShared(toonMaterial(0xffffff, { map, transparent: true, vertexColors: true, side: DoubleSide }));
  material.forceSinglePass = true;
  materials.set(dots, material);
  return material;
}

/**
 * The strip along `frames`, in order (say one a sleeper; end where it began for
 * a loop, `along` counting on). See the file's head for what it is for.
 */
export function sleeperStrip(frames: readonly StripFrame[], options: SleeperStripOptions): Mesh {
  const { halfWidth, pitch, depth, first } = options;
  const n = frames.length;
  const position = new Float32Array(n * 6);
  const normal = new Float32Array(n * 6);
  const uv = new Float32Array(n * 4);
  const colours = new Float32Array(n * 6);
  const colour = new Color(options.colour);
  const index: number[] = [];
  frames.forEach(({ point, side, up, along }, k) => {
    for (const end of [0, 1] as const) {
      const v = k * 2 + end;
      const out = end === 0 ? -halfWidth : halfWidth;
      position.set([point.x + side.x * out, point.y + side.y * out, point.z + side.z * out], v * 3);
      normal.set([up.x, up.y, up.z], v * 3);
      uv.set([end, (along - first) / pitch + 0.5], v * 2);
      colours.set([colour.r, colour.g, colour.b], v * 3);
    }
    if (k === 0) return;
    const a = (k - 1) * 2;
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); // facing up
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setAttribute('color', new BufferAttribute(colours, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  const strip = new Mesh(geometry, stripMaterial(depth / pitch));
  strip.name = 'sleeper-strip';
  strip.receiveShadow = true;
  strip.userData[NOT_IN_SHADOW_MAP] = true;
  return strip;
}

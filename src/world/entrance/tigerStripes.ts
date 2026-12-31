import { BufferAttribute, CanvasTexture, RepeatWrapping, SRGBColorSpace, type BufferGeometry } from 'three';
import { lerp, smoothstep } from '../../core/mathUtils';
import { PALETTE, hexToCss } from '../../core/palette';
import { CAT_BUS_BODY_TOP_Y } from './catBusSize';
import { markShared } from '../../art/style/materials';

/**
 * **The cat bus's coat**: an orange cat's, with deeper orange stripes that run to
 * a point down her flanks, and a cream belly and paws. Jim, 29 August 2026: a
 * *"tiger stripe textured design"*; 31 December 2026: *"make the cat more orange"*.
 *
 * Three flat colours and nothing else, painted in one canvas and laid on her by
 * where each corner of her is on the bus, so that a stripe is as wide wherever it
 * lands and runs on from her coat into the door cut out of it:
 *
 * - `u` is metres along her, and tiles.
 * - `v` is a **drape**: how far down from her spine, over the roof and down the
 *   flank. Low down it is her height alone ({@link SKIRT}), so that her underside
 *   and the insides of her legs are cream with her belly.
 *
 * The edges are tufted, for fur.
 */

/** How many metres along the bus one tile of the pattern covers. */
const PITCH_ALONG = 6.0;
/** How many metres down from her spine the canvas goes: past the soles of her paws. */
const DRAPE = 7.3;
/** Between these heights her drape stops counting how far out a place is. */
const SKIRT = { from: 2.3, to: 1.4 } as const;
/** Half her width between the haunches: how far out the flank hangs. */
const FLANK = 2.62;
/** The height her orange stops and the cream begins, on average: over her paws and under the livery's prints. */
const BELLY_Y = 1.06;
/** Where a point is on her coat, metres: along her, and down it from her spine. GLSL, for a material with this map. */
export const COAT_PLACE = `vec2(vMapUv.x, 1.0 - vMapUv.y) * vec2(${PITCH_ALONG.toFixed(2)}, ${DRAPE.toFixed(2)})`;
const WIDE = 512;
const TALL = 768;

/**
 * The stripes in one tile, as shares of its length. Placed by hand rather than
 * evenly: evenly spaced stripes are a barcode. `wander` and `phase` bend each as it
 * runs down, and `ends` is how far down, in metres from her spine, it comes to its
 * point.
 */
const STRIPES: readonly { at: number; width: number; wander: number; phase: number; ends: number }[] = [
  { at: 0.07, width: 0.092, wander: 0.022, phase: 0.0, ends: 5.4 },
  { at: 0.25, width: 0.07, wander: 0.018, phase: 2.1, ends: 4.3 },
  { at: 0.42, width: 0.098, wander: 0.024, phase: 4.0, ends: 5.7 },
  { at: 0.59, width: 0.066, wander: 0.018, phase: 1.2, ends: 4.5 },
  { at: 0.75, width: 0.094, wander: 0.022, phase: 5.1, ends: 5.3 },
  { at: 0.92, width: 0.074, wander: 0.016, phase: 3.3, ends: 4.7 },
];

/** How far apart the tufts along a stripe are, and how far each stands out, metres. */
const TUFT = { every: 0.34, out: 0.085 } as const;

let cached: CanvasTexture | null = null;

/** The coat. Built once and shared, so it is `markShared`: a `disposeTree` on one bus must not free it for another. */
export function tigerStripeTexture(): CanvasTexture {
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = WIDE;
  canvas.height = TALL;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('tigerStripeTexture: no 2d context');
  // Metres from here on, down from her spine.
  ctx.scale(WIDE / PITCH_ALONG, TALL / DRAPE);
  ctx.fillStyle = hexToCss(PALETTE.catBusOrange);
  ctx.fillRect(0, 0, PITCH_ALONG, DRAPE);
  ctx.fillStyle = hexToCss(PALETTE.catBusStripe);
  // Each three times, a tile either side too, so that one over the edge comes in at the other.
  for (const stripe of STRIPES) for (const wrap of [-1, 0, 1]) paintStripe(ctx, stripe, wrap);
  paintBelly(ctx);

  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.anisotropy = 4;
  texture.colorSpace = SRGBColorSpace;
  cached = markShared(texture);
  return texture;
}

/** Frees the shared coat. For the material cache's own teardown only. */
export function disposeTigerStripes(): void {
  cached?.dispose();
  cached = null;
}

/** A ribbon down from her spine to a point, with a tuft leaning down it every so often on both sides. */
function paintStripe(ctx: CanvasRenderingContext2D, stripe: (typeof STRIPES)[number], wrap: number): void {
  const middle = (down: number): number => (stripe.at + wrap + Math.sin((down / DRAPE) * 9 + stripe.phase) * stripe.wander) * PITCH_ALONG;
  const half = (down: number): number => ((stripe.width * PITCH_ALONG) / 2) * Math.sqrt(Math.max(0, 1 - (Math.max(0, down) / stripe.ends) ** 2.4));
  const steps = Math.round(stripe.ends / TUFT.every);
  ctx.beginPath();
  for (const side of [-1, 1]) {
    for (let i = -1; i <= steps; i += 1) {
      const step = side < 0 ? i : steps - 1 - i;
      const top = step * TUFT.every;
      const foot = Math.min(stripe.ends, top + TUFT.every);
      const tip = foot - TUFT.every * 0.12;
      const out = TUFT.out * Math.min(1, half(top) * 6);
      const line = [
        [middle(top) + side * half(top), top],
        [middle(tip) + side * (half(tip) + out), tip],
        [middle(foot) + side * half(foot), foot],
      ] as const;
      for (const [x, y] of side < 0 ? line : [...line].reverse()) ctx.lineTo(x, y);
    }
  }
  ctx.closePath();
  ctx.fill();
}

/** Cream from {@link BELLY_Y} down, in broad tufts that lie down over it. */
function paintBelly(ctx: CanvasRenderingContext2D): void {
  const line = drapeAt(0, BELLY_Y);
  const tufts = 14;
  const wide = PITCH_ALONG / tufts;
  ctx.fillStyle = hexToCss(PALETTE.catBusCream);
  ctx.beginPath();
  ctx.moveTo(0, DRAPE);
  for (let i = 0; i < tufts; i += 1) {
    const deep = 0.13 + 0.07 * ((i * 5) % 3);
    ctx.lineTo(i * wide, line - deep * 0.5);
    ctx.quadraticCurveTo((i + 0.35) * wide, line + deep * 0.2, (i + 0.62) * wide, line + deep);
    ctx.quadraticCurveTo((i + 0.8) * wide, line, (i + 1) * wide, line - (0.13 + 0.07 * (((i + 1) % tufts) * 5 % 3)) * 0.5);
  }
  ctx.lineTo(PITCH_ALONG, DRAPE);
  ctx.closePath();
  ctx.fill();
}

const drapeAt = (across: number, y: number): number => lerp(FLANK, across, smoothstep(SKIRT.to, SKIRT.from, y)) + Math.max(0, CAT_BUS_BODY_TOP_Y - y);

/**
 * Lays the coat on `geometry` by where it sits on the bus (the door, in the pose
 * it holds when shut).
 *
 * `rump` is where the back of her rounds over. There the skin turns to face
 * backwards, and stripes that went by `z` alone would leave it one plain colour:
 * from there on they are counted down her back as well, so the bands that cross her
 * spine follow one another down over her rump.
 *
 * **Changes the geometry**, so never hand it one shared with something that must
 * not be striped.
 */
export function drapeStripeUvs(geometry: BufferGeometry, rump: { readonly from: number; readonly to: number }): void {
  const position = geometry.getAttribute('position');
  const uv = new BufferAttribute(new Float32Array(position.count * 2), 2);
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i);
    const z = position.getZ(i);
    const down = Math.max(0, CAT_BUS_BODY_TOP_Y - y) * smoothstep(rump.from, rump.to, z);
    uv.setXY(i, (z - down) / PITCH_ALONG, 1 - drapeAt(Math.abs(position.getX(i)), y) / DRAPE);
  }
  geometry.setAttribute('uv', uv);
}

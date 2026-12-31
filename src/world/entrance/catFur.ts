import { BufferAttribute, Vector3, type BufferGeometry } from 'three';
import type { MeshToonMaterial } from 'three';
import { furTufts } from '../../art/style/materials';
import { raggedEdges, type EdgeKind } from '../../art/style/raggedEdges';
import { clamp01, createRandom } from '../../core/mathUtils';

/**
 * **What makes the cat bus's coat fur** (Jim, 31 Dec 2026: *"more impacted by dark
 * and light in its material, to suggest fur on the outside"*), with nothing more to
 * draw: a shade on each corner of her skin, darker in her folds and underneath, and
 * short hairs painted into her two textures. How the light falls away round her is
 * `furMaterial`'s.
 */

/** How far round a point on her skin a fold is looked for, in metres. */
const FOLD_REACH = 0.5;
/** How dark the bottom of a fold, and her underside, are: what each colour is multiplied by. Warm, so cream goes to fawn and not to grey. */
const DEEPEST = [0.5, 0.4, 0.33] as const;

/**
 * Writes the shade of every corner of these parts of one skin as its colour. A
 * corner is in a fold as far as the skin round it rises above it, whichever part
 * that skin belongs to, so the shade runs on where two of them meet.
 */
export function shadeFolds(parts: readonly BufferGeometry[]): void {
  const cells = new Map<string, number[]>();
  const key = (x: number, y: number, z: number): string => `${Math.floor(x / FOLD_REACH)},${Math.floor(y / FOLD_REACH)},${Math.floor(z / FOLD_REACH)}`;
  for (const part of parts) {
    const at = part.getAttribute('position');
    // Every other corner is enough to tell a fold by.
    for (let i = 0; i < at.count; i += 2) {
      const cell = key(at.getX(i), at.getY(i), at.getZ(i));
      const list = cells.get(cell);
      if (list) list.push(at.getX(i), at.getY(i), at.getZ(i));
      else cells.set(cell, [at.getX(i), at.getY(i), at.getZ(i)]);
    }
  }
  const normal = new Vector3();
  for (const part of parts) {
    const at = part.getAttribute('position');
    const facing = part.getAttribute('normal');
    const colours = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i += 1) {
      const x = at.getX(i);
      const y = at.getY(i);
      const z = at.getZ(i);
      normal.fromBufferAttribute(facing, i);
      let rises = 0;
      let round = 0;
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dz = -1; dz <= 1; dz += 1) {
            const list = cells.get(key(x + dx * FOLD_REACH, y + dy * FOLD_REACH, z + dz * FOLD_REACH));
            if (!list) continue;
            for (let k = 0; k < list.length; k += 3) {
              const ox = list[k]! - x;
              const oy = list[k + 1]! - y;
              const oz = list[k + 2]! - z;
              const away = Math.hypot(ox, oy, oz);
              if (away < 1e-3 || away > FOLD_REACH) continue;
              const near = 1 - away / FOLD_REACH;
              rises += near * Math.max(0, (ox * normal.x + oy * normal.y + oz * normal.z) / away - 0.04);
              round += near;
            }
          }
        }
      }
      const fold = clamp01((round > 0 ? rises / round : 0) * 5.5);
      // Her belly and the undersides of her cheeks see the road, not the sky.
      const under = clamp01(-normal.y) * 0.55;
      const dark = 1 - (1 - fold) * (1 - under);
      for (let c = 0; c < 3; c += 1) colours[i * 3 + c] = 1 + (DEEPEST[c]! - 1) * dark;
    }
    part.setAttribute('color', new BufferAttribute(colours, 3));
  }
}

/** The two hairs a coat is painted with, over whatever colour is under them: one in shade and one in the light. */
const HAIRS = ['rgba(120, 72, 38, 0.25)', 'rgba(255, 255, 255, 0.34)'] as const;

/**
 * Short hairs over a square canvas, each lying the way `lies` says there: an angle
 * in radians, clockwise from the right, or null for none. Broad enough to be hairs
 * near to and only a softness from the gate, and the texture's own smaller sizes
 * keep them from shimmering.
 */
export function paintHairs(
  ctx: CanvasRenderingContext2D,
  size: number,
  hairs: { readonly count: number; readonly length: number; readonly width: number; readonly tiles: boolean },
  lies: (x: number, y: number) => number | null,
): void {
  const rng = createRandom(20261231);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = hairs.width * size;
  for (let hair = 0; hair < hairs.count; hair += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const sway = (rng() - 0.5) * 0.7;
    const length = hairs.length * size * (0.6 + rng() * 0.8);
    const lie = lies(x / size, y / size);
    if (lie === null) continue;
    ctx.strokeStyle = HAIRS[hair % HAIRS.length]!;
    const dx = Math.cos(lie + sway) * length;
    const dy = Math.sin(lie + sway) * length;
    // Drawn again off the opposite edge, so a tile closes.
    for (const across of hairs.tiles ? [-size, 0, size] : [0]) {
      for (const down of hairs.tiles ? [-size, 0, size] : [0]) {
        const px = x + across;
        const py = y + down;
        if (px < -length || py < -length || px > size + length || py > size + length) continue;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo(px + dx * 0.5 - dy * 0.12, py + dy * 0.5 + dx * 0.12, px + dx, py + dy);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/** A tuft, metres: how wide at the root, and the longest. */
const TUFT = { wide: 0.11, long: 0.26 } as const;
/**
 * Tufts side by side, each bent a little its own way and each starting at its own place down the coat, so that the edge
 * of one patch of shade is never the same as the next one's.
 */
const COAT_EDGE: EdgeKind = {
  name: 'fur',
  size: TUFT.wide,
  fade: [2.2, 4.5],
  reach: /* glsl */ `
  float across = (at.x + 0.035 * sin(at.y * 7.0 + at.x * 3.0)) / ${TUFT.wide.toFixed(3)}, tuft = floor(across);
  float row = floor(at.y / ${(TUFT.long * 1.4).toFixed(3)} + fract(tuft * 0.618));
  vec2 own = fract(sin(vec2(dot(vec2(tuft, row), vec2(12.9898, 78.233)), dot(vec2(tuft, row), vec2(39.346, 11.135)))) * 43758.5453);
  float tip = 0.25 + 0.5 * own.x + 0.12 * sin(sway * 2.7 + own.y * 6.28);
  across -= tuft;
  return vec2(0.0, -${TUFT.long.toFixed(3)} * (0.2 + 0.8 * own.y) * min(across / tip, (1.0 - across) / (1.0 - tip)));`,
};

/**
 * Where one band of light meets the next on her coat, tufts of the lighter one lie over the darker, the way the coat
 * lies (`raggedEdges.ts`). `at` is where a point is on her, metres, across the hairs and along them; `clean`, GLSL for
 * 0..1, is 0 where something painted keeps a plain edge. They ruffle as `sway` moves on.
 */
export function tuftEdges(material: MeshToonMaterial, at: string, sway: { value: number }, clean?: { readonly name: string; readonly share: string }): void {
  if (!furTufts) return;
  const kind: EdgeKind = clean
    ? { ...COAT_EDGE, name: `fur ${clean.name}`, reach: `if (${clean.share} < 0.5) return vec2(0.0);${COAT_EDGE.reach}` }
    : COAT_EDGE;
  // Not on the sun's shadows: under the gate's trees every dapple had a row of points, and she looked knitted.
  raggedEdges(material, { at, kind, sway, most: 0.14, shadows: false });
}

import { BufferAttribute, Vector3, type BufferGeometry } from 'three';
import type { MeshToonMaterial } from 'three';
import { furTufts } from '../../art/style/materials';
import { raggedEdges, type EdgeKind } from '../../art/style/raggedEdges';
import { clamp01 } from '../../core/mathUtils';

/**
 * **What makes the cat bus's coat fur** (Jim, 31 Dec 2026: *"more impacted by dark
 * and light in its material, to suggest fur on the outside"*), with nothing more to
 * draw: a shade on each corner of her skin, darker in her folds and underneath. How
 * the light falls away round her is `furMaterial`'s, and the tufts along her stripes
 * and her belly are `tigerStripes.ts`'s.
 */

/** How far round a point on her skin a fold is looked for, in metres. */
const FOLD_REACH = 0.5;
/** How dark the bottom of a fold, and her underside, are: what each colour is multiplied by. A deeper orange, never brown. */
const DEEPEST = [0.9, 0.66, 0.52] as const;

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

/** A tuft, metres: how wide at the root, and the longest. */
const TUFT = { wide: 0.2, long: 0.52 } as const;
/**
 * Tufts side by side, each bent a little its own way and each starting at its own place down the coat, so that the edge
 * of one patch of shade is never the same as the next one's.
 */
const COAT_EDGE: EdgeKind = {
  name: 'fur',
  size: TUFT.wide,
  upright: true,
  fade: [1.7, 3],
  reach: /* glsl */ `
  float across = (at.x + 0.07 * sin(at.y * 2.8 + at.x * 1.2)) / ${TUFT.wide.toFixed(3)}, tuft = floor(across);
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
  // A shadow is some of her own steps down: a row of tufts for each half of it.
  raggedEdges(material, { at, kind, sway, most: 0.32, rows: 0.24 });
}

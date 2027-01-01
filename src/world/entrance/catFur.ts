import { BufferAttribute, Vector3, type BufferGeometry } from 'three';
import type { MeshToonMaterial } from 'three';
import { furTufts } from '../../art/style/materials';
import { locks, raggedEdges, type EdgeKind } from '../../art/style/raggedEdges';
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
/** Her tufts: `locks`, as every head of hair and every pet's coat is. They ruffle in the wind of her going. */
const COAT_EDGE: EdgeKind = locks('fur', { wide: TUFT.wide, long: TUFT.long, least: 0.2, bend: 0.07, wave: 'at.y * 2.8 + at.x * 1.2', sways: true, fade: [1.7, 3] });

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
  raggedEdges(material, { at, kind, sway, most: 0.32 });
}

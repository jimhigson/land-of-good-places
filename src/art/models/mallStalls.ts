import { BufferAttribute, Color, Matrix4, type BufferGeometry, type MeshToonMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { farLevels } from '../../core/detail';
import { modelBytes } from '../../core/modelFile';
import mallStallsUrl from '../assets/mallStalls.glb?url';
import { readGlbParts } from '../style/glb';
import { markShared, toonMaterial } from '../style/materials';
import { MALL_STALL_PAINT, type MallStallPart, type StallPaint } from './mallStallStyles';

/**
 * **The mall's stalls, as modelled**: `art/sculta/mall_stalls.sculta` owns the
 * shapes, `mallStallStyles.ts` the colours, `world/building/shops/stallSizes.ts`
 * the numbers.
 */

const parts = readGlbParts(modelBytes(mallStallsUrl));
{
  const names = Object.keys(MALL_STALL_PAINT).sort().join();
  if ([...parts.keys()].sort().join() !== names) throw new Error('mallStalls: mallStalls.glb and MALL_STALL_PAINT name different parts: run pnpm run sculpt:mall-stalls');
}

/** How much of its own colour a stall gives out, as the rest of the castle's inside does (`building/parts.ts`). */
const GLOW = 0.16;
/** The one material for every stall. */
export const stallPaint: MeshToonMaterial = markShared(toonMaterial(0xffffff, { vertexColors: true, glow: GLOW }));

/** How much brighter what is in the shade of a roof is painted. */
const BRIGHT = 1.28;

/** A part where it is modelled, or stood by a matrix, or that and in another colour. */
export type StallPiece = MallStallPart | readonly [MallStallPart, Matrix4, number?];

/** Parts of the model in a stall's own colour, as one shape with cheaper ones for far off. */
export function stallShape(accent: number, pieces: readonly StallPiece[]): BufferGeometry {
  const whole = mergeGeometries(
    pieces.map((piece) => {
      const [name, stood, other] = typeof piece === 'string' ? [piece] : piece;
      const part = parts.get(name)!;
      const shape = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
      if (stood) shape.applyMatrix4(stood);
      const paint: StallPaint = MALL_STALL_PAINT[name];
      const colour = new Color(other ?? (paint.colour === 'accent' ? accent : paint.colour)).multiplyScalar(paint.bright ? BRIGHT : 1);
      const colours = new Float32Array(shape.getAttribute('position').count * 3);
      for (let i = 0; i < colours.length; i += 3) colour.toArray(colours, i);
      return shape.setAttribute('color', new BufferAttribute(colours, 3));
    }),
  );
  if (!whole) throw new Error(`mallStalls: ${pieces.join(', ')} would not join`);
  return farLevels(whole);
}

import { type BufferGeometry } from 'three';
import { modelBytes } from '../../core/modelFile';
import bottlesUrl from '../assets/sauceBottles.glb?url';
import { readGlbParts } from '../style/glb';
import { joinedParts } from '../style/joinedParts';
import { markShared } from '../style/materials';
import { BOTTLE_COLOURS } from './chipStallStyles';
import type { Topping } from './saucePlan';

/** The bottles of sauce on the chips stall's counter (`art/sculta/sauce_bottles.sculta`): origin at the foot, its picture to +Z. */
const parts = readGlbParts(modelBytes(bottlesUrl));
const names = Object.keys(BOTTLE_COLOURS) as (keyof typeof BOTTLE_COLOURS)[];
if ([...parts.keys()].sort().join() !== [...names].sort().join()) throw new Error('sauceBottles: sauceBottles.glb and BOTTLE_COLOURS name different parts: run pnpm run sculpt:sauce-bottles');

export function sauceBottle(sauce: Topping): BufferGeometry {
  return markShared(joinedParts(parts, BOTTLE_COLOURS, names.filter((name) => name.startsWith(`${sauce}_`)).map((name) => [name] as const)));
}

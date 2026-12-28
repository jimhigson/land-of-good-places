import type { ChipSection } from '../../src/art/models/chipHeap.ts';

type Point = readonly [number, number];
/** How rounded each corner is, of the narrower side: from -x -y, anticlockwise. */
const ROUND: Partial<Record<ChipSection, readonly [number, number, number, number]>> = {
  oneRound: [0, 0, 0.55, 0],
  twoRound: [0, 0.45, 0, 0.55],
  soft: [0.36, 0.3, 0.38, 0.32],
};
const QUARTER = Math.PI / 2;

/** A chip sawn through, so wide and so deep about its middle; `soft` is how much of its rounding is there, 0 to 1. The same count of points whatever the sizes. */
export function chipSection(kind: ChipSection, wide: number, deep: number, soft = 1): Point[] {
  const [x, y] = [wide / 2, deep / 2];
  const at = (count: number, point: (share: number) => Point): Point[] => Array.from({ length: count }, (_, i) => point(i / (count - 1)));
  if (kind === 'wedge') return [[-x, -y], [x, -y], [x * 0.55, y], [-x * 0.8, y]];
  if (kind === 'skin') return [[-x, -y], [x, -y], ...at(6, (share): Point => [x * Math.cos(share * Math.PI), y - deep * 0.55 * (1 - soft * Math.sin(share * Math.PI))])];
  if (kind === 'oval') return Array.from({ length: 10 }, (_, i): Point => [x * Math.cos((i / 10) * 4 * QUARTER), y * Math.sin((i / 10) * 4 * QUARTER)]);
  const corners: readonly Point[] = [[-x, -y], [x, -y], [x, y], [-x, y]];
  const rounds = ROUND[kind] ?? [0, 0, 0, 0];
  return corners.flatMap(([cx, cy], i) => {
    const r = rounds[i]! * soft * Math.min(wide, deep);
    if (rounds[i] === 0) return [[cx, cy] as Point];
    const from = (i + 2) * QUARTER;
    const middle = [cx - Math.sign(cx) * r, cy - Math.sign(cy) * r] as const;
    return at(kind === 'soft' ? 3 : 4, (share): Point => [middle[0] + r * Math.cos(from + share * QUARTER), middle[1] + r * Math.sin(from + share * QUARTER)]);
  });
}

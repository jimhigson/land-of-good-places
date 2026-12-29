import { BufferGeometry, Path, Shape, ShapeGeometry, Vector2 } from 'three';
import { PALETTE } from '../../core/palette';
import { TAU } from '../../core/mathUtils';
import { flat, joined, painted, stood } from './paintedShape';

/** The round target on the pad: its rings' outer radii from the middle out, and their paint. */
const TARGET = [
  [0.38, PALETTE.slideRail],
  [0.72, PALETTE.buildingWall],
  [1.06, PALETTE.slideRail],
  [1.24, PALETTE.buildingWall],
] as const;
const SIDES = 28;
/** The bevel round its top. */
const BEVEL = 0.08;

const ring = (radius: number): Vector2[] => Array.from({ length: SIDES }, (_, i) => new Vector2(Math.cos((i / SIDES) * TAU) * radius, Math.sin((i / SIDES) * TAU) * radius));

/**
 * **The launch pad**: a slab with a target painted on it. The paint is the slab's
 * own top, cut into rings, so no two faces lie in one plane. Origin in the
 * middle of its foot.
 */
export function launchPad(width: number, height: number, length: number): BufferGeometry {
  const [x, z] = [width / 2, length / 2];
  const up = stood([0, height, 0], [-Math.PI / 2, 0, 0]);
  const top = (outline: Vector2[], hole: number, colour: number): BufferGeometry => {
    const shape = new Shape(outline);
    if (hole > 0) shape.holes.push(new Path(ring(hole)));
    return painted(new ShapeGeometry(shape), colour, up);
  };
  const [bx, bz] = [x - BEVEL, z - BEVEL];
  const parts: BufferGeometry[] = [
    top([new Vector2(-bx, -bz), new Vector2(bx, -bz), new Vector2(bx, bz), new Vector2(-bx, bz)], TARGET[TARGET.length - 1]![0], PALETTE.stoneGreyLight),
    ...TARGET.map(([radius, colour], i) => top(ring(radius), i ? TARGET[i - 1]![0] : 0, colour)),
  ];
  // Its sides and the bevel; its foot stands on the grass, and is not drawn.
  const around = (inset: number, y: number): number[] => [-(x - inset), y, z - inset, x - inset, y, z - inset, x - inset, y, -(z - inset), -(x - inset), y, -(z - inset)];
  const skirt = (low: number[], high: number[], colour: number): void => {
    const corners: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const j = (i + 1) % 4;
      corners.push(i, j, j + 4, i, j + 4, i + 4);
    }
    parts.push(painted(flat([...low, ...high], corners), colour));
  };
  skirt(around(0, -0.12), around(0, height - BEVEL), PALETTE.trampolinePad);
  skirt(around(0, height - BEVEL), around(BEVEL, height), PALETTE.markerLemon);
  return joined(parts);
}

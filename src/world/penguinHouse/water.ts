import { Color, Object3D, Vector3, type Mesh, type MeshToonMaterial } from 'three';
import { LivePool } from '../parkWater/LivePool';
import type { SharedUniforms, WaterSurroundings } from '../parkWater/ParkWater';
import type { Penguins } from './Penguins';
import { mirrorRime, RIME_FROM } from './rime';
import { inWater, POOL, POOL_WATER, SHEET, type Spot } from './layout';

/** Round all of the water, metres, in the picture's frame. */
const ROUND = 20;
const EDGES: readonly Spot[] = [
  ...SHEET,
  ...Array.from({ length: ROUND }, (_, k) => ({ x: POOL_WATER.x + Math.cos((k / ROUND) * Math.PI * 2) * POOL_WATER.halfX, z: POOL_WATER.z + Math.sin((k / ROUND) * Math.PI * 2) * POOL_WATER.halfZ })),
];
const EDGE = {
  left: Math.min(...EDGES.map(({ x }) => x)),
  right: Math.max(...EDGES.map(({ x }) => x)),
  back: Math.min(...EDGES.map(({ z }) => z)),
  front: Math.max(...EDGES.map(({ z }) => z)),
};
const MIDDLE = { x: (EDGE.left + EDGE.right) / 2, z: (EDGE.back + EDGE.front) / 2 };
/** Its ripples are measured from here. */
export const WATER_MIDDLE: Spot = MIDDLE;
/** All that the water lies in. */
export const WATER_BOX = { ...MIDDLE, halfX: (EDGE.right - EDGE.left) / 2, halfZ: (EDGE.front - EDGE.back) / 2 } as const;

/** What is over the water where nothing else is: the igloo's snow. */
const OVER = { uTopColour: new Color(0xb7dcf2), uBottomColour: new Color(0x86bfe2), uHorizonColour: new Color(0x74b2da) };

/**
 * **The penguins' pool and the sheet of shallow water**, one still water with the fountain's
 * ripples and the park's one mirror (`parkWater/`), which is never given to
 * more than one pool at a time. What it shows where nothing stands is the
 * igloo and not the sky.
 */
export class HallWater extends LivePool {
  constructor(water: Mesh, picture: Object3D, penguins: Penguins) {
    const frame = new Object3D();
    frame.name = 'penguin-house-water-frame';
    frame.position.set(MIDDLE.x, 0, MIDDLE.z);
    picture.add(frame);
    super({
      name: 'penguin house',
      water,
      material: water.material as MeshToonMaterial,
      frame,
      level: -POOL.water,
      shape: {
        halfX: WATER_BOX.halfX,
        halfZ: WATER_BOX.halfZ,
        square: 0.2,
        has: (x, z) => inWater(x + MIDDLE.x, z + MIDDLE.z),
        outline: EDGES.map(({ x, z }) => [x - MIDDLE.x, z - MIDDLE.z] as const),
      },
      at: `position.xz - vec2(${MIDDLE.x.toFixed(3)}, ${MIDDLE.z.toFixed(3)})`,
      relief: 1.2,
      gloss: 0.88,
      deep: { tint: [0.47, 0.71, 0.89], contrast: 1.6 },
      rime: { picture: mirrorRime(WATER_BOX), ...RIME_FROM, colours: [new Color(0xa9d3ee), new Color(0xd3e6f5)] },
      stir: 0.25,
      sharp: 4,
      most: 150,
      // Her pets are most of what it draws, eight of them.
      spares: (object) => {
        for (let at = object.parent; at; at = at.parent) if (at.name === 'parade') return true;
        return false;
      },
      also: ({ name }) => name === 'penguin-house-hill' || name === 'penguin-house-blocks' || name === 'penguin-house-door_frame' || name === 'penguin-house-ice-chairs' || name === 'penguin-house-fence' || name.startsWith('crowd:penguin.'),
      stirred: (pool, dt) => {
        for (const at of penguins.feet) pool.stir(at, dt, 0.22, 0.04);
      },
    });
  }

  override join(shared: SharedUniforms, around: WaterSurroundings): void {
    const over = Object.fromEntries(Object.entries(OVER).map(([name, value]) => [name, { value }]));
    super.join({ ...shared, ...over, uStarStrength: { value: 0 }, waterShine: { value: new Vector3() } }, { ...around, rain: () => 0 });
  }
}

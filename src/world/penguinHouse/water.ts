import { Color, Object3D, Vector3, type Mesh, type MeshToonMaterial } from 'three';
import { LivePool } from '../parkWater/LivePool';
import type { SharedUniforms, WaterSurroundings } from '../parkWater/ParkWater';
import type { Penguins } from './Penguins';
import { inWater, POOL, WATERS, type Spot } from './layout';

/** Round all of the water, metres, in the picture's frame. */
const EDGE = { left: Infinity, right: -Infinity, back: Infinity, front: -Infinity };
for (const { x, z, halfX, halfZ } of WATERS) {
  EDGE.left = Math.min(EDGE.left, x - halfX);
  EDGE.right = Math.max(EDGE.right, x + halfX);
  EDGE.back = Math.min(EDGE.back, z - halfZ);
  EDGE.front = Math.max(EDGE.front, z + halfZ);
}
const MIDDLE = { x: (EDGE.left + EDGE.right) / 2, z: (EDGE.back + EDGE.front) / 2 };
const ROUND = 20;
/** Its ripples are measured from here. */
export const WATER_MIDDLE: Spot = MIDDLE;

/** What is over the water where nothing else is: the igloo's snow. */
const OVER = { uTopColour: new Color(0xeaf5fc), uBottomColour: new Color(0xb9d6ea), uHorizonColour: new Color(0x9cc4e0) };

/**
 * **The penguins' pool and the puddles**, one still water with the fountain's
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
        halfX: (EDGE.right - EDGE.left) / 2,
        halfZ: (EDGE.front - EDGE.back) / 2,
        square: 0.16,
        has: (x, z) => inWater(x + MIDDLE.x, z + MIDDLE.z),
        outline: WATERS.flatMap(({ x, z, halfX, halfZ }) =>
          Array.from({ length: ROUND }, (_, k) => [x - MIDDLE.x + Math.cos((k / ROUND) * Math.PI * 2) * halfX, z - MIDDLE.z + Math.sin((k / ROUND) * Math.PI * 2) * halfZ] as const),
        ),
      },
      at: `position.xz - vec2(${MIDDLE.x.toFixed(3)}, ${MIDDLE.z.toFixed(3)})`,
      relief: 2,
      gloss: 0.5,
      also: ({ name }) => name === 'penguin-house-hill' || name === 'penguin-house-blocks' || name === 'penguin-house-dome' || name === 'penguin-house-fence' || name.startsWith('crowd:penguin.'),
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

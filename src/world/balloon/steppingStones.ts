import { CylinderGeometry, InstancedMesh, Object3D } from 'three';
import { groundMaterial } from '../../art/style/materials';
import { PALETTE } from '../../core/palette';
import { distanceToPath, pathCentreline } from '../pathGraph';
import { pointIsOnDrawnPath } from '../paving';
import { terrainHeight } from '../terrain';
import { faceOnGround } from '../up';

/** **The stepping stones from the path to the balloon's ticket booth**, round the deck: flat, and walked straight over. */

type Point = readonly [number, number];

export const STONE_RADIUS = 0.42;
/** From one stone to the next, metres: a small child's step. */
const STEP = 1.15;
/** How far outside the deck's edge the stones go round it. */
const ROUND_THE_DECK = 0.75;
/** The longest way worth laying, metres. */
const LONGEST = 22;
const TURNS = 72;

const between = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]); // flat-ok: a few metres of lawn

/** Where the stones lie, from the path's edge to `stand`, or none where nothing short and clear joins them. */
export function stonesFor(stand: Point, deck: Point, deckRadius: number, clear: (at: Point) => boolean): readonly Point[] {
  const radius = deckRadius + ROUND_THE_DECK;
  const misses = (a: Point, b: Point): boolean => {
    const steps = Math.ceil(between(a, b) / 0.2);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / Math.max(1, steps);
      if (between([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], deck) < radius - 0.05) return false;
    }
    return true;
  };
  const ends = pathCentreline().map((p): Point => [p.x, p.z]).filter((p) => between(p, stand) < LONGEST);
  const first = Math.atan2(stand[0] - deck[0], stand[1] - deck[1]);
  const ways: { readonly points: readonly Point[]; readonly length: number }[] = [];
  for (const way of [1, -1]) {
    const points: Point[] = [stand];
    let length = 0;
    for (let k = 0; k <= TURNS / 2 && length < LONGEST; k += 1) {
      const from = points[points.length - 1] as Point;
      const end = ends.filter((p) => misses(from, p)).sort((a, b) => between(a, from) - between(b, from))[0];
      if (end) ways.push({ points: [...points, end], length: length + between(from, end) });
      const a = first + (way * k * Math.PI * 2) / TURNS;
      const next: Point = [deck[0] + Math.sin(a) * radius, deck[1] + Math.cos(a) * radius];
      length += between(from, next);
      points.push(next);
    }
  }
  ways.sort((a, b) => a.length - b.length);
  for (const { points } of ways) {
    const stones: Point[] = [];
    let left = STEP * 0.6;
    for (let i = 1; i < points.length; i += 1) {
      const [a, b] = [points[i - 1] as Point, points[i] as Point];
      const run = between(a, b);
      let at = left;
      for (; at <= run; at += STEP) stones.push([a[0] + ((b[0] - a[0]) * at) / run, a[1] + ((b[1] - a[1]) * at) / run]);
      left = at - run;
    }
    const onLawn = stones.filter(([x, z]) => distanceToPath(x, z) > STONE_RADIUS + 0.3 && !onPaving(x, z));
    if (onLawn.every(clear)) return onLawn;
  }
  return [];
}

/** Whether a stone there would touch any paving as it is drawn: the round of a junction reaches further than the path does. */
function onPaving(x: number, z: number): boolean {
  for (let k = 0; k <= 8; k += 1) {
    const [r, a] = [k === 0 ? 0 : STONE_RADIUS + 0.1, (k * Math.PI) / 4];
    if (pointIsOnDrawnPath(x + r * Math.cos(a), z + r * Math.sin(a), 'kerb') || pointIsOnDrawnPath(x + r * Math.cos(a), z + r * Math.sin(a), 'surface')) return true;
  }
  return false;
}

/** How far a stone stands out of the grass, metres. */
const STONE_LIFT = 0.05;

export function buildStones(stones: readonly Point[]): InstancedMesh {
  const thick = 0.25;
  const shape = new CylinderGeometry(STONE_RADIUS * 0.94, STONE_RADIUS, thick, 9).translate(0, STONE_LIFT - thick / 2, 0);
  const mesh = new InstancedMesh(shape, groundMaterial(PALETTE.stoneGreyLight), stones.length);
  mesh.name = 'hotAirBalloon:stones';
  mesh.receiveShadow = true;
  const stone = new Object3D();
  stones.forEach(([x, z], i) => {
    stone.position.set(x, terrainHeight(x, z), z);
    faceOnGround(stone, i * 2.4);
    const size = 0.9 + 0.2 * ((i * 0.618) % 1);
    stone.scale.set(size, 1, 1.9 - size);
    stone.updateMatrix();
    mesh.setMatrixAt(i, stone.matrix);
  });
  return mesh;
}

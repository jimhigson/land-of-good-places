import { BufferAttribute, BufferGeometry, CircleGeometry, RingGeometry, Shape, ShapeGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ANCHORS_BY_ID, type AnchorId } from '../anchors';
import { PLANETARIUM_ROOM_RADIUS } from './dimensions';

/** Just in front of the show's sky, so stars set behind it. */
const RADIUS = PLANETARIUM_ROOM_RADIUS - 0.2;

type Flat = readonly (readonly [number, number])[];
const flat = (corners: Flat): BufferGeometry => {
  const shape = new Shape();
  corners.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  return new ShapeGeometry(shape);
};
const box = (x: number, wide: number, high: number, from = 0): BufferGeometry =>
  flat([[x - wide / 2, from], [x + wide / 2, from], [x + wide / 2, high], [x - wide / 2, high]]);
const bar = (a: readonly [number, number], b: readonly [number, number], thick = 0.04): BufferGeometry => {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [x, y] = [(-(b[1] - a[1]) / long) * thick * 0.5, ((b[0] - a[0]) / long) * thick * 0.5];
  return flat([[a[0] - x, a[1] - y], [b[0] - x, b[1] - y], [b[0] + x, b[1] + y], [a[0] + x, a[1] + y]]);
};
const tower = (x: number, high: number): BufferGeometry[] => [box(x, 0.34, high), flat([[x - 0.24, high], [x + 0.24, high], [x, high + 0.42]])];
const ball = (x: number, y: number, size: number, tall = 1): BufferGeometry => new CircleGeometry(size, 14).scale(1, tall, 1).translate(x, y, 0);

/** Each big thing's outline against the night, metres wide and high on the dome. */
const OUTLINES: Partial<Record<AnchorId, () => BufferGeometry[]>> = {
  building: () => [box(0, 2, 0.62), ...[-1, -0.38, 0.38, 1].flatMap((x, i) => tower(x, i % 3 === 0 ? 0.85 : 1.02))],
  hotel: () => [
    flat([[-0.34, 0], [0.34, 0], [0.38, 1.05], [0.05, 1.6], [-0.36, 1.1]]),
    flat([[-0.7, 0], [-0.3, 0], [-0.4, 0.8]]),
    flat([[0.3, 0], [0.72, 0], [0.5, 0.66]]),
  ],
  ferrisWheel: () => [
    new RingGeometry(0.56, 0.62, 28).translate(0, 0.86, 0),
    ...Array.from({ length: 5 }, (_, i) => {
      const [x, y] = [Math.cos((i * Math.PI) / 5) * 0.58, Math.sin((i * Math.PI) / 5) * 0.58];
      return bar([-x, 0.86 - y], [x, 0.86 + y], 0.025);
    }),
    ...Array.from({ length: 10 }, (_, i) => ball(Math.cos((i * Math.PI) / 5) * 0.62, 0.82 + Math.sin((i * Math.PI) / 5) * 0.62, 0.08)),
    bar([-0.4, 0], [0, 0.86], 0.06),
    bar([0.4, 0], [0, 0.86], 0.06),
  ],
  library: () => [box(0, 1.1, 0.42), flat([[-0.66, 0.42], [0.66, 0.42], [0, 0.74]])],
  arcade: () => [box(0, 0.9, 0.66), box(0, 0.4, 0.84)],
  reptileHouse: () => [ball(0, 0.1, 0.62, 0.9), ball(-0.7, 0.05, 0.34), ball(0.7, 0.05, 0.34)],
  dodgems: () => [box(0, 1.1, 0.3), flat([[-0.7, 0.3], [0.7, 0.3], [0, 0.6]])],
  fastCoaster: () => {
    const track = (x: number): number => 0.55 + 0.4 * Math.cos(x * 2.6) * Math.exp(-x * 0.12);
    return Array.from({ length: 24 }, (_, i) => -1.7 + i * 0.15).flatMap((x, i) => [
      bar([x, track(x)], [x + 0.16, track(x + 0.16)], 0.06),
      ...(i % 3 === 0 ? [bar([x, 0], [x, track(x)], 0.03)] : []),
    ]);
  },
};

/**
 * **The park's skyline round the edge of the dome**, as real planetariums have:
 * the outline of each big thing, in the direction it stands from the middle of
 * the park, with trees between. Faces the middle, and lies against the dome.
 */
export function skylineShape(): BufferGeometry {
  const pieces: BufferGeometry[] = [];
  /** Puts a flat piece on the dome's inside, its middle at `bearing` (`atan2(x, z)`). */
  const stand = (piece: BufferGeometry, bearing: number): void => {
    const plain = piece.index ? piece.toNonIndexed() : piece;
    plain.deleteAttribute('uv');
    const at = plain.getAttribute('position');
    const normal = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i += 1) {
      const y = at.getY(i);
      const round = bearing - at.getX(i) / RADIUS;
      const out = Math.sqrt(RADIUS * RADIUS - y * y);
      at.setXYZ(i, Math.sin(round) * out, y, Math.cos(round) * out);
      normal.set([-Math.sin(round), 0, -Math.cos(round)], i * 3);
    }
    plain.setAttribute('normal', new BufferAttribute(normal, 3));
    pieces.push(plain);
  };
  for (const [id, outline] of Object.entries(OUTLINES) as [AnchorId, () => BufferGeometry[]][]) {
    const [x, z] = ANCHORS_BY_ID[id].position;
    for (const piece of outline()) stand(piece, Math.atan2(x, z));
  }
  const TREES = 44;
  for (let i = 0; i < TREES; i += 1) {
    const vary = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    const bearing = ((i + vary * 0.8) / TREES) * Math.PI * 2;
    const size = 0.13 + 0.13 * ((vary * 7) % 1);
    stand(box(0, 0.06, size), bearing);
    stand(ball(0, size * 1.7, size, 1.15), bearing);
    // The low ground, a flat piece to each tree.
    stand(box(0, ((Math.PI * 2) / TREES) * RADIUS * 1.02, 0.09), (i / TREES) * Math.PI * 2);
  }
  const whole = mergeGeometries(pieces);
  if (!whole) throw new Error('planetarium: its skyline would not merge');
  return whole;
}

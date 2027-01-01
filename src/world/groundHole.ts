import { Quaternion, ShapeUtils, Vector2, Vector3 } from 'three';

/**
 * **A round hole in the drawn ground, for something sunk into it** (#891):
 * the ball pit's bowl.
 *
 * The ground she walks on is the ground she sees — the drawn terrain is her
 * floor — so wherever something is sunk below the grass, the grass has to stop
 * at its rim. Drawn straight through, as the ball pit's grass once was under
 * its balls, it is a floor she stands on, at grass height, over a pit she was
 * meant to wade down into.
 *
 * The hole is the shape three's `CylinderGeometry` draws: a polygon of
 * `sides` corners at `radius`, the first on the frame's +Z, standing in
 * `frame` at `foot` — so a hole cut with a drawn wall's own radius, sides and
 * frame follows that wall corner for corner. It is round **about the thing's
 * own up**, not world Y: the park is a sphere, and a bowl 40 m from the middle
 * leans 10°.
 *
 * The cut leaves the terrain one closed surface: every triangle that comes
 * within `radius` (and a hair) of the hole's axis is taken out, and the ring
 * between that jagged edge and the polygon is filled again, its outer edge on
 * the very vertices the neighbouring triangles use (no cracks) and its inner
 * edge on the ground under each corner of the polygon.
 */
export interface GroundMesh {
  /** xyz, three to a vertex. */
  readonly positions: number[];
  /** Three to a triangle, wound so the face looks up. */
  indices: number[];
  /** Adds one vertex on the ground (with whatever else the mesh draws there) and gives its index. */
  addVertex(x: number, y: number, z: number): number;
}

/** How much further than the hole a kept triangle must stay, so the hole's edge never touches the kept ground. */
const CLEARANCE = 0.05;
/** Seam vertices (angle 0 and 2π; the middle ring) are one point drawn twice: welded by plan position, to this. */
const WELD = 1e6;

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _e1 = new Vector3();
const _e2 = new Vector3();
const _up = new Vector3();
const _p = new Vector3();

export function cutRoundHole(
  mesh: GroundMesh,
  foot: Vector3,
  frame: Quaternion,
  radius: number,
  sides: number,
  groundAt: (x: number, z: number) => number,
): void {
  if (![foot.x, foot.y, foot.z, radius].every(Number.isFinite)) {
    throw new Error(`cutRoundHole: no hole to cut at (${foot.x}, ${foot.y}, ${foot.z}), radius ${radius}`);
  }
  // Across the hole: the frame's own x and z, square to its up, and a vertex's place in them.
  // flat-ok: the frame's own +Y, turned into the world by the frame — the hole's up
  const up = _up.set(0, 1, 0).applyQuaternion(frame);
  _e1.set(1, 0, 0).applyQuaternion(frame);
  _e2.set(0, 0, 1).applyQuaternion(frame);
  const { positions } = mesh;
  const across = (i: number, into: Vector2): Vector2 => {
    _p.set(positions[i * 3]! - foot.x, positions[i * 3 + 1]! - foot.y, positions[i * 3 + 2]! - foot.z);
    return into.set(_p.dot(_e1), _p.dot(_e2));
  };

  const weld = new Map<string, number>();
  const welded = (i: number): number => {
    const key = `${Math.round(positions[i * 3]! * WELD)},${Math.round(positions[i * 3 + 2]! * WELD)}`;
    let first = weld.get(key);
    if (first === undefined) weld.set(key, (first = i));
    return first;
  };

  const kept: number[] = [];
  /** The cut ground's edges, as the cut triangles wound them: start → end. */
  const edges = new Map<number, number>();
  const ends = new Set<string>();
  const ta = new Vector2(), tb = new Vector2(), tc = new Vector2();
  const { indices } = mesh;
  for (let t = 0; t < indices.length; t += 3) {
    const i0 = indices[t]!, i1 = indices[t + 1]!, i2 = indices[t + 2]!;
    if (distanceToTriangle(across(i0, ta), across(i1, tb), across(i2, tc)) >= radius + CLEARANCE) {
      kept.push(i0, i1, i2);
      continue;
    }
    const w = [welded(i0), welded(i1), welded(i2)];
    for (let k = 0; k < 3; k += 1) {
      const from = w[k]!, to = w[(k + 1) % 3]!;
      if (from === to) continue; // a sliver at the middle ring, drawn with two corners on one point
      ends.add(`${from}>${to}`);
    }
  }
  // An edge both ways round is inside the cut; once only, it is the cut's edge.
  for (const key of ends) {
    const [from, to] = key.split('>').map(Number) as [number, number];
    if (ends.has(`${to}>${from}`)) continue;
    if (edges.has(from)) throw new Error('cutRoundHole: the cut ground pinches at a vertex — not one ring round the hole');
    edges.set(from, to);
  }
  if (edges.size < 3) throw new Error(`cutRoundHole: nothing cut (${edges.size} edges) — is the hole on the ground?`);

  const outer: number[] = [];
  let at = edges.keys().next().value!;
  do {
    outer.push(at);
    at = edges.get(at)!;
    if (at === undefined || outer.length > edges.size) throw new Error('cutRoundHole: the cut ground\'s edge does not close');
  } while (at !== outer[0]);
  if (outer.length !== edges.size) throw new Error(`cutRoundHole: the cut ground has ${edges.size - outer.length} more edge(s) than one ring — it has an island`);

  // The hole's rim: a polygon round the axis, each corner on the ground.
  const rim: number[] = [];
  for (let k = 0; k < sides; k += 1) {
    const angle = (k / sides) * Math.PI * 2;
    _p.copy(foot).addScaledVector(_e1, Math.sin(angle) * radius).addScaledVector(_e2, Math.cos(angle) * radius);
    // Slide along up until the corner is on the ground.
    for (let n = 0; n < 6; n += 1) _p.addScaledVector(up, (groundAt(_p.x, _p.z) - _p.y) / up.y);
    rim.push(mesh.addVertex(_p.x, groundAt(_p.x, _p.z), _p.z));
  }

  const contour = outer.map((i) => across(i, new Vector2()));
  const hole = rim.map((i) => across(i, new Vector2()));
  const corners = [...outer, ...rim];
  const fill: number[] = [];
  for (const [a, b, c] of shortened(ShapeUtils.triangulateShape(contour, [hole]) as [number, number, number][], [...contour, ...hole])) {
    const ia = corners[a]!, ib = corners[b]!, ic = corners[c]!;
    _a.fromArray(positions, ia * 3);
    _b.fromArray(positions, ib * 3).sub(_a);
    _c.fromArray(positions, ic * 3).sub(_a);
    // Wound to look up the hole's axis, like the ground round it.
    if (_b.cross(_c).dot(up) >= 0) fill.push(ia, ib, ic);
    else fill.push(ia, ic, ib);
  }
  mesh.indices = [...kept, ...fill];
}

/**
 * The same filling with its long diagonals turned to the short way (Delaunay).
 * As it comes, a triangle can run a third of the way round the hole, and its
 * chord lay 10 cm under the round of the lawn.
 */
function shortened(triangles: readonly [number, number, number][], points: readonly Vector2[]): [number, number, number][] {
  const out = triangles.map((t): [number, number, number] => [...t]);
  const area = (a: number, b: number, c: number): number => {
    const [p, q, r] = [points[a]!, points[b]!, points[c]!];
    // flat-ok: Vector2s across the hole's own plane, not heights
    return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  };
  const angleAt = (a: number, b: number, c: number): number => {
    const [p, q, r] = [points[a]!, points[b]!, points[c]!];
    // flat-ok: Vector2s across the hole's own plane, not heights
    return Math.abs(Math.atan2(area(a, b, c), (q.x - p.x) * (r.x - p.x) + (q.y - p.y) * (r.y - p.y)));
  };
  for (let turned = true, passes = 0; turned && passes < 5000; passes += 1) {
    turned = false;
    const beside = new Map<string, number>();
    for (let t = 0; t < out.length && !turned; t += 1) {
      for (let k = 0; k < 3; k += 1) {
        const [a, b, c] = [out[t]![k]!, out[t]![(k + 1) % 3]!, out[t]![(k + 2) % 3]!];
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        const other = beside.get(key);
        if (other === undefined) {
          beside.set(key, t);
          continue;
        }
        const d = out[other]!.find((corner) => corner !== a && corner !== b)!;
        // Turned only where the two make a quadrilateral with no dent, and the other way is the shorter.
        if (area(c, d, a) * area(c, d, b) >= -1e-12 || angleAt(c, a, b) + angleAt(d, a, b) <= Math.PI + 1e-9) continue;
        out[t] = [a, d, c];
        out[other] = [b, c, d];
        turned = true;
        break;
      }
    }
  }
  return out;
}

/** How near the origin a triangle comes, across the plane it is drawn in. */
function distanceToTriangle(a: Vector2, b: Vector2, c: Vector2): number {
  // Inside the triangle: zero.
  const s1 = cross(a, b), s2 = cross(b, c), s3 = cross(c, a);
  if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) return 0;
  return Math.min(toSegment(a, b), toSegment(b, c), toSegment(c, a));
}

/** Which side of the line p → q the origin is on (twice the signed area of o, p, q). */
function cross(p: Vector2, q: Vector2): number {
  return p.x * q.y - p.y * q.x;
}

/** How near the origin the segment p → q comes. */
function toSegment(p: Vector2, q: Vector2): number {
  // flat-ok: Vector2s across the hole's own plane, not heights
  const dx = q.x - p.x, dy = q.y - p.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 > 0 ? Math.min(1, Math.max(0, -(p.x * dx + p.y * dy) / length2)) : 0;
  return Math.hypot(p.x + dx * t, p.y + dy * t);
}

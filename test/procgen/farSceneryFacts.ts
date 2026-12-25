/**
 * **The countryside past the park, read back off the built world** — the road
 * round the planet, the far trees, the treeline beside them — for the
 * invariants that keep it sane (`invariants.ts`, "the countryside").
 *
 * Everything here is measured off what is drawn: road triangles out of the
 * meshes' own index, trees out of their instance matrices and their parts'
 * geometry, never out of the route or the planting rules that made them.
 *
 * Leaf module: `three`, and `geo/Geo.ts` for where the planet's centre is
 * (which imports `three` and `core/constants` and nothing else), so a static
 * import from a test cannot load a seeded module early. Everything seeded
 * comes in through the `World` it is handed.
 */
import { Box3, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type Object3D } from 'three';
import { GROUND_SPHERE_RADIUS } from '../../src/core/constants.ts';
import { PLANET_CENTRE_WORLD_Y } from '../../src/world/geo/Geo.ts';
import type { World } from '../../src/world/World.ts';

/** A sphere and, square to the planet's up at its middle, how far it spreads across the ground. */
export interface DrawnPart {
  readonly what: string;
  readonly middle: Vector3;
  /** Its furthest drawn point from {@link middle}. */
  readonly radius: number;
  /** Its furthest drawn point from {@link middle}, square to the planet's up there. */
  readonly spread: number;
}

/** One far tree as drawn: its trunk's run and thickness, and its canopy. */
export interface DrawnFarTree {
  readonly bottom: Vector3;
  readonly top: Vector3;
  readonly trunkRadius: number;
  readonly canopy: Vector3;
  /** The canopy's furthest drawn point from its middle. */
  readonly canopyRadius: number;
  /** How far the canopy spreads across the ground, square to its up. */
  readonly canopySpread: number;
}

/** The planet's up at a world point. */
export function upAt(point: Readonly<Vector3>, target = new Vector3()): Vector3 {
  return target.set(point.x, point.y - PLANET_CENTRE_WORLD_Y, point.z).normalize();
}

/** Where `point`'s radial meets the planet's mean surface: the ground a thing over it stands over. */
export function groundUnder(point: Readonly<Vector3>, target = new Vector3()): Vector3 {
  upAt(point, target);
  return target.multiplyScalar(GROUND_SPHERE_RADIUS).setY(target.y + PLANET_CENTRE_WORLD_Y);
}

/** How far a world point is from the planet's centre. */
export function radiusOf(point: Readonly<Vector3>): number {
  return Math.hypot(point.x, point.y - PLANET_CENTRE_WORLD_Y, point.z);
}

// --- the road's surface ---------------------------------------------------

const CELL = 8;

/** Triangles of a drawn surface, in world metres, in a grid for asking what is near a point. */
export class DrawnSurface {
  /** Nine numbers a triangle. */
  readonly corners: Float64Array;
  readonly triangles: number;
  private readonly cells = new Map<number, number[]>();

  constructor(meshes: readonly Mesh[]) {
    const corners: number[] = [];
    const v = new Vector3();
    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false);
      const geometry = mesh.geometry;
      const position = geometry.getAttribute('position');
      const index = geometry.getIndex();
      const end = index ? Math.min(index.count, geometry.drawRange.start + geometry.drawRange.count) : position.count;
      for (let k = geometry.drawRange.start; k + 2 < end + 0; k += 3) {
        for (let j = 0; j < 3; j += 1) {
          v.fromBufferAttribute(position, index ? index.getX(k + j) : k + j).applyMatrix4(mesh.matrixWorld);
          corners.push(v.x, v.y, v.z);
        }
      }
    }
    this.corners = Float64Array.from(corners);
    this.triangles = corners.length / 9;
    for (let t = 0; t < this.triangles; t += 1) {
      const c = this.corners;
      const o = t * 9;
      const lo = [Math.min(c[o]!, c[o + 3]!, c[o + 6]!), Math.min(c[o + 1]!, c[o + 4]!, c[o + 7]!), Math.min(c[o + 2]!, c[o + 5]!, c[o + 8]!)];
      const hi = [Math.max(c[o]!, c[o + 3]!, c[o + 6]!), Math.max(c[o + 1]!, c[o + 4]!, c[o + 7]!), Math.max(c[o + 2]!, c[o + 5]!, c[o + 8]!)];
      for (let ix = Math.floor(lo[0]! / CELL); ix <= Math.floor(hi[0]! / CELL); ix += 1) {
        for (let iy = Math.floor(lo[1]! / CELL); iy <= Math.floor(hi[1]! / CELL); iy += 1) {
          for (let iz = Math.floor(lo[2]! / CELL); iz <= Math.floor(hi[2]! / CELL); iz += 1) {
            const key = cellKey(ix, iy, iz);
            const list = this.cells.get(key);
            if (list) list.push(t);
            else this.cells.set(key, [t]);
          }
        }
      }
    }
  }

  /**
   * **How far `ground` (a point on the ground) is from this surface, across
   * the ground**: the nearest any triangle within `within` metres comes to it,
   * both flattened onto the plane square to the planet's up there. 0 if the
   * point is under or over a triangle; `Infinity` if none is near.
   */
  acrossTheGround(ground: Readonly<Vector3>, within: number): number {
    const up = upAt(ground, _up);
    _e1.set(1, 0, 0);
    if (Math.abs(up.x) > 0.9) _e1.set(0, 0, 1);
    _e1.addScaledVector(up, -_e1.dot(up)).normalize();
    _e2.crossVectors(up, _e1);
    const seen = new Set<number>();
    let best = Infinity;
    const lo = [ground.x - within, ground.y - within, ground.z - within];
    const hi = [ground.x + within, ground.y + within, ground.z + within];
    for (let ix = Math.floor(lo[0]! / CELL); ix <= Math.floor(hi[0]! / CELL); ix += 1) {
      for (let iy = Math.floor(lo[1]! / CELL); iy <= Math.floor(hi[1]! / CELL); iy += 1) {
        for (let iz = Math.floor(lo[2]! / CELL); iz <= Math.floor(hi[2]! / CELL); iz += 1) {
          const list = this.cells.get(cellKey(ix, iy, iz));
          if (!list) continue;
          for (const t of list) {
            if (seen.has(t)) continue;
            seen.add(t);
            const c = this.corners;
            const o = t * 9;
            const flat: number[] = [];
            let near = false;
            for (let j = 0; j < 3; j += 1) {
              _d.set(c[o + j * 3]! - ground.x, c[o + j * 3 + 1]! - ground.y, c[o + j * 3 + 2]! - ground.z);
              if (_d.length() < within + 2) near = true;
              flat.push(_d.dot(_e1), _d.dot(_e2));
            }
            if (!near) continue;
            best = Math.min(best, originToTriangle(flat));
            if (best === 0) return 0;
          }
        }
      }
    }
    return best;
  }

  /**
   * **Where the ray from the planet's centre through `point` meets this
   * surface**, as a distance from the centre — the furthest hit among the
   * triangles within a cell of `point` — or `NaN` if it meets none there.
   */
  radiusAlong(point: Readonly<Vector3>): number {
    upAt(point, _up);
    const ox = 0;
    const oy = PLANET_CENTRE_WORLD_Y;
    const oz = 0;
    let best = Number.NaN;
    const ix0 = Math.floor(point.x / CELL);
    const iy0 = Math.floor(point.y / CELL);
    const iz0 = Math.floor(point.z / CELL);
    const seen = new Set<number>();
    for (let ix = ix0 - 1; ix <= ix0 + 1; ix += 1) {
      for (let iy = iy0 - 1; iy <= iy0 + 1; iy += 1) {
        for (let iz = iz0 - 1; iz <= iz0 + 1; iz += 1) {
          const list = this.cells.get(cellKey(ix, iy, iz));
          if (!list) continue;
          for (const t of list) {
            if (seen.has(t)) continue;
            seen.add(t);
            const c = this.corners;
            const o = t * 9;
            // Möller–Trumbore, both faces.
            const e1x = c[o + 3]! - c[o]!, e1y = c[o + 4]! - c[o + 1]!, e1z = c[o + 5]! - c[o + 2]!;
            const e2x = c[o + 6]! - c[o]!, e2y = c[o + 7]! - c[o + 1]!, e2z = c[o + 8]! - c[o + 2]!;
            const px = _up.y * e2z - _up.z * e2y, py = _up.z * e2x - _up.x * e2z, pz = _up.x * e2y - _up.y * e2x;
            const det = e1x * px + e1y * py + e1z * pz;
            if (Math.abs(det) < 1e-12) continue;
            const inv = 1 / det;
            const tx = ox - c[o]!, ty = oy - c[o + 1]!, tz = oz - c[o + 2]!;
            const u = (tx * px + ty * py + tz * pz) * inv;
            if (u < 0 || u > 1) continue;
            const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
            const v = (_up.x * qx + _up.y * qy + _up.z * qz) * inv;
            if (v < 0 || u + v > 1) continue;
            const along = (e2x * qx + e2y * qy + e2z * qz) * inv;
            if (along > 0 && !(along <= best)) best = along;
          }
        }
      }
    }
    return best;
  }
}

const _up = new Vector3();
const _e1 = new Vector3();
const _e2 = new Vector3();
const _d = new Vector3();

/** A cell's key: the planet is under 60 cells across each way. */
function cellKey(ix: number, iy: number, iz: number): number {
  return ((ix + 512) * 1024 + (iy + 512)) * 1024 + (iz + 512);
}

/** How far the origin is from a 2-D triangle (six numbers), 0 inside it. */
function originToTriangle(t: readonly number[]): number {
  const [ax, ay, bx, by, cx, cy] = t as [number, number, number, number, number, number];
  const side = (px: number, py: number, qx: number, qy: number): number => px * qy - py * qx;
  const s1 = side(bx - ax, by - ay, -ax, -ay);
  const s2 = side(cx - bx, cy - by, -bx, -by);
  const s3 = side(ax - cx, ay - cy, -cx, -cy);
  if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) return 0;
  return Math.min(originToSegment(ax, ay, bx, by), originToSegment(bx, by, cx, cy), originToSegment(cx, cy, ax, ay));
}

function originToSegment(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const ll = dx * dx + dy * dy;
  const t = ll > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / ll)) : 0;
  return Math.hypot(ax + dx * t, ay + dy * t);
}

// --- what is drawn ----------------------------------------------------------

/** The road carrying on round the planet, as drawn: its mesh. */
export function farRoadMesh(world: World): Mesh {
  return world.farScenery.road.mesh;
}

/** The bus's own road in the park, the kerb ribbon, as drawn. */
export function kerbMesh(world: World): Mesh {
  const kerb = world.entrance.group.getObjectByName('entrance-road-kerb');
  if (!(kerb instanceof Mesh)) throw new Error('farSceneryFacts: no entrance-road-kerb mesh in the built entrance');
  return kerb;
}

/**
 * Every far tree as drawn, off the near level's instance matrices — which hold
 * the whole countryside in a park no camera has drawn (`FarTrees`' constructor
 * packs every patch near) — or a complaint if they do not.
 */
export function drawnFarTrees(world: World): { readonly trees: readonly DrawnFarTree[]; readonly complaint: string | null } {
  const [trunks, canopies] = world.farScenery.trees.meshes as readonly InstancedMesh[];
  const planted = world.farScenery.trees.stats().trees;
  if (!trunks || !canopies) return { trees: [], complaint: 'the far trees have no near-level meshes' };
  if (trunks.count !== planted || canopies.count !== planted) {
    return { trees: [], complaint: `the near level draws ${trunks.count} trunk(s) and ${canopies.count} canopy(ies) of ${planted} planted — a headless park should hold every one` };
  }
  trunks.updateWorldMatrix(true, false);
  canopies.updateWorldMatrix(true, false);
  const trunkBox = boxOf(trunks.geometry);
  const canopyRadius = furthestCorner(canopies.geometry);
  const matrix = new Matrix4();
  const at = new Vector3();
  const turn = new Quaternion();
  const scale = new Vector3();
  const axis = new Vector3();
  const trees: DrawnFarTree[] = [];
  for (let i = 0; i < planted; i += 1) {
    trunks.getMatrixAt(i, matrix);
    matrix.premultiply(trunks.matrixWorld).decompose(at, turn, scale);
    // flat-ok: the trunk's own local +Y, rotated by its instance quaternion on the next expression.
    axis.set(0, 1, 0).applyQuaternion(turn);
    // flat-ok: the trunk geometry's own local box, scaled and carried along the leaning axis.
    const bottom = at.clone().addScaledVector(axis, trunkBox.min.y * scale.y);
    // flat-ok: as above: the trunk's own local box.
    const top = at.clone().addScaledVector(axis, trunkBox.max.y * scale.y);
    const trunkRadius = Math.max(scale.x, scale.z) * Math.max(Math.abs(trunkBox.min.x), trunkBox.max.x, Math.abs(trunkBox.min.z), trunkBox.max.z);
    canopies.getMatrixAt(i, matrix);
    matrix.premultiply(canopies.matrixWorld).decompose(at, turn, scale);
    trees.push({
      bottom,
      top,
      trunkRadius,
      canopy: at.clone(),
      canopyRadius: Math.max(scale.x, scale.y, scale.z) * canopyRadius,
      canopySpread: Math.max(scale.x, scale.z) * canopyRadius,
    });
  }
  return { trees, complaint: null };
}

/** Every treeline tree's trunk and canopy, as drawn — a part to each geometry group. */
export function drawnTreelineParts(world: World): DrawnPart[] {
  const parts: DrawnPart[] = [];
  const box = new Box3();
  const v = new Vector3();
  const up = new Vector3();
  world.scenery.group.updateMatrixWorld(true);
  world.scenery.group.traverse((object: Object3D) => {
    if (!(object instanceof Mesh) || object.name !== 'treeline-tree') return;
    const geometry = object.geometry as BufferGeometry;
    const position = geometry.getAttribute('position');
    const index = geometry.getIndex();
    const groups = geometry.groups.length > 0 ? geometry.groups : [{ start: 0, count: index ? index.count : position.count }];
    for (const group of groups) {
      const drawn: Vector3[] = [];
      for (let k = group.start; k < group.start + group.count; k += 1) {
        drawn.push(v.fromBufferAttribute(position, index ? index.getX(k) : k).applyMatrix4(object.matrixWorld).clone());
      }
      if (drawn.length === 0) continue;
      box.setFromPoints(drawn);
      const middle = box.getCenter(new Vector3());
      upAt(middle, up);
      let radius = 0;
      let spread = 0;
      for (const p of drawn) {
        const offset = v.copy(p).sub(middle);
        const along = offset.dot(up);
        radius = Math.max(radius, offset.length());
        spread = Math.max(spread, Math.sqrt(Math.max(0, offset.lengthSq() - along * along)));
      }
      parts.push({ what: `treeline tree at ${middle.x.toFixed(1)}, ${middle.z.toFixed(1)}`, middle, radius, spread });
    }
  });
  return parts;
}

/** The nearest distance from `point` to the segment `a`–`b`. */
export function toSegment(point: Readonly<Vector3>, a: Readonly<Vector3>, b: Readonly<Vector3>): number {
  const dx = b.x - a.x;
  // flat-ok: a segment between two points in the same frame, not a height over ground.
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const ll = dx * dx + dy * dy + dz * dz;
  // flat-ok: as above: a segment's own components.
  const t = ll > 0 ? Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy + (point.z - a.z) * dz) / ll)) : 0;
  // flat-ok: as above: a segment's own components.
  return Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t, point.z - a.z - dz * t);
}

/**
 * **The bus's road, kerb and far road together, as one drawn surface: how
 * many pieces it is in, and how many separate edges bound it.** Corners are
 * the same corner when their drawn positions are identical. A road that is
 * one closed loop is one piece bounded by two edges — its two sides — and
 * has no end anywhere; a road with an end is bounded by one edge running
 * round it; a road broken in two is two pieces.
 */
export function roadLoopShape(meshes: readonly Mesh[]): { readonly pieces: number; readonly edges: number; readonly branching: number; readonly triangles: number } {
  const ids = new Map<string, number>();
  const id = (x: number, y: number, z: number): number => {
    const key = `${x},${y},${z}`;
    let got = ids.get(key);
    if (got === undefined) {
      got = ids.size;
      ids.set(key, got);
    }
    return got;
  };
  const triangles: [number, number, number][] = [];
  const v = new Vector3();
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    const index = geometry.getIndex();
    const end = index ? Math.min(index.count, geometry.drawRange.start + geometry.drawRange.count) : position.count;
    const corner = (k: number): number => {
      v.fromBufferAttribute(position, index ? index.getX(k) : k).applyMatrix4(mesh.matrixWorld);
      // As drawn: a float32 on the GPU.
      return id(Math.fround(v.x), Math.fround(v.y), Math.fround(v.z));
    };
    for (let k = geometry.drawRange.start; k + 2 < end + 0; k += 3) triangles.push([corner(k), corner(k + 1), corner(k + 2)]);
  }
  // Edges and how many triangles share each.
  const edgeUses = new Map<string, number>();
  const edgeKey = (a: number, b: number): string => (a < b ? `${a}:${b}` : `${b}:${a}`);
  for (const [a, b, c] of triangles) {
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) edgeUses.set(edgeKey(p, q), (edgeUses.get(edgeKey(p, q)) ?? 0) + 1);
  }
  // Pieces: triangles joined through a shared edge.
  const parent = triangles.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const firstOnEdge = new Map<string, number>();
  triangles.forEach(([a, b, c], t) => {
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const key = edgeKey(p, q);
      const other = firstOnEdge.get(key);
      if (other === undefined) firstOnEdge.set(key, t);
      else parent[find(t)] = find(other);
    }
  });
  const pieces = new Set(triangles.map((_, t) => find(t))).size;
  // The bounding edges: edges one triangle uses, chained corner to corner.
  const boundaryAt = new Map<number, number[]>();
  for (const [key, uses] of edgeUses) {
    if (uses !== 1) continue;
    const [a, b] = key.split(':').map(Number) as [number, number];
    (boundaryAt.get(a) ?? boundaryAt.set(a, []).get(a)!).push(b);
    (boundaryAt.get(b) ?? boundaryAt.set(b, []).get(b)!).push(a);
  }
  let branching = 0;
  for (const next of boundaryAt.values()) if (next.length !== 2) branching += 1;
  const visited = new Set<number>();
  let edges = 0;
  for (const start of boundaryAt.keys()) {
    if (visited.has(start)) continue;
    edges += 1;
    const stack = [start];
    while (stack.length > 0) {
      const at = stack.pop()!;
      if (visited.has(at)) continue;
      visited.add(at);
      for (const next of boundaryAt.get(at) ?? []) if (!visited.has(next)) stack.push(next);
    }
  }
  return { pieces, edges, branching, triangles: triangles.length };
}

function boxOf(geometry: BufferGeometry): Box3 {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return geometry.boundingBox as Box3;
}

function furthestCorner(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position');
  let radius = 0;
  const v = new Vector3();
  for (let k = 0; k < position.count; k += 1) radius = Math.max(radius, v.fromBufferAttribute(position, k).length());
  return radius;
}

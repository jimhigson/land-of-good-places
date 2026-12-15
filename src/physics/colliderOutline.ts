/**
 * **A collider's outline, in world space** (#891, route map): its corners and
 * faces, its plan extent, and whether it is still. A leaf module — it imports
 * no value from `Physics` or `CharacterBody` — so `Physics` can keep its
 * change log with it without closing an import cycle: `Physics` → `shapes` →
 * `CharacterBody` → `Physics` left `CharacterBody`'s `DEFAULT_RULES.skin`
 * undefined whenever `Physics` was imported first, and Rapier's character
 * controller trapped (`unreachable`) on the first move — the procgen suite's
 * fountain hop, measured.
 */
import { Quaternion, Vector3 } from 'three';
import type { Collider } from './Physics';

/** Rapier's shape kinds, by number (`ShapeType`), so this file needs no value import of the library. */
const BALL = 0;
const CUBOID = 1;
const CAPSULE = 2;
const TRIMESH = 6;
const CONVEX = 9;
const CYLINDER = 10;
const CONE = 11;
const ROUND_CUBOID = 12;
const ROUND_CYLINDER = 14;
const ROUND_CONE = 15;
const ROUND_CONVEX = 16;
const COMPOUND = 8;

/** Rapier's body kinds, by number (`RigidBodyType`): only a fixed body's colliders are still. */
const FIXED_BODY = 1;

/**
 * The collision-group bits a body that walks or slides is a member of
 * (`Physics`'s `PEOPLE` and `SLIDER`), and those of what nobody walking meets
 * (`LOOSE`, a ball). A collider whose
 * membership is only these is never part of the map; everything still is a
 * member of every group.
 */
const SOMEBODY_BITS = 0x000f;

/** Sides of the polygon a round shape (a ball, a cylinder, a capsule) is read as. */
const ROUND_SIDES = 16;

const _q = /* @__PURE__ */ new Quaternion();
const _qPart = /* @__PURE__ */ new Quaternion();
const _v = /* @__PURE__ */ new Vector3();

/** A solid's corners and faces in world space (see {@link worldShape}). */
export interface WorldShape {
  readonly points: Float64Array;
  readonly faces: Uint32Array | null;
}

/** Is this collider part of the still world — on no body or a fixed one, and not a person? */
export function isStill(collider: Collider): boolean {
  const parent = collider.parent();
  if (parent && parent.bodyType() !== FIXED_BODY) return false;
  return ((collider.collisionGroups() >>> 16) & 0xffff & ~SOMEBODY_BITS) !== 0;
}

/**
 * **A collider's solid parts**, each as {@link worldShape} reads a whole
 * collider: one part for every shape but a compound, and one per hull of a
 * compound. The boundary wall is the compound made in this game (`Garden.ts`:
 * a run of stone between two pillars is one collider of convex stretches), and
 * a compound's hulls come back from Rapier without their faces, so they are
 * found here. `null` for a shape the map does not read.
 */
export function worldParts(collider: Collider): WorldShape[] | null {
  if ((collider.shapeType() as number) !== COMPOUND) {
    const one = worldShape(collider);
    return one ? [one] : null;
  }
  const compound = collider.shape as unknown as {
    readonly shapes: readonly { readonly vertices?: Float32Array | null }[];
    readonly positions: readonly { readonly x: number; readonly y: number; readonly z: number }[];
    readonly rotations: readonly { readonly x: number; readonly y: number; readonly z: number; readonly w: number }[];
  };
  const t = collider.translation();
  const r = collider.rotation();
  _q.set(r.x, r.y, r.z, r.w);
  const parts: WorldShape[] = [];
  for (let s = 0; s < compound.shapes.length; s += 1) {
    const vertices = compound.shapes[s]?.vertices;
    const at = compound.positions[s];
    const turn = compound.rotations[s];
    // Only hulls are made into compounds here; anything else is not read.
    if (!vertices || vertices.length < 12 || !at || !turn) return null;
    _qPart.set(turn.x, turn.y, turn.z, turn.w);
    const points = new Float64Array(vertices.length);
    for (let i = 0; i < vertices.length; i += 3) {
      _v.set(vertices[i] ?? 0, vertices[i + 1] ?? 0, vertices[i + 2] ?? 0).applyQuaternion(_qPart);
      _v.set(_v.x + at.x, _v.y + at.y, _v.z + at.z).applyQuaternion(_q);
      points[i] = _v.x + t.x;
      points[i + 1] = _v.y + t.y;
      points[i + 2] = _v.z + t.z;
    }
    parts.push({ points, faces: hullFaces(points) });
  }
  return parts.length ? parts : null;
}

/** A hull with more corners than this is not faced by {@link hullFaces}: the search is quartic. */
const HULL_FACES_MOST = 24;
/** How far off a face's plane a corner may be and still be on it, metres. */
const HULL_FACE_TOLERANCE = 1e-4;

/**
 * The faces of the convex hull of a few points, three point indices each:
 * every triangle with no point beyond it. A planar quad comes back as both its
 * pairs of triangles, which cover it twice — the same floor and the same
 * edges, read twice. `null` past {@link HULL_FACES_MOST} points.
 */
function hullFaces(points: Float64Array): Uint32Array | null {
  const n = points.length / 3;
  if (n > HULL_FACES_MOST) return null;
  const faces: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const ax = points[i * 3] ?? 0;
    const ay = points[i * 3 + 1] ?? 0;
    const az = points[i * 3 + 2] ?? 0;
    for (let j = i + 1; j < n; j += 1) {
      const ux = (points[j * 3] ?? 0) - ax;
      const uy = (points[j * 3 + 1] ?? 0) - ay;
      const uz = (points[j * 3 + 2] ?? 0) - az;
      for (let k = j + 1; k < n; k += 1) {
        const vx = (points[k * 3] ?? 0) - ax;
        const vy = (points[k * 3 + 1] ?? 0) - ay;
        const vz = (points[k * 3 + 2] ?? 0) - az;
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const length = Math.hypot(nx, ny, nz);
        if (length < 1e-9) continue;
        nx /= length;
        ny /= length;
        nz /= length;
        let above = false;
        let below = false;
        for (let m = 0; m < n && !(above && below); m += 1) {
          if (m === i || m === j || m === k) continue;
          const d = nx * ((points[m * 3] ?? 0) - ax) + ny * ((points[m * 3 + 1] ?? 0) - ay) + nz * ((points[m * 3 + 2] ?? 0) - az);
          if (d > HULL_FACE_TOLERANCE) above = true;
          else if (d < -HULL_FACE_TOLERANCE) below = true;
        }
        if (!(above && below)) faces.push(i, j, k);
      }
    }
  }
  return Uint32Array.from(faces);
}

/**
 * A collider's corners and faces, in world space: `points` (x, y, z each) and,
 * for a shape with faces, `faces` (three point indices each). A round shape is
 * read as a polygonal one of {@link ROUND_SIDES} sides — near enough for a map
 * laid at half a metre. `null` for a shape the map does not read (a height
 * field, a half space) and for a compound, which {@link worldParts} reads.
 */
export function worldShape(collider: Collider): WorldShape | null {
  const t = collider.translation();
  const r = collider.rotation();
  _q.set(r.x, r.y, r.z, r.w);
  const type = collider.shapeType() as number;
  const local: number[] = [];
  let faces: number[] | null = null;
  const prism = (radiusAt: (k: number) => number, heightAt: (k: number) => number, rings: number): void => {
    // `rings` circles of ROUND_SIDES points, bottom to top, closed by fans.
    for (let k = 0; k < rings; k += 1) {
      const radius = radiusAt(k);
      const y = heightAt(k);
      for (let s = 0; s < ROUND_SIDES; s += 1) {
        const angle = (s / ROUND_SIDES) * Math.PI * 2;
        local.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      }
    }
    faces = [];
    for (let k = 0; k + 1 < rings; k += 1) {
      for (let s = 0; s < ROUND_SIDES; s += 1) {
        const a = k * ROUND_SIDES + s;
        const b = k * ROUND_SIDES + ((s + 1) % ROUND_SIDES);
        faces.push(a, b + ROUND_SIDES, b, a, a + ROUND_SIDES, b + ROUND_SIDES);
      }
    }
    const top = (rings - 1) * ROUND_SIDES;
    for (let s = 1; s + 1 < ROUND_SIDES; s += 1) faces.push(0, s, s + 1, top, top + s + 1, top + s);
  };
  if (type === CUBOID || type === ROUND_CUBOID) {
    const h = collider.halfExtents() as { x: number; y: number; z: number };
    const round = type === ROUND_CUBOID ? collider.roundRadius() : 0;
    const hx = h.x + round;
    const hy = h.y + round;
    const hz = h.z + round;
    for (let i = 0; i < 8; i += 1) local.push(i & 1 ? hx : -hx, i & 2 ? hy : -hy, i & 4 ? hz : -hz);
    // Six faces, two triangles each (winding is put right below, by the middle).
    faces = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
  } else if (type === CYLINDER || type === ROUND_CYLINDER || type === CONE || type === ROUND_CONE) {
    const round = type === ROUND_CYLINDER || type === ROUND_CONE ? collider.roundRadius() : 0;
    const radius = collider.radius() + round;
    const half = collider.halfHeight() + round;
    const cone = type === CONE || type === ROUND_CONE;
    prism((k) => (cone && k === 1 ? Math.max(round, 1e-3) : radius), (k) => (k === 0 ? -half : half), 2);
  } else if (type === BALL || type === CAPSULE) {
    const radius = collider.radius();
    const half = type === CAPSULE ? collider.halfHeight() : 0;
    // Rings at latitudes −60°, −30°, 0°, 30°, 60° on each cap (the middle ring twice for a capsule), plus the poles as tiny rings.
    const lat = [-89, -60, -30, 0, 0, 30, 60, 89];
    prism(
      (k) => radius * Math.cos(((lat[k] ?? 0) * Math.PI) / 180),
      (k) => radius * Math.sin(((lat[k] ?? 0) * Math.PI) / 180) + (k < 4 ? -half : half),
      lat.length,
    );
  } else if (type === CONVEX || type === ROUND_CONVEX || type === TRIMESH) {
    const vertices = collider.vertices();
    for (let i = 0; i < vertices.length; i += 1) local.push(vertices[i] ?? 0);
    const indices = collider.indices();
    faces = indices ? Array.from(indices) : null;
    if (type === ROUND_CONVEX) {
      // A rounded hull is its hull fattened all round: read as its hull, a hair bigger about its middle.
      const round = collider.roundRadius();
      let cx = 0;
      let cy = 0;
      let cz = 0;
      const n = local.length / 3;
      for (let i = 0; i < n; i += 1) {
        cx += (local[i * 3] ?? 0) / n;
        cy += (local[i * 3 + 1] ?? 0) / n;
        cz += (local[i * 3 + 2] ?? 0) / n;
      }
      for (let i = 0; i < n; i += 1) {
        _v.set((local[i * 3] ?? 0) - cx, (local[i * 3 + 1] ?? 0) - cy, (local[i * 3 + 2] ?? 0) - cz);
        const length = _v.length();
        if (length > 1e-9) _v.multiplyScalar((length + round) / length);
        local[i * 3] = cx + _v.x;
        local[i * 3 + 1] = cy + _v.y;
        local[i * 3 + 2] = cz + _v.z;
      }
    }
  } else {
    return null;
  }
  const points = new Float64Array(local.length);
  for (let i = 0; i < local.length; i += 3) {
    _v.set(local[i] ?? 0, local[i + 1] ?? 0, local[i + 2] ?? 0).applyQuaternion(_q);
    points[i] = _v.x + t.x;
    points[i + 1] = _v.y + t.y;
    points[i + 2] = _v.z + t.z;
  }
  return { points, faces: faces ? Uint32Array.from(faces as number[]) : null };
}

/**
 * **A still collider's plan extent** — `out` gets min x, min z, max x, max z
 * — or false for a shape the map does not read. What `Physics` records of
 * every change to the still world, so a map knows which of its cells a change
 * can have touched.
 */
export function colliderBounds(collider: Collider, out: Float64Array): boolean {
  const parts = worldParts(collider);
  if (!parts) return false;
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const { points: p } of parts) {
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] ?? 0;
      const z = p[i + 2] ?? 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }
  out[0] = minX;
  out[1] = minZ;
  out[2] = maxX;
  out[3] = maxZ;
  return minX <= maxX;
}

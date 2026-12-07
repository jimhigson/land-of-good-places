/**
 * SPIKE (physics engine evaluation, `spike/physics-engine`, 7 Dec 2026).
 *
 * **The park as a Rapier world** — built from exactly the solids and walk
 * surfaces today's engine uses, so the two engines meet the same shapes and a
 * difference in what she does is a difference in the rules, not the geometry.
 *
 * - **The ground** (the park): one height field of `walkableGroundAt` — the
 *   terrain on the sphere, the ball pit scooped out.
 * - **Walk layers** (decks, platforms, ramps, castle floors, hotel plates):
 *   one triangle mesh per layer, sampled from `WalkSurfaces.forEachLayerAt` on
 *   a grid. A top skin only, as the sampler is.
 * - **Solids** (every circle, capsule and box in `CollisionWorld`): convex
 *   hulls, from each footprint at its base to its top as `solidTopAt` reads it
 *   (on the sphere a top is a radius, so the hull's top is the leaned top),
 *   cut into pieces no longer than {@link PIECE} so a long wall's top follows
 *   the planet. A solid that leans (`shearX`/`shearZ`) has its top section moved
 *   with the lean, as `sectionX` moves it.
 * - **The park's edge**: invisible walls along `GARDEN_PLAY_BOUNDARY.outline()`,
 *   tall enough that no jump clears them — the same invisible blocker the soft
 *   boundary is today, as geometry rather than a push.
 *
 * Moving bodies (the train) are built where they stand when the world is
 * built; {@link KinematicWorld.syncMoving} rebuilds any that have moved.
 */
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import type { BoxCollider, CollisionWorld, RawSolid, WallCollider } from '../world/Collision';
import { solidBaseAt, solidTopAt } from '../world/Collision';
import type { WalkSurfaces } from '../world/building/surfaces';
import { walkableGroundAt } from '../world/building/surfaces';
import type { ParkBoundary } from '../world/boundary';
import { Vector3, type Mesh } from 'three';
import { SPACE_GARDEN, spaceAt } from '../world/spaces';

type Rapier = typeof RAPIER_NS;
type World = RAPIER_NS.World;
type Collider = RAPIER_NS.Collider;

/** Longest piece a solid is cut into, metres: a 2 m chord of the 220 m planet sags 2 mm. */
const PIECE = 2;
/** Sides on a circle's polygon. */
const CIRCLE_SIDES = 16;
/** Sides on a capsule's round end. */
const END_SIDES = 8;
/** Walk-layer sampling pitch, metres. */
const LAYER_PITCH = 0.2;
/** A stair tread's slab, metres. */
const TREAD_THICKNESS = 0.1;
/** The coarse pass that finds where each walk layer is, metres. */
const LAYER_COARSE = 0.4;
/** Ground height-field pitch, metres. */
const GROUND_PITCH = 0.5;
/** How far a solid that stands on the ground is sunk into it, metres. */
const SINK = 0.5;
/** How tall the park's edge wall stands over the ground, metres: far over any jump. */
const EDGE_HEIGHT = 40;

export interface KinematicWorldStats {
  solids: number;
  pieces: number;
  layerTriangles: number;
  groundCells: number;
  edgePieces: number;
  /** Hull points that came out non-finite (a solid with no readable top or base there). */
  unbuildable: number;
  buildMs: number;
}

export interface KinematicWorldOptions {
  /** The park's own edge; omitted, no edge walls. */
  readonly boundary?: ParkBoundary;
  /** Each room's leash, as walls (`setPlayBounds`' circles, built as geometry). */
  readonly rooms?: readonly ParkBoundary[];
  /** Leave out the walk layers (a flat test world). */
  readonly noLayers?: boolean;
  /** The ground as the drawn terrain mesh (a triangle mesh), not a height field sampled from `walkableGroundAt`. */
  readonly groundMesh?: Mesh;
  /** Leave out the ground height field (a flat test world: give `flatGroundY`). */
  readonly flatGroundY?: number;
  /** Only solids passing this are built (a control: take one away). */
  readonly keepSolid?: (raw: RawSolid) => boolean;
  /** The floor a solid with no base stands on (a flat test world); omitted, the park's ground or the lowest layer. */
  readonly floorAt?: (x: number, z: number) => number;
}

/** A footprint polygon in plan, counter-clockwise or not (a hull does not care). */
type Polygon = [number, number][];

export class KinematicWorld {
  readonly world: World;
  readonly stats: KinematicWorldStats;
  private readonly R: Rapier;
  readonly collision: CollisionWorld;
  private readonly surfaces: WalkSurfaces;
  /** Each moving body's colliders, and the plan it was built at. */
  private readonly floorAt: ((x: number, z: number) => number) | undefined;
  private readonly movers = new Map<BoxCollider, { colliders: Collider[]; key: string }>();
  /** Every collider built from a solid, back to its solid's record. */
  readonly solidOf = new Map<number, RawSolid>();

  constructor(R: Rapier, collision: CollisionWorld, surfaces: WalkSurfaces, options: KinematicWorldOptions = {}) {
    const started = performance.now();
    this.R = R;
    this.collision = collision;
    this.surfaces = surfaces;
    this.floorAt = options.floorAt;
    this.world = new R.World({ x: 0, y: 0, z: 0 });
    this.stats = { solids: 0, pieces: 0, layerTriangles: 0, groundCells: 0, edgePieces: 0, unbuildable: 0, buildMs: 0 };

    // --- solids, and the extent of each space they stand in
    const extents = new Map<string, { minX: number; maxX: number; minZ: number; maxZ: number }>();
    const grow = (space: string, x: number, z: number): void => {
      const e = extents.get(space) ?? { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
      e.minX = Math.min(e.minX, x);
      e.maxX = Math.max(e.maxX, x);
      e.minZ = Math.min(e.minZ, z);
      e.maxZ = Math.max(e.maxZ, z);
      extents.set(space, e);
    };
    collision.forEachRawSolid((raw) => {
      const [cx, cz] = centreOf(raw);
      // A moving body may be parked anywhere (the train's riders wait 100 km off).
      if (!raw.solid.moving) grow(spaceAt(cx, cz), cx, cz);
      if (options.keepSolid && !options.keepSolid(raw)) return;
      this.stats.solids += 1;
      const built = this.buildSolid(raw);
      if (raw.shape === 'box' && raw.solid.moving) this.movers.set(raw.solid as BoxCollider, { colliders: built, key: moverKey(raw.solid as BoxCollider) });
    });

    // Each room's floor reaches its leash, wherever its solids stand.
    for (const room of options.rooms ?? []) {
      const e = room.extent;
      const cx = (e.minX + e.maxX) / 2;
      const cz = (e.minZ + e.maxZ) / 2;
      const space = spaceAt(cx, cz);
      if (space === SPACE_GARDEN) continue;
      grow(space, e.minX, e.minZ);
      grow(space, e.maxX, e.maxZ);
    }

    // --- the park's ground
    if (options.flatGroundY !== undefined) {
      const ground = R.ColliderDesc.cuboid(500, 0.5, 500).setTranslation(0, options.flatGroundY - 0.5, 0);
      this.world.createCollider(ground);
    } else if (options.groundMesh) {
      // The ground she sees: the drawn terrain mesh itself, as a triangle mesh.
      const mesh = options.groundMesh;
      mesh.updateWorldMatrix(true, false);
      const position = mesh.geometry.getAttribute('position');
      const vertices = new Float32Array(position.count * 3);
      const v = new Vector3();
      for (let i = 0; i < position.count; i += 1) {
        v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        vertices[i * 3] = v.x;
        vertices[i * 3 + 1] = v.y;
        vertices[i * 3 + 2] = v.z;
      }
      const index = mesh.geometry.getIndex();
      const indices = index ? new Uint32Array(index.array) : Uint32Array.from({ length: position.count }, (_, i) => i);
      this.world.createCollider(R.ColliderDesc.trimesh(vertices, indices, R.TriMeshFlags.FIX_INTERNAL_EDGES));
      this.stats.groundCells = indices.length / 3;
    } else {
      const e = options.boundary?.extent ?? extents.get(SPACE_GARDEN);
      if (e) this.buildGround(e.minX - 6, e.maxX + 6, e.minZ - 6, e.maxZ + 6);
    }

    // --- walk layers, space by space
    if (!options.noLayers) {
      this.buildArcTreads();
      for (const [space, e] of extents) {
        const b = space === SPACE_GARDEN && options.boundary ? options.boundary.extent : e;
        this.buildLayers(space, b.minX - 4, b.maxX + 4, b.minZ - 4, b.maxZ + 4);
      }
    }

    // --- the park's edge
    if (options.boundary) this.buildEdge(options.boundary);
    for (const room of options.rooms ?? []) this.buildEdge(room, true);

    // The broad phase learns every collider on the first step.
    this.world.step();
    this.stats.buildMs = performance.now() - started;
  }

  /** Rebuilds every moving body that has moved since it was built (the train). Returns how many. */
  syncMoving(): number {
    let rebuilt = 0;
    for (const [box, entry] of this.movers) {
      const key = moverKey(box);
      if (key === entry.key) continue;
      for (const c of entry.colliders) {
        this.solidOf.delete(c.handle);
        this.world.removeCollider(c, false);
      }
      entry.colliders = this.buildSolid({ shape: 'box', solid: box });
      entry.key = key;
      rebuilt += 1;
    }
    if (rebuilt > 0) this.world.step();
    return rebuilt;
  }

  // ------------------------------------------------------------------ solids

  private buildSolid(raw: RawSolid): Collider[] {
    const out: Collider[] = [];
    for (const polygon of footprintPieces(raw)) {
      const points = this.hullPoints(raw, polygon);
      if (!points) continue;
      const desc = this.R.ColliderDesc.convexHull(points);
      if (!desc) continue;
      const collider = this.world.createCollider(desc);
      this.solidOf.set(collider.handle, raw);
      out.push(collider);
      this.stats.pieces += 1;
    }
    return out;
  }

  /** The hull's points: each footprint vertex at the solid's base and at its top, the lean applied. */
  private hullPoints(raw: RawSolid, polygon: Polygon): Float32Array | null {
    const s = raw.solid;
    const pts: number[] = [];
    let any = false;
    const withTop = (px: number, pz: number): void => {
      // A leaning solid's top section stands `shear · (top − axisY)` from its
      // footprint: read the top there, once refined.
      let tx = px;
      let tz = pz;
      let top = solidTopAt(s, tx, tz);
      if (s.shearX !== 0 || s.shearZ !== 0) {
        tx = px + s.shearX * (top - s.axisY);
        tz = pz + s.shearZ * (top - s.axisY);
        top = solidTopAt(s, tx, tz);
        tx = px + s.shearX * (top - s.axisY);
        tz = pz + s.shearZ * (top - s.axisY);
      }
      if (!Number.isFinite(top)) top = this.floorUnder(px, pz, 0) + 30;
      let base = solidBaseAt(s, px, pz);
      if (!Number.isFinite(base)) base = this.floorUnder(px, pz, top) - SINK;
      let bx = px;
      let bz = pz;
      if (s.shearX !== 0 || s.shearZ !== 0) {
        bx = px + s.shearX * (base - s.axisY);
        bz = pz + s.shearZ * (base - s.axisY);
      }
      if (top <= base + 1e-3) return;
      if (![bx, base, bz, tx, top, tz].every(Number.isFinite)) {
        this.stats.unbuildable += 1;
        return;
      }
      any = true;
      pts.push(bx, base, bz, tx, top, tz);
    };
    for (const [px, pz] of polygon) withTop(px, pz);
    // A wide circle's top is a cap of the planet: its middle stands over its rim.
    if (raw.shape === 'circle' && raw.solid.radius > 1.5) withTop(raw.solid.x, raw.solid.z);
    return any && pts.length >= 12 ? new Float32Array(pts) : null;
  }

  /** The floor a solid that stands on the ground stands on at `(x, z)`: the park's ground, or the lowest walk layer indoors. */
  private floorUnder(x: number, z: number, top: number): number {
    if (this.floorAt) return this.floorAt(x, z);
    if (spaceAt(x, z) === SPACE_GARDEN) return walkableGroundAt(x, z);
    let lowest = Infinity;
    this.surfaces.forEachLayerAt(x, z, (_source, height) => {
      if (height < lowest) lowest = height;
    });
    return Number.isFinite(lowest) ? lowest : top - 3;
  }

  // ------------------------------------------------------------------ ground

  private buildGround(minX: number, maxX: number, minZ: number, maxZ: number): void {
    const R = this.R;
    const ncols = Math.ceil((maxX - minX) / GROUND_PITCH);
    const nrows = Math.ceil((maxZ - minZ) / GROUND_PITCH);
    const sizeX = ncols * GROUND_PITCH;
    const sizeZ = nrows * GROUND_PITCH;
    const heights = new Float32Array((nrows + 1) * (ncols + 1));
    // Column-major: row i runs along z, column j along x (verified by
    // `scripts/spike/verify-world.mts`, which ray-casts it against the sampler).
    for (let j = 0; j <= ncols; j += 1) {
      for (let i = 0; i <= nrows; i += 1) {
        heights[i + j * (nrows + 1)] = walkableGroundAt(minX + j * GROUND_PITCH, minZ + i * GROUND_PITCH);
      }
    }
    const desc = R.ColliderDesc.heightfield(nrows, ncols, heights, { x: sizeX, y: 1, z: sizeZ }, R.HeightFieldFlags.FIX_INTERNAL_EDGES).setTranslation(
      minX + sizeX / 2,
      0,
      minZ + sizeZ / 2,
    );
    this.world.createCollider(desc);
    this.stats.groundCells = nrows * ncols;
  }

  // ------------------------------------------------------------------ walk layers

  /** Walk-layer sources that are stair treads, built as slabs of their own shape. */
  private readonly arcTreads = new Set<number>();

  /**
   * The lobby's spiral stair: each tread a thin annular sector 0.1-0.16 m
   * wide, under any sampling pitch worth paying for. Built as what it is — a
   * slab of its own shape — the way the target design builds every collider.
   * (Spike: reads the tread's private fields.)
   */
  private buildArcTreads(): void {
    const platforms = (this.surfaces as unknown as { platforms: object[] }).platforms;
    platforms.forEach((p, j) => {
      if (p.constructor.name !== 'ArcTread') return;
      const t = p as unknown as { surfaceY: number; centreX: number; centreZ: number; innerRadius: number; outerRadius: number; fromAngle: number; toAngle: number };
      const points: number[] = [];
      for (const r of [t.innerRadius, t.outerRadius]) {
        for (const a of [t.fromAngle, (t.fromAngle + t.toAngle) / 2, t.toAngle]) {
          // The game's yaw: angle = atan2(-dx, dz).
          const x = t.centreX - Math.sin(a) * r;
          const z = t.centreZ + Math.cos(a) * r;
          points.push(x, t.surfaceY, z, x, t.surfaceY - TREAD_THICKNESS, z);
        }
      }
      const desc = this.R.ColliderDesc.convexHull(new Float32Array(points));
      if (!desc) return;
      this.world.createCollider(desc);
      this.arcTreads.add(1000 + j);
      this.stats.pieces += 1;
    });
  }

  private buildLayers(space: string, minX: number, maxX: number, minZ: number, maxZ: number): void {
    // Where each layer is, coarsely: its extent, so the fine pass asks only there.
    const found = new Map<number, { minX: number; maxX: number; minZ: number; maxZ: number }>();
    const pitch = LAYER_PITCH;
    const coarse = space === SPACE_GARDEN ? LAYER_COARSE : pitch;
    for (let x = minX; x <= maxX; x += coarse) {
      for (let z = minZ; z <= maxZ; z += coarse) {
        if (spaceAt(x, z) !== space) continue;
        this.surfaces.forEachLayerAt(x, z, (source) => {
          if (this.arcTreads.has(source)) return;
          const e = found.get(source) ?? { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
          e.minX = Math.min(e.minX, x);
          e.maxX = Math.max(e.maxX, x);
          e.minZ = Math.min(e.minZ, z);
          e.maxZ = Math.max(e.maxZ, z);
          found.set(source, e);
        });
      }
    }
    for (const [source, e] of found) {
      const x0 = Math.max(minX, e.minX - coarse);
      const z0 = Math.max(minZ, e.minZ - coarse);
      const nx = Math.ceil((Math.min(maxX, e.maxX + coarse) - x0) / pitch) + 1;
      const nz = Math.ceil((Math.min(maxZ, e.maxZ + coarse) - z0) / pitch) + 1;
      const grid = new Float32Array(nx * nz).fill(Number.NaN);
      for (let i = 0; i < nx; i += 1) {
        const x = x0 + i * pitch;
        for (let k = 0; k < nz; k += 1) {
          const z = z0 + k * pitch;
          if (spaceAt(x, z) !== space) continue;
          this.surfaces.forEachLayerAt(
            x,
            z,
            (_source, height) => {
              const at = i * nz + k;
              const was = grid[at] as number;
              if (Number.isFinite(height) && (Number.isNaN(was) || height > was)) grid[at] = height;
            },
            source,
          );
        }
      }
      const vertices: number[] = [];
      const indices: number[] = [];
      const index = new Int32Array(nx * nz).fill(-1);
      const vertex = (i: number, k: number): number => {
        const at = i * nz + k;
        let v = index[at] as number;
        if (v < 0) {
          v = vertices.length / 3;
          vertices.push(x0 + i * pitch, grid[at] as number, z0 + k * pitch);
          index[at] = v;
        }
        return v;
      };
      const has = (i: number, k: number): boolean => !Number.isNaN(grid[i * nz + k] as number);
      // Each cell's two triangles, each wherever its own three corners are on
      // the layer — so a diagonal edge keeps half its cells.
      for (let i = 0; i + 1 < nx; i += 1) {
        for (let k = 0; k + 1 < nz; k += 1) {
          if (has(i, k) && has(i + 1, k + 1) && has(i + 1, k)) indices.push(vertex(i, k), vertex(i + 1, k + 1), vertex(i + 1, k));
          if (has(i, k) && has(i, k + 1) && has(i + 1, k + 1)) indices.push(vertex(i, k), vertex(i, k + 1), vertex(i + 1, k + 1));
          if (!has(i, k) && has(i + 1, k) && has(i, k + 1) && has(i + 1, k + 1)) indices.push(vertex(i + 1, k), vertex(i, k + 1), vertex(i + 1, k + 1));
          if (!has(i + 1, k + 1) && has(i, k) && has(i + 1, k) && has(i, k + 1)) indices.push(vertex(i, k), vertex(i, k + 1), vertex(i + 1, k));
        }
      }
      if (indices.length === 0) continue;
      const desc = this.R.ColliderDesc.trimesh(new Float32Array(vertices), new Uint32Array(indices), this.R.TriMeshFlags.FIX_INTERNAL_EDGES);
      this.world.createCollider(desc);
      this.stats.layerTriangles += indices.length / 3;
    }
  }

  // ------------------------------------------------------------------ the park's edge

  private buildEdge(boundary: ParkBoundary, room = false): void {
    const outline = boundary.outline();
    for (let i = 0; i < outline.length; i += 1) {
      const [x1, z1] = outline[i] as readonly [number, number];
      const [x2, z2] = outline[(i + 1) % outline.length] as readonly [number, number];
      const length = Math.hypot(x2 - x1, z2 - z1);
      if (length < 1e-6) continue;
      // A slab just outside the line, its inner face on it.
      const nx = (z2 - z1) / length;
      const nz = -(x2 - x1) / length;
      // Outward: away from the inside.
      const midX = (x1 + x2) / 2;
      const midZ = (z1 + z2) / 2;
      const outward = boundary.distanceToEdge(midX + nx * 0.5, midZ + nz * 0.5) < boundary.distanceToEdge(midX, midZ) ? 1 : -1;
      const ox = nx * outward;
      const oz = nz * outward;
      const pts: number[] = [];
      for (const [x, z] of [
        [x1 - (x2 - x1) * 0.02, z1 - (z2 - z1) * 0.02],
        [x2 + (x2 - x1) * 0.02, z2 + (z2 - z1) * 0.02],
      ] as const) {
        // A room's wall stands through every floor it has (interiors sit between -60 and +60).
        const lo = room ? -60 : walkableGroundAt(x, z) - 5;
        const hi = room ? 60 : walkableGroundAt(x, z) + EDGE_HEIGHT;
        for (const depth of [0, 1]) {
          pts.push(x + ox * depth, lo, z + oz * depth, x + ox * depth, hi, z + oz * depth);
        }
      }
      const desc = this.R.ColliderDesc.convexHull(new Float32Array(pts));
      if (!desc) continue;
      this.world.createCollider(desc);
      this.stats.edgePieces += 1;
    }
  }
}

function centreOf(raw: RawSolid): [number, number] {
  if (raw.shape === 'circle') return [raw.solid.x, raw.solid.z];
  if (raw.shape === 'wall') return [(raw.solid.x1 + raw.solid.x2) / 2, (raw.solid.z1 + raw.solid.z2) / 2];
  return [raw.solid.cx, raw.solid.cz];
}

function moverKey(box: BoxCollider): string {
  return `${box.cx.toFixed(4)},${box.cz.toFixed(4)},${box.cos.toFixed(5)},${box.sin.toFixed(5)},${box.topHeight.toFixed(4)},${box.baseHeight.toFixed(4)}`;
}

/** A solid's footprint in plan, cut into convex pieces no longer than {@link PIECE}. */
function footprintPieces(raw: RawSolid): Polygon[] {
  if (raw.shape === 'circle') return [circlePolygon(raw.solid.x, raw.solid.z, raw.solid.radius)];
  if (raw.shape === 'wall') return wallPieces(raw.solid);
  return boxPieces(raw.solid);
}

function circlePolygon(x: number, z: number, radius: number): Polygon {
  // Faces at `radius` (the polygon circumscribes the circle): never thinner than the solid.
  const r = radius / Math.cos(Math.PI / CIRCLE_SIDES);
  const out: Polygon = [];
  for (let k = 0; k < CIRCLE_SIDES; k += 1) {
    const a = (k / CIRCLE_SIDES) * Math.PI * 2;
    out.push([x + Math.cos(a) * r, z + Math.sin(a) * r]);
  }
  return out;
}

function wallPieces(wall: Readonly<WallCollider>): Polygon[] {
  const ax = wall.x2 - wall.x1;
  const az = wall.z2 - wall.z1;
  const length = Math.hypot(ax, az);
  const h = wall.halfThickness;
  if (length < 1e-4) return [circlePolygon(wall.x1, wall.z1, h)];
  const ux = ax / length;
  const uz = az / length;
  const nx = -uz;
  const nz = ux;
  const n = Math.max(1, Math.ceil(length / PIECE));
  const pieces: Polygon[] = [];
  const endR = h / Math.cos(Math.PI / (2 * END_SIDES));
  for (let p = 0; p < n; p += 1) {
    const t0 = (p / n) * length;
    const t1 = ((p + 1) / n) * length;
    const sx = wall.x1 + ux * t0;
    const sz = wall.z1 + uz * t0;
    const ex = wall.x1 + ux * t1;
    const ez = wall.z1 + uz * t1;
    const poly: Polygon = [
      [sx + nx * h, sz + nz * h],
      [ex + nx * h, ez + nz * h],
      [ex - nx * h, ez - nz * h],
      [sx - nx * h, sz - nz * h],
    ];
    // Round ends at the wall's own two ends only.
    const end = (cx: number, cz: number, dirX: number, dirZ: number): void => {
      for (let k = 1; k < END_SIDES * 2; k += 1) {
        const a = -Math.PI / 2 + (k / (END_SIDES * 2)) * Math.PI;
        const c = Math.cos(a);
        const s = Math.sin(a);
        // dir rotated by a: c·dir + s·normal
        poly.push([cx + (dirX * c + nx * s) * endR, cz + (dirZ * c + nz * s) * endR]);
      }
    };
    if (p === 0) end(sx, sz, -ux, -uz);
    if (p === n - 1) end(ex, ez, ux, uz);
    pieces.push(poly);
  }
  return pieces;
}

function boxPieces(box: Readonly<BoxCollider>): Polygon[] {
  const nxCount = Math.max(1, Math.ceil((2 * box.halfX) / PIECE));
  const nzCount = Math.max(1, Math.ceil((2 * box.halfZ) / PIECE));
  const world = (lx: number, lz: number): [number, number] => [box.cx + lx * box.cos - lz * box.sin, box.cz + lx * box.sin + lz * box.cos];
  const r = box.rounding;
  if (nxCount === 1 && nzCount === 1) {
    if (r <= 1e-6) {
      return [[world(-box.halfX, -box.halfZ), world(box.halfX, -box.halfZ), world(box.halfX, box.halfZ), world(-box.halfX, box.halfZ)]];
    }
    // The rounded outline: each core corner with a quarter arc of `rounding`.
    const poly: Polygon = [];
    const corners: [number, number, number][] = [
      [box.halfX, box.halfZ, 0],
      [-box.halfX, box.halfZ, Math.PI / 2],
      [-box.halfX, -box.halfZ, Math.PI],
      [box.halfX, -box.halfZ, (3 * Math.PI) / 2],
    ];
    const rr = r / Math.cos(Math.PI / 8);
    for (const [cx, cz, a0] of corners) {
      for (let k = 0; k <= 2; k += 1) {
        const a = a0 + (k / 2) * (Math.PI / 2);
        poly.push(world(cx + Math.cos(a) * (k === 1 ? rr : r), cz + Math.sin(a) * (k === 1 ? rr : r)));
      }
    }
    return [poly];
  }
  // Tiled: the core cut into tiles, the outer edges pushed out by the rounding (square corners).
  const pieces: Polygon[] = [];
  for (let i = 0; i < nxCount; i += 1) {
    for (let k = 0; k < nzCount; k += 1) {
      let x0 = -box.halfX + (2 * box.halfX * i) / nxCount;
      let x1 = -box.halfX + (2 * box.halfX * (i + 1)) / nxCount;
      let z0 = -box.halfZ + (2 * box.halfZ * k) / nzCount;
      let z1 = -box.halfZ + (2 * box.halfZ * (k + 1)) / nzCount;
      if (i === 0) x0 -= r;
      if (i === nxCount - 1) x1 += r;
      if (k === 0) z0 -= r;
      if (k === nzCount - 1) z1 += r;
      pieces.push([world(x0, z0), world(x1, z0), world(x1, z1), world(x0, z1)]);
    }
  }
  return pieces;
}

/**
 * **How tall is a solid as drawn?** — downward rays against the real scene's
 * meshes, over a solid's own footprint, from just above anything a child could
 * stand on down to its base. The oracle `check:solids` holds every collider's
 * top against: a top must be the drawn top (Jim, 17 Oct 2026: "no Infinity
 * top on a thing that has a drawn top"), and this is what was drawn.
 *
 * Built on the investigation of 17 Oct 2026 (`/tmp/jump-investigation-…/
 * inventory.mts`): one stand-in mesh per instance, so a park-wide instanced
 * mesh (trees, bushes) is measured per tree; meshes bucketed on a 4 m grid;
 * people, light glows, decals and the like ignored by name, because a solid's
 * top is its own and not a child's hair or a lamp's halo above it.
 */
import { NOT_GROUND } from '../../src/world/measuredTop.ts';
import { Box3, type BufferAttribute, type InstancedMesh, Matrix4, Mesh, type Object3D, Raycaster, Triangle, Vector3, DoubleSide, type Material } from 'three';

/**
 * What is never part of a solid's own top: people, light, paint, plants that
 * bend, and the ball pit's balls (`balls-*`, each one a body of its own that
 * rolls, drawn wherever it has got to: lying against the pit's low rim, one
 * was read as the rim's own side, 0.99 m off its collider, seed 10).
 *
 * Of the fairy lights, only the light: the strings and the bulbs. It was every
 * `fairy-` name, and a name up the path counts, so the whole `fairy-lights`
 * group went — the solid poles and their knobs with it — and clause 2 found
 * her perched on a knob "with nothing drawn under her", touching the drawn
 * ball all the while (12 Dec 2026).
 */
export const DRAWN_IGNORE =
  /^(crowd|hair|bakedFace|kid|npc|player|food-|lamp-ground-glow|fairy-(?:string|bulb)|tree-light|ties|balls-|.*glow|.*halo|.*shadow|.*decal|flowers?|bloom|petal|grass|tuft|fireflies|label|bubble|.*outline)/i;

/**
 * **What counts as drawn — the one owner**, for {@link indexDrawnTops} and the
 * collider-fit instrument's triangle soup (`triangleSoup.mts`): `object` is a
 * mesh with positions to draw; it and every one of its parents are visible
 * (a space's own root in `shownRoots` excepted — it is hidden only because
 * she is not in it); neither its name nor any name on its path is in
 * {@link DRAWN_IGNORE}; and not every one of its materials is see-through.
 *
 * Its name path (`name<parent<grandparent<…`, four names deep, or its type
 * when nothing up it is named) if it is drawn, else `null`. Each caller keeps
 * its own rule on top: drawn tops drop ground-sized meshes as floors, the
 * soup drops the terrain.
 */
export function drawnMeshName(object: Object3D, shownRoots: ReadonlySet<Object3D>): string | null {
  const mesh = object as Mesh;
  if (!(mesh as { isMesh?: boolean }).isMesh) return null;
  // Drawn only if it and every one of its parents are: a hidden group's
  // children are hidden too (the suite's nap blanket, hidden as a group, read
  // as "0.49 m sunk" under her on its beds — PR #722's review). A space's
  // own root is the exception: it is hidden only because she is not in it.
  for (let at: Object3D | null = mesh; at; at = at.parent) if (!at.visible && !shownRoots.has(at)) return null;
  if (!mesh.geometry?.attributes['position']) return null;
  const path: string[] = [];
  for (let at: Object3D | null = mesh; at && path.length < 4; at = at.parent) if (at.name) path.push(at.name);
  // A person anywhere up its parents — a seated hotel guest's hem is under
  // a 'body' under a 'kid' — is soft, and never anybody's floor.
  if (DRAWN_IGNORE.test(mesh.name || '') || path.some((name) => DRAWN_IGNORE.test(name))) return null;
  const materials = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as (Material & { transparent?: boolean; opacity?: number })[];
  if (materials.every((m) => m.transparent && (m.opacity ?? 1) < 0.5)) return null;
  return path.join('<') || mesh.type;
}

/**
 * Kinds whose top is not their mesh's highest point by a ruling, each with
 * it, matched as a prefix of the solid's kind. Foliage is soft — leaves are
 * what she brushes through — so a solid under a plant stands to the solid and
 * she stands in the leaves. One list for every measure of drawn tops
 * (`check:solids` clause 2, `measure-collider-fit.mts`).
 */
export const SOFT_TOPPED: Readonly<Record<string, string>> = {
  'roof trough': 'the shrubs in it are foliage (planters ruling, 7 Aug 2026)',
  'mall planter': 'the shrubs in it are foliage (planters ruling, 7 Aug 2026)',
  bush: 'only its stem is solid, and the leaves over it are pushed through (Jim, 26 Dec 2026); check:soft-bushes owns it',
  'water fight hedge': 'its top is puffs of leaves (the planters ruling)',
  'hotel.hedge': "its top is bobbles of leaves — 'a hedge's top is foliage, not floor' — as the water fight's (the planters ruling)",
  tree: 'its top is the crown of leaves (the planters ruling)',
  'shop counter': "the stock on display is the shop's dressing: she stands on the counter's board among it",
  'palm at': 'its fronds are foliage',
  "bed '": "a planting bed's plants are foliage",
};

/** Is this solid's kind topped by foliage or dressing by a ruling ({@link SOFT_TOPPED})? */
export function softTopped(kind: string): boolean {
  return Object.keys(SOFT_TOPPED).some((prefix) => kind.startsWith(prefix));
}

interface Entry {
  readonly mesh: Mesh;
  readonly box: Box3;
  readonly name: string;
}

export interface DrawnTopIndex {
  /**
   * The highest drawn surface over `(x, z)` between `floor` and `floor + span`,
   * ignoring anything starting above `floor + startAbove`, and any mesh whose
   * own name `exclude` matches.
   */
  topAt(x: number, z: number, floor: number, span?: number, startAbove?: number, exclude?: RegExp): { y: number; name: string } | null;
  /**
   * **How far the nearest drawn surface is from the point `(x, y, z)`**, in metres, looking no further than `reach`
   * (`null` when none is that near): the distance to the nearest drawn triangle, any facing — a face, an edge, a corner.
   * For where a solid is touched by a body that is not on a top of it: a body against a crate's side, in a crenel,
   * resting on a corner has no 'top under her' to ask about, but the surface she touches is drawn there or it is not.
   */
  nearestSurface(x: number, y: number, z: number, reach: number, exclude?: RegExp): { distance: number; name: string } | null;
  /**
   * **The highest drawn point of every mesh whose name path `part` matches** (`null` when none does): what is drawn's own height — an enclosure's wall
   * top, said by what is drawn there and by nothing a collider says.
   */
  highestOf(part: RegExp): number | null;
  readonly meshes: number;
}

const CELL = 4;

/** A mesh whose triangles cover this much plan (metres squared, {@link planAreaCovered}) *and* whose box is this large is the ground, a plaza, a room's floor: not a top. */
const FLOOR_PLAN_AREA = 900;

/**
 * **How much plan a mesh's triangles cover**, in the world, the faces seen from above and from below both: what a floor has a lot of and a ring has
 * little of, however far across it reaches. (`indexDrawnTops` used to ask the mesh's bounding box instead, and so dropped the castle roof's parapet kerb — a 0.6 m ring round a
 * 43 × 32 m deck, 1353 m² of box over 100 m² of stone — as "ground", leaving every place she stood on it with *nothing drawn under her*: 66 of
 * clause 2's 120, 10 Dec 2026.)
 */
function planAreaCovered(mesh: Mesh): number {
  const position = mesh.geometry.getAttribute('position') as BufferAttribute;
  const index = mesh.geometry.getIndex();
  const count = index ? index.count : position.count;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const corner = (n: number, into: Vector3): Vector3 => into.fromBufferAttribute(position, index ? index.getX(n) : n).applyMatrix4(mesh.matrixWorld);
  let area = 0;
  for (let n = 0; n + 2 < count; n += 3) {
    corner(n, a);
    corner(n + 1, b);
    corner(n + 2, c);
    // flat-ok: the plan a triangle covers is half the y of its normal, whatever its slope
    const up = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
    area += Math.abs(up) / 2;
  }
  return area;
}

/**
 * `spaceRoots`: each building's whole inside, hidden while she is anywhere
 * else (`Building.interiorRoot`, `Hotel.hotelRoot`, `Library.roomRoot`,
 * `ReptileHouse.hallRoot`). A census measures every space from one world, so
 * these are taken as drawn — each space as it is drawn while she stands in it.
 * Anything else hidden, at any depth, is not drawn.
 */
export function indexDrawnTops(scene: Object3D, spaceRoots: readonly Object3D[] = []): DrawnTopIndex {
  scene.updateMatrixWorld(true);
  const shownRoots = new Set(spaceRoots);
  const entries: Entry[] = [];
  const local = new Matrix4();
  scene.traverse((object) => {
    const name = drawnMeshName(object, shownRoots);
    if (name === null) return;
    const mesh = object as Mesh;
    const geometry = mesh.geometry;
    const materials = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as (Material & { side: number })[];
    for (const material of materials) material.side = DoubleSide;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const instanced = (mesh as unknown as InstancedMesh).isInstancedMesh ? (mesh as unknown as InstancedMesh) : null;
    if (instanced) {
      for (let i = 0; i < instanced.count; i += 1) {
        instanced.getMatrixAt(i, local);
        const world = new Matrix4().multiplyMatrices(instanced.matrixWorld, local);
        const stand = new Mesh(geometry, instanced.material);
        stand.matrixAutoUpdate = false;
        stand.matrixWorld.copy(world);
        const box = geometry.boundingBox!.clone().applyMatrix4(world);
        if (!Number.isFinite(box.min.x)) continue;
        entries.push({ mesh: stand, box, name: `${name}[${i}]` });
      }
      return;
    }
    const box = geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
    const area = (box.max.x - box.min.x) * (box.max.z - box.min.z);
    // Ground-sized things (terrain, the plaza, a room's floor) are floors, not tops: by what they cover, not by the box round them.
    // A mesh its builder says is never the ground (`NOT_GROUND`: the boundary wall, a ring round the whole park) is a top however much it covers.
    if (!Number.isFinite(area) || (area > FLOOR_PLAN_AREA && !mesh.userData[NOT_GROUND] && planAreaCovered(mesh) > FLOOR_PLAN_AREA)) return;
    entries.push({ mesh, box, name });
  });
  const grid = new Map<string, Entry[]>();
  for (const entry of entries) {
    for (let i = Math.floor(entry.box.min.x / CELL); i <= Math.floor(entry.box.max.x / CELL); i += 1) {
      for (let j = Math.floor(entry.box.min.z / CELL); j <= Math.floor(entry.box.max.z / CELL); j += 1) {
        const key = `${i},${j}`;
        let cell = grid.get(key);
        if (!cell) grid.set(key, (cell = []));
        cell.push(entry);
      }
    }
  }
  const binned = new Map<Entry, TriangleBins | null>();
  /** `entry`'s triangles on a grid, built the first time it is asked; null for a mesh small enough to walk, or posed as it is drawn. */
  const binsOf = (entry: Entry): TriangleBins | null => {
    let bins = binned.get(entry);
    if (bins === undefined) {
      const { geometry } = entry.mesh;
      const count = geometry.getIndex()?.count ?? geometry.getAttribute('position').count;
      const posed = (entry.mesh as { isSkinnedMesh?: boolean }).isSkinnedMesh || geometry.morphAttributes['position'] !== undefined;
      binned.set(entry, (bins = posed || count < BINNED_FROM * 3 ? null : new TriangleBins(entry.mesh)));
    }
    return bins;
  };
  const ray = new Raycaster();
  const down = new Vector3(0, -1, 0); // flat-ok: a solid's top is asked per world column, so the oracle looks straight down that column
  const origin = new Vector3();
  return {
    meshes: entries.length,
    highestOf(part) {
      let top: number | null = null;
      for (const entry of entries) if (part.test(entry.name) && (top === null || entry.box.max.y > top)) top = entry.box.max.y; // flat-ok: asked of an upright wall's own mesh in a flat room (the reptile enclosures), whose box top is its top
      return top;
    },
    topAt(x, z, floor, span = 40, startAbove = Infinity, exclude) {
      const cell = grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
      if (!cell) return null;
      origin.set(x, floor + span, z);
      ray.set(origin, down); // flat-ok: down the column the collider's top is read in — see `down`
      ray.far = span - 0.02;
      let best: { y: number; name: string } | null = null;
      for (const entry of cell) {
        if (x < entry.box.min.x - 0.01 || x > entry.box.max.x + 0.01 || z < entry.box.min.z - 0.01 || z > entry.box.max.z + 0.01) continue;
        if (entry.box.max.y < floor + 0.02) continue; // flat-ok: a world-box cull before the exact ray, conservative in both directions
        if (entry.box.min.y > floor + startAbove) continue; // flat-ok: the same world-box cull
        if (exclude && exclude.test(entry.name.split('<')[0] ?? '')) continue;
        const bins = binsOf(entry);
        if (bins) {
          const y = bins.highestAt(x, z, floor + 0.02, floor + span); // flat-ok: up and down the one column asked
          if (y !== null && (!best || y > best.y)) best = { y, name: entry.name };
          continue;
        }
        for (const hit of ray.intersectObject(entry.mesh, false)) {
          if (hit.point.y > floor + 0.02 && (!best || hit.point.y > best.y)) best = { y: hit.point.y, name: entry.name };
        }
      }
      return best;
    },
    nearestSurface(x, y, z, reach, exclude) {
      const here = new Vector3(x, y, z);
      let best: { distance: number; name: string } | null = null;
      const seen = new Set<Entry>();
      const from = { i: Math.floor((x - reach) / CELL), j: Math.floor((z - reach) / CELL) };
      const to = { i: Math.floor((x + reach) / CELL), j: Math.floor((z + reach) / CELL) };
      for (let i = from.i; i <= to.i; i += 1) {
        for (let j = from.j; j <= to.j; j += 1) {
          for (const entry of grid.get(`${i},${j}`) ?? []) {
            if (seen.has(entry)) continue;
            seen.add(entry);
            if (exclude && exclude.test(entry.name.split('<')[0] ?? '')) continue;
            const b = entry.box;
            // flat-ok: a world-box cull before the exact triangle distances, conservative in every direction (the reach is added on all six sides)
            if (x < b.min.x - reach || x > b.max.x + reach || y < b.min.y - reach || y > b.max.y + reach || z < b.min.z - reach || z > b.max.z + reach) continue;
            const bins = binsOf(entry);
            if (bins) {
              const d = bins.nearest(here, reach);
              if (d !== null && (!best || d < best.distance)) best = { distance: d, name: entry.name };
              continue;
            }
            const geometry = entry.mesh.geometry;
            const position = geometry.getAttribute('position') as BufferAttribute;
            const index = geometry.getIndex();
            const count = index ? index.count : position.count;
            const matrix = entry.mesh.matrixWorld;
            const corner = (n: number, into: Vector3): Vector3 => into.fromBufferAttribute(position, index ? index.getX(n) : n).applyMatrix4(matrix);
            for (let n = 0; n + 2 < count; n += 3) {
              corner(n, _a);
              corner(n + 1, _b);
              corner(n + 2, _c);
              const d = _triangle.set(_a, _b, _c).closestPointToPoint(here, _near).distanceTo(here);
              if (d <= reach && (!best || d < best.distance)) best = { distance: d, name: entry.name };
            }
          }
        }
      }
      return best;
    },
  };
}

/** Meshes of this many triangles and more are asked through {@link TriangleBins}. */
const BINNED_FROM = 64;

/**
 * **One mesh's triangles, in the world, by the metre of plan they lie over**, so
 * a question about one spot reads the few triangles near it. The park's
 * scenery is merged into meshes of tens of thousands of triangles, and every
 * question used to walk all of them: `check:solids-park`'s clause 2 took over
 * nine minutes on CI (26 Dec 2026).
 */
class TriangleBins {
  /** Nine numbers a triangle: its corners in the world. */
  private readonly at: Float64Array;
  private readonly bins = new Map<string, number[]>();

  constructor(mesh: Mesh) {
    const position = mesh.geometry.getAttribute('position') as BufferAttribute;
    const index = mesh.geometry.getIndex();
    const { start, count: drawn } = mesh.geometry.drawRange;
    const end = Math.min(index ? index.count : position.count, start + drawn);
    this.at = new Float64Array(Math.max(0, Math.floor((end - start) / 3)) * 9);
    const p = new Vector3();
    for (let t = 0; t < this.at.length / 9; t += 1) {
      for (let k = 0; k < 3; k += 1) {
        const n = start + t * 3 + k;
        p.fromBufferAttribute(position, index ? index.getX(n) : n).applyMatrix4(mesh.matrixWorld).toArray(this.at, t * 9 + k * 3);
      }
      const [ax, , az, bx, , bz, cx, , cz] = this.at.subarray(t * 9, t * 9 + 9) as unknown as [number, number, number, number, number, number, number, number, number];
      for (let i = Math.floor(Math.min(ax, bx, cx)); i <= Math.floor(Math.max(ax, bx, cx)); i += 1) {
        for (let j = Math.floor(Math.min(az, bz, cz)); j <= Math.floor(Math.max(az, bz, cz)); j += 1) {
          const key = `${i},${j}`;
          const bin = this.bins.get(key);
          if (bin) bin.push(t);
          else this.bins.set(key, [t]);
        }
      }
    }
  }

  /** The highest of its surfaces in the column at `(x, z)`, either facing, over `low` and no higher than `high`. */
  highestAt(x: number, z: number, low: number, high: number): number | null {
    let best: number | null = null;
    const { at } = this;
    for (const t of this.bins.get(`${Math.floor(x)},${Math.floor(z)}`) ?? []) {
      const o = t * 9;
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = [at[o]!, at[o + 1]!, at[o + 2]!, at[o + 3]!, at[o + 4]!, at[o + 5]!, at[o + 6]!, at[o + 7]!, at[o + 8]!];
      const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      if (area === 0) continue;
      const v = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / area;
      const w = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / area;
      if (v < 0 || w < 0 || v + w > 1) continue;
      const y = ay + v * (by - ay) + w * (cy - ay);
      if (y > low && y <= high && (best === null || y > best)) best = y; // flat-ok: all in the one column asked
    }
    return best;
  }

  /** How far the nearest of its triangles is from `here`, no further than `reach`. */
  nearest(here: Vector3, reach: number): number | null {
    let best: number | null = null;
    for (let i = Math.floor(here.x - reach); i <= Math.floor(here.x + reach); i += 1) {
      for (let j = Math.floor(here.z - reach); j <= Math.floor(here.z + reach); j += 1) {
        for (const t of this.bins.get(`${i},${j}`) ?? []) {
          _triangle.set(_a.fromArray(this.at, t * 9), _b.fromArray(this.at, t * 9 + 3), _c.fromArray(this.at, t * 9 + 6));
          const d = _triangle.closestPointToPoint(here, _near).distanceTo(here);
          if (d <= reach && (best === null || d < best)) best = d;
        }
      }
    }
    return best;
  }
}

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _near = new Vector3();
const _triangle = new Triangle();

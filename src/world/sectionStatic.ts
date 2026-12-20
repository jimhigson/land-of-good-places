import { BufferAttribute, BufferGeometry, Box3, Mesh, NormalBlending, Object3D, Sphere, Vector3, type Camera, type Light, type Material, type Scene, type WebGLRenderer } from 'three';
import { isLeftLive } from './staticFreeze';
import { BATCHED_AWAY_LAYER, isStaticBatch } from './staticBatch';

/**
 * **A big static mesh is drawn a piece of ground at a time** — the one owner
 * of cutting a mesh that spans the park into sections three.js can cull one by
 * one (Jim, 19 December 2026: *"the park wall will almost always be mostly
 * hidden behind earth curve, so long as it is rendered in sections"*, and
 * *"anything else that is mostly low but covers a large area"*).
 *
 * three.js culls an object by one sphere. A path network, a ride's rails round
 * the whole park or the boundary wall is one mesh with a sphere the size of the
 * park, so all of it is drawn whenever any of it is on screen — the far side
 * of the ring behind the camera, and the stretch past the planet's horizon
 * (`horizonCull.ts`) alike. Cut into squares of ground, each piece has a
 * sphere of its own and the frustum and the horizon skip the pieces she cannot
 * see.
 *
 * ## How a section is made, and why the picture is the same
 *
 * A section is a new `Mesh` beside its source — same parent, same local
 * transform, **the same material object** — over a geometry that shares every
 * one of the source's vertex attributes (one buffer on the GPU, not a copy)
 * with an index of just the triangles whose middle falls in its square, in
 * their original order. No vertex is moved or re-rounded, so no seam the source
 * shares with a neighbour can start fighting (the reason the stone walls stay
 * out of `staticBatch.ts`). Its bound is computed from its own triangles and
 * set on the geometry, so three never recomputes it from the shared buffer.
 *
 * The source stays where it was in the graph, moved onto
 * {@link BATCHED_AWAY_LAYER}, which no camera draws (the main pass and the
 * shadow pass both test it), so anything that holds it — a collider built from
 * it, an invariant looking it up by name, a `Box3` round its parent — finds it
 * exactly as before. **Colliders are untouched**: they were made from the
 * source when the park was built, and are not made from meshes again.
 *
 * ## Which meshes
 *
 * {@link sectionable} says, and it is the same rule for every mesh rather than
 * a list of names: a mesh that **never changes** (no `userData` handle on it,
 * the `staticFreeze.ts` rule — a handle on a node above it does not matter,
 * since the sections hang from the same parent — and not a static batch,
 * which `staticBatch.ts` already tiles), that is **ordinary to three**
 * (one opaque material, culled, on layer 0, no render hooks), not inside
 * something a child can select (the outline walks it), whose sphere is at least
 * {@link SECTION_MIN_RADIUS_M} across, **whose sections would each carry at
 * least {@link SECTION_MIN_TRIANGLES} triangles** — a section is a draw call
 * when it is on screen, and one carrying too few costs more to submit than it
 * saves; that keeps the boundary wall whole — and **that fills no more than
 * {@link SECTION_MAX_FILL} of the squares under its footprint**: a ring or a
 * line round the park, mostly off any one view, not a floor under her, mostly
 * on it; that keeps the ground whole. {@link SectionCount.kept} lists what the
 * rule kept, with its numbers.
 *
 * Sections cast no shadow: the shadow pass draws the whole sources, as main
 * does ({@link StaticSections.install}).
 *
 * ## If something changes a source anyway
 *
 * A source somebody later hides, moves, re-materials or re-shapes is handed
 * back: {@link StaticSections.keepHonest}, every frame, compares each source
 * with what it was cut from and, on any difference, puts it back on layer 0
 * and drops its sections, for good. A stale section is the failure mode; the
 * guard makes the worst case "this mesh is drawn whole again", never "this
 * mesh is drawn where it used to be".
 *
 * Render-only: Game calls it once the park is built, so no park's node graph,
 * procgen or check sees a section.
 */

/**
 * A square of ground a section covers, metres. Measured on four views (three
 * ordinary-camera spots and a low one), seed 5, against the whole meshes:
 * 32 m added 318 draws and saved 631 k triangles in all; **48 m added 243 and
 * saved 546 k**; 64 m added 245 and saved 454 k — no fewer draws than 48 for a
 * sixth less saved.
 */
export const SECTION_SIZE_M = 48;

/** The section size, or `?sectionM=` — for a harness measuring one size against another. */
export function sectionSizeRequested(search: string = typeof location === 'undefined' ? '' : location.search): number {
  const asked = Number(new URLSearchParams(search).get('sectionM'));
  return Number.isFinite(asked) && asked >= 8 ? asked : SECTION_SIZE_M;
}
/** Meshes with a smaller sphere are culled well enough whole. */
export const SECTION_MIN_RADIUS_M = 24;
/**
 * Fewest triangles a section must carry on average for a mesh to be cut: a
 * section on screen is one more draw than the whole mesh was, and one carrying
 * a few hundred triangles costs about what it saves. The boundary wall (1,660
 * triangles all round the park, 128 a section) stays whole by this.
 */
export const SECTION_MIN_TRIANGLES = 400;

/**
 * Most of the squares under a mesh's footprint it may fill and still be cut.
 * **What the cut buys is a mesh mostly off the screen**, and that is a matter
 * of shape: a ring or a line round the park (the Rail Race's rails, the
 * Skyride's cables) crosses a few of the squares the ordinary camera sees and
 * sends the rest away, while a filled area under her (the ground) is mostly on
 * it. Measured on seed 5 from the ordinary camera (1280×800, M4 Pro): cutting
 * the ground (573 triangles a section, 0.9 of its footprint filled) added
 * 13–23 draws to save 12–24 k triangles, break-even; cutting the rails and the
 * cables added 16–36 draws to save 125–140 k, with their shadows cut too. If a
 * new mesh is cut or kept by this line, measure it, do not trust it.
 */
export const SECTION_MAX_FILL = 0.7;

/** {@link SECTION_MIN_TRIANGLES}, or `?sectionMinTris=` — for a harness measuring what a cut costs below the line. */
function minTrianglesRequested(search: string = typeof location === 'undefined' ? '' : location.search): number {
  const asked = new URLSearchParams(search).get('sectionMinTris');
  return asked !== null && asked !== '' && Number.isFinite(Number(asked)) ? Number(asked) : SECTION_MIN_TRIANGLES;
}

/** One source and the sections cut from it. */
interface SectionRecord {
  readonly source: Mesh;
  readonly sections: Mesh[];
  readonly material: Mesh['material'];
  readonly geometry: BufferGeometry;
  readonly positionVersion: number;
  readonly local: number[];
  readonly parent: Object3D;
  readonly visible: boolean;
  /** False once handed back for good. */
  live: boolean;
  /** Whether its sections are drawn now ({@link StaticSections.setDrawn}). */
  drawnNow: boolean;
}

export interface SectionCount {
  /** Sources cut. */
  meshes: number;
  /** Sections drawn in their place. */
  sections: number;
  /** Triangles moved into sections. */
  triangles: number;
  /** Each cut, for the report: source name, its triangles, how many sections, how much of its footprint it fills. */
  readonly cuts: { name: string; triangles: number; sections: number; fill: number }[];
  /** Big enough to cut, and kept whole by the rule: why, in numbers. */
  readonly kept: { name: string; triangles: number; perSection: number; fill: number }[];
}

const defaultHooks = Object3D.prototype;

/** Why `mesh` is drawn whole, or `null` if it may be cut — the render half of the rule; the static half is asked by the walk. */
export function sectionable(mesh: Mesh): string | null {
  const kind = mesh as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean };
  if (kind.isInstancedMesh || kind.isSkinnedMesh || kind.isBatchedMesh) return 'instanced or skinned';
  if (isStaticBatch(mesh)) return 'a static batch';
  const material = mesh.material;
  if (Array.isArray(material)) return 'several materials';
  const m = material as Material;
  if (!m.visible || m.transparent || !m.depthTest || !m.depthWrite || m.blending !== NormalBlending) return 'not plain opaque';
  if (!mesh.frustumCulled || mesh.layers.mask !== 1) return 'culling or layers';
  if (
    mesh.onBeforeRender !== defaultHooks.onBeforeRender ||
    mesh.onAfterRender !== defaultHooks.onAfterRender ||
    mesh.onBeforeShadow !== defaultHooks.onBeforeShadow ||
    mesh.onAfterShadow !== defaultHooks.onAfterShadow ||
    mesh.customDepthMaterial ||
    mesh.customDistanceMaterial
  ) {
    return 'render hooks';
  }
  const geometry = mesh.geometry;
  if (Object.keys(geometry.morphAttributes).length > 0) return 'morph targets';
  const position = geometry.getAttribute('position') as BufferAttribute | undefined;
  if (!position || !(position.array instanceof Float32Array) || position.itemSize !== 3) return 'positions';
  const count = geometry.index ? geometry.index.count : position.count;
  if (geometry.drawRange.start !== 0 || geometry.drawRange.count < count) return 'draw range';
  for (const name of Object.keys(geometry.attributes)) {
    const attribute = geometry.attributes[name] as BufferAttribute & { isInterleavedBufferAttribute?: boolean };
    if (attribute.isInterleavedBufferAttribute) return 'interleaved';
  }
  return null;
}

const corner = new Vector3();
const worldSphere = new Sphere();

/** The park's big static meshes, cut into sections. One per game. */
export class StaticSections {
  private readonly records: SectionRecord[] = [];
  readonly count: SectionCount = { meshes: 0, sections: 0, triangles: 0, cuts: [], kept: [] };

  /**
   * Cuts every mesh under `roots` that {@link sectionable} and the static rule
   * allow. `measuredWhole` are the things a child can select: nothing inside one
   * is cut.
   */
  cut(
    roots: readonly Object3D[],
    measuredWhole: ReadonlySet<Object3D>,
    size = sectionSizeRequested(),
    minTriangles = minTrianglesRequested(),
  ): SectionCount {
    for (const root of roots) {
      root.updateWorldMatrix(true, true);
      const found: Mesh[] = [];
      // Only the mesh itself has to be still. Its sections hang beside it from
      // the same parent, so whatever drives a node above it — a ride's ring
      // shown and hidden, a prop root moved — carries them exactly as it
      // carries the source.
      const visit = (node: Object3D): void => {
        if (measuredWhole.has(node)) return;
        if ((node as Mesh).isMesh && !isLeftLive(node)) found.push(node as Mesh);
        for (const child of node.children) visit(child);
      };
      visit(root);
      for (const mesh of found) this.cutOne(mesh, size, minTriangles);
    }
    return this.count;
  }

  private cutOne(source: Mesh, size: number, minTriangles: number): void {
    if (sectionable(source) !== null || !source.parent) return;
    const geometry = source.geometry;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const bound = geometry.boundingSphere;
    if (!bound) return;
    worldSphere.copy(bound).applyMatrix4(source.matrixWorld);
    if (worldSphere.radius < SECTION_MIN_RADIUS_M) return;

    const position = geometry.getAttribute('position') as BufferAttribute;
    const index = geometry.index;
    const triangles = (index ? index.count : position.count) / 3;
    const e = source.matrixWorld.elements;
    const buckets = new Map<string, number[]>();
    const p = position.array as Float32Array;
    for (let t = 0; t < triangles; t += 1) {
      const a = index ? index.getX(t * 3) : t * 3;
      const b = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const c = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      const x = (p[a * 3]! + p[b * 3]! + p[c * 3]!) / 3;
      const y = (p[a * 3 + 1]! + p[b * 3 + 1]! + p[c * 3 + 1]!) / 3;
      const z = (p[a * 3 + 2]! + p[b * 3 + 2]! + p[c * 3 + 2]!) / 3;
      const wx = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
      const wz = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
      const key = `${Math.floor(wx / size)},${Math.floor(wz / size)}`;
      let list = buckets.get(key);
      if (!list) buckets.set(key, (list = []));
      list.push(a, b, c);
    }
    if (buckets.size < 2) return;
    // How much of its footprint, in squares, the mesh fills.
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const key of buckets.keys()) {
      const comma = key.indexOf(',');
      const bx = Number(key.slice(0, comma));
      const bz = Number(key.slice(comma + 1));
      minX = Math.min(minX, bx); maxX = Math.max(maxX, bx);
      minZ = Math.min(minZ, bz); maxZ = Math.max(maxZ, bz);
    }
    const fill = buckets.size / ((maxX - minX + 1) * (maxZ - minZ + 1));
    const perSection = triangles / buckets.size;
    if (perSection < minTriangles || fill > SECTION_MAX_FILL) {
      this.count.kept.push({ name: pathOf(source), triangles, perSection: Math.round(perSection), fill: Math.round(fill * 100) / 100 });
      return;
    }

    const sections: Mesh[] = [];
    const wide = position.count > 65535;
    const box = new Box3();
    for (const [key, list] of buckets) {
      const part = new BufferGeometry();
      for (const name of Object.keys(geometry.attributes)) part.setAttribute(name, geometry.attributes[name]!);
      part.setIndex(new BufferAttribute(wide ? Uint32Array.from(list) : Uint16Array.from(list), 1));
      // The bound of this section's own triangles: three would otherwise take
      // it from the whole shared position buffer.
      box.makeEmpty();
      for (let i = 0; i < list.length; i += 1) box.expandByPoint(corner.fromBufferAttribute(position, list[i]!));
      part.boundingBox = box.clone();
      const centre = box.getCenter(new Vector3());
      let reach = 0;
      for (let i = 0; i < list.length; i += 1) reach = Math.max(reach, centre.distanceToSquared(corner.fromBufferAttribute(position, list[i]!)));
      part.boundingSphere = new Sphere(centre, Math.sqrt(reach));
      const section = new Mesh(part, source.material);
      section.name = `${source.name}#${key}`;
      section.position.copy(source.position);
      section.quaternion.copy(source.quaternion);
      section.scale.copy(source.scale);
      section.matrix.copy(source.matrix);
      section.matrixWorld.copy(source.matrixWorld);
      section.matrixAutoUpdate = source.matrixAutoUpdate;
      section.matrixWorldAutoUpdate = source.matrixWorldAutoUpdate;
      // The shadow is cast by the whole source, as on main ({@link StaticSections.install}).
      section.castShadow = false;
      section.receiveShadow = source.receiveShadow;
      section.renderOrder = source.renderOrder;
      section.visible = source.visible;
      sections.push(section);
    }
    const parent = source.parent;
    for (const section of sections) parent.add(section);
    source.layers.set(BATCHED_AWAY_LAYER);
    this.records.push({
      source,
      sections,
      material: source.material,
      geometry,
      positionVersion: position.version,
      local: [...source.position.toArray(), ...source.quaternion.toArray(), ...source.scale.toArray()],
      parent,
      visible: source.visible,
      live: true,
      drawnNow: true,
    });
    this.count.meshes += 1;
    this.count.sections += sections.length;
    this.count.triangles += triangles;
    this.count.cuts.push({ name: pathOf(source), triangles, sections: sections.length, fill: Math.round(fill * 100) / 100 });
  }

  /**
   * **The shadow pass draws the whole sources, not the sections**, so every
   * shadow map is drawn exactly as on main. A section is a draw in each pass it
   * is in, and the sun's shadow frustum takes in most of the park, so sections
   * casting would multiply the shadow pass's draws for little culling. So the
   * sections cast nothing, and for the length of `renderer`'s shadow pass each
   * casting source is put back on layer 0 (three's shadow pass tests layers
   * against the view camera's, as the main pass does) — after the main pass has
   * already been listed, so it never draws them.
   */
  install(renderer: WebGLRenderer): void {
    const shadowMap = renderer.shadowMap;
    const next = shadowMap.render.bind(shadowMap) as (lights: Light[], scene: Scene, camera: Camera) => void;
    shadowMap.render = (lights: Light[], scene: Scene, camera: Camera): void => {
      const lent: Mesh[] = [];
      for (const record of this.records) {
        if (!record.live || !record.drawnNow || !record.source.castShadow) continue;
        record.source.layers.set(0);
        lent.push(record.source);
      }
      try {
        next(lights, scene, camera);
      } finally {
        for (const source of lent) source.layers.set(BATCHED_AWAY_LAYER);
      }
    };
  }

  /**
   * Hands back, for good, every source somebody has changed since it was cut —
   * see the file doc. Call once a frame, before the draw.
   */
  keepHonest(): void {
    for (const record of this.records) {
      if (!record.live) continue;
      const source = record.source;
      if (
        source.parent !== record.parent ||
        source.visible !== record.visible ||
        source.material !== record.material ||
        source.geometry !== record.geometry ||
        (source.geometry.getAttribute('position') as BufferAttribute).version !== record.positionVersion ||
        source.layers.mask !== (record.drawnNow ? 1 << BATCHED_AWAY_LAYER : 1) ||
        !sameLocal(source, record.local)
      ) {
        record.live = false;
        this.show(record, false);
      }
    }
  }

  /**
   * Sections drawn (`true`, the default) or their sources — for a harness
   * drawing one frame both ways. `only` narrows it to the sources whose path
   * (as in {@link SectionCount.cuts}) it accepts; the rest are left as they are.
   */
  setDrawn(drawn: boolean, only?: (path: string) => boolean): void {
    for (const record of this.records) {
      if (!record.live || (only && !only(pathOf(record.source)))) continue;
      record.drawnNow = drawn;
      this.show(record, drawn);
    }
  }

  private show(record: SectionRecord, sections: boolean): void {
    if (sections) record.source.layers.set(BATCHED_AWAY_LAYER);
    else record.source.layers.set(0);
    for (const section of record.sections) section.visible = sections && record.visible;
  }
}

function sameLocal(source: Object3D, local: readonly number[]): boolean {
  const p = source.position;
  const q = source.quaternion;
  const s = source.scale;
  return (
    p.x === local[0] && p.y === local[1] && p.z === local[2] &&
    q.x === local[3] && q.y === local[4] && q.z === local[5] && q.w === local[6] &&
    s.x === local[7] && s.y === local[8] && s.z === local[9]
  );
}

function pathOf(node: Object3D): string {
  const parts: string[] = [];
  for (let at: Object3D | null = node; at && parts.length < 4; at = at.parent) parts.push(at.name || at.type);
  return parts.reverse().join('/');
}

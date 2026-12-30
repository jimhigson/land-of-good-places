import { packShirt } from '../../art/models/shirts';
import { shutIn } from '../../core/shutIn';
import {
  Box3,
  Color,
  type DirectionalLight,
  Frustum,
  type BufferGeometry,
  type Camera,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  type OrthographicCamera,
  Sphere,
  Vector3,
  type Material,
} from 'three';
import {
  LOD_FULL,
  LOD_FAR,
  LOD_FAR_TOLERANCE_M,
  LOD_LOW,
  LOD_LOW_TOLERANCE_M,
  getLodMode,
  lowDetailGeometry,
  nextLodLevelWithFar,
  projectedShare,
  triangleCount,
} from '../../core/instancedLod';
import { GAP_TRIANGLES, LEVEL_SLACK, levelShape, NOT_IN_SHADOW_MAP, pictureShare, REFERENCE_HEIGHT_PX } from '../../core/detail';
import { COPIES_TOO_SMALL_FOR_INK } from '../../core/inkLook';
import { tooSmall } from '../../core/tooSmall';
import { HorizonEye } from '../../world/horizon';

/**
 * Many copies of one authored model, for a handful of draw calls.
 *
 * The park's children are all `createKid()` — the same model the player wears —
 * but a kid is about twenty-five little meshes, and twelve of them drawn the
 * ordinary way would be three hundred draw calls on their own. That is the
 * entire frame budget spent on background characters.
 *
 * So the crowd is built **by reading a prototype**, not by re-authoring one:
 *
 * 1. Build one throwaway kid. Never add it to the scene.
 * 2. Walk it. Every mesh becomes one `InstancedMesh` holding that part for
 *    every member of the crowd — one draw call per *part*, not per *child*.
 * 3. Every member gets a **skeleton**: a mirror of the prototype's hierarchy
 *    made of empty `Object3D`s, with a proxy standing in for each mesh. Animate
 *    the skeleton exactly as you would animate the real model.
 * 4. Each frame, `commit()` copies each proxy's world matrix into its part's
 *    instance slot.
 *
 * The payoff is that the crowd inherits whatever the model file produces. Retune
 * the kid's proportions, move a bunch of hair, add a pocket — the crowd picks it
 * up on the next reload with no changes here, because nothing in this file knows
 * what a kid *is*.
 *
 * Two costs are worth knowing about:
 *
 * - **Per-instance colour replaces per-part material.** Every part is drawn with
 *   one shared material, tinted per instance via `instanceColor`. That is what
 *   makes the whole crowd share materials; it also means a member's colours are
 *   set once at spawn, not swapped per frame.
 * - **A part's instances are packed, and its bounds are live.** `commit` only
 *   records what a member shows; `flush` then writes, for every part variant,
 *   just the members actually wearing it into slots `0..count-1`, and sets that
 *   mesh's bounding sphere to the union of exactly those instances. So a mesh
 *   draws no zero-scaled stand-ins for children wearing a different face or
 *   hair, and three.js's ordinary frustum culling — main pass and shadow pass
 *   alike — skips a part whose children are all off screen, or a whole crowd
 *   in a space she is not in (step 4 of docs/perf/FRAME-DROPS-2026-11.md).
 *
 *   Culling used to be off here, and rightly: three.js computes an
 *   `InstancedMesh`'s sphere once, from where its instances *were*, and these
 *   walk about — a stale sphere makes children blink out at the screen edge.
 *   The sphere is now rebuilt in the same `flush` that uploads the matrices it
 *   bounds, so it can never be a frame behind them. `check:crowd-cull` holds
 *   both halves of that: nobody on screen culled, nobody off screen drawn.
 *
 *   Then, immediately before a draw, `cullCrowdsFor` trims every part that
 *   casts no shadow to the children whose own sphere touches that camera's
 *   frustum — per child, so a child half over the edge is drawn whole. The
 *   shadow-casting parts keep everybody (see {@link InstancedCrowd.cullTo}).
 *
 *   The cost of packing is that **slot ≠ member**: an instance id from a
 *   raycast or `getMatrixAt` does not name a child. Nothing asks today; ask the
 *   crowd, not the buffer, if something ever needs to.
 * - **Every part is drawn at one of two levels of detail, chosen per child per
 *   draw** (step 16 of the same plan). Beside each part variant's mesh sits a
 *   second one over `lowDetailGeometry` of the same prototype geometry —
 *   derived at load within `LOD_LOW_TOLERANCE_M` of the authored surface, so
 *   there is still only the one model. `cullTo` asks how tall each child is
 *   drawn through the camera it is given, as a share of the picture, and puts
 *   her in exactly one of the two for the main pass; under the ordinary camera
 *   that is always the far one. The choice has hysteresis
 *   (`core/instancedLod.ts` owns the thresholds and the evidence for them).
 *   A crowd nobody ever calls `cullTo` on (a preview, a mini-game) stays at
 *   full detail in its main pass, as before.
 * - **The shadow pass draws every child from the far level, always.** A part
 *   that casts carries, after the children its far mesh draws in the main
 *   pass, every other child wearing it — the ones drawn at full detail, and
 *   the ones off screen who still throw a shadow onto it — and the far mesh's
 *   `onBeforeShadow` widens its draw to all of them, `onAfterShadow` narrows it
 *   back. The full-detail mesh never casts. So the main pass draws each child
 *   once, at one level, and only if she is on screen; every shadow light draws
 *   every child once, from the far level. (`?crowdLod=off` casts from full
 *   detail instead, so it is the engine as it was.)
 */

/** One part of the prototype, and the instanced mesh (or meshes) that draw it. */
interface CrowdPart {
  readonly source: Mesh;
  /**
   * One instanced mesh per material variant. A member shows exactly one of
   * them; the rest get a zero matrix for that member. This is how the same
   * face patch is drawn neutral for most children and happy for the one
   * currently waving, without a per-child material.
   */
  readonly variants: readonly InstancedMesh[];
  /**
   * The far level of each variant, same order: the same material over
   * `lowDetailGeometry` of the same source. `null` where the part is too small
   * to have one, and then `variants[v]` draws every child at both levels.
   */
  readonly low: readonly (InstancedMesh | null)[];
  /**
   * The farthest level of each variant (`LOD_FAR`), same order: a child a few
   * pixels tall. `null` where it would save nothing over `low`, which then
   * draws her. It never casts.
   */
  readonly far: readonly (InstancedMesh | null)[];
  /** How far the far level may stand from the model, metres (`CrowdOptions.farToleranceFor`). */
  readonly farTolerance: number;
  /** Whether this part throws a shadow (`CrowdOptions.castShadowFor`). */
  readonly casts: boolean;
}

/**
 * What one instanced mesh holds this draw. Slots `0..main-1` are the children
 * the main pass draws; a mesh a part casts from carries the rest of the part's
 * children after them, to `shadow`, for the shadow pass alone.
 */
interface MeshDraw {
  readonly mesh: InstancedMesh;
  /** Which member each slot held at the last pack. */
  readonly slots: Int32Array;
  /** Box round every child written this pack: min x, y, z, max x, y, z. */
  readonly box: Float32Array;
  /** Instances the main pass draws. */
  main: number;
  /** Instances the shadow pass draws (≥ `main`). */
  shadow: number;
  /** Slots written so far in this pack. */
  written: number;
  recoloured: boolean;
}

/** A member's animatable copy of the prototype. Pose it, then `commit`. */
export interface CrowdMember {
  readonly index: number;
  /** Root of the skeleton. Position and rotate this like any other model root. */
  readonly root: Object3D;
  /** Empty stand-ins for the prototype's meshes, in part order. */
  readonly proxies: readonly Object3D[];
  /** Which material variant each part currently uses. */
  readonly variant: Uint8Array;
  /** Per-part visibility. A hidden part is drawn with a zero matrix. */
  readonly shown: Uint8Array;
}

export interface CrowdOptions {
  /**
   * Chooses the material(s) for a prototype mesh. Return more than one to make
   * that part switchable per member (see {@link CrowdMember.variant}).
   * Returning an empty array drops the part from the crowd entirely.
   */
  materialsFor(source: Mesh): readonly Material[];
  /**
   * Whether this part casts a shadow. Defaults to nothing casting.
   *
   * Shadow casting is not free — `renderer.info.render.calls` counts the shadow
   * pass, so every caster is drawn twice. A crowd wants this on for the two or
   * three parts that carry the silhouette and off for the rest: a child's
   * shadow is a head and a body, and nobody has ever looked at the ground for
   * their hair bobbles.
   */
  castShadowFor?(source: Mesh): boolean;
  receiveShadow?: boolean;
  /** How far a part's far level may stand from the model, metres. `LOD_LOW_TOLERANCE_M` unless this crowd can stand coarser. */
  farToleranceFor?(source: Mesh): number;
}

const ZERO_MATRIX = new Matrix4().makeScale(0, 0, 0);
const scratchColour = new Color();
const scratchMatrix = new Matrix4();
const cullSphere = new Sphere();
const cullFrustum = new Frustum();
const cullMatrix = new Matrix4();
/**
 * What {@link InstancedCrowd.cullTo} needs to size a child on screen: see
 * `projectedShare` in `core/instancedLod.ts`.
 */
export interface CrowdLodView {
  /** `projection × view` of the camera about to draw. */
  readonly viewProjection: Matrix4;
  /** `projection.elements[5]` of that camera, times `pictureShare` (`core/detail.ts`). */
  lensScale: number;
}
/** The one view {@link cullCrowdsFor} fills in per draw; shares {@link cullMatrix}. */
const lodView: CrowdLodView = { viewProjection: cullMatrix, lensScale: 0 };
/** The camera's side of the horizon test (`world/horizon.ts`), set once a draw. */
const cullEye = new HorizonEye();
const cullEyePosition = new Vector3();
/** Every crowd not yet disposed — what {@link cullCrowdsFor} walks. */
const LIVE_CROWDS = new Set<InstancedCrowd>();
/**
 * Metres added to every sphere the crowd is culled by (a part's packed bounds,
 * a child's own sphere, a part tested on its own). The spheres are exact for
 * the geometry as committed; this is slack against float32 rounding in the
 * instance buffer and nothing else — no crowd material displaces vertices — so
 * it is a hand's breadth, where it cannot make culling meaningless.
 * `check:crowd-cull` reads it rather than keeping a number of its own.
 */
export const CROWD_BOUNDS_MARGIN = 0.1;

export class InstancedCrowd {
  readonly group = new Group();
  /** How many meshes the prototype contributed. Also the draw-call count. */
  readonly partCount: number;

  private readonly parts: readonly CrowdPart[];
  private readonly sources: readonly Mesh[];
  private readonly prototype: Object3D;
  private readonly capacity: number;
  private readonly members: CrowdMember[] = [];
  private dirty = true;
  /**
   * What each member showed at its last `commit`, per part: the variant drawn,
   * or -1 for none. Indexed `member * parts + part`. Kept apart from
   * {@link CrowdMember.variant}/`shown`, which callers may change between
   * commits; the buffer only ever reflects what was committed.
   */
  private readonly committedChoice: Int16Array;
  /** Each member's committed part matrices, 16 floats per `member * parts + part`. */
  private readonly committedMatrix: Float32Array;
  /** Each member's colour per part, 3 floats per `member * parts + part`. */
  private readonly colour: Float32Array;
  /** What each instanced mesh holds this draw — see {@link MeshDraw}. */
  private readonly draws = new Map<InstancedMesh, MeshDraw>();
  /** Scratch for {@link pack}: the members a cast-from mesh carries for the shadow pass only. */
  private readonly shadowOnly: Int32Array;
  /** A colour changed since the last flush, so every packed colour is rewritten. */
  private coloursDirty = true;
  /**
   * Each member's committed box in the crowd's frame — min x, y, z, max x, y,
   * z — enclosing every part she shows (min x is `Infinity` if she shows
   * nothing). Built in `commit` from each part's {@link partReach}.
   */
  private readonly memberBox: Float32Array;
  /**
   * How far each part's geometry reaches from its own origin: its bounding
   * sphere's centre distance plus radius, in the part's frame.
   */
  private readonly partReach: Float32Array;
  /** Scratch for {@link cullTo}: whether each member is kept for this draw. */
  private readonly keep: Uint8Array;
  /**
   * Each member's level of detail (`LOD_FULL` / `LOD_LOW` / `LOD_FAR`), as the last
   * {@link cullTo} with a view left it — kept between draws because the choice
   * has hysteresis. Full until a camera says otherwise.
   */
  private readonly level: Uint8Array;
  /** Whether each member is too small on the screen to draw (`core/tooSmall.ts`), as {@link cullTo} last found. */
  private readonly small: Uint8Array;
  /** Whether each stands beside the sun's map, as {@link cullTo} last found: she throws no shadow into it. */
  private readonly unshadowed: Uint8Array;
  /** Half the prototype's longest side, metres: how big a child is, before her own scale. */
  private readonly size: number;

  constructor(prototype: Object3D, capacity: number, options: CrowdOptions) {
    this.capacity = capacity;
    this.prototype = prototype;
    this.group.name = 'crowd';

    const sources = collectParts(prototype);
    this.sources = sources;

    // A part's far level is bounded in metres of world, and its geometry is
    // drawn scaled by however the prototype holds it.
    prototype.updateWorldMatrix(true, true);
    const toPrototype = new Matrix4().copy(prototype.matrixWorld).invert();
    const parts: CrowdPart[] = [];
    for (const source of sources) {
      const materials = options.materialsFor(source);
      const casts = options.castShadowFor?.(source) ?? false;
      const scale = scratchMatrix.multiplyMatrices(toPrototype, source.matrixWorld).getMaxScaleOnAxis();
      // Only a part whose material reads its UVs needs its UV seams kept.
      const textured = materials.some((material) => (material as Material & { map?: unknown }).map != null);
      // A part with a cheaper level of its own (the head, `core/detail.ts`) starts from that.
      const own = levelShape(source.geometry, 1);
      const farTolerance = options.farToleranceFor?.(source) ?? LOD_LOW_TOLERANCE_M;
      const lowGeometry = scale > 0 ? lowDetailGeometry(own, farTolerance / scale, textured) : own;
      const build = (material: Material, geometry: BufferGeometry, suffix: string): InstancedMesh => {
        const mesh = new InstancedMesh(geometry, material, capacity);
        mesh.name = `crowd:${source.name || source.geometry.type}${suffix}`;
        // `pack` says which of a part's meshes casts, every draw.
        mesh.castShadow = casts;
        mesh.receiveShadow = options.receiveShadow ?? false;
        // Painted on another part (`decal`): nothing of its own to add to the map.
        if (!source.castShadow && !source.receiveShadow) mesh.userData[NOT_IN_SHADOW_MAP] = true;
        // Culled, against a sphere `flush` rebuilds from the live instances —
        // see the class doc.
        mesh.frustumCulled = true;
        mesh.boundingSphere = new Sphere();
        mesh.renderOrder = source.renderOrder;
        // Nobody is drawn until a member is committed into it.
        for (let i = 0; i < capacity; i += 1) {
          mesh.setMatrixAt(i, ZERO_MATRIX);
          mesh.setColorAt(i, scratchColour.setHex(0xffffff));
        }
        mesh.count = 0;
        mesh.visible = false;
        const draw: MeshDraw = {
          mesh,
          slots: new Int32Array(capacity).fill(-1),
          box: new Float32Array(6),
          main: 0,
          shadow: 0,
          written: 0,
          recoloured: false,
        };
        this.draws.set(mesh, draw);
        // The shadow pass draws every child this mesh carries; the main pass
        // only the first `main`. Made once here, so a draw allocates nothing.
        mesh.onBeforeShadow = () => {
          mesh.count = draw.shadow;
        };
        mesh.onAfterShadow = () => {
          mesh.count = draw.main;
        };
        this.group.add(mesh);
        return mesh;
      };
      const variants = materials.map((material) => build(material, source.geometry, ''));
      const low = materials.map((material) =>
        lowGeometry === source.geometry ? null : build(material, lowGeometry, ':low'),
      );
      const farGeometry = scale > 0 ? lowDetailGeometry(own, LOD_FAR_TOLERANCE_M / scale, textured) : own;
      const far = materials.map((material) =>
        farGeometry === own || triangleCount(farGeometry) >= triangleCount(lowGeometry) ? null : build(material, farGeometry, ':far'),
      );
      // A child that far off is under 25 pixels tall (`LOD_FAR_BELOW_PX_PER_METRE`).
      for (const mesh of far) if (mesh) mesh.userData[COPIES_TOO_SMALL_FOR_INK] = true;
      parts.push({ source, variants, low, far, farTolerance, casts });
    }

    this.parts = parts;
    this.committedChoice = new Int16Array(capacity * parts.length).fill(-1);
    this.committedMatrix = new Float32Array(capacity * parts.length * 16);
    this.colour = new Float32Array(capacity * parts.length * 3).fill(1);
    this.memberBox = new Float32Array(capacity * 6).fill(Infinity);
    this.partReach = new Float32Array(parts.map((part) => {
      const sphere = geometrySphereOf(part.source);
      return sphere.center.length() + sphere.radius;
    }));
    this.keep = new Uint8Array(capacity);
    this.shadowOnly = new Int32Array(capacity);
    this.level = new Uint8Array(capacity).fill(LOD_FULL);
    this.small = new Uint8Array(capacity);
    this.unshadowed = new Uint8Array(capacity);
    const whole = new Box3();
    for (const source of sources) if (source.visible) whole.expandByObject(source);
    const side = whole.getSize(cullEyePosition);
    this.size = Math.max(side.x, side.y, side.z) / 2 / Math.max(1e-6, prototype.matrixWorld.getMaxScaleOnAxis());
    LIVE_CROWDS.add(this);
    this.partCount = parts.reduce((total, part) => total + part.variants.length, 0);
  }

  /** The prototype meshes, in the order a member's proxies follow. */
  get partSources(): readonly Mesh[] {
    return this.sources;
  }

  /**
   * **Each part `member` draws**: the stand-in that places it (its
   * `matrixWorld` is the part's world transform, as {@link commit} uploads it)
   * and the geometry it is drawn with. Hidden parts — another hairstyle,
   * another bag — and parts the crowd draws nothing of are left out. For a
   * question about her drawn shape: the ginormous slide builds her body from
   * it (`SlideBody`, `world/slide/roofRiders.ts`).
   */
  forEachDrawnPart(member: CrowdMember, visit: (node: Object3D, geometry: BufferGeometry) => void): void {
    for (let p = 0; p < this.parts.length; p += 1) {
      const part = this.parts[p];
      const proxy = member.proxies[p];
      if (!part || !proxy || !member.shown[p] || part.variants.length === 0) continue;
      visit(proxy, part.source.geometry);
    }
  }

  /**
   * Adds a member and hands back its skeleton.
   *
   * Throws past `capacity` rather than silently dropping a child — a park that
   * is quietly one kid short is a bug nobody notices for a week.
   */
  spawn(): CrowdMember {
    const index = this.members.length;
    if (index >= this.capacity) {
      throw new Error(`InstancedCrowd: capacity ${this.capacity} exhausted`);
    }

    const proxies: Object3D[] = [];
    const root = cloneSkeleton(this.prototype, proxies);

    const member: CrowdMember = {
      index,
      root,
      proxies,
      variant: new Uint8Array(this.parts.length),
      shown: new Uint8Array(this.parts.length).fill(1),
    };
    this.members.push(member);
    return member;
  }

  /**
   * Tints one part of one member. Colours are multiplied into the material. `code`
   * is what is printed on it, for a part that wears the shirt material (`shirts.ts`).
   */
  setPartColour(member: CrowdMember, partIndex: number, colour: number, code = 0): void {
    if (!this.parts[partIndex]) return;
    scratchColour.setHex(colour);
    const at = (member.index * this.parts.length + partIndex) * 3;
    this.colour[at] = packShirt(scratchColour.r, code);
    this.colour[at + 1] = scratchColour.g;
    this.colour[at + 2] = scratchColour.b;
    this.coloursDirty = true;
    this.dirty = true;
  }

  /**
   * Recomputes the member's world transforms and records what it shows. Call
   * once per frame per member, after posing the skeleton; `flush` then writes
   * the buffers.
   */
  commit(member: CrowdMember): void {
    member.root.updateMatrixWorld(true);

    const partTotal = this.parts.length;
    const base = member.index * partTotal;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let p = 0; p < partTotal; p += 1) {
      const part = this.parts[p];
      const proxy = member.proxies[p];
      if (!part || !proxy) continue;
      const variant = member.variant[p] ?? 0;
      const chosen = member.shown[p] && variant < part.variants.length ? variant : -1;
      this.committedChoice[base + p] = chosen;
      if (chosen < 0) continue;
      const e = proxy.matrixWorld.elements;
      this.committedMatrix.set(e, (base + p) * 16);
      // The part lies within `reach` of its own origin in its own frame, so
      // within reach × its largest scale of that origin here — a cube that
      // costs one square root, where transforming its sphere costs three.
      const scaleSq = Math.max(
        e[0]! * e[0]! + e[1]! * e[1]! + e[2]! * e[2]!,
        e[4]! * e[4]! + e[5]! * e[5]! + e[6]! * e[6]!,
        e[8]! * e[8]! + e[9]! * e[9]! + e[10]! * e[10]!,
      );
      const reach = this.partReach[p]! * Math.sqrt(scaleSq);
      const x = e[12]!, y = e[13]!, z = e[14]!;
      if (x - reach < minX) minX = x - reach;
      if (y - reach < minY) minY = y - reach;
      if (z - reach < minZ) minZ = z - reach;
      if (x + reach > maxX) maxX = x + reach;
      if (y + reach > maxY) maxY = y + reach;
      if (z + reach > maxZ) maxZ = z + reach;
    }
    const b = member.index * 6;
    if (minX === Infinity) {
      this.memberBox[b] = Infinity;
    } else {
      this.memberBox[b] = minX;
      this.memberBox[b + 1] = minY;
      this.memberBox[b + 2] = minZ;
      this.memberBox[b + 3] = maxX;
      this.memberBox[b + 4] = maxY;
      this.memberBox[b + 5] = maxZ;
    }
    this.dirty = true;
  }

  /**
   * Packs every part variant's buffer with the members wearing it, rebuilds its
   * bounding sphere round exactly those children, and flags the upload. Call
   * once, after every `commit`.
   *
   * This alone is always correct to draw: every committed member is in. A
   * renderer that then calls {@link cullTo} with the camera it is about to draw
   * through gets the non-shadow parts trimmed to the children on screen.
   */
  flush(): void {
    if (!this.dirty) return;
    const partTotal = this.parts.length;
    for (let p = 0; p < partTotal; p += 1) {
      const part = this.parts[p];
      if (!part) continue;
      for (let v = 0; v < part.variants.length; v += 1) this.pack(p, v, null);
    }
    this.coloursDirty = false;
    this.dirty = false;
  }

  /**
   * **Trims the crowd to the children `camera` can see**, for the draw about
   * to happen through it. Call after `flush`, immediately before
   * `renderer.render` — `cullCrowdsFor` is how `Game` does it.
   *
   * A child is kept whole if anything of her touches the frustum, so a child
   * half over the screen edge is drawn complete — culling is per child, never
   * per part. Her committed box decides the clear cases; one whose box straddles
   * the frustum is decided part by part, against each part's exact sphere.
   *
   * **A child too small on the screen to be worth drawing**
   * (`core/tooSmall.ts`) is left out whole, and so is her shadow.
   *
   * **Shadows are otherwise not trimmed.** A child just off the screen still throws her
   * shadow onto it; the shadow camera is not the view camera and there is more
   * than one shadow light (the sun, the castle's key). So a casting part's
   * far-level mesh carries every member past its main-pass ones, its sphere
   * is the union of all of them, and three.js culls it per pass on its own
   * (see the class doc).
   *
   * **Given `view`, it also chooses every child's level of detail** for this
   * draw, by how tall her sphere is drawn through it as a share of the picture
   * (see the class doc). A child off screen is the far level. Without `view`
   * the levels stay as they were.
   */
  cullTo(frustum: Frustum, view?: CrowdLodView, horizon?: HorizonEye, sun?: OrthographicCamera): void {
    const memberTotal = this.members.length;
    const toWorld = this.group.matrixWorld;
    const scale = toWorld.getMaxScaleOnAxis();
    for (let m = 0; m < memberTotal; m += 1) {
      if (!this.memberShows(m)) {
        this.keep[m] = 0;
        continue;
      }
      this.sphereOfBox(m * 6, this.memberBox, cullSphere);
      cullSphere.center.applyMatrix4(toWorld);
      cullSphere.radius *= scale;
      this.unshadowed[m] = sun && besideMap(sun, cullSphere) ? 1 : 0;
      // A child wholly below the planet's curve, or outside the closed room the camera is in, is as gone as one off the screen.
      const { x, y, z } = cullSphere.center;
      const inside = horizon && (horizon.hidesSphere(x, y, z, cullSphere.radius) || shutIn.hidesSphere(x, y, z, cullSphere.radius))
        ? -1
        : sphereSide(frustum, cullSphere);
      if (view) {
        const c = cullSphere.center;
        // Off screen she is drawn only into shadows: no pixels at all.
        const share = inside === -1 ? 0 : projectedShare(view.viewProjection, view.lensScale, c.x, c.y, c.z, cullSphere.radius);
        const pxPerMetre = (share * REFERENCE_HEIGHT_PX) / (2 * cullSphere.radius);
        this.level[m] = nextLodLevelWithFar(this.level[m]!, share, pxPerMetre, LEVEL_SLACK);
        // Behind the eye she has no size on the screen, but her shadow may: her size as far in front.
        const w = view.viewProjection.elements;
        const away = Math.abs(w[3]! * c.x + w[7]! * c.y + w[11]! * c.z + w[15]!);
        const radius = this.size * scale * this.members[m]!.root.matrixWorld.getMaxScaleOnAxis();
        this.small[m] = tooSmall((radius * view.lensScale * REFERENCE_HEIGHT_PX) / 2 / Math.max(1e-6, away), this.small[m] === 1) ? 1 : 0;
      }
      if (this.small[m] === 1) {
        this.keep[m] = 0;
        continue;
      }
      // Wholly in or wholly out is decided by the child's own sphere; one
      // straddling the frustum asks her parts, so a child whose union sphere
      // pokes into the frame with nothing of her in it is not drawn.
      this.keep[m] = inside === 1 ? 1 : inside === -1 ? 0 : this.anyPartMeets(frustum, m, toWorld, scale) ? 1 : 0;
    }
    for (let p = 0; p < this.parts.length; p += 1) {
      const part = this.parts[p];
      if (!part) continue;
      for (let v = 0; v < part.variants.length; v += 1) this.pack(p, v, this.keep);
    }
  }

  /** Whether a member is too small on the screen to draw, as of the last draw. She is then in no pass, and need not be posed. */
  isTooSmall(member: CrowdMember): boolean {
    return this.small[member.index] === 1;
  }

  /** Whether member `m` showed anything at her last commit. */
  private memberShows(m: number): boolean {
    return m < this.members.length && this.memberBox[m * 6] !== Infinity;
  }

  /** The sphere round the box at `box[o..o+5]`, plus {@link CROWD_BOUNDS_MARGIN}. */
  private sphereOfBox(o: number, box: Float32Array, out: Sphere): void {
    const hx = (box[o + 3]! - box[o]!) / 2;
    const hy = (box[o + 4]! - box[o + 1]!) / 2;
    const hz = (box[o + 5]! - box[o + 2]!) / 2;
    out.center.set(box[o]! + hx, box[o + 1]! + hy, box[o + 2]! + hz);
    out.radius = Math.sqrt(hx * hx + hy * hy + hz * hz) + CROWD_BOUNDS_MARGIN;
  }

  /** Whether any part member `m` shows meets `frustum`, each part padded by {@link CROWD_BOUNDS_MARGIN}. */
  private anyPartMeets(frustum: Frustum, m: number, toWorld: Matrix4, scale: number): boolean {
    const partTotal = this.parts.length;
    for (let p = 0; p < partTotal; p += 1) {
      const at = m * partTotal + p;
      const part = this.parts[p];
      if (!part || this.committedChoice[at]! < 0) continue;
      scratchMatrix.fromArray(this.committedMatrix, at * 16);
      cullSphere.copy(geometrySphereOf(part.source)).applyMatrix4(scratchMatrix).applyMatrix4(toWorld);
      cullSphere.radius += CROWD_BOUNDS_MARGIN * scale;
      if (frustum.intersectsSphere(cullSphere)) return true;
    }
    return false;
  }

  /**
   * Writes one part variant's buffers, in one walk over the members.
   *
   * Each child wearing it — and, given `keep`, kept for this draw — goes into
   * the main-pass slots of the mesh of her own level of detail, and into no
   * other mesh's. If the part casts, the mesh it casts from (the far level,
   * or under `?crowdLod=off` the full one) then carries every other child
   * wearing it, for the shadow pass alone. A part with no far level has one
   * mesh, which is every level.
   */
  private pack(p: number, v: number, keep: Uint8Array | null): void {
    const part = this.parts[p];
    const fullMesh = part?.variants[v];
    if (!part || !fullMesh) return;
    const lowMesh = part.low[v] ?? null;
    const full = this.draws.get(fullMesh);
    const low = lowMesh ? (this.draws.get(lowMesh) ?? null) : null;
    const farMesh = part.far[v] ?? null;
    const far = farMesh ? (this.draws.get(farMesh) ?? null) : null;
    const farUsed = far && low && this.farIsWorthADraw(p, v, triangleCount(low.mesh.geometry) - triangleCount(far.mesh.geometry), keep) ? far : null;
    if (!full) return;
    if (farMesh) farMesh.castShadow = false;
    const castFrom = !part.casts ? null : low && getLodMode() !== 'off' ? low : full;
    fullMesh.castShadow = castFrom === full;
    if (lowMesh) lowMesh.castShadow = castFrom === low;

    this.beginPack(full);
    if (low) this.beginPack(low);
    if (far) this.beginPack(far);
    const partTotal = this.parts.length;
    const memberTotal = this.members.length;
    let shadowOnly = 0;
    for (let m = 0; m < memberTotal; m += 1) {
      if (this.committedChoice[m * partTotal + p] !== v) continue;
      const into = !keep || keep[m] ? this.drawAt(this.level[m]!, full, low, farUsed) : null;
      if (into) this.packMember(into, m, p);
      if (castFrom && into !== castFrom && !(keep && (this.small[m] === 1 || this.unshadowed[m] === 1))) this.shadowOnly[shadowOnly++] = m;
    }
    full.main = full.written;
    if (low) low.main = low.written;
    if (far) far.main = far.written;
    for (let i = 0; i < shadowOnly; i += 1) this.packMember(castFrom!, this.shadowOnly[i]!, p);
    this.endPack(full);
    if (low) this.endPack(low);
    if (far) this.endPack(far);
  }

  /** Whether the far shape of a part saves more than the draw of its own it costs, for the children now that far off; else the low one draws them. */
  private farIsWorthADraw(p: number, v: number, saved: number, keep: Uint8Array | null): boolean {
    let far = 0, low = 0;
    for (let m = 0; m < this.members.length; m += 1) {
      if ((keep && !keep[m]) || this.committedChoice[m * this.parts.length + p] !== v) continue;
      if (this.level[m] === LOD_FAR) far += 1;
      else if (this.level[m] === LOD_LOW) low += 1;
    }
    return far > 0 && (low === 0 || far * saved > GAP_TRIANGLES);
  }

  /** Which of a part's meshes draws a child at `level`: its own, or the nearest finer one the part has. */
  private drawAt(level: number, full: MeshDraw, low: MeshDraw | null, far: MeshDraw | null): MeshDraw {
    if (level === LOD_FAR && far) return far;
    return level >= LOD_LOW && low ? low : full;
  }

  private beginPack(draw: MeshDraw): void {
    draw.written = 0;
    draw.recoloured = false;
    const box = draw.box;
    box[0] = box[1] = box[2] = Infinity;
    box[3] = box[4] = box[5] = -Infinity;
  }

  /** Writes member `m`'s part `p` into the next slot of `draw`. */
  private packMember(draw: MeshDraw, m: number, p: number): void {
    const at = m * this.parts.length + p;
    const slot = draw.written;
    const matrices = draw.mesh.instanceMatrix.array as Float32Array;
    const colours = draw.mesh.instanceColor?.array as Float32Array | undefined;
    // Element by element: a `subarray` view here would allocate per instance per frame.
    for (let e = 0; e < 16; e += 1) matrices[slot * 16 + e] = this.committedMatrix[at * 16 + e]!;
    if (colours && (this.coloursDirty || draw.slots[slot] !== m)) {
      colours[slot * 3] = this.colour[at * 3]!;
      colours[slot * 3 + 1] = this.colour[at * 3 + 1]!;
      colours[slot * 3 + 2] = this.colour[at * 3 + 2]!;
      draw.recoloured = true;
    }
    draw.slots[slot] = m;
    // The mesh's bounds are the box round its children's own boxes: no
    // transform per instance, and never smaller than any part it draws.
    const b = m * 6;
    const box = draw.box;
    for (let k = 0; k < 3; k += 1) {
      if (this.memberBox[b + k]! < box[k]!) box[k] = this.memberBox[b + k]!;
      if (this.memberBox[b + 3 + k]! > box[3 + k]!) box[3 + k] = this.memberBox[b + 3 + k]!;
    }
    draw.written = slot + 1;
  }

  /**
   * Finishes a pack: the main pass's count, the shadow pass's, and the sphere
   * round every child the mesh carries — the main pass's and the shadow's,
   * because three.js culls both passes against the one sphere.
   */
  private endPack(draw: MeshDraw): void {
    const mesh = draw.mesh;
    const total = draw.written;
    draw.shadow = total;
    const sphere = mesh.boundingSphere ?? (mesh.boundingSphere = new Sphere());
    if (total > 0) this.sphereOfBox(0, draw.box, sphere);
    else sphere.makeEmpty();
    // A slot past `total` is remembered as holding whoever it last held, and
    // skips its colour write when she comes back. That is only true while her
    // colour has not changed in the meantime — and children move between a
    // part's two level meshes all the time — so a recolour forgets them.
    if (this.coloursDirty) draw.slots.fill(-1, total);
    mesh.count = draw.main;
    mesh.visible = total > 0;
    // An empty mesh is not drawn, so there is nothing to upload for it: under
    // the ordinary camera that is every full-detail mesh, every frame.
    if (total > 0) mesh.instanceMatrix.needsUpdate = true;
    if (draw.recoloured && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    LIVE_CROWDS.delete(this);
    for (const part of this.parts) {
      for (const variant of part.variants) variant.dispose();
      for (const variant of part.low) variant?.dispose();
      for (const variant of part.far) variant?.dispose();
    }
  }
}

// ------------------------------------------------------------------ helpers

/** A prototype mesh's geometry sphere, computed once and cached on the geometry. */
function geometrySphereOf(source: Mesh): Sphere {
  if (!source.geometry.boundingSphere) source.geometry.computeBoundingSphere();
  return source.geometry.boundingSphere ?? EMPTY_SPHERE;
}
const EMPTY_SPHERE = new Sphere();

/**
 * **Trim every crowd drawn in `scene` to what `camera` sees** — call it
 * immediately before `renderer.render(scene, camera)`, as `Game.render` does.
 *
 * Crowds in another scene (a preview, a mini-game) are left exactly as their
 * own `flush` packed them, which is always correct to draw. A crowd whose
 * `flush` has not run since its last `commit` is trimmed against its last
 * flush, which is the buffer the renderer would upload anyway.
 *
 * It also chooses each child's level of detail for this draw, by how tall she
 * is drawn through `camera` as a share of the picture — which needs nothing
 * from the canvas, so the choice is the same at every pixel ratio and size.
 *
 * With `sun`, laid where this draw will have it, a child beside its shadow map
 * is left out of that too.
 */
export function cullCrowdsFor(scene: Object3D, camera: Camera, sun?: DirectionalLight): void {
  // Parents too: a ride's camera rides on something. Both of these repeat work
  // `render` is about to do anyway, so they cannot disagree with it.
  camera.updateWorldMatrix(true, false);
  cullMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  cullFrustum.setFromProjectionMatrix(cullMatrix, camera.coordinateSystem, camera.reversedDepth);
  lodView.lensScale = camera.projectionMatrix.elements[5]! * pictureShare();
  cullEye.set(cullEyePosition.setFromMatrixPosition(camera.matrixWorld));
  // Nobody is left out of a map the sun is not drawing: a lantern may be drawing its own.
  const map = sun?.shadow.autoUpdate ? sun.shadow : null;
  if (map) {
    // Only to look through it: what is there now is still read through its own matrix.
    mapMatrix.copy(map.matrix);
    map.updateMatrices(sun!);
    map.matrix.copy(mapMatrix);
  }
  for (const crowd of LIVE_CROWDS) {
    // Not in this scene, or switched off (an interior she is not in): not drawn
    // by this render at all, so there is nothing to trim.
    if (!drawnIn(crowd.group, scene)) continue;
    crowd.group.updateWorldMatrix(true, false);
    crowd.cullTo(cullFrustum, lodView, cullEye, map?.camera);
  }
}

const mapMatrix = new Matrix4();
/** How far a shadow is blurred past what throws it at most, metres, and a little over. */
const MAP_BLUR = 0.75;

/** Whether what is in `sphere` stands wholly to one side of the map `sun` draws. */
function besideMap(sun: OrthographicCamera, { center: { x, y, z }, radius }: Sphere): boolean {
  const e = sun.matrixWorldInverse.elements;
  const across = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
  const up = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
  const room = radius + MAP_BLUR;
  return across < sun.left - room || across > sun.right + room || up < sun.bottom - room || up > sun.top + room;
}

/** 1 if `sphere` is wholly inside `frustum`, -1 if wholly outside, 0 if it straddles a plane. */
function sphereSide(frustum: Frustum, sphere: Sphere): number {
  let side = 1;
  for (const plane of frustum.planes) {
    const distance = plane.distanceToPoint(sphere.center);
    if (distance < -sphere.radius) return -1;
    if (distance < sphere.radius) side = 0;
  }
  return side;
}

/** Whether `object` and all its ancestors are visible and it hangs from `scene`. */
function drawnIn(object: Object3D, scene: Object3D): boolean {
  let at: Object3D | null = object;
  while (at) {
    if (!at.visible) return false;
    if (at === scene) return true;
    at = at.parent;
  }
  return false;
}

/**
 * Every mesh in the prototype that the crowd should draw, in traversal order.
 *
 * `MeshBasicMaterial` meshes are skipped, which on a character means the
 * inverted-hull outlines. That is deliberate and it is the house rule, not an
 * optimisation: ART_DIRECTION reserves ink outlines for the character the
 * camera is following. Outlining a dozen background children turns the middle
 * distance into a colouring book.
 */
function collectParts(prototype: Object3D): Mesh[] {
  const parts: Mesh[] = [];
  prototype.traverse((object) => {
    if (object instanceof Mesh && !isOutlineMesh(object)) parts.push(object);
  });
  return parts;
}

/** An ink outline: the only `MeshBasicMaterial` a character model ever uses. */
function isOutlineMesh(mesh: Mesh): boolean {
  return mesh.material instanceof MeshBasicMaterial;
}

/**
 * Mirrors a model's hierarchy with empty objects.
 *
 * Meshes become empty proxies too — same local transform, no geometry — and are
 * pushed onto `proxies` in the same order {@link collectParts} walks, so proxy
 * *i* is the stand-in for part *i*. Outline meshes are skipped on both sides,
 * which keeps those two orders in step.
 */
function cloneSkeleton(node: Object3D, proxies: Object3D[]): Object3D {
  const copy = new Object3D();
  copy.name = node.name;
  copy.position.copy(node.position);
  copy.quaternion.copy(node.quaternion);
  copy.scale.copy(node.scale);
  if (node instanceof Mesh && !isOutlineMesh(node)) proxies.push(copy);

  for (const child of node.children) {
    if (child instanceof Mesh && isOutlineMesh(child)) continue;
    copy.add(cloneSkeleton(child, proxies));
  }

  return copy;
}

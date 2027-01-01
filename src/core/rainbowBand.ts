import {
  AddEquation, BufferAttribute, BufferGeometry, CustomBlending, Fog, Frustum, Group, Matrix4, Mesh, MinEquation, NearestFilter, NoBlending, OneFactor,
  OneMinusSrcAlphaFactor, PlaneGeometry, RGFormat, RedFormat, ShaderMaterial, Sphere, Vector2, Vector3, Vector4, WebGLRenderTarget,
  MathUtils, type BatchedMesh, type Camera, type InstancedMesh, type Material, type Object3D, type PerspectiveCamera, type Scene, type Side, type SkinnedMesh, type Texture, type WebGLRenderer,
} from 'three';
import { notToon } from '../art/style/notToon';
import { rainbowStripTexture } from '../art/effects/rainbowOutline';
import { BATCHED_AWAY_LAYER, isStaticBatch } from '../world/staticBatch';
import type { HighlightTarget } from '../world/highlight';
import { INK_WEIGHT, inkMetres, laidOf, noInkOf } from './inkLook';
import { drawing } from './pictureView';

/**
 * **The rainbow round what is about to be used** (GAME_DESIGN.md's HIGHLIGHT
 * RULE), drawn as the ink line is: from a picture, for the whole screen.
 *
 * Everything the lit thing is made of is drawn as one flat shape (how far away
 * it is, and nothing else), before anything touches the screen. The band is
 * every pixel within {@link BAND_POINTS} of that shape and not in it, so it goes round
 * the outside of the whole thing and nowhere else, as wide far away as close
 * to. A gap in the thing that is closed all round (between a basket's ropes) is
 * part of it: which gaps are not is found on a small grid, {@link GRID} squares
 * the long way. It is drawn over the water a thing may be in, and starts just
 * outside the thing's black line, which it never covers.
 *
 * Where something stands in front of the thing, it hides the band as it hides
 * the thing. With nothing lit, nothing here is drawn and no picture is kept.
 */

/** The band's width in points of the screen round a small thing and a large one: a six-year-old must see it at once, and still see that a flower has petals. */
const BAND_POINTS = [3.75, 6] as const;
/** How many points across those two are, along the shorter side. */
const ACROSS = [60, 260] as const;
/** A point is at least this share of half the screen's height: a big screen is seen from further off. */
const POINT = 1 / 437;
/** The widest it can be, in pixels: what the shaders look across. */
const WIDEST = 40;
/** Whole rainbows from one side of the thing to the other, so that several colours show at once, and the fewest points one may be squeezed into. */
const RAINBOWS = 1.6;
const RAINBOW_POINTS = 44;
/** Its place among the see-through things: over water and glass, under labels. */
const BAND_ORDER = 3;
/** Which way across the screen the colours run: up, and a little sideways. */
const RUN = /* @__PURE__ */ new Vector2(0.45, 1).normalize();
/** Squares along the longer side of the grid that says what is outside the thing. */
const GRID = 128;
/** Frames with nothing lit before the pictures are let go. */
const KEEP_FRAMES = 120;

interface Lit { readonly targets: readonly HighlightTarget[]; readonly swell: number; /** The one picture of the screen it is lit in (`pictureView.ts`), or every picture when absent. */ readonly view?: number }
const lit = new Map<string, Lit>();
/** Where a lit instance stands in its mesh. Read while its mesh is whole: during a frame the culler packs it, and instance `i` is not at `i`. */
const places = new WeakMap<HighlightTarget, Matrix4>();

/**
 * Lights `targets` for `owner`, instead of whatever it had lit; every frame, for an instance that moves. `swell` widens the band: 1 is its own width.
 * `view`: lit in that one picture of the screen only: what one of two players has selected is not ringed in the other's half.
 */
export function lightUp(owner: string, targets: readonly HighlightTarget[], swell = 1, view?: number): void {
  if (targets.length === 0) { lit.delete(owner); return; }
  lit.set(owner, view === undefined ? { targets, swell } : { targets, swell, view });
  for (const target of targets) {
    if (target.instanceId === undefined || !(target.object as InstancedMesh).isInstancedMesh) continue;
    const place = places.get(target) ?? new Matrix4();
    (target.object as InstancedMesh).getMatrixAt(target.instanceId, place);
    places.set(target, place);
  }
}

/** Whether the rainbow is round `object` (of many of a thing, round that `instance` of it), or round something it is part of. */
export function isLit(object: Object3D, instance?: number): boolean {
  if (lit.size === 0) return false;
  for (let at: Object3D | null = object; at; at = at.parent) for (const { targets, view } of lit.values()) if (view === undefined || view === drawing.view) for (const target of targets) if (target.object === at && (instance === undefined || target.instanceId === undefined || target.instanceId === instance)) return true;
  return false;
}

/** Where the colours have got to, in rainbows, and how strongly they are drawn. One for everything lit. */
export const rainbowSweep = { offset: 0, opacity: 1 };

const _view = /* @__PURE__ */ new Matrix4();
const _world = /* @__PURE__ */ new Matrix4();
const _frustum = /* @__PURE__ */ new Frustum();
const _sphere = /* @__PURE__ */ new Sphere();
const _at = /* @__PURE__ */ new Vector3();

/**
 * Just before `material` is drawn: keeps the shader it was warmed with. three
 * leaves a compiled material unmarked until it is first drawn, and then looks
 * its shader up again by how many lamps are lit, which these do not read: the
 * first thing lit up in the castle made new ones, in play.
 */
export function keepShader(renderer: WebGLRenderer, material: Material): void {
  const known = renderer.properties.get(material) as { __version?: number; currentProgram?: object };
  if (known.currentProgram) known.__version = material.version;
}

type HiddenMaterial = (object: Object3D, geometry: BufferGeometry, side: Side) => ShaderMaterial;
interface Part { readonly object: Mesh; readonly geometry: BufferGeometry; readonly side: Side; readonly source: Material }

export class RainbowBand {
  /** How many things the last shape was drawn from, and their triangles. */
  drawn = 0;
  triangles = 0;
  private readonly quad = new PlaneGeometry(1, 1);
  private readonly shared = { box: { value: new Vector4() }, size: { value: new Vector2(1, 1) }, width: { value: 1 }, square: { value: 4 }, shape: { value: null as Texture | null }, before: { value: null as Texture | null } };
  private readonly material = bandMaterial(this.shared);
  readonly mesh = new Mesh(this.quad, this.material);
  /** The shape's neighbourhood: how far along the row the nearest of it is. */
  readonly spread = new Mesh(this.quad, spreadMaterial());
  /** The grid's three goes: which squares have some of the shape in them, which see the outside, and which see one of those. */
  readonly grids: readonly Mesh[] = [filledMaterial(), openMaterial(true), openMaterial(false)].map((material) => new Mesh(this.quad, material));
  private squares: readonly [WebGLRenderTarget, WebGLRenderTarget] | null = null;
  /** What static batching draws for the thing (`world/staticBatch.ts`), whole. In the scene so that it is uploaded; the scene never draws it. */
  private readonly batched = new Map<Object3D, Mesh | null>();
  private readonly unseen = notToon('unseen', new ShaderMaterial({ visible: false }));
  /** One of an instanced mesh, by itself. */
  private readonly single: Mesh = new Mesh(this.quad, this.unseen);
  /** The lit thing's shape and its neighbourhood, one of each for each view of the screen (`pictureView.ts`): each is the size of its view. */
  private readonly shapes: (WebGLRenderTarget | null)[] = [null];
  private readonly nears: (WebGLRenderTarget | null)[] = [null];
  private readonly root: Group;
  private idle = 0;
  /** What the colours are fitted to, and how many metres of it a rainbow runs over: settled when it is lit, so that it does not shimmer as the thing moves. */
  private showing: { target: HighlightTarget; metres: number } | null = null;

  /** `root`: the pass's own group, which is in the scene while it draws. */
  constructor(root: Group) {
    this.root = root;
    this.mesh.name = 'rainbowBand';
    for (const mesh of [this.mesh, ...this.passes]) {
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.raycast = () => undefined;
      mesh.layers.enableAll();
    }
    this.mesh.visible = false;
    this.mesh.onBeforeRender = this.colour;
    // A group of its own: the pass's is drawn before everything see-through.
    const after = new Group();
    after.name = 'rainbowBand:after';
    this.mesh.renderOrder = BAND_ORDER;
    after.add(this.mesh);
    this.root.add(after);
    for (const pass of this.passes) Object.assign((pass.material as ShaderMaterial).uniforms, this.shared);
  }

  /** What is drawn into a picture of its own, in order: to be compiled as such. */
  get passes(): readonly Mesh[] { return [this.spread, ...this.grids]; }

  /** Before the scene is walked: whether anything in it is lit, in picture `slot` of the screen. */
  prepare(scene: Scene, slot = 0): void {
    let any = false;
    for (const { targets, view } of lit.values()) if (view === undefined || view === slot) for (const { object } of targets) {
      if (!shownIn(object, scene)) continue;
      any = true;
      this.batchOf(object);
    }
    this.mesh.visible = any;
    for (const [object, batch] of this.batched) if (batch) batch.visible = any && shownIn(object, scene);
    this.idle = any ? 0 : this.idle + 1;
    if (this.idle === KEEP_FRAMES) this.letGo();
  }

  /** Draws the lit things' shape. Between the hidden picture and the screen; `hidden` is what the pass draws that with, `point` a point of the screen in pixels, and `slot` which of the screen's views this is. */
  picture(renderer: WebGLRenderer, scene: Scene, camera: Camera, size: Vector2, point: number, deep: Texture, hidden: HiddenMaterial, slot = 0): void {
    this.drawn = 0;
    this.triangles = 0;
    if (!this.mesh.visible) return;
    const lens = camera as PerspectiveCamera;
    const across = lens.projectionMatrix.elements[0]!;
    const tall = lens.projectionMatrix.elements[5]!;
    _frustum.setFromProjectionMatrix(_view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const parts: Part[] = [];
    let swell = 0;
    let first: HighlightTarget | null = null;
    for (const each of lit.values()) if (each.view === undefined || each.view === slot) for (const target of each.targets) {
      if (!shownIn(target.object, scene)) continue;
      first ??= target;
      swell = Math.max(swell, each.swell);
      this.collect(target, camera, parts);
    }
    // Its place on the screen and its reach in depth, from its parts' spheres.
    let left = 1, bottom = 1, right = -1, top = -1, from = Infinity, to = 0;
    for (const { object, geometry } of parts) {
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      _sphere.copy((object as unknown as InstancedMesh).boundingSphere ?? geometry.boundingSphere!).applyMatrix4(_view.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld));
      // A bent arm reaches past the sphere it had at rest.
      const radius = _sphere.radius * ((object as unknown as SkinnedMesh).isSkinnedMesh ? 1.5 : 1);
      const { x, y } = _sphere.center;
      const away = -_sphere.center.z;
      from = Math.min(from, away - radius);
      to = Math.max(to, away + radius);
      if (away - radius < lens.near) { left = bottom = -1; right = top = 1; continue; }
      const edge = (at: number, scale: number, way: number): number => ((at + way * radius) * scale) / (away + (way * at < -radius ? radius : -radius));
      left = Math.min(left, edge(x, across, -1));
      right = Math.max(right, edge(x, across, 1));
      bottom = Math.min(bottom, edge(y, tall, -1));
      top = Math.max(top, edge(y, tall, 1));
    }
    from = Math.max(from, lens.near);
    const unit = Math.max(POINT * (size.y / 2), point);
    const shorter = Math.min((right - left) * size.x, (top - bottom) * size.y) / 2 / unit;
    const width = Math.min(MathUtils.mapLinear(MathUtils.clamp(shorter, ...ACROSS), ...ACROSS, ...BAND_POINTS) * unit * swell, WIDEST - 2);
    const u = this.material.uniforms;
    const box = this.shared.box.value;
    const pad = Math.ceil(width) + 2;
    box.set(
      Math.max(0, Math.floor(((left + 1) / 2) * size.x) - pad), Math.max(0, Math.floor(((bottom + 1) / 2) * size.y) - pad),
      Math.min(size.x, Math.ceil(((right + 1) / 2) * size.x) + pad), Math.min(size.y, Math.ceil(((top + 1) / 2) * size.y) + pad),
    );
    if (!first || parts.length === 0 || box.z <= box.x || box.w <= box.y) { box.set(0, 0, 0, 0); return; }

    const [shape, near] = this.sized(size, slot);
    for (const target of [shape, near]) {
      target.scissorTest = true;
      target.scissor.set(box.x, box.y, box.z - box.x, box.w - box.y);
    }
    renderer.setRenderTarget(shape);
    renderer.setClearColor(0xffffff, 1);
    renderer.clear(true, false, false);
    for (const { object, geometry, side, source } of parts) {
      object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
      object.normalMatrix.getNormalMatrix(object.modelViewMatrix);
      if ((object as unknown as BatchedMesh).isBatchedMesh) object.onBeforeRender(renderer, scene, camera, geometry, source, null as never);
      const draw = hidden(object, geometry, side);
      (draw.uniforms['lit']!.value as Vector2).set(from, to - from);
      // The nearest of it wins, with no depth buffer to keep.
      draw.blending = CustomBlending;
      draw.blendEquation = MinEquation;
      draw.blendSrc = draw.blendDst = OneFactor;
      draw.polygonOffset = false;
      draw.uniformsNeedUpdate = true;
      renderer.renderBufferDirect(camera, scene, geometry, draw, object, null as never);
      draw.blending = NoBlending;
      (draw.uniforms['lit']!.value as Vector2).set(0, 0);
      this.drawn += 1;
      const count = geometry.index?.count ?? geometry.getAttribute('position').count;
      this.triangles += (count / 3) * ((object as unknown as InstancedMesh).isInstancedMesh ? (object as unknown as InstancedMesh).count : 1);
    }

    const { shared } = this;
    shared.size.value.copy(size);
    shared.width.value = width;
    shared.shape.value = shape.texture;
    shared.square.value = Math.max(4, Math.ceil(Math.max(box.z - box.x, box.w - box.y) / GRID));
    this.pass(renderer, scene, camera, this.spread, near, null);
    const [one, two] = this.squares!;
    this.pass(renderer, scene, camera, this.grids[0]!, one, null);
    this.pass(renderer, scene, camera, this.grids[1]!, two, one);
    this.pass(renderer, scene, camera, this.grids[2]!, one, two);

    u['open']!.value = one.texture;
    u['near']!.value = near.texture;
    u['deep']!.value = deep;
    (u['range']!.value as Vector2).set(lens.near, lens.far);
    (u['span']!.value as Vector2).set(from, to - from);
    const fog = scene.fog instanceof Fog ? scene.fog : null;
    (u['mist']!.value as Vector2).set(fog?.near ?? 1e8, fog?.far ?? 1e9);
    const middle = _at.setFromMatrixPosition(placeOf(first)).applyMatrix4(camera.matrixWorldInverse);
    const depth = Math.max(-middle.z, lens.near);
    /** Pixels to a metre, there. */
    const metre = (tall * size.y) / 2 / depth;
    if (this.showing?.target.object !== first.object || this.showing.target.instanceId !== first.instanceId) {
      const seen = (Math.min(right, 1) - Math.max(left, -1)) * size.x * RUN.x + (Math.min(top, 1) - Math.max(bottom, -1)) * size.y * RUN.y;
      this.showing = { target: first, metres: seen / 2 / RAINBOWS / metre };
    }
    const rainbow = Math.max(this.showing.metres * metre, RAINBOW_POINTS * point);
    const x = ((middle.x * across) / depth + 1) * (size.x / 2);
    const y = ((middle.y * tall) / depth + 1) * (size.y / 2);
    (u['run']!.value as Vector3).set(RUN.x / rainbow, RUN.y / rainbow, -(x * RUN.x + y * RUN.y) / rainbow);
    (u['ink']!.value as Vector3).set(inkMetres(tall) * tall, INK_WEIGHT.least, INK_WEIGHT.most).multiplyScalar(size.y / 2);
    // Metres across the band there, as far in front of the thing as the floor it stands on may be.
    u['slack']!.value = Math.max(0.35, (3 * width) / metre);
  }

  private pass(renderer: WebGLRenderer, scene: Scene, camera: Camera, mesh: Mesh, into: WebGLRenderTarget, before: WebGLRenderTarget | null): void {
    const material = mesh.material as ShaderMaterial;
    this.shared.before.value = before?.texture ?? null;
    renderer.setRenderTarget(into);
    material.uniformsNeedUpdate = true;
    keepShader(renderer, material);
    renderer.renderBufferDirect(camera, scene, this.quad, material, mesh, null as never);
  }

  /** The colours as they are now. Just before the band is drawn. */
  private readonly colour = (renderer: WebGLRenderer): void => {
    keepShader(renderer, this.material);
    const u = this.material.uniforms;
    u['offset']!.value = rainbowSweep.offset;
    u['opacity']!.value = rainbowSweep.opacity;
    u['strip']!.value = rainbowStripTexture(false);
  };

  /** Everything drawn for `target` in this view that is solid; if nothing is, everything drawn. */
  private collect(target: HighlightTarget, camera: Camera, into: Part[]): void {
    const { object, instanceId } = target;
    if (instanceId !== undefined && (object as InstancedMesh).isInstancedMesh) {
      const mesh = object as InstancedMesh;
      if (!mesh.layers.test(camera.layers) || (mesh.frustumCulled && !_frustum.intersectsObject(mesh))) return;
      this.single.geometry = mesh.geometry;
      this.single.matrixWorld.copy(placeOf(target));
      const source = [mesh.material].flat()[0] as Material;
      into.push({ object: this.single, geometry: mesh.geometry, side: source.side, source });
      return;
    }
    const before = into.length;
    for (const solid of [true, false]) {
      const visit = (node: Object3D): void => {
        if (!node.visible || isStaticBatch(node)) return;
        const mesh = node as Mesh;
        // Only what this view has walked is on the graphics card.
        if (mesh.isMesh && mesh.layers.test(camera.layers) && (!mesh.frustumCulled || _frustum.intersectsObject(mesh))) {
          const source = ([mesh.material].flat() as Material[]).find((material) => partOfShape(material, solid));
          if (source) into.push({ object: mesh, geometry: mesh.geometry, side: source.side, source });
        }
        for (const child of node.children) visit(child);
      };
      visit(object);
      const batch = this.batched.get(object);
      if (solid && batch && _frustum.intersectsObject(batch)) into.push({ object: batch, geometry: batch.geometry, side: 0, source: this.unseen });
      if (into.length > before) return;
    }
  }

  /** What `object` holds that is drawn by a static batch, as one mesh; those never move within it. */
  private batchOf(object: Object3D): void {
    let batch = this.batched.get(object);
    if (batch === undefined) {
      const geometry = mergedAway(object);
      batch = geometry ? new Mesh(geometry, this.unseen) : null;
      if (batch) {
        batch.name = 'rainbowBand:batched';
        batch.matrixAutoUpdate = batch.matrixWorldAutoUpdate = false;
        batch.raycast = () => undefined;
        batch.layers.enableAll();
        this.root.add(batch);
      }
      this.batched.set(object, batch);
    }
    batch?.matrixWorld.copy(object.matrixWorld);
  }

  private sized(size: Vector2, slot: number): readonly [WebGLRenderTarget, WebGLRenderTarget] {
    const plain = { magFilter: NearestFilter, generateMipmaps: false, depthBuffer: false } as const;
    const shape = (this.shapes[slot] ??= new WebGLRenderTarget(size.x, size.y, { ...plain, minFilter: NearestFilter, format: RedFormat }));
    const near = (this.nears[slot] ??= new WebGLRenderTarget(size.x, size.y, { ...plain, minFilter: NearestFilter, format: RGFormat }));
    for (const target of [shape, near]) if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
    this.squares ??= [0, 1].map(() => new WebGLRenderTarget(GRID, GRID, { ...plain, minFilter: NearestFilter, format: RGFormat })) as [WebGLRenderTarget, WebGLRenderTarget];
    return [shape, near];
  }

  letGo(): void {
    for (const targets of [this.shapes, this.nears]) {
      for (let slot = 0; slot < targets.length; slot += 1) {
        targets[slot]?.dispose();
        targets[slot] = null;
      }
    }
    for (const target of this.squares ?? []) target.dispose();
    this.squares = null;
    this.showing = null;
  }

  dispose(): void {
    this.letGo();
    for (const batch of this.batched.values()) batch?.geometry.dispose();
    this.batched.clear();
    this.quad.dispose();
    this.material.dispose();
    this.unseen.dispose();
    for (const pass of this.passes) (pass.material as Material).dispose();
  }
}

/** Shown, and in `scene`: a remote put away is lit no more. */
function shownIn(object: Object3D, scene: Scene): boolean {
  let node: Object3D | null = object;
  for (; node; node = node.parent) {
    if (node === scene) return true;
    if (!node.visible) return false;
  }
  return false;
}

/** The world matrix of the thing itself: of the one instance, for one of many. */
function placeOf(target: HighlightTarget): Matrix4 {
  const place = places.get(target);
  return place ? _world.multiplyMatrices(target.object.matrixWorld, place) : target.object.matrixWorld;
}

function partOfShape(material: Material, solid: boolean): boolean {
  if (!material.visible || !material.colorWrite || material.opacity === 0) return false;
  return !solid || (!material.transparent && noInkOf(material) === null && laidOf(material) === null);
}

/** Every mesh under `object` that a static batch draws instead, merged in its own space. */
function mergedAway(object: Object3D): BufferGeometry | null {
  object.updateWorldMatrix(true, true);
  const back = object.matrixWorld.clone().invert();
  const positions: number[] = [];
  const indices: number[] = [];
  const visit = (node: Object3D): void => {
    if (!node.visible || isStaticBatch(node)) return;
    const mesh = node as Mesh;
    if (mesh.isMesh && mesh.layers.isEnabled(BATCHED_AWAY_LAYER) && ([mesh.material].flat() as Material[]).some((material) => partOfShape(material, true))) {
      const position = mesh.geometry.getAttribute('position');
      const index = mesh.geometry.getIndex();
      const offset = positions.length / 3;
      _world.multiplyMatrices(back, mesh.matrixWorld);
      for (let i = 0; i < position.count; i += 1) {
        _at.fromBufferAttribute(position, i).applyMatrix4(_world);
        positions.push(_at.x, _at.y, _at.z);
      }
      // Turned inside out by a mirrored part, it must be turned back.
      const flip = _world.determinant() < 0;
      const count = index ? index.count : position.count;
      for (let i = 0; i < count; i += 3) for (const k of flip ? [0, 2, 1] : [0, 1, 2]) indices.push(offset + (index ? index.getX(i + k) : i + k));
    }
    for (const child of node.children) visit(child);
  };
  visit(object);
  if (positions.length === 0) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  // Never read, but whether there is one is part of which shader it gets.
  geometry.setAttribute('normal', new BufferAttribute(new Int8Array(positions.length), 3, true));
  geometry.setIndex(indices);
  return geometry;
}

const QUAD_VERTEX = /* glsl */ `
  uniform vec4 box;
  uniform vec2 size;
  varying vec2 at;
  void main() {
    at = mix(box.xy, box.zw, position.xy + 0.5);
    gl_Position = vec4(at / size * 2.0 - 1.0, 0.0, 1.0);
  }`;

/** For each pixel, how far along its row the nearest of the shape is, and how far away that is from the eye. */
function spreadMaterial(): ShaderMaterial {
  return notToon('marker', new ShaderMaterial({
    depthTest: false, depthWrite: false, blending: NoBlending,
    vertexShader: QUAD_VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D shape;
      uniform vec4 box;
      uniform float width;
      varying vec2 at;
      void main() {
        ivec2 here = ivec2(at);
        ivec2 reach = ivec2(box.xz) - ivec2(0, 1);
        gl_FragColor = vec4(1.0);
        for (int k = 0; k < ${WIDEST}; k++) {
          if (float(k) > width + 1.0) break;
          float near = min(texelFetch(shape, ivec2(max(here.x - k, reach.x), here.y), 0).x, texelFetch(shape, ivec2(min(here.x + k, reach.y), here.y), 0).x);
          if (near < 1.0) { gl_FragColor = vec4(float(k) / 255.0, near, 0.0, 1.0); break; }
        }
      }`,
  }));
}

const GRID_VERTEX = 'void main() { gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }';

/** Which squares have any of the shape in them: red. */
function filledMaterial(): ShaderMaterial {
  return notToon('marker', new ShaderMaterial({
    depthTest: false, depthWrite: false, blending: NoBlending,
    vertexShader: GRID_VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D shape;
      uniform vec4 box;
      uniform float square;
      void main() {
        float least = 1.0;
        for (int k = 0; k < 16; k++) {
          vec2 p = box.xy + (floor(gl_FragCoord.xy) + (vec2(k & 3, k >> 2) + 0.5) / 4.0) * square;
          if (all(lessThan(p, box.zw))) least = min(least, texelFetch(shape, ivec2(p), 0).x);
        }
        gl_FragColor = vec4(least < 1.0 ? 1.0 : 0.0, 0.0, 0.0, 1.0);
      }`,
  }));
}

/** Which empty squares see out, some way of eight: green. First to the edge, then to a square that does: past one corner. */
function openMaterial(edge: boolean): ShaderMaterial {
  return notToon('marker', new ShaderMaterial({
    depthTest: false, depthWrite: false, blending: NoBlending,
    vertexShader: GRID_VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D before;
      uniform vec4 box;
      uniform float square;
      void main() {
        ivec2 here = ivec2(gl_FragCoord.xy);
        ivec2 grid = min(ivec2(ceil((box.zw - box.xy) / square)), ivec2(${GRID}));
        if (any(greaterThanEqual(here, grid))) discard;
        vec2 now = texelFetch(before, here, 0).xy;
        for (int way = 0; way < 8 && now.x == 0.0 && now.y == 0.0; way++) {
          ivec2 go = ivec2(way < 3 ? 1 : way < 5 ? 0 : -1, way == 0 || way == 3 || way == 5 ? 1 : way == 1 || way == 6 ? 0 : -1);
          ivec2 p = here;
          for (int k = 0; k < ${GRID}; k++) {
            p += go;
            if (any(lessThan(p, ivec2(0))) || any(greaterThanEqual(p, grid))) { ${edge ? 'now.y = 1.0; ' : ''}break; }
            vec2 there = texelFetch(before, p, 0).xy;
            if (there.x > 0.0) break;
            if (there.y > 0.0) { now.y = 1.0; break; }
          }
        }
        gl_FragColor = vec4(now, 0.0, 1.0);
      }`,
  }));
}

function bandMaterial(shared: Record<string, { value: unknown }>): ShaderMaterial {
  return notToon('marker', new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    uniforms: {
      ...shared, near: { value: null }, deep: { value: null }, open: { value: null }, strip: { value: null },
      range: { value: new Vector2() }, span: { value: new Vector2() }, mist: { value: new Vector2() }, run: { value: new Vector3() }, ink: { value: new Vector3() }, slack: { value: 0 },
      offset: { value: 0 }, opacity: { value: 1 },
    },
    vertexShader: QUAD_VERTEX,
    fragmentShader: /* glsl */ `
      varying vec2 at;
      uniform sampler2D near, deep, strip, shape, open;
      uniform vec4 box;
      uniform float square;
      uniform vec2 size, range, span, mist;
      uniform vec3 run, ink;
      uniform float width, slack, offset, opacity;
      // Whether this empty place is outside the thing: whether the first wholly empty square met from it is.
      bool outside() {
        for (int k = 0; k < 10; k++) for (int way = 0; way < 8; way++) {
          vec2 go = vec2(way < 3 ? 1 : way < 5 ? 0 : -1, way == 0 || way == 3 || way == 5 ? 1 : way == 1 || way == 6 ? 0 : -1);
          vec2 p = at;
          bool clear = true;
          for (int j = 1; j <= k && clear; j++) {
            p += go * square * 0.25;
            clear = all(greaterThan(p, box.xy)) && all(lessThan(p, box.zw)) && texelFetch(shape, ivec2(p), 0).x == 1.0;
          }
          if (!clear) continue;
          vec2 there = texelFetch(open, ivec2((p - box.xy) / square), 0).xy;
          if (there.x == 0.0) return there.y > 0.0;
        }
        return false;
      }
      void main() {
        ivec2 here = ivec2(at);
        float best = 1e6, far = 1.0;
        for (int k = 0; k <= ${WIDEST}; k++) {
          if (float(k) > width + 1.0 || float(k * k) >= best) break;
          for (int way = -1; way <= 1; way += 2) {
            vec2 n = texelFetch(near, ivec2(here.x, clamp(here.y + k * way, int(box.y), int(box.w) - 1)), 0).xy;
            if (n.y == 1.0) continue;
            float d = n.x * 255.0;
            d = d * d + float(k * k);
            if (d < best) { best = d; far = n.y; }
          }
        }
        // In the shape, or further from it than the band is wide.
        if (best == 0.0 || best > 1e5) discard;
        // Something stands in front of the thing here: it hides this too.
        float thing = span.x + far * span.y;
        float line = clamp(ink.x / thing, ink.y, ink.z);
        for (int k = 0; k < 9; k++) {
          // Nor does it cover the black line round what stands there.
          vec2 by = k == 8 ? vec2(0.0) : vec2(cos(float(k) * 0.7854), sin(float(k) * 0.7854)) * line;
          float d = texelFetch(deep, clamp(ivec2(at + by), ivec2(0), ivec2(size) - 1), 0).x;
          if (range.x * range.y / (range.y - d * (range.y - range.x)) < thing - slack - span.y / 255.0) discard;
        }
        float from = sqrt(best);
        float cover = clamp(width + 1.0 - from, 0.0, 1.0) * clamp(from - line, 0.0, 1.0) * opacity;
        cover *= 1.0 - smoothstep(mist.x, mist.y, thing);
        if (cover <= 0.0 || !outside()) discard;
        gl_FragColor = vec4(texture2D(strip, vec2(dot(at, run.xy) + run.z + offset, 0.5)).rgb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * cover, cover);
      }`,
  }));
}

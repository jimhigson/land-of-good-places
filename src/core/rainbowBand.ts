import {
  AddEquation, BufferAttribute, BufferGeometry, CustomBlending, Fog, Frustum, Matrix4, Mesh, MinEquation, NearestFilter, NoBlending, OneFactor,
  OneMinusSrcAlphaFactor, PlaneGeometry, RGFormat, RedFormat, ShaderMaterial, Sphere, Vector2, Vector3, Vector4, WebGLRenderTarget,
  type BatchedMesh, type Camera, type Group, type InstancedMesh, type Material, type Object3D, type PerspectiveCamera, type Scene, type Side, type SkinnedMesh, type Texture, type WebGLRenderer,
} from 'three';
import { notToon } from '../art/style/notToon';
import { SWEEP_DIRECTION, rainbowPeriod, rainbowStripTexture } from '../art/effects/rainbowOutline';
import { BATCHED_AWAY_LAYER, isStaticBatch } from '../world/staticBatch';
import type { HighlightTarget } from '../world/highlight';
import { laidOf, noInkOf } from './inkLook';

/**
 * **The rainbow round what is about to be used** (GAME_DESIGN.md's HIGHLIGHT
 * RULE), drawn as the ink line is: from a picture, for the whole screen.
 *
 * Everything the lit thing is made of is drawn as one flat shape (how far away
 * it is, and nothing else), before anything touches the screen. The band is
 * every pixel within {@link BAND} of that shape and not in it, so it goes round
 * the outside of the whole thing and nowhere else, as wide far away as close
 * to. It is drawn after the solid things and under the ink, whose own black
 * line round the thing lies over its inner edge.
 *
 * Where something stands in front of the thing, it hides the band as it hides
 * the thing. With nothing lit, nothing here is drawn and no picture is kept.
 */

/** The band's width, as a share of half the screen's height. */
const BAND = 0.01;
/** The widest it can be, in pixels: what the shaders look across. */
const WIDEST = 24;
/** Frames with nothing lit before the pictures are let go. */
const KEEP_FRAMES = 120;

interface Lit { readonly targets: readonly HighlightTarget[]; readonly swell: number }
const lit = new Map<string, Lit>();

/** Lights `targets` for `owner`, instead of whatever it had lit. `swell` widens the band: 1 is its own width. */
export function lightUp(owner: string, targets: readonly HighlightTarget[], swell = 1): void {
  if (targets.length === 0) lit.delete(owner);
  else lit.set(owner, { targets, swell });
}

/** Where the colours have got to, in rainbows, and how strongly they are drawn. One for everything lit. */
export const rainbowSweep = { offset: 0, opacity: 1 };

const _view = /* @__PURE__ */ new Matrix4();
const _world = /* @__PURE__ */ new Matrix4();
const _frustum = /* @__PURE__ */ new Frustum();
const _sphere = /* @__PURE__ */ new Sphere();
const _at = /* @__PURE__ */ new Vector3();

type HiddenMaterial = (object: Object3D, geometry: BufferGeometry, side: Side) => ShaderMaterial;
interface Part { readonly object: Mesh; readonly geometry: BufferGeometry; readonly side: Side; readonly source: Material }

export class RainbowBand {
  /** How many things the last shape was drawn from, and their triangles. */
  drawn = 0;
  triangles = 0;
  private readonly quad = new PlaneGeometry(1, 1);
  private readonly material = bandMaterial();
  readonly mesh = new Mesh(this.quad, this.material);
  /** The shape's neighbourhood: how far along the row the nearest of it is. */
  readonly spread = new Mesh(this.quad, spreadMaterial());
  /** One of an instanced mesh, by itself. */
  private readonly single = new Mesh();
  /** What static batching draws for the thing (`world/staticBatch.ts`), whole. In the scene so that it is uploaded; the scene never draws it. */
  private readonly batched = new Map<Object3D, Mesh | null>();
  private readonly unseen = notToon('unseen', new ShaderMaterial({ visible: false }));
  private shape: WebGLRenderTarget | null = null;
  private near: WebGLRenderTarget | null = null;
  private readonly root: Group;
  private idle = 0;
  private showing: { target: HighlightTarget; period: number } | null = null;

  /** `root`: the pass's own group, which is in the scene while it draws. */
  constructor(root: Group) {
    this.root = root;
    this.mesh.name = 'rainbowBand';
    for (const mesh of [this.mesh, this.spread]) {
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.raycast = () => undefined;
      mesh.layers.enableAll();
    }
    this.mesh.visible = false;
    this.mesh.onBeforeRender = this.colour;
    this.root.add(this.mesh);
    const s = (this.spread.material as ShaderMaterial).uniforms;
    for (const name of ['box', 'size', 'width'] as const) s[name] = this.material.uniforms[name]!;
  }

  /** Before the scene is walked: whether anything in it is lit. */
  prepare(scene: Scene): void {
    let any = false;
    for (const { targets } of lit.values()) for (const { object } of targets) {
      if (!shownIn(object, scene)) continue;
      any = true;
      this.batchOf(object);
    }
    this.mesh.visible = any;
    for (const [object, batch] of this.batched) if (batch) batch.visible = any && shownIn(object, scene);
    this.idle = any ? 0 : this.idle + 1;
    if (this.idle === KEEP_FRAMES) this.letGo();
  }

  /** Draws the lit things' shape. Between the hidden picture and the screen; `hidden` is what the pass draws that with. */
  picture(renderer: WebGLRenderer, scene: Scene, camera: Camera, size: Vector2, deep: Texture, hidden: HiddenMaterial): void {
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
    for (const each of lit.values()) for (const target of each.targets) {
      if (!shownIn(target.object, scene)) continue;
      first ??= target;
      swell = Math.max(swell, each.swell);
      this.collect(target, camera, parts);
    }
    // Its place on the screen and its reach in depth, from its parts' spheres.
    let left = 1, bottom = 1, right = -1, top = -1, from = Infinity, to = 0, wide = 0;
    for (const { object, geometry } of parts) {
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      _sphere.copy((object as unknown as InstancedMesh).boundingSphere ?? geometry.boundingSphere!).applyMatrix4(_view.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld));
      // A bent arm reaches past the sphere it had at rest.
      const radius = _sphere.radius * ((object as unknown as SkinnedMesh).isSkinnedMesh ? 1.5 : 1);
      const { x, y } = _sphere.center;
      const away = -_sphere.center.z;
      from = Math.min(from, away - radius);
      to = Math.max(to, away + radius);
      wide = Math.max(wide, radius);
      if (away - radius < lens.near) { left = bottom = -1; right = top = 1; continue; }
      const edge = (at: number, scale: number, way: number): number => ((at + way * radius) * scale) / (away + (way * at < -radius ? radius : -radius));
      left = Math.min(left, edge(x, across, -1));
      right = Math.max(right, edge(x, across, 1));
      bottom = Math.min(bottom, edge(y, tall, -1));
      top = Math.max(top, edge(y, tall, 1));
    }
    from = Math.max(from, lens.near);
    const width = Math.min(BAND * (size.y / 2) * swell, WIDEST - 2);
    const u = this.material.uniforms;
    const box = u['box']!.value as Vector4;
    const pad = Math.ceil(width) + 2;
    box.set(
      Math.max(0, Math.floor(((left + 1) / 2) * size.x) - pad), Math.max(0, Math.floor(((bottom + 1) / 2) * size.y) - pad),
      Math.min(size.x, Math.ceil(((right + 1) / 2) * size.x) + pad), Math.min(size.y, Math.ceil(((top + 1) / 2) * size.y) + pad),
    );
    if (!first || parts.length === 0 || box.z <= box.x || box.w <= box.y) { box.set(0, 0, 0, 0); return; }

    const [shape, near] = this.sized(size);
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

    u['size']!.value.copy(size);
    u['width']!.value = width;
    const s = (this.spread.material as ShaderMaterial).uniforms;
    s['shape']!.value = shape.texture;
    renderer.setRenderTarget(near);
    (this.spread.material as ShaderMaterial).uniformsNeedUpdate = true;
    renderer.renderBufferDirect(camera, scene, this.quad, this.spread.material as Material, this.spread, null as never);

    u['near']!.value = near.texture;
    u['deep']!.value = deep;
    (u['range']!.value as Vector2).set(lens.near, lens.far);
    (u['span']!.value as Vector2).set(from, to - from);
    const fog = scene.fog instanceof Fog ? scene.fog : null;
    (u['mist']!.value as Vector2).set(fog?.near ?? 1e8, fog?.far ?? 1e9);
    // The colours run across the thing as they would on the thing: along one way of its own, about its own middle.
    if (this.showing?.target.object !== first.object || this.showing.target.instanceId !== first.instanceId) this.showing = { target: first, period: rainbowPeriod(Math.max(wide, (to - from) / 2)) };
    const world = placeOf(first);
    const middle = _at.setFromMatrixPosition(world).applyMatrix4(camera.matrixWorldInverse);
    const depth = Math.max(-middle.z, lens.near);
    const { x: mx, y: my } = middle;
    const way = _at.copy(SWEEP_DIRECTION).transformDirection(world).transformDirection(camera.matrixWorldInverse);
    const { period } = this.showing;
    (u['run']!.value as Vector3).set((way.x * depth) / (across * period), (way.y * depth) / (tall * period), -(way.x * mx + way.y * my) / period);
    // Metres across the band there, as far in front of the thing as the floor it stands on may be.
    u['slack']!.value = Math.max(0.35, (3 * width * depth) / ((size.y / 2) * tall));
  }

  /** The colours as they are now. Just before the band is drawn. */
  private readonly colour = (): void => {
    const u = this.material.uniforms;
    u['offset']!.value = rainbowSweep.offset;
    u['opacity']!.value = rainbowSweep.opacity;
    u['strip']!.value = rainbowStripTexture();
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

  private sized(size: Vector2): readonly [WebGLRenderTarget, WebGLRenderTarget] {
    const plain = { magFilter: NearestFilter, generateMipmaps: false, depthBuffer: false } as const;
    this.shape ??= new WebGLRenderTarget(size.x, size.y, { ...plain, minFilter: NearestFilter, format: RedFormat });
    this.near ??= new WebGLRenderTarget(size.x, size.y, { ...plain, minFilter: NearestFilter, format: RGFormat });
    for (const target of [this.shape, this.near]) if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
    return [this.shape, this.near];
  }

  letGo(): void {
    this.shape?.dispose();
    this.near?.dispose();
    this.shape = this.near = null;
    this.showing = null;
  }

  dispose(): void {
    this.letGo();
    for (const batch of this.batched.values()) batch?.geometry.dispose();
    this.batched.clear();
    this.quad.dispose();
    this.material.dispose();
    this.unseen.dispose();
    (this.spread.material as Material).dispose();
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
function placeOf({ object, instanceId }: HighlightTarget): Matrix4 {
  if (instanceId === undefined || !(object as InstancedMesh).isInstancedMesh) return object.matrixWorld;
  (object as InstancedMesh).getMatrixAt(instanceId, _world);
  return _world.premultiply(object.matrixWorld);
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
    uniforms: { shape: { value: null }, box: { value: null }, size: { value: null }, width: { value: null } },
    vertexShader: QUAD_VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D shape;
      uniform float width;
      varying vec2 at;
      void main() {
        ivec2 here = ivec2(at);
        ivec2 last = textureSize(shape, 0) - 1;
        gl_FragColor = vec4(1.0);
        for (int k = 0; k < ${WIDEST}; k++) {
          if (float(k) > width + 1.0) break;
          float near = min(texelFetch(shape, ivec2(max(here.x - k, 0), here.y), 0).x, texelFetch(shape, ivec2(min(here.x + k, last.x), here.y), 0).x);
          if (near < 1.0) { gl_FragColor = vec4(float(k) / 255.0, near, 0.0, 1.0); break; }
        }
      }`,
  }));
}

function bandMaterial(): ShaderMaterial {
  return notToon('marker', new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    uniforms: {
      near: { value: null }, deep: { value: null }, strip: { value: null }, box: { value: new Vector4() }, size: { value: new Vector2(1, 1) }, width: { value: 1 },
      range: { value: new Vector2() }, span: { value: new Vector2() }, mist: { value: new Vector2() }, run: { value: new Vector3() }, slack: { value: 0 },
      offset: { value: 0 }, opacity: { value: 1 },
    },
    vertexShader: QUAD_VERTEX,
    fragmentShader: /* glsl */ `
      varying vec2 at;
      uniform sampler2D near, deep, strip;
      uniform vec2 size, range, span, mist;
      uniform vec3 run;
      uniform float width, slack, offset, opacity;
      void main() {
        ivec2 here = ivec2(at);
        int last = textureSize(near, 0).y - 1;
        float best = 1e6, far = 1.0;
        for (int k = -${WIDEST}; k <= ${WIDEST}; k++) {
          if (abs(float(k)) > width + 1.0) continue;
          vec2 n = texelFetch(near, ivec2(here.x, clamp(here.y + k, 0, last)), 0).xy;
          if (n.y == 1.0) continue;
          float d = n.x * 255.0;
          d = d * d + float(k * k);
          if (d < best) { best = d; far = n.y; }
        }
        // In the shape, or further from it than the band is wide.
        if (best == 0.0 || best > 1e5) discard;
        float cover = clamp(width + 1.0 - sqrt(best), 0.0, 1.0) * opacity;
        // Something stands in front of the thing here: it hides this too.
        float thing = span.x + far * span.y;
        float d = texelFetch(deep, here, 0).x;
        if (range.x * range.y / (range.y - d * (range.y - range.x)) < thing - slack - span.y / 255.0) discard;
        cover *= 1.0 - smoothstep(mist.x, mist.y, thing);
        if (cover <= 0.0) discard;
        vec2 ndc = at / size * 2.0 - 1.0;
        gl_FragColor = vec4(texture2D(strip, vec2(dot(ndc, run.xy) + run.z + offset, 0.5)).rgb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * cover, cover);
      }`,
  }));
}

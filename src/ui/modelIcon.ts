import {
  Box3,
  Color,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  Line,
  LineLoop,
  LineSegments,
  Matrix4,
  Mesh,
  Object3D,
  OrthographicCamera,
  Points,
  Scene,
  Sprite,
  Vector3,
  WebGLRenderTarget,
  type BufferGeometry,
  type Material,
  type SpriteMaterial,
  type WebGLRenderer,
} from 'three';
import { isOutlineMesh } from '../art/style/materials';
import { PALETTE } from '../core/palette';
import { batchRecordOf, isStaticBatch } from '../world/staticBatch';

/**
 * **A picture of a real model, made from the model itself** (Jim, 19 December
 * 2026: *"the map buildings don't look like their real-world models … a flat
 * version of the real model is perfect"*, and the same day, of every icon in
 * the game: *"I think the best is to use our actual 3d models for all of these,
 * the emoji-style has only taken us so far."*).
 *
 * One owner for what a thing looks like: the model the game draws. A picture
 * made here cannot drift from it, because there is no second description to
 * drift — move the station's sign and the map's station moves its sign too.
 *
 * Any `Object3D` will do: a model fresh from its builder, or a live one
 * standing in the park. A live one is drawn **as it was built**, even after
 * `staticBatch.ts` has merged its still parts into tile-wide batches and taken
 * them out of its own group: each batch keeps a record of every mesh it merged,
 * and those are drawn here in their place. Nothing live is touched — the
 * picture is drawn from proxies that share the real geometry and materials.
 *
 * Rendered once into a render target on the game's own renderer (the
 * `library/reader/pagePictures.ts` precedent), read back, cropped to what is
 * painted, and handed over as a transparent canvas — for a 2D canvas
 * (`drawImage`) or the DOM (`dataUrl()` for an `<img>` or a CSS
 * `background-image`). {@link ModelIconCache} keeps each one, so a picture
 * costs one render for the life of the page.
 */

/** Where the camera stands: a bearing round the model and a tilt down onto it. */
export interface ModelIconView {
  /**
   * Bearing the camera looks **from**, radians, in the same sense as every yaw
   * in the game: 0 stands it out along +Z looking back down -Z, π/2 out along
   * +X. Measured in the model's own frame (`frame: 'model'`, the default — 0 is
   * the side its builder made as its front) or in the world's
   * (`frame: 'world'`).
   */
  readonly yaw: number;
  /** Tilt down onto the model, radians. 0 is a flat elevation, square to its front. */
  readonly pitch: number;
  /** What {@link yaw} is measured in. */
  readonly frame?: 'model' | 'world';
}

/** Straight at the model's own front, level: a flat elevation. */
export const FRONT_VIEW: ModelIconView = { yaw: 0, pitch: 0 };

/** A three-quarter view: round to its right and looking down a little — the classic toy-box shot. */
export const THREE_QUARTER_VIEW: ModelIconView = { yaw: (35 * Math.PI) / 180, pitch: (25 * Math.PI) / 180 };

export interface ModelIconOptions {
  /** Defaults to {@link FRONT_VIEW}. */
  readonly view?: ModelIconView;
  /** Pixels along the picture's longer side, before it is cropped to its paint. */
  readonly size: number;
  /**
   * The batches a live model's merged parts went into, if it is in a scene
   * that was batched — see {@link BatchedSources}. Found from the model's own
   * ancestors when left out; passed in when many pictures are made at once, so
   * the scene is walked for them once rather than once a picture.
   */
  readonly batched?: BatchedSources;
}

/** A finished picture. */
export interface ModelIcon {
  /** Transparent where the model is not, cropped to its paint. */
  readonly canvas: HTMLCanvasElement;
  /** Coverage at a picture pixel, 0 (nothing) to 255 (solid); 0 outside the picture. */
  alphaAt(x: number, y: number): number;
  /** The picture as a `data:` URL, made on first ask — for `<img src>` or a CSS `background-image`. */
  dataUrl(): string;
}

/** Keeps each picture once made, by a key the caller chooses. A `null` (nothing to draw) is kept too. */
export class ModelIconCache {
  private readonly icons = new Map<string, ModelIcon | null>();

  get(key: string, make: () => ModelIcon | null): ModelIcon | null {
    if (this.icons.has(key)) return this.icons.get(key) ?? null;
    const icon = make();
    this.icons.set(key, icon);
    return icon;
  }

  has(key: string): boolean {
    return this.icons.has(key);
  }

  clear(): void {
    this.icons.clear();
  }
}

type SourceRecord = NonNullable<ReturnType<typeof batchRecordOf>>['sources'][number];

/**
 * **Every mesh a static batch merged, under one top object**, by the parent it
 * was built under. A live park model's still parts are in here rather than in
 * its own group once `batchParkStatics` has run — taken out of the graph, or
 * left in it on a layer no camera draws.
 */
export class BatchedSources {
  private readonly detachedByParent = new Map<Object3D, SourceRecord[]>();
  private readonly merged = new Set<Object3D>();

  constructor(top: Object3D) {
    top.traverse((node) => {
      const record = batchRecordOf(node);
      if (!record) return;
      for (const source of record.sources) {
        this.merged.add(source.mesh);
        if (!source.detached) continue;
        const list = this.detachedByParent.get(source.parent);
        if (list) list.push(source);
        else this.detachedByParent.set(source.parent, [source]);
      }
    });
  }

  /** The top of the graph `model` hangs in: where its batches will be, if it has any. */
  static topOf(model: Object3D): Object3D {
    let top = model;
    while (top.parent) top = top.parent;
    return top;
  }

  /** Merged meshes taken out of the graph from under `parent`. */
  detachedFrom(parent: Object3D): readonly SourceRecord[] {
    return this.detachedByParent.get(parent) ?? [];
  }

  /** Whether `node` is a mesh a batch draws in its place. */
  isMerged(node: Object3D): boolean {
    return this.merged.has(node);
  }
}

/** Something three.js draws, as far as a picture is concerned. */
type Drawable = Object3D & { geometry?: BufferGeometry; material?: Material | Material[] };

/**
 * Every drawable thing in `model` as it was built, visible from `model` down
 * (the model's own `visible` is not asked: a park group can be out of the
 * picture only because she is indoors). Batch meshes are skipped and the meshes
 * they merged are taken instead, so nothing is drawn twice. **Its own outline is
 * left off** (`addOutline`): a picture shown as an icon has the icons' one
 * instead (`inkOutline.ts`), and two would be a line round a line.
 */
function drawablesOf(model: Object3D, batched: BatchedSources): Drawable[] {
  const found: Drawable[] = [];
  const visit = (node: Object3D, isRoot: boolean): void => {
    if (!isRoot && !node.visible) return;
    if (isStaticBatch(node)) return;
    const drawn = node.layers.isEnabled(0) || batched.isMerged(node);
    if (drawn && isDrawable(node) && !isOutlineMesh(node as unknown as Mesh)) found.push(node);
    for (const source of batched.detachedFrom(node)) if (source.mesh.visible && !isOutlineMesh(source.mesh as Mesh)) found.push(source.mesh);
    for (const child of node.children) visit(child, false);
  };
  visit(model, true);
  return found;
}

function isDrawable(node: Object3D): node is Drawable {
  const flags = node as Object3D & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean; isBatchedMesh?: boolean };
  if (flags.isBatchedMesh) return false;
  return Boolean(flags.isMesh || flags.isPoints || flags.isLine || flags.isSprite);
}

/** A stand-in for `node` at its world transform, sharing its geometry and materials. */
function proxyOf(node: Drawable): Object3D | null {
  const flags = node as Drawable & {
    isInstancedMesh?: boolean;
    isMesh?: boolean;
    isPoints?: boolean;
    isLineSegments?: boolean;
    isLineLoop?: boolean;
    isLine?: boolean;
    isSprite?: boolean;
  };
  const geometry = node.geometry;
  const material = node.material;
  let proxy: Object3D;
  if (flags.isSprite) {
    proxy = new Sprite(material as SpriteMaterial);
  } else if (!geometry || !material) {
    return null;
  } else if (flags.isInstancedMesh) {
    const source = node as unknown as InstancedMesh;
    const copy = new InstancedMesh(geometry, material, source.count);
    copy.instanceMatrix = source.instanceMatrix;
    copy.instanceColor = source.instanceColor;
    copy.count = source.count;
    proxy = copy;
  } else if (flags.isMesh) {
    const copy = new Mesh(geometry, material);
    const morphs = (node as unknown as Mesh).morphTargetInfluences;
    if (morphs) copy.morphTargetInfluences = morphs;
    proxy = copy;
  } else if (flags.isPoints) {
    proxy = new Points(geometry, material);
  } else if (flags.isLineSegments) {
    proxy = new LineSegments(geometry, material);
  } else if (flags.isLineLoop) {
    proxy = new LineLoop(geometry, material);
  } else if (flags.isLine) {
    proxy = new Line(geometry, material);
  } else {
    return null;
  }
  proxy.matrixAutoUpdate = false;
  proxy.matrixWorldAutoUpdate = false;
  proxy.matrix.copy(node.matrixWorld);
  proxy.matrixWorld.copy(node.matrixWorld);
  proxy.renderOrder = node.renderOrder;
  // The source's bounding sphere is in its own frame and may be stale; the
  // camera is framed on the whole model anyway, so nothing here is off screen.
  proxy.frustumCulled = false;
  return proxy;
}

const _corner = new Vector3();
const _box = new Box3();

/** Widens `bounds` (camera space) by every corner of `node`'s own bounding box. */
function boundIn(node: Drawable, toCamera: Matrix4, bounds: Box3): void {
  const instanced = node as Drawable & { isInstancedMesh?: boolean; isSprite?: boolean };
  if (instanced.isInstancedMesh) {
    const mesh = node as unknown as InstancedMesh;
    if (!mesh.boundingBox) mesh.computeBoundingBox();
    if (!mesh.boundingBox) return;
    _box.copy(mesh.boundingBox);
  } else if (instanced.isSprite) {
    _box.set(_corner.set(-0.5, -0.5, 0), new Vector3(0.5, 0.5, 0));
  } else {
    const geometry = node.geometry;
    if (!geometry) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return;
    _box.copy(geometry.boundingBox);
  }
  const m = new Matrix4().multiplyMatrices(toCamera, node.matrixWorld);
  for (let i = 0; i < 8; i += 1) {
    // flat-ok: the corners of a geometry's own local box, carried into camera space by the matrix below.
    _corner.set(i & 1 ? _box.max.x : _box.min.x, i & 2 ? _box.max.y : _box.min.y, i & 4 ? _box.max.z : _box.min.z);
    _corner.applyMatrix4(m);
    if (Number.isFinite(_corner.x) && Number.isFinite(_corner.y) && Number.isFinite(_corner.z)) bounds.expandByPoint(_corner);
  }
}

/** The biggest picture side rendered, pixels — a guard on a caller's typo, not a look. */
const MAX_SIZE = 2048;

/**
 * The park's daytime light, on the picture: the sun from over the viewer's
 * left shoulder, the cool fill from the far side, and the sky-and-grass
 * hemisphere — the three lights `DayNight` keeps, in the colours it keeps them
 * in, so a picture is the model in the park on a fine day.
 */
function addDaylight(scene: Scene, centre: Vector3, toCamera: Vector3, up: Vector3, right: Vector3, reach: number): void {
  const hemisphere = new HemisphereLight(PALETTE.ambientDay, PALETTE.grass, 1.1);
  hemisphere.position.copy(up);
  scene.add(hemisphere);
  const key = new DirectionalLight(PALETTE.sunDay, 2.2);
  key.position.copy(centre).addScaledVector(toCamera, reach).addScaledVector(up, reach * 1.2).addScaledVector(right, -reach * 0.7);
  key.target.position.copy(centre);
  scene.add(key, key.target);
  const fill = new DirectionalLight(PALETTE.skyDayBottom, 0.5);
  fill.position.copy(centre).addScaledVector(toCamera, -reach).addScaledVector(up, reach * 0.6).addScaledVector(right, reach);
  fill.target.position.copy(centre);
  scene.add(fill, fill.target);
}

/** linear 0..1 → sRGB 0..255. */
function encodeSrgb(linear: number): number {
  const c = linear <= 0 ? 0 : linear >= 1 ? 1 : linear;
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(s * 255);
}

const LINEAR_TO_SRGB = (() => {
  const table = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i += 1) table[i] = encodeSrgb(i / 255);
  return table;
})();

/** `model` lit and framed for its picture. */
interface Sitting {
  readonly scene: Scene;
  readonly camera: OrthographicCamera;
  readonly width: number;
  readonly height: number;
}

function sittingOf(model: Object3D, options: ModelIconOptions): Sitting | null {
  const view = options.view ?? FRONT_VIEW;
  const size = Math.max(1, Math.min(MAX_SIZE, Math.round(options.size)));
  model.updateWorldMatrix(true, true);
  const batched = options.batched ?? new BatchedSources(BatchedSources.topOf(model));
  const drawables = drawablesOf(model, batched);
  if (drawables.length === 0) return null;

  // The model's own frame: its up, and the bearing the camera looks from.
  const e = model.matrixWorld.elements;
  const up = new Vector3(e[4], e[5], e[6]).normalize();
  // flat-ok: a fallback for a degenerate matrix only; the up is otherwise the model's own.
  if (!Number.isFinite(up.x) || up.lengthSq() === 0) up.set(0, 1, 0);
  const bearing = new Vector3(Math.sin(view.yaw), 0, Math.cos(view.yaw));
  if ((view.frame ?? 'model') === 'model') bearing.transformDirection(model.matrixWorld);
  bearing.addScaledVector(up, -bearing.dot(up));
  if (bearing.lengthSq() < 1e-8) bearing.set(0, 0, 1).addScaledVector(up, -up.z);
  bearing.normalize();
  const toCamera = bearing.clone().multiplyScalar(Math.cos(view.pitch)).addScaledVector(up, Math.sin(view.pitch)).normalize();

  // A rough centre and reach, to stand the camera back far enough.
  const world = new Box3();
  for (const node of drawables) boundIn(node, new Matrix4(), world);
  if (world.isEmpty()) return null;
  const centre = world.getCenter(new Vector3());
  const reach = Math.max(1, world.getSize(new Vector3()).length());

  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, reach * 4);
  camera.up.copy(up);
  camera.position.copy(centre).addScaledVector(toCamera, reach * 2);
  camera.lookAt(centre);
  camera.updateMatrixWorld(true);

  // Framed on the model as the camera sees it.
  const framed = new Box3();
  for (const node of drawables) boundIn(node, camera.matrixWorldInverse, framed);
  if (framed.isEmpty()) return null;
  // flat-ok: camera-space extents of the picture (x across, y up the frame), not heights in the park.
  const pad = Math.max(framed.max.x - framed.min.x, framed.max.y - framed.min.y) * 0.02;
  camera.left = framed.min.x - pad;
  camera.right = framed.max.x + pad;
  // flat-ok: camera-space extents of the picture, as above.
  camera.bottom = framed.min.y - pad;
  // flat-ok: camera-space extents of the picture, as above.
  camera.top = framed.max.y + pad;
  camera.near = Math.max(0.001, -framed.max.z - pad);
  camera.far = -framed.min.z + pad;
  camera.updateProjectionMatrix();
  const spanX = camera.right - camera.left;
  const spanY = camera.top - camera.bottom;
  if (!(spanX > 0) || !(spanY > 0)) return null;
  const width = spanX >= spanY ? size : Math.max(1, Math.round((size * spanX) / spanY));
  const height = spanY >= spanX ? size : Math.max(1, Math.round((size * spanY) / spanX));

  const scene = new Scene();
  const right = new Vector3().crossVectors(up, toCamera).normalize();
  addDaylight(scene, centre, toCamera, up, right, reach);
  for (const node of drawables) {
    const proxy = proxyOf(node);
    if (proxy) scene.add(proxy);
  }
  scene.matrixWorldAutoUpdate = false;
  for (const child of scene.children) {
    if (child.matrixAutoUpdate) child.updateMatrixWorld(true);
  }

  return { scene, camera, width, height };
}

/**
 * Asks for the programs `model`'s picture is drawn with, and does not wait for
 * them: the browser links them beside everything else it is linking, where a
 * picture made straight away stands still for each. `model` must be kept until
 * its picture is made, or the programs go with it.
 */
export function compileModelIcon(renderer: WebGLRenderer, model: Object3D, options: ModelIconOptions): void {
  const sitting = sittingOf(model, options);
  if (!sitting) return;
  // Into a target like the picture's own: what a program writes to is part of it.
  const target = new WebGLRenderTarget(1, 1, { samples: 4 });
  const previousTarget = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(target);
    renderer.compile(sitting.scene, sitting.camera);
  } finally {
    renderer.setRenderTarget(previousTarget);
    target.dispose();
    sitting.scene.clear();
  }
}

/**
 * **Renders `model` once, orthographically, and answers its picture** — or
 * `null` if it has nothing to draw. Restores everything it changes on the
 * renderer, and changes nothing on the model.
 */
export function renderModelIcon(renderer: WebGLRenderer, model: Object3D, options: ModelIconOptions): ModelIcon | null {
  const sitting = sittingOf(model, options);
  if (!sitting) return null;
  const { scene, camera, width, height } = sitting;
  const target = new WebGLRenderTarget(width, height, { samples: 4 });
  const previousTarget = renderer.getRenderTarget();
  const previousClear = renderer.getClearColor(new Color());
  const previousAlpha = renderer.getClearAlpha();
  const pixels = new Uint8Array(width * height * 4);
  try {
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  } finally {
    renderer.setRenderTarget(previousTarget);
    renderer.setClearColor(previousClear, previousAlpha);
    target.dispose();
    // The proxies own nothing: geometry and materials are the model's.
    scene.clear();
  }

  // GL's rows run bottom-up, a canvas's top-down; linear to sRGB; and the
  // painted extent, to crop to.
  let left = width;
  let rightmost = -1;
  let top = height;
  let bottom = -1;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const row = width * 4;
  for (let y = 0; y < height; y += 1) {
    const from = (height - 1 - y) * row;
    const to = y * row;
    for (let x = 0; x < width; x += 1) {
      const i = x * 4;
      const alpha = pixels[from + i + 3] ?? 0;
      if (alpha === 0) continue;
      if (alpha === 255) {
        rgba[to + i] = LINEAR_TO_SRGB[pixels[from + i] ?? 0] ?? 0;
        rgba[to + i + 1] = LINEAR_TO_SRGB[pixels[from + i + 1] ?? 0] ?? 0;
        rgba[to + i + 2] = LINEAR_TO_SRGB[pixels[from + i + 2] ?? 0] ?? 0;
      } else {
        // An edge the multisample resolve blended with the clear: premultiplied,
        // so the alpha is divided back out before encoding.
        const a = alpha / 255;
        rgba[to + i] = encodeSrgb((pixels[from + i] ?? 0) / 255 / a);
        rgba[to + i + 1] = encodeSrgb((pixels[from + i + 1] ?? 0) / 255 / a);
        rgba[to + i + 2] = encodeSrgb((pixels[from + i + 2] ?? 0) / 255 / a);
      }
      rgba[to + i + 3] = alpha;
      if (x < left) left = x;
      if (x > rightmost) rightmost = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (rightmost < 0) return null;

  const cropW = rightmost - left + 1;
  const cropH = bottom - top + 1;
  const canvas = document.createElement('canvas');
  canvas.width = cropW;
  canvas.height = cropH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('modelIcon: no 2D context to paint a picture into');
  const image = ctx.createImageData(cropW, cropH);
  const alpha = new Uint8Array(cropW * cropH);
  for (let y = 0; y < cropH; y += 1) {
    const from = ((top + y) * width + left) * 4;
    image.data.set(rgba.subarray(from, from + cropW * 4), y * cropW * 4);
    for (let x = 0; x < cropW; x += 1) alpha[y * cropW + x] = rgba[from + x * 4 + 3] ?? 0;
  }
  ctx.putImageData(image, 0, 0);

  let url: string | null = null;
  return {
    canvas,
    alphaAt(x: number, y: number): number {
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      if (ix < 0 || iy < 0 || ix >= cropW || iy >= cropH) return 0;
      return alpha[iy * cropW + ix] ?? 0;
    },
    dataUrl(): string {
      url ??= canvas.toDataURL('image/png');
      return url;
    },
  };
}

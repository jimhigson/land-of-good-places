import {
  Camera, LinearFilter, Matrix4, Mesh, MeshToonMaterial, SRGBColorSpace, Sphere, Vector4, WebGLRenderTarget,
  type BatchedMesh, type BufferGeometry, type InstancedMesh, type Material, type Object3D, type Scene, type WebGLRenderer,
} from 'three';
import { laidOf, noInkOf } from '../../core/inkLook';

/**
 * **What the pool shows upside down**: the few things standing by it, drawn
 * once more into a small picture, as if from under the water.
 *
 * It is taken inside the frame's own drawing, from the list of what that frame
 * draws and under its lights, as the ink line's hidden picture is
 * (`core/inkPass.ts`). So nothing is gone through twice, and no shader is made
 * for it: the mirroring is all in the projection, and the target is encoded as
 * the screen is, so every material draws with the program it already has.
 */

/** The picture's size, and so its memory: twice this, times four bytes, with its depth. */
export const MIRROR_WIDE = 256;
export const MIRROR_TALL = 160;
export const MIRROR_BYTES = MIRROR_WIDE * MIRROR_TALL * 8;

/** Bigger round than this and it is not a thing by the pool but the ground, or a whole crowd in one draw. */
const WIDEST = 5;
/** The most it draws. */
const MOST = 60;
/** What is further over the water than this is not in it, metres. */
const TALL = 14;
/** Fewer pixels across the screen than the first and the pool shows only sky; by the second it shows all. */
const SMALL = [70, 130] as const;

const _sphere = /* @__PURE__ */ new Sphere();
const _corner = /* @__PURE__ */ new Vector4();
const _full = /* @__PURE__ */ new Matrix4();
const _flip = /* @__PURE__ */ new Matrix4();
const _crop = /* @__PURE__ */ new Matrix4();
const _other = /* @__PURE__ */ new Matrix4();
const _up = /* @__PURE__ */ new Vector4();

export class PoolMirror {
  /** The pool's own frame to the picture. */
  readonly matrix = new Matrix4();
  /** How many things the last picture drew. */
  drawn = 0;
  /** Triangles in them. */
  triangles = 0;

  private target: WebGLRenderTarget | null = null;
  private readonly eye = new Camera();
  private readonly level: number;
  private readonly radius: number;

  /** `level`: how high the water stands in the pool's own frame. */
  constructor(level: number, radius: number) {
    this.level = level;
    this.radius = radius;
    this.eye.matrixAutoUpdate = false;
  }

  get texture(): WebGLRenderTarget['texture'] {
    return this.sized().texture;
  }

  /**
   * How much of the pool there is to see, 0 to 1, and where: 0 is none of it on
   * the screen, or too little to make anything out. `frame` is its group's matrix.
   */
  look(camera: Camera, frame: Matrix4, pixelsWide: number): number {
    _full.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(frame);
    let [left, right, low, high] = [1, -1, 1, -1];
    for (let k = 0; k < 16; k += 1) {
      const turn = (k / 16) * Math.PI * 2;
      _corner.set(Math.cos(turn) * this.radius * 1.02, this.level, Math.sin(turn) * this.radius * 1.02, 1).applyMatrix4(_full);
      if (_corner.w <= 0.01) return 0;
      const [x, y] = [_corner.x / _corner.w, _corner.y / _corner.w];
      left = Math.min(left, x);
      right = Math.max(right, x);
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    const across = ((right - left) * pixelsWide) / 2;
    [left, right, low, high] = [Math.max(left, -1), Math.min(right, 1), Math.max(low, -1), Math.min(high, 1)];
    if (left >= right || low >= high) return 0;
    // Only that part of the screen, and left for right: a mirror turns a thing inside out, and this turns it back.
    const [wide, tall] = [2 / (right - left), 2 / (high - low)];
    _crop.set(-wide, 0, 0, (wide * (left + right)) / 2, 0, tall, 0, (-tall * (low + high)) / 2, 0, 0, 1, 0, 0, 0, 0, 1);
    return Math.min(1, Math.max(0, (across - SMALL[0]) / (SMALL[1] - SMALL[0])));
  }

  /** Takes the picture, from inside the frame's own drawing. After {@link look}. */
  draw(renderer: WebGLRenderer, scene: Scene, camera: Camera, frame: Matrix4, water: Object3D): void {
    const { eye, level } = this;
    const view = camera.matrixWorldInverse;
    // What the eye sees by way of the water: the same view of a park turned over about it.
    _flip.makeScale(1, -1, 1);
    _flip.elements[13] = 2 * level;
    const turned = _full.multiplyMatrices(view, frame).multiply(_flip).multiply(_other.copy(frame).invert()).multiply(camera.matrixWorld);
    eye.matrixWorldInverse.copy(view);
    eye.matrixWorld.copy(camera.matrixWorld);
    eye.projectionMatrix.multiplyMatrices(_crop, camera.projectionMatrix).multiply(turned);
    // Nearness is height over the water: what is under it is cut off, and along
    // any one look at the mirror the nearer thing is the lower.
    _up.set(0, 1, 0, -level).applyMatrix4(_other.multiplyMatrices(view, frame).invert().transpose());
    const p = eye.projectionMatrix.elements;
    const flat = p[3] === 0 && p[7] === 0 && p[11] === 0;
    const near = flat ? 2 / TALL : 1.2;
    p[2] = _up.x * near - p[3]!;
    p[6] = _up.y * near - p[7]!;
    p[10] = _up.z * near - p[11]!;
    p[14] = _up.w * near - p[15]!;
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    this.matrix.copy(HALVED).multiply(eye.projectionMatrix).multiply(view).multiply(frame);

    const before = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.sized());
    renderer.setClearAlpha(0);
    renderer.clear(true, true, false);
    this.drawn = this.triangles = 0;
    _full.multiplyMatrices(eye.projectionMatrix, view);
    const list = renderer.renderLists.get(scene, 0);
    for (const queue of [list.opaque, list.transparent]) {
      for (const item of queue) {
        const { object, geometry, material, group } = item as unknown as { object: Object3D; geometry: BufferGeometry; material: Material; group: never };
        if (this.drawn >= MOST) break;
        if (!(material instanceof MeshToonMaterial) || !(object as Mesh).isMesh || object.parent === water || object === water) continue;
        if (noInkOf(material) !== null || laidOf(material) !== null) continue;
        const sphere = (object as InstancedMesh).isInstancedMesh ? (object as InstancedMesh).boundingSphere : geometry.boundingSphere;
        if (!sphere || !this.inIt(_sphere.copy(sphere).applyMatrix4(object.matrixWorld))) continue;
        object.modelViewMatrix.multiplyMatrices(view, object.matrixWorld);
        object.normalMatrix.getNormalMatrix(object.modelViewMatrix);
        if ((object as BatchedMesh).isBatchedMesh) object.onBeforeRender(renderer, scene, eye, geometry, material, group);
        renderer.renderBufferDirect(eye, scene, geometry, material, object, group);
        this.drawn += 1;
        this.triangles += ((geometry.index ?? geometry.getAttribute('position')).count / 3) * ((object as InstancedMesh).count ?? 1);
      }
    }
    renderer.setClearAlpha(alpha);
    renderer.setRenderTarget(before);
  }

  /** Whether any of a thing this big is in the picture: over the water, and not off its sides. */
  private inIt({ center, radius }: Sphere): boolean {
    if (radius > WIDEST) return false;
    const e = _full.elements;
    _corner.set(center.x, center.y, center.z, 1).applyMatrix4(_full);
    if (_corner.w <= 0) return false;
    const reach = (row: number): number => radius * Math.hypot(e[row]!, e[4 + row]!, e[8 + row]!);
    return Math.abs(_corner.x) - reach(0) < _corner.w && Math.abs(_corner.y) - reach(1) < _corner.w && _corner.z + reach(2) > -_corner.w && _corner.z - reach(2) < _corner.w;
  }

  private sized(): WebGLRenderTarget {
    if (!this.target) {
      this.target = new WebGLRenderTarget(MIRROR_WIDE, MIRROR_TALL, { minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, colorSpace: SRGBColorSpace, internalFormat: 'RGBA8' });
      this.target.texture.name = 'pool-mirror';
      // As the suite's telly does (`hotel/tv/SuiteTv.ts`): drawn into as the screen is, by the same programs.
      (this.target as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    }
    return this.target;
  }

  dispose(): void {
    this.target?.dispose();
    this.target = null;
  }
}

/** From −1..1 to 0..1. */
const HALVED = /* @__PURE__ */ new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

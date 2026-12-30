import { Box3, Frustum, Matrix4, Sphere, type Camera, type Object3D, type Scene, type WebGLRenderer } from 'three';
import { ModelFade } from '../art/style/modelFade';
import { ShaderWarmup, type WarmLighting } from '../boot/shaderWarmup';

/**
 * **How everything that comes late comes into the picture** (Jim, 30 Dec 2026:
 * *"When items lazy load they should fade in if visible"*). The one way: put
 * the thing where it belongs, then {@link arrive} it.
 *
 * It is kept out of sight while its shaders and pictures are made ready, a
 * little each frame, so that its first frame costs no more than any other.
 * Then, if it is in the picture, it is dissolved in over {@link FADE_SECONDS}
 * with its ink line, its shadow from half way ({@link ModelFade}, `entire`); if it is not,
 * it is simply there. Nothing of the fade is left on it afterwards.
 *
 * Where something stands in for it until then, the new thing is drawn whole
 * inside its stand-in, and the stand-in is dissolved off it: there is never a
 * moment with neither.
 *
 * What is solid about it is not this file's: that is there from the start.
 */
export const FADE_SECONDS = 0.5;
/** Of a frame, for making a late thing ready. */
const READY_BUDGET_MS = 1.5;

interface Coming {
  readonly root: Object3D;
  /** Of `root` as it comes, or of what stands in for it as that goes. */
  readonly fade: ModelFade;
  readonly how: ArrivingHow;
  /** What is still to be made ready: the thing as it is, then what fades as it is while it does. `null` before it is begun. */
  work: ShaderWarmup[] | null;
  /** Seconds into the fade; −1 while it is made ready. */
  into: number;
}

export interface ArrivingHow {
  /** What has been drawn in its place: as big as it or a little bigger, and hidden once `root` is whole. */
  readonly inPlaceOf?: Object3D;
  /** Not until this is so is it made ready: pictures still being read. */
  readonly when?: () => boolean;
  /** It is there, whole, and nothing of the fade is left. */
  readonly then?: () => void;
}

const byScene = new WeakMap<Object3D, Arrivals>();

const topOf = (object: Object3D): Object3D => {
  let top = object;
  while (top.parent) top = top.parent;
  return top;
};

/** `root` has just been put into the scene, late. In a scene nobody watches it is simply there. */
export function arrive(root: Object3D, how: ArrivingHow = {}): void {
  const arrivals = byScene.get(topOf(root));
  if (arrivals) arrivals.add(root, how);
  else there(root, how);
}

function there(root: Object3D, how: ArrivingHow): void {
  root.visible = true;
  if (how.inPlaceOf) how.inPlaceOf.visible = false;
  how.then?.();
}

export class Arrivals {
  private readonly renderer: WebGLRenderer;
  private readonly scene: Scene;
  private readonly camera: () => Camera;
  private readonly lightings: () => readonly WarmLighting[];
  private readonly coming: Coming[] = [];

  /** `camera`: the one the next frame is drawn through. */
  constructor(renderer: WebGLRenderer, scene: Scene, camera: () => Camera, lightings: () => readonly WarmLighting[] = () => []) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.lightings = lightings;
    byScene.set(scene, this);
  }

  /** How many are on their way in. */
  get count(): number {
    return this.coming.length;
  }

  add(root: Object3D, how: ArrivingHow = {}): void {
    // A stand-in goes as it would have come: the same fade, the other way.
    this.coming.push({ root, how, fade: new ModelFade(how.inPlaceOf ?? root, undefined, true), work: null, into: -1 });
    root.visible = false;
  }

  /** Once a frame, after everything has moved and before it is drawn. `dt` is real time: the park's own may be stopped. */
  update(dt: number): void {
    for (let i = this.coming.length - 1; i >= 0; i -= 1) {
      const one = this.coming[i]!;
      if (topOf(one.root) !== this.scene) {
        // Taken away again, or in a room she has left: nothing to see come.
        if (one.root.parent === null || one.into >= 0) this.finish(i);
        continue;
      }
      if (one.into < 0) {
        if (!this.ready(one)) continue;
        if (!this.inPicture(one.root)) {
          this.finish(i);
          continue;
        }
        one.into = 0;
        one.root.visible = true;
        one.fade.set(one.how.inPlaceOf ? 0.999 : 0.001);
        continue;
      }
      // One long frame is not the whole of the fade.
      one.into += Math.min(dt, 0.05);
      const come = one.into / FADE_SECONDS;
      if (come >= 1) this.finish(i);
      else one.fade.set(one.how.inPlaceOf ? 1 - come : come);
    }
  }

  dispose(): void {
    for (let i = this.coming.length - 1; i >= 0; i -= 1) this.finish(i);
    byScene.delete(this.scene);
  }

  private finish(index: number): void {
    const [one] = this.coming.splice(index, 1);
    one!.fade.dispose();
    there(one!.root, one!.how);
  }

  /** A share of what is left to do before `one` can be drawn at no cost; true when there is none. */
  private ready(one: Coming): boolean {
    if (!one.work) {
      if (one.how.when && !one.how.when()) return false;
      const made = (only: Object3D): ShaderWarmup => new ShaderWarmup(this.renderer, this.scene, this.camera(), { only, lightings: this.lightings(), ink: true, shadows: true, finish: true });
      one.work = [made(one.root), made(one.how.inPlaceOf ?? one.root)];
    }
    const left = one.work;
    const work = left[0];
    if (!work) return true;
    const step = (): void => {
      if (work.advance(READY_BUDGET_MS)) left.shift();
    };
    if (left.length === 1) one.fade.during(step);
    else step();
    return left.length === 0;
  }

  private inPicture(root: Object3D): boolean {
    for (let at: Object3D | null = root.parent; at; at = at.parent) if (!at.visible) return false;
    const camera = this.camera();
    root.updateWorldMatrix(true, true);
    _box.setFromObject(root);
    if (_box.isEmpty()) return false;
    _view.setFromProjectionMatrix(_matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    return _view.intersectsSphere(_box.getBoundingSphere(_ball));
  }
}

const _box = new Box3();
const _ball = new Sphere();
const _matrix = new Matrix4();
const _view = new Frustum();

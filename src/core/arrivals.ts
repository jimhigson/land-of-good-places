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
 * What is solid about it is not this file's: that is there from the start.
 */
export const FADE_SECONDS = 0.5;
/** Of a frame, for making a late thing ready. */
const READY_BUDGET_MS = 1.5;

interface Coming {
  readonly root: Object3D;
  readonly fade: ModelFade;
  /** What is still to be made ready: the thing as it is, then as it is while it fades. */
  readonly work: ShaderWarmup[];
  /** Seconds into the fade; −1 while it is made ready. */
  into: number;
}

const byScene = new WeakMap<Object3D, Arrivals>();

const topOf = (object: Object3D): Object3D => {
  let top = object;
  while (top.parent) top = top.parent;
  return top;
};

/** `root` has just been put into the scene, late. In a scene nobody watches it is simply there. */
export function arrive(root: Object3D): void {
  byScene.get(topOf(root))?.add(root);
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

  add(root: Object3D): void {
    const options = { only: root, lightings: this.lightings(), ink: true, shadows: true, finish: true };
    this.coming.push({
      root,
      fade: new ModelFade(root, undefined, true),
      work: [new ShaderWarmup(this.renderer, this.scene, this.camera(), options), new ShaderWarmup(this.renderer, this.scene, this.camera(), options)],
      into: -1,
    });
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
        one.fade.set(0.001);
        continue;
      }
      // One long frame is not the whole of the fade.
      one.into += Math.min(dt, 0.05);
      if (one.into >= FADE_SECONDS) this.finish(i);
      else one.fade.set(Math.max(0.001, one.into / FADE_SECONDS));
    }
  }

  dispose(): void {
    for (let i = this.coming.length - 1; i >= 0; i -= 1) this.finish(i);
    byScene.delete(this.scene);
  }

  private finish(index: number): void {
    const [one] = this.coming.splice(index, 1);
    one!.fade.dispose();
    one!.root.visible = true;
  }

  /** A share of what is left to do before `one` can be drawn at no cost; true when there is none. */
  private ready(one: Coming): boolean {
    const work = one.work[0];
    if (!work) return true;
    const step = (): void => {
      if (work.advance(READY_BUDGET_MS)) one.work.shift();
    };
    if (one.work.length === 1) one.fade.during(step);
    else step();
    return one.work.length === 0;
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

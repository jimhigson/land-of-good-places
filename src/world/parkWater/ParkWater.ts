import { Vector2, Vector3, Vector4, type Camera, type Mesh, type Object3D, type Scene, type WebGLRenderer } from 'three';
import { WaterMirror, type PoolView } from './mirror';

/**
 * **The one owner of what the park's open water reflects**: the fountain's pool
 * and all of the log flume's. Each is a {@link WaterBody}; this asks each, every
 * frame, how much of it is on the screen, tells them all of the same sky, moon
 * and lights, and gives the one mirrored picture (`mirror.ts`) to whichever
 * pool fills the most of it. So there is never a second picture in a frame,
 * nor any with no pool to be seen.
 */

/** `?pool=`: `off` with none of this, `sky` with no picture of things, `mirror` the whole of it. */
export type WaterLook = 'off' | 'sky' | 'mirror';
export function waterLookAsked(): WaterLook {
  const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('pool');
  return asked === 'off' || asked === 'sky' ? asked : 'mirror';
}

/** What water needs to know of the park, by the very objects that hold it. */
export interface WaterSurroundings {
  /** The sky's own (`Sky.uniforms`). */
  readonly sky: Readonly<Record<string, { value: unknown }>>;
  /** The way to the sun or moon, whichever is the brighter now, and how bright. */
  readonly shining: () => { readonly from: Readonly<Vector3>; readonly colour: { readonly r: number; readonly g: number; readonly b: number }; readonly strength: number };
  /** Rain, 0 to 1. */
  readonly rain: () => number;
  /** Her feet, and everybody else's on foot, in the world. */
  readonly her: () => Readonly<Vector3> | null;
  readonly others: () => Iterable<Readonly<Vector3>>;
}

/** The uniforms every reflecting water shares: the very same objects. */
export interface SharedUniforms {
  readonly waterShineFrom: { value: Vector3 };
  readonly waterShine: { value: Vector3 };
  readonly waterMirror: { value: unknown };
  readonly [sky: string]: { value: unknown };
}

export interface WaterBody {
  readonly surface: Mesh;
  /** Before its shader is made. */
  join(shared: SharedUniforms, around: WaterSurroundings): void;
  update(dt: number, elapsed: number): void;
  /** How much of the picture it fills, 0 to 1: 0 is not on it, or too small to make anything out. */
  look(camera: Camera, pixels: Readonly<Vector2>): number;
  /** Whether it can have the mirror, and what else is to be drawn in it, though it be large; and what is not, while the device is behind. */
  readonly mirrors: { readonly frame: Object3D; readonly level: number; readonly view: PoolView; readonly sharp: number; readonly most: number; readonly spares: ((object: Object3D) => boolean) | null; readonly also: (object: Object3D) => boolean } | null;
  /** This frame's own drawing is next, with the mirror's picture or without. */
  show(mirror: WaterMirror | null): void;
}

const _viewport = /* @__PURE__ */ new Vector4();

/** A pool must fill this much more of the picture than the one with the mirror to take it. */
const TAKES = 1.4;

export class ParkWater {
  readonly mirror = new WaterMirror();
  readonly look: WaterLook;
  /** The device is behind with its frames (`core/adaptiveResolution.ts`): pools leave out what they can spare. */
  strained = false;
  private readonly bodies: WaterBody[] = [];
  private readonly surfaces = new Set<Object3D>();
  private readonly around: WaterSurroundings;
  private readonly shared: SharedUniforms;
  private readonly pixels = new Vector2();
  private holder: WaterBody | null = null;

  constructor(around: WaterSurroundings, bodies: readonly WaterBody[]) {
    this.around = around;
    this.look = waterLookAsked();
    const { sky } = around;
    this.shared = {
      // The sky's own uniforms, not copies: they are right whatever it does.
      uTopColour: sky['uTopColour']!,
      uBottomColour: sky['uBottomColour']!,
      uHorizonColour: sky['uHorizonColour']!,
      uStarStrength: sky['uStarStrength']!,
      // flat-ok: only its first value: set before every drawing
      waterShineFrom: { value: new Vector3(0, 1, 0) },
      waterShine: { value: new Vector3() },
      waterMirror: { value: this.mirror.texture },
    };
    for (const body of bodies) this.add(body);
  }

  /** One more: a room's, furnished later. */
  add(body: WaterBody): void {
    if (this.look === 'off') return;
    body.join(this.shared, this.around);
    this.bodies.push(body);
    this.surfaces.add(body.surface);
  }

  update(dt: number, elapsed: number): void {
    for (const body of this.bodies) body.update(dt, elapsed);
  }

  /** From inside the frame's own drawing and before the screen is touched (`InkPass.render`'s backdrop). */
  beforeScreen(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
    if (this.bodies.length === 0) return;
    // How big this picture is on the page: the whole canvas, or this view's part of it (`core/pictureView.ts`).
    renderer.getViewport(_viewport);
    this.pixels.set(_viewport.z, _viewport.w);
    let [most, best, held] = [0, null as WaterBody | null, 0];
    let any = false;
    for (const body of this.bodies) {
      const fills = drawn(body.surface) ? body.look(camera, this.pixels) : 0;
      if (fills > 0) any = true;
      if (!body.mirrors) continue;
      if (body === this.holder) held = fills;
      if (fills > most) [most, best] = [fills, body];
    }
    this.holder = held > 0 && most < held * TAKES ? this.holder : best;
    if (!any) return;
    const { from, colour, strength } = this.around.shining();
    this.shared.waterShineFrom.value.copy(from);
    this.shared.waterShine.value.set(colour.r, colour.g, colour.b).multiplyScalar(strength);
    const holder = this.look === 'mirror' ? this.holder : null;
    if (holder?.mirrors) this.mirror.size(holder.mirrors.sharp, holder.mirrors.sharp > 1 && this.pixels.y > this.pixels.x).draw(renderer, scene, camera, holder.mirrors.frame.matrixWorld, holder.mirrors, this.surfaces, holder.mirrors.also, holder.mirrors.most, this.strained ? holder.mirrors.spares : null);
    for (const body of this.bodies) body.show(body === holder ? this.mirror : null);
  }

  dispose(): void {
    this.mirror.dispose();
  }
}

function drawn(object: Object3D): boolean {
  for (let at: Object3D | null = object; at; at = at.parent) if (!at.visible) return false;
  return true;
}

import { MathUtils, Matrix4, PerspectiveCamera, Quaternion, Vector3, type Object3D, type OrthographicCamera } from 'three';
import { smoothstep } from '../core/mathUtils';
import type { ArmRig } from './phoneArm';

/**
 * **A selfie from her seat** — Jim, 30 Dec 2026: *"the selfie button should stay live on most rides"*.
 *
 * The ride goes on: nothing of it is asked to wait, and wherever it carries her the lens, the phone and the
 * view go too, measured afresh from her on every frame. The ride's own camera goes on underneath
 * (`Game.ownView`), so what the view comes back to is wherever that has got to.
 */
export interface RideSeat {
  /**
   * What she is seen by before it and after: through her own `eyes`, from `outside`, or by a show that cuts
   * from picture to picture, and so may be cut from and to.
   */
  readonly from: 'eyes' | 'outside' | 'show';
  /** She turns this far to the lens, degrees; and it is held this far below the way she faces, degrees. */
  readonly turn?: number;
  readonly low?: number;
  /** From her face to the lens, metres at her full size. */
  readonly reach?: number;
  /** The lens looks up over her head by this much, degrees. */
  readonly up?: number;
  /** …and this far to her outer side, away from what is behind her and towards it, degrees, on the side she turns by. */
  readonly aside?: number;
  /** She is still in it. */
  holding(): boolean;
  /** It is over: the ride's own view as it was. Told once. */
  over?(): void;
  /** When the flash is to go, seconds from the start and no sooner than `earliest`, for what is in the sky by then; `her`: where her face is across the picture. */
  flashAt?(earliest: number, lens: PerspectiveCamera, her: number): number;
  /** Whoever else on it `blocks` says is in the way, by the middle of her head, is not drawn; `null`: everybody is. */
  makeRoom?(blocks: ((head: Vector3) => boolean) | null): void;
  /** Everything that must be in the photo for {@link SelfieHost.taken} to hear of it, shown or not. */
  sky?(shown: boolean): void;
}

/** As much of her as a selfie poses: her, or the driver who is her in a game of its own. */
export interface SelfieSubject {
  readonly group: Object3D;
  /** Her feet. */
  readonly position: Readonly<Vector3>;
  readonly model: ArmRig & {
    readonly root: Object3D;
    readonly wheelchair: { readonly out: boolean } | null;
    setExpression(face: 'happy' | 'neutral'): void;
  };
  readonly stringHand: number;
  readonly umbrella: number;
}

/** Each ride's own way of holding the phone. */
export type RideKind = 'skyride' | 'train' | 'balloon' | 'ferris' | 'big' | 'slide' | 'race' | 'tortoise' | 'parachute' | 'dodgems' | 'fireworks';
export const RIDE_LENSES: Readonly<Record<RideKind, Pick<RideSeat, 'from' | 'turn' | 'low' | 'reach' | 'up' | 'aside'>>> = {
  skyride: { from: 'eyes' },
  train: { from: 'eyes' },
  balloon: { from: 'eyes' },
  ferris: { from: 'eyes' },
  big: { from: 'eyes' },
  slide: { from: 'outside', low: 32, reach: 1.25 },
  race: { from: 'outside' },
  tortoise: { from: 'outside' },
  parachute: { from: 'outside' },
  dodgems: { from: 'outside' },
  // Her back to them, but not so squarely that her head is in front; and round to the side away from her neighbour.
  fireworks: { from: 'show', turn: -132, reach: 1.25, low: 8, up: 8, aside: 12 },
};

/** How quickly the lens follows her head as she leans about in her seat, a second. */
const STEADY = 7;
/** Seen through her own eyes, her face is drawn from this far off, metres, and the phone up to this near. */
const FACE_FROM = 0.8;
const PHONE_NEAR = 0.3;
/** Shares of the way in from her eyes: looking ahead along her arm, out along it, and round to look back. */
const AHEAD = 0.42;
const OUT = { from: 0.34, to: 0.8 } as const;
const ROUND = 0.62;

/** Where her face is in the ride's frame of her, and which way it looks, without every nod of it. */
export class SeatFrame {
  readonly face = new Vector3();
  readonly facing = new Quaternion();
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();
  private known = false;

  follow(group: Object3D, root: Object3D, head: Object3D, faceUp: number, dt: number): void {
    group.updateWorldMatrix(true, true);
    const within = _within.copy(group.matrixWorld).invert();
    const at = head.getWorldPosition(_at).applyMatrix4(within);
    const turn = root.getWorldQuaternion(_turn).premultiply(group.getWorldQuaternion(_groupTurn).invert());
    const k = this.known ? 1 - Math.exp(-dt * STEADY) : 1;
    this.known = true;
    this.at.lerp(at, k);
    this.turn.slerp(turn, k);
    this.facing.copy(this.turn).premultiply(group.getWorldQuaternion(_groupTurn));
    group.localToWorld(this.face.copy(this.at)).addScaledVector(_up.set(0, 1, 0).applyQuaternion(this.facing), faceUp); // flat-ok: her own frame's up
  }
}

/** A view kept where it was from her: she is carried on, and it with her, though its own camera has been cut or put away. */
export class KeptView {
  readonly camera = new PerspectiveCamera();
  private readonly within = new Matrix4();
  private source: PerspectiveCamera | null = null;

  /** `now` while it is the camera it was, else that one as it was last, from `her`. */
  of(now: PerspectiveCamera, her: Object3D): PerspectiveCamera {
    this.source ??= now;
    her.updateWorldMatrix(true, false);
    if (now === this.source) {
      now.updateWorldMatrix(true, false);
      this.within.copy(her.matrixWorld).invert().multiply(now.matrixWorld);
      this.camera.fov = now.fov;
      this.camera.aspect = now.aspect;
      this.camera.near = now.near;
      this.camera.far = now.far;
      return now;
    }
    this.within.clone().premultiply(her.matrixWorld).decompose(this.camera.position, this.camera.quaternion, _scale);
    this.camera.up.set(0, 1, 0).applyQuaternion(this.camera.quaternion); // flat-ok: the camera's own up, turned as it is
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
    return this.camera;
  }

  /** `now` is not the camera it was. */
  changed(now: PerspectiveCamera): boolean {
    return this.source !== null && now !== this.source;
  }

  forget(): void {
    this.source = null;
  }
}

/**
 * `camera`, `along` (0 to 1) of the way from her own eyes at `home` into the lens she holds up: it looks
 * ahead, goes out along her arm to the phone, and there turns round to look back at her. So it is never
 * beside her, where the car's side or whoever sits next to her is.
 */
export function outOfHerEyes(camera: PerspectiveCamera, home: PerspectiveCamera, lens: PerspectiveCamera, face: Readonly<Vector3>, along: number): void {
  const out = smoothstep(OUT.from, OUT.to, along);
  const round = smoothstep(ROUND, 1, along);
  home.updateWorldMatrix(true, false);
  // Some rides have her eyes out over the edge of the car: back to her own face first, and her arm is before it.
  home.getWorldPosition(camera.position).lerp(face, smoothstep(0, OUT.from, along)).lerp(lens.position, out);
  // Straight ahead of her is the lens's own way turned about.
  const ahead = _turn.copy(lens.quaternion).multiply(_groupTurn.setFromAxisAngle(_up.set(0, 1, 0), Math.PI * (1 - round))); // flat-ok: about the lens's own up
  home.getWorldQuaternion(camera.quaternion).slerp(ahead, smoothstep(0, AHEAD, along));
  camera.up.copy(lens.up);
  const wide = Math.tan(MathUtils.degToRad(home.fov / 2));
  camera.fov = MathUtils.radToDeg(2 * Math.atan(MathUtils.lerp(wide, Math.tan(MathUtils.degToRad(lens.fov / 2)), smoothstep(OUT.from, 1, along))));
  camera.aspect = lens.aspect;
  camera.near = lens.near;
  camera.far = Math.max(home.far, lens.far);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

const FLAT_FROM = 60;
const flat = /* @__PURE__ */ new PerspectiveCamera();

/** The view of a camera that has no perspective, near enough, by one that has: from far off through a long lens. */
export function asPerspective(from: OrthographicCamera, at: Readonly<Vector3>, aspect: number): PerspectiveCamera {
  from.updateWorldMatrix(true, false);
  const ahead = from.getWorldDirection(_up);
  const reach = _at.copy(at).sub(from.getWorldPosition(flat.position)).dot(ahead);
  flat.position.addScaledVector(ahead, reach - FLAT_FROM);
  from.getWorldQuaternion(flat.quaternion);
  flat.up.set(0, 1, 0).applyQuaternion(flat.quaternion); // flat-ok: the camera's own up, turned as it is
  flat.fov = MathUtils.radToDeg(2 * Math.atan((from.top - from.bottom) / from.zoom / 2 / FLAT_FROM));
  flat.aspect = aspect;
  flat.near = 1;
  flat.far = FLAT_FROM * 4;
  flat.updateProjectionMatrix();
  flat.updateMatrixWorld(true);
  return flat;
}

/** What there is of her to draw from `camera`: no inside of her own head, nor a phone against the lens. */
export function seenFromHerEyes(camera: PerspectiveCamera, face: Readonly<Vector3>, lens: PerspectiveCamera, size: number): { readonly face: boolean; readonly phone: boolean } {
  return { face: camera.position.distanceTo(face) > FACE_FROM * size, phone: camera.position.distanceTo(lens.position) > PHONE_NEAR * size };
}

const _within = /* @__PURE__ */ new Matrix4();
const _at = /* @__PURE__ */ new Vector3();
const _up = /* @__PURE__ */ new Vector3();
const _scale = /* @__PURE__ */ new Vector3();
const _turn = /* @__PURE__ */ new Quaternion();
const _groupTurn = /* @__PURE__ */ new Quaternion();

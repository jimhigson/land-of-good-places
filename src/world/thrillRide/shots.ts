import { PerspectiveCamera, Quaternion, Vector3, type Object3D } from 'three';
import { fitCameraToViewport, RideCamera, type EyeOffset } from '../../core/RideCamera';
import { damp } from '../../core/mathUtils';
import { upAt } from '../terrain';
import type { RidePlace } from './frame';
import type { RideShot, ShotView } from './types';

/**
 * **The big rides' cameras** — Jim, 25 Dec 2026: *"During both rides, alternate
 * between first person, a view of the player on the ride, and a view of the
 * train/log in motion."*
 *
 * A ride hands over its shots by distance along its course, so every cut falls
 * at the same place on every run whatever the frame rate. All of them are seen
 * through the one {@link camera}, cut hard from shot to shot as the slide's are
 * (`slide/cameras.ts` says why a blend would be worse):
 *
 * - **`eyes`** — hers, from her seat, looking where she looks (`RideCamera`),
 *   the view widening with speed.
 * - **`her`** — bolted to the front of the car and looking back at her, so her
 *   face, her hair and the pet beside her fill it.
 * - **`outside`** — standing still beside the track, turning to follow the
 *   car, its lens holding the same width of scene across it near and far.
 */

/** The eyes' own lens, and how much wider it opens at {@link FULL_SPEED}: speed is felt at the edges of the view. */
const EYES_FOV = 68;
const SPEED_FOV = 16;
const FULL_SPEED = 20;
const HER_FOV = 50;
/** An outside lens never narrower or wider than this: a long lens flattens the drop, a wide one bends it. */
const OUTSIDE_FOV_MIN = 24;
const OUTSIDE_FOV_MAX = 66;
const ACROSS = 13;
const NEAR = 0.05;
const FAR = 3200;

export interface ShotSubject {
  /** The object her eyes are fixed to, turned to look out along its −Z. */
  readonly eyeMount: Object3D;
  readonly eye: EyeOffset;
  /** The car she sits in: asked, since a ride may have several she can get into. */
  readonly car: () => Object3D;
  /** In the car's own frame: where the `her` camera is bolted, and what it looks at. */
  readonly herEye: readonly [number, number, number];
  readonly herAim: readonly [number, number, number];
  /** Where the ride stands: outside eyes are given as designed. */
  readonly place: RidePlace;
}

export class RideShots {
  readonly camera = new PerspectiveCamera(EYES_FOV, 1, NEAR, FAR);
  readonly eyes: RideCamera;
  private readonly shots: readonly RideShot[];
  /** Only her own eyes: a selfie is being taken through them. */
  eyesOnly = false;
  /** Never her own eyes: two children are in the train, and the one picture of both is from outside. The eyes' shots look back at the two of them. */
  outsideOnly = false;
  private readonly subject: ShotSubject;
  private now: RideShot;
  private width = 1;
  private height = 1;
  private fov = EYES_FOV;
  private readonly at = new Vector3();
  private readonly aim = new Vector3();
  private readonly up = new Vector3();
  private readonly turn = new Quaternion();

  constructor(shots: readonly RideShot[], subject: ShotSubject) {
    this.shots = shots;
    this.subject = subject;
    this.now = shots[0]!;
    this.eyes = new RideCamera({ fov: EYES_FOV, startPitch: -0.05, idleSway: 0 });
    this.eyes.mountOn(subject.eyeMount, subject.eye);
  }

  get view(): ShotView {
    return this.outsideOnly && this.now.view === 'eyes' ? 'her' : this.now.view;
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.eyes.resize(width, height);
    fitCameraToViewport(this.camera, this.fov, width, height);
  }

  /** She has just sat down: from the first shot, looking ahead. */
  begin(): void {
    this.eyesOnly = false;
    this.outsideOnly = false;
    this.now = this.shots[0]!;
    this.eyes.board();
    this.eyes.point(0, -0.05);
    this.fov = EYES_FOV;
  }

  /** The shot for `along` metres round; true when that is a cut. */
  choose(along: number): boolean {
    let next = this.shots[0]!;
    for (const shot of this.shots) if (this.eyesOnly ? shot.view === 'eyes' : along >= shot.from) next = shot;
    if (next === this.now) return false;
    this.now = next;
    return true;
  }

  /** A frame, after the car has moved. `speed` is the car's, m/s. */
  update(dt: number, elapsed: number, speed: number): void {
    const { subject, camera, now } = this;
    const car = subject.car();
    // Her eyes follow her thumb in every view, so the way she was looking is kept across a cut.
    this.eyes.update(dt, elapsed);
    let fov: number;
    const { view } = this;
    if (view === 'eyes') {
      const eyes = this.eyes.camera;
      eyes.getWorldPosition(camera.position);
      eyes.getWorldQuaternion(camera.quaternion);
      fov = EYES_FOV + SPEED_FOV * Math.min(1, Math.max(0, speed - 5) / (FULL_SPEED - 5));
    } else if (view === 'her') {
      car.updateWorldMatrix(true, false);
      car.localToWorld(camera.position.fromArray(subject.herEye));
      car.localToWorld(this.aim.fromArray(subject.herAim));
      // flat-ok: the car's own up, turned with the car as it is drawn.
      this.up.set(0, 1, 0).applyQuaternion(car.getWorldQuaternion(this.turn));
      camera.up.copy(this.up);
      camera.lookAt(this.aim);
      fov = HER_FOV;
    } else {
      car.updateWorldMatrix(true, false);
      subject.place.world(this.at.fromArray(now.eye ?? [0, 5, 0]), camera.position);
      car.localToWorld(this.aim.set(0, 0.8, -1.5));
      upAt(camera.position.x, camera.position.y, camera.position.z, this.up);
      camera.up.copy(this.up);
      camera.lookAt(this.aim);
      const away = this.at.subVectors(this.aim, camera.position).length();
      const held = (2 * Math.atan((now.across ?? ACROSS) / 2 / Math.max(1, away)) * 180) / Math.PI;
      fov = Math.min(OUTSIDE_FOV_MAX, Math.max(OUTSIDE_FOV_MIN, held));
    }
    // Within a shot the first person lens eases; the others' own reckoning is already smooth.
    this.fov = view === 'eyes' && dt > 0 ? damp(this.fov < EYES_FOV ? EYES_FOV : this.fov, fov, 0.2, dt) : fov;
    fitCameraToViewport(camera, this.fov, this.width, this.height);
    camera.updateMatrixWorld();
  }

  dispose(): void {
    this.eyes.dispose();
  }
}

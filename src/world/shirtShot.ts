import { Vector3, type Object3D } from 'three';
import { CloseUp } from '../art/closeUp';
import { DRAWN } from '../art/models/drawnShirt';
import { TORSO } from '../art/models/shirts';
import { CAMERA_DISTANCE, CAMERA_PITCH_DEGREES, CAMERA_YAW_DEGREES } from '../core/constants';
import { cameraFocusLift, type IsoCamera } from '../core/IsoCamera';
import { smoothstep } from '../core/mathUtils';
import type { Player } from '../entities/Player';
import { blendPose, type ShotPose } from './shotPose';
import { upFor } from './up';

/** Looked at this long, and then this long going back, seconds. */
export const SHIRT_HOLD = 2.5;
const BACK = 1.1;
/** From her chest to the lens, metres: nearer than anybody can stand to her. */
const OFF = 1.35;
/** From a little over it: her chin is above. */
const PITCH = 5;
/** Left round the drawing, as a share of it. */
const ROUND_IT = 0.22;
/** The press that shut the drawing screen is not one that ends this, seconds. */
const DEAF = 0.15;
/** Nobody else on the floor between them. */
const CLEAR = 0.7;
/** Spent on making her smooth as the drawing screen shuts, milliseconds: the rest is made as she is looked at. */
const AT_ONCE = 30;

export interface ShirtShotStage {
  readonly camera: IsoCamera;
  readonly player: Player;
  /** Keeps the other children off a strip of floor; `null` gives it back. */
  keepOff(floor: { readonly points: readonly number[]; readonly radius: number } | null): void;
  /** Less motion was asked for. */
  still(): boolean;
}

/**
 * **Her new T-shirt, close up** (Jim, 29 December 2026: *"initially zoom in on
 * the new shirt after making it then pan the camera back to normal after a few
 * seconds"*). The picture opens on what she drew, on her, and then goes back to
 * the park's own. Any press ends it there and then.
 */
export class ShirtShot {
  private readonly stage: ShirtShotStage;
  private phase: 'off' | 'close' | 'back' = 'off';
  private age = 0;
  private zoomBefore = 1;
  private over: (seen: boolean) => void = () => {};
  private torso: Object3D | null = null;
  private shot: ShotPose | null = null;
  private closeUp: CloseUp | null = null;
  private readonly focus = new Vector3();

  constructor(stage: ShirtShotStage) {
    this.stage = stage;
  }

  get active(): boolean {
    return this.phase !== 'off';
  }

  /** Nothing of hers may be between her and the lens. */
  get close(): boolean {
    return this.phase === 'close';
  }

  /** `over` is called once the picture is the park's again: `seen` if she let it run. */
  begin(over: (seen: boolean) => void): void {
    const { camera, player } = this.stage;
    if (!this.active) this.zoomBefore = camera.targetZoom;
    this.phase = 'close';
    this.age = 0;
    this.over = over;
    this.shot = null;
    player.faceTheCamera();
    this.torso = player.model.root.getObjectByName('torso') ?? null;
    this.closeUp ??= new CloseUp();
    this.closeUp.update(player.model.root, AT_ONCE);
  }

  /** One frame. What the camera is to look at, or null when it is the park's again. */
  apply(dt: number, pressed: boolean): Readonly<Vector3> | null {
    if (this.phase === 'off') return null;
    const { camera, player } = this.stage;
    if ((pressed && (this.phase === 'back' || this.age > DEAF)) || player.riding || !this.torso) return this.end();
    if (this.phase === 'close') {
      this.closeUp?.update(player.model.root);
      this.shot = this.pose(this.torso);
      this.age += dt;
      if (this.age > SHIRT_HOLD) {
        if (this.stage.still()) return this.end(true);
        this.phase = 'back';
        this.age = 0;
      }
    } else this.age += dt;
    if (this.phase === 'back' && this.age >= BACK) return this.end(true);
    const now = this.phase === 'back' ? blendPose(this.shot!, this.home(), smoothstep(0, 1, this.age / BACK), this.focus) : this.shot!;
    this.focus.copy(now.focus);
    camera.snapShotOverride(now.yawDegrees, now.pitchDegrees, now.distance);
    camera.snapShotZoom(now.zoom);
    camera.snapTo(this.focus);
    return this.focus;
  }

  /** The drawing, filling the narrower way of the screen. */
  private pose(torso: Object3D): ShotPose {
    const { camera, player } = this.stage;
    torso.updateWorldMatrix(true, false);
    const at = (x: number, y: number): Vector3 => torso.localToWorld(new Vector3(x / TORSO.x, y - TORSO.y, DRAWN.front));
    const middle = at(0, DRAWN.top - DRAWN.high / 2);
    const across = at(DRAWN.wide / 2, DRAWN.top - DRAWN.high / 2).distanceTo(middle);
    const up = at(0, DRAWN.top).distanceTo(middle);
    const { x, z } = player.position;
    const yaw = (CAMERA_YAW_DEGREES * Math.PI) / 180;
    this.stage.keepOff({ points: [x, z, x + Math.sin(yaw) * OFF, z + Math.cos(yaw) * OFF], radius: CLEAR });
    return { focus: middle, yawDegrees: CAMERA_YAW_DEGREES, pitchDegrees: PITCH, distance: OFF, zoom: camera.zoomToFit(across, up, ROUND_IT) };
  }

  /** The park's own picture of her. */
  private home(): ShotPose {
    const { position } = this.stage.player;
    return {
      focus: upFor(position.x, position.y, position.z, new Vector3()).multiplyScalar(cameraFocusLift(this.zoomBefore)).add(position),
      yawDegrees: CAMERA_YAW_DEGREES,
      pitchDegrees: CAMERA_PITCH_DEGREES,
      distance: CAMERA_DISTANCE,
      zoom: this.zoomBefore,
    };
  }

  /** Straight to the park's own picture. */
  private end(seen = false): null {
    const { camera, player } = this.stage;
    const { over } = this;
    this.phase = 'off';
    this.stage.keepOff(null);
    this.torso = this.shot = null;
    this.closeUp?.end();
    this.closeUp = null;
    camera.snapShotOverride(CAMERA_YAW_DEGREES, CAMERA_PITCH_DEGREES);
    camera.clearPoseOverride();
    camera.snapZoomTarget(this.zoomBefore);
    camera.clearFocusOverride();
    camera.snapToPlayer(player.position);
    over(seen);
    return null;
  }
}

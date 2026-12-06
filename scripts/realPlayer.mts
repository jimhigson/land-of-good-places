/**
 * **The real `Player`, driven headless** — the child's own `update`, not
 * `playerSim.mts`'s hand copy of it.
 *
 * `SimPlayer` mirrors `Player.update` name for name, which makes it fast and
 * readable, and it means a check that drives only the copy cannot see
 * `Player.ts` itself: in review of #842, `Player.ts` alone was broken three
 * ways (the walk read back without `realStep`, the rise without
 * `riseInColumn`, the take-off frame's sideways half not held) and every check
 * that drove the copy stayed green. So the checks that own the sphere's
 * locomotion drive this as well.
 *
 * What it needs is small: a `CollisionWorld` (bare is fine — without a ground
 * sampler she stands on `terrainHeight` and on the world's own tops), an
 * `IsoCamera` for the stick's basis, and an input with nothing behind it. The
 * camera is never updated, so its basis is the one it was built with; the
 * stick is solved against that basis every frame, so a world direction asked
 * for is the direction she is pushed in, at full stick.
 */
import './headless-canvas.mjs';
import { Vector3 } from 'three';
import type { CollisionWorld } from '../src/world/Collision.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { Player } from '../src/entities/Player.ts';

/** The private state the checks read, named here once, not modelled. */
export interface PlayerInsides {
  airborne: boolean;
  verticalVelocity: number;
  groundHeight: number;
  heldSideways: Vector3;
  velocity: Vector3;
  blocked: boolean;
}

/** A real `Player` and the stick, jump and sprint that drive her. */
export class RealPlayer {
  readonly player: Player;
  readonly insides: PlayerInsides;
  private readonly camera: IsoCamera;
  private readonly input = {
    moveX: 0,
    moveY: 0,
    manualMoveActive: false,
    sprint: false,
    jump: false,
    jumpPressed: false,
    isDown(action: string): boolean {
      return (action === 'sprint' && this.sprint) || (action === 'jump' && this.jump);
    },
    justPressed(action: string): boolean {
      return action === 'jump' && this.jumpPressed;
    },
    setNavigationMove(): void {},
    setNavigationSprint(): void {},
  };
  private elapsed = 0;
  private frame = 0;

  constructor(collision: CollisionWorld, x: number, z: number) {
    this.camera = new IsoCamera();
    const right = this.camera.right;
    const forward = this.camera.forward;
    // The basis must be the ground's, or a full stick is not a unit push.
    if (Math.abs(right.y) > 1e-9 || Math.abs(forward.y) > 1e-9) {
      throw new Error(`realPlayer: the headless camera's basis is not level (right.y ${right.y}, forward.y ${forward.y})`);
    }
    this.player = new Player(collision, this.camera, new Vector3(x, 0, z));
    this.insides = this.player as unknown as PlayerInsides;
  }

  get position(): Vector3 {
    return this.player.position;
  }

  /**
   * One frame of `Player.update`: pushed along world `(dirX, dirZ)` at full
   * stick (or not at all, for a zero direction), with jump pressed this frame
   * if `jump`.
   */
  step(dt: number, dirX: number, dirZ: number, sprint: boolean, jump = false): void {
    const length = Math.hypot(dirX, dirZ);
    if (length > 1e-9) {
      // Solve stick · basis = direction, in plan: the camera's right and
      // forward need not be orthogonal to be solved against.
      const r = this.camera.right;
      const f = this.camera.forward;
      const ux = dirX / length;
      const uz = dirZ / length;
      const det = r.x * f.z - f.x * r.z;
      this.input.moveX = (ux * f.z - f.x * uz) / det;
      this.input.moveY = (r.x * uz - ux * r.z) / det;
    } else {
      this.input.moveX = 0;
      this.input.moveY = 0;
    }
    this.input.sprint = sprint;
    this.input.jump = jump;
    this.input.jumpPressed = jump;
    this.elapsed += dt;
    this.frame += 1;
    this.player.update({
      dt,
      elapsed: this.elapsed,
      input: this.input as never,
      playerPosition: this.player.position,
      cameraForward: this.camera.forward,
      frame: this.frame,
    } as never);
  }
}

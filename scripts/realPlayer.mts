/**
 * **The real `Player`, driven headless** — the child's own `update`, on her
 * own body (`CharacterBody`), stepping the world once a frame exactly as
 * `Game.tick` does (`world.physics.step(dt)` after every mover has moved).
 *
 * There is no hand copy of her any more (#891 deleted `playerSim.mts`): every
 * check that walks a child walks this one, so a check cannot be green about a
 * copy while `Player.ts` is wrong.
 *
 * What it needs is small: a `Physics` (the world her body lives in — bare is
 * fine, she stands on the terrain), an `IsoCamera` for
 * the stick's basis, and an input with nothing behind it. The camera is never
 * updated, so its basis is the one it was built with; the stick is solved
 * against that basis every frame, so a world direction asked for is the
 * direction she is pushed in, at full stick.
 */
import './headless-canvas.mjs';
import { Vector3 } from 'three';
import type { Physics } from '../src/physics/Physics.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { Player } from '../src/entities/Player.ts';
import { terrainHeight } from '../src/world/terrain.ts';
import type { CharacterBody } from '../src/physics/CharacterBody.ts';

/** The private state the checks read, named here once, not modelled. */
export interface PlayerInsides {
  airborne: boolean;
  verticalVelocity: number;
  groundHeight: number;
  velocity: Vector3;
  blocked: boolean;
  /** Her body: where she is as the physics has her, grounded, supported, `vUp`. */
  body: CharacterBody;
}

/** A real `Player` and the stick, jump and sprint that drive her. */
export class RealPlayer {
  readonly player: Player;
  readonly insides: PlayerInsides;
  private readonly camera: IsoCamera;
  private readonly physics: Physics;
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

  constructor(physics: Physics, x: number, z: number) {
    this.physics = physics;
    this.camera = new IsoCamera();
    const right = this.camera.right;
    const forward = this.camera.forward;
    // The basis must be the ground's, or a full stick is not a unit push.
    if (Math.abs(right.y) > 1e-9 || Math.abs(forward.y) > 1e-9) {
      throw new Error(`realPlayer: the headless camera's basis is not level (right.y ${right.y}, forward.y ${forward.y})`);
    }
    this.player = new Player(physics, this.camera, new Vector3(x, 0, z));
    this.insides = this.player as unknown as PlayerInsides;
  }

  get position(): Vector3 {
    return this.player.position;
  }

  /** Stands her at `(x, y, z)` and lets the world see her there before the next frame. */
  teleportTo(x: number, y: number, z: number, facing = 0): void {
    this.player.teleportTo(x, y, z, facing);
    this.physics.step(0);
  }

  /** Puts her body exactly at `spot`, asking nobody whether it is a good place to stand (`teleportTo` does ask). */
  put(spot: Vector3): void {
    this.player.position.copy(spot);
    this.player.previousPosition.copy(spot);
    this.insides.velocity.set(0, 0, 0);
    this.insides.verticalVelocity = 0;
    this.insides.airborne = false;
    (this.player as unknown as { placeBody(): void }).placeBody();
    this.physics.step(0);
  }

  /**
   * One frame of `Player.update` and then of the world: pushed along world `(dirX, dirZ)` at full
   * stick (or not at all, for a zero direction), with jump pressed this frame
   * if `jump`.
   */
  step(dt: number, dirX: number, dirZ: number, sprint: boolean, jump = false): void {
    this.push(dt, dirX, dirZ, sprint, jump);
    this.physics.step(dt);
  }

  /** {@link step} without the world's own: for a caller with a ride to run between the two, as the game does. */
  push(dt: number, dirX: number, dirZ: number, sprint: boolean, jump = false): void {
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
    // A thumb on the stick, as `InputSystem` reports one.
    this.input.manualMoveActive = length > 1e-9;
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

/**
 * **The planet's ground, for a world built without a park** — a bare
 * `Physics` holds nothing at all, so a child stood on one falls for ever. This lays the terrain (`terrainHeight`, the surface the
 * park's own drawn ground is built from) as one triangle mesh over the
 * rectangle asked for, `step` metres a cell, named `ground` as the park's is.
 *
 * Ask for no more than the walk needs: a cell is two triangles, and a
 * 400 m square at half a metre is over a million of them.
 */
export function layTerrainGround(
  physics: Physics,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  step = 0.5,
): void {
  const nx = Math.max(1, Math.ceil((maxX - minX) / step));
  const nz = Math.max(1, Math.ceil((maxZ - minZ) / step));
  const vertices = new Float32Array((nx + 1) * (nz + 1) * 3);
  let v = 0;
  for (let j = 0; j <= nz; j += 1) {
    for (let i = 0; i <= nx; i += 1) {
      const x = minX + ((maxX - minX) * i) / nx;
      const z = minZ + ((maxZ - minZ) * j) / nz;
      vertices[v++] = x;
      vertices[v++] = terrainHeight(x, z);
      vertices[v++] = z;
    }
  }
  const indices = new Uint32Array(nx * nz * 6);
  let k = 0;
  for (let j = 0; j < nz; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      const a = j * (nx + 1) + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      // Wound so the faces look up (+y): a, c, b and b, c, d.
      indices[k++] = a;
      indices[k++] = c;
      indices[k++] = b;
      indices[k++] = b;
      indices[k++] = c;
      indices[k++] = d;
    }
  }
  physics.addStatic(physics.R.ColliderDesc.trimesh(vertices, indices), 'ground');
  physics.stepWorld();
}

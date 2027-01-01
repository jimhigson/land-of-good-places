import type { Vector3 } from 'three';
import type { MouseCapture, PlayerControls } from './input';

/**
 * Everything a system is given each frame.
 *
 * Systems receive this instead of reaching for globals, which keeps them
 * testable and makes their dependencies obvious at a glance.
 */
export interface FrameContext {
  /**
   * Game seconds since the previous frame: the real frame, clamped (see
   * MAX_FRAME_DELTA), times {@link timeScale}. Zero while paused.
   */
  readonly dt: number;
  /**
   * How many game seconds pass per real second this frame — 1 except while a
   * long tapped journey fast-forwards the world (`entities/timeWarp.ts`).
   * Absent means 1. Everything already runs faster through `dt`; this is for
   * the rare thing that must also stay readable on the wall clock (a walk
   * cycle that would otherwise strobe).
   */
  readonly timeScale?: number;
  /** Seconds since the game started. Use for continuous animation phases. */
  readonly elapsed: number;
  /**
   * What the player is asking for this frame, whatever she asks it with: her
   * controls to read, not the class that makes them, and the one thing a ride
   * asks of its rider's mouse. With two players it is player one's.
   */
  readonly input: PlayerControls & MouseCapture;
  /** Where the player is right now — handy for LOD, shadows and proximity. */
  readonly playerPosition: Vector3;
  /** Ground-plane direction the camera is looking, i.e. "up the screen". */
  readonly cameraForward: Readonly<Vector3>;
  /** Frame counter, useful for "do this every N frames" work. */
  readonly frame: number;
}

/**
 * The contract every updatable system implements.
 *
 * Register one with `game.addSystem(...)` and it is updated in registration
 * order every frame. See ARCHITECTURE.md for the full recipe.
 */
export interface GameSystem {
  /** Short identifier used in the debug overlay and error messages. */
  readonly name: string;
  update(context: FrameContext): void;
  /** Release GPU resources here — geometries, materials, textures. */
  dispose?(): void;
}

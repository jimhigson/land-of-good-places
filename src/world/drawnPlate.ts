import type { Matrix4 } from 'three';
import type { MovingPlatform } from './building/surfaces';

/**
 * **Where a drawing is, asked fresh each time** — a fixed matrix for something
 * that never moves, or the `matrixWorld` of something that does (a carriage),
 * read every time the plate is asked so the floor she stands on is where the
 * floor is drawn this frame.
 */
export type DrawingFrame = Readonly<Matrix4> | (() => Readonly<Matrix4>);

/**
 * **A walk surface read off its drawing** — a rectangle `±halfX` by `±halfZ`
 * about `(x, z)` in the drawing's own plan, at local height `top`, standing
 * wherever and however the drawing stands: a plane square to the drawing's
 * local up through its drawn top, never a level at one number (#832).
 *
 * The station platform's level top sat 0.48 m from its drawn stone at the far
 * end on a 22° lean (#805/#807), and the carriage floor was a level at the
 * car's own height while the car leant through a curve (#832's sweep: −0.26 m
 * at 12°). A plate is asked where its top is over a column and whether that
 * column is on it, both from the drawing's matrix, so the one owner of where
 * the floor is is the thing that draws it. The library's leaned plinth
 * (`FramePlate`, `library/shell.ts`) measured 0.00 m by the same rule.
 *
 * Exact for any rigid or uniformly scaled drawing: the top is a plane, so the
 * height over a column is one division and whether the column is on it one
 * 2×2 solve — no iteration.
 */
export class DrawnPlate implements MovingPlatform {
  private readonly frame: DrawingFrame;
  private readonly x: number;
  private readonly z: number;
  private readonly top: number;
  private readonly halfX: number;
  private readonly halfZ: number;
  /** A plan reject before the solve: no column further than this from the plate's middle can be on it. */
  private readonly reach: number;

  constructor(frame: DrawingFrame, plate: { readonly halfX: number; readonly halfZ: number; readonly top: number; readonly x?: number; readonly z?: number }) {
    this.frame = frame;
    this.x = plate.x ?? 0;
    this.z = plate.z ?? 0;
    this.top = plate.top;
    this.halfX = plate.halfX;
    this.halfZ = plate.halfZ;
    const e = this.matrix().elements;
    // The plate's corners are at most its half-diagonal times the drawing's largest scale from its middle, in plan.
    const scale = Math.max(Math.hypot(e[0] as number, e[1] as number, e[2] as number), Math.hypot(e[8] as number, e[9] as number, e[10] as number));
    this.reach = Math.hypot(plate.halfX, plate.halfZ) * scale + 0.5;
  }

  private matrix(): Readonly<Matrix4> {
    return typeof this.frame === 'function' ? this.frame() : this.frame;
  }

  /** The plate's middle in the world, as drawn now. */
  get surfaceY(): number {
    const e = this.matrix().elements;
    return (e[1] as number) * this.x + (e[5] as number) * this.top + (e[9] as number) * this.z + (e[13] as number);
  }

  covers(x: number, z: number): boolean {
    const e = this.matrix().elements;
    const mx = (e[0] as number) * this.x + (e[4] as number) * this.top + (e[8] as number) * this.z + (e[12] as number);
    const mz = (e[2] as number) * this.x + (e[6] as number) * this.top + (e[10] as number) * this.z + (e[14] as number);
    const dx = x - mx;
    const dz = z - mz;
    if (dx * dx + dz * dz > this.reach * this.reach) return false;
    // The point on the plate's plane over (x, z) is the middle plus `a` of the
    // local x axis and `b` of the local z axis; its plan says which.
    const ax = e[0] as number;
    const az = e[2] as number;
    const bx = e[8] as number;
    const bz = e[10] as number;
    const det = ax * bz - az * bx;
    if (Math.abs(det) < 1e-12) return false;
    const a = (dx * bz - dz * bx) / det;
    const b = (ax * dz - az * dx) / det;
    return Math.abs(a) <= this.halfX && Math.abs(b) <= this.halfZ;
  }

  surfaceYAt(x: number, z: number): number {
    const e = this.matrix().elements;
    const mx = (e[0] as number) * this.x + (e[4] as number) * this.top + (e[8] as number) * this.z + (e[12] as number);
    const my = (e[1] as number) * this.x + (e[5] as number) * this.top + (e[9] as number) * this.z + (e[13] as number);
    const mz = (e[2] as number) * this.x + (e[6] as number) * this.top + (e[10] as number) * this.z + (e[14] as number);
    // Square to both local plan axes: local z × local x.
    const nx = (e[9] as number) * (e[2] as number) - (e[10] as number) * (e[1] as number);
    const ny = (e[10] as number) * (e[0] as number) - (e[8] as number) * (e[2] as number);
    const nz = (e[8] as number) * (e[1] as number) - (e[9] as number) * (e[0] as number);
    return my - (nx * (x - mx) + nz * (z - mz)) / ny;
  }
}

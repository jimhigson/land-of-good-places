import { Matrix4, Quaternion, Vector3 } from 'three';
import { placeOnSphere, planetRadiusAt, yAtRadius } from './terrain';
import { unwarpFromSphere, warpToSphere } from './geo/warp';

/**
 * **Where a building stands, and the one map between its own metres and the
 * world's** — the library's exterior's frame first (#716), shared with the
 * arcade's (#791) rather than copied. Built from the plot's centre and the door's bearing with
 * `placeOnSphere` — the same transform `standInPlot` gives the drawn root, so
 * the colliders, the walkable plinth and the mesh are three readings of one
 * placement.
 */
export class BuildingFrame {
  /** The plot centre and the door's bearing (`Player.facing` radians: 0 looks along +Z). */
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  private readonly matrix = new Matrix4();
  private readonly inverse = new Matrix4();
  private readonly scratch = new Vector3();

  constructor(x: number, z: number, yaw: number, groundY: number) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    const position = new Vector3();
    const quaternion = new Quaternion();
    placeOnSphere({ x, y: groundY, z }, yaw, position, quaternion);
    this.matrix.compose(position, quaternion, new Vector3(1, 1, 1));
    this.inverse.copy(this.matrix).invert();
  }

  /**
   * Building-local metres -> world, **through the planet's warp**
   * (`geo/warp.ts`): the building is authored flat in these metres and drawn
   * bent onto the sphere about this origin (`standInPlot` bends it), so a door,
   * a step or a skirt asked for here is where the drawn one is.
   */
  toWorld(localX: number, localY: number, localZ: number, target = new Vector3()): Vector3 {
    return warpToSphere(target.set(localX, localY, localZ), target).applyMatrix4(this.matrix);
  }

  /**
   * The tangent of the building's lean — how far a vertical world line drifts
   * across the building's own floor per metre it climbs. Zero at the park's
   * middle, ~0.4 out by the boundary.
   */
  leanTangent(): number {
    const up = this.toWorld(0, 1, 0, new Vector3()).sub(this.toWorld(0, 0, 0, this.scratch));
    return Math.hypot(up.x, up.z) / up.y;
  }

  /** World -> building-local (authored, flat) metres: the inverse of {@link toWorld}. */
  toLocal(worldX: number, worldY: number, worldZ: number, target = new Vector3()): Vector3 {
    return unwarpFromSphere(target.set(worldX, worldY, worldZ).applyMatrix4(this.inverse), target);
  }

  /** The world plan point at the foot of a building-local (x, z) — where a collider goes. */
  foot(localX: number, localZ: number): { x: number; z: number } {
    const p = this.toWorld(localX, 0, localZ, this.scratch);
    return { x: p.x, z: p.z };
  }

  /**
   * **A building-local height as a solid's real top, in world column
   * `(x, z)`** — the drawn point's own radius from the planet's centre, read
   * back in the collider's column, so a solid's top is where the leaning
   * stone's is.
   */
  topY(x: number, z: number, localX: number, localZ: number, height: number): number {
    const p = this.toWorld(localX, height, localZ, this.scratch);
    return yAtRadius(x, z, planetRadiusAt(p.x, p.y, p.z));
  }

  /**
   * **World `y` of a building-local surface over a world plan point**, or
   * `null` where it does not cover that column — `castleSurfaceY`'s Newton
   * on world `y`, then `covers` asked at the converged point.
   */
  surfaceY(x: number, z: number, heightAt: number, covers: (localX: number, localZ: number) => boolean): number | null {
    // flat-ok: this asks a world y over a world (x, z), so the Newton step runs along the world column by that question's own contract (castleSurfaceY's)
    const upY = this.toWorld(0, 1, 0, new Vector3()).y - this.toWorld(0, 0, 0, this.scratch).y;
    let y = this.toWorld(0, heightAt, 0, this.scratch).y;
    for (let i = 0; i < 8; i += 1) {
      const local = this.toLocal(x, y, z, this.scratch);
      const step = (heightAt - local.y) / upY;
      y += step;
      if (Math.abs(step) < 1e-7) break;
    }
    const local = this.toLocal(x, y, z, this.scratch);
    return covers(local.x, local.z) ? y : null;
  }
}


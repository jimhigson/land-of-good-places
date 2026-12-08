import type { Object3D } from 'three';
import type { Mover, Physics, Solid, SolidShape } from '../../physics/Physics';
import {
  EXHIBIT_PLACEMENTS,
  HIDDEN_BABY_SPOTS,
  METER_STAND,
  PATHS,
  REPTILE_ARRIVAL_KEEP_OUT,
  REPTILE_ARRIVAL_X,
  REPTILE_ARRIVAL_Z,
  REPTILE_DOOR_X,
  REPTILE_DOORWAY_KEEP_OUT,
  REPTILE_HALF_Z,
  REPTILE_STAND_KEEP_OUT,
  STALL_STAND,
  TORTOISE_RIDE_STAND,
  type LocalPoint,
} from './layout';

/**
 * **Putting a thing in the Reptile House is two calls: its drawing made solid
 * ({@link ReptileProps.drawn}), and its footprint held clear of every spot she
 * must stand on** ({@link ReptileProps.disc}, {@link ReptileProps.wall}).
 *
 * **A solid's top is where a jump lands, and nothing else says so** (Jim,
 * 17 Oct 2026: *"anything should be jumpable with no special 'floor' being
 * marked to make it so"*): the physics world's solids are the drawings
 * themselves, so a top is wherever the drawing's is. What keeps her out of an
 * enclosure is how tall its glass is.
 *
 * ## The keep-outs are the other half
 *
 * {@link reptileKeepOuts} is the single owner of where a child has to be able
 * to stand — the arrival, the doorway, every exhibit's stand spot, the stall's,
 * the meter's, the three hidden-baby spots, every node of the `PATHS` graph.
 * Every placement is asserted clear of all of them as it goes down, and
 * {@link ReptileProps.assertClear} throws once at the end with every violation
 * named, exactly as `HotelProps.assertDoorwaysClear` does — a collider that
 * walls off a stand spot is a hard build failure, not something a six-year-old
 * finds by walking up to a glass case and bouncing off thin air.
 */
export interface KeepOut {
  readonly what: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** Every spot she must be able to stand on, hall-local. */
export function reptileKeepOuts(): KeepOut[] {
  const out: KeepOut[] = [
    { what: 'the arrival', x: REPTILE_ARRIVAL_X, z: REPTILE_ARRIVAL_Z, radius: REPTILE_ARRIVAL_KEEP_OUT },
    { what: 'the doorway', x: REPTILE_DOOR_X, z: REPTILE_HALF_Z - 1, radius: REPTILE_DOORWAY_KEEP_OUT },
    { what: 'the stall stand', x: STALL_STAND.x, z: STALL_STAND.z, radius: REPTILE_STAND_KEEP_OUT },
    { what: 'the meter stand', x: METER_STAND.x, z: METER_STAND.z, radius: REPTILE_STAND_KEEP_OUT },
    { what: "the tortoise ride's stand", x: TORTOISE_RIDE_STAND.x, z: TORTOISE_RIDE_STAND.z, radius: REPTILE_STAND_KEEP_OUT },
  ];
  for (const exhibit of EXHIBIT_PLACEMENTS) {
    out.push({ what: `${exhibit.id}'s stand`, x: exhibit.stand.x, z: exhibit.stand.z, radius: REPTILE_STAND_KEEP_OUT });
  }
  HIDDEN_BABY_SPOTS.forEach((spot, index) => {
    out.push({ what: `hidden baby ${index + 1}'s stand`, x: spot.x, z: spot.z, radius: REPTILE_STAND_KEEP_OUT });
  });
  for (const path of PATHS) {
    for (const point of path.points) {
      out.push({ what: `path '${path.id}' node (${point.x}, ${point.z})`, x: point.x, z: point.z, radius: REPTILE_STAND_KEEP_OUT });
    }
  }
  return out;
}

/** One solid the hall made from its drawing, by name — so a check can take it out and watch itself go red. */
export interface PropSolid {
  readonly what: string;
  readonly solid: Solid | Mover;
}

export class ReptileProps {
  readonly violations: string[] = [];
  /** Every solid made from a drawing here, in the order it was made. */
  readonly solids: PropSolid[] = [];

  private readonly physics: Physics;
  private readonly keepOuts: readonly KeepOut[];

  constructor(physics: Physics) {
    this.physics = physics;
    this.keepOuts = reptileKeepOuts();
  }

  /**
   * A disc of floor a thing stands on, hall-local: its **footprint**, asserted
   * clear of every keep-out. Not a solid — what is solid is its drawing
   * ({@link drawn}); this is the placement rule the layout is held to.
   */
  disc(what: string, x: number, z: number, radius: number): void {
    this.checkKeepOuts(what, [{ x, z }], radius);
  }

  /** A footprint between two hall-local points, `half` either side of the line — as {@link disc}. */
  wall(what: string, a: LocalPoint, b: LocalPoint, half: number): void {
    this.checkKeepOuts(what, [a, b], half);
  }

  /**
   * **What is drawn, solid as it is drawn** (#891): the physics world's solid
   * for a prop, made from its drawing (`physics/solids.ts`) — `'hull'` for a
   * glass case, a pot, a post, a rock; `'mesh'` for anything with an inside
   * she walks into, under or through, or that is open at the top (the hollow
   * log, a bed, the grotto's rock face).
   */
  drawn(what: string, drawing: Object3D | readonly Object3D[], shape: SolidShape): void {
    this.solids.push({ what, solid: this.physics.solid(drawing, shape, what) });
  }

  /**
   * **What is drawn and moves, solid as it is drawn** (#891): one solid made
   * from `drawing`, posed by its own matrix at every step — the tortoise on
   * its lap, Noodle's head lifting to look (`Physics.movingSolid`).
   */
  moving(what: string, drawing: Object3D, shape: SolidShape): void {
    this.solids.push({ what, solid: this.physics.movingSolid(drawing, shape, what) });
  }

  /** Throws with every solid found inside a keep-out — call once, after everything is placed. */
  assertClear(): void {
    if (this.violations.length === 0) return;
    throw new Error(
      `${this.violations.length} Reptile House solid(s) block a spot a child must be able to stand on:\n` +
        this.violations.map((line) => `  - ${line}`).join('\n'),
    );
  }

  private checkKeepOuts(what: string, points: readonly LocalPoint[], radius: number): void {
    for (const keepOut of this.keepOuts) {
      const distance = points.length === 1 ? Math.hypot(keepOut.x - points[0]!.x, keepOut.z - points[0]!.z) : segmentDistance(points[0]!, points[1]!, keepOut);
      const clearance = distance - radius - keepOut.radius;
      if (clearance < 0) {
        this.violations.push(
          `${what} comes ${(-clearance).toFixed(2)} m into ${keepOut.what} at (${keepOut.x}, ${keepOut.z}) r ${keepOut.radius}`,
        );
      }
    }
  }
}

/** XZ distance from `p` to the segment `a`–`b`. */
export function segmentDistance(a: LocalPoint, b: LocalPoint, p: LocalPoint): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length2 = dx * dx + dz * dz;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / length2));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

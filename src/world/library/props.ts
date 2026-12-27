import type { BufferGeometry, InstancedMesh, Mesh, Object3D } from 'three';
import type { Mover, Physics, Solid, SolidShape } from '../../physics/Physics';
import { FOOT_HALF_WIDTH } from '../measuredTop';
import { BUILDING_STEP_UP } from '../../core/constants';
import { visiblePoints } from '../../art/style/measure';
import { LIBRARY_ARRIVAL, LIBRARY_STAND_KEEP_OUT, libraryStandSpots, type LocalPoint } from './layout';

/**
 * **Putting a thing in the Library is two calls: its drawing made solid, and
 * its footprint held clear of every spot she must stand on** (#891) — the
 * Reptile House's `props.ts`, which is the same rule. The physics world's
 * solids are the drawings themselves (`physics/solids.ts`), so a bookcase is
 * solid to its drawn corners and its drawn top, and nothing here registers a
 * second, hand-made shape for it.
 *
 * **A solid's top is where a jump lands, and nothing else says so** (Jim,
 * 17 Oct 2026: *"anything should be jumpable with no special 'floor' being
 * marked to make it so"*): a top is wherever the drawing's is — a reading
 * lamp's shade included, which is physics rather than a decision made here.
 *
 * ## The keep-outs are the other half
 *
 * {@link libraryKeepOuts} is the single owner of where a child has to be able
 * to stand — the arrival, the doorway, the desk's front, the story rug, every
 * seat's front and cushion, the secret shelf, every readable book's stand
 * (the picture books' and the big readers') and every aisle node — read from
 * `layout.ts`'s `libraryStandSpots`. (The librarian's spot left the list when
 * the owl came to stand on it, solid: #718, plan Step 6.) Every placement is
 * asserted clear of all of them as it
 * goes down, and {@link LibraryProps.assertClear} throws once at the end with
 * every violation named: a collider that walls off a stand spot is a hard
 * build failure, not something a six-year-old finds by walking up to a shelf
 * and bouncing off thin air.
 */
export interface KeepOut {
  readonly what: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /**
   * **A spot inside the secret den** (#719), copied from its `layout.ts`
   * `StandSpot`'s own tag. Its floor is kept clear like any other, but
   * she reaches it only through the swung-open secret shelf: while the shelf
   * is shut it must be *unreachable* (the den is the one intended pocket),
   * and while it is open, reachable and leavable. Omitted everywhere else.
   */
  readonly den?: true;
}

/**
 * How much clear floor a stand spot keeps round it: `layout.ts`'s
 * {@link LIBRARY_STAND_KEEP_OUT} (her radius and a hand's breadth). The
 * arrival and the doorway keep more — she arrives mid-stride and the doorway
 * is where everyone comes and goes.
 */
export { LIBRARY_STAND_KEEP_OUT };
export const LIBRARY_ARRIVAL_KEEP_OUT = 1.4;
export const LIBRARY_DOORWAY_KEEP_OUT = 1.5;

/**
 * Every spot she must be able to stand on, room-local, with the clear floor it
 * keeps — and, for a spot in the secret den, its `den` tag, so a check can
 * hold the den's floor to the shelf's state without a second list of it.
 */
export function libraryKeepOuts(): KeepOut[] {
  return libraryStandSpots().map((spot) => ({
    what: spot.what,
    x: spot.x,
    z: spot.z,
    radius:
      spot === LIBRARY_ARRIVAL ? LIBRARY_ARRIVAL_KEEP_OUT : spot.what === 'the doorway' ? LIBRARY_DOORWAY_KEEP_OUT : LIBRARY_STAND_KEEP_OUT,
    ...(spot.den ? { den: true as const } : {}),
  }));
}

/**
 * A solid's top: an absolute height (room floor 0). Always a real height — the
 * `'wall'` (to-the-ceiling) option went with Jim's ruling of 17 Oct 2026 that
 * nothing drawn has a flag for a top.
 */
export type PropTop = number;

/**
 * **A placement's footprint**, room-local, as it was held to the keep-outs —
 * the plan a solid's drawing covers and its drawn top, recorded by the call
 * that asserted it clear. Not a solid: since #891 what is solid is the drawing
 * ({@link LibraryProps.drawn}); this is the layout rule the drawing is placed
 * by, kept so a check can measure the drawing against it.
 */
export interface LibraryFootprint {
  readonly what: string;
  readonly shape: 'disc' | 'wall' | 'box';
  readonly top: PropTop;
  readonly points: readonly LocalPoint[];
  readonly radius: number;
  /**
   * How much of its top she could stand on, measured off what is drawn (a
   * chair's rolled arm, a lamp's finial) — `NaN` for all of it.
   */
  readonly topHalf: number;
}

/**
 * **One solid the reading room made from its drawing, by name** (#891) — so a
 * check can take it out of the physics world (`removeSolid` / `removeMover`,
 * then `stepWorld`) and watch itself go red.
 */
export interface LibrarySolid {
  readonly what: string;
  readonly solid: Solid | Mover;
}

/**
 * A top she could land on and the drawn footprint it covers, room-local — so
 * a check can drop her onto every one and see the drawing hold her. A record
 * of a placement's shape, made by the same call that held it clear: one whose
 * measured crown is narrower than her feet (`FOOT_HALF_WIDTH`) is not here.
 */
export interface LibraryStandable {
  readonly what: string;
  /** The top's height above the room's floor. */
  readonly top: number;
  /** The drawn footprint the top covers: a turned box, or a disc. */
  readonly footprint: BoxFootprint | { readonly x: number; readonly z: number; readonly radius: number };
}

/** A box's footprint, room-local: centre, half-length along its yaw, half-depth across it. */
export interface BoxFootprint {
  readonly x: number;
  readonly z: number;
  /** `Player.facing` degrees the box's front faces; its length runs across that. */
  readonly facing: number;
  readonly halfLength: number;
  readonly halfDepth: number;
}

/**
 * The half-thickness the old engine's thinnest library solids had — the
 * plinth's traced edges (`shell.ts`'s `LibraryShellSolids`, which the park's
 * invariant still reads) and the corner squares a capsule needed. The drawn
 * solids have no such figure; `check:library` keeps it as the allowance a
 * body's edge may stand into a drawn corner.
 */
export const END_HALF = 0.1;

/**
 * **Putting a thing in the reading room is two calls: its drawing made solid
 * ({@link drawn}, {@link moving}, {@link drawnInstance}), and its footprint
 * held clear of every spot she must stand on** ({@link disc}, {@link wall},
 * {@link box}) — the Reptile House's `ReptileProps`, which is the same rule.
 */
export class LibraryProps {
  readonly violations: string[] = [];
  /** Every solid made from a drawing here, in the order it was made. */
  readonly solids: LibrarySolid[] = [];
  /** Every placement's footprint, in the order it was held clear. */
  readonly footprints: LibraryFootprint[] = [];
  /** Every top she could land on, as placed — see {@link LibraryStandable}. */
  readonly standables: LibraryStandable[] = [];

  private readonly physics: Physics;
  private readonly keepOuts: readonly KeepOut[];

  constructor(physics: Physics) {
    this.physics = physics;
    this.keepOuts = libraryKeepOuts();
  }

  /**
   * A disc of floor a thing stands on, room-local — a lamp, a side table, a
   * cushion: its **footprint**, asserted clear of every keep-out. `topHalf`:
   * how much of its top she could stand on, measured off what is drawn — a
   * lamp's crown is its finial's point, not the shade's width.
   */
  disc(what: string, x: number, z: number, radius: number, top: PropTop, topHalf = Number.NaN): void {
    this.checkKeepOuts(what, [{ x, z }], radius, top);
    if (Number.isNaN(topHalf) || topHalf >= FOOT_HALF_WIDTH) this.standables.push({ what, top, footprint: { x, z, radius } });
    this.footprints.push({ what, shape: 'disc', top, points: [{ x, z }], radius, topHalf });
  }

  /**
   * A footprint between two room-local points, `half` either side of the line
   * (a disc of radius `half` when they are the same point) — as {@link disc}.
   */
  wall(what: string, a: LocalPoint, b: LocalPoint, half: number, top: PropTop): void {
    this.checkKeepOuts(what, [a, b], half, top);
    this.footprints.push({ what, shape: 'wall', top, points: [a, b], radius: half, topHalf: Number.NaN });
  }

  /**
   * **A box's footprint**, turned with its model — a bookcase, the desk, a
   * chair's seat or arm — asserted clear of every keep-out, its top where a
   * jump onto it lands. `standable: false` leaves it out of {@link standables}
   * (the secret shelf's two states, whose top is wherever the leaf is).
   */
  box(what: string, footprint: BoxFootprint, top: PropTop, topHalf = Number.NaN, standable = true): void {
    const yaw = (footprint.facing * Math.PI) / 180;
    const { halfLength, halfDepth } = footprint;
    const corners: LocalPoint[] = [];
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      corners.push({
        x: footprint.x + Math.cos(yaw) * sx * halfLength + Math.sin(yaw) * sz * halfDepth,
        z: footprint.z - Math.sin(yaw) * sx * halfLength + Math.cos(yaw) * sz * halfDepth,
      });
    }
    this.checkBoxKeepOuts(what, footprint, top);
    if (standable && (Number.isNaN(topHalf) || topHalf >= FOOT_HALF_WIDTH)) this.standables.push({ what, top, footprint });
    this.footprints.push({ what, shape: 'box', top, points: corners, radius: 0, topHalf });
  }

  /**
   * **What is drawn, solid as it is drawn** (#891): the physics world's solid
   * for a piece, made from its drawing (`physics/solids.ts`) — `'box'` for a
   * bookcase, the desk, a wall; `'hull'` for a lamp, a table, a cushion, the
   * cat; `'mesh'` for a floor or a chair she sits in.
   */
  drawn(what: string, drawing: Object3D | readonly Object3D[], shape: SolidShape): Solid {
    const solid = this.physics.solid(drawing, shape, what);
    this.solids.push({ what, solid });
    return solid;
  }

  /**
   * **What is drawn and moves, solid as it is drawn** (#891): one solid made
   * from `drawing`, posed by its own matrix at every step — the secret
   * shelf's leaf, turning on its hinge (`Physics.movingSolid`).
   */
  moving(what: string, drawing: Object3D, shape: SolidShape): Mover {
    const solid = this.physics.movingSolid(drawing, shape, what);
    this.solids.push({ what, solid });
    return solid;
  }

  /** {@link drawn} for a mesh of several parts baked into one draw (a bookcase and its lamps): a solid to each part, all by one name. */
  drawnParts(what: string, drawing: Mesh, parts: readonly BufferGeometry[], shape: SolidShape): void {
    for (const part of parts) this.solids.push({ what, solid: this.physics.solidPart(drawing, part, shape, what) });
  }

  /** {@link drawnParts} for every instance of an instanced drawing (the wall bookcases), each by its own name. */
  drawnInstanceParts(whats: readonly string[], drawing: InstancedMesh, parts: readonly BufferGeometry[], shape: SolidShape): void {
    if (whats.length !== drawing.count) throw new Error(`Library: ${whats.length} names for the ${drawing.count} instances of '${drawing.name}'`);
    const solids = this.physics.solidInstanceParts(drawing, parts, shape, (instance) => whats[instance]!);
    for (const solid of solids) this.solids.push({ what: solid.what, solid });
  }

  /** Throws with every solid found inside a keep-out — call once, after everything is placed. */
  assertClear(): void {
    if (this.violations.length === 0) return;
    throw new Error(
      `${this.violations.length} Library solid(s) block a spot a child must be able to stand on:\n` +
        this.violations.map((line) => `  - ${line}`).join('\n'),
    );
  }

  /**
   * Records every keep-out a solid comes into. **A solid she steps onto takes
   * no spot away**: a top within one step of the floor (`BUILDING_STEP_UP`,
   * the cushions on the story rug) is somewhere she stands, on top, exactly as
   * a deck of that height would be — so only a solid taller than a step can
   * block a spot she must be able to stand on.
   */
  /** {@link checkKeepOuts} for a turned box: how far each keep-out's centre is outside the drawn box. */
  private checkBoxKeepOuts(what: string, footprint: BoxFootprint, top: PropTop): void {
    if (top <= BUILDING_STEP_UP) return;
    const yaw = (footprint.facing * Math.PI) / 180;
    for (const keepOut of this.keepOuts) {
      const dx = keepOut.x - footprint.x;
      const dz = keepOut.z - footprint.z;
      const along = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      const out = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      const ox = Math.max(Math.abs(along) - footprint.halfLength, 0);
      const oz = Math.max(Math.abs(out) - footprint.halfDepth, 0);
      const clearance = Math.hypot(ox, oz) - keepOut.radius;
      if (clearance < 0) {
        this.violations.push(`${what} comes ${(-clearance).toFixed(2)} m into ${keepOut.what} at (${keepOut.x}, ${keepOut.z}) r ${keepOut.radius.toFixed(2)}`);
      }
    }
  }

  private checkKeepOuts(what: string, points: readonly LocalPoint[], radius: number, top: PropTop): void {
    if (top <= BUILDING_STEP_UP) return;
    for (const keepOut of this.keepOuts) {
      const distance =
        points.length === 1 ? Math.hypot(keepOut.x - points[0]!.x, keepOut.z - points[0]!.z) : segmentDistance(points[0]!, points[1]!, keepOut);
      const clearance = distance - radius - keepOut.radius;
      if (clearance < 0) {
        this.violations.push(`${what} comes ${(-clearance).toFixed(2)} m into ${keepOut.what} at (${keepOut.x}, ${keepOut.z}) r ${keepOut.radius.toFixed(2)}`);
      }
    }
  }
}

/**
 * **The box footprint that covers a model in every pose it is drawn in** — a
 * creature that breathes, turns its head and flicks its tail (#719: the baby
 * dragon, the library cat). Each of `poses` is applied in turn and every
 * visible point of `root` (outlines included, in `root`'s own frame) is taken
 * into one plan extent; that extent, turned to `facing` about `at`, is the
 * footprint — so the solid covers what is drawn on every frame, not only at
 * rest. Leave the model at rest yourself afterwards: this does not know what
 * rest is.
 *
 * Measure before the model is hung under anything hidden: `visiblePoints`
 * skips a mesh with a hidden ancestor, and a footprint of nothing is thrown.
 */
/**
 * A {@link posedFootprint}'s plan, and the highest any pose draws — in the
 * measured root's own frame — so a body's top covers a lifted head or an ear
 * as well as its plan does (the Step-13 re-review: tops were measured at rest).
 */
export type PosedFootprint = BoxFootprint & { readonly top: number };

export function posedFootprint(root: Object3D, poses: readonly (() => void)[], at: LocalPoint, facing: number): PosedFootprint {
  let minX = Infinity;
  let maxY = -Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const pose of poses.length > 0 ? poses : [() => {}]) {
    pose();
    visiblePoints(root, (point) => {
      if (point.x < minX) minX = point.x;
      if (point.x > maxX) maxX = point.x;
      if (point.z < minZ) minZ = point.z;
      if (point.z > maxZ) maxZ = point.z;
      if (point.y > maxY) maxY = point.y;
    });
  }
  if (!Number.isFinite(minX)) throw new Error(`posedFootprint: '${root.name}' draws nothing to measure (is it under something hidden?)`);
  const yaw = (facing * Math.PI) / 180;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  return {
    x: at.x + cx * Math.cos(yaw) + cz * Math.sin(yaw),
    z: at.z - cx * Math.sin(yaw) + cz * Math.cos(yaw),
    facing,
    halfLength: (maxX - minX) / 2,
    halfDepth: (maxZ - minZ) / 2,
    top: maxY,
  };
}

/** `count` values evenly from `from` to `to`, both ends included — a range of poses to measure a body over ({@link posedFootprint}). */
export function sweep(from: number, to: number, count: number): number[] {
  if (count < 2) return [from];
  return Array.from({ length: count }, (_, i) => from + ((to - from) * i) / (count - 1));
}

/** XZ distance from `p` to the segment `a`-`b`. */
export function segmentDistance(a: LocalPoint, b: LocalPoint, p: LocalPoint): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length2 = dx * dx + dz * dz;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / length2));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

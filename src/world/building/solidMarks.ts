import type { InstancedMesh, Object3D } from 'three';
import type { Mover, Physics, Solid, SolidShape } from '../../physics/Physics';

/**
 * **Which of the castle's drawn parts are solid, said where each is drawn** (#891).
 *
 * The castle is drawn by builders that have no physics world to hand: the
 * shell is a field of `Building` built before its constructor has the
 * collision world, and `BuildingShell`, `dressDeck`, `dressCastle` and the
 * kiosks are all built bare by the check scripts. So a builder **marks** the
 * mesh it has just made — this is solid, as a box / hull / its own triangles,
 * and this is what it is — and whoever puts the tree into the park registers
 * every mark under it with {@link registerMarkedSolids}. The solid is still
 * made from the drawing, at the drawing's own world matrix (`physics/solids.ts`):
 * the mark says only *which* drawing and *how closely*.
 *
 * Registering is idempotent: a mark remembers the solid it became, so walking
 * a floor group again after the lazy interior has been furnished into it adds
 * the new marks and nothing twice.
 */
interface SolidMark {
  readonly shape: SolidShape;
  readonly what: string;
  /** For an instanced mesh: which instances, one solid each (all when absent). */
  readonly instances?: readonly number[] | 'all';
  /** A part that moves (a lift's sliding leaf): one solid posed by its own drawing at every step. */
  readonly moving?: true;
  /** What it became, once registered (empty for a moving part, which became {@link mover}). */
  solids: Solid[] | null;
  mover?: Mover;
}

const KEY = 'solidMark';

/** Is this `userData` entry a mark on something that never moves? Then it is nobody's handle on it: it has said what it had to once registered. */
export const isStillMark = (key: string, value: unknown): boolean => key === KEY && !(value as SolidMark).moving;

/** Marks `drawn` (a mesh, or a group and everything in it) solid as `shape`. Returns it. */
export function markSolid<T extends Object3D>(drawn: T, shape: SolidShape, what: string): T {
  const mark: SolidMark = { shape, what, solids: null };
  drawn.userData[KEY] = mark;
  return drawn;
}

/**
 * Marks `drawn`, a part that moves, solid as `shape` wherever it has moved
 * to: registered as one moving solid, posed by its own matrix at every step
 * (`Physics.movingSolid`) — a lift's sliding leaf. Returns it.
 */
export function markMoving<T extends Object3D>(drawn: T, shape: SolidShape, what: string): T {
  const mark: SolidMark = { shape, what, moving: true, solids: null };
  drawn.userData[KEY] = mark;
  return drawn;
}

/** Marks every instance of `mesh` (or those in `indices`) as a solid of its own, shaped `shape`. Returns it. */
export function markSolidInstances(mesh: InstancedMesh, shape: SolidShape, what: string, indices?: readonly number[]): InstancedMesh {
  const mark: SolidMark = { shape, what, instances: indices ?? 'all', solids: null };
  mesh.userData[KEY] = mark;
  return mesh;
}

/**
 * Makes every marked drawing at or under `root` a physics solid, once. A
 * marked object is solid with everything it holds, so nothing below a mark is
 * looked at. Returns how many solids this call added.
 */
export function registerMarkedSolids(physics: Physics, root: Object3D): number {
  let added = 0;
  const visit = (object: Object3D): void => {
    const mark = object.userData[KEY] as SolidMark | undefined;
    if (mark) {
      if (mark.solids === null) {
        if (mark.moving) {
          mark.mover = physics.movingSolid(object, mark.shape, mark.what);
          mark.solids = [];
          added += 1;
        } else if (mark.instances !== undefined) {
          const mesh = object as InstancedMesh;
          mark.solids = physics.solidInstances(mesh, mark.shape, mark.what, mark.instances === 'all' ? undefined : mark.instances);
        } else {
          mark.solids = [physics.solid(object, mark.shape, mark.what)];
        }
        added += mark.solids.length;
      }
      return;
    }
    for (const child of object.children) visit(child);
  };
  visit(root);
  return added;
}

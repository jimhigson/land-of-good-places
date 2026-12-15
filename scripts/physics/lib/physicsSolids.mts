/**
 * **The park's solids, as the physics world has them** (#891): every
 * collider that is a thing to walk at, with the few numbers a probe needs
 * (where its middle is, how far it reaches, how high it goes) and the one
 * question that says whether she got into it.
 *
 * The probes used to march at the old engine's list of footprints. Those are
 * gone from the park: what is solid is now only ever what the physics world
 * holds, made from the drawing. So the targets come from there.
 *
 * **Into it**, not "near its middle": {@link PhysicsSolid.penetration} is how
 * far her capsule is inside the collider (Rapier's contact between the two
 * shapes), which sees a 10 cm fence as well as a castle wall — the old
 * footprint-depth test could never call anything thinner than half a metre
 * `through`. A character body that is stopped by a solid sits a skin off it,
 * so a few centimetres is already a walk that got in.
 */
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { ASK, type Physics } from '../../../src/physics/Physics.ts';
import { worldParts } from '../../../src/physics/colliderOutline.ts';

type Collider = RAPIER_NS.Collider;

export interface PhysicsSolid {
  readonly collider: Collider;
  readonly owner: string;
  /** What it is (`Physics.infoOf(...).what`). */
  readonly kind: string;
  readonly min: Vector3;
  readonly max: Vector3;
  /** The middle of its bounds across the ground. */
  readonly centreX: number;
  readonly centreZ: number;
  /** Half the diagonal of its bounds across the ground. */
  readonly reach: number;
  /** The smaller half-extent of its bounds across the ground. */
  readonly halfWidth: number;
}

/** Physics kinds that are floors (things she walks on, not at). */
export const FLOOR = /ground|deck|platform|ramp|floor|stair|step|plaza/;

/** Is this collider one of the crowd (a child or a companion)? */
export function isPerson(physics: Physics, c: Collider): boolean {
  const what = physics.infoOf(c)?.what ?? '';
  return what.startsWith('child: ') || what.startsWith('companion: ');
}

/**
 * Does any question the game asks of the world see this collider
 * (`Physics.ASK`, the groups every one of them asks with)? Not the ball pit's
 * loose balls, nor its wall that only keeps them in: nobody stands on, walks
 * into or is placed against either.
 */
export function isAsked(c: Collider): boolean {
  const groups = c.collisionGroups() >>> 0;
  return ((groups >>> 16) & ASK & 0xffff) !== 0 && ((ASK >>> 16) & groups & 0xffff) !== 0;
}

/** Does this collider move (on a body that is not fixed)? */
export function isMoving(c: Collider): boolean {
  const parent = c.parent();
  return parent !== null && !parent.isFixed();
}

const _q = new Quaternion();
const _v = new Vector3();

/** The collider's bounds in the world, from its own shape (Rapier 0.21 has no AABB query on a collider). */
export function boundsOf(R: Physics['R'], c: Collider): { min: Vector3; max: Vector3 } | null {
  const shape = c.shape;
  const t = c.translation();
  const r = c.rotation();
  _q.set(r.x, r.y, r.z, r.w);
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const add = (x: number, y: number, z: number): void => {
    _v.set(x, y, z).applyQuaternion(_q);
    _v.x += t.x;
    _v.y += t.y;
    _v.z += t.z;
    min.min(_v);
    max.max(_v);
  };
  const box = (hx: number, hy: number, hz: number): void => {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) add(sx * hx, sy * hy, sz * hz);
  };
  switch (shape.type) {
    case R.ShapeType.ConvexPolyhedron:
    case R.ShapeType.TriMesh: {
      const v = (shape as RAPIER_NS.ConvexPolyhedron | RAPIER_NS.TriMesh).vertices;
      for (let i = 0; i < v.length; i += 3) add(v[i]!, v[i + 1]!, v[i + 2]!);
      break;
    }
    case R.ShapeType.Compound: {
      // The boundary wall's runs: every corner of every hull, already in the world.
      for (const part of worldParts(c) ?? []) {
        const p = part.points;
        for (let i = 0; i < p.length; i += 3) {
          _v.set(p[i]!, p[i + 1]!, p[i + 2]!);
          min.min(_v);
          max.max(_v);
        }
      }
      break;
    }
    case R.ShapeType.Cuboid: {
      const h = (shape as RAPIER_NS.Cuboid).halfExtents;
      box(h.x, h.y, h.z);
      break;
    }
    case R.ShapeType.Ball: {
      const radius = (shape as RAPIER_NS.Ball).radius;
      box(radius, radius, radius);
      break;
    }
    case R.ShapeType.Cylinder:
    case R.ShapeType.Cone: {
      const s = shape as RAPIER_NS.Cylinder;
      box(s.radius, s.halfHeight, s.radius);
      break;
    }
    case R.ShapeType.Capsule: {
      const s = shape as RAPIER_NS.Capsule;
      box(s.radius, s.halfHeight + s.radius, s.radius);
      break;
    }
    default:
      return null;
  }
  return Number.isFinite(min.x) ? { min, max } : null;
}

/**
 * Every collider in the physics world that is a thing to walk at: not a
 * sensor (a closure is for routes, not for her), not one of the crowd, not
 * moving, and passing `keep`. Bounds the probe cannot read (a shape type it
 * does not know) are counted in `unread`.
 */
export function physicsSolids(
  physics: Physics,
  keep: (owner: string, kind: string, c: Collider) => boolean = () => true,
): { solids: PhysicsSolid[]; unread: number } {
  const solids: PhysicsSolid[] = [];
  let unread = 0;
  physics.world.forEachCollider((c) => {
    if (c.isSensor() || isMoving(c) || isPerson(physics, c)) return;
    const info = physics.infoOf(c);
    const owner = info?.owner ?? '';
    const kind = info?.what ?? '';
    if (!keep(owner, kind, c)) return;
    const bounds = boundsOf(physics.R, c);
    if (!bounds) {
      unread += 1;
      return;
    }
    const { min, max } = bounds;
    solids.push({
      collider: c,
      owner,
      kind,
      min,
      max,
      centreX: (min.x + max.x) / 2,
      centreZ: (min.z + max.z) / 2,
      reach: Math.hypot(max.x - min.x, max.z - min.z) / 2,
      halfWidth: Math.min(max.x - min.x, max.z - min.z) / 2,
    });
  });
  return { solids, unread };
}

/**
 * How far `body`'s collider is inside `solid`, metres (0 when they do not
 * overlap). Asked of the shapes, so it answers for a disabled collider too —
 * which is what lets a control take the solid out and still measure.
 */
export function penetration(solid: PhysicsSolid, body: Collider): number {
  const contact = solid.collider.contactCollider(body, 0);
  return contact && contact.distance < 0 ? -contact.distance : 0;
}

/** Is (x, z) over the solid's bounds, shrunk by `inset`? */
export function over(solid: PhysicsSolid, x: number, z: number, inset = 0): boolean {
  return x >= solid.min.x + inset && x <= solid.max.x - inset && z >= solid.min.z + inset && z <= solid.max.z - inset;
}

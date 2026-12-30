import { Box3, Frustum, Matrix4, Vector3, type Camera, type Sphere } from 'three';

/** A hole in a wall, in world space: its corners in order round it, and a point on the inner side of its wall. */
export interface Opening {
  readonly corners: readonly Vector3[];
}

/**
 * **Can anything in `room` be seen from this camera?** Asked of the camera that
 * is about to draw, so what is in there is drawn exactly while there is a line
 * of sight to it, and never comes or goes in front of anybody.
 *
 * The castle has no way to see in but its openings. From inside, yes. From
 * outside, only through an opening that is itself in the picture, and only what
 * is in the cone from the eye through that opening's edges: if every corner of
 * the room is outside one side of the cone, none of the room is in it. The
 * errors are all one way: it may say yes to what is just hidden, never no to
 * what is seen.
 */
export class RoomSight {
  private readonly openings: readonly Opening[];
  /** Everything there is to see, as boxes: each its corners. */
  private readonly room: readonly (readonly Vector3[])[];
  private readonly inside: (eye: Vector3) => boolean;
  private readonly middle = new Vector3();

  constructor(openings: readonly Opening[], room: readonly (readonly Vector3[])[], inside: (eye: Vector3) => boolean) {
    this.openings = openings;
    this.room = room;
    this.inside = inside;
    const all = room.flat();
    for (const corner of all) this.middle.addScaledVector(corner, 1 / all.length);
  }

  /** From `eye`, whichever way it looks. */
  from(eye: Vector3): boolean {
    return this.inside(eye) || this.openings.some((opening) => this.through(opening, eye));
  }

  /** From `camera`, in its own picture, by any opening there is a way through just now. */
  by(camera: Camera, isOpen: (opening: number) => boolean = () => true): boolean {
    camera.updateWorldMatrix(true, false);
    _eye.setFromMatrixPosition(camera.matrixWorld);
    if (this.inside(_eye)) return true;
    _view.setFromProjectionMatrix(_matrix.multiplyMatrices(camera.projectionMatrix, _inverse.copy(camera.matrixWorld).invert()));
    return this.openings.some((opening, i) => isOpen(i) && _view.intersectsBox(_box.setFromPoints(opening.corners as Vector3[])) && this.through(opening, _eye));
  }

  /** The other way: can `thing`, outside, be seen from `camera` in the room? By the same cone, through an open one. */
  out(thing: Sphere, camera: Camera, isOpen: (opening: number) => boolean): boolean {
    _eye.setFromMatrixPosition(camera.matrixWorld);
    const { center, radius } = thing;
    _around.forEach((corner, i) => corner.set(i & 1 ? radius : -radius, i & 2 ? radius : -radius, i & 4 ? radius : -radius).add(center)); // flat-ok: a box round the thing, whichever way up
    _view.setFromProjectionMatrix(_matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    return this.openings.some((opening, i) => isOpen(i) && _view.intersectsBox(_box.setFromPoints(opening.corners as Vector3[])) && reaches(opening.corners, _eye, _around));
  }

  private through({ corners }: Opening, eye: Vector3): boolean {
    // Outside the wall the opening is in, or it is not a way in.
    const [a, b, c] = corners;
    if (!a || !b || !c) return false;
    _normal.crossVectors(_u.subVectors(b, a), _v.subVectors(c, a));
    const facing = Math.sign(_normal.dot(_u.subVectors(this.middle, a)));
    if (facing * _normal.dot(_u.subVectors(eye, a)) >= 0) return false;
    return this.room.some((box) => reaches(corners, eye, box));
  }
}

/** Is any of `box` in the cone from `eye` through an opening? Each of the cone's sides is asked to have some of it on its inner side. */
function reaches(corners: readonly Vector3[], eye: Vector3, box: readonly Vector3[]): boolean {
  for (let i = 0; i < corners.length; i += 1) {
    const p = corners[i]!;
    const q = corners[(i + 1) % corners.length]!;
    const r = corners[(i + 2) % corners.length]!;
    _normal.crossVectors(_u.subVectors(p, eye), _v.subVectors(q, eye));
    const within = Math.sign(_normal.dot(_u.subVectors(r, eye)));
    if (!box.some((corner) => within * _normal.dot(_u.subVectors(corner, eye)) >= 0)) return false;
  }
  return true;
}

const _eye = new Vector3();
const _u = new Vector3();
const _v = new Vector3();
const _normal = new Vector3();
const _view = new Frustum();
const _matrix = new Matrix4();
const _inverse = new Matrix4();
const _box = new Box3();
const _around = Array.from({ length: 8 }, () => new Vector3());

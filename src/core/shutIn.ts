import { Frustum, Matrix4, Vector3, type Camera } from 'three';

/**
 * **What a camera inside a closed room can see of everything outside it**
 * (Jim, 30 Dec 2026, of the castle's hall: *"While inside the hall we can stop
 * rendering almost all of the outside world anyway"*): nothing while its doors
 * are shut, and through an open doorway only what is in the cone from the eye
 * through its edges. The errors are all one way: it may say a hidden thing can
 * be seen, never the other way round.
 *
 * The room asks {@link ShutIn.look} once for each picture; whatever picks what
 * to draw or to keep lively asks the rest (`world/itemCull.ts`,
 * `entities/npc/InstancedCrowd.ts`, `entities/npc/simLod.ts`).
 */
export class ShutIn {
  /** 0: not in a closed room, so everything is as ever. 1: nothing outside can be seen. 2 and up: what is through that doorway. */
  state = 0;
  /** Whether daylight from an open door falls on anything in the picture: the sun's shadows are drawn only then. */
  daylit = true;
  private rooms: readonly Float64Array[] = [];
  private readonly cone = new Float64Array(16);

  get nothingOutside(): boolean {
    return this.state === 1;
  }

  /**
   * With more than one picture on the screen (`game/render/ParkRender.ts`):
   * some picture of the last frame other than the last drawn, which is player
   * one's and is what {@link state} is left as, could see out. What rests
   * while nothing outside can be seen asks this too, with two players.
   */
  othersSeeOut = false;

  /** The camera is in no closed room. */
  clear(): void {
    this.state = 0;
    this.daylit = true;
  }

  /**
   * `camera` is inside `rooms` (each the planes round a part of it, facing in).
   * `openings` are its doorways, `isOpen` which of them there is any way
   * through, and `daylight` the corners of the part of the room each lights.
   */
  look(camera: Camera, rooms: readonly Float64Array[], openings: readonly (readonly Vector3[])[], daylight: readonly (readonly Vector3[])[], isOpen: (opening: number) => boolean): void {
    this.rooms = rooms;
    _eye.setFromMatrixPosition(camera.matrixWorld);
    _view.setFromProjectionMatrix(_matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let through = -1;
    this.daylit = false;
    for (let i = 0; i < openings.length; i += 1) {
      if (!isOpen(i)) continue;
      if (inPicture(daylight[i]!)) this.daylit = true;
      if (!inPicture(openings[i]!)) continue;
      // Two doorways in one picture: as ever.
      if (through >= 0) return this.clear();
      through = i;
    }
    this.state = through < 0 ? 1 : 2 + through;
    if (through < 0) return;
    const corners = openings[through]!;
    for (let i = 0; i < 4; i += 1) {
      const p = corners[i]!;
      const q = corners[(i + 1) % 4]!;
      const r = corners[(i + 2) % 4]!;
      _normal.crossVectors(_u.subVectors(p, _eye), _v.subVectors(q, _eye)).normalize();
      if (_normal.dot(_u.subVectors(r, _eye)) < 0) _normal.negate();
      this.cone.set([_normal.x, _normal.y, _normal.z, SPARE - _normal.dot(_eye)], i * 4);
    }
  }

  /** Whether none of a sphere can be seen. */
  hidesSphere(x: number, y: number, z: number, radius: number): boolean {
    if (this.state === 0) return false;
    for (const room of this.rooms) if (sphereIn(room, x, y, z, radius)) return false;
    return this.state === 1 || !sphereIn(this.cone, x, y, z, radius);
  }

  /** Whether none of a box can be seen: 6 floats from `at`, its lowest corner and its highest. */
  hidesBox(box: ArrayLike<number>, at = 0): boolean {
    if (this.state === 0) return false;
    for (const room of this.rooms) if (boxIn(room, box, at)) return false;
    return this.state === 1 || !boxIn(this.cone, box, at);
  }
}

/** The one the park is drawn by. */
export const shutIn = new ShutIn();

/** Past the edges of a doorway, metres: the width of a line round a thing. */
const SPARE = 0.15;

function sphereIn(planes: Float64Array, x: number, y: number, z: number, radius: number): boolean {
  for (let p = 0; p < planes.length; p += 4) if (planes[p]! * x + planes[p + 1]! * y + planes[p + 2]! * z + planes[p + 3]! < -radius) return false;
  return true;
}

function boxIn(planes: Float64Array, box: ArrayLike<number>, at: number): boolean {
  for (let p = 0; p < planes.length; p += 4) {
    const a = planes[p]!, b = planes[p + 1]!, c = planes[p + 2]!;
    if (a * box[a > 0 ? at + 3 : at]! + b * box[b > 0 ? at + 4 : at + 1]! + c * box[c > 0 ? at + 5 : at + 2]! + planes[p + 3]! < 0) return false;
  }
  return true;
}

/** Whether any of what `corners` go round could be in the picture: not all of them are past one side of it. */
function inPicture(corners: readonly Vector3[]): boolean {
  return _view.planes.every((plane) => corners.some((corner) => plane.distanceToPoint(corner) >= -SPARE));
}

/** The planes round `corners`, square to `axes` and facing in, `spare` metres out. */
export function planesRound(corners: readonly Vector3[], axes: readonly Vector3[], spare: number): Float64Array {
  const planes: number[] = [];
  for (const axis of axes) {
    const along = corners.map((corner) => corner.dot(axis));
    planes.push(axis.x, axis.y, axis.z, spare - Math.min(...along), -axis.x, -axis.y, -axis.z, spare + Math.max(...along));
  }
  return new Float64Array(planes);
}

const _eye = new Vector3();
const _u = new Vector3();
const _v = new Vector3();
const _normal = new Vector3();
const _view = new Frustum();
const _matrix = new Matrix4();

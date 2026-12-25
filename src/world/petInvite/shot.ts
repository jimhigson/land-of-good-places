import { FrontSide, InstancedMesh, Line3, Matrix4, Mesh, Triangle, Vector3, type BufferGeometry, type Material, type Object3D, type Scene } from 'three';
import type { IsoCamera } from '../../core/IsoCamera';
import { containZoom, shotAngles } from '../reptileHouse/exhibitCamera';
import { isOutdoors, upFor } from '../up';
import { playBoundsAt } from '../spaceBounds';
import { terrainHeight } from '../terrain';

/**
 * **Where the camera stands to see her and the pet from the side** (#1085):
 * low, close, and with nothing between it and either of them.
 *
 * Everything drawn within reach is copied once as plain triangles
 * ({@link gather}), and each place the camera might stand is asked whether a
 * line from it to her, and to the pet, crosses one. The first that sees all of
 * both, in the order a person would choose them, is the shot. Both halves are
 * done a little a frame ({@link solve} is a generator).
 */

/** Somebody in the shot. */
export interface Actor {
  /** Where its feet will be. */
  readonly at: Vector3;
  readonly height: number;
  /** How far it reaches to each side. */
  readonly radius: number;
  /** The widest of it, a head included: all of this is kept in the picture. */
  readonly wide: number;
  /** The part of it that is hidden whatever is done, from its feet up, 0 to 1. */
  readonly sunk: number;
}

export interface Shot {
  readonly eye: Vector3;
  readonly focus: Vector3;
  readonly yawDegrees: number;
  readonly pitchDegrees: number;
  readonly distance: number;
  readonly zoom: number;
  /** How much of the two of them can be seen, 0 to 1. */
  readonly seen: number;
}

/** Everything drawn round a place: nine numbers a triangle, and whether its back is drawn too. */
export interface Surroundings {
  readonly corners: Float32Array;
  readonly twoSided: Uint8Array;
  readonly count: number;
}

export interface Person {
  readonly at: Readonly<Vector3>;
  readonly radius: number;
  readonly height: number;
}

/** Nothing further from the pair than this can be in the way, metres. */
export const REACH = 8.5;
/** A little's work between looks at the clock. */
const TRIANGLES_A_LOOK = 4000;

/** Round from square on, degrees; how steeply down, degrees; how far off, metres. In the order they are liked. */
const SWINGS = [0, 14, -14, 28, -28, 42, -42] as const;
const PITCHES = [9, 15, 22] as const;
const DISTANCES = [5.2, 4.2, 6.4, 3.4] as const;
/** The least clear air round the camera, metres. */
const EYE_CLEAR = 0.35;
/** The picture's edge, as a share of half of it. */
const MARGIN = 0.07;
/** Air over their heads for what she says, metres. */
const HEADROOM = 0.75;
/** How far to each side of the middle nothing should stand close to the camera, metres. */
const AIR_BESIDE = [1.7, 2.7];
/**
 * A room is built to be looked into from the way the game always looks: its
 * drawn walls are across from there, and its other edges are open. The more a
 * view is swung from that way, the more of the open edge is behind them.
 */
const BACKDROP = 0.16;
/** How many clear views are looked at for one with nothing close beside them. */
const SECOND_LOOKS = 30;

const _box = /* @__PURE__ */ new Vector3();
const _matrix = /* @__PURE__ */ new Matrix4();
const _centre = /* @__PURE__ */ new Vector3();

function seeThrough(material: Material | Material[]): boolean {
  const all = Array.isArray(material) ? material : [material];
  return all.every((one) => !one.visible || one.colorWrite === false || (one.transparent && one.opacity < 0.95));
}

/** Copies what is drawn within `reach` of `about`. Yields as it goes. */
export function* gather(scene: Scene, about: Readonly<Vector3>, ignore: readonly (Object3D | null)[], reach = REACH): Generator<void, Surroundings> {
  const skip = new Set(ignore);
  const meshes: Mesh[] = [];
  const visit = (object: Object3D): void => {
    if (!object.visible || skip.has(object)) return;
    // Grass is laid flat for the scene (`scene.ts`), never looked round.
    if ((object as Mesh).isMesh && !object.name.startsWith('castle-roof-grass') && !seeThrough((object as Mesh).material)) meshes.push(object as Mesh);
    for (const child of object.children) visit(child);
  };
  visit(scene);
  yield;

  let corners = new Float32Array(9 * 8192);
  let twoSided = new Uint8Array(8192);
  let count = 0;
  let work = 0;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const take = function* (geometry: BufferGeometry, matrix: Matrix4, both: boolean): Generator<void> {
    const position = geometry.getAttribute('position');
    if (!position) return;
    const index = geometry.index;
    const total = index ? index.count : position.count;
    const start = Math.max(0, geometry.drawRange.start);
    const end = Math.min(total, start + geometry.drawRange.count);
    for (let i = start; i + 2 < end; i += 3) {
      a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrix);
      b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(matrix);
      c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(matrix);
      work += 1;
      if (work % TRIANGLES_A_LOOK === 0) yield;
      if (Math.min(a.x, b.x, c.x) > about.x + reach || Math.max(a.x, b.x, c.x) < about.x - reach) continue;
      if (Math.min(a.z, b.z, c.z) > about.z + reach || Math.max(a.z, b.z, c.z) < about.z - reach) continue;
      if (Math.min(a.y, b.y, c.y) > about.y + reach || Math.max(a.y, b.y, c.y) < about.y - reach) continue;
      if ((count + 1) * 9 > corners.length) {
        const more = new Float32Array(corners.length * 2);
        more.set(corners);
        corners = more;
        const sides = new Uint8Array(twoSided.length * 2);
        sides.set(twoSided);
        twoSided = sides;
      }
      corners.set([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z], count * 9);
      twoSided[count] = both ? 1 : 0;
      count += 1;
    }
  };
  const near = (geometry: BufferGeometry, matrix: Matrix4): boolean => {
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const sphere = geometry.boundingSphere;
    if (!sphere) return false;
    _centre.copy(sphere.center).applyMatrix4(matrix);
    return _centre.distanceTo(about) < sphere.radius * matrix.getMaxScaleOnAxis() + reach;
  };
  for (const mesh of meshes) {
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const both = material?.side !== FrontSide;
    if (mesh instanceof InstancedMesh) {
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.getMatrixAt(i, _matrix);
        _matrix.premultiply(mesh.matrixWorld);
        work += 20;
        if (work % TRIANGLES_A_LOOK < 20) yield;
        if (near(mesh.geometry, _matrix)) yield* take(mesh.geometry, _matrix.clone(), both);
      }
    } else if (near(mesh.geometry, mesh.matrixWorld)) {
      yield* take(mesh.geometry, mesh.matrixWorld.clone(), both);
    }
  }
  return { corners, twoSided, count };
}

/** Whether a drawn triangle is between `from` and `to`. Möller and Trumbore's test, over the flat list. */
export function crossed(around: Surroundings, from: Readonly<Vector3>, to: Readonly<Vector3>): boolean {
  const { corners, twoSided, count } = around;
  const dx = to.x - from.x;
  const dy = to.y - from.y; // flat-ok: a straight line between two points
  const dz = to.z - from.z;
  for (let t = 0, i = 0; t < count; t += 1, i += 9) {
    const ax = corners[i]!;
    const ay = corners[i + 1]!;
    const az = corners[i + 2]!;
    const e1x = corners[i + 3]! - ax;
    const e1y = corners[i + 4]! - ay;
    const e1z = corners[i + 5]! - az;
    const e2x = corners[i + 6]! - ax;
    const e2y = corners[i + 7]! - ay;
    const e2z = corners[i + 8]! - az;
    const px = dy * e2z - dz * e2y;
    const py = dz * e2x - dx * e2z;
    const pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (twoSided[t] ? Math.abs(det) < 1e-9 : det < 1e-9) continue;
    const inverse = 1 / det;
    const sx = from.x - ax;
    const sy = from.y - ay; // flat-ok: a straight line between two points
    const sz = from.z - az;
    const u = (sx * px + sy * py + sz * pz) * inverse;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y;
    const qy = sz * e1x - sx * e1z;
    const qz = sx * e1y - sy * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inverse;
    if (v < 0 || u + v > 1) continue;
    const along = (e2x * qx + e2y * qy + e2z * qz) * inverse;
    if (along > 0 && along < 0.99) return true;
  }
  return false;
}

const _triangle = /* @__PURE__ */ new Triangle();
const _nearest = /* @__PURE__ */ new Vector3();

/** Whether anything drawn is within `clear` of `eye`. */
function crowded(around: Surroundings, eye: Readonly<Vector3>, clear: number): boolean {
  const { corners, count } = around;
  for (let t = 0, i = 0; t < count; t += 1, i += 9) {
    if (Math.min(corners[i]!, corners[i + 3]!, corners[i + 6]!) > eye.x + clear || Math.max(corners[i]!, corners[i + 3]!, corners[i + 6]!) < eye.x - clear) continue;
    if (Math.min(corners[i + 2]!, corners[i + 5]!, corners[i + 8]!) > eye.z + clear || Math.max(corners[i + 2]!, corners[i + 5]!, corners[i + 8]!) < eye.z - clear) continue;
    _triangle.a.fromArray(corners, i);
    _triangle.b.fromArray(corners, i + 3);
    _triangle.c.fromArray(corners, i + 6);
    if (_triangle.closestPointToPoint(eye as Vector3, _nearest).distanceTo(eye) < clear) return true;
  }
  return false;
}

const _near = /* @__PURE__ */ new Vector3();
const _segment = /* @__PURE__ */ new Line3();
const _middle = /* @__PURE__ */ new Vector3();

/** Whether somebody standing about is between the two. */
function behindSomebody(people: readonly Person[], from: Readonly<Vector3>, to: Readonly<Vector3>): boolean {
  _segment.set(from as Vector3, to as Vector3);
  for (const person of people) {
    for (const up of [0.25, 0.6, 0.9]) {
      upFor(person.at.x, person.at.y, person.at.z, _middle).multiplyScalar(person.height * up).add(person.at);
      _segment.closestPointToPoint(_middle, true, _nearest);
      if (_nearest.distanceTo(_middle) < person.radius) return true;
    }
  }
  return false;
}

/** The places on an actor that must be seen. */
export function lookedAt(actor: Actor, across: Readonly<Vector3>, up: Readonly<Vector3>): Vector3[] {
  const from = Math.max(actor.sunk + 0.08, 0.25);
  const at = (share: number, side: number): Vector3 =>
    actor.at.clone().addScaledVector(up, actor.height * (from + (0.92 - from) * share)).addScaledVector(across, side * actor.radius * 0.6);
  return [at(0, 0), at(0.5, 0), at(1, 0), at(0.6, 1), at(0.6, -1)];
}

/** Everything of an actor that must be inside the picture: a box round it. */
function outline(actor: Actor, up: Readonly<Vector3>, over: number): Vector3[] {
  const points: Vector3[] = [];
  for (const share of [actor.sunk, 1]) {
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      points.push(
        actor.at
          .clone()
          .addScaledVector(up, actor.height * share + (share === 1 ? over : 0))
          .add(_box.set(x * actor.wide, 0, z * actor.wide)),
      );
    }
  }
  return points;
}

/** The best place to see `her` and `pet` from. `null` never: the least bad when nothing is clear. */
export function* solve(camera: IsoCamera, around: Surroundings, people: readonly Person[], her: Actor, pet: Actor, yawNow: number, mayStand: (eye: Readonly<Vector3>) => boolean): Generator<void, Shot> {
  const up = upFor(her.at.x, her.at.y, her.at.z, new Vector3());
  const across = pet.at.clone().sub(her.at);
  across.addScaledVector(up, -across.dot(up)).normalize();
  const out = new Vector3().crossVectors(across, up).normalize();
  const middle = her.at.clone().add(pet.at).multiplyScalar(0.5);
  const top = Math.max(her.height, pet.height + pet.at.clone().sub(her.at).dot(up));
  const focus = middle.clone().addScaledVector(up, (top + HEADROOM * 0.6) / 2);
  const bounds = playBoundsAt(her.at.x, her.at.z);
  const points = [...outline(her, up, HEADROOM), ...outline(pet, up, 0.1)];

  const indoors = !isOutdoors(her.at.x, her.at.z);
  const tries: { eye: Vector3; cost: number }[] = [];
  for (const side of [1, -1]) {
    for (const swing of SWINGS) {
      for (const pitch of PITCHES) {
        for (const [far, distance] of DISTANCES.entries()) {
          const turn = (swing * Math.PI) / 180;
          const lift = (pitch * Math.PI) / 180;
          const eye = focus
            .clone()
            .addScaledVector(out, side * Math.cos(turn) * Math.cos(lift) * distance)
            .addScaledVector(across, Math.sin(turn) * Math.cos(lift) * distance)
            .addScaledVector(up, Math.sin(lift) * distance);
          const yaw = (Math.atan2(eye.x - focus.x, eye.z - focus.z) * 180) / Math.PI;
          const swung = Math.abs(((((yaw - yawNow) % 360) + 540) % 360) - 180);
          // Out through a wall whose back is not drawn is a view, but not the first choice.
          const outside = !isOutdoors(eye.x, eye.z) && !bounds.contains(eye.x, eye.z) ? 30 : 0;
          tries.push({ eye, cost: Math.abs(swing) * 0.45 + (pitch - PITCHES[0]) * 0.7 + far * 5 + swung * (indoors ? BACKDROP : 0.05) + outside });
        }
      }
    }
  }
  tries.sort((a, b) => a.cost - b.cost);
  yield;

  const targets = [...lookedAt(her, across, up), ...lookedAt(pet, across, up)];
  // The air at each side of them, which a post close to the camera would fill.
  const air = AIR_BESIDE.flatMap((out) => [out, -out]).flatMap((out) => [0.3, 0.8].map((share) => middle.clone().addScaledVector(across, out).addScaledVector(up, top * share)));
  let best: { eye: Vector3; seen: number; zoom: number } | null = null;
  let clearest = Infinity;
  let since = 0;
  for (const { eye } of tries) {
    yield;
    if (isOutdoors(eye.x, eye.z) && eye.y < terrainHeight(eye.x, eye.z) + EYE_CLEAR) continue; // flat-ok: the ground's own height there
    if (!mayStand(eye) || crowded(around, eye, EYE_CLEAR)) continue;
    const zoom = containZoom(camera, eye, focus, points, [], MARGIN);
    if (zoom <= 0) continue;
    let missed = 0;
    for (const target of targets) {
      if (crossed(around, eye, target) || behindSomebody(people, eye, target)) missed += 1;
      // Not going to beat what there is.
      if (best && 1 - missed / targets.length < best.seen) break;
    }
    const seen = 1 - missed / targets.length;
    if (best && seen < best.seen) continue;
    // Only what is well on this side of them: a wall behind them is a fine thing to have there.
    let filled = 0;
    for (const place of air) if (crossed(around, eye, _near.lerpVectors(eye, place, 0.7))) filled += 1;
    if (!best || seen > best.seen || filled < clearest) {
      best = { eye, seen, zoom };
      clearest = filled;
    }
    if (missed > 0) continue;
    since += 1;
    if (filled === 0 || since >= SECOND_LOOKS) break;
  }
  const eye = best?.eye ?? focus.clone().addScaledVector(out, DISTANCES[0]).addScaledVector(up, 2);
  return { eye, focus, ...shotAngles(eye, focus), zoom: best?.zoom ?? containZoom(camera, eye, focus, points, [], MARGIN), seen: best?.seen ?? 0 };
}

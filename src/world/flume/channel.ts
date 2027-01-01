import { BoxGeometry, CylinderGeometry, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry } from 'three';
import { PALETTE } from '../../core/palette';
import type { Physics } from '../../physics/Physics';
import type { RidePlace } from '../thrillRide/frame';
import { TWO_WAY_STAIRS, type StationPlan } from '../thrillRide/station';
import type { CoursePose } from '../thrillRide/types';
import { FLUME_CIRCUIT, FLUME_LENGTH, FLUME_MARKS, FLUME_STATION_LANE, FLUME_WATER } from './circuit';
import { FLUME_WAY } from './course';
import { NOT_GROUND } from '../measuredTop';
import {
  FLUME_BAY,
  FLUME_DECK_DEPTH,
  FLUME_DECK_GAP,
  FLUME_DECK_HALF,
  FLUME_DECK_RISE,
  FLUME_ENVELOPE,
  FLUME_FLOOR,
  FLUME_FLOOR_THICK,
  FLUME_OUTSIDE,
  FLUME_POOL_RIM,
  FLUME_POOL_WALL,
  FLUME_POST,
  FLUME_RIB,
} from './dimensions';
import { flumeNode, flumePiece, joined, painted, paintedMaterial } from './kit';
import { POOL_EDGE, POOL_INLET_X, POOL_OUTLET_X, poolMouth } from './pool';
import { poolSurface } from './poolSurface';

/** The platform beside the channel. */
export const FLUME_STATION: StationPlan = {
  deckY: FLUME_WATER + FLUME_DECK_RISE,
  edgeZ: FLUME_STATION_LANE + FLUME_OUTSIDE + FLUME_DECK_GAP,
  depth: FLUME_DECK_DEPTH,
  half: FLUME_DECK_HALF,
  stairs: TWO_WAY_STAIRS,
};

/** Where the channel runs, metres round: out of the pool, by the station, and on until it is in the pool again. */
const crossing = (x: number, from: number): number => {
  const i = FLUME_CIRCUIT.findIndex((c, k) => c.s > from && (c.p[0] - x) * (FLUME_CIRCUIT[k + 1]!.p[0] - x) <= 0);
  return FLUME_CIRCUIT[i]!.s;
};
/** The channel's mouths reach this far into the pool, over its wall. */
const MOUTH = 0.35;
export const FLUME_CHANNEL_FROM = crossing(POOL_OUTLET_X, FLUME_MARKS.poolOut) - FLUME_LENGTH - MOUTH;
export const FLUME_CHANNEL_TO = crossing(POOL_INLET_X, FLUME_MARKS.lip) + MOUTH;

/** Bends pieces drawn along +z onto the water's way, `from` metres round. */
class Way {
  private readonly pose: CoursePose = { position: new Vector3(), turn: new Quaternion() };
  private readonly at = new Vector3();
  lay(piece: BufferGeometry, from: number): BufferGeometry {
    const position = piece.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      FLUME_WAY.poseAt(from + position.getZ(i), this.pose);
      this.at.set(position.getX(i), position.getY(i), 0).applyQuaternion(this.pose.turn).add(this.pose.position);
      position.setXYZ(i, this.at.x, this.at.y, this.at.z);
    }
    piece.computeVertexNormals();
    return piece;
  }
}

/** Every bay of the channel, laid end to end, with the belt in the ones on the lift. */
function channel(): BufferGeometry[] {
  const way = new Way();
  const count = Math.round((FLUME_CHANNEL_TO - FLUME_CHANNEL_FROM) / FLUME_BAY);
  const stretch = (FLUME_CHANNEL_TO - FLUME_CHANNEL_FROM) / count / FLUME_BAY;
  const bay = openEnds(flumePiece('bay').scale(1, 1, stretch));
  const belt = openEnds(flumePiece('belt').scale(1, 1, stretch));
  const out: BufferGeometry[] = [];
  for (let i = 0; i < count; i += 1) {
    const from = FLUME_CHANNEL_FROM + i * FLUME_BAY * stretch;
    out.push(way.lay(bay.clone(), from));
    if (from > FLUME_MARKS.liftFoot - 1.6 && from < FLUME_MARKS.liftTop + 0.4) out.push(way.lay(belt.clone(), from));
  }
  bay.dispose();
  belt.dispose();
  return out;
}

/** Drops the faces where one bay meets the next: nobody can see them, and two lie in each plane. */
function openEnds(bay: BufferGeometry): BufferGeometry {
  bay.computeBoundingBox();
  const { min, max } = bay.boundingBox!;
  const position = bay.getAttribute('position');
  const keep: number[] = [];
  for (let i = 0; i < position.count; i += 3) {
    const z = [0, 1, 2].map((k) => position.getZ(i + k));
    const end = [min.z, max.z].some((e) => z.every((each) => Math.abs(each - e) < 1e-4));
    if (!end) keep.push(i, i + 1, i + 2);
  }
  bay.setIndex(keep);
  const open = bay.toNonIndexed();
  bay.dispose();
  return open;
}

// flat-ok: the ride is drawn flat in its own design frame, which RidePlace.curve lays on the sphere
const UP = new Vector3(0, 1, 0);
function bar(a: Vector3, b: Vector3, radius: number, colour: number): BufferGeometry {
  const span = new Vector3().subVectors(b, a);
  const geometry = new CylinderGeometry(radius, radius, span.length(), 7);
  geometry.applyMatrix4(new Matrix4().compose(new Vector3().lerpVectors(a, b, 0.5), new Quaternion().setFromUnitVectors(UP, span.normalize()), new Vector3(1, 1, 1)));
  return painted(geometry, colour);
}

/** One trestle: its two posts, foot to head, as designed. */
export interface FlumeTrestle {
  readonly along: number;
  readonly posts: readonly (readonly [foot: Vector3, head: Vector3])[];
}

/** Metres between trestles, about; how far each side of the middle a head stands, and how much the posts spread for each metre they fall. */
const SPAN = 4.6;
const HEAD = 1.22;
const SPREAD = 0.035;
/** Under this a trestle is only a pair of stubs, and no bars cross it: over it a child walks beneath. */
const TALL = 3.4;

/** The space a log and its riders sweep, anywhere lower on the circuit: is `q` at least `gap` outside it, channel and all? */
function clearOfTheWay(q: Vector3, gap: number, except: number): boolean {
  for (let i = 0; i < FLUME_CIRCUIT.length; i += 2) {
    const c = FLUME_CIRCUIT[i]!;
    const round = Math.abs(c.s - except);
    if (Math.min(round, FLUME_LENGTH - round) < 3) continue;
    if (q.y < c.p[1] + FLUME_FLOOR - 0.1 || q.y > c.p[1] + FLUME_ENVELOPE.above + gap) continue;
    if (Math.hypot(q.x - c.p[0], q.z - c.p[2]) < FLUME_OUTSIDE + gap) return false;
  }
  return true;
}

/** Where the trestles stand: about every {@link SPAN} metres, moved along where the channel below is in the way. */
export function planTrestles(ground: (x: number, z: number) => number): readonly FlumeTrestle[] {
  const pose: CoursePose = { position: new Vector3(), turn: new Quaternion() };
  const q = new Vector3();
  /** `rake`: how far to one side both feet stand, where a trestle straight down would be in the way of the channel below. */
  const at = (along: number, rake: number): FlumeTrestle | null => {
    FLUME_WAY.poseAt(along, pose);
    const side = new Vector3(1, 0, 0).applyQuaternion(pose.turn);
    const under = UP.clone().applyQuaternion(pose.turn).multiplyScalar(FLUME_FLOOR - FLUME_FLOOR_THICK - FLUME_RIB / 2);
    const posts = [-1, 1].map((way) => {
      const head = pose.position.clone().add(under).addScaledVector(side, way * HEAD);
      const foot = head.clone().addScaledVector(side, way * SPREAD * Math.max(0, head.y - 1) + rake);
      foot.y = ground(foot.x, foot.z);
      return [foot, head] as const;
    });
    for (const [foot, head] of posts) {
      for (let k = 0; k <= 12; k += 1) if (!clearOfTheWay(q.lerpVectors(foot, head, k / 12), FLUME_POST + 0.12, along)) return null;
    }
    return { along, posts };
  };
  const count = Math.round((FLUME_CHANNEL_TO - FLUME_CHANNEL_FROM) / SPAN);
  const out: FlumeTrestle[] = [];
  for (let i = 0; i < count; i += 1) {
    const s = FLUME_CHANNEL_FROM + ((i + 0.5) * (FLUME_CHANNEL_TO - FLUME_CHANNEL_FROM)) / count;
    let found: FlumeTrestle | null = null;
    for (const rake of [0, 1.6, -1.6, 2.8, -2.8, 3.8, -3.8]) {
      for (const shift of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.4]) found ??= at(s + shift, rake);
    }
    if (found) out.push(found);
  }
  return out;
}

function trestles(plan: readonly FlumeTrestle[]): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const across = (posts: FlumeTrestle['posts'], y: number, which: 0 | 1): Vector3 => {
    const [foot, head] = posts[which]!;
    // flat-ok: the ride is drawn flat in its own design frame, which RidePlace.curve lays on the sphere
    return new Vector3().lerpVectors(foot, head, (y - foot.y) / (head.y - foot.y));
  };
  for (const { posts } of plan) {
    for (const [foot, head] of posts) out.push(bar(foot.clone().setY(foot.y - 0.4), head, FLUME_POST, PALETTE.wood));
    const top = Math.min(posts[0]![1].y, posts[1]![1].y);
    const base = Math.max(posts[0]![0].y, posts[1]![0].y);
    // flat-ok: the ride is drawn flat in its own design frame, which RidePlace.curve lays on the sphere
    if (top - base < TALL) continue;
    const from = base + 2.7;
    const bays = Math.max(1, Math.round((top - 0.2 - from) / 3));
    for (let k = 0; k <= bays; k += 1) {
      const y = from + ((top - 0.2 - from) * k) / bays;
      out.push(bar(across(posts, y, 0), across(posts, y, 1), 0.09, PALETTE.woodDark));
      if (k === bays) continue;
      const next = from + ((top - 0.2 - from) * (k + 1)) / bays;
      const lean = k % 2 === 0;
      out.push(bar(across(posts, y, lean ? 0 : 1), across(posts, next, lean ? 1 : 0), 0.07, PALETTE.woodDark));
    }
  }
  return out;
}

/** The pool: a floor she can paddle on, and a wall round it with a coping, open where the channel comes in and goes out. */
function pool(ground: (x: number, z: number) => number): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const top = FLUME_WATER + FLUME_POOL_RIM;
  const floor = FLUME_WATER + FLUME_FLOOR;
  const lowest = Math.min(...POOL_EDGE.map(([x, z]) => ground(x, z))) - 0.4;
  const bed = poolSurface(floor);
  out.push(painted(bed, PALETTE.waterDeep));
  const wall = (ax: number, az: number, bx: number, bz: number): void => {
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 0.02) return;
    // Outwards is to the right of the way round.
    const nx = (bz - az) / length;
    const nz = -(bx - ax) / length;
    const yaw = Math.atan2(bx - ax, bz - az);
    const block = (inner: number, outer: number, y0: number, y1: number, long: number, colour: number): void => {
      const g = new BoxGeometry(outer - inner, y1 - y0, long, 1, 1, Math.max(1, Math.ceil(long / 6)));
      const m = (inner + outer) / 2;
      g.rotateY(yaw).translate((ax + bx) / 2 + nx * m, (y0 + y1) / 2, (az + bz) / 2 + nz * m);
      out.push(painted(g, colour));
    };
    block(0, FLUME_POOL_WALL, lowest, top - 0.1, length + 0.12, PALETTE.stonePinkLight);
    block(-0.07, FLUME_POOL_WALL + 0.07, top - 0.12, top, length + 0.17, PALETTE.markerPink);
  };
  for (let i = 0; i < POOL_EDGE.length; i += 1) {
    const a = POOL_EDGE[i]!;
    const b = POOL_EDGE[(i + 1) % POOL_EDGE.length]!;
    const mouth = poolMouth(a, b);
    if (!mouth) {
      wall(a[0], a[1], b[0], b[1]);
      continue;
    }
    const way = Math.sign(b[1] - a[1]);
    const near = mouth.middle - way * (FLUME_OUTSIDE - 0.06);
    const far = mouth.middle + way * (FLUME_OUTSIDE - 0.06);
    if ((near - a[1]) * way > 0) wall(a[0], a[1], a[0], near);
    if ((b[1] - far) * way > 0) wall(a[0], far, b[0], b[1]);
  }
  return out;
}

/** Where the winding house stands over the lift, and the post the beaver is at. */
const HOUSE_AT = FLUME_MARKS.liftTop - 1.3;
export const BEAVER_AT = FLUME_MARKS.liftFoot + 7.4;

/** Everything of the flume that stands still but its station, drawn flat for {@link RidePlace.curve}, and solid as then drawn. */
export function buildChannel(physics: Physics, place: RidePlace): { readonly beaver: Vector3; readonly beaverYaw: number } {
  const ground = (x: number, z: number): number => place.ground(x, z);
  const pose: CoursePose = { position: new Vector3(), turn: new Quaternion() };
  const pieces = [...channel(), ...trestles(planTrestles(ground)), ...pool(ground)];

  FLUME_WAY.poseAt(HOUSE_AT, pose);
  const way = new Vector3(0, 0, 1).applyQuaternion(pose.turn);
  const house = new Matrix4().makeRotationY(Math.atan2(way.x, way.z)).setPosition(pose.position);
  pieces.push(flumePiece('house').applyMatrix4(house));

  // The post it has nearly gnawed through, on under the middle of the lift.
  FLUME_WAY.poseAt(BEAVER_AT, pose);
  way.set(0, 0, 1).applyQuaternion(pose.turn);
  const foot = new Vector3(pose.position.x, 0, pose.position.z);
  foot.y = ground(foot.x, foot.z);
  pieces.push(flumeNode('post_bark').translate(foot.x, foot.y - 0.02, foot.z));
  const head = new Vector3(foot.x, pose.position.y + FLUME_FLOOR - FLUME_FLOOR_THICK - FLUME_RIB, foot.z);
  pieces.push(bar(new Vector3(foot.x, foot.y + 1.57, foot.z), head, FLUME_POST, PALETTE.wood));

  const mesh = new Mesh(joined(pieces, 'channel'), paintedMaterial());
  mesh.name = 'logFlume:channel';
  // A trough on posts all round its circuit, not the ground it stands over (see NOT_GROUND).
  mesh.userData[NOT_GROUND] = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  place.flat.add(mesh);
  physics.solid(mesh, 'smooth', 'log flume');

  // She floats by towards its face: it looks back down the channel, across the post.
  const beaverYaw = Math.atan2(-way.x, -way.z);
  return { beaver: foot, beaverYaw };
}

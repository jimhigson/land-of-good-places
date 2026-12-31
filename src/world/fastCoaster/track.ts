import { mergedTubes, tubeLevels } from '../../core/detail';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../../core/palette';
import { toonMaterial } from '../../art/style/materials';
import type { Physics } from '../../physics/Physics';
import type { RidePlace } from '../thrillRide/frame';
import type { CoursePose } from '../thrillRide/types';
import { TWO_WAY_STAIRS, type StationPlan } from '../thrillRide/station';
import { RIDE_LIFT_HALF_DEPTH, RIDE_LIFT_STAND_OUT } from '../lift/rideLiftDimensions';
import { FAST_CIRCUIT, FAST_LENGTH, FAST_STATION_HEIGHT, FAST_STATION_LANE } from './circuit';
import { FAST_COURSE } from './course';
import {
  FAST_CAR_HALF_WIDTH,
  FAST_DECK_DEPTH,
  FAST_DECK_GAP,
  FAST_DECK_HALF,
  FAST_DECK_RISE,
  FAST_ENVELOPE,
  FAST_GAUGE,
  FAST_RAIL_RADIUS,
  FAST_SPINE_DROP,
  FAST_SPINE_RADIUS,
} from './dimensions';

/** Metres of track between the rings its tubes are drawn from, and between its ties. */
const RING = 0.75;
const SIDES = 6;
/** Metres of track between supports, about, and a support's thickness. */
const SPAN = 9;
const POST = 0.2;
const FOOT = 0.34;
/** A support keeps this far outside the space the train sweeps. */
const POST_CLEAR = 0.25;

const pose: CoursePose = { position: new Vector3(), turn: new Quaternion() };
const _side = new Vector3();
const _up = new Vector3();

/** A tube following the track `across` and `rise` from its middle. */
function tube(across: number, rise: number, radius: number): BufferGeometry {
  const rings = 2 * Math.round(FAST_LENGTH / RING / 2);
  const position = new Float32Array(rings * SIDES * 3);
  const normal = new Float32Array(rings * SIDES * 3);
  const index: number[] = [];
  for (let i = 0; i < rings; i += 1) {
    FAST_COURSE.poseAt((i / rings) * FAST_LENGTH, pose);
    _side.set(1, 0, 0).applyQuaternion(pose.turn);
    // flat-ok: the track's own up, turned with it; the ride is designed flat and RidePlace curves it.
    _up.set(0, 1, 0).applyQuaternion(pose.turn);
    for (let k = 0; k < SIDES; k += 1) {
      const a = (2 * Math.PI * k) / SIDES;
      const x = Math.cos(a);
      const y = Math.sin(a);
      const at = (i * SIDES + k) * 3;
      for (const [n, part] of [['x', 0], ['y', 1], ['z', 2]] as const) {
        normal[at + part] = _side[n] * x + _up[n] * y;
        position[at + part] = pose.position[n] + _side[n] * (across + x * radius) + _up[n] * (rise + y * radius);
      }
      const a0 = i * SIDES + k;
      const a1 = i * SIDES + ((k + 1) % SIDES);
      const b0 = ((i + 1) % rings) * SIDES + k;
      const b1 = ((i + 1) % rings) * SIDES + ((k + 1) % SIDES);
      index.push(a0, a1, b0, a1, b1, b0);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setIndex(index);
  // Wound the other way round from three's own tubes, so its sides are counted backwards.
  return tubeLevels(geometry, { steps: rings, sides: SIDES, radius, vertex: (ring, side) => (ring % rings) * SIDES + ((SIDES - side) % SIDES) });
}

function merged(parts: BufferGeometry[]): BufferGeometry {
  // Plain colours: nothing here is painted, so nothing needs texture coordinates.
  for (const part of parts) part.deleteAttribute('uv');
  const whole = mergeGeometries(parts);
  if (!whole) throw new Error('fast coaster: its track would not merge');
  for (const part of parts) part.dispose();
  return whole;
}

/** The ties: a bar from rail to rail, and a web down to the spine. */
function ties(): BufferGeometry {
  const count = Math.round(FAST_LENGTH / (2 * RING));
  const parts: BufferGeometry[] = [];
  const m = new Matrix4();
  const one = new Vector3(1, 1, 1);
  for (let i = 0; i < count; i += 1) {
    FAST_COURSE.poseAt((i / count) * FAST_LENGTH, pose);
    m.compose(pose.position, pose.turn, one);
    const bar = new BoxGeometry(FAST_GAUGE, 0.06, 0.16);
    // Level with the rails' middle: its faces keep 3 cm inside the rails' own,
    // more than a rail's straight lengths stray from the curve the ties stand on.
    bar.translate(0, -FAST_RAIL_RADIUS, 0).applyMatrix4(m);
    const web = new BoxGeometry(0.3, FAST_SPINE_DROP, 0.1);
    web.translate(0, -FAST_SPINE_DROP / 2 - 0.05, 0).applyMatrix4(m);
    parts.push(bar, web);
  }
  return merged(parts);
}

/** One support, in the ride's frame: a straight post, and an arm from its top to the spine when it stands beside the track. */
export interface FastSupport {
  readonly foot: Vector3;
  readonly head: Vector3;
  readonly spine: Vector3;
}

/** The space the train and its riders sweep, sampled round the course: a support keeps out of it. */
const SWEPT = /* @__PURE__ */ (() =>
  FAST_CIRCUIT.filter((_, i) => i % 2 === 0).map((c) => {
    const p = new Vector3(...c.p);
    const up = new Vector3(...c.up);
    const along = new Vector3(...c.t);
    return { p, up, along, side: new Vector3().crossVectors(up, along).normalize() };
  }))();

/** How far `q` is outside the train's swept space; negative inside it. */
export function outsideTheTrain(q: Vector3, skipNear?: Vector3): number {
  let best = Infinity;
  const d = new Vector3();
  for (const c of SWEPT) {
    d.subVectors(q, c.p);
    const along = Math.abs(d.dot(c.along));
    if (along > 1) continue;
    if (skipNear && c.p.distanceToSquared(skipNear) < 1.7) continue;
    const across = Math.abs(d.dot(c.side)) - FAST_ENVELOPE.halfWidth;
    const rise = d.dot(c.up);
    const over = Math.max(rise - FAST_ENVELOPE.above, -FAST_ENVELOPE.below - rise);
    if (across > 4 || over > 4) continue;
    best = Math.min(best, across > 0 && over > 0 ? Math.hypot(across, over) : Math.max(across, over));
  }
  return best;
}

/** The platform beside the track. */
export const FAST_STATION: StationPlan = {
  deckY: FAST_STATION_HEIGHT + FAST_DECK_RISE,
  edgeZ: FAST_STATION_LANE + FAST_CAR_HALF_WIDTH + FAST_DECK_GAP,
  depth: FAST_DECK_DEPTH,
  half: FAST_DECK_HALF,
  stairs: TWO_WAY_STAIRS,
};
/** Past the deck's ends, metres: the lift, and room to stand at its bottom door. */
const PAST_THE_DECK = 2 * RIDE_LIFT_HALF_DEPTH + RIDE_LIFT_STAND_OUT + 1;

/** Over the station's platform, its stairs and its lift, where children walk: no post there. */
function inTheStation(x: number, z: number): boolean {
  const inner = FAST_STATION_LANE + FAST_ENVELOPE.halfWidth + FAST_DECK_GAP - 0.4;
  return z > inner && z < inner + FAST_DECK_DEPTH + 5 && x > -FAST_DECK_HALF - PAST_THE_DECK && x < FAST_DECK_HALF + 2;
}

/** Is a bar from `a` to `b` clear of the train all along? The last of it, at the spine it holds, is not asked. */
function clearBar(a: Vector3, b: Vector3, radius: number, spine: Vector3): boolean {
  const n = Math.max(2, Math.ceil(a.distanceTo(b) / 0.4));
  const q = new Vector3();
  for (let i = 0; i <= n; i += 1) {
    q.lerpVectors(a, b, i / n);
    if (outsideTheTrain(q, q.distanceTo(spine) < 1.1 ? spine : undefined) < radius + POST_CLEAR) return false;
  }
  return true;
}

/** Where a post's head may be from the spine it holds: metres under the track, and to its side. Straight under first. */
const HOLDS: readonly (readonly [number, number])[] = [
  [0, 0],
  ...[0.9, 1.5, 2.2].flatMap((under) => [0, 1.9, -1.9, 2.5, -2.5, 3.2, -3.2, 4, -4].map((beside) => [under, beside] as const)),
];

/**
 * **Where the supports stand**: about every {@link SPAN} metres, straight up
 * under the spine where that is clear, or beside the track with an arm out to
 * it where the train passes underneath or the track is on its side. A place
 * with neither moves along the track until one is.
 */
export function planSupports(ground: (x: number, z: number) => number): readonly FastSupport[] {
  const out: FastSupport[] = [];
  const spineAt = (s: number): { spine: Vector3; up: Vector3; side: Vector3 } => {
    FAST_COURSE.poseAt(s, pose);
    // flat-ok: the track's own up; the ride is designed flat, and RidePlace curves it.
    const up = new Vector3(0, 1, 0).applyQuaternion(pose.turn);
    const side = new Vector3(1, 0, 0).applyQuaternion(pose.turn);
    return { spine: pose.position.clone().addScaledVector(up, -FAST_SPINE_DROP), up, side };
  };
  const tryAt = (s: number): FastSupport | null => {
    const { spine, up, side } = spineAt(s);
    for (const [under, beside] of HOLDS) {
      const straight = under === 0;
      // flat-ok: how far the track is on its side; the ride is designed flat, and RidePlace curves it.
      if (straight && up.y < 0.55) continue;
      const head = spine.clone().addScaledVector(up, -under).addScaledVector(side, beside);
      const foot = new Vector3(head.x, 0, head.z);
      foot.y = ground(foot.x, foot.z);
      // flat-ok: a post's length; the ride is designed flat, and RidePlace curves it.
      if (head.y - foot.y < 0.5 || inTheStation(foot.x, foot.z)) continue;
      if (!clearBar(foot, head, POST, spine)) continue;
      if (!straight && !clearBar(head, spine, POST * 0.7, spine)) continue;
      return { foot, head, spine };
    }
    return null;
  };
  const gaps = Math.round(FAST_LENGTH / SPAN);
  for (let i = 0; i < gaps; i += 1) {
    const s = ((i + 0.5) * FAST_LENGTH) / gaps;
    let found: FastSupport | null = null;
    for (const shift of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
      found = tryAt(s + shift);
      if (found) break;
    }
    if (found) out.push(found);
  }
  return out;
}

// flat-ok: a cylinder's own axis, turned to lie along each bar.
const UP = new Vector3(0, 1, 0);

function bar(a: Vector3, b: Vector3, top: number, foot: number): BufferGeometry {
  const span = new Vector3().subVectors(b, a);
  const length = span.length();
  const geometry = new CylinderGeometry(top, foot, length, 8);
  geometry.applyMatrix4(
    new Matrix4().compose(
      new Vector3().lerpVectors(a, b, 0.5),
      new Quaternion().setFromUnitVectors(UP, span.normalize()),
      new Vector3(1, 1, 1),
    ),
  );
  return geometry;
}

/** The track and its supports, drawn flat for {@link RidePlace.curve} to curve, and solid as then drawn. */
export function buildTrack(physics: Physics, place: RidePlace): { readonly supports: readonly FastSupport[] } {
  const running = mergedTubes([
    tube(FAST_GAUGE / 2, -FAST_RAIL_RADIUS, FAST_RAIL_RADIUS),
    tube(-FAST_GAUGE / 2, -FAST_RAIL_RADIUS, FAST_RAIL_RADIUS),
  ]);
  const rails = new Mesh(running, toonMaterial(PALETTE.keebBoingMetal));
  const pink = toonMaterial(PALETTE.markerPink);
  const spine = new Mesh(tube(0, -FAST_SPINE_DROP - 0.06, FAST_SPINE_RADIUS), pink);
  const bars = new Mesh(ties(), pink);
  const supports = planSupports((x, z) => place.ground(x, z));
  const posts = supports.map(({ foot, head, spine: to }) => {
    const sunk = foot.clone().setY(foot.y - 0.4);
    const parts = [bar(sunk, head, POST, FOOT)];
    if (head.distanceTo(to) > 0.5) parts.push(bar(head, to, POST * 0.7, POST * 0.7));
    return parts;
  });
  const legs = new Mesh(merged(posts.flat()), toonMaterial(PALETTE.stonePinkLight));
  rails.name = 'fastCoaster:rails';
  spine.name = 'fastCoaster:spine';
  bars.name = 'fastCoaster:ties';
  legs.name = 'fastCoaster:supports';
  for (const mesh of [rails, spine, bars, legs]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    place.flat.add(mesh);
    physics.solid(mesh, 'mesh', mesh.name);
  }
  return { supports };
}


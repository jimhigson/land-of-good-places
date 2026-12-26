import { Vector3, type PerspectiveCamera } from 'three';
import { CLOSING_RUN, RIDER_HEAD_TOP_AT_PARK_SCALE } from './hazards';
import { LANE_COUNT, type RailRaceRoute } from './route';
import { gridSetback } from './simulate';
import { CHEER_HOP } from './duckPose';

/**
 * **The finish, seen from the front.** Jim, 26 December 2026: *"During the
 * railways, the camera should switch to head on as crossing the finish line,
 * showing the reactions of all players"*.
 *
 * The moment she crosses the line the race's camera is put down the track,
 * looking back at the rainbow. Whoever finishes rolls on a few metres past the
 * line and stops there, side by side, and does what `duckPose.ts`'s
 * `finishReaction` has for the place they came. Anybody still out arrives
 * under the rainbow into the picture.
 */

/** How far past the line the front row rolls to a stop, metres. Nothing hangs over the track there (`hazards.ts`'s `OPENING_RUN`). */
const ROLL_OUT = 17;

/** The slowest anybody rolls out, metres a second, so a crawl over the line still gets there. */
const ROLL_SPEED = 13;

/**
 * How far past the line a cart that crossed it `since` seconds ago is drawn.
 * It leaves the line at the speed it was doing and eases to its place: two and
 * two, as on the starting grid, so nobody's head is in a neighbour's.
 */
export function rollOut(lane: number, scale: number, speed: number, since: number): number {
  const reach = ROLL_OUT - gridSetback(lane, scale);
  return reach * (1 - Math.exp((-Math.max(ROLL_SPEED, speed) * Math.max(0, since)) / reach));
}

/** How long the shot holds with everybody in, so the last one's reaction is seen, seconds. */
const LAST_ONE_IN = 2.6;
/** The shortest and the longest the shot runs before the card, seconds. */
const SHORTEST = 4.6;
const LONGEST = 8.5;

/** Has everybody been seen? `since` is from her own finish; `lastIn` from the last rider's, or `null` while one is still out. */
export function finishSeen(since: number, lastIn: number | null): boolean {
  return since >= LONGEST || (since >= SHORTEST && lastIn !== null && lastIn >= LAST_ONE_IN);
}

/** She mashes to the line and past it, so a press skips the shot only after this long, and this long after the one before. */
const SKIP_AFTER = 1.2;
const SKIP_LULL = 0.5;

export function finishSkips(since: number, sinceLastPress: number): boolean {
  return since >= SKIP_AFTER && sinceLastPress >= SKIP_LULL;
}

/**
 * **A rider still far behind is brought up to the last stretch at the cut**,
 * where nobody sees it done: a rival can be 300 m back, and the picture waits
 * for them all. `place` keeps them in order; 1 is the next one in.
 */
export function lateRiderAt(finishAt: number, place: number): number {
  return finishAt - CLOSING_RUN - (place - 1) * 14;
}

/** How fast a rider brought up like that is going, at least, metres a second. */
export const LATE_RIDER_SPEED = 18;

/** Where everybody is to fit in the picture, -1 to 1: the running order and the result card have the top. */
const LEFT = -0.95;
const RIGHT = 0.95;
const BOTTOM = -0.94;
const TOP = 0.42;

/** Half the lens's height, as a tangent. */
const TAN_V = Math.tan((46 * Math.PI) / 360);

/** How far down the camera looks, radians: enough that the back row's faces clear the front row's hats. */
const LOOK_DOWN = 0.3;

/** Half a rider's head and hair, and how far a party hat stands over it, at park scale. */
const HEAD_HALF = 0.88;
const HAT = 0.55;

/** The picture starts at the top of the wheels, at park scale: their faces are what it is for. */
const CART_IN_PICTURE = 0.45;

const out = /* @__PURE__ */ new Vector3();
const along = /* @__PURE__ */ new Vector3();
const up = /* @__PURE__ */ new Vector3();
const forward = /* @__PURE__ */ new Vector3();
const right = /* @__PURE__ */ new Vector3();
const lift = /* @__PURE__ */ new Vector3();
const point = /* @__PURE__ */ new Vector3();
const origin = /* @__PURE__ */ new Vector3();
const spot = /* @__PURE__ */ new Vector3();

/**
 * Puts `camera` head on to the four stopping places, as near as it can stand
 * with every cart, face and hat in the picture, for a window of any shape.
 *
 * `frameAt` is `RaceCamera.rigBasis`: the track's own outward, onward and up,
 * leant as the rails are.
 */
export function placeFinishCamera(
  camera: PerspectiveCamera,
  route: RailRaceRoute,
  frameAt: (s: number, out: Vector3, along: Vector3, up: Vector3) => void,
): void {
  const scale = route.scale;
  const stop = (lane: number): number =>
    route.wrap(route.startDistance + ROLL_OUT - gridSetback(lane, scale));
  frameAt(route.wrap(route.startDistance + ROLL_OUT), out, along, up);
  forward.copy(along).multiplyScalar(-Math.cos(LOOK_DOWN)).addScaledVector(up, -Math.sin(LOOK_DOWN));
  right.crossVectors(forward, up).normalize();
  lift.crossVectors(right, forward);

  const tanV = TAN_V;
  const tanH = tanV * camera.aspect;
  // For a camera at (x, y) across the picture and `back` behind the origin, a
  // point stays right of the left edge when x <= p.x - LEFT·tan·(p.z + back),
  // and so on for the four edges: two bounds a way, that meet at one `back`.
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  route.pointAt(0, stop(0), origin);
  for (let lane = 0; lane < LANE_COUNT; lane += 1) {
    route.pointAt(lane, stop(lane), spot);
    for (const side of [-HEAD_HALF, HEAD_HALF]) {
      for (const height of [CART_IN_PICTURE, RIDER_HEAD_TOP_AT_PARK_SCALE + HAT + CHEER_HOP]) {
        point
          .copy(spot)
          .addScaledVector(right, side * scale)
          .addScaledVector(up, height * scale)
          .sub(origin);
        const x = point.dot(right);
        const y = point.dot(lift);
        const z = point.dot(forward);
        minX = Math.min(minX, x - LEFT * tanH * z);
        maxX = Math.max(maxX, x - RIGHT * tanH * z);
        minY = Math.min(minY, y - BOTTOM * tanV * z);
        maxY = Math.max(maxY, y - TOP * tanV * z);
      }
    }
  }
  const back = Math.max((maxX - minX) / (tanH * (RIGHT - LEFT)), (maxY - minY) / (tanV * (TOP - BOTTOM)));
  const x = (minX - LEFT * tanH * back + (maxX - RIGHT * tanH * back)) / 2;
  // As high in the picture as they go: on a tall screen the room left over is below them, for the card.
  const y = maxY - TOP * tanV * back;

  camera.fov = (2 * Math.atan(tanV) * 180) / Math.PI;
  camera.updateProjectionMatrix();
  camera.up.copy(up);
  camera.position
    .copy(origin)
    .addScaledVector(forward, -back)
    .addScaledVector(right, x)
    .addScaledVector(lift, y);
  camera.lookAt(point.copy(camera.position).add(forward));
  camera.updateMatrixWorld();
}

import { Vector3 } from 'three';
import { ASK_PAST_PEOPLE, type Collider, type Physics } from '../physics/Physics';
import { CAUGHT, WALLS, type TetheredBalloon } from './balloonBunch';

/**
 * **What a bunch of balloons is up against**: the park's own colliders, asked
 * once for the whole bunch. Out in the open that one question answers itself
 * and there is no more to do; only what it finds near is asked where its
 * surface is, by each balloon.
 */

/** How far past a balloon's skin a surface is worth knowing about: more than it can move in a frame, metres. */
const AHEAD = 0.45;
/** A surface that faces further down than this is a ceiling, and not a post, a wall or a roof. */
const CEILING = -0.7;
/** How fast one that was let into something is eased out of it again, metres a second. */
const OUT_AGAIN = 3;
/** The most solids round a bunch that are looked at. */
const MOST = 10;

const middle = new Vector3();
const each = new Vector3();
const near: Collider[] = [];
const collect = (collider: Collider): boolean => {
  near.push(collider);
  return near.length < MOST;
};
const NO_TURN = { x: 0, y: 0, z: 0, w: 1 };
const probe = { radius: 0, ball: null as InstanceType<Physics['R']['Ball']> | null };
/** How far off each of a balloon's walls is, while they are sorted. */
const gaps = new Float64Array(WALLS);

/** Whose turn it is to be looked for from the hand. */
let turn = 0;

export function findWalls(physics: Physics, balloons: readonly TetheredBalloon[], hand: Vector3, up: Vector3, dt: number): void {
  lookFor(physics, balloons, hand, dt);
  let reach = 0;
  middle.set(0, 0, 0);
  for (const balloon of balloons) {
    middle.add(balloon.middle(each));
    balloon.wallCount = 0;
  }
  middle.multiplyScalar(1 / balloons.length);
  for (const balloon of balloons) reach = Math.max(reach, balloon.middle(each).distanceTo(middle) + balloon.size.radius + AHEAD);
  if (!Number.isFinite(reach)) return;

  probe.ball ??= new physics.R.Ball(1);
  probe.ball.radius = reach;
  near.length = 0;
  const { EXCLUDE_SENSORS, EXCLUDE_DYNAMIC } = physics.R.QueryFilterFlags;
  physics.world.intersectionsWithShape(middle, NO_TURN, probe.ball, collect, EXCLUDE_SENSORS | EXCLUDE_DYNAMIC, ASK_PAST_PEOPLE);
  if (near.length === 0) {
    for (const balloon of balloons) balloon.comingOut = false;
    return;
  }

  for (const balloon of balloons) {
    const past = balloon.heldBack(up);
    const letThrough = balloon.shutOff > CAUGHT;
    // Let through, until it is over her: if that is still inside something, that is where it would stay.
    if (letThrough && past) continue;
    balloon.middle(each);
    let clear = true;
    for (const solid of near) {
      const on = solid.projectPoint(each, false);
      if (!on) continue;
      let dx = each.x - on.point.x;
      let dy = each.y - on.point.y; // flat-ok: one part of the way out of a wall
      let dz = each.z - on.point.z;
      if (letThrough && !on.isInside) continue;
      const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (far < 1e-5 || (!letThrough && far > balloon.size.radius + AHEAD)) continue;
      // From inside, the way out is on past the surface.
      const out = on.isInside ? -1 / far : 1 / far;
      dx *= out;
      dy *= out;
      dz *= out;
      if (past && dx * up.x + dy * up.y + dz * up.z > CEILING) continue;
      const gap = on.isInside ? -far : far;
      if (letThrough) balloon.comingOut = true;
      const deep = balloon.size.radius - gap;
      if (deep > 0) clear = false;
      // The nearest few, nearest first.
      let slot = balloon.wallCount;
      while (slot > 0 && gaps[slot - 1]! > gap) slot -= 1;
      if (slot >= WALLS) continue;
      for (let i = Math.min(balloon.wallCount, WALLS - 1); i > slot; i -= 1) {
        gaps[i] = gaps[i - 1]!;
        Object.assign(balloon.walls[i]!, balloon.walls[i - 1]!);
      }
      gaps[slot] = gap;
      const wall = balloon.walls[slot]!;
      // Eased out and not thrown: its skin a frame's way on from where it is, and not yet at the surface.
      const short = balloon.comingOut ? Math.max(0, deep - OUT_AGAIN * dt) : 0;
      wall.x = on.point.x - dx * short;
      wall.y = on.point.y - dy * short; // flat-ok: one part of the way out of a wall
      wall.z = on.point.z - dz * short;
      wall.nx = dx;
      wall.ny = dy;
      wall.nz = dz;
      balloon.wallCount = Math.min(WALLS, balloon.wallCount + 1);
    }
    if (clear) balloon.comingOut = false;
  }
}

/**
 * One balloon a frame, in turn: can the hand see it? A string pulled hard
 * takes its balloon through a thin wall sooner than stretch, and a surface
 * only pushes outwards from whichever side it is on.
 */
function lookFor(physics: Physics, balloons: readonly TetheredBalloon[], hand: Vector3, dt: number): void {
  turn = (turn + 1) % balloons.length;
  const balloon = balloons[turn]!;
  balloon.middle(each).sub(hand);
  const far = each.length();
  if (!(far > 0.05)) return;
  each.multiplyScalar(1 / far);
  const seen = physics.stillBelow(hand.x, hand.y, hand.z, each.x, each.y, each.z, far) === null;
  balloon.shutOff = seen ? 0 : balloon.shutOff + dt * balloons.length;
}

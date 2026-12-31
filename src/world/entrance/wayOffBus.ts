import { Vector3 } from 'three';
import { clamp01, smoothstep } from '../../core/mathUtils';
import { CHILD_FOOTPRINT } from '../../art/models/kid';
import { CAT_BUS_DOOR_DROP, CAT_BUS_FLOOR_Y, CAT_BUS_SEAT_Y, CAT_BUS_STEP } from './catBusSize';

/**
 * **The way off the bus**: out of her seat, along the aisle, through the doorway,
 * onto the back paw and down (Jim, 31 Dec 2026: *"check the children come out the
 * door and not through the walls of the bus"*). Everybody used to be moved in one
 * straight line from her seat to the pavement, through the side of the bus.
 *
 * All of it is in the bus's own frame, the one her seats are fixed to, so it leans
 * and turns as she does. `scripts/lib/gettingOff.mts` measures the bodies on it
 * against the drawn bus.
 */

/** Where the doorway is walked through, along the bus: between the two seats, and clear of the haunch. */
const THROUGH_DOOR_Z = -2.37;
/** Where she is out of the doorway enough to step forward onto the paw. */
const OUT_OF_DOOR = { x: -2.8, z: -2.37 } as const;
/** How far over a child looks round a corner, so she turns through it and not on it. */
const LOOK = 0.35;
/** How far forward she comes as she gets up, so turning she clears the back of her own seat. */
const CLEAR_OF_HER_SEAT = 0.3;
/** How far into the aisle she is before she comes down off the cushion. */
const OFF_CUSHION = 0.55;
/** The height of the little hop down to the pavement. */
const HOP = 0.14;

/** A wider berth than two heads need, which is what a seated child leans over to give. */
const HEADS_APART = CHILD_FOOTPRINT * 0.96;
/** The furthest she leans, and the furthest of it that may be towards the window beside her. */
const MOST_LEAN = 0.43;
const MOST_LEAN_TO_WINDOW = 0.34;

export interface WayOff {
  /** Its corners, from her seat to where she lands, with how far along each is. */
  readonly corners: readonly { readonly x: number; readonly z: number; readonly at: number }[];
  /** How far along it her last step on the bus is: from there she is stepping down. */
  readonly stepAt: number;
  readonly length: number;
}

/** From the seat at `x`, `z` to `drop`, the spot on the pavement she lands on. */
export function wayOffBus(x: number, z: number, drop: { readonly x: number; readonly z: number } = CAT_BUS_DOOR_DROP): WayOff {
  const points: { x: number; z: number }[] = [{ x, z }];
  // The seat behind the doorway on its own side opens straight onto it. From any other she goes by the aisle.
  const byTheDoor = x < 0 && z < THROUGH_DOOR_Z && THROUGH_DOOR_Z - z < CHILD_FOOTPRINT;
  if (byTheDoor) points.push({ x, z: THROUGH_DOOR_Z });
  else points.push({ x: 0, z: z + CLEAR_OF_HER_SEAT }, { x: 0, z: THROUGH_DOOR_Z });
  points.push(OUT_OF_DOOR, { x: CAT_BUS_STEP.x, z: CAT_BUS_STEP.z }, { x: drop.x, z: drop.z });
  const corners: { x: number; z: number; at: number }[] = [];
  let at = 0;
  points.forEach((point, index) => {
    const last = points[index - 1];
    if (last) at += Math.hypot(point.x - last.x, point.z - last.z);
    corners.push({ ...point, at });
  });
  return { corners, stepAt: corners[corners.length - 2]!.at, length: at };
}

function pointAt(way: WayOff, at: number): { x: number; z: number } {
  const { corners } = way;
  for (let index = 1; index < corners.length; index += 1) {
    const from = corners[index - 1]!;
    const to = corners[index]!;
    if (at > to.at && index < corners.length - 1) continue;
    const t = clamp01((at - from.at) / Math.max(1e-6, to.at - from.at));
    return { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
  }
  return corners[0]!;
}

/** Where she is, `at` metres along it, and which way she faces. `down` is how much of the way from the paw to the ground she has come. */
export interface WayOffPose {
  readonly at: Vector3;
  readonly ahead: Vector3;
  down: number;
  hop: number;
}
export const newWayOffPose = (): WayOffPose => ({ at: new Vector3(), ahead: new Vector3(), down: 0, hop: 0 });

export function poseOnWayOff(way: WayOff, at: number, out: WayOffPose): WayOffPose {
  const here = pointAt(way, at);
  const before = pointAt(way, Math.max(0, at - LOOK));
  const after = pointAt(way, Math.min(way.length, at + LOOK));
  const aisle = way.corners[1]!;
  // Straight ahead off her cushion, not sideways, her chair's back wheels are the last on it.
  const down = aisle.x === 0 ? aisle.at : aisle.at + OFF_CUSHION;
  const offCushion = smoothstep(down - OFF_CUSHION, down, at);
  const ontoStep = smoothstep(way.corners[way.corners.length - 3]!.at, way.stepAt, at);
  const floor = CAT_BUS_SEAT_Y + (CAT_BUS_FLOOR_Y - CAT_BUS_SEAT_Y) * offCushion;
  out.at.set(here.x, floor + (CAT_BUS_STEP.y - CAT_BUS_FLOOR_Y) * ontoStep, here.z);
  out.ahead.set(out.at.x + after.x - before.x, out.at.y, out.at.z + after.z - before.z);
  // Falling, not sliding down a ramp: slow off the paw and quick at the ground.
  const stepping = clamp01((at - way.stepAt) / (way.length - way.stepAt));
  out.down = stepping * stepping;
  out.hop = Math.sin(stepping * Math.PI) * HOP;
  return out;
}

/**
 * How far a child still sat at `x`, `z` leans out of the way of somebody going by:
 * two heads are wider than the aisle and half of each seat.
 */
export function leanFrom(x: number, z: number, passing: Iterable<{ readonly x: number; readonly z: number }>): { x: number; z: number } {
  let most = 0;
  const lean = { x: 0, z: 0 };
  for (const by of passing) {
    const dx = x - by.x;
    const dz = z - by.z;
    const apart = Math.hypot(dx, dz);
    const room = Math.min(MOST_LEAN, HEADS_APART - apart);
    if (room <= most || apart < 1e-4) continue;
    most = room;
    lean.x = Math.sign(dx) * Math.min(MOST_LEAN_TO_WINDOW, (Math.abs(dx) / apart) * room);
    lean.z = (dz / apart) * room;
  }
  return lean;
}

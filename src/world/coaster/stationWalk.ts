import { Vector3 } from 'three';
import { terrainHeight } from '../terrain';
import { StationFrame } from './stationFrame';
import {
  STATION_WAY_UP,
  stationFloorAt,
  stationFromWorld,
  stationToWorld,
  type CruiserStationPose,
} from './cruiserStation';

/**
 * **Her walk up the station's stairs to the cart, and back down** — Jim, 16
 * December 2026: *"On riding, the player walks up the stairs to get on the
 * ride."*
 *
 * A path in the flat frame along `cruiserStation.ts`'s {@link STATION_WAY_UP}:
 * from wherever she pressed the booth, across the ground to the foot of the
 * stairs, up the lower flight, over the landing, up the upper flight and along
 * the deck to the cart's door — or the same the other way. Her height comes
 * from what she stands on there (`stationFloorAt`, the one owner of the
 * staircase's shape, the model's steps built from the same numbers), eased so
 * she rises riser by riser rather than gliding up a ramp; and it is drawn
 * through the station's own frame (`stationFrame.ts`), the lean and bend the
 * model is stood on the planet with, so on every tread and on the deck 3 m up
 * she stands where the step is drawn — and solid. (Drawn through
 * `placeOnSphere` instead, as it first was, she sank 0.42 m into the bottom
 * treads of a station 35 m out and walked above the deck: seed 5 restart 6.)
 */

/** How fast she walks it, metres a second — a happy trot, and the stride her legs are drawn at. */
export const STATION_WALK_SPEED = 2.6;

/** How quickly her height follows the step under her, per second. */
const RISE_RATE = 14;

const LOCAL = { x: 0, z: 0 };
const GROUND = /* @__PURE__ */ new Vector3();

interface WalkPoint {
  readonly x: number;
  readonly z: number;
  /** On the station's floor from here on, rather than the ground. */
  readonly onStation: boolean;
}

export class StationWalk {
  private readonly points: readonly WalkPoint[];
  /** Metres from the start to each point. */
  private readonly at: readonly number[];
  private travelled = 0;
  private y: number;
  private facing = 0;
  readonly length: number;
  private readonly pose: CruiserStationPose;
  /** The station's base: the flat height its floor is measured from. */
  private readonly base: number;
  /** The station as drawn: her height is kept in its flat placement, and drawn through it. */
  private readonly frame: StationFrame;

  constructor(pose: CruiserStationPose, base: number, points: readonly WalkPoint[], startY: number) {
    this.pose = pose;
    this.base = base;
    this.points = points;
    const at = [0];
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1]!;
      const b = points[i]!;
      at.push(at[i - 1]! + Math.hypot(b.x - a.x, b.z - a.z));
    }
    this.at = at;
    this.length = at[at.length - 1]!;
    this.frame = new StationFrame(pose.x, base, pose.z);
    const first = points[0]!;
    this.y = this.frame.flat({ x: first.x, y: startY, z: first.z }, GROUND).y;
  }

  get done(): boolean {
    return this.travelled >= this.length;
  }

  /** Where she is now, flat frame: the last point once {@link done}. */
  get flat(): { readonly x: number; readonly z: number } {
    return this.pointAt(this.travelled).point;
  }

  /**
   * Walks her on by `dt` seconds and writes where she is drawn into `into`;
   * returns the way she faces.
   */
  step(dt: number, into: Vector3): number {
    this.travelled = Math.min(this.length, this.travelled + STATION_WALK_SPEED * dt);
    const { point, segment } = this.pointAt(this.travelled);
    const a = this.points[segment]!;
    const b = this.points[Math.min(segment + 1, this.points.length - 1)]!;
    if (Math.hypot(b.x - a.x, b.z - a.z) > 1e-6) this.facing = Math.atan2(b.x - a.x, b.z - a.z);
    // Off the station, the ground: where it is drawn, in the station's flat placement.
    const target = b.onStation
      ? this.base + stationFloorAt(...this.local(point.x, point.z))
      : this.frame.flat({ x: point.x, y: terrainHeight(point.x, point.z), z: point.z }, GROUND).y;
    this.y += (target - this.y) * Math.min(1, dt * RISE_RATE);
    this.frame.drawn({ x: point.x, y: this.y, z: point.z }, into);
    return this.facing;
  }

  private local(x: number, z: number): [number, number] {
    stationFromWorld(this.pose, x, z, LOCAL);
    return [LOCAL.x, LOCAL.z];
  }

  private pointAt(distance: number): { point: { x: number; z: number }; segment: number } {
    let segment = 0;
    while (segment < this.at.length - 2 && this.at[segment + 1]! < distance) segment += 1;
    const a = this.points[segment]!;
    const b = this.points[Math.min(segment + 1, this.points.length - 1)]!;
    const span = this.at[Math.min(segment + 1, this.at.length - 1)]! - this.at[segment]!;
    const t = span > 1e-9 ? Math.min(1, (distance - this.at[segment]!) / span) : 1;
    return { point: { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, segment };
  }
}

function onStation(pose: CruiserStationPose, x: number, z: number, station: boolean): WalkPoint {
  const world = stationToWorld(pose, x, z, { x: 0, z: 0 });
  return { x: world.x, z: world.z, onStation: station };
}

/** From (x, z) on the ground, by `via` (the corners she rounds the booth by), to the stairs' foot and up to the cart's door. */
export function wayUp(
  pose: CruiserStationPose,
  x: number,
  z: number,
  via: readonly { readonly x: number; readonly z: number }[] = [],
): WalkPoint[] {
  return [
    { x, z, onStation: false },
    ...via.map((point) => ({ x: point.x, z: point.z, onStation: false })),
    ...STATION_WAY_UP.map((point, i) => onStation(pose, point.x, point.z, i > 0)),
  ];
}

/** From the cart's door, down the stairs to the foot. */
export function wayDown(pose: CruiserStationPose): WalkPoint[] {
  const back = [...STATION_WAY_UP].reverse();
  return back.map((point, i) => onStation(pose, point.x, point.z, i < back.length - 1));
}

/** The stairs' foot, flat frame, and the way she faces stepping off them (away from the stairs). */
export function stairFoot(pose: CruiserStationPose): { readonly x: number; readonly z: number; readonly facing: number } {
  const foot = STATION_WAY_UP[0]!;
  const first = STATION_WAY_UP[1]!;
  const a = stationToWorld(pose, foot.x, foot.z, { x: 0, z: 0 });
  const b = stationToWorld(pose, first.x, first.z, { x: 0, z: 0 });
  return { x: a.x, z: a.z, facing: Math.atan2(a.x - b.x, a.z - b.z) };
}

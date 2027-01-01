import type { Ray } from 'three';
import { bandContains, type PortalBand } from '../../world/tapSpacing';

/**
 * **Is a click on a door?** Two ways it can be, both asked of the doorway's
 * own trigger band, the rectangle its building walks her through
 * (`world/tapSpacing.ts`): nothing here says where a door is.
 *
 * - {@link doorEntered}: the ground she would walk to is in the band. Walking
 *   there is walking in, so that walk is a door whatever the mouse is on.
 * - {@link doorPointedAt}: the mouse is on the door as it is drawn, standing
 *   over the band, and the ray goes on into the building behind it. Only for
 *   a door out in the park, seen from outside. Indoors the way out is at the
 *   edge of the floor with the room in front of it, and `entities/doorwayTap.ts`
 *   already takes a press under its arch.
 */
export interface ClickDoor {
  readonly band: PortalBand;
  /** Out in the park, where the building stands behind it: it can be pointed at ({@link doorPointedAt}). */
  readonly outdoors: boolean;
  /** The height of the ground it stands on, world metres. */
  readonly floorY: number;
}

/** How tall a doorway is taken to be, metres: what stands over its band for the mouse to be on. About the doors as drawn, a little over her own height twice. */
export const DOOR_HEIGHT = 2.4;

/**
 * How far past the door the ray must go on before it meets ground she can
 * walk to, metres, for the mouse to be on the door and not on that ground.
 * From beside a doorway the ray leaves the door's side and lands on the lawn
 * next to it, a step or two on: that is a walk to the lawn. From in front it
 * goes into the building, and lands nowhere or far behind it.
 */
export const DOOR_LOOKED_THROUGH = 3;

/** The door whose band holds (x, z), or null. Rooms are hundreds of metres apart, so a place is in one band at most. */
export function doorEntered(doors: readonly ClickDoor[], x: number, z: number): ClickDoor | null {
  for (const door of doors) if (bandContains(door.band, x, z)) return door;
  return null;
}

/** Where the ray being clipped comes into the box and leaves it, metres along it ({@link clip}). */
let enter = 0;
let exit = Infinity;

/** Cuts the ray down to where one of its coordinates, `start` and `delta` a metre, is between `low` and `high`. False once nothing is left. */
function clip(start: number, delta: number, low: number, high: number): boolean {
  if (Math.abs(delta) < 1e-9) return start >= low && start <= high;
  const a = (low - start) / delta;
  const b = (high - start) / delta;
  enter = Math.max(enter, Math.min(a, b));
  exit = Math.min(exit, Math.max(a, b));
  return enter <= exit;
}

const found = { door: null as ClickDoor | null, band: null as unknown as PortalBand, floorY: 0, near: 0 };

/**
 * The nearest outdoor door `ray` passes through, and how far along the ray it
 * is met (`near`), or null. `groundReach` is how far along the same ray the
 * ground she could walk to is, `Infinity` for none: a door is only pointed at
 * if the ray goes on {@link DOOR_LOOKED_THROUGH} past it first.
 *
 * The answer is one object, written over by the next call.
 */
export function doorPointedAt(doors: readonly ClickDoor[], ray: Ray, groundReach: number): { readonly band: PortalBand; readonly floorY: number; readonly near: number } | null {
  found.door = null;
  let nearest = Infinity;
  for (const door of doors) {
    if (!door.outdoors) continue;
    const { band } = door;
    const sin = Math.sin(band.yaw);
    const cos = Math.cos(band.yaw);
    const dx = ray.origin.x - band.centreX;
    const dz = ray.origin.z - band.centreZ;
    // The ray in the band's own frame: along, across and up.
    enter = 0;
    exit = Infinity;
    if (!clip(dx * sin + dz * cos, ray.direction.x * sin + ray.direction.z * cos, -band.halfAlong, band.halfAlong)) continue;
    if (!clip(dx * cos - dz * sin, ray.direction.x * cos - ray.direction.z * sin, -band.halfAcross, band.halfAcross)) continue;
    if (!clip(ray.origin.y, ray.direction.y, door.floorY, door.floorY + DOOR_HEIGHT)) continue;
    if (groundReach < exit + DOOR_LOOKED_THROUGH || enter >= nearest) continue;
    nearest = enter;
    found.door = door;
  }
  if (!found.door) return null;
  found.band = found.door.band;
  found.floorY = found.door.floorY;
  found.near = nearest;
  return found;
}

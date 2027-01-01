import type { Ray } from 'three';
import { ARRIVE_RADIUS } from '../../entities/TapNavigator';
import { bandContains, type PortalBand } from '../../world/tapSpacing';

/**
 * **Is a click on a door?** Two ways it can be, both asked of the doorway's
 * own trigger band, the rectangle its building walks her through
 * (`world/tapSpacing.ts`): nothing here says where a door is.
 *
 * - {@link doorEntered}: the ground she would walk to is in the band. Walking
 *   there is walking in, so that walk is a door whatever the mouse is on.
 * - {@link doorPointedAt}: the mouse is on the door as it is drawn, standing
 *   over the band. The floor goes on behind most doors, into a porch or a
 *   recess, and a bare walk to where the ray lands there would take her
 *   through the doorway without the cursor having said so; so the doorway
 *   itself is what is pointed at, and she is walked to its middle. Only for
 *   a door out in the park. Indoors the way out is at the edge of the floor
 *   with the room in front of it, where this would take presses meant for
 *   the room, and `entities/doorwayTap.ts` already takes one under its arch.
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
 * How near the edge of a door's band she first reaches a walk must be sent,
 * metres, to be sure of ending inside it: a walk ends anywhere within an
 * arrival's slack of where it was sent (`ARRIVE_RADIUS`), and a little more.
 */
export const DOOR_SLACK = ARRIVE_RADIUS + 0.15;

/**
 * **Where she is walked to go in through `door`**, from (`fromX`, `fromZ`),
 * into `out`: on its middle line, and far enough in that she cannot stop
 * short of it ({@link DOOR_SLACK} from the edge she comes to first).
 *
 * For most doors that is the middle of the band. Two that settled it, both
 * on seed 5, 1 Jan 2027:
 * - The Library's band is 0.64 m deep. Sent to its middle she stopped 3 cm
 *   short of it and stood at the door. So a thin band is walked on past its
 *   middle, by what it lacks.
 * - The castle's is 2.7 m deep, and the floor past its far edge is not hers
 *   to walk to: sent there, her route ended 0.9 m short of the band. So a
 *   deep band is never walked past its middle.
 */
export function doorWalk(door: { readonly band: PortalBand; readonly floorY: number }, fromX: number, fromZ: number, out: { set(x: number, y: number, z: number): unknown }): void {
  const { band } = door;
  const sin = Math.sin(band.yaw);
  const cos = Math.cos(band.yaw);
  const ahead = (band.centreX - fromX) * sin + (band.centreZ - fromZ) * cos >= 0 ? 1 : -1;
  const by = ahead * Math.max(0, DOOR_SLACK - band.halfAlong);
  out.set(band.centreX + sin * by, door.floorY, band.centreZ + cos * by);
}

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
 * ground she could walk to is, `Infinity` for none: ground this side of the
 * doorway is the ground, and not the door behind it.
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
    if (groundReach < enter || enter >= nearest) continue;
    nearest = enter;
    found.door = door;
  }
  if (!found.door) return null;
  found.band = found.door.band;
  found.floorY = found.door.floorY;
  found.near = nearest;
  return found;
}

import { Box3, Vector3, type Object3D } from 'three';
import { BALLOON_ENVELOPE_RADIUS } from '../../../art/models/hotAirBalloon';
import type { Physics } from '../../../physics/Physics';
import type { DrawnTops } from '../../../world/balloon/obstacles';
import { PARK_BOUNDARY } from '../../../world/boundary';
import { parkPointOfWorld, worldOf } from '../../../world/geo/parkPoint';
import { TRAIN_CLEARANCE_Y } from '../../../world/train/clearance';
import { AirMap, type KeepOut, type PassingTop } from './airMap';

/**
 * **The air over this park** (`airMap.ts`), put together from what is in it:
 * everything drawn and solid, the train at every point of its line, and the
 * two things no top can stand for — the big wheel, whose cars go all the way
 * round, and the balloon, which comes straight down onto its deck.
 */

/** Metres between the points the railway is read at. */
const RAIL_STEP = 1.5;
/** Clear of whatever goes round or comes down, metres. */
const CLEAR_OF = 2.5;

export interface ParkInTheAir {
  readonly physics: Physics;
  readonly train: { readonly route: { readonly length: number; pointAt(distance: number, target?: Vector3): Vector3 } };
  readonly balloon: { readonly site: { readonly x: number; readonly z: number } } | null;
}

export function parkAir(park: ParkInTheAir, drawn: DrawnTops, wheel: Object3D): AirMap {
  const keepOuts: KeepOut[] = [];
  const box = new Box3().setFromObject(wheel);
  const middle = box.getCenter(new Vector3());
  const under = worldOf(parkPointOfWorld(middle.x, middle.y, middle.z), 0, new Vector3());
  const across = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  keepOuts.push({ x: under.x, z: under.z, radius: across / 2 + CLEAR_OF });
  if (park.balloon) keepOuts.push({ x: park.balloon.site.x, z: park.balloon.site.z, radius: BALLOON_ENVELOPE_RADIUS + CLEAR_OF });

  const { route } = park.train;
  const passing: PassingTop[] = [];
  for (let along = 0; along < route.length; along += RAIL_STEP) {
    // The point on the ground the car stands over, lifted by as high as anything on the train is.
    const at = route.pointAt(along);
    const top = worldOf(parkPointOfWorld(at.x, at.y, at.z), TRAIN_CLEARANCE_Y, new Vector3());
    passing.push({ x: top.x, y: top.y, z: top.z });
  }
  return new AirMap(park.physics, PARK_BOUNDARY, drawn, passing, keepOuts);
}

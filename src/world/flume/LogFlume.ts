import type { Physics } from '../../physics/Physics';
import type { RideLifts } from '../lift/RideLifts';
import type { ThrillRideSystem } from '../thrillRide/types';

/**
 * **The log flume** (#1073), on its own plot. Not built yet: null, and the
 * plot keeps its "coming soon" sign. Built, it is a `ThrillRide` as the
 * rollercoaster is (`fastCoaster/FastCoaster.ts`), and nothing outside this
 * folder needs touching for it: the park, `Game`, the map and `/log-flume` all
 * take it from here.
 */
export function createLogFlume(_physics: Physics, _lifts: RideLifts): ThrillRideSystem | null {
  return null;
}

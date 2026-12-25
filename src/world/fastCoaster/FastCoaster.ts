import type { Physics } from '../../physics/Physics';
import { groundUnder, rideFrame } from '../thrillRide/frame';
import { buildStation } from '../thrillRide/station';
import { ThrillRide } from '../thrillRide/ThrillRide';
import type { RideShot, ThrillRideSystem } from '../thrillRide/types';
import { RideWind } from '../thrillRide/wind';
import { FAST_STATION_HEIGHT, FAST_STATION_LANE } from './circuit';
import { FAST_COURSE } from './course';
import {
  FAST_CAR_HALF_WIDTH,
  FAST_CAR_PITCH,
  FAST_CARS,
  FAST_DECK_DEPTH,
  FAST_DECK_GAP,
  FAST_DECK_HALF,
  FAST_DECK_RISE,
  FAST_FEET,
  FAST_SEAT_X,
  FAST_SEAT_Z,
} from './dimensions';
import { FAST_COASTER_PLOT_ID, FAST_PLOT_CENTRE } from './plot';
import { buildTrack } from './track';
import { createFastCar } from './train';

/**
 * **What she sees, by where the train is** — metres round the circuit. Her
 * eyes for the moments that are best from the seat (over the top, the fast
 * turn), her face on the slow climb and out of the loop, and the train itself
 * going round the loop and swooping home.
 */
export const FAST_SHOTS: readonly RideShot[] = [
  { from: 0, view: 'eyes' },
  { from: 26, view: 'outside', eye: [17, 6, -22], across: 14 },
  { from: 62, view: 'her' },
  { from: 86, view: 'eyes' },
  { from: 147, view: 'outside', eye: [22, 9, 21], across: 17 },
  { from: 184, view: 'eyes' },
  { from: 222, view: 'outside', eye: [-6, 3.2, -14.5], across: 11 },
  { from: 252, view: 'her' },
  { from: 281, view: 'eyes' },
];

/** The fast coaster, standing on its plot. */
export function createFastCoaster(physics: Physics): ThrillRideSystem {
  return physics.ownedBy('fast coaster', () => {
    const frame = rideFrame(FAST_COASTER_PLOT_ID, FAST_PLOT_CENTRE);
    buildTrack(physics, frame);
    const station = buildStation(
      physics,
      frame,
      {
        deckY: FAST_STATION_HEIGHT + FAST_DECK_RISE,
        edgeZ: FAST_STATION_LANE + FAST_CAR_HALF_WIDTH + FAST_DECK_GAP,
        depth: FAST_DECK_DEPTH,
        half: FAST_DECK_HALF,
      },
      (x, z) => groundUnder(frame, x, z),
      'fastCoaster',
    );
    const cars = Array.from({ length: FAST_CARS }, (_, i) => {
      const car = createFastCar(i === 0);
      car.name = `fastCoaster:car-${i}`;
      frame.add(car);
      return car;
    });
    // Hers on the platform's side, her pet's beside her.
    const seats = cars.flatMap((_, car) => [-1, 1].map((side) => ({ car, x: side * FAST_SEAT_X, y: FAST_FEET, z: FAST_SEAT_Z })));
    return new ThrillRide({
      name: 'fastCoaster',
      title: 'Rollercoaster',
      frame,
      course: FAST_COURSE,
      cars,
      pitch: FAST_CAR_PITCH,
      seats,
      station: station.spots,
      shots: FAST_SHOTS,
      herEye: [0.15, 2.05, 3.3],
      sound: new RideWind(),
    });
  });
}

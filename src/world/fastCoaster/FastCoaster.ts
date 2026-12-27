import type { Physics } from '../../physics/Physics';
import { RidePlace } from '../thrillRide/frame';
import { buildStation } from '../thrillRide/station';
import { ThrillRide } from '../thrillRide/ThrillRide';
import type { RideShot, ThrillRideSystem } from '../thrillRide/types';
import { RideWind } from '../thrillRide/wind';
import type { RideLifts } from '../lift/RideLifts';
import { FAST_COURSE } from './course';
import {
  FAST_CAR_PITCH,
  FAST_FEET,
  FAST_ENVELOPE,
  FAST_SEAT_X,
  FAST_SEAT_Z,
} from './dimensions';
import { FAST_COASTER_PLOT_ID, FAST_PLOT_CENTRE } from './plot';
import { buildTrack, FAST_STATION } from './track';
import { createFastTrain } from '../../art/models/fastCar';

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
  { from: 222, view: 'outside', eye: [-9, 3.4, -2.6], across: 11 },
  { from: 252, view: 'her' },
  { from: 281, view: 'eyes' },
];

/**
 * How many seconds behind the first each train is as the park opens: as many
 * trains as the 37 s lap has room for, with time for each to stand and be got
 * into (`ThrillRide`'s timing) and one to be seen up on the hill meanwhile.
 */
export const FAST_LAGS = [0, 12.5, 25] as const;

/** Where the camera that looks back at her is bolted, in the first car's frame. */
export const FAST_HER_EYE = [0.15, 2.05, 3.3] as const;

/** The fast coaster, standing on its plot. */
export function createFastCoaster(physics: Physics, lifts: RideLifts): ThrillRideSystem {
  return physics.ownedBy('fastCoaster', () => {
    const place = new RidePlace(FAST_COASTER_PLOT_ID, FAST_PLOT_CENTRE);
    buildTrack(physics, place);
    const station = buildStation(
      physics,
      place,
      FAST_STATION,
      'fastCoaster',
      'Rollercoaster',
    );
    // Every train after the first is drawn from the first one's own shapes.
    const first = createFastTrain();
    const trains = FAST_LAGS.map((_, train) =>
      first.map((made, i) => {
        const car = train === 0 ? made : made.clone();
        car.name = `fastCoaster:car-${train}-${i}`;
        return car;
      }),
    );
    place.curve();
    const lift = lifts.build(physics, station.lift);
    // Hers on the platform's side, her pet's beside her.
    const seats = first.flatMap((_, car) => [-1, 1].map((side) => ({ car, x: side * FAST_SEAT_X, y: FAST_FEET, z: FAST_SEAT_Z })));
    return new ThrillRide({
      name: 'fastCoaster',
      title: 'Rollercoaster',
      place,
      course: FAST_COURSE,
      trains,
      // Six of the park's twenty-seven children: any more and the paths look empty.
      company: 2,
      // One pulls away as slowly as the next rolls in: less, and their ends would meet.
      timing: { lags: FAST_LAGS, clear: 8, stand: 9 },
      pitch: FAST_CAR_PITCH,
      envelope: FAST_ENVELOPE,
      seats,
      station: station.spots,
      lift,
      shots: FAST_SHOTS,
      herEye: FAST_HER_EYE,
      sound: new RideWind(),
    });
  });
}

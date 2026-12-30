/**
 * **When a car standing in a station goes for the one behind it** — the one
 * rule for every ride whose cars share a station.
 *
 * Jim, 30 Dec 2026: *"it is hard to get off it if a car is waiting in the
 * station in front because someone has to get on to make that one go - add it
 * so cars leave alone if another one is waiting to end the ride, for this ride
 * and all others"*.
 *
 * The Skyride and the park's trains ask it. The rollercoaster and the log
 * flume need not: there the platform is always clear in time for the next one
 * (`thrillRide/ThrillRide.ts`'s `due`), so nobody ever waits outside it.
 *
 * It only says *go*. How a car goes, and how near the one ahead it may come,
 * stay the ride's own.
 */
export interface StandingCar {
  /** Who is behind it, wanting to come in and get off: her before anybody. */
  readonly behind: 'her' | 'children' | null;
  /** How long they have stood still there, seconds: 0 while they are still rolling in. */
  readonly waited: number;
  /** Somebody is half way in or out of the one in the station. */
  readonly boarding: boolean;
  /** How long it has been there for her to choose, seconds, or null if it is not. */
  readonly offered: number | null;
}

/**
 * Children sit this long behind it before it goes for them, seconds, where it
 * would go at once for her: time for a ride's cars to spread out along the
 * track again, instead of chasing each other round in a bunch.
 */
export const CHILDREN_WAIT = 6;
/** How long she has to choose the car in front of her, seconds, with children waiting behind it. The next is hers to choose too. */
export const TIME_TO_CHOOSE = 12;

export function movesUp(car: StandingCar): boolean {
  if (car.behind === null || car.boarding) return false;
  if (car.behind === 'her') return true;
  return car.waited >= CHILDREN_WAIT && (car.offered === null || car.offered >= TIME_TO_CHOOSE);
}

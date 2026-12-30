/**
 * **The Skyride run for hours with a crowd and her on it**, in the park as
 * built, by the real ride: how long her car ever waits behind another, whether
 * any two trains touch, and whether anybody is ever carried off half seated.
 */
import { Group, Quaternion, Vector3 } from 'three';
import type { RideHolder } from '../../src/entities/Player.ts';
import type { Car, Coaster } from '../../src/world/coaster/Coaster.ts';
import { cruiserService } from '../../src/world/coaster/cruiserService.ts';

export const DT = 1 / 30;

/** The ride's own parts an instrument needs to see and to set out. */
export interface Inside {
  readonly cars: Car[];
  readonly herCar: Car | null;
  readonly route: { readonly length: number; wrap(d: number): number };
  sinceDispatch: number;
  readonly headway: number;
  readonly move: unknown;
  readonly riders: { hopping(car: Car): boolean };
  trainStop(): number;
}
export const inside = (ride: Coaster): Inside => ride as unknown as Inside;

/** Her, as far as a ride knows her. */
export function stubPlayer() {
  return {
    model: { root: new Group() },
    group: new Group(),
    position: new Vector3(0, -500, 0),
    riding: false,
    facing: 0,
    ridePosture: 'seated',
    holder: null as RideHolder | null,
    beginRide(holder: RideHolder): void {
      this.riding = true;
      this.holder = holder;
    },
    endRide(at: { x: number; y: number; z: number }): void {
      this.riding = false;
      this.position.set(at.x, at.y, at.z);
    },
    setRideFrame(at: Vector3): void {
      this.position.copy(at);
    },
    setRidePose(x: number, y: number, z: number): void {
      this.position.set(x, y, z);
    },
    setScriptedWalk(): void {},
    feetSurfaceAt(): Vector3 {
      return this.position;
    },
    teleportTo(x: number, y: number, z: number): void {
      this.position.set(x, y, z);
    },
  };
}

export function stubCrowd(count: number, random: () => number, foot: { readonly x: number; readonly z: number }) {
  return Array.from({ length: count }, (_, i) => {
    const child = {
      ticket: null as number | null,
      rest: random() * 20,
      driver: {
        get cruiserTicket(): number | null {
          return child.ticket;
        },
        boardCruiser: (ticket: number): boolean => {
          if (child.ticket !== null) return false;
          child.ticket = ticket;
          return true;
        },
      },
      position: new Vector3(foot.x, 0, foot.z),
      usesWheelchair: i % 6 === 5,
      scripted: false,
      beginScripted(): void {
        this.scripted = true;
      },
      endScripted(): void {
        this.scripted = false;
      },
      setScriptedFace(): void {},
      setScriptedPose(x: number, y: number, z: number): void {
        child.position.set(x, y, z);
      },
      setScriptedSeat(x: number, y: number, z: number, _yaw: number, _turn: Quaternion): void {
        child.position.set(x, y, z);
      },
    };
    return child;
  });
}

/** One crowd's frame: tickets handed in, and taken. */
function crowdTurn(crowd: ReturnType<typeof stubCrowd>, random: () => number): void {
  const service = cruiserService()!;
  for (const child of crowd) {
    if (child.ticket !== null && service.finished(child.ticket)) {
      child.ticket = null;
      child.rest = random() * 15;
    } else if (child.ticket === null && (child.rest -= DT) < 0) child.ticket = service.join();
  }
}

export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

export interface SkyrideRun {
  readonly laps: number;
  readonly rides: number;
  /** Seconds from her car standing still behind another to her feet on the platform, each time it did. */
  readonly waits: number[];
  /** …and the longest a car with children in it stood there. */
  readonly childrenWait: number;
  /** Seconds a car stood offered to her on the platform before it went without her: the shortest. */
  readonly offeredFor: number;
  /** Front car to front car, the nearest. */
  readonly nearest: number;
  readonly problems: ReadonlySet<string>;
}

/** `lingers`: how long, at the most, she stands on the platform with a car offered to her, seconds. */
export function runSkyride(ride: Coaster, step: (dt: number) => void, seconds: number, children: number, lingers: number, seed = 12345): SkyrideRun {
  const random = seeded(seed);
  const her = stubPlayer();
  ride.attachPlayer(her as never);
  const service = cruiserService()!;
  const crowd = stubCrowd(children, random, service.foot);
  const { cars, route } = inside(ride);
  const was = cars.map((car) => car.distance);
  const problems = new Set<string>();
  const waits: number[] = [];
  const stood = cars.map(() => 0);
  let childrenWait = 0;
  let offeredFor = Infinity;
  let nearest = Infinity;
  let round = 0;
  let rides = 0;
  let held: number | null = null;
  let offered = 0;
  let next = 3;
  const deck = ride.boardingSpot()!;
  for (let t = 0; t < seconds; t += DT) {
    const hopping = cars.map((car) => car.phase === 'station' && ride.riderPhases().some((phase) => phase.startsWith('hop')) && inside(ride).riders.hopping(car));
    ride.update({ dt: DT, elapsed: t, frame: Math.round(t / DT) } as never);
    crowdTurn(crowd, random);
    ride.carryRiders(crowd as never, DT);
    step(DT);

    cars.forEach((car, i) => {
      const moved = route.wrap(car.distance - was[i]!);
      was[i] = car.distance;
      round += moved;
      if (moved > 2) problems.add(`train ${i + 1} jumped ${moved.toFixed(1)} m`);
      for (const other of cars) if (other !== car) nearest = Math.min(nearest, route.wrap(other.distance - car.distance));
      // Still, and not in the station: behind another.
      stood[i] = car.phase === 'braking' && moved < 0.002 ? stood[i]! + DT : 0;
      if (car.seats.includes('aboard')) childrenWait = Math.max(childrenWait, stood[i]!);
      if (hopping[i] && car.phase !== 'station') problems.add('a train left with somebody half in or half out of it');
    });
    const mine = inside(ride).herCar;
    if (mine && mine.phase === 'braking' && held === null && stood[mine.index]! > 0) {
      held = t;
    }
    if (held !== null && !her.riding) {
      waits.push(t - held);
      held = null;
    }

    if (her.riding || ride.isRiding) {
      offered = 0;
      next = random() * 30;
      continue;
    }
    const zone = ride.interactZones()[0];
    if (zone) offered += DT;
    else {
      if (offered > 0 && her.position.distanceTo(deck) < 0.1) offeredFor = Math.min(offeredFor, offered);
      offered = 0;
    }
    next -= DT;
    if (next > 0) continue;
    if (her.position.distanceTo(deck) > 0.1) {
      her.position.copy(deck);
      next = random() * lingers;
    } else if (zone) {
      zone.actions!()[0]!.run();
      if (!ride.isRiding) problems.add('she was offered a car that would not have her');
      rides += 1;
      offered = 0;
    }
  }
  if (ride.isRiding) ride.endRide();
  return { laps: round / route.length, rides, waits, childrenWait, offeredFor, nearest, problems };
}

/** How a car stands in the station as hers comes in behind it. */
export type InTheStation = 'empty' | 'a child getting in' | 'every other one empty ahead of hers';

/**
 * **The one moment the rule is about, set out**: a car just in, the one before
 * it only just gone, and hers right behind. Seconds from her stopping there
 * to her feet on the platform, or `limit` if she never gets there.
 */
export function heldBehind(ride: Coaster, step: (dt: number) => void, scene: InTheStation, spacing: number, limit: number): { readonly wait: number; readonly leftHopping: boolean } {
  const random = seeded(99);
  const her = stubPlayer();
  ride.attachPlayer(her as never);
  const { cars, route } = inside(ride);
  const crowd = scene === 'a child getting in' ? stubCrowd(8, random, cruiserService()!.foot) : [];
  let elapsed = 0;
  let leftHopping = false;
  const frame = (): void => {
    const hopping = cars.map((car) => car.phase === 'station' && inside(ride).riders.hopping(car));
    elapsed += DT;
    ride.update({ dt: DT, elapsed, frame: 0 } as never);
    crowdTurn(crowd, random);
    ride.carryRiders(crowd as never, DT);
    step(DT);
    cars.forEach((car, i) => (leftHopping ||= hopping[i]! && car.phase !== 'station'));
  };
  const until = (done: () => boolean, longest: number): void => {
    for (let t = 0; !done(); t += DT) {
      if (t > longest) throw new Error(`skyrideQueue: '${scene}' could not be set out`);
      frame();
    }
  };
  ride.requestBoard();
  until(() => inside(ride).herCar?.phase === 'coasting', 300);
  const hers = inside(ride).herCar!;
  const others = cars.filter((car) => car !== hers);
  const put = (car: Car, behind: number, phase: Car['phase']): void => {
    car.distance = route.wrap(inside(ride).trainStop() - behind);
    car.phase = phase;
    car.dwell = 0;
    car.speed = 0;
    if (car !== hers) for (let i = 0; i < car.seats.length; i += 1) if (car.seats[i] !== 'claimed') car.seats[i] = 'empty';
  };
  const ahead = scene === 'every other one empty ahead of hers' ? others.length : 1;
  if (scene === 'a child getting in') {
    // Children are on the platform before it comes in, and one starts for it.
    others.forEach((car, i) => put(car, -spacing * (i + 2), 'chain'));
    put(hers, -spacing, 'chain');
    until(() => ride.riderPhases().includes('waiting'), 60);
    put(others[0]!, 0, 'station');
    until(() => others[0]!.seats.includes('claimed'), 20);
    put(others[1]!, -spacing, 'chain');
    if (others[2]) put(others[2], route.length / 2, 'coasting');
  } else {
    others.forEach((car, i) => (i < ahead ? put(car, i * spacing, i === 0 ? 'station' : 'braking') : put(car, -spacing - (i - ahead) * 40, 'chain')));
  }
  put(hers, ahead * spacing, 'braking');
  inside(ride).sinceDispatch = 0;
  const from = elapsed;
  while ((ride.isRiding || inside(ride).move) && elapsed - from < limit) frame();
  const wait = elapsed - from;
  if (ride.isRiding) ride.endRide();
  for (const child of crowd) if (child.ticket !== null) cruiserService()!.leave(child.ticket);
  return { wait, leftHopping };
}

/**
 * **Several trains on one track, run for many laps with her getting on and off
 * as she likes**: they never come near each other, never pass, and never stop
 * but at the platform (`thrillRide/ThrillRide.ts`). For the rollercoaster's
 * trains and the flume's logs alike.
 */
import { Group, Quaternion, Vector3 } from 'three';
import type { CompanionSeat, RideHolder } from '../../src/entities/Player.ts';
import { thrillRideService } from '../../src/world/thrillRide/service.ts';
import type { ThrillRide } from '../../src/world/thrillRide/ThrillRide.ts';

export interface TrainsApart {
  /** Nearest two trains' middles ever came, metres round the track. */
  readonly nearest: number;
  /** Laps run by all of them together. */
  readonly laps: number;
  readonly rides: number;
  /** Trains she was offered and got into, by number. */
  readonly ridden: ReadonlySet<number>;
  /** The longest she stood on the platform before one she could board came in, seconds. */
  readonly longestWait: number;
  /** Her whole rides, from pressing to being let off: the shortest and the longest, seconds. */
  readonly ride: readonly [number, number];
  /** Of the trains out on the track, how many had children in them, on average. */
  readonly carrying: number;
  readonly problems: readonly string[];
}

const DT = 1 / 30;

/** `length` metres round; `onDeck`, a place on the platform; `children`, how many of the crowd keep coming to ride. */
export function runTrains(ride: ThrillRide, length: number, onDeck: Vector3, seconds: number, children: number): TrainsApart {
  let state = 12345;
  const random = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const player = {
    model: { root: new Group() },
    position: new Vector3(0, -500, 0),
    riding: false,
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
    teleportTo(x: number, y: number, z: number): void {
      this.position.set(x, y, z);
    },
  };
  ride.attachPlayer(player as never);
  const service = thrillRideService(ride.name)!;
  const crowd = Array.from({ length: children }, () => {
    const child = {
      ticket: null as number | null,
      rest: random() * 20,
      driver: {
        thrillTicket: (): number | null => child.ticket,
        boardThrill: (_: string, ticket: number): boolean => {
          if (child.ticket !== null) return false;
          child.ticket = ticket;
          return true;
        },
      },
      position: new Vector3(),
      usesWheelchair: false,
      scripted: false,
      beginScripted(): void {},
      endScripted(): void {},
      setScriptedFace(): void {},
      setScriptedPose(x: number, y: number, z: number): void {
        child.position.set(x, y, z);
      },
      setScriptedSeat(x: number, y: number, z: number): void {
        child.position.set(x, y, z);
      },
    };
    return child;
  });

  const trains = ride.trainCount;
  const problems = new Set<string>();
  const was = Array.from({ length: trains }, (_, i) => ride.alongOf(i));
  const ridden = new Set<number>();
  const pet = { x: 0, y: 0, z: 0, facing: 0, turn: new Quaternion(), mood: 'happy' } as unknown as CompanionSeat;
  let nearest = Infinity;
  let round = 0;
  let rides = 0;
  let waited = 0;
  let longestWait = 0;
  let shortest = Infinity;
  let longest = 0;
  let aboard = 0;
  let early = 0;
  let there = false;
  let next = 5;
  let carrying = 0;
  let out = 0;
  for (let t = 0; t < seconds; t += DT) {
    ride.update({ dt: DT, elapsed: t, frame: Math.round(t / DT) } as never);
    for (const child of crowd) {
      if (child.ticket !== null && service.finished(child.ticket)) {
        child.ticket = null;
        child.rest = random() * 15;
      } else if (child.ticket === null && (child.rest -= DT) < 0) child.ticket = service.join();
    }
    ride.carryRiders(crowd as never, DT);

    // Where they all are.
    let standing = 0;
    for (let i = 0; i < trains; i += 1) {
      const at = ride.alongOf(i);
      const moved = (at - was[i]! + length) % length;
      was[i] = at;
      round += moved;
      if (at === 0) standing += 1;
      else {
        out += 1;
        if (ride.childrenIn(i) > 0) carrying += 1;
        if (moved < 1e-5) problems.add(`train ${i + 1} stopped ${at.toFixed(0)} m round`);
      }
      if (moved > 2) problems.add(`train ${i + 1} jumped ${moved.toFixed(1)} m`);
      for (let j = 0; j < i; j += 1) {
        const apart = Math.abs(at - ride.alongOf(j));
        nearest = Math.min(nearest, apart, length - apart);
      }
    }
    if (standing > 1) problems.add('two trains stood at the platform');

    // Her: up to the platform now and then, on at once or after a while or not at all, and off early sometimes.
    if (player.riding) {
      aboard += DT;
      if (aboard > early) {
        ride.endRide();
        aboard = 0;
        next = random() * 20;
        there = true;
      }
      continue;
    }
    if (aboard > 0) {
      shortest = Math.min(shortest, aboard);
      longest = Math.max(longest, aboard);
      aboard = 0;
      next = random() * 20;
      there = true;
    }
    const zone = ride.interactZones()[0];
    waited = there && !zone ? waited + DT : 0;
    longestWait = Math.max(longestWait, waited);
    next -= DT;
    if (next > 0) continue;
    if (!there) {
      player.position.copy(onDeck);
      there = true;
      next = random() < 0.4 ? 0 : random() * 25;
    } else if (random() < 0.15) {
      player.position.set(0, -500, 0);
      there = false;
      next = random() * 60;
    } else if (zone) {
      zone.actions!()[0]!.run();
      if (!player.riding) problems.add('she was offered a train that would not have her');
      if (!player.holder?.companion?.beside(pet)) problems.add('her pet has no seat');
      ridden.add(ride.cars.indexOf(zone.highlight!.object as never) / (ride.cars.length / trains));
      rides += 1;
      early = random() < 0.25 ? random() * 60 : Infinity;
    }
  }
  if (player.riding) ride.endRide();
  return { nearest, laps: round / length, rides, ridden, longestWait, ride: [shortest, longest], carrying: carrying / Math.max(1, out), problems: [...problems] };
}

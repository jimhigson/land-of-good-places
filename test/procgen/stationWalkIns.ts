/**
 * **Walked at a standing carriage from its platform, she bumps its side or
 * steps up onto it, and never ends the walk inside it.** These are the facts
 * behind `everyStationWalkInEndsOutsideTheTrain` (#867).
 *
 * `check:solids` clause 13 asks this too, but only of the one park CI builds
 * it on, seed 5. On main at 4be0c05d, seed 11's Bluebell Halt left her 0.46 m
 * inside carriage 1:
 * - the rim was a step over the platform, so her body was let in;
 * - Jasper, riding in that carriage, held her middle 0.16 m short of the rim.
 * Nothing went red. This asks it of every seed `test:procgen` builds.
 *
 * At every station in turn, the train stands as it stops there. The walk is
 * asked twice: with nobody aboard, and with a child in every seat, as
 * `ParkTrain` seats one (its own rider bodies). Which seats a park's crowd
 * happens to fill is luck, and a full train is the most any child can meet.
 *
 * At each carriage, at points along its length, she starts on the platform
 * 2.6 m out from the line, square to it, as `check:solids` starts her. She is
 * walked straight at the line for 2.5 s the game's own way (`SimPlayer`, the
 * one faithful copy of `Player`'s movement). Two things are measured:
 * - **On the way:** on a frame her walk was not a step up (`SimPlayer`'s
 *   `walkStepping`), her body never reaches more than 0.03 m into a piece
 *   that stands more than a step over her feet. Such a piece is a side; she
 *   bumps it. On a frame it was, her body let into the face is the step up in
 *   progress. Measured from her middle's feet, a drawn deck climbing to the
 *   line put a rim she was walking up 0.593–0.614 m over them on seed 11.
 *   Once she stands up on the train the walk-in has its answer, and the walk
 *   ends there: crossing it and dropping off its far side is another question
 *   (`check:solids`' slot drops; the squeeze traps of #854).
 * - **Where she ends, not up on the train:** none of it is in her. A piece
 *   within a step is one she walks up onto, so it may hold her body only on
 *   the way up, never at the end. This is the #867 case.
 *
 * Imported dynamically by `parkFacts.ts` after the seed's world is built, and
 * so free to import what it likes.
 */
import { Vector3 } from 'three';
import type { World } from '../../src/world/World.ts';
import type { SolidView } from '../../src/world/Collision.ts';
import type { GroundSampler } from '../../scripts/playerSim.mts';

/** One walk that ended inside the train, or went into a side on the way. */
export interface StationWalkInCase {
  readonly station: string;
  /** Which carriage, 1 the one behind the engine. */
  readonly car: number;
  /** Metres along the line from the carriage's middle. */
  readonly along: number;
  readonly riders: 'none' | 'every seat';
  readonly from: readonly [number, number];
  readonly ended: readonly [number, number, number];
  /** How far her body is inside a piece at the end, and how far that piece's top stands over her feet. */
  readonly endInside: number;
  readonly endTop: number;
  /** The deepest she went into a piece more than a step over her feet on the way. */
  readonly deepest: number;
}

export interface StationWalkInFacts {
  readonly stations: number;
  /** Seats filled for the full walks. */
  readonly seats: number;
  /** Walks asked, and points skipped because the start was not on the deck. */
  readonly walks: number;
  readonly offDeck: number;
  /** Walks that ended up on the train, and walks that ended against it (within 0.05 m of contact). */
  readonly steppedUp: number;
  readonly bumped: number;
  /** What the step rule refused over all of these walks (`standing.ts`'s tallies). */
  readonly refusedDrops: number;
  readonly crowdedSteps: number;
  readonly faults: number;
  readonly cases: readonly StationWalkInCase[];
  /**
   * The instrument's own control, in a world of its own: her body set 0.46 m
   * into a step-high block, as #867 left her, is seen inside it; set against
   * its side, it is not.
   */
  readonly control: { readonly seesInside: number; readonly seesContact: number };
}

/** How many failing cases to keep for the message. */
const KEEP = 6;
/** How far out from the line she starts, metres: `check:solids`' own. */
const START_OUT = 2.6;
/** Where along each carriage she is walked at, metres from its middle: at it, and each way towards its ends. */
const ALONG = [-1, -0.5, 0, 0.5, 1] as const;
/** The walk, seconds, at a frame of `DT`; and a settle before it. */
const WALK = 2.5;
const SETTLE = 0.3;
const DT = 1 / 60;
/** Deeper than this into a piece is inside it: `check:solids`' own. */
const INSIDE = 0.03;
/** Within this of contact with a piece's side, she ended against it. */
const AGAINST = 0.05;

type Train = {
  distance: number;
  speed: number;
  stopOffset: number;
  placeCars(): void;
  noseDistance(): number;
  seatRiders(): void;
  riderIn: boolean[];
  seats: readonly unknown[];
  route: {
    wrap(d: number): number;
    pointAt(d: number, out: Vector3): Vector3;
    tangentAt(d: number, out: Vector3): Vector3;
  };
  stations: readonly { name: string; distance: number; standX: number; standZ: number; covers(x: number, z: number): boolean; surfaceYAt(x: number, z: number): number }[];
};

export async function measureStationWalkIns(world: World, sample: GroundSampler): Promise<StationWalkInFacts> {
  const { CollisionWorld } = await import('../../src/world/Collision.ts');
  const { BUILDING_STEP_UP, PLAYER_RADIUS } = await import('../../src/core/constants.ts');
  const { STEP_MARGIN, crowdedStepTally, refusedDropTally } = await import('../../src/world/standing.ts');
  const { KID_HEIGHT } = await import('../../src/art/models/kidHeight.ts');
  const { SimPlayer, playerHopProbe } = await import('../../scripts/playerSim.mts');
  const { RIDER_KIND } = await import('../../src/world/train/ParkTrain.ts');
  const { CAR_GAP, CARRIAGE_LENGTH, LOCO_LENGTH } = await import('../../src/world/train/trainModel.ts');
  const R = PLAYER_RADIUS;
  const collision = world.collision;
  const train = world.train as unknown as Train;
  const keptDistance = train.distance;
  const keptSpeed = train.speed;

  /** The train's own pieces, live as it is moved; never a rider, who is what the full walks add. */
  const pieces: SolidView[] = [];
  collision.forEachSolid((solid) => {
    if (solid.moving && solid.kind !== RIDER_KIND) pieces.push(solid);
  });

  /** Is she stood up on the train at `p`? */
  const upOn = (within: readonly SolidView[], p: Readonly<Vector3>): boolean => within.some((piece) => piece.standsAt(p.x, p.z) && p.y >= piece.topAt(p.x, p.z) - 0.1);
  /** How far her body reaches inside any piece more than a step over her feet: `check:solids`' `insideTrain`. */
  const intoSide = (within: readonly SolidView[], p: Readonly<Vector3>): number => {
    let deepest = 0;
    for (const piece of within) {
      if (piece.topAt(p.x, p.z) - p.y <= BUILDING_STEP_UP - STEP_MARGIN) continue;
      if (p.y < piece.baseAt(p.x, p.z) - KID_HEIGHT) continue;
      deepest = Math.max(deepest, piece.depthAt(p.x, p.z) + R);
    }
    return deepest;
  };
  /** Where a walk ends, not up on the train: how far inside any piece standing over her feet, and that piece's top over them. */
  const endedIn = (within: readonly SolidView[], p: Readonly<Vector3>): { inside: number; top: number } => {
    let inside = 0;
    let top = 0;
    if (upOn(within, p)) return { inside, top };
    for (const piece of within) {
      if (piece.topAt(p.x, p.z) - p.y <= 0.05 || p.y < piece.baseAt(p.x, p.z) - KID_HEIGHT) continue;
      const depth = piece.depthAt(p.x, p.z) + R;
      if (depth > inside) {
        inside = depth;
        top = piece.topAt(p.x, p.z) - p.y;
      }
    }
    return { inside, top };
  };

  // The control first, in a world of its own: a block a step high, its top 0.59 m
  // over her feet, as carriage 1's rim stood over Bluebell Halt.
  const control = ((): StationWalkInFacts['control'] => {
    const own = new CollisionWorld();
    own.addBox(1, 0, 1, 2, 0, 0, 0.59, false, true);
    const block: SolidView[] = [];
    own.forEachSolid((solid) => block.push(solid));
    // flat-ok: a point on the control's own flat floor, in a CollisionWorld built here, not an up
    const inside = endedIn(block, new Vector3(-R + 0.46, 0, 0)).inside;
    // flat-ok: the same flat floor
    const contact = endedIn(block, new Vector3(-R, 0, 0)).inside;
    return { seesInside: inside, seesContact: contact };
  })();

  let walks = 0;
  let offDeck = 0;
  let steppedUp = 0;
  let bumped = 0;
  let faults = 0;
  const cases: StationWalkInCase[] = [];
  const refusedBefore = refusedDropTally.refused;
  const crowdedBefore = crowdedStepTally.refused;
  const at = new Vector3();
  const keptRiders = [...train.riderIn];
  /**
   * A child in every seat (`placeCars` puts a rider body round each seat
   * marked ridden), or nobody aboard (`seatRiders` sends away every body
   * nobody sits in, by the train's own rule and its own aboard list).
   */
  const seatEvery = (ridden: boolean): void => {
    for (let i = 0; i < train.riderIn.length; i += 1) train.riderIn[i] = true;
    if (!ridden) train.seatRiders();
    train.placeCars();
  };
  try {
    for (const station of train.stations) {
      train.distance = train.route.wrap(station.distance + train.stopOffset);
      train.speed = 0;
      for (const riders of ['none', 'every seat'] as const) {
        seatEvery(riders === 'every seat');
        const front = train.noseDistance() - LOCO_LENGTH / 2;
        for (let car = 1; car <= 3; car += 1) {
          const middle = front - (LOCO_LENGTH / 2 + CAR_GAP + CARRIAGE_LENGTH / 2 + (car - 1) * (CARRIAGE_LENGTH + CAR_GAP));
          for (const along of ALONG) {
            // Square off the line at this point, on the platform's side.
            const d = train.route.wrap(middle + along);
            train.route.pointAt(d, at);
            const lineX = at.x;
            const lineZ = at.z;
            train.route.tangentAt(d, at);
            const towards = Math.sign(at.z * (station.standX - lineX) - at.x * (station.standZ - lineZ)) || 1;
            const outX = at.z * towards;
            const outZ = -at.x * towards;
            const fromX = lineX + outX * START_OUT;
            const fromZ = lineZ + outZ * START_OUT;
            if (!station.covers(fromX, fromZ)) {
              offDeck += 1;
              continue;
            }
            walks += 1;
            const sim = new SimPlayer(collision, { ground: sample, hopProbe: playerHopProbe(collision) });
            const y = sample(fromX, fromZ, station.surfaceYAt(fromX, fromZ) + 0.05);
            sim.position.set(fromX, y, fromZ);
            sim.previousPosition.copy(sim.position);
            sim.groundHeight = y;
            sim.groundY = y;
            for (let f = 0; f < Math.round(SETTLE / DT); f += 1) sim.step(DT, 0, 0, false);
            let deepest = 0;
            for (let f = 0; f < Math.round(WALK / DT); f += 1) {
              sim.step(DT, -outX, -outZ, false);
              const q = sim.position;
              // Up on the train, the walk-in has its answer: what she meets
              // crossing it and off its far side is not this question.
              if (upOn(pieces, q)) break;
              // A frame her walk was a step up is a step in progress: her body
              // let into its face is the game's own rule, and if it leaves her
              // there the end of the walk says so.
              if (!sim.walkStepping) deepest = Math.max(deepest, intoSide(pieces, q));
            }
            const p = sim.position;
            const end = sim.airborne ? { inside: 0, top: 0 } : endedIn(pieces, p);
            if (upOn(pieces, p)) steppedUp += 1;
            else if (pieces.some((piece) => Math.abs(piece.depthAt(p.x, p.z) + R) <= AGAINST)) bumped += 1;
            if (deepest > INSIDE || end.inside > INSIDE) {
              faults += 1;
              if (cases.length < KEEP) {
                cases.push({ station: station.name, car, along, riders, from: [fromX, fromZ], ended: [p.x, p.y, p.z], endInside: end.inside, endTop: end.top, deepest });
              }
            }
          }
        }
      }
    }
  } finally {
    for (let i = 0; i < train.riderIn.length; i += 1) train.riderIn[i] = true;
    train.seatRiders();
    train.speed = keptSpeed;
    train.distance = keptDistance;
    train.placeCars();
  }
  const kept = keptRiders.filter(Boolean).length;
  if (kept > 0) process.stderr.write(`  stationWalkIns: ${kept} seat(s) were ridden as the park was built; the walks put them back as the train's own aboard list says\n`);

  return {
    stations: train.stations.length,
    seats: train.seats.length,
    walks,
    offDeck,
    steppedUp,
    bumped,
    refusedDrops: refusedDropTally.refused - refusedBefore,
    crowdedSteps: crowdedStepTally.refused - crowdedBefore,
    faults,
    cases,
    control,
  };
}

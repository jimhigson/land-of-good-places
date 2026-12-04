/**
 * **Under every railway bridge, with the train stopped beneath it, wherever
 * she comes down she can walk away** — the facts behind
 * `underAVaultWithTheTrainBelowSheAlwaysWalksOut` (QA on #820).
 *
 * QA found her on seed 5 on a stopped train's roof under the vault, her head
 * 7 mm into the stone: she could not walk off in any of eight directions, and
 * the wedge rescue put her back on the same spot. Two rules put her there and
 * kept her there. A hop off the bridge's plinth, capped by the vault, came
 * down on the roof by `crackFloor`, which held her on a top only her body
 * reached without asking what hung over it. And wherever a landing like that
 * holds her up by her body with her middle over a crack, `Player`'s edge rule
 * read every step as a step down into the crack and put her back where the
 * frame began, so she could not walk at all (beside any stopped train, not
 * only under a bridge: `perchFloor`).
 *
 * `bridgeCarry.ts` never saw it: it measures the bridge with the train
 * wherever it happens to be. So this stops the train with each stretch of it
 * under each bridge in turn, and at every place under the vault near a car
 * drops her the game's own way (`SimPlayer`) from the two heights that matter
 * — the highest she can be there (where the lowest stone over any of her caps
 * a rise, `ceilingOver`), and a hop off the floor — and lets her land. Every
 * landing must leave her in nothing. Every landing off the floor — on a
 * plinth, a fence, a car, perched on an edge — she then sprints from for a
 * second in each of eight directions, and:
 *
 * - **No trap:** she moves in at least one direction. A direction into a car,
 *   or a crack narrower than she is, holds her as a wall does; all eight
 *   holding her is a child stood still with the stick held.
 * - **No throw:** no single frame carries her further than a step
 *   (`PLAYER_LONGEST_STEP`), and the second's walk never ends further than
 *   her radius against the way she pushed.
 *
 * The train is never moving here: it waits for her on its roof (`ParkTrain`,
 * #742) and stops short of her on the line, so where it stands still is
 * where she meets it. Her body is the collision engine's one mover,
 * `KID_HEIGHT` tall, the height every child is to `resolve`.
 *
 * Imported dynamically by `parkFacts.ts` after the seed's world is built,
 * and so free to import what it likes.
 */
import { Vector3 } from 'three';
import type { World } from '../../src/world/World.ts';
import type { GroundSampler } from '../../scripts/playerSim.mts';
import { bridgeSpans } from './bridgeCarry.ts';

/** One landing or walk that broke a clause. */
export interface VaultLandingCase {
  /** Where she was dropped from, and the train's distance along its route. */
  readonly from: readonly [number, number, number];
  readonly train: number;
  /** Where she came down, and how deep in anything that left her. */
  readonly landed: readonly [number, number, number];
  readonly depth: number;
  /** For a walk: the bearing (degrees from +z towards +x), the largest frame, and how far against the stick it ended. */
  readonly bearing?: number;
  readonly largestFrame?: number;
  readonly against?: number;
}

export interface TrainUnderVaultFacts {
  readonly bridges: number;
  /** Train positions asked, and places under the vault near a car dropped onto. */
  readonly placings: number;
  readonly drops: number;
  /** Landings off the floor (more than 0.1 m up), and of those how many on a car of the train. */
  readonly upOff: number;
  readonly onTrain: number;
  /** Landings that left her more than `WEDGE_DEPTH` in something. */
  readonly wedged: number;
  readonly wedgedCases: readonly VaultLandingCase[];
  /** Landings off the floor frozen in all eight directions. */
  readonly trapped: number;
  readonly trappedCases: readonly VaultLandingCase[];
  /** Walks with a frame beyond a step, or ending more than her radius against the stick. */
  readonly thrown: number;
  readonly thrownCases: readonly VaultLandingCase[];
  /** Of the walks off the floor (eight a landing), how many held her where she stood: walls, not traps. */
  readonly walks: number;
  readonly held: number;
  /** `PLAYER_LONGEST_STEP` and `PLAYER_RADIUS`, the thresholds. */
  readonly step: number;
  readonly radius: number;
  /** The instrument's own control, in a world of its own: a ring she cannot leave is seen as a trap, a push out of a box against her stick as a throw, and open floor as neither. */
  readonly control: { readonly ringTrapped: boolean; readonly boxThrown: boolean; readonly openTrapped: boolean; readonly openThrown: boolean };
}

/** How many of each failing case to keep for the message. */
const KEEP = 4;
/** Moved less than this in a second's sprint: held where she stood. */
const FROZEN = 0.05;

export async function measureTrainUnderVault(world: World, sample: GroundSampler): Promise<TrainUnderVaultFacts> {
  const { CollisionWorld } = await import('../../src/world/Collision.ts');
  const { WEDGE_DEPTH, wedgeDepth } = await import('../../src/world/standing.ts');
  const { KID_HEIGHT } = await import('../../src/art/models/kidHeight.ts');
  const { PLAYER_LONGEST_STEP, PLAYER_RADIUS } = await import('../../src/core/constants.ts');
  const { SimPlayer, playerHopProbe } = await import('../../scripts/playerSim.mts');
  const collision = world.collision;
  const R = PLAYER_RADIUS;
  const STEP = PLAYER_LONGEST_STEP;
  const bridgeList = world.train.bridges;
  // `ParkTrain` keeps where it stands to itself; a test stands it still.
  const train = world.train as unknown as { distance: number; speed: number; carOffsets: number[]; placeCars(): void; route: { distanceNear(x: number, z: number): number } };
  const keptDistance = train.distance;
  const keptSpeed = train.speed;
  const place = (distance: number): void => {
    train.distance = distance;
    train.speed = 0;
    train.placeCars();
  };
  const length = Math.max(0, ...train.carOffsets);

  /** Lands a body dropped from `y` at `(x, z)` the game's own way; `null` if it never came down. */
  const land = (world_: InstanceType<typeof CollisionWorld>, ground: GroundSampler, x: number, y: number, z: number, floor: number): InstanceType<typeof SimPlayer> | null => {
    const sim = new SimPlayer(world_, { ground, hopProbe: playerHopProbe(world_) });
    sim.position.set(x, y, z);
    sim.previousPosition.copy(sim.position);
    sim.groundHeight = floor;
    sim.groundY = floor;
    sim.airborne = true;
    sim.verticalVelocity = 0;
    for (let f = 0; f < 180 && sim.airborne; f += 1) sim.step(1 / 60, 0, 0, false);
    if (sim.airborne) return null;
    for (let f = 0; f < 30; f += 1) sim.step(1 / 60, 0, 0, false);
    return sim;
  };
  /** A second's sprint each of eight ways from where she stands: frozen bearings, and the worst frame and backslide. */
  const walk = (world_: InstanceType<typeof CollisionWorld>, ground: GroundSampler, from: Readonly<Vector3>): { frozen: number; bearings: { bearing: number; largestFrame: number; against: number }[] } => {
    let frozen = 0;
    const bearings: { bearing: number; largestFrame: number; against: number }[] = [];
    for (let k = 0; k < 8; k += 1) {
      const a = (k * Math.PI) / 4;
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      const sim = new SimPlayer(world_, { ground, hopProbe: playerHopProbe(world_) });
      sim.position.copy(from);
      sim.previousPosition.copy(from);
      sim.groundHeight = from.y;
      sim.groundY = from.y;
      let largestFrame = 0;
      for (let f = 0; f < 60; f += 1) {
        const px = sim.position.x;
        const pz = sim.position.z;
        sim.step(1 / 60, dx, dz, true);
        largestFrame = Math.max(largestFrame, Math.hypot(sim.position.x - px, sim.position.z - pz));
      }
      const mx = sim.position.x - from.x;
      const mz = sim.position.z - from.z;
      if (Math.hypot(mx, mz) < FROZEN) frozen += 1;
      bearings.push({ bearing: k * 45, largestFrame, against: -(mx * dx + mz * dz) });
    }
    return { frozen, bearings };
  };

  let placings = 0;
  let drops = 0;
  let upOff = 0;
  let onTrain = 0;
  let wedged = 0;
  let trapped = 0;
  let thrown = 0;
  let walks = 0;
  let held = 0;
  const wedgedCases: VaultLandingCase[] = [];
  const trappedCases: VaultLandingCase[] = [];
  const thrownCases: VaultLandingCase[] = [];
  const spans = bridgeSpans(world);
  const at = new Vector3();
  try {
    for (const s of spans) {
      const ax = -s.uz;
      const az = s.ux;
      const middle = train.route.distanceNear(s.mx, s.mz);
      // Each stretch of the train under the bridge in turn: the engine's nose
      // a metre short of the near mouth to the last car's tail a metre past it.
      for (let distance = middle - s.half - 1; distance <= middle + length + s.half + 1 + 1e-9; distance += 2) {
        place(distance);
        placings += 1;
        const cars: { depthAt(x: number, z: number): number; topAt(x: number, z: number): number }[] = [];
        collision.forEachSolid((solid) => {
          if (solid.kind === 'train engine' || solid.kind === 'train carriage') cars.push(solid);
        });
        for (let u = -s.span + 0.2; u <= s.span - 0.2 + 1e-9; u += 0.3) {
          for (const f of [-0.5, 0, 0.5]) {
            const x = s.mx + s.ux * u + ax * f * s.half;
            const z = s.mz + s.uz * u + az * f * s.half;
            if (!bridgeList.some((bridge) => bridge.soffitYAt(x, z) !== null)) continue;
            // Only near a car: elsewhere the train changes nothing, and `bridgeCarry` has it.
            if (!cars.some((car) => car.depthAt(x, z) > -(R + 1))) continue;
            const ground = sample(x, z, -1e9);
            const cap = collision.ceilingOver(x, z, R, ground + 0.5) - KID_HEIGHT;
            for (const y of new Set([cap - 1e-3, Math.min(cap - 1e-3, ground + 1)])) {
              if (!Number.isFinite(y) || y <= ground + 0.05) continue;
              // Only from somewhere she could be: her middle over nothing
              // that reaches higher than her feet, and not in anything else.
              if (collision.highestTopAt(x, z, y + KID_HEIGHT) > y) continue;
              at.set(x, y, z);
              if (collision.deepestSolidOverlap(at, R, y - ground, undefined, KID_HEIGHT, y, true) > WEDGE_DEPTH) continue;
              const sim = land(collision, sample, x, y, z, ground);
              drops += 1;
              if (!sim) continue;
              const p = sim.position;
              const depth = wedgeDepth(collision, p, p.y);
              const one = (extra: Partial<VaultLandingCase> = {}): VaultLandingCase => ({ from: [x, y, z], train: distance, landed: [p.x, p.y, p.z], depth, ...extra });
              if (depth > WEDGE_DEPTH) {
                wedged += 1;
                if (wedgedCases.length < KEEP) wedgedCases.push(one());
              }
              if (p.y <= sample(p.x, p.z, -1e9) + 0.1) continue;
              upOff += 1;
              if (cars.some((car) => car.depthAt(p.x, p.z) > -R && Math.abs(car.topAt(p.x, p.z) - p.y) < 0.02)) onTrain += 1;
              const landed = p.clone();
              const { frozen, bearings } = walk(collision, sample, landed);
              walks += 8;
              held += frozen;
              if (frozen === 8) {
                trapped += 1;
                if (trappedCases.length < KEEP) trappedCases.push(one());
              }
              for (const b of bearings) {
                if (b.largestFrame <= STEP && b.against <= R) continue;
                thrown += 1;
                if (thrownCases.length < KEEP) thrownCases.push(one(b));
              }
            }
          }
        }
      }
    }
  } finally {
    place(keptDistance);
    train.speed = keptSpeed;
  }

  return {
    bridges: spans.length,
    placings,
    drops,
    upOff,
    onTrain,
    wedged,
    wedgedCases,
    trapped,
    trappedCases,
    thrown,
    thrownCases,
    walks,
    held,
    step: STEP,
    radius: R,
    control: measureControl(),
  };

  function measureControl(): TrainUnderVaultFacts['control'] {
    const flat: GroundSampler = () => 0;
    const judge = (lab: InstanceType<typeof CollisionWorld>, from: Vector3): { trapped: boolean; thrown: boolean } => {
      const { frozen, bearings } = walk(lab, flat, from);
      return { trapped: frozen === 8, thrown: bearings.some((b) => b.largestFrame > STEP || b.against > R) };
    };
    // A ring of eight posts taller than her hop, 2 cm clear of her body: she cannot leave it.
    const ring = new CollisionWorld();
    for (let k = 0; k < 8; k += 1) {
      const a = (k * Math.PI) / 4;
      ring.addBox(Math.sin(a) * (R + 0.32), Math.cos(a) * (R + 0.32), 0.3, 0.3, a, 0, 3, false, true);
    }
    // A wall a metre thick, faces at z = 1 and 2, her middle 0.1 m inside the
    // near one: walked into, it pushes her out through that face, 0.72 m
    // against the stick.
    const box = new CollisionWorld();
    box.addBox(0, 1.5, 4, 0.5, 0, 0, 3, false, true);
    const open = new CollisionWorld();
    const ringJudged = judge(ring, new Vector3(0, 0, 0));
    const boxJudged = judge(box, new Vector3(0, 0, 1.1));
    const openJudged = judge(open, new Vector3(0, 0, 0));
    return { ringTrapped: ringJudged.trapped, boxThrown: boxJudged.thrown, openTrapped: openJudged.trapped, openThrown: openJudged.thrown };
  }
}

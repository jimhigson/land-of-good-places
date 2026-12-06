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
/**
 * The freezes in the gap between a car and the fence (`slotTrapped`) at one
 * stop of the train: which bridge (its index in `bridgeSpans`), which stop of
 * the train under it (0 = the first, the engine's nose a metre short of the
 * near mouth; every 2 m after), the train's distance there, how many
 * landings froze, and one of them.
 */
export interface SlotStop {
  readonly span: number;
  readonly stop: number;
  readonly train: number;
  readonly landings: number;
  readonly example: VaultLandingCase;
}

export interface VaultLandingCase {
  /** Where she was dropped from, and the train's distance along its route. */
  readonly from: readonly [number, number, number];
  readonly train: number;
  /** Where she came down, and how deep in anything that left her. */
  readonly landed: readonly [number, number, number];
  readonly depth: number;
  /** For a walk: the bearing (degrees from +z towards +x), the largest frame, and the furthest against the stick, both while under the bridge. */
  readonly bearing?: number;
  readonly largestFrame?: number;
  readonly against?: number;
  /** For a landing with her head in something: the room over her body. */
  readonly headroom?: number;
}

export interface TrainUnderVaultFacts {
  readonly bridges: number;
  /** Train positions asked, and places under the vault near a car dropped onto. */
  readonly placings: number;
  readonly drops: number;
  /**
   * Of those, the drops aimed at the gap between a stopped train and a
   * bridge's plinth: her body just clear of the plinth all round it (`plinthGap`).
   */
  readonly gapDrops: number;
  /** Landings off the floor (more than 0.1 m up), and of those how many on a car of the train. */
  readonly upOff: number;
  readonly onTrain: number;
  /** Landings that left her more than `WEDGE_DEPTH` in something and that the wedge rescue's put-down could not move: stuck. */
  readonly wedged: number;
  /** Landings that left her wedged and that the rescue's put-down moves to somewhere clear: leavable, counted. */
  readonly rescued: number;
  readonly wedgedCases: readonly VaultLandingCase[];
  /** Landings off the floor frozen in all eight directions, but for `onACarTrapped` and `slotTrapped`. */
  readonly trapped: number;
  readonly trappedCases: readonly VaultLandingCase[];
  /**
   * Walks in which one frame under the bridge moved her further than a step
   * (`PLAYER_LONGEST_STEP`) and any way back against the stick — further than
   * she can move herself, the way she did not ask: a throw — and the largest
   * such frame.
   */
  readonly overStep: number;
  readonly overStepWorst: number;
  readonly overStepCases: readonly VaultLandingCase[];
  /**
   * Walks that, a frame at a time and never a frame over a step, nudged her
   * more than her radius back against the stick while under the bridge: the
   * squeeze and escort pushes in the gap beside a stopped train (#838, with
   * #837 and #832's slice 2). Counted, not held.
   */
  readonly nudged: number;
  readonly nudgedCases: readonly VaultLandingCase[];
  /**
   * Walks with a frame over a step only the way she was going — a push out
   * of an overlap carrying her on (`resolve`'s escort, within its carry
   * guard's step plus twice the overlap) — and the largest frame of any walk
   * under the bridge. Counted, not held: never against her.
   */
  readonly lurched: number;
  readonly lurchWorst: number;
  /** Landings that left her head in anything over her (headroom over her body under `KID_HEIGHT`). */
  readonly headInStone: number;
  readonly headInStoneCases: readonly VaultLandingCase[];
  /**
   * Landings frozen all eight ways in the gap between two cars, head clear —
   * stood on a car with her middle over it, or her body reaching two cars at
   * once: the coupling (#837), a shape the train has wherever it stops, not
   * the bridge's. Told apart from `trapped`, and counted.
   */
  readonly onACarTrapped: number;
  readonly onACarCases: readonly VaultLandingCase[];
  /**
   * Landings frozen all eight ways with her body reaching (or flush
   * against) a car and the railway fence at once and no stone of any bridge within `BRIDGE_REACH`
   * of her: the gap the fence leaves beside a stopped train, narrower than
   * she is (#849; #838 is its nudges), met all round the line, not the bridge's — dropped the
   * same way beside the engine at stops up to 63 m from seed 7's only
   * bridge, 7 of 53 froze her. Told apart from `trapped`, and recorded by
   * the bridge and the stop of the train they came at (`slotStops`): the
   * invariant exempts only #849's known ones, each no worse than measured.
   */
  readonly slotTrapped: number;
  readonly slotStops: readonly SlotStop[];
  /** The largest frame of any walk once out of a mouth, in the park: said, not held to a step. */
  readonly beyondWorst: number;
  /** Of the walks off the floor (eight from each distinct place she came down, per placing of the train), how many held her where she stood: walls, not traps. */
  readonly walks: number;
  readonly held: number;
  /** `PLAYER_LONGEST_STEP`, `PLAYER_RADIUS` and `KID_HEIGHT`, the thresholds. */
  readonly step: number;
  readonly radius: number;
  readonly height: number;
  /**
   * The instrument's own control, in a world of its own: a ring she cannot
   * leave reads as a trap, a push out of a wall against her stick as a nudge,
   * a sprint at a tenth of a second a frame as a frame over a step (the frame
   * measure both clauses read), and open floor at 60 fps as none of them.
   */
  readonly control: {
    readonly ringTrapped: boolean;
    readonly boxNudged: boolean;
    readonly longFrameSeen: boolean;
    readonly openTrapped: boolean;
    readonly openNudged: boolean;
    readonly openOverStep: boolean;
  };
}

/** How many of each failing case to keep for the message. */
const KEEP = 4;
/** Moved less than this in a second's sprint: held where she stood. */
const FROZEN = 0.05;
/** How far apart the drops into the gap beside a plinth are, round it, metres. */
const PLINTH_RING = 0.2;
/**
 * How far inside her edge her headroom is read, metres. A solid her side
 * rests flush against is beside her, not over her: `resolve` leaves her
 * against a face to a nanometre (9e-10 m beside seed 10's arch), and read
 * at her full radius the underside of a vault's flank at her shoulder counts
 * as her head in it. All 150 such landings, on 8 seeds, came out clear read
 * a millimetre in; the same millimetre `KID_HEIGHT` is given.
 */
const FLUSH = 1e-3;
/** A trap with any bridge stone this near her body (metres beyond her radius) is the bridge's, whatever else holds her. */
const BRIDGE_REACH = 0.1;

export async function measureTrainUnderVault(world: World, sample: GroundSampler): Promise<TrainUnderVaultFacts> {
  const { CollisionWorld } = await import('../../src/world/Collision.ts');
  const { WEDGE_DEPTH, wedgeDepth } = await import('../../src/world/standing.ts');
  const { KID_HEIGHT } = await import('../../src/art/models/kidHeight.ts');
  const { PLAYER_LONGEST_STEP, PLAYER_RADIUS } = await import('../../src/core/constants.ts');
  const { SimPlayer, playerHopProbe } = await import('../../scripts/playerSim.mts');
  const { putDownSpot } = await import('../../src/world/dismount.ts');
  const { PLAYER_PUT_DOWN } = await import('../../src/entities/Player.ts');
  const collision = world.collision;
  const R = PLAYER_RADIUS;
  const STEP = PLAYER_LONGEST_STEP;
  const bridgeList = world.train.bridges;
  // `ParkTrain` keeps where it stands to itself; a test stands it still.
  const train = world.train as unknown as {
    distance: number;
    speed: number;
    carOffsets: number[];
    placeCars(): void;
    route: { distanceNear(x: number, z: number): number };
    /** Each car's solid pieces, car by car: which car a piece belongs to. */
    bodies: readonly { readonly boxes: readonly { readonly cx: number; readonly cz: number }[] }[];
  };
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
  /**
   * A second's sprint each of eight ways from where she stands: the bearings
   * that held her, and per bearing the largest frame, the largest frame that
   * took her any way back against the stick, and the furthest she was pushed
   * back against the stick over the second — all only while the frame began `under`
   * the bridge: out of a mouth she is in the park, whose own (counted, as
   * `bridgeCarry` counts its marches out).
   */
  const walk = (world_: InstanceType<typeof CollisionWorld>, ground: GroundSampler, from: Readonly<Vector3>, standing: { readonly groundHeight: number; readonly groundY: number }, under: (x: number, z: number) => boolean, dt = 1 / 60): { frozen: number; bearings: { bearing: number; largestFrame: number; largestBackFrame: number; against: number; beyondFrame: number }[] } => {
    let frozen = 0;
    const bearings: { bearing: number; largestFrame: number; largestBackFrame: number; against: number; beyondFrame: number }[] = [];
    for (let k = 0; k < 8; k += 1) {
      const a = (k * Math.PI) / 4;
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      const sim = new SimPlayer(world_, { ground, hopProbe: playerHopProbe(world_) });
      sim.position.copy(from);
      sim.previousPosition.copy(from);
      // Her feet where the landing left them, not where she is drawn: the
      // drawn height eases towards them, and a walk begun with the drawn
      // height as her floor begins her standing on air.
      sim.groundHeight = standing.groundHeight;
      sim.groundY = standing.groundY;
      let largestFrame = 0;
      let largestBackFrame = 0;
      let beyondFrame = 0;
      let against = 0;
      for (let f = 0; f < Math.round(1 / dt); f += 1) {
        const px = sim.position.x;
        const pz = sim.position.z;
        const inside = under(px, pz);
        sim.step(dt, dx, dz, true);
        const frame = Math.hypot(sim.position.x - px, sim.position.z - pz);
        if (!inside) {
          beyondFrame = Math.max(beyondFrame, frame);
          continue;
        }
        largestFrame = Math.max(largestFrame, frame);
        if ((sim.position.x - px) * dx + (sim.position.z - pz) * dz < 0) largestBackFrame = Math.max(largestBackFrame, frame);
        against = Math.max(against, -((sim.position.x - from.x) * dx + (sim.position.z - from.z) * dz));
      }
      if (Math.hypot(sim.position.x - from.x, sim.position.z - from.z) < FROZEN) frozen += 1;
      bearings.push({ bearing: k * 45, largestFrame, largestBackFrame, against, beyondFrame });
    }
    return { frozen, bearings };
  };

  let placings = 0;
  let drops = 0;
  let gapDrops = 0;
  let upOff = 0;
  let onTrain = 0;
  let wedged = 0;
  let trapped = 0;
  let overStep = 0;
  let overStepWorst = 0;
  let nudged = 0;
  let lurched = 0;
  let lurchWorst = 0;
  let walks = 0;
  let held = 0;
  let headInStone = 0;
  let rescued = 0;
  let onACarTrapped = 0;
  let slotTrapped = 0;
  const slotStops = new Map<string, { span: number; stop: number; train: number; landings: number; example: VaultLandingCase }>();
  let beyondWorst = 0;
  const headInStoneCases: VaultLandingCase[] = [];
  const onACarCases: VaultLandingCase[] = [];
  const wedgedCases: VaultLandingCase[] = [];
  const trappedCases: VaultLandingCase[] = [];
  const overStepCases: VaultLandingCase[] = [];
  const nudgedCases: VaultLandingCase[] = [];
  const spans = bridgeSpans(world);
  const plinths: { readonly centreX: number; readonly centreZ: number; readonly reach: number; depthAt(x: number, z: number): number }[] = [];
  // Every stone of every bridge, and the fence beside the line, for telling
  // a trap in the gap beside the train (#838) from one the bridge makes.
  const bridgeStone: typeof plinths = [];
  const fence: typeof plinths = [];
  collision.forEachSolid((solid) => {
    if (solid.kind === 'bridge plinth') plinths.push(solid);
    if (solid.kind.startsWith('bridge ')) bridgeStone.push(solid);
    if (solid.kind === 'railway fence') fence.push(solid);
  });
  const underABridge = (x: number, z: number): boolean => bridgeList.some((bridge) => bridge.soffitYAt(x, z) !== null);
  const at = new Vector3();
  try {
    for (const [spanIndex, s] of spans.entries()) {
      const ax = -s.uz;
      const az = s.ux;
      const middle = train.route.distanceNear(s.mx, s.mz);
      // Where she stands beside a plinth, her body just clear of it all round:
      // between its front and a stopped train is a gap the fence leaves only a
      // few centimetres wider than she is, and a front stood proud of the fence
      // closed it under her (seed 10, frozen all eight ways). The grid below
      // is too coarse to be sure of landing there, so the gap is asked for by
      // name. One point a cell of `PLINTH_RING`, round every plinth near this
      // bridge; the filters below keep only those beside a car, where she
      // could be standing.
      const plinthGap: [number, number][] = [];
      for (const p of plinths) {
        if (Math.hypot(p.centreX - s.mx, p.centreZ - s.mz) > s.span + p.reach + R) continue;
        const cells = new Set<string>();
        const out = p.reach + R + 0.2;
        for (let gx = -out; gx <= out; gx += 0.05) {
          for (let gz = -out; gz <= out; gz += 0.05) {
            const x = p.centreX + gx;
            const z = p.centreZ + gz;
            const d = p.depthAt(x, z);
            if (d > -R - 0.005 || d < -R - 0.03) continue;
            const cell = `${Math.round(x / PLINTH_RING)},${Math.round(z / PLINTH_RING)}`;
            if (cells.has(cell)) continue;
            cells.add(cell);
            plinthGap.push([x, z]);
          }
        }
      }
      // Each stretch of the train under the bridge in turn: the engine's nose
      // a metre short of the near mouth to the last car's tail a metre past it.
      let stop = -1;
      for (let distance = middle - s.half - 1; distance <= middle + length + s.half + 1 + 1e-9; distance += 2) {
        place(distance);
        placings += 1;
        stop += 1;
        const walkedFrom = new Set<string>();
        // Every car piece, and which car it is (by where `placeCars` put it).
        const carOf = new Map<string, number>();
        train.bodies.forEach((body, i) => {
          for (const box of body.boxes) carOf.set(`${box.cx},${box.cz}`, i);
        });
        const cars: { depthAt(x: number, z: number): number; topAt(x: number, z: number): number; car: number }[] = [];
        collision.forEachSolid((solid) => {
          if (solid.kind === 'train engine' || solid.kind === 'train carriage') cars.push({ depthAt: (x, z) => solid.depthAt(x, z), topAt: (x, z) => solid.topAt(x, z), car: carOf.get(`${solid.centreX},${solid.centreZ}`) ?? -1 });
        });
        const asked: [number, number, boolean][] = [];
        for (let u = -s.span + 0.2; u <= s.span - 0.2 + 1e-9; u += 0.3) {
          for (const f of [-0.5, 0, 0.5]) asked.push([s.mx + s.ux * u + ax * f * s.half, s.mz + s.uz * u + az * f * s.half, false]);
        }
        for (const [x, z] of plinthGap) asked.push([x, z, true]);
        for (const [x, z, gap] of asked) {
          // The gap beside a plinth whether or not the vault is over it: a
          // stopped train holds her there with or without an arch overhead.
          if (!gap && !underABridge(x, z)) continue;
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
            if (gap) gapDrops += 1;
            if (!sim) continue;
            const p = sim.position;
            const depth = wedgeDepth(collision, p, p.y);
            const one = (extra: Partial<VaultLandingCase> = {}): VaultLandingCase => ({ from: [x, y, z], train: distance, landed: [p.x, p.y, p.z], depth, ...extra });
            // Wedged, the game's rescue puts her down (`Player`'s wedge
            // rescue, through `putDownSpot`) where her body is clear and she
            // can walk out: leavable. QA's trap was the rescue finding
            // nowhere and leaving her where she was.
            if (depth > WEDGE_DEPTH) {
              const put = putDownSpot(collision, sample, { x: p.x, y: p.y, z: p.z }, PLAYER_PUT_DOWN);
              if (put.found && put.moved > 1e-3) rescued += 1;
              else {
                wedged += 1;
                if (wedgedCases.length < KEEP) wedgedCases.push(one());
              }
            }
            // Her head in anything over her: what QA found, 7 mm into the vault.
            // Read `FLUSH` inside her edge: a face she rests against is beside her.
            const headroom = collision.ceilingOver(p.x, p.z, R - FLUSH, p.y) - p.y;
            if (headroom < KID_HEIGHT - 1e-3) {
              headInStone += 1;
              if (headInStoneCases.length < KEEP) headInStoneCases.push(one({ headroom }));
            }
            if (p.y <= sample(p.x, p.z, -1e9) + 0.1) continue;
            upOff += 1;
            if (cars.some((car) => car.depthAt(p.x, p.z) > -R && Math.abs(car.topAt(p.x, p.z) - p.y) < 0.02)) onTrain += 1;
            // In the gap between two cars, head clear — stood on a car with
            // her middle over it, or her body reaching two cars at once: a
            // trap there is the train's own shape (the coupling, #837), met
            // wherever it stops — told apart, and counted.
            const touching = new Set(cars.filter((car) => car.depthAt(p.x, p.z) > -R).map((car) => car.car));
            const onACar =
              headroom >= KID_HEIGHT - 1e-3 &&
              (touching.size >= 2 || cars.some((car) => car.depthAt(p.x, p.z) > 0 && Math.abs(car.topAt(p.x, p.z) - p.y) < 0.02));
            // Many drops come down on the same spot: walk from each once.
            const key = `${Math.round(p.x * 20)},${Math.round(p.y * 20)},${Math.round(p.z * 20)}`;
            if (walkedFrom.has(key)) continue;
            walkedFrom.add(key);
            const landed = p.clone();
            const { frozen, bearings } = walk(collision, sample, landed, sim, underABridge);
            walks += 8;
            held += frozen;
            // Held between a car and the fence (touching either counts: seed
            // 0's carriage rests flush) with no bridge stone near: the gap the
            // fence leaves beside a stopped train (#849), all round the line.
            // Any stone of the bridge near her and it is the bridge's.
            const inTheSlot =
              cars.some((car) => car.depthAt(p.x, p.z) > -R - FLUSH) &&
              fence.some((f) => f.depthAt(p.x, p.z) > -R - FLUSH) &&
              !bridgeStone.some((b) => b.depthAt(p.x, p.z) > -R - BRIDGE_REACH);
            if (frozen === 8 && onACar) {
              onACarTrapped += 1;
              if (onACarCases.length < KEEP) onACarCases.push(one());
            } else if (frozen === 8 && inTheSlot) {
              slotTrapped += 1;
              const at = slotStops.get(`${spanIndex}:${stop}`);
              if (at) at.landings += 1;
              else slotStops.set(`${spanIndex}:${stop}`, { span: spanIndex, stop, train: distance, landings: 1, example: one() });
            } else if (frozen === 8) {
              trapped += 1;
              if (trappedCases.length < KEEP) trappedCases.push(one());
            }
            for (const b of bearings) {
              beyondWorst = Math.max(beyondWorst, b.beyondFrame);
              lurchWorst = Math.max(lurchWorst, b.largestFrame);
              if (b.largestBackFrame > STEP) {
                overStep += 1;
                overStepWorst = Math.max(overStepWorst, b.largestBackFrame);
                if (overStepCases.length < KEEP) overStepCases.push(one(b));
              } else if (b.largestFrame > STEP) {
                lurched += 1;
              } else if (b.against > R) {
                nudged += 1;
                if (nudgedCases.length < KEEP) nudgedCases.push(one(b));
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
    gapDrops,
    upOff,
    onTrain,
    wedged,
    wedgedCases,
    trapped,
    trappedCases,
    overStep,
    overStepWorst,
    overStepCases,
    nudged,
    nudgedCases,
    lurched,
    lurchWorst,
    walks,
    held,
    headInStone,
    headInStoneCases,
    rescued,
    onACarTrapped,
    onACarCases,
    slotTrapped,
    slotStops: [...slotStops.values()],
    beyondWorst,
    step: STEP,
    radius: R,
    height: KID_HEIGHT,
    control: measureControl(),
  };

  function measureControl(): TrainUnderVaultFacts['control'] {
    const flat: GroundSampler = () => 0;
    const judge = (lab: InstanceType<typeof CollisionWorld>, from: Vector3, dt = 1 / 60): { trapped: boolean; nudged: boolean; overStep: boolean } => {
      const { frozen, bearings } = walk(lab, flat, from, { groundHeight: from.y, groundY: from.y }, () => true, dt);
      return { trapped: frozen === 8, nudged: bearings.some((b) => b.against > R), overStep: bearings.some((b) => b.largestFrame > STEP) };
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
    // A sprint over open floor at a tenth of a second a frame covers 1.1 m a
    // frame, over a step: the frame measure must see it.
    const longFrames = judge(open, new Vector3(0, 0, 0), 0.1);
    return {
      ringTrapped: ringJudged.trapped,
      boxNudged: boxJudged.nudged,
      longFrameSeen: longFrames.overStep,
      openTrapped: openJudged.trapped,
      openNudged: openJudged.nudged,
      openOverStep: openJudged.overStep,
    };
  }
}

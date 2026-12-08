/**
 * **Wherever she comes down on a standing car of the train, she can walk
 * about on it, and nothing puts her off it against her stick** — the facts
 * behind `everyStandingCarIsWalkedAbout` (#832; #826's QA; #837).
 *
 * #826's QA, seed 6, at Bluebell Halt: she stepped down into the rear of
 * carriage 1's tub, pressed back towards the engine, and was put out about
 * 1.6 m sideways over the far side and 1.8 m down to the ground. The cars lean
 * with the sleepers and the planet (26° there), and their pieces were plumb
 * boxes with level tops, so the drawn tub and the solid she walked on parted
 * by a third of a metre at the rim and shoved her 0.39 m a frame. And #837: a
 * hop into the gap between two cars of a stopped train came down on the
 * coupling and froze her in all eight directions.
 *
 * So this stops the train at every station in turn, as it stands there, and
 * over a grid on every car's drawn top — the gaps to the next car included —
 * drops her the game's own way (the real `Player`, on her own body, the
 * physics stepped after every frame as `Game.tick` steps it — #891; there is
 * no copy of her to drift) from a hop over the car, lets her land, and from
 * every distinct place she came down on the train walks her for a while in
 * each of eight directions. Every landing must leave her in nothing — no solid
 * more than a skin into her body — and every walk:
 *
 * - **No trap:** she moves in at least one of the eight directions.
 * - **No putting out:** she never comes down off the car over a side her stick
 *   was not pointing to, further sideways than her radius — the QA case.
 * - **No throw:** she is never carried back against her stick further than
 *   her radius, nor in any one frame further than her own stride (a frame of
 *   walking: she went the other way faster than she can walk — QA's case
 *   began as exactly that, 0.39 m a frame back and forth at the rear of the
 *   tub, before it put her out), and no frame carries her further than a
 *   step (`PLAYER_LONGEST_STEP`).
 *
 * The largest single frame of any walk is said on every run, and how many
 * walks had a frame over twice her own stride (a shove she would see).
 *
 * **Reported, not yet held.** On today's train every seed reads faults (seed
 * 6: 115 traps, 41 put out, 177 thrown on main at b4b8b4be). #820's perch fix
 * and carry guard take the traps to a handful; most of the rest comes of her
 * falling straight down the world's y beside cars that lean with the planet,
 * and it waits on falls that follow the planet's local up (#621). The
 * invariant says its counts on every run, and becomes a failure then.
 *
 * **Wedged**, on the physics (#891): a landing that left a solid more than a
 * skin into her body, which the game's own put-down (`world/dismount.ts`'s
 * `putDown`, her body's size) could not then move her clear of. The character
 * controller is built never to leave her inside anything, so this asks
 * whether it ever did and whether the put-down would have got her out.
 *
 * Imported dynamically by `parkFacts.ts` after the seed's world is built, and
 * so free to import what it likes. Her body is taken out of the park's world
 * when it is done, so nothing measured after it meets her.
 */
import { Matrix4, Vector3, type Object3D } from 'three';
import type { World } from '../../src/world/World.ts';
import type { GroundSampler } from '../../src/entities/Player.ts';

/** One landing or walk that broke a clause. */
export interface StandingCarCase {
  /** The station the train stood at, and which car (0 the engine). */
  readonly station: string;
  readonly car: number;
  /** Where she was dropped from, and where she came down. */
  readonly from: readonly [number, number, number];
  readonly landed: readonly [number, number, number];
  /** For a walk: the bearing in the car's own frame (degrees from its +z, towards the engine, round to its +x), where it ended, and its measures. */
  readonly bearing?: number;
  readonly ended?: readonly [number, number, number];
  readonly largestFrame?: number;
  readonly against?: number;
  readonly backFrame?: number;
  readonly sideways?: number;
  /** For a wedged landing, how deep the solid came into her body, metres. */
  readonly depth?: number;
}

export interface StandingCarFacts {
  /** Stations the train was stood at, cars per stand, and the steepest any car leant there, degrees. */
  readonly stops: number;
  readonly cars: number;
  readonly steepestLean: number;
  /** Drops asked, landings up on the train, distinct places walked from, and walks. */
  readonly drops: number;
  readonly onTrain: number;
  readonly places: number;
  readonly walks: number;
  /** Landings that left a solid more than a skin into her body and that the put-down could not move her clear of. */
  readonly wedged: number;
  readonly wedgedCases: readonly StandingCarCase[];
  /** Places she was frozen at in all eight directions. */
  readonly trapped: number;
  readonly trappedCases: readonly StandingCarCase[];
  /** Walks that put her down off the car over a side she was not pushing to. */
  readonly putOut: number;
  readonly putOutCases: readonly StandingCarCase[];
  /** Walks that threw her: back against her stick further than her radius over the walk, or further than her own stride in one frame (the QA case's cycle: 0.39 m a frame back and forth at a carriage's rear), or any frame further than a step. */
  readonly thrown: number;
  readonly thrownCases: readonly StandingCarCase[];
  /** The largest single frame of any walk, her stride for a frame, and walks with a frame over twice it. */
  readonly largestFrame: number;
  readonly stride: number;
  readonly shoved: number;
  readonly step: number;
  readonly radius: number;
  /** Each fault counted by car (0 the engine), over every station: where to look. */
  readonly byCar: readonly { readonly places: number; readonly trapped: number; readonly putOut: number; readonly thrown: number; readonly shoved: number }[];
  /** The instrument's own control, in a world of its own: a ring she cannot leave is a trap, open floor is not, and a shove sideways off a deck against her stick is seen. */
  readonly control: { readonly ringTrapped: boolean; readonly openTrapped: boolean; readonly openPutOut: boolean; readonly shovePutOut: boolean };
}

/** How many of each failing case to keep for the message. */
const KEEP = 4;
/** Moved less than this in a walk: held where she stood. */
const FROZEN = 0.05;
/** The grid over a car's top, metres. */
const GRID = 0.25;
/**
 * How long each walk is, seconds, and the frame: a 30 fps frame, as
 * `check:exits` walks her. Her real body costs about 0.28 ms a frame on the
 * park's world (Rapier's character controller, 8 Dec 2026), so at 60 fps this
 * file took 83 s a seed on its own; at 30 it is about half that.
 */
const WALK = 0.75;
const DT = 1 / 30;
/** How far over a car's highest top she is dropped from: a hop onto it. */
const DROP_OVER = 0.25;
/** Come down this far below where she landed, in the car's own frame: off the car. */
const CAME_DOWN = 0.3;
/** A stick pointing to a side by less than this (11°) did not send her that way. */
const SQUARE = 0.2;
/** The longest a drop may take to come down, and how long she is let settle after, seconds. */
const FALL = 3;
const SETTLE = 0.25;

type Train = {
  distance: number;
  speed: number;
  stopOffset: number;
  placeCars(): void;
  route: { wrap(d: number): number };
  stations: readonly { name: string; distance: number }[];
  bodies: readonly {
    car: { root: Object3D };
    pieces: readonly { x: number; z: number; halfX: number; halfZ: number; top: number }[];
  }[];
};

export async function measureStandingCars(world: World, sample: GroundSampler): Promise<StandingCarFacts> {
  const { CollisionWorld } = await import('../../src/world/Collision.ts');
  const { PLAYER_LONGEST_STEP, PLAYER_MAX_SPEED, PLAYER_RADIUS } = await import('../../src/core/constants.ts');
  const { RealPlayer } = await import('../../scripts/realPlayer.mts');
  const { putDown } = await import('../../src/world/dismount.ts');
  const { PLAYER_PUT_DOWN } = await import('../../src/entities/Player.ts');
  const { SKIN } = await import('../../src/physics/Physics.ts');
  const { upFor } = await import('../../src/world/up.ts');
  type Her = InstanceType<typeof RealPlayer>;
  type Collision = InstanceType<typeof CollisionWorld>;
  type Physics = Collision['physics'];
  const R = PLAYER_RADIUS;
  const STEP = PLAYER_LONGEST_STEP;
  const stride = PLAYER_MAX_SPEED * DT;
  const HER = { radius: PLAYER_PUT_DOWN.radius, height: PLAYER_PUT_DOWN.height };
  // `ParkTrain` keeps where it stands to itself; a test stands it still.
  const train = world.train as unknown as Train;
  const keptDistance = train.distance;
  const keptSpeed = train.speed;
  const physics = world.physics;
  const place = (distance: number): void => {
    train.distance = distance;
    train.speed = 0;
    train.placeCars();
    // The cars' solids are posed from their drawings at a step, as every frame of the game poses them.
    physics.step(0);
  };

  /**
   * **How far a solid comes into her body** with her feet at `p`, metres: 0
   * when she is clear by `Physics.standsClear`'s own test, else the least her
   * body must be thinned (on the same middle) before it is. `standsClear` asks
   * with up to a skin's extra round whatever it is given, so the answer is
   * good to about a skin.
   */
  const depthIn = (into: Physics, her: Her, p: Readonly<Vector3>): number => {
    const asking = { exclude: her.insides.body.collider };
    if (into.standsClear(HER, p.x, p.y, p.z, asking)) return 0;
    const up = upFor(p.x, p.y, p.z, new Vector3());
    const thinned = (d: number): boolean =>
      into.standsClear({ radius: HER.radius - d, height: HER.height - 2 * d }, p.x + up.x * d, p.y + up.y * d, p.z + up.z * d, asking);
    let lo = 0;
    let hi: number = HER.radius;
    if (!thinned(hi - 1e-3)) return hi;
    for (let i = 0; i < 12; i += 1) {
      const mid = (lo + hi) / 2;
      if (thinned(mid)) hi = mid;
      else lo = mid;
    }
    return hi;
  };

  /** Stands her at `(x, y, z)` from nowhere: no fall carried in, no walk. */
  const standAt = (her: Her, x: number, y: number, z: number): void => {
    her.player.position.set(x, y, z);
    her.player.previousPosition.copy(her.player.position);
    her.player.launch(0);
  };

  /** Drops her from `(x, y, z)` and lets her come down and settle; `false` if she never came down. */
  const land = (her: Her, x: number, y: number, z: number): boolean => {
    standAt(her, x, y, z);
    let down = false;
    for (let f = 0; f < Math.round(FALL / DT); f += 1) {
      her.step(DT, 0, 0, false);
      if (f > 0 && her.insides.body.grounded) {
        down = true;
        break;
      }
    }
    if (!down) return false;
    for (let f = 0; f < Math.round(SETTLE / DT); f += 1) her.step(DT, 0, 0, false);
    return true;
  };

  interface Walk {
    readonly bearing: number;
    readonly ended: Vector3;
    readonly largestFrame: number;
    readonly against: number;
    /** The most one frame carried her back against her stick. */
    readonly backFrame: number;
    /** Sideways off the car over a side not pushed to, metres; 0 if she stayed up or went the way she pushed. */
    readonly sideways: number;
  }
  /**
   * Walks from `from` in each of eight directions **of the car's own frame**:
   * along it both ways, across it both ways, and the four diagonals, so
   * "pressed along the car" is asked exactly, as QA pressed it. `frame` is the
   * car's drawing; a flat frame for the control.
   *
   * She is put out when she ends down off the car — more than
   * {@link CAME_DOWN} lower **in the car's own frame** (the car leans with
   * the planet, up to 26°, so a world height is not "down" across it) — and
   * further across it than her radius, over a side her stick did not point to:
   * the far side, or either side when she pushed along it. Pushed across or on
   * a diagonal and leaving by that side is where she was going.
   */
  const walk = (her: Her, from: Readonly<Vector3>, frame: Readonly<Matrix4>): { frozen: number; walks: Walk[] } => {
    const e = frame.elements;
    const acrossLength = Math.hypot(e[0] as number, e[2] as number);
    const acrossX = (e[0] as number) / acrossLength;
    const acrossZ = (e[2] as number) / acrossLength;
    const alongLength = Math.hypot(e[8] as number, e[10] as number);
    const alongX = (e[8] as number) / alongLength;
    const alongZ = (e[10] as number) / alongLength;
    const toCar = frame.clone().invert();
    const carY = (p: Readonly<Vector3>): number => p.clone().applyMatrix4(toCar).y;
    const fromY = carY(from);
    let frozen = 0;
    const walks: Walk[] = [];
    for (let k = 0; k < 8; k += 1) {
      const a = (k * Math.PI) / 4;
      const sx = Math.sin(a) * acrossX + Math.cos(a) * alongX;
      const sz = Math.sin(a) * acrossZ + Math.cos(a) * alongZ;
      const stick = Math.hypot(sx, sz);
      const dx = sx / stick;
      const dz = sz / stick;
      standAt(her, from.x, from.y, from.z);
      const p = her.position;
      let largestFrame = 0;
      let against = 0;
      let backFrame = 0;
      for (let f = 0; f < Math.round(WALK / DT); f += 1) {
        const px = p.x;
        const pz = p.z;
        her.step(DT, dx, dz, false);
        largestFrame = Math.max(largestFrame, Math.hypot(p.x - px, p.z - pz));
        backFrame = Math.max(backFrame, -((p.x - px) * dx + (p.z - pz) * dz));
        against = Math.max(against, -((p.x - from.x) * dx + (p.z - from.z) * dz));
        // Off the car and down on whatever is under it: the walk has said
        // what the train did with her, and the rest of it is a walk on the
        // ground beside the train. Stopped here — her body is the costly
        // part of this file (see `DT`).
        if (carY(p) < fromY - CAME_DOWN && her.insides.body.grounded) break;
      }
      if (Math.hypot(p.x - from.x, p.z - from.z) < FROZEN) frozen += 1;
      const side = (p.x - from.x) * acrossX + (p.z - from.z) * acrossZ;
      // How much her stick pointed to the side she left by: a diagonal is
      // 0.71, along the car 0, the far side negative.
      const toward = Math.sign(side) * (dx * acrossX + dz * acrossZ);
      const cameDown = carY(p) < fromY - CAME_DOWN;
      const sideways = cameDown && toward < SQUARE ? Math.abs(side) : 0;
      walks.push({ bearing: k * 45, ended: p.clone(), largestFrame, against, backFrame, sideways });
    }
    return { frozen, walks };
  };

  let stops = 0;
  let steepestLean = 0;
  let drops = 0;
  let onTrain = 0;
  let places = 0;
  let walks = 0;
  let wedged = 0;
  let trapped = 0;
  let putOut = 0;
  let thrown = 0;
  let largestFrame = 0;
  let shoved = 0;
  const wedgedCases: StandingCarCase[] = [];
  const trappedCases: StandingCarCase[] = [];
  const putOutCases: StandingCarCase[] = [];
  const thrownCases: StandingCarCase[] = [];
  const byCar = train.bodies.map(() => ({ places: 0, trapped: 0, putOut: 0, thrown: 0, shoved: 0 }));
  const local = new Vector3();
  const v3 = (p: Readonly<Vector3>): readonly [number, number, number] => [p.x, p.y, p.z];
  // Her, in the park's own world, built once and stood wherever she is asked about.
  const first = train.bodies[0]?.car.root.getWorldPosition(new Vector3()) ?? new Vector3();
  const her = new RealPlayer(world.collision, first.x, first.z);
  try {
    for (const station of train.stations) {
      place(train.route.wrap(station.distance + train.stopOffset));
      stops += 1;
      const walkedFrom = new Set<string>();
      for (const [c, body] of train.bodies.entries()) {
        const root = body.car.root;
        root.updateMatrixWorld();
        const e = root.matrixWorld.elements;
        const upLength = Math.hypot(e[4] as number, e[5] as number, e[6] as number);
        steepestLean = Math.max(steepestLean, (Math.acos(Math.min(1, (e[5] as number) / upLength)) * 180) / Math.PI);
        const halfX = Math.max(...body.pieces.map((piece) => Math.abs(piece.x) + piece.halfX));
        const halfZ = Math.max(...body.pieces.map((piece) => Math.abs(piece.z) + piece.halfZ));
        const top = Math.max(...body.pieces.map((piece) => piece.top));
        // Over the car's drawn top, and on along it into the gaps either end.
        const reachZ = halfZ + 0.25;
        for (let lx = -halfX; lx <= halfX + 1e-9; lx += GRID) {
          for (let lz = -reachZ; lz <= reachZ + 1e-9; lz += GRID) {
            root.localToWorld(local.set(lx, top, lz));
            const x = local.x;
            const z = local.z;
            const y = local.y + DROP_OVER;
            // Only from somewhere she could be: her body clear there already.
            if (!physics.standsClear(HER, x, y, z, { exclude: her.insides.body.collider })) continue;
            drops += 1;
            if (!land(her, x, y, z)) continue;
            const p = her.position.clone();
            const one = (extra: Partial<StandingCarCase> = {}): StandingCarCase => ({ station: station.name, car: c, from: [x, y, z], landed: v3(p), ...extra });
            const depth = depthIn(physics, her, p);
            if (depth > SKIN) {
              const put = putDown(physics, { x: p.x, y: p.y, z: p.z }, PLAYER_PUT_DOWN, { exclude: her.insides.body.collider });
              if (!(put.found && put.moved > 1e-3)) {
                wedged += 1;
                if (wedgedCases.length < KEEP) wedgedCases.push(one({ depth }));
              }
              continue;
            }
            // Down on the ground beside or between the cars: the park's, not the train's.
            if (p.y <= sample(p.x, p.z, -1e9) + 0.1) continue;
            onTrain += 1;
            const key = `${Math.round(p.x * 20)},${Math.round(p.y * 20)},${Math.round(p.z * 20)}`;
            if (walkedFrom.has(key)) continue;
            walkedFrom.add(key);
            places += 1;
            byCar[c]!.places += 1;
            const asked = walk(her, p, root.matrixWorld);
            walks += asked.walks.length;
            if (asked.frozen === 8) {
              trapped += 1;
              byCar[c]!.trapped += 1;
              if (trappedCases.length < KEEP) trappedCases.push(one());
            }
            for (const w of asked.walks) {
              largestFrame = Math.max(largestFrame, w.largestFrame);
              if (w.largestFrame > 2 * stride) {
                shoved += 1;
                byCar[c]!.shoved += 1;
              }
              const measures = { bearing: w.bearing, ended: v3(w.ended), largestFrame: w.largestFrame, against: w.against, backFrame: w.backFrame, sideways: w.sideways };
              if (w.sideways > R) {
                putOut += 1;
                byCar[c]!.putOut += 1;
                if (putOutCases.length < KEEP) putOutCases.push(one(measures));
              }
              if (w.against > R || w.largestFrame > STEP || w.backFrame > stride) {
                thrown += 1;
                byCar[c]!.thrown += 1;
                if (thrownCases.length < KEEP) thrownCases.push(one(measures));
              }
            }
          }
        }
      }
    }
  } finally {
    // Her body out of the park's world: nothing measured after this meets her.
    her.insides.body.dispose();
    her.player.dispose();
    train.speed = keptSpeed;
    train.distance = keptDistance;
    train.placeCars();
    physics.step(0);
  }

  /**
   * The instrument's control, in a world of its own: a ring of walls she
   * cannot leave is a trap; open floor is neither a trap nor a putting-out;
   * and a deck she stands on whose side a post shoves her off, square to her
   * stick, is seen as put out. Each world is a floor (triangles, as the game's
   * floors are) and the physics' own solids, and her real body in it.
   */
  const control = ((): StandingCarFacts['control'] => {
    const level = new Matrix4();
    const bench = (build: (into: Physics) => void): { her: Her; done: () => void } => {
      const collision = new CollisionWorld();
      const into = collision.physics;
      const h = 30;
      into.addStatic(into.R.ColliderDesc.trimesh(new Float32Array([-h, 0, -h, h, 0, -h, -h, 0, h, h, 0, h]), new Uint32Array([0, 2, 1, 1, 2, 3])), 'floor');
      build(into);
      into.stepWorld();
      const at = new RealPlayer(collision, 0, 0);
      return {
        her: at,
        done: () => {
          at.player.dispose();
          into.dispose();
        },
      };
    };
    // A ring of 16 wall panels a hand's width round her, 3 m tall.
    const ring = bench((into) => {
      const r = R + 0.05;
      const half = r * Math.tan(Math.PI / 16) + 0.03;
      for (let k = 0; k < 16; k += 1) {
        const a = (k * Math.PI) / 8;
        into.addStatic(
          into.R.ColliderDesc.cuboid(0.025, 1.5, half)
            .setTranslation(Math.cos(a) * (r + 0.025), 1.5, Math.sin(a) * (r + 0.025))
            .setRotation({ x: 0, y: Math.sin(-a / 2), z: 0, w: Math.cos(-a / 2) }),
          'ring wall',
        );
      }
    });
    ring.her.teleportTo(0, 0, 0);
    const ringTrapped = walk(ring.her, ring.her.position.clone(), level).frozen === 8;
    ring.done();
    const openBench = bench(() => {});
    openBench.her.teleportTo(0, 0, 0);
    const open = walk(openBench.her, openBench.her.position.clone(), level);
    openBench.done();
    // A deck 1 m up, 1.2 m wide along x, and a tall post 2 m along it, off
    // its middle towards -x and wider than the deck: walking along z, she is
    // shoved round it and off the deck's +x side.
    const shove = bench((into) => {
      into.addStatic(into.R.ColliderDesc.cuboid(0.6, 0.5, 20).setTranslation(0, 0.5, 0), 'deck');
      into.addStatic(into.R.ColliderDesc.cylinder(1.5, 1).setTranslation(-0.4, 1.5, 2), 'post');
    });
    shove.her.teleportTo(0, 1, 0);
    const shoveWalk = walk(shove.her, shove.her.position.clone(), level).walks[0]!;
    shove.done();
    return {
      ringTrapped,
      openTrapped: open.frozen === 8,
      openPutOut: open.walks.some((w) => w.sideways > R),
      shovePutOut: shoveWalk.sideways > R,
    };
  })();

  return {
    stops,
    cars: train.bodies.length,
    steepestLean,
    drops,
    onTrain,
    places,
    walks,
    wedged,
    wedgedCases,
    trapped,
    trappedCases,
    putOut,
    putOutCases,
    thrown,
    thrownCases,
    largestFrame,
    stride,
    shoved,
    step: STEP,
    radius: R,
    byCar,
    control,
  };
}

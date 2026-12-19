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
 * drops her the game's own way (the Rapier character body `Player` walks,
 * the physics world stepped each frame as `Game.tick` steps it, #891) from a
 * hop over the car, lets her land, and from every
 * distinct place she came down on the train walks her for a while in each of
 * eight directions. Every landing must leave her in nothing, and every walk:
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
 * **Reported, not yet held.** The counts are said on every run and are not
 * yet asked to be zero. She is the Rapier body the game walks (#891), which
 * falls along the planet's local up and not the world's y, so the fault the
 * old sampler had (a fall straight down beside cars that lean with the
 * planet, #621) is gone; what it reads now is measured on that body (seed 5:
 * 1 wedged by 0.054 m, 0 trapped, 5 put out, 2 thrown, 25 shoved at the time
 * of writing), and it becomes a failure once every seed's counts have been
 * read and are known to be honest.
 *
 * Imported dynamically by `parkFacts.ts` after the seed's world is built, and
 * so free to import what it likes.
 */
import { Matrix4, Vector3, type Object3D } from 'three';
import type { World } from '../../src/world/World.ts';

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
  /** For a wedged landing, how deep. */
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
  /** Landings that left her body wedged in something deeper than `WEDGE_DEPTH` once she had settled. */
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
const GRID = 0.5;
/**
 * At most this many of the places she came down on a car, at each stop, are
 * walked from (spread over the order they were found in): a body walked by
 * the real character controller costs far more a frame than the old copy of
 * her movement did, and every one of sixteen parks runs this.
 */
const PLACES_PER_CAR = 12;
/** How long each walk is, seconds, and the frame. */
const WALK = 0.75;
const DT = 1 / 60;
/** How far over a car's highest top she is dropped from: a hop onto it. */
const DROP_OVER = 0.25;
/** Come down this far below where she landed, in the car's own frame: off the car. */
const CAME_DOWN = 0.3;
/** Frames she is left to settle after she lands. */
const SETTLE = 10;
/** A stick pointing to a side by less than this (11°) did not send her that way. */
const SQUARE = 0.2;

/**
 * How deep into a solid her settled body has to be to count as wedged, metres:
 * the 5 cm the old put-down rule used, kept so this count stays comparable
 * with the ones measured before #891 (the game itself no longer has a wedge
 * rule: her body is simply pushed out of what it overlaps).
 */
const WEDGE_DEPTH = 0.05;

type Train = {
  distance: number;
  speed: number;
  stopOffset: number;
  placeCars(): void;
  cars: readonly { root: Object3D }[];
};
/** The railway: its loop, its stations, and the two trains on it (Jim, 19 Dec 2026). */
type Railway = {
  route: { wrap(d: number): number; length: number };
  stations: readonly { name: string; distance: number }[];
  trains: readonly Train[];
};

export async function measureStandingCars(world: World): Promise<StandingCarFacts> {
  const { Physics } = await import('../../src/physics/Physics.ts');
  const { CharacterBody } = await import('../../src/physics/CharacterBody.ts');
  const { KID_HEIGHT } = await import('../../src/art/models/kidHeight.ts');
  const { PLAYER_LONGEST_STEP, PLAYER_MAX_SPEED, PLAYER_RADIUS } = await import('../../src/core/constants.ts');
  type World3 = InstanceType<typeof Physics>;
  type Body = InstanceType<typeof CharacterBody>;
  const R = PLAYER_RADIUS;
  const STEP = PLAYER_LONGEST_STEP;
  const stride = PLAYER_MAX_SPEED * DT;
  const kid = { radius: R, height: KID_HEIGHT };
  // A train keeps where it stands to itself; a test stands it still. The
  // first train is measured — both are the one model, painted differently —
  // and every other one is stood half the loop away, out of its way.
  const railway = world.train as unknown as Railway;
  const train = railway.trains[0]!;
  const others = railway.trains.slice(1);
  const kept = railway.trains.map((one) => ({ distance: one.distance, speed: one.speed }));
  const physics = world.physics;
  const place = (distance: number): void => {
    train.distance = distance;
    train.speed = 0;
    train.placeCars();
    for (const other of others) {
      other.distance = railway.route.wrap(distance + railway.route.length / 2);
      other.speed = 0;
      other.placeCars();
    }
    // The cars' solids follow their drawings at a step (`Physics.step`'s movers).
    physics.step(DT);
    physics.step(DT);
  };

  /** How deep her body is in anything, metres: the deepest contact of her capsule with another solid. */
  const wedgeDepthOf = (into: World3, body: Body): number => {
    let deepest = 0;
    into.world.intersectionsWithShape(
      body.collider.translation(),
      body.collider.rotation(),
      body.collider.shape,
      (c) => {
        const contact = c.contactCollider(body.collider, 0);
        if (contact && contact.distance < 0) deepest = Math.max(deepest, -contact.distance);
        return true;
      },
      into.R.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      body.collider,
    );
    return deepest;
  };

  /**
   * Lands her body dropped with its feet at `(x, y, z)` the game's own way
   * (the character body `Player` walks); false if it never came down. The
   * train stands still, so nothing in the world moves under her and the
   * world is not stepped between her frames (a step would only carry her
   * by a car that does not move): stepping it costs a park's whole world a
   * frame, a hundred thousand times a seed.
   */
  const land = (body: Body, x: number, y: number, z: number): boolean => {
    body.place(x, y, z);
    for (let f = 0; f < 180 && !body.supported; f += 1) body.move(DT);
    if (!body.supported) return false;
    for (let f = 0; f < SETTLE; f += 1) body.move(DT);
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
  const walk = (body: Body, from: Readonly<Vector3>, frame: Readonly<Matrix4>): { frozen: number; walks: Walk[] } => {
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
      body.place(from.x, from.y, from.z);
      let largestFrame = 0;
      let against = 0;
      let backFrame = 0;
      for (let f = 0; f < Math.round(WALK / DT); f += 1) {
        const px = body.feet.x;
        const pz = body.feet.z;
        body.velocity.set(dx * PLAYER_MAX_SPEED, 0, dz * PLAYER_MAX_SPEED);
        body.move(DT);
        largestFrame = Math.max(largestFrame, Math.hypot(body.feet.x - px, body.feet.z - pz));
        backFrame = Math.max(backFrame, -((body.feet.x - px) * dx + (body.feet.z - pz) * dz));
        against = Math.max(against, -((body.feet.x - from.x) * dx + (body.feet.z - from.z) * dz));
      }
      const p = body.feet;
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

  /** A car's drawn extent in its own frame: its half-width, half-length and top, from every mesh it holds. */
  const extentOf = (root: Object3D): { halfX: number; halfZ: number; top: number } => {
    root.updateMatrixWorld(true);
    const toRoot = root.matrixWorld.clone().invert();
    const corner = new Vector3();
    let halfX = 0;
    let halfZ = 0;
    let top = -Infinity;
    root.traverse((o) => {
      const geometry = (o as Object3D & { geometry?: { boundingBox: { min: Vector3; max: Vector3 } | null; computeBoundingBox(): void } }).geometry;
      if (!geometry || !(o as Object3D & { isMesh?: boolean }).isMesh) return;
      geometry.computeBoundingBox();
      const box = geometry.boundingBox!;
      const toCar = toRoot.clone().multiply(o.matrixWorld);
      for (const x of [box.min.x, box.max.x]) {
        // flat-ok: the mesh's own local box, each corner carried into the car's frame by its matrix below
        for (const y of [box.min.y, box.max.y]) {
          for (const z of [box.min.z, box.max.z]) {
            corner.set(x, y, z).applyMatrix4(toCar);
            halfX = Math.max(halfX, Math.abs(corner.x));
            halfZ = Math.max(halfZ, Math.abs(corner.z));
            top = Math.max(top, corner.y);
          }
        }
      }
    });
    return { halfX, halfZ, top };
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
  const byCar = train.cars.map(() => ({ places: 0, trapped: 0, putOut: 0, thrown: 0, shoved: 0 }));
  const local = new Vector3();
  const v3 = (p: Readonly<Vector3>): readonly [number, number, number] => [p.x, p.y, p.z];
  const body = new CharacterBody(physics, kid, 'standing-cars probe');
  /** Is what she stands on one of the train's cars (a solid that follows a drawn car)? */
  const onACar = (): boolean => body.ground !== null && physics.moverOf(body.ground) !== undefined;
  try {
    for (const station of railway.stations) {
      place(railway.route.wrap(station.distance + train.stopOffset));
      stops += 1;
      const walkedFrom = new Set<string>();
      for (const [c, car] of train.cars.entries()) {
        const root = car.root;
        const { halfX, halfZ, top } = extentOf(root);
        const e = root.matrixWorld.elements;
        const upLength = Math.hypot(e[4] as number, e[5] as number, e[6] as number);
        steepestLean = Math.max(steepestLean, (Math.acos(Math.min(1, (e[5] as number) / upLength)) * 180) / Math.PI);
        // Over the car's drawn top, and on along it into the gaps either end.
        const reachZ = halfZ + 0.25;
        const landings: { p: Vector3; one: (extra?: Partial<StandingCarCase>) => StandingCarCase }[] = [];
        for (let lx = -halfX; lx <= halfX + 1e-9; lx += GRID) {
          for (let lz = -reachZ; lz <= reachZ + 1e-9; lz += GRID) {
            root.localToWorld(local.set(lx, top, lz));
            const x = local.x;
            const z = local.z;
            const y = local.y + DROP_OVER;
            // Only from somewhere she could be: not in anything already.
            if (!physics.standsClear(kid, x, y, z, { people: false })) continue;
            drops += 1;
            if (!land(body, x, y, z)) continue;
            const p = body.feet.clone();
            const one = (extra: Partial<StandingCarCase> = {}): StandingCarCase => ({ station: station.name, car: c, from: [x, y, z], landed: v3(p), ...extra });
            const depth = wedgeDepthOf(physics, body);
            if (depth > WEDGE_DEPTH) {
              wedged += 1;
              if (wedgedCases.length < KEEP) wedgedCases.push(one({ depth }));
              continue;
            }
            // Down on the ground beside or between the cars: the park's, not the train's.
            if (!onACar()) continue;
            onTrain += 1;
            const key = `${Math.round(p.x * 20)},${Math.round(p.y * 20)},${Math.round(p.z * 20)}`;
            if (walkedFrom.has(key)) continue;
            walkedFrom.add(key);
            landings.push({ p, one });
          }
        }
        const every = Math.max(1, Math.ceil(landings.length / PLACES_PER_CAR));
        for (let n = 0; n < landings.length; n += every) {
          const { p, one } = landings[n]!;
          {
            places += 1;
            byCar[c]!.places += 1;
            const asked = walk(body, p, root.matrixWorld);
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
    body.dispose();
    railway.trains.forEach((one, i) => {
      one.speed = kept[i]!.speed;
      one.distance = kept[i]!.distance;
      one.placeCars();
    });
    physics.step(DT);
  }

  /**
   * The instrument's control, in a physics world of its own (by the park's
   * middle, where up is +y): a ring of walls she cannot leave is a trap; open
   * floor is neither a trap nor a putting-out; and a deck she stands on whose
   * side a post shoves her off, square to her stick, is seen as put out.
   */
  const control = ((): StandingCarFacts['control'] => {
    const level = new Matrix4();
    const floorOf = (into: World3): void => {
      into.addStatic(into.R.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0), 'ground');
    };
    const walkIn = (build: (into: World3) => void, from: Vector3): { frozen: number; walks: Walk[] } => {
      const into = new Physics();
      floorOf(into);
      build(into);
      into.stepWorld();
      const probe = new CharacterBody(into, kid, 'standing-cars control');
      try {
        return walk(probe, from, level);
      } finally {
        probe.dispose();
        into.dispose();
      }
    };
    const ring = walkIn((into) => {
      for (let k = 0; k < 16; k += 1) {
        const a = ((k + 0.5) * Math.PI) / 8;
        const r = R + 0.1;
        into.addStatic(
          into.R.ColliderDesc.cuboid(0.05, 1.5, r * Math.tan(Math.PI / 16) + 0.02)
            .setTranslation(Math.sin(a) * r, 1.5, Math.cos(a) * r)
            .setRotation({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }),
          'control ring',
        );
      }
    }, new Vector3(0, 0, 0));
    const open = walkIn(() => {}, new Vector3(0, 0, 0));
    // A deck 1 m up, 1.2 m wide along x, and a tall post 2 m along it, off
    // its middle towards -x and wider than the deck: walking along z, she is
    // shoved round it and off the deck's +x side.
    const shoveWalk = walkIn((into) => {
      into.addStatic(into.R.ColliderDesc.cuboid(0.6, 0.5, 20).setTranslation(0, 0.5, 0), 'control deck');
      into.addStatic(into.R.ColliderDesc.cylinder(1.5, 1).setTranslation(-0.4, 2.5, 2), 'control post');
    // flat-ok: the control's own scene is flat, so its up is its own y
    }, new Vector3(0, 1, 0)).walks[0]!;
    return {
      ringTrapped: ring.frozen === 8,
      openTrapped: open.frozen === 8,
      openPutOut: open.walks.some((w) => w.sideways > R),
      shovePutOut: shoveWalk.sideways > R,
    };
  })();

  return {
    stops,
    cars: train.cars.length,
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

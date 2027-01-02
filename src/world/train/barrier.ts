import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { smoothstep } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import { toonMaterial } from '../../art/style/materials';
import { ART } from '../../art/style/artPalette';
import { isPerson, type Mover, type Physics } from '../../physics/Physics';
import { CULLS_ITSELF } from '../cullSquares';
import type { Platform, Station } from './station';
import { PLATFORM_HEIGHT, PLATFORM_WIDTH } from './station';
import { PLATFORM_LENGTH } from './clearance';
import type { Train } from './Train';
import type { TrainRoute } from './route';
import { rideFrame } from '../rail/sweptRail';

/**
 * **The barriers along the platforms' edges** (Jim, 2 January 2027: *"we should
 * add barriers that open and close to close the trip on the the train tracks
 * … red-and-white raising barriers, which open when a train is near"*).
 *
 * The railway's fence is open along every platform; each platform's edge is
 * shut by two striped arms, one from either end, each turning on its own post.
 * Down, they are a fence like the one they join: knee-high, solid as drawn,
 * and hopped like it. They go up as a train comes in, stand up for as long as
 * any of it is beside the platform, and come down once it has gone.
 *
 * An arm is solid where it lies and where it stands. While it turns it is not:
 * it stops nobody and pushes nobody, and it never comes down while somebody is
 * under it ({@link Barriers.someoneUnder}) — it goes back up and waits.
 */

/** How far before the platform's near end a train's nose is when the arms start up, metres: they need six at its full speed. */
export const BARRIER_OPENS_AHEAD = 8;
/** …and how far past the far end its tail is when they start down. */
export const BARRIER_SHUTS_BEHIND = 1;
/** Seconds an arm takes, up or down. */
export const BARRIER_SECONDS = 1.4;

/** From the platform's edge in to the middle of the arms, at least: over the painted stripe. */
const ARM_IN = 0.2;
/** …and clear of the train by this, where the line bends in towards the platform. */
const CLEAR_OF_THE_TRAIN = 0.08;
/** The pivots, along the platform from its middle. */
const PIVOT_ALONG = PLATFORM_LENGTH / 2 - 0.18;
/** The arm's middle over the deck: the railway fence's own rail height, over what she steps up onto. */
const PIVOT_HEIGHT = 0.62;
/** An arm's tip this far short of the platform's middle: under the canopy, it turns up clear of the roof. */
const TIP_SHORT = 0.17;
const ARM_LENGTH = PIVOT_ALONG - TIP_SHORT;
const ARM_HALF_WIDTH = 0.045;
const ARM_HALF_DEPTH = 0.05;
const STRIPES = 7;
/** The counterweight behind the pivot: how far back it starts and ends, and its half sizes. */
const WEIGHT_FROM = 0.14;
const WEIGHT_TO = 0.3;
const WEIGHT_HALF_WIDTH = 0.075;
const WEIGHT_HALF_DEPTH = 0.1;
/** The post stands beside its arm, on the platform's side. */
const POST_BESIDE = 0.16;
const POST_HEIGHT = PIVOT_HEIGHT + 0.12;
/** Clear room kept round an arm coming down, metres, and how tall the room under it is. */
const ROOM = 0.25;
const ROOM_HEIGHT = 2.4;

const RED = ART.kitRed;
const WHITE = ART.shirtWhite;

/** Where a platform's two arms hang and lie. */
export interface BarrierLine {
  /** How far in from the platform's edge the arms are at its near end to the train, its middle and its far end. */
  readonly inset: readonly [number, number, number];
  /** The two posts' feet on the deck, in the world, the near end's first: where the fence comes in to. */
  readonly posts: readonly [{ x: number; y: number; z: number }, { x: number; y: number; z: number }];
}

/**
 * **The line a platform's arms lie along**: over its painted edge, and further
 * in at an end the line bends towards, so that a train passes clear of them
 * lying and standing. A platform is straight and the line need not be: at park
 * 5's Bluebell Halt the engine's side comes 0.5 m in over the far platform's
 * corner. `engine` is the engine's widest half and half its length.
 */
export function barrierLine(platform: Platform, route: TrainRoute, engine: { readonly half: number; readonly long: number }): BarrierLine {
  const toPlatform = platform.group.matrix.clone().invert();
  const turn = new Quaternion();
  const from = new Vector3();
  const to = new Vector3();
  const middle = new Vector3();
  const reached: { readonly z: number; readonly in: number }[] = [];
  const local = (x: number, y: number, z: number, into: Vector3): Vector3 => into.set(x, y, z).applyQuaternion(turn).add(middle).applyMatrix4(toPlatform);
  for (let d = -PLATFORM_LENGTH; d <= PLATFORM_LENGTH; d += 0.2) {
    const at = route.wrap(platform.distance + d);
    route.pointAt(at, middle);
    route.tangentAt(at, from);
    rideFrame(middle, Math.atan2(from.x, from.z), 0, turn);
    // The engine's side nearer the platform, from its floor to its roof.
    for (const y of [0.4, 2.4]) {
      local(platform.side * engine.half, y, -engine.long, from);
      local(platform.side * engine.half, y, engine.long, to);
      for (let k = 0; k <= 12; k += 1) {
        _at.lerpVectors(from, to, k / 12);
        reached.push({ z: _at.z, in: _at.x * platform.side + PLATFORM_WIDTH / 2 + CLEAR_OF_THE_TRAIN + WEIGHT_HALF_WIDTH });
      }
    }
  }
  const middleIn = Math.max(ARM_IN, ...reached.filter(({ z }) => Math.abs(z) < 0.5).map((r) => r.in));
  const endIn = (end: number): number => {
    let needed = ARM_IN;
    for (const r of reached) {
      const along = (r.z * end) / PIVOT_ALONG;
      if (along < 0.14 || along > 1.1) continue;
      needed = Math.max(needed, middleIn + (r.in - middleIn) / Math.min(1, along));
    }
    return needed;
  };
  const inset = [endIn(-1), middleIn, endIn(1)] as const;
  const foot = (end: number, by: number): { x: number; y: number; z: number } => {
    const { x, y, z } = new Vector3(across(platform, by) + platform.side * POST_BESIDE, PLATFORM_HEIGHT, end * PIVOT_ALONG).applyMatrix4(platform.group.matrix);
    return { x, y, z };
  };
  return { inset, posts: [foot(-1, inset[0]), foot(1, inset[2])] };
}

/** One square-sectioned bar along +Z, closed, `sections` from one end to the other, each run of it its own colour. */
function bar(sections: readonly { readonly z: number; readonly w: number; readonly h: number; readonly colour: number }[]): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const paint = new Map<number, readonly number[]>();
  const rgb = (hex: number): readonly number[] => {
    const known = paint.get(hex) ?? toonMaterial(hex).color.toArray();
    paint.set(hex, known);
    return known;
  };
  const quad = (corners: readonly Vector3[], colour: number): void => {
    const [a, b, c, d] = corners as [Vector3, Vector3, Vector3, Vector3];
    const normal = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
    for (const p of [a, b, c, a, c, d]) {
      positions.push(p.x, p.y, p.z);
      normals.push(normal.x, normal.y, normal.z);
      colours.push(...rgb(colour));
    }
  };
  const ring = ({ z, w, h }: { z: number; w: number; h: number }): Vector3[] => [new Vector3(w, h, z), new Vector3(-w, h, z), new Vector3(-w, -h, z), new Vector3(w, -h, z)];
  const first = sections[0]!;
  const last = sections[sections.length - 1]!;
  quad(ring(first).reverse(), first.colour);
  quad(ring(last), last.colour);
  for (let i = 1; i < sections.length; i += 1) {
    const from = ring(sections[i - 1]!);
    const to = ring(sections[i]!);
    for (let k = 0; k < 4; k += 1) quad([from[k]!, from[(k + 1) % 4]!, to[(k + 1) % 4]!, to[k]!], sections[i - 1]!.colour);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  return geometry;
}

/** The arm, its pivot at the origin: lying along +Z, its counterweight behind. */
function armGeometry(): BufferGeometry {
  const arm = { w: ARM_HALF_WIDTH, h: ARM_HALF_DEPTH };
  const weight = { w: WEIGHT_HALF_WIDTH, h: WEIGHT_HALF_DEPTH };
  return bar([
    { z: -WEIGHT_TO, ...weight, colour: RED },
    { z: -WEIGHT_FROM, ...weight, colour: RED },
    { z: -WEIGHT_FROM, ...arm, colour: WHITE },
    // Red at both ends, so the tip is the one seen best.
    ...Array.from({ length: STRIPES + 1 }, (_, i) => ({ z: (ARM_LENGTH * i) / STRIPES, ...arm, colour: i % 2 === 0 ? RED : WHITE })),
  ]);
}

/** A post on the deck, its foot at the origin, and the bolt through it that the arm hangs on, towards the rails at `towards` x. */
function postGeometry(towards: number): BufferGeometry {
  const post = new CylinderGeometry(0.065, 0.085, POST_HEIGHT, 8).translate(0, POST_HEIGHT / 2, 0);
  const reach = POST_BESIDE + ARM_HALF_WIDTH + 0.02;
  const bolt = new CylinderGeometry(0.035, 0.035, reach, 6).rotateZ(Math.PI / 2).translate((towards * reach) / 2, PIVOT_HEIGHT, 0);
  return mergeGeometries([post, bolt]);
}

/** One arm: whose platform it is on, and what turns. */
interface Arm {
  /** Its pivot, in the world; the arm lies along its +Z. */
  readonly pivot: Object3D;
  /** The pivot's turn with the arm down. */
  readonly down: Quaternion;
  readonly mover: Mover;
}

/** One station's arms: they go up and down together, both platforms, since a train at one is at the other. */
interface Gate {
  readonly station: Station;
  readonly arms: readonly Arm[];
  /** 0 down, 1 up. */
  lift: number;
  /** Its first arm's place in {@link Barriers.arms}. */
  readonly first: number;
}

const _turn = /* @__PURE__ */ new Quaternion();
const _at = /* @__PURE__ */ new Vector3();
const X = /* @__PURE__ */ new Vector3(1, 0, 0);

export class Barriers {
  readonly group = new Group();
  private readonly gates: Gate[] = [];
  private readonly arms: InstancedMesh;
  private readonly physics: Physics;
  private readonly route: TrainRoute;
  private hung = 0;
  private readonly room: InstanceType<Physics['R']['Cuboid']>;

  constructor(stations: readonly Station[], lines: ReadonlyMap<Platform, BarrierLine>, route: TrainRoute, physics: Physics) {
    this.group.name = 'station-barriers';
    this.physics = physics;
    this.route = route;
    this.room = new physics.R.Cuboid(ARM_HALF_WIDTH + ROOM, ROOM_HEIGHT / 2, ARM_LENGTH / 2);

    const platforms = stations.flatMap((station) => station.platforms);
    const geometry = armGeometry();
    this.arms = new InstancedMesh(geometry, toonMaterial(0xffffff, { vertexColors: true }), platforms.length * 2);
    this.arms.name = 'station-barrier-arms';
    this.arms.castShadow = false;
    this.arms.userData[CULLS_ITSELF] = 'station barriers: their arms go up and down';
    this.group.add(this.arms);

    for (const station of stations) {
      const first = this.gates.length * 4;
      const arms = station.platforms.flatMap((platform) => [-1, 1].map((end) => this.hang(platform, end, lines.get(platform)!)));
      this.gates.push({ station, arms, lift: 0, first });
      arms.forEach((arm, i) => this.arms.setMatrixAt(first + i, arm.pivot.matrixWorld));
    }
    // Its bounds are everywhere an arm goes, not where they lie now.
    this.arms.computeBoundingSphere();
    this.arms.boundingSphere!.radius += ARM_LENGTH;

    for (const side of [-1, 1] as const) {
      const here = platforms.filter((platform) => platform.side === side);
      if (here.length === 0) continue;
      const shape = postGeometry(-side);
      const posts = new InstancedMesh(shape, toonMaterial(PALETTE.stonePinkLight), here.length * 2);
      posts.name = 'station-barrier-posts';
      posts.castShadow = false;
      here.forEach((platform, i) => {
        [-1, 1].forEach((end, k) => {
          posts.setMatrixAt(i * 2 + k, new Matrix4().makeTranslation(across(platform, lines.get(platform)!.inset[k === 0 ? 0 : 2]) + side * POST_BESIDE, PLATFORM_HEIGHT, end * PIVOT_ALONG).premultiply(platform.group.matrix));
        });
      });
      this.group.add(posts);
      physics.solidInstances(posts, 'hull', 'station barrier post');
    }
  }

  /** An arm on its pivot at one end of a platform, lying towards the middle. */
  private hang(platform: Platform, end: number, { inset }: BarrierLine): Arm {
    const index = this.hung;
    this.hung += 1;
    const pivot = new Object3D();
    const pivotAcross = across(platform, inset[end < 0 ? 0 : 2]);
    new Matrix4()
      .makeRotationY(Math.atan2(across(platform, inset[1]) - pivotAcross, -end * PIVOT_ALONG))
      .setPosition(pivotAcross, PLATFORM_HEIGHT + PIVOT_HEIGHT, end * PIVOT_ALONG)
      .premultiply(platform.group.matrix)
      .decompose(pivot.position, pivot.quaternion, pivot.scale);
    pivot.updateMatrixWorld();
    const { R } = this.physics;
    const mover = this.physics.addMover(
      pivot,
      [
        R.ColliderDesc.cuboid(ARM_HALF_WIDTH, ARM_HALF_DEPTH, (ARM_LENGTH + WEIGHT_FROM) / 2).setTranslation(0, 0, (ARM_LENGTH - WEIGHT_FROM) / 2),
        R.ColliderDesc.cuboid(WEIGHT_HALF_WIDTH, WEIGHT_HALF_DEPTH, (WEIGHT_TO - WEIGHT_FROM) / 2).setTranslation(0, 0, -(WEIGHT_TO + WEIGHT_FROM) / 2),
      ],
      'station barrier',
      [{ object: this.arms, instance: index }],
    );
    return { pivot, down: pivot.quaternion.clone(), mover };
  }

  /** How far up a station's arms are: 0 down, 1 up. */
  liftAt(station: number): number {
    return this.gates[station]?.lift ?? 0;
  }

  /** **Is a train near this station** — coming in, standing there, or not yet gone? */
  trainNear(station: Station, trains: readonly Train[]): boolean {
    const leaves = this.route.wrap(station.distance + PLATFORM_LENGTH / 2 + BARRIER_SHUTS_BEHIND);
    return trains.some((train) => this.route.forwardGap(train.tailDistance(), leaves) <= train.length + PLATFORM_LENGTH + BARRIER_SHUTS_BEHIND + BARRIER_OPENS_AHEAD);
  }

  /** As the trains stand now, at once: for a park just built. */
  settle(trains: readonly Train[]): void {
    for (const gate of this.gates) {
      gate.lift = this.trainNear(gate.station, trains) ? 1 : 0;
      this.pose(gate);
    }
  }

  update(dt: number, trains: readonly Train[]): void {
    for (const gate of this.gates) {
      const near = this.trainNear(gate.station, trains);
      if (gate.lift === (near ? 1 : 0)) continue;
      const up = near || this.someoneUnder(gate);
      const next = up ? Math.min(1, gate.lift + dt / BARRIER_SECONDS) : Math.max(0, gate.lift - dt / BARRIER_SECONDS);
      if (next === gate.lift) continue;
      gate.lift = next;
      this.pose(gate);
    }
  }

  /** Is anybody — her, a child, a pet — where one of these arms would come down? */
  private someoneUnder(gate: Gate): boolean {
    let found = false;
    for (const { pivot, down } of gate.arms) {
      _at.set(0, ROOM_HEIGHT / 2 - PIVOT_HEIGHT, ARM_LENGTH / 2).applyQuaternion(down).add(pivot.position);
      this.physics.world.intersectionsWithShape(
        _at,
        down,
        this.room,
        () => {
          found = true;
          return false;
        },
        undefined,
        undefined,
        undefined,
        undefined,
        isPerson,
      );
      if (found) return true;
    }
    return false;
  }

  private pose(gate: Gate): void {
    _turn.setFromAxisAngle(X, (-Math.PI / 2) * smoothstep(0, 1, gate.lift));
    gate.arms.forEach(({ pivot, down, mover }, i) => {
      pivot.quaternion.copy(down).multiply(_turn);
      pivot.updateMatrixWorld();
      this.arms.setMatrixAt(gate.first + i, pivot.matrixWorld);
      this.physics.setMoverEnabled(mover, gate.lift === 0 || gate.lift === 1);
    });
    this.arms.instanceMatrix.needsUpdate = true;
  }
}


/** Across a platform's own frame to `inset` in from its edge: the rails lie at minus its side. */
const across = (platform: Platform, inset: number): number => -platform.side * (PLATFORM_WIDTH / 2 - inset);

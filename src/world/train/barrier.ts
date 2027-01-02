import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { smoothstep } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import { toonMaterial } from '../../art/style/materials';
import { ART } from '../../art/style/artPalette';
import { isPerson, type Mover, type Physics } from '../../physics/Physics';
import { CULLS_ITSELF } from '../cullSquares';
import { placeOnSphere } from '../terrain';
import { CAP_OPEN, STATION_GAP } from './clearance';
import type { Train } from './Train';
import type { TrainRoute } from './route';

/**
 * **The barriers across the railway line** (Jim, 2 January 2027: *"we should
 * add barriers that open and close to close the trip on the the train tracks
 * … red-and-white raising barriers, which open when a train is near"*, and
 * *"the barriers are for the trains, not for people, they don't block crossing
 * the track"*).
 *
 * The railway's fence turns in across the line before and after each station,
 * and has to leave a hole over the rails for the train (`fence.ts`'s `cap`).
 * One striped arm shuts each hole, turning on a post where the fence's stub
 * ends. It goes up as a train comes and down once the train has gone by. The
 * platforms' edges stay open: she crosses from one to the other as she likes.
 *
 * Down, an arm is solid as drawn and hopped like the fence it joins. While it
 * turns it stops nobody and pushes nobody, and it never comes down while
 * somebody is under it ({@link Barriers.someoneUnder}): it goes back up and waits.
 */

/** How far before a station's first arm a train's nose is when both start up, metres: they need six at its full speed. */
export const BARRIER_OPENS_AHEAD = 9;
/** …and how far past its second arm the tail is when they start down. */
export const BARRIER_SHUTS_BEHIND = 1;
/** Seconds an arm takes, up or down. */
export const BARRIER_SECONDS = 1.4;

/** The pivot and its post, out from the middle of the track: at the end of the fence's stub, which hangs on the post. */
const PIVOT_OUT = CAP_OPEN + 0.15;
/** The arm's middle over the ground: a fence rail's height over the ballast she stands on there. */
const PIVOT_HEIGHT = 0.78;
/** The arm reaches alongside the other stub's end. */
const ARM_LENGTH = PIVOT_OUT + CAP_OPEN + 0.1;
const ARM_HALF_WIDTH = 0.045;
const ARM_HALF_DEPTH = 0.05;
const STRIPES = 7;
/** The counterweight behind the pivot: how far back it starts and ends, and its half sizes. */
const WEIGHT_FROM = 0.14;
const WEIGHT_TO = 0.3;
const WEIGHT_HALF_WIDTH = 0.075;
const WEIGHT_HALF_DEPTH = 0.1;
/** The arm swings beside its post and the stubs, on the station's side of them. */
const ARM_BESIDE = 0.17;
const POST_HEIGHT = PIVOT_HEIGHT + 0.12;
/** How far its foot goes into the ground, which slopes across the line. */
const POST_BURIED = 0.3;
/** Clear room kept round an arm coming down, metres, and how tall the room under it is. */
const ROOM = 0.25;
const ROOM_HEIGHT = 2.4;

const RED = ART.kitRed;
const WHITE = ART.shirtWhite;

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

/** A post, the ground at the origin, and the bolt through it that the arm hangs on, towards +Z. */
function postGeometry(): BufferGeometry {
  const long = POST_HEIGHT + POST_BURIED;
  const post = new CylinderGeometry(0.065, 0.085, long, 8).translate(0, long / 2 - POST_BURIED, 0);
  const reach = ARM_BESIDE + ARM_HALF_WIDTH + 0.02;
  const bolt = new CylinderGeometry(0.035, 0.035, reach, 6).rotateX(Math.PI / 2).translate(0, PIVOT_HEIGHT, reach / 2);
  return mergeGeometries([post, bolt]);
}

/** One arm, and what turns. */
interface Arm {
  /** Its pivot, in the world; the arm lies along its +Z. */
  readonly pivot: Object3D;
  /** The pivot's turn with the arm down. */
  readonly down: Quaternion;
  readonly mover: Mover;
}

/** One station's two arms, before it and after it: they go up and down together. */
interface Gate {
  readonly distance: number;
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
  private readonly room: InstanceType<Physics['R']['Cuboid']>;

  constructor(stations: readonly { readonly distance: number }[], route: TrainRoute, physics: Physics) {
    this.group.name = 'rail-barriers';
    this.physics = physics;
    this.route = route;
    this.room = new physics.R.Cuboid(ARM_HALF_WIDTH + ROOM, ROOM_HEIGHT / 2, ARM_LENGTH / 2);

    this.arms = new InstancedMesh(armGeometry(), toonMaterial(0xffffff, { vertexColors: true }), stations.length * 2);
    this.arms.name = 'rail-barrier-arms';
    this.arms.castShadow = false;
    this.arms.userData[CULLS_ITSELF] = 'rail barriers: their arms go up and down';
    const posts = new InstancedMesh(postGeometry(), toonMaterial(PALETTE.stonePinkLight), stations.length * 2);
    posts.name = 'rail-barrier-posts';
    posts.castShadow = false;
    this.group.add(this.arms, posts);

    for (const { distance } of stations) {
      const first = this.gates.length * 2;
      const arms = [-1, 1].map((end, i) => {
        const frame = this.frameAt(distance, end);
        posts.setMatrixAt(first + i, new Matrix4().makeTranslation(PIVOT_OUT, 0, 0).premultiply(frame));
        return this.hang(frame, first + i);
      });
      this.gates.push({ distance, arms, lift: 0, first });
      arms.forEach((arm, i) => this.arms.setMatrixAt(first + i, arm.pivot.matrixWorld));
    }
    // Its bounds are everywhere an arm goes, not where they lie now.
    this.arms.computeBoundingSphere();
    this.arms.boundingSphere!.radius += ARM_LENGTH;
    physics.solidInstances(posts, 'hull', 'rail barrier post');
  }

  /** The ground in the middle of the line at one end of a station's opening, standing up from it: +Z along the rails to the station, X across them. */
  private frameAt(distance: number, end: number): Matrix4 {
    const at = this.route.wrap(distance + end * STATION_GAP);
    const tangent = new Vector3();
    this.route.pointAt(at, _at);
    this.route.tangentAt(at, tangent);
    const position = new Vector3();
    placeOnSphere(_at, Math.atan2(-end * tangent.x, -end * tangent.z), position, _turn);
    return new Matrix4().compose(position, _turn, new Vector3(1, 1, 1));
  }

  /** An arm on its pivot, lying over the rails to the other stub. */
  private hang(frame: Matrix4, index: number): Arm {
    const pivot = new Object3D();
    new Matrix4()
      .makeRotationY(-Math.PI / 2)
      .setPosition(PIVOT_OUT, PIVOT_HEIGHT, ARM_BESIDE)
      .premultiply(frame)
      .decompose(pivot.position, pivot.quaternion, pivot.scale);
    pivot.updateMatrixWorld();
    const { R } = this.physics;
    const mover = this.physics.addMover(
      pivot,
      [
        R.ColliderDesc.cuboid(ARM_HALF_WIDTH, ARM_HALF_DEPTH, (ARM_LENGTH + WEIGHT_FROM) / 2).setTranslation(0, 0, (ARM_LENGTH - WEIGHT_FROM) / 2),
        R.ColliderDesc.cuboid(WEIGHT_HALF_WIDTH, WEIGHT_HALF_DEPTH, (WEIGHT_TO - WEIGHT_FROM) / 2).setTranslation(0, 0, -(WEIGHT_TO + WEIGHT_FROM) / 2),
      ],
      'rail barrier',
      [{ object: this.arms, instance: index }],
    );
    return { pivot, down: pivot.quaternion.clone(), mover };
  }

  /** How far up a station's arms are: 0 down, 1 up. */
  liftAt(station: number): number {
    return this.gates[station]?.lift ?? 0;
  }

  /** **Is a train near this station** — coming in, standing there, or not yet out past its second arm? */
  trainNear({ distance }: { readonly distance: number }, trains: readonly Train[]): boolean {
    const leaves = this.route.wrap(distance + STATION_GAP + BARRIER_SHUTS_BEHIND);
    return trains.some((train) => this.route.forwardGap(train.tailDistance(), leaves) <= train.length + 2 * STATION_GAP + BARRIER_SHUTS_BEHIND + BARRIER_OPENS_AHEAD);
  }

  /** As the trains stand now, at once: for a park just built. */
  settle(trains: readonly Train[]): void {
    for (const gate of this.gates) {
      gate.lift = this.trainNear(gate, trains) ? 1 : 0;
      this.pose(gate);
    }
  }

  update(dt: number, trains: readonly Train[]): void {
    for (const gate of this.gates) {
      const near = this.trainNear(gate, trains);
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

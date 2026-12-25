import { Group, Quaternion, Vector3 } from 'three';
import { PARK_LAYOUT } from '../parkLayout';
import { standOnSphere, terrainHeight, upAt } from '../terrain';
import { bendOntoSphere, sphereTurnAt, unwarpFromSphere, warpToSphere } from '../geo/warp';
import type { AnchorId } from '../anchors';
import type { CoursePose, RideCourse } from './types';

type Spot = { readonly x: number; readonly y: number; readonly z: number };

/**
 * **A big ride's place in the park.** A ride is designed flat, in metres of its
 * own (+y up, +z towards the path), and stands on its plot curved with the
 * planet as everything that size is (`geo/warp.ts`, Jim's 13 cm rule): every
 * post is upright where it stands, and every height is a height over the
 * ground there. {@link bent} takes a designed point to where it is drawn.
 *
 * Draw the ride flat into {@link flat}, then {@link curve} it, once. What
 * moves — the cars — goes in {@link root}, on a {@link curvedCourse}.
 */
export class RidePlace {
  /** Square to the planet at the plot's middle: what is drawn, and what moves, is in here. */
  readonly root = new Group();
  /** The design's own frame, before it is curved. */
  readonly flat = new Group();
  private readonly middle: { readonly x: number; readonly z: number };
  private readonly spot = new Vector3();
  private readonly lean = new Quaternion();
  private readonly up = new Vector3();

  constructor(id: AnchorId, middle: { readonly x: number; readonly z: number }) {
    const plot = PARK_LAYOUT.entries.get(id);
    if (!plot) throw new Error(`RidePlace: the park has no plot '${id}'`);
    this.middle = middle;
    this.root.name = id;
    this.root.position.set(plot.x, terrainHeight(plot.x, plot.z), plot.z);
    this.root.rotation.y = Math.atan2(plot.entranceX - plot.x, plot.entranceZ - plot.z);
    standOnSphere(this.root);
    this.flat.position.set(-middle.x, 0, -middle.z);
    this.root.add(this.flat);
    this.root.updateMatrixWorld(true);
  }

  /** A designed point, where it is drawn: in {@link root}'s frame. */
  bent(design: Spot, into: Vector3): Vector3 {
    this.spot.set(design.x - this.middle.x, design.y, design.z - this.middle.z);
    return warpToSphere(this.spot, into);
  }

  /** The same, in the world. */
  world(design: Spot, into: Vector3): Vector3 {
    return this.root.localToWorld(this.bent(design, into));
  }

  /** A point of the world, back in the design. */
  design(world: Spot, into: Vector3): Vector3 {
    this.root.worldToLocal(into.set(world.x, world.y, world.z));
    unwarpFromSphere(into, into);
    into.x += this.middle.x;
    into.z += this.middle.z;
    return into;
  }

  /** The height of the lawn in the design, under its (x, z): the planet's own waves, and nothing of its curve. */
  ground(x: number, z: number): number {
    let y = 0;
    for (let i = 0; i < 4; i += 1) {
      const at = this.world({ x, y, z }, this.up);
      // flat-ok: only its zero matters: each turn moves the point until it is on the lawn.
      const off = at.y - terrainHeight(at.x, at.z);
      const { x: wx, y: wy, z: wz } = at;
      y -= off * upAt(wx, wy, wz, this.up).y;
    }
    return y;
  }

  /** Curves everything drawn in {@link flat} with the planet. */
  curve(): void {
    bendOntoSphere(this.root);
  }

  /** A designed course as it is drawn, for cars in {@link root}. */
  curvedCourse(course: RideCourse): RideCourse {
    return {
      length: course.length,
      seconds: course.seconds,
      distanceAt: (time) => course.distanceAt(time),
      speedAt: (distance) => course.speedAt(distance),
      poseAt: (distance: number, into: CoursePose) => {
        course.poseAt(distance, into);
        this.spot.set(into.position.x - this.middle.x, into.position.y, into.position.z - this.middle.z);
        into.turn.premultiply(sphereTurnAt(this.spot, this.lean));
        warpToSphere(this.spot, into.position);
      },
    };
  }
}

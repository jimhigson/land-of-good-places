import { Group, Matrix4, Quaternion, SphereGeometry, Vector3, type Material } from 'three';
import { createFacePatch } from '../../../art/style/faces';
import { toonMaterial } from '../../../art/style/materials';
import { angleDelta, clamp } from '../../../core/mathUtils';
import { castleQuaternionAt, castleToWorld, worldToCastle } from '../layout';
import { Copies, type Seen } from './Copies';
import { showPart } from './props';

export interface KnightSpot {
  /** Castle-local, its feet. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The way it faces with nobody about. */
  readonly yaw: number;
  readonly cloth: number;
  readonly skin: number;
}

export const KNIGHT_SIZE = 1.12;
/** Its face's ball in the helmet (`castle_show.sculta`'s `knight_skin`). */
const FACE = { radius: 0.285, y: 1.8, z: 0.02 } as const;
/** The waving arm's shoulder, off its middle. */
const SHOULDER = new Matrix4().makeTranslation(-0.42, 1.3, 0);
/** How far round it turns to look at who is passing. */
const TURNS = 1;
/** She is waved at hardest from here in, metres. */
const NEAR = 9;

/**
 * **The knights who wave.** All of them are one body, one arm and one face, each
 * drawn once for the lot: they turn to look at whoever is going by, and wave,
 * harder as she comes near.
 */
export class Knights {
  readonly group = new Group();
  private readonly spots: readonly KnightSpot[];
  private readonly stood: readonly Matrix4[];
  private readonly bodies: Copies;
  private readonly arms: Copies;
  private readonly bodyAt: readonly Matrix4[];
  private readonly armAt: readonly Matrix4[];

  constructor(spots: readonly KnightSpot[], glow: number, toRoot: Matrix4) {
    this.group.name = 'castle-show:knights';
    this.spots = spots;
    this.stood = spots.map(({ x, y, z }) => standing(new Vector3(x, y, z), KNIGHT_SIZE, toRoot));
    this.bodyAt = spots.map(() => new Matrix4());
    this.armAt = spots.map(() => new Matrix4());
    this.place(0, null);
    const paint = toonMaterial(0xffffff, { vertexColors: true, glow });
    const plain = toonMaterial(0xffffff, { glow });
    const patch = createFacePatch({ radius: FACE.radius, size: 256, mouth: 'bigSmile', eyeGap: 0.36, spreadX: 1.75, spreadY: 1.75, tilt: 0.02 });
    // The game's own face, on fewer facets: these are seen for a second each.
    const { radius, phiStart, phiLength, thetaStart, thetaLength } = (patch.mesh.geometry as SphereGeometry).parameters;
    const face = new SphereGeometry(radius, 8, 6, phiStart, phiLength, thetaStart, thetaLength);
    this.bodies = new Copies(this.group, this.bodyAt, [
      { name: 'knight', geometry: showPart('knight', (colour) => colour !== 'cloth' && colour !== 'skin'), material: paint },
      { name: 'knight-cloth', geometry: showPart('knight', (colour) => colour === 'cloth'), material: plain, colours: spots.map(({ cloth }) => cloth) },
      { name: 'knight-skin', geometry: showPart('knight', (colour) => colour === 'skin'), material: plain, colours: spots.map(({ skin }) => skin) },
      { name: 'knight-face', geometry: face.translate(0, FACE.y, FACE.z), material: patch.mesh.material as Material },
    ]);
    for (const mesh of this.group.children) if (mesh.name === 'castle-show:knight-face') mesh.renderOrder = patch.mesh.renderOrder;
    this.arms = new Copies(this.group, this.armAt, [{ name: 'knight-arm', geometry: showPart('arm', () => true), material: paint }]);
  }

  /** At `elapsed` seconds, with somebody's eye at `eye` (world): the ones in `seen`. */
  pose(elapsed: number, eye: Vector3, seen: Seen): void {
    this.place(elapsed, eye);
    this.bodies.pose(this.bodyAt, seen);
    this.arms.pose(this.armAt, seen);
  }

  /** Where each body and arm is. With nobody by they face the way they stand. */
  private place(elapsed: number, eye: Vector3 | null): void {
    if (eye) worldToCastle(eye, _eye);
    this.spots.forEach((spot, i) => {
      const dx = eye ? _eye.x - spot.x : 0;
      const dz = eye ? _eye.z - spot.z : 0;
      const turn = eye ? clamp(angleDelta(spot.yaw, Math.atan2(dx, dz)), -TURNS, TURNS) : 0;
      const hard = eye ? clamp(NEAR / Math.max(NEAR, Math.hypot(dx, dz)), 0.5, 1) : 0.5;
      const beat = elapsed * 9 + i * 1.7;
      const body = this.bodyAt[i]!.copy(this.stood[i]!).multiply(_turn.makeRotationY(spot.yaw + turn));
      // A little spring in the knees, twice to each wave.
      body.multiply(_turn.makeTranslation(0, Math.abs(Math.sin(beat / 2)) * 0.05 * hard, 0));
      this.armAt[i]!.copy(body).multiply(SHOULDER).multiply(_turn.makeRotationZ(-0.12 + Math.sin(beat) * 0.42 * hard));
    });
  }
}

/** Upright at a castle-local spot, bent as the castle is, `size` times as big: in the frame `toRoot` goes to. */
export function standing(at: Vector3, size: number, toRoot: Matrix4): Matrix4 {
  return new Matrix4().compose(castleToWorld(at, new Vector3()), castleQuaternionAt(at, new Quaternion()), new Vector3(size, size, size)).premultiply(toRoot);
}

const _eye = new Vector3();
const _turn = new Matrix4();

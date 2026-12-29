import { Color, Group, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { createFacePatch } from '../../../art/style/faces';
import { toonMaterial } from '../../../art/style/materials';
import { NOT_IN_SHADOW_MAP } from '../../../core/detail';
import { angleDelta, clamp } from '../../../core/mathUtils';
import { castleQuaternionAt, castleToWorld, worldToCastle } from '../layout';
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
  private readonly bodies: readonly InstancedMesh[];
  private readonly arms: readonly InstancedMesh[];

  constructor(spots: readonly KnightSpot[], glow: number, toRoot: Matrix4) {
    this.group.name = 'castle-show:knights';
    this.spots = spots;
    this.stood = spots.map(({ x, y, z }) => {
      const at = new Vector3(x, y, z);
      return new Matrix4().compose(castleToWorld(at, new Vector3()), castleQuaternionAt(at, new Quaternion()), new Vector3(KNIGHT_SIZE, KNIGHT_SIZE, KNIGHT_SIZE)).premultiply(toRoot);
    });
    const paint = toonMaterial(0xffffff, { vertexColors: true, glow });
    const plain = toonMaterial(0xffffff, { glow });
    const make = (what: string, geometry: BufferGeometry, material: Material): InstancedMesh => {
      const mesh = new InstancedMesh(geometry, material, spots.length);
      mesh.name = `castle-show:${what}`;
      mesh.userData[NOT_IN_SHADOW_MAP] = true;
      // One room, all of it drawn or none (`RoomSight`).
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };
    const body = make('knight', showPart('knight', (colour) => colour !== 'cloth' && colour !== 'skin'), paint);
    const cloth = make('knight-cloth', showPart('knight', (colour) => colour === 'cloth'), plain);
    const skin = make('knight-skin', showPart('knight', (colour) => colour === 'skin'), plain);
    spots.forEach((spot, i) => {
      cloth.setColorAt(i, _colour.set(spot.cloth));
      skin.setColorAt(i, _colour.set(spot.skin));
    });
    const patch = createFacePatch({ radius: FACE.radius, size: 256, mouth: 'bigSmile', eyeGap: 0.36, spreadX: 1.75, spreadY: 1.75, tilt: 0.02 });
    const face = make('knight-face', patch.mesh.geometry.translate(0, FACE.y, FACE.z), patch.mesh.material as Material);
    face.renderOrder = patch.mesh.renderOrder;
    this.bodies = [body, cloth, skin, face];
    this.arms = [make('knight-arm', showPart('arm', () => true), paint)];
    this.pose(0, null);
  }

  /** At `elapsed` seconds, with somebody's eye at `eye` (world), or nobody by. */
  pose(elapsed: number, eye: Vector3 | null): void {
    if (eye) worldToCastle(eye, _eye);
    this.spots.forEach((spot, i) => {
      const dx = eye ? _eye.x - spot.x : 0;
      const dz = eye ? _eye.z - spot.z : 0;
      const turn = eye ? clamp(angleDelta(spot.yaw, Math.atan2(dx, dz)), -TURNS, TURNS) : 0;
      const hard = eye ? clamp(NEAR / Math.max(NEAR, Math.hypot(dx, dz)), 0.5, 1) : 0.5;
      const beat = elapsed * 9 + i * 1.7;
      _body.copy(this.stood[i]!).multiply(_turn.makeRotationY(spot.yaw + turn));
      // A little spring in the knees, twice to each wave.
      _body.multiply(_turn.makeTranslation(0, Math.abs(Math.sin(beat / 2)) * 0.05 * hard, 0));
      for (const mesh of this.bodies) mesh.setMatrixAt(i, _body);
      _arm.copy(_body).multiply(SHOULDER).multiply(_turn.makeRotationZ(-0.12 + Math.sin(beat) * 0.42 * hard));
      for (const mesh of this.arms) mesh.setMatrixAt(i, _arm);
    });
    for (const mesh of [...this.bodies, ...this.arms]) mesh.instanceMatrix.needsUpdate = true;
  }
}

const _eye = new Vector3();
const _colour = new Color();
const _body = new Matrix4();
const _arm = new Matrix4();
const _turn = new Matrix4();

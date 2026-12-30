import { Group, Matrix4, Quaternion, SphereGeometry, Vector3, type Material } from 'three';
import { createFacePatch } from '../../../art/style/faces';
import { toonMaterial } from '../../../art/style/materials';
import { angleDelta, clamp, smoothstep } from '../../../core/mathUtils';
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
/** His arm at his side, radians round from up by his head; and how much of the way up it goes in a second. */
const AT_REST = 2.72;
const LIFTS = 3;
/** …and comes down again. */
const DROPS = 6;

/**
 * **The knights who wave.** All of them are one body, one arm and one face, each
 * drawn once for the lot. Each stands quite still, his arm at his side, until somebody
 * stops at him or comes up to him ({@link update}): then he turns to look at
 * them and waves, and is still again as they go on (Jim, 30 December 2026: *"they wave
 * when paused on, not all the time"*).
 */
export class Knights {
  readonly group = new Group();
  private readonly spots: readonly KnightSpot[];
  private readonly stood: readonly Matrix4[];
  private readonly bodies: Copies;
  private readonly arms: Copies;
  /** Where each one's body and his waving arm are, in the root's frame. */
  readonly bodyAt: readonly Matrix4[];
  readonly armAt: readonly Matrix4[];

  /** How far up each one's arm is, 0 to 1, and how far into his wave he is. */
  readonly up: Float32Array;
  private readonly beat: Float32Array;

  constructor(spots: readonly KnightSpot[], toRoot: Matrix4) {
    this.group.name = 'castle-show:knights';
    this.spots = spots;
    this.up = new Float32Array(spots.length);
    this.beat = new Float32Array(spots.length);
    this.stood = spots.map(({ x, y, z }) => standing(new Vector3(x, y, z), KNIGHT_SIZE, toRoot));
    this.bodyAt = spots.map(() => new Matrix4());
    this.armAt = spots.map(() => new Matrix4());
    this.place(null);
    const paint = toonMaterial(0xffffff, { vertexColors: true });
    const plain = toonMaterial(0xffffff);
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

  /** The one nearest to `at` (castle-local), and how far off he is along the floor. */
  nearest(at: Vector3): { readonly knight: number; readonly away: number } {
    let knight = 0;
    let away = Infinity;
    this.spots.forEach(({ x, z }, i) => {
      const off = Math.hypot(at.x - x, at.z - z);
      if (off < away) (away = off), (knight = i);
    });
    return { knight, away };
  }

  /** Once a frame: which of them wave. */
  update(dt: number, waves: readonly boolean[]): void {
    this.spots.forEach((_, i) => {
      const up = clamp(this.up[i]! + (waves[i] ? LIFTS : -DROPS) * dt, 0, 1);
      this.up[i] = up;
      this.beat[i] = up > 0 ? this.beat[i]! + dt * 9 : 0;
    });
  }

  /** With somebody's eye at `eye` (world): the ones in `seen`. */
  pose(eye: Vector3, seen: Seen): void {
    this.place(eye);
    this.bodies.pose(this.bodyAt, seen);
    this.arms.pose(this.armAt, seen);
  }

  /** Where each body and arm is. One who is not waving faces the way he stands. */
  private place(eye: Vector3 | null): void {
    if (eye) worldToCastle(eye, _eye);
    this.spots.forEach((spot, i) => {
      const up = smoothstep(0, 1, this.up[i]!);
      const turn = eye ? clamp(angleDelta(spot.yaw, Math.atan2(_eye.x - spot.x, _eye.z - spot.z)), -TURNS, TURNS) * up : 0;
      const beat = this.beat[i]!;
      const body = this.bodyAt[i]!.copy(this.stood[i]!).multiply(_turn.makeRotationY(spot.yaw + turn));
      // A little spring in the knees, twice to each wave.
      body.multiply(_turn.makeTranslation(0, Math.abs(Math.sin(beat / 2)) * 0.05 * up, 0));
      this.armAt[i]!.copy(body).multiply(SHOULDER).multiply(_turn.makeRotationZ(AT_REST + (Math.sin(beat) * 0.42 - 0.12 - AT_REST) * up));
    });
  }
}

/** Upright at a castle-local spot, bent as the castle is, `size` times as big: in the frame `toRoot` goes to. */
export function standing(at: Vector3, size: number, toRoot: Matrix4): Matrix4 {
  return new Matrix4().compose(castleToWorld(at, new Vector3()), castleQuaternionAt(at, new Quaternion()), new Vector3(size, size, size)).premultiply(toRoot);
}

const _eye = new Vector3();
const _turn = new Matrix4();

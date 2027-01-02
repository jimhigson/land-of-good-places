import type { WaterBody } from '../parkWater/ParkWater';
import type { Object3D, Group, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { InteractZone } from '../interact';
import type { RideLift } from '../lift/RideLift';
import type { SlidingLine } from '../flume/petSlides';
import type { GameSystem } from '../../core/types';
import type { NpcCharacter } from '../../entities/npc/NpcCharacter';
import type { Player } from '../../entities/Player';
import type { Actor, ParkPlayers } from '../players';

/**
 * **What the two big rides (#1073) have in common**, and all that the park and
 * `Game` know of either: a car or a train that runs one fixed course round its
 * own plot, a station she boards from, and the views the ride cuts between.
 */

/** The space a full car sweeps, in its own frame: out from the middle of the track, up over a child's head, and under it; and how far ahead of the car's middle the first one reaches, nose and all. */
export interface RideEnvelope {
  readonly halfWidth: number;
  readonly ahead: number;
  readonly above: number;
  readonly below: number;
}

/** Where a car is on its course, in the ride's own frame. */
export interface CoursePose {
  readonly position: Vector3;
  /** The car's whole turn: +Z the way it goes, +Y up for whoever sits in it. */
  readonly turn: Quaternion;
}

/** A closed course a car runs by the clock: the same run every time. */
export interface RideCourse {
  readonly length: number;
  /** Seconds once round, from leaving the station to standing in it again. */
  readonly seconds: number;
  /** How far round the car's middle is after `time` seconds. */
  distanceAt(time: number): number;
  /** Its speed there, m/s. */
  speedAt(distance: number): number;
  /** Writes the pose at `distance` (any number: it wraps). */
  poseAt(distance: number, into: CoursePose): void;
}

/** The three views Jim asked the rides to alternate between (25 Dec 2026). */
export type ShotView = 'eyes' | 'her' | 'outside';

/** One view of the ride, from `from` metres along the course until the next begins. */
export interface RideShot {
  readonly from: number;
  readonly view: ShotView;
  /** `'outside'`: where the camera stands, in the ride's own frame. */
  readonly eye?: readonly [number, number, number];
  /** `'outside'`: how many metres of the scene are held across the train, by the lens. */
  readonly across?: number;
}

/** What `Game` is told when the view cuts: whether she is to be seen in it. */
export type ShotCut = (showsHer: boolean) => void;

/** A big ride, as the park and `Game` see it. */
export interface ThrillRideSystem extends GameSystem {
  /** Its solids are built under this owner too (`Physics.ownedBy`). */
  readonly name: string;
  readonly group: Group;
  /** The one camera the whole ride is seen through; the cuts are the ride's own. */
  readonly camera: PerspectiveCamera;
  readonly isRiding: boolean;
  /** True while the view shows her from outside, so she must be drawn. */
  readonly showsHer: boolean;
  /** No shot but through her own eyes, while she takes a selfie. */
  eyesOnly: boolean;
  readonly lift: RideLift;
  onRideChange: ((riding: boolean) => void) | null;
  onCut: ShotCut | null;
  /** What she rides in, for its picture on the map. */
  readonly vehicle: Object3D;
  /** All that goes round the track. */
  readonly cars: readonly Object3D[];
  /** The first car of every train. */
  readonly frontCars: readonly Object3D[];
  /** Its water, for the park's one owner of what water reflects. */
  readonly waters?: readonly WaterBody[];
  attachPlayer(player: Player): void;
  attachPlayers?(players: ParkPlayers): void;
  /** The log flume's fall, which she may also slide down on foot: her pets behind her, and who to tell as it takes her. */
  attachPets?(pets: SlidingLine): void;
  onSwept?: () => void;
  /** Everybody else on it: once a frame, after {@link GameSystem.update} and before the crowd's own. */
  carryRiders(crowd: readonly NpcCharacter[], dt: number): void;
  resize(width: number, height: number): void;
  interactZones(by?: Actor): InteractZone[];
  /** The ride's deep link: stood on its platform and into the next car. */
  requestBoard(by?: Actor): boolean;
  /** "Let me off": back on the platform at once. */
  endRide(): void;
  /** Points all round it, in the world, as wide as a car and as high as a rider's head: what anything flying over the park keeps off. */
  tops(): readonly Vector3[];
  /**
   * Points all through the room its cars take: their floors as well as their
   * tops, which lean in off the track on a banked bend, and out to the nose,
   * which swings wide of it. Nobody comes down under these.
   */
  sweptRoom(): readonly Vector3[];
  readonly envelope: RideEnvelope;
  /** A car's place every `step` metres round, in the world: with {@link envelope}, the air the ride needs. */
  sweep(step: number): readonly CoursePose[];
  /** Where each view from outside stands, in the world. */
  cameraStands(): readonly Vector3[];
  /** The feet of its platform's street lamps, in the world. */
  lampFeet(): Vector3[];
  /** Where the park map draws it. */
  stationAt(): { readonly x: number; readonly z: number };
  dispose(): void;
}

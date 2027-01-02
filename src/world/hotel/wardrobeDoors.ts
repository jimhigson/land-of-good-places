import type { BufferGeometry, Mesh } from 'three';
import { smoothstep } from '../../core/mathUtils';
import type { Mover, Physics, Solid } from '../../physics/Physics';
import { SUITE, SUITE_WARDROBE, SUITE_WARDROBE_APRON, SUITE_WARDROBE_DOOR_REACH, SUITE_WARDROBE_FRONT_Z, type SUITE_WARDROBE_STAND } from './layout';

/**
 * **Her wardrobe's two doors**: shut while nobody uses it, open as she comes
 * up to it, and shut again behind her once she has walked out.
 *
 * Jim, 29 December 2026: *"the doors should open and close as you use it"*.
 *
 * They ask only where she is, so it is the same however she comes or goes: on
 * foot, stood inside by `/wardrobe`, done with the button, Escape or a pad's B,
 * or taken away in the middle.
 *
 * **They never touch anybody.** A door turns only while nobody stands where it
 * sweeps, and shuts only while nobody is inside; otherwise it waits.
 *
 * **Solid where drawn.** Shut and turning, each is a solid that turns with it.
 * Open, it is one that stands still, which her route map knows of (it knows
 * nothing of what moves): a tap inside walks her round an open door, and a shut
 * one, which opens as she comes, is no wall to it.
 */

/** How long a door takes to swing, seconds: open before her camera has set off towards it. */
export const WARDROBE_SWING_SECONDS = 0.45;
/**
 * How far outside the walk-in band's front, and to the side of the case, she is
 * as they open. With `LEAVES_BY` it is short of where she is left when she has
 * walked out ({@link SUITE_WARDROBE_STAND}), so they shut behind her there.
 */
const COMES_WITHIN = 0.6;
const SIDE_WITHIN = 0.5;
/** They shut once she is this much further off than that. */
const LEAVES_BY = 0.15;
/** Room left round a door's sweep. */
const CLEAR = 0.1;

const HALF_W = SUITE_WARDROBE.width / 2;
const MID_X = SUITE.originX + SUITE_WARDROBE.x;
const FRONT_Z = SUITE.originZ + SUITE_WARDROBE_FRONT_Z;

export class WardrobeDoors {
  private readonly physics: Physics;
  private readonly doors: readonly [Mesh, Mesh];
  private readonly turning: readonly Mover[];
  private readonly stood: readonly Solid[];
  /** 0 shut, 1 open. */
  private at = 0;
  private wanted = false;
  private met = false;

  /** `inside` is the case they hang on, which never moves; `what` is what their solids say they are. */
  constructor(physics: Physics, doors: readonly [Mesh, Mesh], inside: Mesh, what: string) {
    this.physics = physics;
    this.doors = doors;
    this.stood = doors.map((door, i) => {
      door.rotation.y = openTurn(i);
      door.updateMatrix();
      return physics.solidPart(inside, (door.geometry as BufferGeometry).clone().applyMatrix4(door.matrix), 'mesh', what, { off: true });
    });
    this.pose();
    this.turning = doors.map((door) => physics.movingSolid(door, 'mesh', what));
  }

  /** How far open they stand, 0 to 1. */
  get open(): number {
    return this.at;
  }

  /**
   * One frame. `children` is where each child in the room stands, in the
   * world: they open for any one of them, so they never shut on a child in
   * it because another stands nearer, outside and off to one side.
   */
  update(dt: number, children: readonly Readonly<{ x: number; z: number }>[]): void {
    this.wanted = wardrobeWanted(children, this.wanted);
    const goal = this.wanted ? 1 : 0;
    if (this.at !== goal && !this.inTheWay()) {
      const step = reducedMotion() ? 1 : dt / WARDROBE_SWING_SECONDS;
      this.at = goal > this.at ? Math.min(1, this.at + step) : Math.max(0, this.at - step);
      this.pose();
    }
    this.settle();
  }

  /** Open or shut, now: for her put straight inside, and a check that walks a body in without playing the frames before it. */
  set(open: boolean): void {
    this.at = open ? 1 : 0;
    this.wanted = open;
    this.pose();
    this.physics.flush();
    this.settle();
    this.physics.notePlaced();
  }

  private pose(): void {
    const turn = smoothstep(0, 1, this.at);
    this.doors.forEach((door, i) => {
      door.rotation.y = openTurn(i) * turn;
    });
  }

  /** Open they stand still; shut and turning, they move. */
  private settle(): void {
    const open = this.at === 1;
    for (const { collider } of this.stood) if (collider && collider.isEnabled() !== open) collider.setEnabled(open);
    for (const mover of this.turning) this.physics.setMoverEnabled(mover, !open);
  }

  /** Is anybody where a door would sweep, or, to shut them, inside? */
  private inTheWay(): boolean {
    const front = SUITE_WARDROBE_DOOR_REACH + CLEAR;
    const back = this.wanted ? 0 : -(SUITE_WARDROBE.depth - SUITE_WARDROBE.panel);
    this.met = false;
    this.physics.moversIn(MID_X, 1.2, FRONT_Z + (front + back) / 2, HALF_W, 1.1, (front - back) / 2, this.meet);
    return this.met;
  }

  private readonly meet = (collider: Parameters<Physics['moverOf']>[0]): void => {
    const mover = this.physics.moverOf(collider);
    if (!mover || !this.turning.includes(mover)) this.met = true;
  };
}

/**
 * Whether the doors are for a child standing at `her`, in the world: inside
 * it, or in front of it within reach. `open`: they are wanted open already,
 * and she must be a little further off before they are not.
 */
export function wardrobeOpensFor(her: Readonly<{ x: number; z: number }>, open: boolean): boolean {
  const x = Math.abs(her.x - MID_X);
  const z = her.z - FRONT_Z;
  const more = open ? LEAVES_BY : 0;
  return x < HALF_W + SIDE_WITHIN + more && z > -SUITE_WARDROBE.depth && z < SUITE_WARDROBE_DOOR_REACH + SUITE_WARDROBE_APRON + COMES_WITHIN + more;
}

/** Whether they are wanted open: {@link wardrobeOpensFor} any of `children`. */
export function wardrobeWanted(children: readonly Readonly<{ x: number; z: number }>[], open: boolean): boolean {
  for (let i = 0; i < children.length; i += 1) if (wardrobeOpensFor(children[i]!, open)) return true;
  return false;
}

/** The leaf to the west swings out one way and the one to the east the other, each a quarter turn. */
const openTurn = (i: number): number => (i === 0 ? -1 : 1) * (Math.PI / 2);

const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

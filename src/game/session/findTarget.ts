import { SPACE_GARDEN, type SpaceId } from '../../world/spaces';

/** A point in the world, as everything here reads one. */
interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** A child as the finder needs her: where she is, and which space that is. */
export interface Findable {
  readonly space: SpaceId;
  readonly position: Point;
}

/** What the finder asks of the park. Each answer is its owner's own: nothing here knows where a door is. */
export interface FindWays {
  /** The park side of the front door of the building `space` is in, or null where it has none (`World.buildingOf(space)?.wayOut()`). */
  wayOut(space: SpaceId): Point | null;
  /** In room `from`, the doorway that leads towards `to`, or null (`world/doorToward.ts`). */
  doorToward(from: SpaceId, to: SpaceId): Point | null;
}

/** What the badge at the edge of a half points at. */
export interface FindTarget {
  x: number;
  y: number;
  z: number;
  /** The other child herself, or the door to go through to reach her. */
  kind: 'child' | 'door';
}

/** How far up her body the badge points, metres: her middle, not her feet. */
export const FIND_BODY_HEIGHT = 1;

/**
 * **What a child is pointed at, to find the other.** Jim, 1 Jan 2027: *"Each
 * half has an arrow at its edge towards the other player. Indoors the arrow
 * points at the door of the building she is in."*
 *
 * - The two in the same space: the other child, a metre up her body.
 * - I am out in the park and she is in a room: the park side of the front
 *   door of the building she is in.
 * - I am in a room and she is somewhere else: the doorway of my own room
 *   that leads her way.
 * - Where no door is known: nothing, and no badge. Never a guess.
 *
 * Into `out`, which is returned; null for nothing.
 */
export function findTarget(me: Findable, other: Findable, ways: FindWays, out: FindTarget): FindTarget | null {
  if (me.space === other.space) {
    out.x = other.position.x;
    out.y = other.position.y + FIND_BODY_HEIGHT;
    out.z = other.position.z;
    out.kind = 'child';
    return out;
  }
  const door = me.space === SPACE_GARDEN ? ways.wayOut(other.space) : ways.doorToward(me.space, other.space);
  if (!door) return null;
  out.x = door.x;
  out.y = door.y + FIND_BODY_HEIGHT;
  out.z = door.z;
  out.kind = 'door';
  return out;
}

/**
 * {@link findTarget}, with the door remembered for as long as the two stay
 * in the spaces they are in: a way out is asked of the ground
 * (`wayOut` makes a physics query), and the badge asks every frame. One for
 * each child who is looking.
 */
export class TargetFinder {
  private readonly out: FindTarget = { x: 0, y: 0, z: 0, kind: 'child' };
  private mine: SpaceId | null = null;
  private hers: SpaceId | null = null;
  private door: Point | null = null;
  private readonly remembered: FindWays;

  constructor(ways: FindWays) {
    const fresh = (me: SpaceId, her: SpaceId): void => {
      if (me === this.mine && her === this.hers) return;
      this.mine = me;
      this.hers = her;
      const door = me === SPACE_GARDEN ? ways.wayOut(her) : ways.doorToward(me, her);
      // A copy: the owner's answer may be an object it writes again.
      this.door = door ? { x: door.x, y: door.y, z: door.z } : null;
    };
    this.remembered = {
      wayOut: (her) => (fresh(SPACE_GARDEN, her), this.door),
      doorToward: (me, her) => (fresh(me, her), this.door),
    };
  }

  /** What `me` is pointed at to find `other`, or null. The answer is this finder's own object, written again at each asking. */
  find(me: Findable, other: Findable): FindTarget | null {
    return findTarget(me, other, this.remembered, this.out);
  }
}

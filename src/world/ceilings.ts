import { KID_HEIGHT } from '../art/models/kidHeight';
import { JUMP_APEX_HEIGHT } from '../entities/Player';
import type { Collider, Physics } from '../physics/Physics';

/**
 * **A ceiling for every interior — one solid nobody draws, from one owner.**
 *
 * Jim, 10 December 2026, asked why the hotel's corridor had no ceiling when a
 * jump from between the ears of a pet statue took her onto the room's 3 m wall
 * top and off it onto the slab outside, a place she could not get back from:
 * *"why does that room not have a ceiling? I think having a ceiling in all
 * rooms solves this and others (not rendered)"*. A room with a ceiling has no
 * wall top to stand on, whatever is built beside the wall, now or later — the
 * rule holds without every prop having to be kept out of a jump's reach of
 * every wall.
 *
 * Every interior calls {@link addCeiling} once, when its solids are all in,
 * with its own footprint, its own floor and its own wall top, read off its own
 * layout; nothing here is a number of any room's. It is **not rendered** — the
 * camera looks down into the room through it — and it is named
 * `<room> ceiling (not drawn)`, the census's cue (`ARCHITECTURE.md`,
 * "Invisible blockers").
 *
 * ### How high
 *
 * Three things bind, and the first two bound it from below:
 *
 * 1. **Nothing she does from the floor, or from furniture she is meant to use,
 *    touches it.** A piece of furniture is something she can be put on by one
 *    jump ({@link JUMP_APEX_HEIGHT}); a jump from its top puts her head at
 *    `top + KID_HEIGHT + JUMP_APEX_HEIGHT`. The floor jump puts it at
 *    `KID_HEIGHT + JUMP_APEX_HEIGHT`, which is under that. (That is the rule's
 *    promise for furniture one jump high, no more: `check:solids`' clause 14
 *    prints, per ceiling, how far her hat reaches from the highest place the
 *    census stood her, and in several hotel rooms and the library that is
 *    through the slab — a head-bump from a chain of furniture, not from the
 *    floor.)
 * 2. **It cuts through nothing in the room.** It stands over the wall tops and
 *    over every solid in its footprint: the room is asked, by the physics world
 *    itself, whether the slab at that height would be inside anything, and it is
 *    lifted over whatever it would (a doorway frame that stands over the wall,
 *    a hall's palms). A room whose solids reach so high that the next bound
 *    cannot hold is refused here, with the offender and the numbers.
 * 3. **She does not fit standing on a wall top.** Less than her own height
 *    ({@link KID_HEIGHT}) over the wall's top, so a body that got there has no
 *    room for itself, nor a place to be put: the wall top is not somewhere.
 *
 * ### Solids the slab may pass through
 *
 * Rule 2 lifts the slab over every solid, which is the right answer for anything she can touch. One room cannot meet it: the reptile house's
 * three greenhouse ribs arch over its hall to a height the wall rule forbids a slab to clear. For that a plan may name, in
 * {@link CeilingPlan.outOfReach}, **a drawn solid the slab is allowed through because the part of it inside the slab is out of her reach** — and
 * give the reason. It is the explicit exception, one name at a time, never a pattern, and it is only honest while her reach is under the slab.
 * Her reach is not a number typed here: it is how high her hat gets from the floor and from anything she can stand on (a jump onto it, then a
 * jump from it: {@link ceilingReach}, for furniture one jump high), and where a room has something she walks up that is taller than that
 * (Noodle's coils), it is what **the census measures** — `check:solids`' ceiling clause stands her on every place she can get to under every
 * ceiling and asks her hat's highest reach of each. The slab then stands as high as the wall rule allows ({@link CeilingPlan.asHighAsAllowed}),
 * so the room under it is the most she can have.
 */
export const CEILING_SUFFIX = 'ceiling (not drawn)';

/**
 * **The head-bump ruling** — Jim, 10 December 2026, told that from the highest place the census stands her in five hotel rooms and the library's
 * reading room a jump puts her hat through their slabs (clause 14: 0.2 to 0.8 m): *"Accept the bump"*. Not taller walls, not lower furniture:
 * those rooms' slabs stand as high as their wall rule allows ({@link CeilingPlan.asHighAsAllowed}, with this as the reason) so the bump is as small
 * as it can be, and `check:solids` clause 14 still says on stderr how big it is, quoting this.
 */
export const HEAD_BUMP_RULING = 'Jim, 10 Dec 2026, of her hat meeting the slab on a jump from the highest place she can reach: "Accept the bump"';

/** How thick the slab is: more than the longest a fast body can move in a frame, so nothing is carried through it. */
export const CEILING_THICKNESS = 1.0;

/** The slab's underside stands this far over what it is lifted over, metres: no more than a skin, so a wall top has no room under it. */
const CEILING_SEAT = 0.01;

/** Her hat clears a ceiling by this much on a jump from furniture, metres. */
export const CEILING_HAT_CLEARANCE = 0.1;

/** How a lifted ceiling climbs, metres a try. */
const CEILING_CLIMB = 0.05;

/**
 * **One interior's ceiling.**
 *
 * `min*`/`max*` are the footprint in the world, which is its own layout's —
 * the floor plate or the outer face of its walls, whichever reaches further, and
 * a lift alcove poking out of it. `floorY` is the floor she walks on, `wallTop`
 * the tallest wall's top **over** it.
 */
export interface CeilingPlan {
  /** The room's name, for the solid's: `the hotel's corridor`. */
  readonly space: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly floorY: number;
  readonly wallTop: number;
  /**
   * What moves through the room's air and is not a solid at the moment it is asked — an owl's cruise and her height: the
   * ceiling's underside is at least this far over the floor. Optional.
   */
  readonly atLeast?: number;
  /**
   * **The slab stands as high as the wall rule lets it** ({@link ceilingWallBound}) instead of as low as the other rules let it, and this is
   * why: the room has something she walks up that is taller than furniture one jump high (the reptile hall's Noodle), or a ruling accepts that her
   * hat meets a low slab ({@link HEAD_BUMP_RULING}) — either way her hat comes closer to a low slab than {@link ceilingReach} says, and a high one
   * makes the bump as small as the walls let it be. `check:solids`' ceiling clause is what measures it. Optional.
   */
  readonly asHighAsAllowed?: string;
  /**
   * **Drawn solids the slab may pass through, by name** (`Physics.infoOf(...).what`), each with the reason it is out of her reach. Anything
   * else the slab would be inside is lifted over, as always. Optional; see "Solids the slab may pass through" above.
   */
  readonly outOfReach?: readonly CeilingAllowance[];
}

/** A drawn solid a ceiling is allowed through, and why: see {@link CeilingPlan.outOfReach}. */
export interface CeilingAllowance {
  /** The solid's name in the physics world. */
  readonly what: string;
  /** Why the part of it inside the slab is out of her reach: the measurement or the ruling. */
  readonly why: string;
}

/** What a ceiling came to: where its underside stands, and what holds it there. */
export interface Ceiling {
  /** The room's name ({@link CeilingPlan.space}). */
  readonly space: string;
  readonly collider: Collider;
  /** The underside, in the world. */
  readonly underside: number;
  /** The underside over the floor. */
  readonly over: number;
  /** The most it can be over the floor and still leave her no room to stand on a wall top. */
  readonly most: number;
  /** The last thing it was lifted over, if it was lifted: the solid's name. */
  readonly liftedOver: string | null;
  /** The allowed solids ({@link CeilingPlan.outOfReach}) the slab passes through, by name: the ones it would otherwise have been lifted over. */
  readonly passesThrough: readonly string[];
  /** Why the slab stands as high as its walls allow ({@link CeilingPlan.asHighAsAllowed}), or `null` if it does not. */
  readonly raisedBecause: string | null;
}

/**
 * **How high her hat gets over a room's floor**, from the floor and from furniture she is meant to use: a jump onto it (it is one jump high), her
 * height, and a jump off it.
 */
export function ceilingReach(): number {
  return JUMP_APEX_HEIGHT + KID_HEIGHT + JUMP_APEX_HEIGHT;
}

/** The lowest the underside may be over the floor, from furniture she is meant to use: a jump onto it and a jump off it, and her hat. */
export function ceilingFloorBound(): number {
  return ceilingReach() + CEILING_HAT_CLEARANCE;
}

/** The highest the underside may be over the floor: so little over a wall top that she does not fit on it. */
export function ceilingWallBound(wallTop: number): number {
  return wallTop + KID_HEIGHT - CEILING_HAT_CLEARANCE;
}

/**
 * **Puts a room's ceiling in** — see {@link CEILING_SUFFIX}. Call it when the
 * room's solids are all in the physics world, because it lifts the slab over
 * whatever stands in it; throws, naming the room and the numbers, if the room
 * cannot have one ({@link ceilingWallBound}).
 */
export function addCeiling(physics: Physics, plan: CeilingPlan): Ceiling {
  physics.flush();
  const halfX = (plan.maxX - plan.minX) / 2;
  const halfZ = (plan.maxZ - plan.minZ) / 2;
  const centreX = (plan.minX + plan.maxX) / 2;
  const centreZ = (plan.minZ + plan.maxZ) / 2;
  const slab = new physics.R.Cuboid(halfX, CEILING_THICKNESS / 2, halfZ);
  const spin = { x: 0, y: 0, z: 0, w: 1 };
  const most = ceilingWallBound(plan.wallTop);
  const allowed = new Set((plan.outOfReach ?? []).map((allowance) => allowance.what));
  let over = Math.max(plan.wallTop + CEILING_SEAT, ceilingFloorBound(), plan.atLeast ?? 0, plan.asHighAsAllowed !== undefined ? most : 0);
  let liftedOver: Ceiling['liftedOver'] = null;
  let passesThrough = new Set<string>();
  // Lifted over whatever the slab would be inside, a try at a time.
  for (;;) {
    let blocker: Collider | null = null;
    passesThrough = new Set();
    physics.world.intersectionsWithShape(
      { x: centreX, y: plan.floorY + over + CEILING_THICKNESS / 2, z: centreZ },
      spin,
      slab,
      (collider) => {
        const name = physics.infoOf(collider)?.what;
        if (name !== undefined && allowed.has(name)) {
          // Named as out of her reach: the slab goes through it. On to the next thing in the slab.
          passesThrough.add(name);
          return true;
        }
        blocker = collider;
        return false;
      },
      physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
    );
    if (blocker === null) break;
    const what = physics.infoOf(blocker)?.what ?? '(unnamed)';
    liftedOver = what;
    over += CEILING_CLIMB;
    if (over > most) {
      throw new Error(
        `addCeiling: the ${plan.space} cannot have a ceiling: '${what}' stands in the slab at ${over.toFixed(2)} m over the floor, and the most it can be over the floor is ${most.toFixed(2)} m ` +
          `(wall top ${plan.wallTop.toFixed(2)} + KID_HEIGHT ${KID_HEIGHT} − ${CEILING_HAT_CLEARANCE}), so that she has no room to stand on the wall top; the least is ${ceilingFloorBound().toFixed(2)} m (jump, jump, hat)`,
      );
    }
  }
  if (over > most) {
    throw new Error(`addCeiling: the ${plan.space} cannot have a ceiling: its floor bound ${over.toFixed(2)} m is over its wall bound ${most.toFixed(2)} m (wall top ${plan.wallTop.toFixed(2)})`);
  }
  const collider = physics.addStatic(
    physics.R.ColliderDesc.cuboid(halfX, CEILING_THICKNESS / 2, halfZ).setTranslation(centreX, plan.floorY + over + CEILING_THICKNESS / 2, centreZ),
    `${plan.space} ${CEILING_SUFFIX}`,
  );
  const ceiling: Ceiling = { space: plan.space, collider, underside: plan.floorY + over, over, most, liftedOver, passesThrough: [...passesThrough], raisedBecause: plan.asHighAsAllowed ?? null };
  made.set(collider, ceiling);
  return ceiling;
}

/** Every ceiling {@link addCeiling} made, by its collider: what a check that finds a ceiling in the physics world asks what it came to. */
const made = new WeakMap<Collider, Ceiling>();

/** What `collider` came to, if it is a ceiling {@link addCeiling} made; `undefined` for any other solid. */
export function ceilingOf(collider: Collider): Ceiling | undefined {
  return made.get(collider);
}

/** The world height of a ceiling collider's underside (a collider {@link addCeiling} made). */
export function ceilingUnderside(collider: Collider): number {
  return collider.translation().y - (collider.halfExtents()?.y ?? CEILING_THICKNESS / 2);
}

/** The name of `space`'s ceiling solid in the physics world. */
export function ceilingName(space: string): string {
  return `${space} ${CEILING_SUFFIX}`;
}

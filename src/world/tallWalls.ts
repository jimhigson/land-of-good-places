import { Matrix4, Quaternion, Vector3 } from 'three';
import { KID_HEIGHT } from '../art/models/kidHeight';
import { JUMP_APEX_HEIGHT } from '../entities/Player';
import { isStill, worldShape } from '../physics/colliderOutline';
import type { Collider, Physics } from '../physics/Physics';

/**
 * **A room's walls go on up, unseen — one solid nobody draws, from one owner.**
 *
 * Jim, 10 December 2026, of the hotel corridor, where a jump from between the
 * ears of a pet statue took her onto the room's 3 m wall top and off it onto a
 * slab outside that she could not get back from: *"let's say that the walls are
 * very tall then, and only the bottom part is rendered, and no ceiling"* —
 * and, of how it must look: *"rendering should be the same as now, but invisible
 * walls above that extend up to very high"*. (He had first said *"I think
 * having a ceiling in all rooms solves this and others"*; a ceiling put a lid on
 * every jump from the highest place in a room, which a wall does not.)
 *
 * A wall with no top she can reach has no top to stand on, whatever is built
 * beside it, now or later: the rule holds without every prop having to be kept
 * out of a jump's reach of every wall. Every interior calls {@link addTallWalls}
 * once, when its solids are all in, with the plan of **its own walls' runs**
 * — each wall's line, the doorways in it **included**, so a door keeps its wall
 * over it and is the only way out — read off the same numbers that build them.
 * What stands over the drawn walls is not rendered and is named
 * `<room> tall wall (not drawn)`, the census's cue (`ARCHITECTURE.md`,
 * "Invisible blockers").
 *
 * ### How tall
 *
 * Over the highest solid in the room's footprint — the highest place she can
 * possibly stand — by her height and a jump and a margin
 * ({@link tallWallRise}). She can stand on nothing higher than that solid, so
 * from there her feet reach no higher than a jump's apex over it and her hat no
 * higher than her height over that: the wall's top is out of reach of both,
 * from anywhere in the room, whatever is added to it later that is lower. Not
 * endless: the rooms are spaces of their own (the castle's decks stand 279 m
 * apart), so a wall that is a few metres over her head stops at its own space.
 *
 * `check:solids` clause 14 measures it from the census (her hat over every
 * place she stands against each wall's top), and `SOLIDS_PROVE=drawn-walls`
 * puts the walls back to the drawn height, which brings the corridor's one-way
 * and the 153 wall-top stands back.
 */
export const TALL_WALL_SUFFIX = 'tall wall (not drawn)';

/** How far over her reach the walls' top stands, metres: so a wall top is out of reach by more than a rounding. */
export const TALL_WALL_MARGIN = 0.5;

/** The tall wall stands this far down into the drawn wall under it, metres: so no seam is left between them for a body to find. */
const TALL_WALL_SEAT = 0.05;

/** One run of a room's wall in plan, in world metres: the wall's whole footprint, **doorway gaps included**. */
export interface WallRun {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * **A room's walls.** `runs` are the walls' lines as they are built, each over its whole length with its doorways in it. `floorY` is the floor
 * she walks on, `wallTop` how tall the drawn walls stand **over** it.
 */
export interface TallWallPlan {
  /** The room's name, for the solids': `the hotel's corridor`. */
  readonly space: string;
  readonly runs: readonly WallRun[];
  readonly floorY: number;
  readonly wallTop: number;
}

/** What the walls came to: how tall they stand, and what decides it. */
export interface TallWalls {
  readonly space: string;
  readonly colliders: readonly Collider[];
  /** The top of the walls, in the world. */
  readonly top: number;
  /** The highest solid in the room's footprint over its floor, and what it is. */
  readonly highest: number;
  readonly highestWhat: string;
}

/**
 * **How far over the highest solid of a room its walls' top stands**: her height, a jump's apex and a margin. Her feet reach no higher over
 * anything she stands on than a jump's apex, so no place in the room has its feet at the top; her hat is clear of it by the margin.
 */
export function tallWallRise(): number {
  return KID_HEIGHT + JUMP_APEX_HEIGHT + TALL_WALL_MARGIN;
}

/** The four walls of a rectangular room, from its middle, its half-extents to the walls' centre lines and their half-thickness: north and south take the corners. */
export function rectangleRuns(centreX: number, centreZ: number, halfX: number, halfZ: number, wallHalf: number): WallRun[] {
  return [
    { minX: centreX - halfX - wallHalf, maxX: centreX + halfX + wallHalf, minZ: centreZ - halfZ - wallHalf, maxZ: centreZ - halfZ + wallHalf },
    { minX: centreX - halfX - wallHalf, maxX: centreX + halfX + wallHalf, minZ: centreZ + halfZ - wallHalf, maxZ: centreZ + halfZ + wallHalf },
    { minX: centreX - halfX - wallHalf, maxX: centreX - halfX + wallHalf, minZ: centreZ - halfZ + wallHalf, maxZ: centreZ + halfZ - wallHalf },
    { minX: centreX + halfX - wallHalf, maxX: centreX + halfX + wallHalf, minZ: centreZ - halfZ + wallHalf, maxZ: centreZ + halfZ - wallHalf },
  ];
}

/** One wall nobody draws: a box in plan, from `bottom` to `top` (heights over the origin of the frame it is given in), and what it is called. */
export interface WallBox extends WallRun {
  readonly bottom: number;
  readonly top: number;
  readonly what: string;
}

const _centre = /* @__PURE__ */ new Vector3();
const _turn = /* @__PURE__ */ new Quaternion();

/**
 * **One undrawn wall** — the primitive every wall that goes up unseen is made from: a room's tall walls ({@link addTallWalls}) and the castle's roof
 * guard (`Shell.addRoofGuard`, the same idea over the roof garden's battlement). `place` is the frame the box's numbers are in, for a wall on the
 * planet that leans with the ground it stands on (the roof's own matrix); a flat room's walls are in the world's own and need none.
 */
export function addWallBox(physics: Physics, box: WallBox, place?: Matrix4): Collider {
  const halfHeight = (box.top - box.bottom) / 2;
  _centre.set((box.minX + box.maxX) / 2, box.bottom + halfHeight, (box.minZ + box.maxZ) / 2);
  const desc = physics.R.ColliderDesc.cuboid((box.maxX - box.minX) / 2, halfHeight, (box.maxZ - box.minZ) / 2);
  if (place) {
    _centre.applyMatrix4(place);
    _turn.setFromRotationMatrix(place);
    desc.setRotation({ x: _turn.x, y: _turn.y, z: _turn.z, w: _turn.w });
  }
  return physics.addStatic(desc.setTranslation(_centre.x, _centre.y, _centre.z), box.what);
}

/** The highest point of a collider, in the world. */
function colliderTop(collider: Collider): number {
  const shape = worldShape(collider);
  if (!shape) return Number.NEGATIVE_INFINITY;
  let top = Number.NEGATIVE_INFINITY;
  for (let i = 1; i < shape.points.length; i += 3) top = Math.max(top, shape.points[i] ?? Number.NEGATIVE_INFINITY);
  return top;
}

/** Every tall wall {@link addTallWalls} made, by its colliders: what a check that finds one in the physics world asks what it came to. */
const made = new WeakMap<Collider, TallWalls>();

/**
 * **The walls go up** — see {@link TALL_WALL_SUFFIX}. Call it when the room's solids are all in the physics world, because how tall the walls
 * stand is asked of them: the highest still solid in the footprint, the walls themselves and the floor included, sets the top.
 */
export function addTallWalls(physics: Physics, plan: TallWallPlan): TallWalls {
  physics.flush();
  const minX = Math.min(...plan.runs.map((run) => run.minX));
  const maxX = Math.max(...plan.runs.map((run) => run.maxX));
  const minZ = Math.min(...plan.runs.map((run) => run.minZ));
  const maxZ = Math.max(...plan.runs.map((run) => run.maxZ));
  const reach = 100;
  const footprint = new physics.R.Cuboid((maxX - minX) / 2, reach / 2, (maxZ - minZ) / 2);
  let highest = plan.floorY + plan.wallTop;
  let highestWhat = 'the drawn walls';
  physics.world.intersectionsWithShape(
    { x: (minX + maxX) / 2, y: plan.floorY + reach / 2 - 1, z: (minZ + maxZ) / 2 },
    { x: 0, y: 0, z: 0, w: 1 },
    footprint,
    (collider) => {
      if (!isStill(collider)) return true;
      const what = physics.infoOf(collider)?.what ?? '(unnamed)';
      if (what.endsWith(TALL_WALL_SUFFIX)) return true;
      const top = colliderTop(collider);
      if (top > highest) {
        highest = top;
        highestWhat = what;
      }
      return true;
    },
    physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
  );
  const top = highest + tallWallRise();
  const bottom = plan.floorY + plan.wallTop - TALL_WALL_SEAT;
  const colliders = plan.runs.map((run) => addWallBox(physics, { ...run, bottom, top, what: tallWallName(plan.space) }));
  const walls: TallWalls = { space: plan.space, colliders, top, highest, highestWhat };
  for (const collider of colliders) made.set(collider, walls);
  return walls;
}

/** The name of `space`'s tall wall solids in the physics world. */
export function tallWallName(space: string): string {
  return `${space} ${TALL_WALL_SUFFIX}`;
}

/** The world height of a tall wall collider's top (a collider {@link addTallWalls} made). */
export function tallWallTop(collider: Collider): number {
  return collider.translation().y + (collider.halfExtents()?.y ?? 0);
}

/** The world height a tall wall collider starts at, over the drawn wall's top. */
export function tallWallBottom(collider: Collider): number {
  return collider.translation().y - (collider.halfExtents()?.y ?? 0);
}

/** What `collider` is part of, if it is a tall wall {@link addTallWalls} made; `undefined` for any other solid. */
export function tallWallsOf(collider: Collider): TallWalls | undefined {
  return made.get(collider);
}

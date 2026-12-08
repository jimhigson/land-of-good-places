import { Matrix4, Vector3, type BoxGeometry, type CylinderGeometry, type Group, type Mesh, type Object3D, type OctahedronGeometry } from 'three';
import type { CollisionWorld, DrawnSolid } from '../Collision';
import type { SolidShape } from '../../physics/Physics';
import type { MovingPlatform } from '../building/surfaces';
import { PLAYER_RADIUS } from '../../core/constants';
import { doorwayClearanceZones, type DoorwayZone, type HotelRoom } from './layout';
import { measureTop, type PropPart } from '../measuredTop';
import { STEP_DOWN_ASKED } from '../standing';

/**
 * **Putting a thing in a hotel room is one call, and that call decides
 * whether you can walk through it, whether a guest may stand there, and
 * whether a jump can land you on top of it.**
 *
 * Jim, having played it: *"the statues and chairs you can clip through are
 * weird."* The bug behind that was not a missing collider on a chair — it was
 * that a hotel prop was put down by *two* unrelated statements. One added a
 * model to the room; a second, optional, hand-written one told the guests to
 * keep away from it. Nothing at all registered it as solid, and nothing could
 * have noticed: the two facts were never the same fact.
 *
 * So every prop in this hotel now goes through {@link HotelProps.place}, which
 * takes **one** footprint and hands it to **two** consumers:
 *
 * 1. the shared {@link CollisionWorld}, so a child meets the statue rather
 *    than walking through it — and, because the solid states its real top,
 *    lands on it when a jump carries her over it;
 * 2. the guest keep-out list, so nobody strolls into it either.
 *
 * They cannot disagree, because there is nothing to disagree *with*: forget to
 * describe a prop's footprint and it is invisible to both, which is a failure
 * a six-year-old finds in one visit rather than one that hides in a table of
 * numbers. This is CLAUDE.md's "one owner; everyone else asks", applied to the
 * thing that file names as the repo's most common bug.
 *
 * ## Solid, and so landable — the rule Jim asked for
 *
 * Live play, 7 Aug 2026: *"I can't even jump onto a sofa that's much less
 * tall than my jump — I should be able to jump onto any solid item that's not
 * too high, here and elsewhere in the game."* And on 17 Oct 2026, the general
 * form: *"anything should be jumpable with no special 'floor' being marked to
 * make it so."*
 *
 * So a prop's collider is registered with its **real, absolute** top
 * (`Collision.ts`'s `topIsAbsolute`): solid to feet below it, air to feet
 * above it, and — because a solid's top is somewhere to land
 * (`CollisionWorld.highestTopAt`, asked by `world/standing.ts`) — still
 * beneath the feet standing on it. There used to be a third consumer here, a
 * walkable plate laid on every prop a jump could reach, and a `stand: false`
 * to leave one off a hedge; both are gone. Whether she can stand on a crystal
 * is a question for her legs and its height, not for a flag. Every
 * {@link PropPlan} must therefore say how tall its prop really is (`top` —
 * required, so the pillar bug cannot come back by omission).
 *
 * ## Two rules the footprints obey
 *
 * **Generous-light, never generous-heavy.** A footprint is the prop's *visual*
 * size and never a metre more. The cost of brushing through the corner of a
 * planter is nothing; the cost of a child wedged between a table and a wall is
 * the game. Where a prop is long — a counter, a desk, a sofa — the box is
 * registered *inset* by its own rounding (see {@link WALL_HALF_THICKNESS}) so
 * its outline lands exactly on the visual edge rather than a fifth of a metre
 * outside it.
 *
 * **A rectangle is a filled box.** It used to be four walls round a hollow
 * middle a body inside was never pushed out of; `CollisionWorld.addRectangle`
 * now registers one solid box, so there is no inside to argue about.
 *
 * **`solid: false` is a keep-out with no body** — the people behind the
 * counters (scenery-soft, as every person in this park is), a stair tread's
 * keep-out, a partition whose wall is registered by its own builder. It is not
 * a way to make furniture walkable: the suite's beds were the last thing that
 * used it that way, and they are solid now, like everything else she can see.
 */

/**
 * The rounding of a rectangular prop's box — how far its solid reaches past
 * the inset rectangle on every side.
 *
 * Kept at 0.2 rather than something hair-thin for one measured reason:
 * `CollisionWorld.maxSafeStep` divides the *thinnest* collider in the whole
 * world into sub-steps for every mover in it, so a 5 cm hotel sofa would make
 * the park's collision loop run more sub-steps per frame for ever. 0.2 m is
 * already the park's own thinnest (the entrance's rope posts), so nothing here
 * lowers it. The half-extents are inset by exactly this, so the *effective*
 * footprint is still the visual one.
 */
const WALL_HALF_THICKNESS = 0.2;

/**
 * How far a solid footprint must stay clear of a doorway, on every side —
 * {@link PLAYER_RADIUS} itself, because the question a doorway clearance
 * check is answering is exactly "can her body still fit through here",
 * never a number the furniture layout invented for itself.
 */
const DOORWAY_CLEARANCE = PLAYER_RADIUS;

/**
 * A footprint to test against a room's doorways — the same two shapes
 * {@link PropPlan} offers (round or rectangular), in the room's own local
 * metres, matching {@link PropPlan.x}/{@link PropPlan.z}.
 */
export type FurnitureBounds =
  | { readonly x: number; readonly z: number; readonly radius: number }
  | { readonly x: number; readonly z: number; readonly halfX: number; readonly halfZ: number };

/**
 * **Does this footprint keep clear of every doorway in `doors`?**
 *
 * The general form of the rule issue #273 asked for, sitting beside CLAUDE.md's
 * "anything that looks solid must be solid" — aimed at the doorway instead of
 * the wall: a doorway a child can *see* has to be a doorway she can *use*, and
 * a sofa that merely looks like it fits beside a door is the same silent hole
 * as a wall with a gap in its collider. Pure geometry, with no idea what a
 * "room" or a "hotel" is: `doors` is expected to already carry its own
 * clearance margin (see {@link doorwayClearanceZones}), so any furniture
 * placer that can produce a room's doorway zones and a candidate footprint
 * calls this once — round or rectangular alike, a sofa today, a pet bed or a
 * resized bedroom's furniture tomorrow.
 */
export function isClearOfDoorways(
  bounds: FurnitureBounds,
  doors: readonly DoorwayZone[],
): boolean {
  return doors.every((door) => !overlapsDoorway(bounds, door));
}

function overlapsDoorway(bounds: FurnitureBounds, door: DoorwayZone): boolean {
  if ('radius' in bounds) {
    const nearestX = Math.max(door.minX, Math.min(bounds.x, door.maxX));
    const nearestZ = Math.max(door.minZ, Math.min(bounds.z, door.maxZ));
    return Math.hypot(bounds.x - nearestX, bounds.z - nearestZ) < bounds.radius;
  }
  return (
    bounds.x - bounds.halfX < door.maxX &&
    bounds.x + bounds.halfX > door.minX &&
    bounds.z - bounds.halfZ < door.maxZ &&
    bounds.z + bounds.halfZ > door.minZ
  );
}

/**
 * The axis-aligned box a `halfX`×`halfZ` rectangle actually sweeps once it is
 * turned by `spin` radians about its own centre — or the plain box back,
 * unrotated, when `spin` is absent or zero.
 *
 * A rotated rectangle's own AABB is the standard trig identity (each new
 * half-extent is the sum of the old two projected onto that axis): it is a
 * **superset** of the true rotated shape (a conservative box round a
 * diamond), which is exactly what a collider and a doorway check both want —
 * neither can leave a corner uncovered.
 *
 * Every caller in this file that builds a rectangular footprint routes
 * `halfX`/`halfZ` through this first (see {@link HotelProps.footprint}'s own
 * header for why it did not, once). A round footprint never needs it — a
 * circle looks the same from every angle — which is the whole reason this
 * bug stayed invisible until the day a *rectangular* prop finally got a
 * `spin` of its own.
 */
function effectiveHalfExtents(
  halfX: number,
  halfZ: number,
  spin: number | undefined,
): { halfX: number; halfZ: number } {
  if (!spin) return { halfX, halfZ };
  const c = Math.abs(Math.cos(spin));
  const s = Math.abs(Math.sin(spin));
  return { halfX: halfX * c + halfZ * s, halfZ: halfX * s + halfZ * c };
}

/** A static walkable plate — a room floor, a mattress top, a sofa seat. */
export class Plate implements MovingPlatform {
  readonly surfaceY: number;
  private readonly minX: number;
  private readonly maxX: number;
  private readonly minZ: number;
  private readonly maxZ: number;

  constructor(
    surfaceY: number,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
  ) {
    this.surfaceY = surfaceY;
    this.minX = minX;
    this.maxX = maxX;
    this.minZ = minZ;
    this.maxZ = maxZ;
  }

  covers(x: number, z: number): boolean {
    return x >= this.minX && x <= this.maxX && z >= this.minZ && z <= this.maxZ;
  }
}

/**
 * Somewhere in a room a strolling guest must not stand, in that room's own
 * local metres. Built as the furniture goes down — see {@link HotelProps}.
 *
 * Read by `HotelGuests`' waypoint sampler, which adds the guest's own body
 * radius on top: this is where the *furniture* is, not where a guest's centre
 * may not be.
 */
export interface RoomKeepOut {
  readonly room: HotelRoom;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/**
 * Where a prop goes and how much floor it takes up, in its room's own local
 * metres.
 *
 * Give **either** `radius` (round: a column, a plinth, a table, a chair) or
 * `halfX`/`halfZ` (a run of something: a counter, a desk, a sofa). A round
 * footprint is preferred wherever it is honest — it costs one collider instead
 * of four, it has no corners to catch on, and it is what most of this hotel
 * actually looks like from above.
 */
export interface PropPlan {
  readonly x: number;
  readonly z: number;
  /** Height off the floor for the *model* — purely visual (a centred mesh). */
  readonly y?: number;
  /**
   * Yaw, radians. The solid turns with the model; the doorway check and the
   * guests' keep-out take the axis-aligned box it sweeps — see {@link place}.
   */
  readonly spin?: number;
  /** Round footprint: the radius a child's body meets. */
  readonly radius?: number;
  /** Rectangular footprint: half-extents before {@link spin}. */
  readonly halfX?: number;
  readonly halfZ?: number;
  /**
   * The prop's top, metres above its own base — **required**, because the
   * default that let a sofa be an infinitely tall pillar is exactly the bug
   * this file exists to prevent (see the header). It is the top of the solid,
   * and so where her feet come to rest if a jump carries her over it.
   */
  readonly top: number;
  /**
   * Height of the floor this prop stands on — the mezzanine deck for the
   * gallery's furniture. The collider's top is at `base + top`.
   */
  readonly base?: number;
  /**
   * `false` for a keep-out with no body — see the header's last rule. Never
   * for furniture: everything she can see is solid.
   */
  readonly solid?: boolean;
  /**
   * **How much of its top she could stand on**, measured off the model
   * (`measureTop`): the widest a foot can be centred on what is drawn just
   * under its highest point — a crystal's point a few millimetres, a column's
   * capital its inradius. Her feet need `FOOT_HALF_WIDTH`, and the width
   * rule (`CollisionWorld.toppedNarrow`) decides. Omitted, the top is flat
   * across the footprint. A measurement, never a flag: there is no value
   * here that means "never stood on" whatever is drawn.
   */
  readonly topHalf?: number;
  /**
   * **The solids it really is**, prop-local before {@link spin}, each to its
   * own top — a toilet's bowl, cistern and flush handle (`panParts`). Given,
   * these are its colliders, each a crisp box turned with the model, and
   * `top` must be the highest of them; `halfX`/`halfZ` stay its keep-out.
   */
  readonly parts?: readonly PropPart[];
  /**
   * **The meshes it is solid as**, each registered from the transform that
   * draws it (`CollisionWorld.addDrawn`, #832) — so the collider is where the
   * mesh is, as tall as the mesh is, turned as the mesh is, and nothing about
   * its shape is written down twice. Each mesh's footprint is its geometry's
   * (a box's own box; anything else the circle round it), and its top's
   * width is measured off that mesh alone (`measureTop`). Given, these are
   * its colliders, and none may stand over `top`, the prop's own drawn top
   * (`measureTop` of the whole model: a glow over its solids is drawn, not
   * solid); `radius` or `halfX`/`halfZ` stay its keep-out and its doorway
   * check. Only through
   * {@link HotelProps.place}: the meshes must be stood where they are drawn.
   */
  readonly drawn?: readonly Mesh[];
  /**
   * **What it is solid as in the physics world (#891)**, made from what is
   * drawn — see `physics/solids.ts`. Omitted, the whole model is one solid:
   * a `'hull'` round a round footprint, a `'box'` round a rectangular one,
   * or {@link shape} if given; a {@link drawn} prop is its drawn meshes
   * instead, each a `'box'` if it is drawn as one and a `'hull'` if not.
   * Given, these are its solids and nothing else is: for a model that is
   * more than one shape, a pet stood on a plinth beside the plinth's rim.
   */
  readonly solidAs?: readonly PropSolid[];
  /** The whole model's one solid, when it is not the default for its footprint — `'mesh'` for one she steps into or onto: a sofa's seat under its back, a bed's mattress under its pillow. */
  readonly shape?: SolidShape;
  /** What its physics solids say they are, for whoever asks what she met. The model's own name if omitted. */
  readonly what?: string;
}

/** One part of a prop and the shape it is solid as: {@link PropPlan.solidAs}. */
export interface PropSolid {
  readonly drawn: Object3D | readonly Object3D[];
  readonly shape: SolidShape;
}

/** A {@link PropPlan.drawn} mesh's solid, in its own frame: what {@link meshSolids} gives and `CollisionWorld.addDrawn` takes. */
export type MeshSolid = DrawnSolid & ({ readonly shape: 'box'; readonly halfX: number; readonly halfZ: number; readonly yaw?: number } | { readonly shape: 'circle'; readonly radius: number });

/**
 * **A mesh's own solids, in its own frame** — what {@link HotelProps.place}
 * hands `CollisionWorld.addDrawn` for a {@link PropPlan.drawn} mesh. A box
 * geometry is its box. A crystal (an octahedron, `glowCrystal`) is a stack of
 * {@link crystalTiers}. Anything else is the circle round its plan, centred
 * where its plan is: a cylinder its wider end, any other shape its furthest
 * vertex. The geometry's foot is its drawing's foot, so each solid stands on
 * the ground under it (`addDrawn`'s rule for a base at the foot) — a part on
 * a table stands inside the table's own footprint, so the column under it
 * changes nothing she meets.
 */
export function meshSolids(mesh: Mesh): readonly MeshSolid[] {
  const geometry = mesh.geometry;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box || box.isEmpty()) throw new Error(`HotelProps: '${mesh.name || mesh.type}' has no geometry to be solid as`);
  const x = (box.min.x + box.max.x) / 2;
  const z = (box.min.z + box.max.z) / 2;
  const foot = box.min.y; // flat-ok: the mesh's own geometry bound, in its own frame (y is its up); addDrawn carries it through the mesh's matrix, lean and all
  const top = box.max.y; // flat-ok: the same object-local bound, the mesh's own frame
  if ((geometry as BoxGeometry).type === 'BoxGeometry') {
    return [{ shape: 'box', x, z, halfX: (box.max.x - box.min.x) / 2, halfZ: (box.max.z - box.min.z) / 2, top, foot }];
  }
  const octahedron = geometry as OctahedronGeometry;
  if (octahedron.type === 'OctahedronGeometry' && octahedron.parameters.detail === 0) {
    return crystalTiers(x, (box.min.y + box.max.y) / 2, z, octahedron.parameters.radius, foot); // flat-ok: the same object-local bound, the mesh's own frame
  }
  const cylinder = geometry as CylinderGeometry;
  const radius =
    cylinder.type === 'CylinderGeometry'
      ? Math.max(cylinder.parameters.radiusTop, cylinder.parameters.radiusBottom)
      : planReach(geometry, x, z);
  return [{ shape: 'circle', x, z, radius, top, foot }];
}

/**
 * **A crystal's solids: a stack of turned squares, each as wide as the
 * crystal is where the one under it stops**, so the stack holds the whole of
 * the crystal and every top stands within {@link STEP_DOWN_ASKED} of the faces
 * at its own edge — `check:collider-fit`'s `top`, the drop she is still stood
 * on.
 *
 * An octahedron of `radius` about `(x, middle, z)` is, in plan, a square
 * turned an eighth with its corners on the axes `radius` out; over its girdle
 * it narrows by as much as it rises. One flat top cannot follow that: at the
 * crystal's tip it leaves the girdle's corners a whole `radius` under it
 * (0.19 m for the bedside lamp), and anywhere lower the tip stands out of it —
 * which is how she jumped through the lamp (#870's review: 52 of 180 run-ups
 * put her legs in it). So `n` tiers, `n` the fewest that keep `radius / n`
 * under the tolerance: the `k`-th tier's top `k · radius / n` over the
 * girdle, its corners where the crystal is at the tier below's top. Each top
 * is `radius / n` over the faces at its corners; over its middle the faces
 * belong to the tiers above.
 *
 * Under the girdle the crystal narrows again to its point, and every tier
 * stands on the ground under it (`foot`) — inside whatever it is drawn on, as
 * the lamp is inside its table.
 */
function crystalTiers(x: number, middle: number, z: number, radius: number, foot: number): MeshSolid[] {
  const n = Math.max(1, Math.ceil(radius / STEP_DOWN_ASKED - 1e-9));
  return Array.from({ length: n }, (_, i) => {
    const reach = (radius * (n - i)) / n; // the crystal's reach at the tier below's top
    const half = reach / Math.SQRT2;
    return { shape: 'box', x, z, halfX: half, halfZ: half, yaw: Math.PI / 4, top: middle + (radius * (i + 1)) / n, foot };
  });
}

/** The furthest any vertex of `geometry` stands from `(x, z)` in plan, its own frame: the circle round its plan. */
function planReach(geometry: Mesh['geometry'], x: number, z: number): number {
  const position = geometry.getAttribute('position');
  let reach = 0;
  for (let i = 0; i < position.count; i += 1) reach = Math.max(reach, Math.hypot(position.getX(i) - x, position.getZ(i) - z));
  return reach;
}

/**
 * A top width under `FOOT_HALF_WIDTH`, so `CollisionWorld.toppedNarrow`
 * makes the top no floor: never stepped onto, never landed on. What a
 * {@link PropPlan.drawn} solid's top gets when it has no room for her
 * ({@link roomOnTop}).
 */
const NO_FLOOR = 0;
/** How far apart {@link roomOnTop} tries her feet over a top, in its own frame. */
const ROOM_PROBE_STEP = 0.02;

type DrawnPart = { readonly mesh: Mesh; readonly solid: MeshSolid };

/**
 * A plan offset from a drawn box's middle, in the box's own axes: its `yaw`
 * takes its local +X onto `(cos, sin)` of the drawing's plan
 * (`CollisionWorld.addBox`'s convention), so this turns the offset back.
 */
function unturned(solid: { readonly yaw?: number }, x: number, z: number): [number, number] {
  const yaw = solid.yaw ?? 0;
  if (yaw === 0) return [x, z];
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [c * x + s * z, -s * x + c * z];
}

/** A drawn part's top in world `y`: its geometry's top, through the matrix it is drawn with. */
function topOf(part: DrawnPart): number {
  return part.mesh.localToWorld(new Vector3(part.solid.x ?? 0, part.solid.top, part.solid.z ?? 0)).y;
}

/** How far world `(x, z)` is outside a drawn part's footprint, in metres (negative inside), at that part's own top. */
function outsideOf(part: DrawnPart, x: number, z: number, inverse: Matrix4): number {
  const local = new Vector3(x, topOf(part), z).applyMatrix4(inverse);
  const scale = new Vector3().setFromMatrixColumn(part.mesh.matrixWorld, 0).length();
  const ex = local.x - (part.solid.x ?? 0);
  const ez = local.z - (part.solid.z ?? 0);
  if (part.solid.shape === 'circle') return (Math.hypot(ex, ez) - part.solid.radius) * scale;
  const [dx, dz] = unturned(part.solid, ex, ez);
  const ox = Math.abs(dx) - part.solid.halfX;
  const oz = Math.abs(dz) - part.solid.halfZ;
  return (ox > 0 || oz > 0 ? Math.hypot(Math.max(ox, 0), Math.max(oz, 0)) : Math.max(ox, oz)) * scale;
}

/** How many points round a drawn circle {@link outlineOf} takes: inscribed, so it reads its reach 0.5 % short. */
const OUTLINE_SAMPLES = 32;

/**
 * **A drawn part's outline in the world's plan**, at its foot and at its
 * top (a leaning part's top stands somewhere else): its box's corners, or
 * {@link OUTLINE_SAMPLES} points round its circle.
 */
function outlineOf(part: DrawnPart): Vector3[] {
  const solid = part.solid;
  const cx = solid.x ?? 0;
  const cz = solid.z ?? 0;
  const plan: [number, number][] = [];
  if (solid.shape === 'box') {
    const c = Math.cos(solid.yaw ?? 0);
    const s = Math.sin(solid.yaw ?? 0);
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const bx = sx * solid.halfX;
      const bz = sz * solid.halfZ;
      plan.push([cx + c * bx - s * bz, cz + s * bx + c * bz]);
    }
  } else {
    for (let i = 0; i < OUTLINE_SAMPLES; i += 1) {
      const a = (i / OUTLINE_SAMPLES) * Math.PI * 2;
      plan.push([cx + solid.radius * Math.cos(a), cz + solid.radius * Math.sin(a)]);
    }
  }
  return [solid.foot ?? 0, solid.top].flatMap((y) => plan.map(([x, z]) => part.mesh.localToWorld(new Vector3(x, y, z))));
}

/**
 * How far world `(x, z)` is outside a prop's keep-out, in metres (negative
 * inside): its `radius` round it, or the box {@link HotelProps}' `register`
 * keeps guests out of (`effectiveHalfExtents`, the turned box swept square).
 */
function outsideKeepOut(room: HotelRoom, plan: PropPlan, x: number, z: number): number {
  const dx = x - (room.originX + plan.x);
  const dz = z - (room.originZ + plan.z);
  if (plan.radius !== undefined) return Math.hypot(dx, dz) - plan.radius;
  const { halfX, halfZ } = effectiveHalfExtents(plan.halfX ?? 0.5, plan.halfZ ?? 0.5, plan.spin);
  return Math.max(Math.abs(dx) - halfX, Math.abs(dz) - halfZ);
}

/**
 * **Is there anywhere on this part's top she fits?** — her feet on it and
 * her body, {@link PLAYER_RADIUS} round them, clear of every part of the same
 * prop that stands higher. A bedside table has none: its lamp stands in the
 * middle of a top 0.56 m across, and she is 1.24 m wide.
 *
 * A top with no room is registered as no floor ({@link NO_FLOOR}). As a step
 * it would be worse than a wall: the engine lets her body into the footprint
 * of a top she is stepping onto (`contactWith`'s `'stepped'`), and the step,
 * asked whether she fits over it, never comes — so she stood 0.18 m inside
 * the table, held by the lamp, and behind the suite's third table, sliding
 * round the lamp, was thrown out and walked back in eight times a second
 * (`check:solids` clause 11).
 */
function roomOnTop(part: DrawnPart, above: readonly DrawnPart[]): boolean {
  if (!above.length) return true;
  const inverses = above.map((other) => new Matrix4().copy(other.mesh.matrixWorld).invert());
  const reach = part.solid.shape === 'box' ? Math.hypot(part.solid.halfX, part.solid.halfZ) : part.solid.radius;
  const feet = new Vector3();
  for (let lx = -reach; lx <= reach + 1e-9; lx += ROOM_PROBE_STEP) {
    for (let lz = -reach; lz <= reach + 1e-9; lz += ROOM_PROBE_STEP) {
      const x = (part.solid.x ?? 0) + lx;
      const z = (part.solid.z ?? 0) + lz;
      const [ux, uz] = part.solid.shape === 'box' ? unturned(part.solid, lx, lz) : [lx, lz];
      const onIt = part.solid.shape === 'box' ? Math.abs(ux) <= part.solid.halfX && Math.abs(uz) <= part.solid.halfZ : Math.hypot(lx, lz) <= part.solid.radius;
      if (!onIt) continue;
      part.mesh.localToWorld(feet.set(x, part.solid.top, z));
      if (above.every((other, i) => outsideOf(other, feet.x, feet.z, inverses[i]!) >= PLAYER_RADIUS)) return true;
    }
  }
  return false;
}

/**
 * The hotel's one placement helper. Built by `Hotel` in its constructor and
 * used by every `dress*` method; the finished keep-out list is then handed
 * whole to the guests.
 */
export class HotelProps {
  private readonly keepOuts: RoomKeepOut[] = [];

  private readonly collision: CollisionWorld;

  /**
   * Every solid footprint {@link footprint} found sitting in a doorway's
   * clearance zone, collected rather than thrown as it is found — so one
   * broken build reports every offending prop in one run instead of stopping
   * at the first, the same reason `assertStairMatches`'s `problems` array
   * exists. {@link assertDoorwaysClear} is the one place they turn into a
   * thrown error.
   */
  private readonly doorwayViolations: string[] = [];

  /** {@link doorwayClearanceZones} is pure, but a room's doorways never
   *  change mid-build — computed once per room the first time it is asked
   *  for, rather than once per prop placed in it. */
  private readonly doorwayZonesByRoom = new Map<HotelRoom, readonly DoorwayZone[]>();

  constructor(collision: CollisionWorld) {
    this.collision = collision;
  }

  /** The whole keep-out list, once the rooms are dressed. */
  get roomKeepOuts(): readonly RoomKeepOut[] {
    return this.keepOuts;
  }

  /**
   * Throws with every prop {@link footprint} found blocking a doorway,
   * named and located — call once, after every `dress*` method has run.
   * Nothing about this repo's philosophy is served by a placement rule that
   * is only checked when somebody remembers to; a rule with a hole in it
   * reads correctly, renders correctly, and is wrong only when a child tries
   * the door (CLAUDE.md, "anything that looks solid must be solid"), so this
   * is a hard failure rather than a console warning nobody reads.
   */
  assertDoorwaysClear(): void {
    if (this.doorwayViolations.length === 0) return;
    throw new Error(
      `${this.doorwayViolations.length} prop(s) block a doorway's clearance zone:\n` +
        this.doorwayViolations.map((line) => `  - ${line}`).join('\n'),
    );
  }

  /**
   * Stands one prop in a room: parents it, positions it, makes it solid, and
   * tells the guests to walk round it. The single call the header is about.
   *
   * `spin` turns the model, and — for a rectangular footprint — the
   * axis-aligned box {@link effectiveHalfExtents} conservatively bounds it in
   * too, so the collider, the doorway check and the keep-out all agree with
   * what a rotated model actually occupies. This used to be honest without
   * the extra step, on the theory that the only spun props were round
   * breakfast tables; it stopped being true the day the suite's lounge sofa
   * (`Hotel.dressSuite`) got a `spin` of its own to face both the telly and
   * the camera, and nothing here noticed — `isClearOfDoorways` kept measuring
   * the *unrotated* box, so the sofa's true, rotated silhouette could (and
   * did) reach further into a doorway than the check ever saw (18 Aug 2026,
   * alongside the `DOORWAY_THROUGH_DEPTH` fix in `layout.ts`).
   */
  place(shell: Group, room: HotelRoom, prop: Object3D, plan: PropPlan): void {
    prop.position.set(plan.x, plan.y ?? 0, plan.z);
    if (plan.spin !== undefined) prop.rotation.y = plan.spin;
    shell.add(prop);
    this.register(room, plan);
    if (plan.drawn && (plan.solid ?? true)) this.registerDrawn(room, prop, plan, plan.drawn);
    if (plan.solid ?? true) this.solidAsDrawn(prop, plan);
  }

  /**
   * **The prop in the physics world (#891), from what is drawn** — see
   * {@link PropPlan.solidAs}. The same one call that makes it solid to the
   * old engine and a keep-out to the guests, so a prop cannot be one and not
   * the other.
   */
  private solidAsDrawn(prop: Object3D, plan: PropPlan): void {
    const physics = this.collision.physics;
    const what = plan.what ?? (prop.name || 'hotel prop');
    if (plan.solidAs) {
      for (const part of plan.solidAs) physics.solid(part.drawn, part.shape, what);
      return;
    }
    if (plan.drawn) {
      for (const mesh of plan.drawn) physics.solid(mesh, mesh.geometry.type === 'BoxGeometry' ? 'box' : 'hull', what);
      return;
    }
    physics.solid(prop, plan.shape ?? (plan.radius !== undefined ? 'hull' : 'box'), what);
  }

  /**
   * {@link PropPlan.drawn}'s colliders: each mesh from the matrix it is drawn
   * with, its top as narrow as that mesh's own is measured. The shell is
   * stood at its room's origin under the hotel's root, so the world matrix
   * read here is the one the mesh is rendered with.
   */
  private registerDrawn(room: HotelRoom, prop: Object3D, plan: PropPlan, meshes: readonly Mesh[]): void {
    prop.updateWorldMatrix(true, true);
    const parts = meshes.map((mesh): DrawnPart[] => {
      let inside = false;
      for (let at: Object3D | null = mesh; at && !inside; at = at.parent) inside = at === prop;
      if (!inside) throw new Error(`HotelProps: a drawn solid of the prop at ${room.space} (${plan.x}, ${plan.z}) is not part of it`);
      return meshSolids(mesh).map((solid) => ({ mesh, solid }));
    }).flat();
    let highest = -Infinity;
    for (const part of parts) {
      const above = parts.filter((other) => other !== part && topOf(other) > topOf(part) + 1e-6);
      const half = roomOnTop(part, above) ? measureTop(part.mesh).topHalf : NO_FLOOR;
      const collider = this.collision.toppedNarrow(half, () => this.collision.addDrawn(part.mesh.matrixWorld, part.solid));
      highest = Math.max(highest, collider.topHeight);
    }
    const said = (plan.base ?? 0) + plan.top;
    if (highest > said + 1e-6) {
      throw new Error(`HotelProps: a prop at ${room.space} (${plan.x}, ${plan.z}) says its top is ${said} m but its drawn solids reach ${highest} m`);
    }
    // Its keep-out is what its doorway check and a guest's keep-out measure,
    // so it must hold every solid it is drawn as — the same promise as the
    // top above, for the plan.
    const reach = Math.max(...parts.flatMap((part) => outlineOf(part).map((point) => outsideKeepOut(room, plan, point.x, point.z))));
    if (reach > 1e-6) {
      throw new Error(`HotelProps: a prop at ${room.space} (${plan.x}, ${plan.z}) has a drawn solid ${reach.toFixed(3)} m past its keep-out (${plan.radius !== undefined ? `radius ${plan.radius}` : `${plan.halfX ?? 0.5}×${plan.halfZ ?? 0.5} either side`}): its doorway check would not hold it`);
    }
  }

  /**
   * The same registration without a model — for a footprint that belongs to
   * something built elsewhere.
   *
   * Two callers, both honest: an asset whose own factory positions it (the
   * lobby's RiPika, which arrives already stood on its plinth), and a patch of
   * floor that is nobody's prop but is still somewhere a guest must not be —
   * the spot a child stands on to check in. Not an escape hatch: it registers
   * exactly what {@link place} registers.
   */
  footprint(room: HotelRoom, plan: PropPlan): void {
    if (plan.drawn) throw new Error(`HotelProps.footprint: a prop at ${room.space} (${plan.x}, ${plan.z}) is solid as drawn meshes — place it, so they stand where they are drawn`);
    this.register(room, plan);
  }

  /** What {@link place} and {@link footprint} both register: the doorway check, the keep-out, and every collider not read off a drawing. */
  private register(room: HotelRoom, plan: PropPlan): void {
    const worldX = room.originX + plan.x;
    const worldZ = room.originZ + plan.z;
    const solid = plan.solid ?? true;
    const base = plan.base ?? 0;
    const worldTop = base + plan.top;
    const topHalf = plan.topHalf ?? Number.NaN;
    // **Turned with the model**, not swept to its axis-aligned box: the swept
    // box's corners are air, and with a real top she stood on that air beside
    // the suite's turned sofa, 0.5 m over the rug (check:solids, PR #722). The
    // keep-out below stays the swept box — a guest's keep-out wants the
    // superset. `prop.rotation.y = spin` carries local +X to (cos, −sin) in
    // world x, z, so `addBox`'s yaw (local +X onto (cos θ, sin θ)) is −spin.
    const spin = plan.spin ?? 0;
    const cos = Math.cos(spin);
    const sin = Math.sin(spin);

    if (solid) this.checkDoorwayClearance(room, plan);

    if (solid && plan.parts) {
      const highest = Math.max(...plan.parts.map((part) => part.top));
      if (Math.abs(highest - plan.top) > 1e-6) {
        throw new Error(`HotelProps: a prop at ${room.space} (${plan.x}, ${plan.z}) says its top is ${plan.top} m but its parts reach ${highest} m`);
      }
      // Crisp boxes and discs on the drawn faces: a part is thinner than the
      // rounding a whole prop's box is inset by, and is drawn square.
      for (const part of plan.parts) {
        const px = worldX + part.x * cos + part.z * sin;
        const pz = worldZ - part.x * sin + part.z * cos;
        const partBase = part.base === undefined ? -Infinity : base + part.base;
        this.collision.toppedNarrow(part.topHalf ?? Number.NaN, () =>
          'radius' in part
            ? this.collision.addCircle(px, pz, part.radius, base + part.top, false, true, partBase)
            : this.collision.addBox(px, pz, part.halfX, part.halfZ, -spin, 0, base + part.top, false, true, partBase),
        );
      }
    }

    if (plan.radius !== undefined) {
      if (solid && !plan.parts && !plan.drawn) this.collision.toppedNarrow(topHalf, () => this.collision.addCircle(worldX, worldZ, plan.radius!, worldTop, false, true));
      this.keepOuts.push({ room, x: plan.x, z: plan.z, radius: plan.radius });
      return;
    }

    // {@link effectiveHalfExtents} — the box a rotated rectangle actually
    // occupies, or the plain box unrotated: the guests' keep-out, which wants
    // the superset of what the model covers.
    const { halfX, halfZ } = effectiveHalfExtents(
      plan.halfX ?? 0.5,
      plan.halfZ ?? 0.5,
      plan.spin,
    );
    if (solid && !plan.parts && !plan.drawn) {
      // One filled box, inset by its own rounding so its outline lands on the
      // visual edge rather than {@link WALL_HALF_THICKNESS} beyond it. Floored
      // well above zero so a shallow prop still makes a box rather than a
      // degenerate one.
      this.collision.toppedNarrow(topHalf, () =>
        this.collision.addBox(
          worldX,
          worldZ,
          Math.max(0.05, (plan.halfX ?? 0.5) - WALL_HALF_THICKNESS),
          Math.max(0.05, (plan.halfZ ?? 0.5) - WALL_HALF_THICKNESS),
          -spin,
          WALL_HALF_THICKNESS,
          worldTop,
          false,
          true,
        ),
      );
    }
    this.coverWithDiscs(room, plan.x, plan.z, halfX, halfZ);
  }

  /**
   * Checks one solid footprint against its room's doorways and records a
   * violation rather than throwing — see {@link assertDoorwaysClear}.
   */
  private checkDoorwayClearance(room: HotelRoom, plan: PropPlan): void {
    let zones = this.doorwayZonesByRoom.get(room);
    if (!zones) {
      zones = doorwayClearanceZones(room, DOORWAY_CLEARANCE);
      this.doorwayZonesByRoom.set(room, zones);
    }
    const { halfX, halfZ } = effectiveHalfExtents(
      plan.halfX ?? 0.5,
      plan.halfZ ?? 0.5,
      plan.spin,
    );
    const bounds: FurnitureBounds =
      plan.radius !== undefined
        ? { x: plan.x, z: plan.z, radius: plan.radius }
        : { x: plan.x, z: plan.z, halfX, halfZ };
    if (!isClearOfDoorways(bounds, zones)) {
      this.doorwayViolations.push(
        `${room.space} prop at local (${plan.x}, ${plan.z}) — ` +
          (plan.radius !== undefined
            ? `radius ${plan.radius}`
            : `${halfX * 2}×${halfZ * 2} m footprint${plan.spin ? ' (rotated)' : ''}`),
      );
    }
  }

  /**
   * Reserves a patch of floor a guest must never stand on, with nothing built
   * there — a doorway's apron, the lift's mouth, the spot in front of
   * reception.
   *
   * Deliberately named for what it is rather than folded into
   * {@link footprint}: this is the one kind of keep-out that is *not* a prop,
   * so it is also the one kind that could go stale without anybody noticing,
   * and a reader should see that difference at the call site.
   */
  reserve(room: HotelRoom, x: number, z: number, radius: number): void {
    this.keepOuts.push({ room, x, z, radius });
  }

  /**
   * Covers a rectangle with a chain of keep-out discs along its longer axis.
   *
   * One disc round a fourteen-metre buffet would be a seven-metre hole in the
   * breakfast room; the point of a counter is that you walk *along* it. This
   * is that idea, derived from the footprint instead of the three discs
   * somebody used to type out beside it.
   */
  private coverWithDiscs(
    room: HotelRoom,
    x: number,
    z: number,
    halfX: number,
    halfZ: number,
  ): void {
    const alongX = halfX >= halfZ;
    const longHalf = alongX ? halfX : halfZ;
    const shortHalf = alongX ? halfZ : halfX;
    const count = Math.max(1, Math.ceil(longHalf / Math.max(shortHalf, 0.05)));
    const radius = longHalf / count;
    for (let i = 0; i < count; i += 1) {
      const offset = -longHalf + radius * (2 * i + 1);
      this.keepOuts.push({
        room,
        x: alongX ? x + offset : x,
        z: alongX ? z : z + offset,
        radius: Math.max(radius, shortHalf),
      });
    }
  }
}

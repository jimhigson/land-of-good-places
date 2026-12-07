import { Vector3, type Matrix4 } from 'three';
import { GARDEN_PLAY_BOUNDARY, type ParkBoundary } from './boundary';
import { STEP_MARGIN, carryReference, riseBetween, stepCeilingAt } from './building/stepReach';
import { BUILDING_STEP_UP, GROUND_SPHERE_RADIUS } from '../core/constants';
import { planetRadiusAt, yAtRadius } from './terrain';
import { SPACE_GARDEN, spaceAt } from './spaces';
import { FOOT_HALF_WIDTH } from './measuredTop';
import { CLEAR_EPSILON, coreDistance, makeCore, nearestClearPoint, setPoint, setRect, setSegment, type Core, type Squeeze } from './squeeze';

/**
 * Deliberately simple solid-object handling.
 *
 * There is no physics engine and there shouldn't be one: this is a cosy walking
 * game. Everything solid registers itself as either a circle (tree trunks, the
 * fountain, sign posts) or a thick line segment (walls and fences), and moving
 * characters get pushed back out of anything they end up inside.
 *
 * Register colliders while building scenery:
 * ```ts
 * collision.addCircle(x, z, 0.5);
 * collision.addWall(x1, z1, x2, z2, 0.35);
 * ```
 *
 * Colliders also carry a `topHeight` — their real top, the drawn top of the
 * thing they are (Jim, 17 Oct 2026: anything is jumpable, and nothing is
 * marked to make it so). Its sides are bumped, its top is landed on, and
 * gravity drops her on the highest top beneath her (`highestTopAt`).
 * `Infinity` is still the parameter's default for a caller that passes
 * nothing, and `check:solids` fails any solid left with it: there is no such
 * thing in the park as a wall of infinite height.
 *
 * A collider may also opt into `autoHoppable` — see {@link
 * CollisionWorld.wouldAutoHopClear}, design feedback #30e. It defaults to
 * `false`, so every existing caller keeps its current behaviour for free:
 * only `Scenery`'s wooden and stone garden walls pass `true`. The fountain
 * rim has a finite `topHeight` too (its own jump is a deliberate feature —
 * design feedback #12), but is deliberately never `autoHoppable`, and nor is
 * anything the building registers — auto-hop must never fire for something a
 * child did not choose to jump into, which the fountain's water and a stair's
 * side rail both are.
 *
 * ## `topIsAbsolute` — a top you can stand on, not just jump over
 *
 * The relative scheme above compares a collider's `topHeight` against the
 * mover's clearance above *the sampler's* ground, which makes it impossible
 * for one collider to be both solid and standable: a child stood on top of a
 * sofa is at clearance 0, so the sofa's own wall shoves her straight back
 * off it — the law that forced the suite's beds to be registered soft, and
 * the reason every piece of hotel furniture used to be an infinitely tall
 * pillar (Jim, live play, 7 Aug 2026: *"I can't even jump onto a sofa that's
 * much less tall than my jump"*).
 *
 * A collider with `topIsAbsolute` instead states its top as a **world-space
 * Y** and is compared against the mover's actual `position.y` — which for
 * the player is genuinely absolute, ground plus jump. Walking into it from
 * the floor blocks (feet at 0 against a 0.5 m top); a jump whose flight
 * carries her feet above the top sails on; and once she is *stood* on the
 * prop — on its own top, which is the ground under her there
 * (`highestTopAt`) — her feet equal the top and it holds still beneath her
 * instead of ejecting her. One collider, three honest answers, no second
 * registration to fall out of step.
 *
 * Not combinable with `autoHoppable`: the auto-hop planner reasons in
 * relative clearances, and nothing a child did not choose to jump onto
 * should auto-fire anyway. `world/hotel/place.ts` is the caller this exists
 * for.
 *
 * ## `baseHeight` — a collider that exists only above its own base
 *
 * The mirror of `topIsAbsolute`, for the opposite problem: a balustrade on
 * the edge of an **overhanging** deck. The imperial lobby's landing hangs
 * 3.84 m over an open, walk-through arch (its whole design — Jim's reference
 * photograph is the see-through), so the rail that stops a child walking off
 * the landing stands directly above floor a child on the ground must walk
 * under freely. A height-agnostic collider there is an invisible wall across
 * the archway; no collider at all is a six-year-old walking off a 3.84 m
 * drop. `baseHeight` is the third answer: a **world-space Y** below which the
 * collider simply does not exist. The landing's rails carry
 * `baseHeight = landingY − 0.5` — active for anyone stood on the landing
 * (feet at landingY, damp-lag included), inert for anyone on the floor below,
 * unreachable by a ground jump (apex 1.28 m, far under the base).
 *
 * Absolute-only, deliberately, for exactly the reason `topIsAbsolute` exists:
 * `clearance` is measured above the mover's *own* ground, so every walker on
 * every level reads 0 and a relative base could never tell a deck walker from
 * a floor walker. Defaults to `-Infinity` — every existing caller keeps
 * today's behaviour for free. Not combinable with `autoHoppable` (the hop
 * planner reasons in relative clearances; `checkHoppableColliders` demotes
 * offenders).
 *
 * `NavGrid` does **not** stamp a banded collider into its lattice by default:
 * stamping one would wall off the walkable floor beneath it at every level —
 * the exact disease the band cures in the resolver — and for an *edge* rail
 * (a balustrade on a drop) the lattice's own level rule already refuses every
 * route the rail refuses, because nothing walkable sits within a step across
 * it. `navStamped` is for the one banded collider that rule cannot cover: the
 * **flank of a ramp** whose edge levels run within a step of the floor beside
 * it. The imperial lobby's grand flight stands on its landing, and its lowest
 * treads are half a riser above it — so the lattice happily connected the
 * landing to the flight *sideways through the flank*, and the walk wedged
 * against a rail the router could not see (found live, 9 Aug 2026, and held
 * red by check:nav-routes' walked-legs probe). A `navStamped` banded collider
 * is stamped like any wall — ground routes detour around its shadow, which is
 * the honest price of the lattice staying two-dimensional.
 *
 * **On a box she can step onto, `navStamped` keeps the player's routes off
 * it** (`addBox`'s last argument). The lattice walks her onto any solid a step
 * high; the crowd's never does (it stands on no solids), so the box is a wall
 * to the crowd's routes already and this makes it one to hers. One user: the
 * ferris wheel's boarding deck, under the cars, which a route crossed end to
 * end on #792's seed 0 — a dash came down off a hop against its 0.46 m end,
 * 2 cm short of clearing it, and walked the deck (`check:tap-dash`, 4.77 s).
 * She can still step onto it; a route just never sends her across it.
 */

/**
 * **A solid's heights** — what every collider kind carries beyond its shape.
 *
 * A solid is a 3-D body: a footprint, a bottom and a top. The top is where her
 * feet come to rest when she is over it (`highestTopAt`), and the sides are
 * what she bumps into below it; the bottom is where it begins, so she walks
 * under a canopy and her head meets its underside (`ceilingAt`).
 *
 * **Heights are taken where they are asked.** Indoors up is `+Y` and a height
 * is a world `y`. Out in the park the ground is a sphere and up is away from
 * its centre, so a top given as a world `y` at the solid's own reference point
 * is held as a **radius** from the planet's centre (`topRadius`) and read back
 * as the world `y` of that sphere over whatever column is asked — the leaned,
 * flat top the solid is drawn with, to a few centimetres over a 6 m wall —
 * rather than one number that is right at the solid's centre and a third of a
 * metre wrong at its ends on the park's steep far side.
 */
interface SolidHeights {
  topHeight: number;
  autoHoppable: boolean;
  topIsAbsolute: boolean;
  /** World Y below which this collider does not exist. See the header. */
  baseHeight: number;
  /** Stamped into route maps though banded (a ramp's flank), or though she steps onto it (the ferris deck). See the header. */
  navStamped: boolean;
  /** What registered it, where the registration was scoped ({@link CollisionWorld.ownedBy}); `''` otherwise. */
  owner: string;
  /** What kind of thing it is — "garden wall", "lamp post" — where the registration was scoped ({@link CollisionWorld.kinded}); `''` otherwise. */
  kind: string;
  /**
   * The absolute top as a distance from the planet's centre, for a solid out in
   * the park (see the interface doc); `NaN` indoors, for a relative top, or for
   * one with no top at all.
   */
  topRadius: number;
  /** The base the same way: a radius in the park, `NaN` otherwise. */
  baseRadius: number;
  /**
   * How tall the solid is above the ground it stands on, for the one question
   * asked in those terms: whether a hop is *planned* over it
   * ({@link autoHopClears}, `NavGrid`'s hop band, the auto-hop lookahead). A
   * relative top is its own; an absolute one says it when registered as
   * hoppable, and is `NaN` otherwise (nothing plans a hop over it).
   */
  hopHeight: number;
  /**
   * A wall whose top **runs straight from one end's to the other's** — given
   * when it is registered with a top at each end ({@link CollisionWorld.addWall}'s
   * `topHeightEnd`) — and absent for a solid with one top everywhere. See
   * {@link TopSlope}.
   */
  topSlope?: TopSlope;
  /**
   * **How wide the top she can stand on is**, as a half-width from the solid's
   * axis (a wall) or centre (a circle) — `NaN` when it is the whole footprint.
   * A rail's or a post's solid is fattened past what is drawn so she bumps it
   * square, and its drawn top is a few centimetres; given here, she stands
   * only on what is drawn, and a top narrower than her feet
   * ({@link FOOT_HALF_WIDTH}) is an edge, not a ledge — jumped over, never
   * landed on or stepped onto. See {@link CollisionWorld.toppedNarrow}.
   */
  topHalf: number;
  /**
   * **A closure of the route lattice, not a body** ({@link CollisionWorld.asClosure}):
   * ground the planner and the route lattice must keep off where nothing she
   * can see stands — the railway's corridor between its two fences, the walls
   * a filled cart claims round its drawn body. The route lattice stamps it and
   * the planner's ground queries ({@link CollisionWorld.isClearCircle},
   * {@link CollisionWorld.solidDepthAt}) read it, so nothing is routed or
   * placed there; but no mover meets it, nothing stands on it and no head
   * rises into it. What keeps her off the line is the fence and the railings
   * she can see, by their height; what stops her at a cart is the cart.
   */
  closure: boolean;
  /**
   * **How far its drawn axis runs over in plan for every metre it rises** —
   * `up.x / up.y` and `up.z / up.y` of the drawing it was registered from
   * ({@link CollisionWorld.addDrawn}), so its horizontal section at world
   * height `y` is the footprint as registered moved by
   * `shear · (y − axisY)`. `0, 0` for a solid that stands plumb, which is
   * every solid registered any other way: their footprint is the same at every
   * height, exactly as it always was ({@link sheared} is false and every query
   * takes its old path).
   *
   * Why a solid needs it (#832): a thing stood on the sphere leans with the
   * planet, 20–33° on the park's far side, and a footprint the same at every
   * height is right at one height only. Measured on all sixteen parks, the
   * drawn side drifted up to 0.8 m from its footprint between her feet on the
   * ground and her feet at a jump's height.
   *
   * **Which height a question is asked at** is the question's: her body at her
   * feet (she is drawn leaned along the same local up as anything stood near
   * her, so the section at her feet is where her drawn body meets the drawn
   * solid, head under a canopy included); a top where that top is over the
   * column asked; the planner and the route lattice the footprint as
   * registered, which is the section at the drawing's foot. See
   * {@link sectionX}.
   */
  shearX: number;
  shearZ: number;
  /**
   * **Where its drawn axis stands at `axisY`**, the world height at which the
   * footprint as registered is its drawn section — its drawn foot
   * ({@link DrawnSolid}'s `foot`, the drawing's origin unless it says
   * otherwise). The top and base planes ({@link slopeX}) are taken through the
   * axis. All three `0` for a solid not registered from a drawing (never read:
   * its shear is `0` and its slope `NaN`).
   */
  axisX: number;
  axisY: number;
  axisZ: number;
  /**
   * **Its top and base are planes square to its drawn axis**, rising
   * `slopeX` per metre of world x and `slopeZ` per metre of world z — a
   * drawing's top, wherever it stands and however it leans, the plumb ones
   * included (a bridge's flat parapet stood on a 12° slope of the planet has a
   * level top, not one that follows the sphere). `NaN` for a solid whose top
   * and base are a radius from the planet's centre (out in the park) or a level
   * (indoors) — every solid registered any other way.
   */
  slopeX: number;
  slopeZ: number;
  /**
   * **A body that moves** ({@link CollisionWorld.addMovingBox}) — the train's
   * engine and carriages, moved every frame by the train itself
   * ({@link CollisionWorld.moveBox}), and the library's owl on the wing. Every query a mover asks reads it where
   * it is now (it is filed in the grid's wide bucket, never by cell); nothing
   * that plans the ground counts it — it is banded, so the route lattice and
   * the planner's ground queries pass it by, as they must a thing that will
   * not be there in a minute; and moving it is not a change to the park, so
   * {@link CollisionWorld.revision} does not move with it.
   */
  moving: boolean;
  /**
   * The last bucketed query that gathered it ({@link CollisionWorld.gatherNear}),
   * so one query gathers it once however many of its cells it is filed in.
   * Shared by every world it is in (a {@link CollisionWorld.near} view holds
   * the same objects), so the stamps come from one counter for all of them.
   */
  visit: number;
}

// The width rule's two numbers live with the measure of a drawn top
// (`measuredTop.ts`, a leaf module: the library's kit measures its chairs with
// it at plan time, and an import of this file from there is a cycle).
export { FOOT_HALF_WIDTH, roundTopHalf } from './measuredTop';

/** Wide enough for her feet: `FOOT_HALF_WIDTH` or more, a top computed as exactly that (0.15 − 0.05) included. */
function wideEnough(half: number): boolean {
  return half >= FOOT_HALF_WIDTH - 1e-9;
}

/** Can she stand on `solid`'s top at `distance` from its axis (a wall) or centre (a circle)? */
function standsWithin(solid: Readonly<SolidHeights>, distance: number): boolean {
  if (Number.isNaN(solid.topHalf)) return true;
  return wideEnough(solid.topHalf) && distance <= solid.topHalf + 1e-9;
}

/** Is any of `solid`'s top wide enough to stand on? */
function standableTop(solid: Readonly<SolidHeights>): boolean {
  if (solid.closure) return false;
  return Number.isNaN(solid.topHalf) || wideEnough(solid.topHalf);
}

/**
 * **A top that runs from one end of a wall to the other** — `top1` over
 * `(x1, z1)`, `top2` over the far end, and a straight line between them along
 * the wall, each a radius in the park (`radial`) or a world `y` indoors.
 *
 * Why a wall needs it: a top held as one number is right at the one point it
 * was taken and drifts along the wall's length. A garden wall stepping down a
 * slope, a stair's handrail, a long plinth edge on the sphere — measured on
 * the library's back edge, 18 m long, a single top sat 0.18 m under the drawn
 * stone at the wall's ends, which is a body walking into stone it could see.
 * Two ends, interpolated, are exact at both and a few millimetres out between
 * them for any wall a few metres long.
 */
export interface TopSlope {
  readonly x1: number;
  readonly z1: number;
  readonly dx: number;
  readonly dz: number;
  readonly lengthSquared: number;
  readonly top1: number;
  readonly top2: number;
  readonly radial: boolean;
}

interface CircleCollider extends SolidHeights {
  /** Assigned by {@link CollisionWorld.addCircle}, so a caller can name this
   * exact registration again later — see {@link CollisionWorld.removeCircle}. */
  id: number;
  x: number;
  z: number;
  radius: number;
}

/**
 * A filled capsule: the segment `(x1, z1)`-`(x2, z2)` thickened by
 * `halfThickness` either side and round each end.
 *
 * **A zero-length wall — both ends on one point — is a filled disc of radius
 * `halfThickness`, to every query alike**: the mover ({@link
 * CollisionWorld.resolve}, {@link CollisionWorld.deepestSolidOverlap}, {@link
 * CollisionWorld.wouldAutoHopClear}), the planner (`isClearCircle`,
 * `solidDepthAt`) and the route lattice (`NavGrid`). It is how a solid that
 * must come and go is registered round (the library owl's capsule, #718,
 * taken out while she flies and put back as she lands): a wall can be handed
 * back with {@link CollisionWorld.restoreWall}, the same object, and a circle
 * cannot. Until 14 Oct 2026 the mover skipped a zero-length wall while the
 * planner counted it, so a child walked straight through a disc the flood fill
 * called solid — measured: a march at one stopped at -1.270 m with the fix and
 * walked on to +3.000 m without it.
 */
export interface WallCollider extends SolidHeights {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  halfThickness: number;
  /**
   * **How far past each end its top runs, square** — `NaN` when the top is
   * the whole capsule, round ends and all. A capsule is round-ended so she
   * slides round its end rather than snagging on a corner; a garden wall is
   * drawn square-ended, and the round end's top past the drawn coping was
   * somewhere she could stand on air. See {@link CollisionWorld.toppedSquare}.
   */
  topEnds: number;
  /**
   * **Where its top is drawn, against where its footprint stands** — the
   * horizontal offset of the top from the foot, `0, 0` for a top straight
   * over its footprint. A rigid thing stood on the sphere from its foot leans
   * along the local up, so its top is drawn `height · up` out from the column
   * its foot stands in: at the park's edge, 20° over, a garden wall's coping
   * is a third of a metre out from its footprint. She bumps the footprint and
   * stands on the top — each where it is drawn. See
   * {@link CollisionWorld.toppedShifted}.
   */
  topShiftX: number;
  topShiftZ: number;
}

/**
 * **Is `(x, z)` on a wall's top?** — within its footprint and its standable
 * band, and along its length, all measured where the top is drawn: the
 * footprint moved by {@link WallCollider.topShiftX}/`Z`.
 */
function wallTopCovers(wall: Readonly<WallCollider>, x: number, z: number): boolean {
  const ty = topSectionY(wall, x, z);
  const px = sectionX(wall, x, ty) - wall.topShiftX;
  const pz = sectionZ(wall, z, ty) - wall.topShiftZ;
  const ax = wall.x2 - wall.x1;
  const az = wall.z2 - wall.z1;
  const lengthSquared = ax * ax + az * az;
  let t = lengthSquared < 1e-8 ? 0 : ((px - wall.x1) * ax + (pz - wall.z1) * az) / lengthSquared;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const d = Math.hypot(px - (wall.x1 + ax * t), pz - (wall.z1 + az * t));
  return d <= wall.halfThickness && standsWithin(wall, d) && wallTopReaches(wall, px, pz);
}

/** How deep `(x, z)` stands inside a wall's footprint — negative outside it, by how far. */
function wallFootprintDepth(wall: Readonly<WallCollider>, x: number, z: number): number {
  const ax = wall.x2 - wall.x1;
  const az = wall.z2 - wall.z1;
  const lengthSquared = ax * ax + az * az;
  let t = lengthSquared < 1e-8 ? 0 : ((x - wall.x1) * ax + (z - wall.z1) * az) / lengthSquared;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return wall.halfThickness - Math.hypot(x - (wall.x1 + ax * t), z - (wall.z1 + az * t));
}

/** How far over a level top her feet's own height still counts as level: float noise and the grace's flat edge (`standing.ts`'s step). */
const HOP_STEP_ABOVE = 0.02;

/**
 * The furthest behind a cache may be for {@link CollisionWorld.forEachChangeSince}
 * to walk the changes it missed one by one; further behind, it rebuilds whole.
 * A lazy room registers a few hundred colliders at once (the reptile hall: 453);
 * a story time a handful. Past this, walking the log costs more than it saves.
 */
const CHANGE_WALK_LIMIT = 8192;

/**
 * **Where a body of `radius` walking from `(fromX, fromZ)` towards `(toX, toZ)`
 * first touches a footprint** (`depthAt`: positive inside it) — and the way
 * into it there, a body's radius and a little, for a question about the top
 * just inside its face. Where she starts, if she touches it already; `null`
 * if she does not touch it on the way (she is passing it, not meeting it).
 */
function contactAlong(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  radius: number,
  depthAt: (x: number, z: number) => number,
): { x: number; z: number; inX: number; inZ: number } | null {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const length = Math.hypot(dx, dz);
  if (length < 1e-9) return null;
  const ux = dx / length;
  const uz = dz / length;
  const touches = (t: number): boolean => depthAt(fromX + ux * t, fromZ + uz * t) >= -radius;
  const into = { inX: ux * (radius + 0.05), inZ: uz * (radius + 0.05) };
  if (touches(0)) return { x: fromX, z: fromZ, ...into };
  const STEPS = 12;
  let before = 0;
  let after = -1;
  for (let k = 1; k <= STEPS; k += 1) {
    const t = (length * k) / STEPS;
    if (touches(t)) {
      after = t;
      break;
    }
    before = t;
  }
  if (after < 0) return null;
  for (let k = 0; k < 6; k += 1) {
    const mid = (before + after) / 2;
    if (touches(mid)) after = mid;
    else before = mid;
  }
  return { x: fromX + ux * after, z: fromZ + uz * after, ...into };
}

/**
 * **How far along the line from `(fromX, fromZ)` in the unit direction
 * `(ux, uz)` it enters a footprint** (`depthAt`: positive inside it), within
 * `reach` ahead — or, from inside one, how far behind (a negative distance,
 * within `back`): a step she has started carries her middle over a face before
 * the top is under her feet. `NaN` when the line does not enter it.
 */
function entryAlong(
  fromX: number,
  fromZ: number,
  ux: number,
  uz: number,
  reach: number,
  back: number,
  depthAt: (x: number, z: number) => number,
): number {
  const inside = (t: number): boolean => depthAt(fromX + ux * t, fromZ + uz * t) >= 0;
  const STEPS = 12;
  // `outside` and `inn` bracket the face along the line, whichever way it lies.
  let outside = 0;
  let inn = Number.NaN;
  if (inside(0)) {
    inn = 0;
    outside = Number.NaN;
    for (let k = 1; k <= STEPS; k += 1) {
      const t = (-back * k) / STEPS;
      if (!inside(t)) {
        outside = t;
        break;
      }
      inn = t;
    }
    if (Number.isNaN(outside)) return Number.NaN;
  } else {
    for (let k = 1; k <= STEPS; k += 1) {
      const t = (reach * k) / STEPS;
      if (inside(t)) {
        inn = t;
        break;
      }
      outside = t;
    }
    if (Number.isNaN(inn)) return Number.NaN;
  }
  for (let k = 0; k < 10; k += 1) {
    const mid = (outside + inn) / 2;
    if (inside(mid)) inn = mid;
    else outside = mid;
  }
  return inn;
}

/**
 * **Where a face she walks into is judged from** — the one owner of the point
 * the step-up (`standing.ts`'s `walkingOntoStep`, through
 * {@link CollisionWorld.faceMeetAhead}) and the auto-hop
 * ({@link CollisionWorld.hopsOver}) both ask a face's height over: her own
 * radius back from where the line she walks enters its footprint, where her
 * body meets it head on. A pure function of her line and the body, so the
 * answer a face gets moves neither with the frame clock nor with how far into
 * it a step she has started has carried her (QA on PR #722, round three: down a
 * slope her feet fell as she walked into a wall a step high, and 0.582 m where
 * she met it was 0.590 m by the time she was half in — a hop on one clock, a
 * step on another; and the step-up, asking from her feet, gave up half way).
 */
export const FACE_TOP_INSIDE = 0.01;

/** A wall whose top stands straight over its footprint. */
function unshifted(wall: Readonly<WallCollider>): boolean {
  return wall.topShiftX === 0 && wall.topShiftZ === 0;
}

/**
 * **Does a wall's top reach over `(x, z)` along its length?** — always, for a
 * round-ended top; for a square one ({@link WallCollider.topEnds}), only up to
 * `topEnds` past either end. The across-the-wall reach is the footprint's and
 * {@link standsWithin}'s question.
 */
function wallTopReaches(wall: Readonly<WallCollider>, x: number, z: number): boolean {
  if (Number.isNaN(wall.topEnds)) return true;
  const ax = wall.x2 - wall.x1;
  const az = wall.z2 - wall.z1;
  const length = Math.hypot(ax, az);
  if (length < 1e-6) return Math.hypot(x - wall.x1, z - wall.z1) <= wall.topEnds + 1e-9;
  const along = ((x - wall.x1) * ax + (z - wall.z1) * az) / length;
  return along >= -wall.topEnds - 1e-9 && along <= length + wall.topEnds + 1e-9;
}

/**
 * **A filled box**: the rectangle `±halfX` by `±halfZ` about `(cx, cz)`,
 * turned by the yaw whose cosine and sine are `cos`/`sin`, thickened by
 * `rounding` on every side and round every corner — the rectangle ⊕ a disc,
 * exactly as a {@link WallCollider} is a segment ⊕ a disc.
 *
 * **Filled, never four walls round a hollow.** `addRectangle` used to register
 * the four sides as walls, and a mover inside one was pushed by opposite walls
 * that cancelled: a body dropped on a banquet run's axis had not moved after
 * eleven seconds (#453), and the castle, the hotel and the reptile house each
 * had to argue in prose why their interiors could never be reached. A box has
 * no inside to be stuck in: a mover anywhere in its core is pushed out through
 * the nearest face, however deep, so the question cannot arise.
 *
 * The outline is the old four walls' outline to the millimetre — their outer
 * faces at `half + rounding`, their corners quarter-circles of `rounding` — so
 * nothing a child walks *round* moved; only the inside stopped being hollow.
 */
export interface BoxCollider extends SolidHeights {
  cx: number;
  cz: number;
  halfX: number;
  halfZ: number;
  /** The box's yaw, as the cosine and sine that take its local X onto the world. */
  cos: number;
  sin: number;
  rounding: number;
}

/**
 * **A moving body's plan, as {@link CollisionWorld.moveBox} may reshape it**:
 * the core's half-extents along its own X and Z and the rounding round it — a
 * disc is no core and its radius, a capsule a core with one zero half-extent.
 */
export interface MovingShape {
  readonly halfX: number;
  readonly halfZ: number;
  readonly rounding: number;
}

/**
 * **A solid as it is drawn, in its drawing's own frame** — for
 * {@link CollisionWorld.addDrawn}. Local `y` runs up the drawing's axis and
 * the plan is local `x, z`, so a fence post is a circle about its own origin
 * however the post leans in the world.
 *
 * - `circle`: a disc of `radius` about `(x, z)` (default the origin).
 * - `box`: a rectangle `±halfX` by `±halfZ` about `(x, z)`, turned `yaw`
 *   radians within the drawing (as {@link CollisionWorld.addBox} turns one),
 *   thickened by `rounding`.
 * - `capsule`: the segment `(x1, z1)`–`(x2, z2)` thickened by `halfThickness`.
 *
 * `foot` is the local height of its drawn foot — where it meets the ground,
 * and the height whose section is its registered footprint, the one the
 * planner (`isClearCircle`, the route lattice) walks round. Omitted it is 0:
 * the drawing's origin is its foot. A mesh drawn about its middle — three.js's
 * `BoxGeometry` is — has its foot at minus half its height, and must say so,
 * or the planner reads its section half-way up: `shear · h / 2` from where she
 * meets it on the ground, 0.18 m for a 1 m crate leaning 20° (#834 review).
 *
 * `top` is the local height of its top. `base`, given, is the local height
 * its underside begins at — **above its foot**: a canopy, an overhead sign,
 * banded, which every ground query of the planner passes under. A `base` at
 * the foot is no underside at all (the solid stands on the ground, as
 * omitting it says), and a `base` below the foot is refused, because a
 * solid read as banded there would drop out of planning altogether. It is one
 * of two mistakes, and the error names both: the origin is not the foot
 * (give `foot`; a canopy drawn about its middle), or the mesh is sunk into the
 * ground below its foot (leave `base` out; a slide leg set `LEG_SINK` into its
 * footing — giving `foot` at the buried bottom there would plan its section
 * underground and over-state its hop).
 *
 * `hoppable` plans a hop over it, as `addBox`'s `autoHoppable` does, at its
 * drawn height above its foot.
 */
export type DrawnSolid = {
  readonly top: number;
  readonly foot?: number;
  readonly base?: number;
  readonly hoppable?: boolean;
  readonly navStamped?: boolean;
} & (
  | { readonly shape: 'circle'; readonly radius: number; readonly x?: number; readonly z?: number }
  | { readonly shape: 'box'; readonly halfX: number; readonly halfZ: number; readonly x?: number; readonly z?: number; readonly yaw?: number; readonly rounding?: number }
  | { readonly shape: 'capsule'; readonly x1: number; readonly z1: number; readonly x2: number; readonly z2: number; readonly halfThickness: number }
);

/** A {@link DrawnSolid} box — what {@link CollisionWorld.addMovingDrawn} takes. */
export type DrawnBox = Extract<DrawnSolid, { readonly shape: 'box' }>;

/**
 * **How a drawing's local plan lands in the world's plan at its foot's
 * height** — the two columns of the 2×2 map `A` that takes a local `(x, z)`
 * offset to the world `(x, z)` offset of the drawn section at `axisY`
 * ({@link CollisionWorld.addDrawn}): each local axis' world image, slid along
 * the drawn axis back to the foot's height. For a drawing turned only about
 * world `y` it is that turn; leaning by `θ`, it stretches the plan by
 * `1 / cos θ` along the lean, because a horizontal cut through a leaning
 * prism is longer than the prism is wide.
 */
interface SectionMap {
  readonly xx: number;
  readonly xz: number;
  readonly zx: number;
  readonly zz: number;
}

/** `A · (lx, lz)`, world plan offset — see {@link SectionMap}. */
function mapSection(a: SectionMap, lx: number, lz: number): [number, number] {
  return [a.xx * lx + a.zx * lz, a.xz * lx + a.zz * lz];
}

/** `|Aᵀ · (px, pz)|` — how far `A` carries the unit disc along the unit world direction `(px, pz)`: the support of the mapped disc. */
function sectionSupport(a: SectionMap, px: number, pz: number): number {
  return Math.hypot(a.xx * px + a.xz * pz, a.zx * px + a.zz * pz);
}

/**
 * **The ellipse `A` makes of the unit disc** — its long and short semi-axes
 * and the world direction of the long one (the singular values of `A`, from
 * the eigen-pairs of `A·Aᵀ`).
 */
function sectionAxes(a: SectionMap): { major: number; minor: number; alongX: number; alongZ: number } {
  const p = a.xx * a.xx + a.zx * a.zx;
  const q = a.xx * a.xz + a.zx * a.zz;
  const r = a.xz * a.xz + a.zz * a.zz;
  const mean = (p + r) / 2;
  const spread = Math.hypot((p - r) / 2, q);
  const major = Math.sqrt(mean + spread);
  const minor = Math.sqrt(Math.max(0, mean - spread));
  if (Math.abs(q) < 1e-12) return p >= r ? { major, minor, alongX: 1, alongZ: 0 } : { major, minor, alongX: 0, alongZ: 1 };
  const vx = mean + spread - r;
  const length = Math.hypot(vx, q);
  return { major, minor, alongX: vx / length, alongZ: q / length };
}

/** The most `A` stretches anything — a rounding's radius, cut on the slant, kept round at its widest. */
function sectionStretch(a: SectionMap): number {
  return sectionAxes(a).major;
}

/**
 * **A drawing, read once** — what {@link CollisionWorld.addDrawn},
 * {@link CollisionWorld.addMovingDrawn} and {@link CollisionWorld.moveDrawn}
 * all take off the matrix: the lean, the axis point at the foot, the plan map
 * at the foot ({@link SectionMap}) and the top's slope. One reader, so a body
 * that moves is read off its drawing exactly as one that stands still.
 */
interface DrawnFrame {
  readonly a: SectionMap;
  readonly shearX: number;
  readonly shearZ: number;
  readonly axisX: number;
  readonly axisY: number;
  readonly axisZ: number;
  /** The drawing's origin's world `y`, and its local up's `y` and length: a local height `h` is at `originY + h · upY`. */
  readonly originY: number;
  readonly upY: number;
  readonly upLength: number;
  readonly slopeX: number;
  readonly slopeZ: number;
  readonly lean: number;
}

function readDrawing(drawing: Readonly<Matrix4>, foot: number, who: string): DrawnFrame {
  const e = drawing.elements;
  const upX = e[4] as number;
  const upY = e[5] as number;
  const upZ = e[6] as number;
  if (!(upY > 1e-6)) throw new Error(`CollisionWorld.${who}: a drawing whose local up does not point up has no top to stand on`);
  const shearX = upX / upY;
  const shearZ = upZ / upY;
  // The top's normal: square to both local plan axes (local z × local x is local up for a plain drawing).
  const nx = (e[9] as number) * (e[2] as number) - (e[10] as number) * (e[1] as number);
  const ny = (e[10] as number) * (e[0] as number) - (e[8] as number) * (e[2] as number);
  const nz = (e[8] as number) * (e[1] as number) - (e[9] as number) * (e[0] as number);
  if (!(ny > 1e-9)) throw new Error(`CollisionWorld.${who}: a drawing whose top does not face up has no top to stand on`);
  const originY = e[13] as number;
  return {
    // Each local plan axis' world image, slid back along the drawn axis to the foot's height.
    a: {
      xx: (e[0] as number) - (e[1] as number) * shearX,
      xz: (e[2] as number) - (e[1] as number) * shearZ,
      zx: (e[8] as number) - (e[9] as number) * shearX,
      zz: (e[10] as number) - (e[9] as number) * shearZ,
    },
    shearX,
    shearZ,
    // The point on the drawn axis at its foot: the footprint is the section there.
    axisX: (e[12] as number) + foot * upX,
    axisY: originY + foot * upY,
    axisZ: (e[14] as number) + foot * upZ,
    originY,
    upY,
    upLength: Math.hypot(upX, upY, upZ),
    slopeX: -nx / ny,
    slopeZ: -nz / ny,
    lean: Math.hypot(shearX, shearZ),
  };
}

/** A drawn box's plan — its footprint at the foot, as {@link BoxCollider} holds one. */
function drawnBoxPlan(frame: DrawnFrame, solid: DrawnBox): Pick<BoxCollider, 'cx' | 'cz' | 'halfX' | 'halfZ' | 'cos' | 'sin' | 'rounding'> {
  const a = frame.a;
  const yaw = solid.yaw ?? 0;
  const [wx, wz] = mapSection(a, solid.x ?? 0, solid.z ?? 0);
  const [exX, exZ] = mapSection(a, Math.cos(yaw), Math.sin(yaw));
  const [ezX, ezZ] = mapSection(a, -Math.sin(yaw), Math.cos(yaw));
  const ex = Math.hypot(exX, exZ);
  return {
    cx: frame.axisX + wx,
    cz: frame.axisZ + wz,
    halfX: Math.max(0, solid.halfX) * ex,
    // Its second side's reach square to the first: the rectangle of the parallelogram's area.
    halfZ: (Math.max(0, solid.halfZ) * Math.abs(exX * ezZ - exZ * ezX)) / ex,
    cos: exX / ex,
    sin: exZ / ex,
    rounding: (solid.rounding ?? 0) * sectionStretch(a),
  };
}

/**
 * **A world `y` at the solid's reference point, held as its distance from the
 * planet's centre** — or `NaN` where heights are plain `y` (indoors, or a
 * height that is not a place: relative, infinite). See {@link SolidHeights}.
 */
function radiusFor(x: number, z: number, y: number): number {
  if (!Number.isFinite(y) || spaceAt(x, z) !== SPACE_GARDEN) return Number.NaN;
  if (y + GROUND_SPHERE_RADIUS <= 0) return Number.NaN;
  return planetRadiusAt(x, y, z);
}

/**
 * **A solid's absolute top over column `(x, z)`, world `y`** — the one place a
 * top is read, by the mover, the ground sampler and every measure. `NaN` for a
 * relative top (a height above whoever asks, so no place at all) and
 * `Infinity` for a solid that has no top.
 */
export function solidTopAt(solid: Readonly<SolidHeights>, x: number, z: number): number {
  if (!solid.topIsAbsolute) return Number.NaN;
  if (!Number.isNaN(solid.slopeX)) return planeAt(solid, solid.topHeight, x, z);
  const slope = solid.topSlope;
  if (slope) {
    let t = slope.lengthSquared < 1e-8 ? 0 : ((x - slope.x1) * slope.dx + (z - slope.z1) * slope.dz) / slope.lengthSquared;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const top = slope.top1 + (slope.top2 - slope.top1) * t;
    return slope.radial ? yAtRadius(x, z, top) : top;
  }
  return Number.isNaN(solid.topRadius) ? solid.topHeight : yAtRadius(x, z, solid.topRadius);
}

/** A solid's base over column `(x, z)`, world `y` — `-Infinity` for one that stands on the ground. */
export function solidBaseAt(solid: Readonly<SolidHeights>, x: number, z: number): number {
  if (!Number.isNaN(solid.slopeX)) return planeAt(solid, solid.baseHeight, x, z);
  return Number.isNaN(solid.baseRadius) ? solid.baseHeight : yAtRadius(x, z, solid.baseRadius);
}

/**
 * **A drawn solid's top or base plane over `(x, z)`** — the plane square to its
 * drawn axis through the axis' point at height `h` ({@link SolidHeights.slopeX}).
 * An infinite `h` (no top, no base) is itself: there is no plane to tilt.
 */
function planeAt(solid: Readonly<SolidHeights>, h: number, x: number, z: number): number {
  if (!Number.isFinite(h)) return h;
  const rise = h - solid.axisY;
  return h + solid.slopeX * (x - solid.axisX - solid.shearX * rise) + solid.slopeZ * (z - solid.axisZ - solid.shearZ * rise);
}

/** Does `solid` lean — is its section a different place at different heights ({@link SolidHeights.shearX})? */
function sheared(solid: Readonly<SolidHeights>): boolean {
  return solid.shearX !== 0 || solid.shearZ !== 0;
}

/**
 * **World `x` carried into the frame its footprint was registered in, for a
 * question asked at world height `y`** — so the footprint as registered,
 * tested at the result, is the solid's drawn section at `y`
 * ({@link SolidHeights.shearX}). `x` itself for a plumb solid, whatever `y`.
 */
function sectionX(solid: Readonly<SolidHeights>, x: number, y: number): number {
  return solid.shearX === 0 ? x : x - sectionShiftX(solid, y);
}

/** {@link sectionX} for `z`. */
function sectionZ(solid: Readonly<SolidHeights>, z: number, y: number): number {
  return solid.shearZ === 0 ? z : z - sectionShiftZ(solid, y);
}

/**
 * **How far a solid's section at world height `y` stands from its registered
 * footprint, in world `x`** — its shear times the rise from its foot; 0 for a
 * plumb solid. The one owner of where a leaning solid is at a height: the
 * engine's queries ask it through {@link sectionX}, and a measure of the
 * engine (`check:collider-fit`) asks it here rather than restating it.
 */
export function sectionShiftX(solid: Readonly<SolidHeights>, y: number): number {
  return solid.shearX === 0 ? 0 : solid.shearX * (y - solid.axisY);
}

/** {@link sectionShiftX} for `z`. */
export function sectionShiftZ(solid: Readonly<SolidHeights>, y: number): number {
  return solid.shearZ === 0 ? 0 : solid.shearZ * (y - solid.axisY);
}

/**
 * **The height a question about the body she meets asks a solid's section
 * at** — her feet, where given; where its top is over `(x, z)` otherwise
 * ({@link topSectionY}).
 */
function bodySectionY(solid: Readonly<SolidHeights>, x: number, z: number, feetY: number): number {
  return Number.isNaN(feetY) ? topSectionY(solid, x, z) : feetY;
}

/**
 * **The height a question about where a top is asks a solid's section at** —
 * the top itself over `(x, z)`, for a solid that leans; nothing to ask for one
 * that does not (its section is its footprint at every height). A plane top's
 * section at the plane's own height over a column is exactly the top face's
 * plan, so a point is under the drawn top if and only if it is in that section.
 */
function topSectionY(solid: Readonly<SolidHeights>, x: number, z: number): number {
  return sheared(solid) ? solidTopAt(solid, x, z) : 0;
}

/**
 * **How far under a leaning solid's base her feet may be and still meet it** —
 * a margin, not anybody's height: more than the tallest mover stands, so a
 * banded solid (a canopy) is filed down to wherever the feet under it are
 * asked from ({@link sectionSpan}).
 */
const SECTION_REACH_BELOW = 4;

/** **How far past the heights a solid spans a question may still ask its section at**, metres — a jump's grace over a top, a foot below a foot on a slope. */
const SECTION_MARGIN = 1;

/**
 * **The plan shifts of every section of a leaning solid that a question asks
 * at** — from its feet's lowest (under its base, for a banded solid; below its
 * foot otherwise) to over its top, its plane top's own rise across `reach`
 * of plan included — as the least and most shift on each axis. The grid files
 * it over all of them, so a point query near any section finds it.
 */
function sectionSpan(solid: Readonly<SolidHeights>, reach: number): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const tilt = Number.isNaN(solid.slopeX) ? 0 : Math.hypot(solid.slopeX, solid.slopeZ) * reach;
  const low = Math.min(solid.axisY, Number.isFinite(solid.baseHeight) ? solid.baseHeight - SECTION_REACH_BELOW : solid.axisY) - SECTION_MARGIN - tilt;
  const high = Math.max(solid.axisY, Number.isFinite(solid.topHeight) ? solid.topHeight : solid.axisY) + SECTION_MARGIN + tilt;
  const lowX = solid.shearX * (low - solid.axisY);
  const highX = solid.shearX * (high - solid.axisY);
  const lowZ = solid.shearZ * (low - solid.axisY);
  const highZ = solid.shearZ * (high - solid.axisY);
  return { minX: Math.min(lowX, highX), maxX: Math.max(lowX, highX), minZ: Math.min(lowZ, highZ), maxZ: Math.max(lowZ, highZ) };
}

/** **The furthest any section of a solid stands from its footprint as registered** ({@link sectionSpan}) — 0 for a plumb one. */
function sectionReach(solid: Readonly<SolidHeights>, reach: number): number {
  if (!sheared(solid)) return 0;
  const span = sectionSpan(solid, reach);
  return Math.hypot(Math.max(-span.minX, span.maxX), Math.max(-span.minZ, span.maxZ));
}

/**
 * Is this solid **banded** — does it begin above the ground, a rail on an
 * overhanging deck or a canopy over a bench? A planning query about the ground
 * (`isClearCircle`, `solidDepthAt`) does not count one, and the route lattice
 * does not stamp one unless told to (`navStamped`).
 */
function banded(solid: Readonly<SolidHeights>): boolean {
  return Number.isFinite(solid.baseHeight);
}

/**
 * Where a point stands against a box's **core** (its rectangle, before the
 * rounding): the local offset of the point from the nearest core point, or —
 * inside the core — the way out through the nearest face. Shared by every
 * query that asks about a box, so the mover, the planner, the route lattice and
 * the ground sampler measure one shape.
 *
 * `distance` is how far outside the core the point is (0 inside), and `outX`
 * /`outZ` the **world** direction a body there is pushed: away from the
 * nearest core point outside, through the nearest face inside. `inside` is the
 * depth inside the core (the distance to that face), 0 outside.
 */
interface BoxReading {
  distance: number;
  inside: number;
  outX: number;
  outZ: number;
}

const boxReading: BoxReading = { distance: 0, inside: 0, outX: 0, outZ: 0 };

function readBox(box: BoxCollider, x: number, z: number): BoxReading {
  const dx = x - box.cx;
  const dz = z - box.cz;
  const lx = dx * box.cos + dz * box.sin;
  const lz = -dx * box.sin + dz * box.cos;
  const qx = lx < -box.halfX ? -box.halfX : lx > box.halfX ? box.halfX : lx;
  const qz = lz < -box.halfZ ? -box.halfZ : lz > box.halfZ ? box.halfZ : lz;
  const ox = lx - qx;
  const oz = lz - qz;
  const outsideSquared = ox * ox + oz * oz;
  let localX: number;
  let localZ: number;
  if (outsideSquared > 1e-12) {
    const distance = Math.sqrt(outsideSquared);
    boxReading.distance = distance;
    boxReading.inside = 0;
    localX = ox / distance;
    localZ = oz / distance;
  } else {
    const faceX = box.halfX - Math.abs(lx);
    const faceZ = box.halfZ - Math.abs(lz);
    boxReading.distance = 0;
    if (faceX <= faceZ) {
      boxReading.inside = faceX;
      localX = lx < 0 ? -1 : 1;
      localZ = 0;
    } else {
      boxReading.inside = faceZ;
      localX = 0;
      localZ = lz < 0 ? -1 : 1;
    }
  }
  boxReading.outX = localX * box.cos - localZ * box.sin;
  boxReading.outZ = localX * box.sin + localZ * box.cos;
  return boxReading;
}

/**
 * **How far a mover's centre at `(x, z)` must move for a body of `radius` to
 * stop overlapping `box`**, or a value ≤ 0 when it does not overlap — the box's
 * depth, the number every other collider kind gets from `minimum − distance`.
 */
/** How far a body of `radius` at `(x, z)` reaches into `wall` (negative: clear of it), as {@link CollisionWorld.deepestSolidOverlap} measures it. */
function wallDepthAt(wall: WallCollider, x: number, z: number, radius: number): number {
  const ax = wall.x2 - wall.x1;
  const az = wall.z2 - wall.z1;
  const lengthSquared = ax * ax + az * az;
  // A zero-length wall is a disc: its nearest point is its one end (see WallCollider).
  let t = lengthSquared < 1e-8 ? 0 : ((x - wall.x1) * ax + (z - wall.z1) * az) / lengthSquared;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return wall.halfThickness + radius - Math.hypot(x - (wall.x1 + ax * t), z - (wall.z1 + az * t));
}

function boxDepth(box: BoxCollider, x: number, z: number, radius: number): number {
  const reading = readBox(box, x, z);
  return box.rounding + radius - reading.distance + reading.inside;
}

/**
 * A box's core corners, in the order the old `addRectangle` walls ran:
 * (−X, −Z) → (+X, −Z) → (+X, +Z) → (−X, +Z). Axis-aligned, they are
 * `cx ± halfX, cz ± halfZ` by exactly that arithmetic, so a lattice stamping
 * these edges stamps what it stamped for the four walls.
 */
function boxCorners(box: BoxCollider): readonly (readonly [number, number])[] {
  if (box.cos === 1 && box.sin === 0) {
    return [
      [box.cx - box.halfX, box.cz - box.halfZ],
      [box.cx + box.halfX, box.cz - box.halfZ],
      [box.cx + box.halfX, box.cz + box.halfZ],
      [box.cx - box.halfX, box.cz + box.halfZ],
    ];
  }
  const corner = (sx: number, sz: number): readonly [number, number] => {
    const lx = sx * box.halfX;
    const lz = sz * box.halfZ;
    return [box.cx + lx * box.cos - lz * box.sin, box.cz + lx * box.sin + lz * box.cos];
  };
  return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
}

/**
 * A solid as {@link CollisionWorld.forEachSolid} shows it to a measure.
 * `depthAt` is how far inside the footprint a point is (negative outside),
 * `reach` the furthest the footprint gets from its centre, `halfWidth` its
 * thinnest half-width (a capsule's half-thickness, a box's short half).
 */
export interface SolidView {
  readonly shape: 'circle' | 'capsule' | 'box';
  readonly kind: string;
  readonly owner: string;
  readonly centreX: number;
  readonly centreZ: number;
  readonly halfWidth: number;
  readonly reach: number;
  /**
   * How far inside it `(x, z)` is — its footprint as registered, the ground's
   * question; given a world height `y`, its section there, which for a solid
   * that leans ({@link shearX}) is somewhere else.
   */
  depthAt(x: number, z: number, y?: number): number;
  /** Can she stand on its top at `(x, z)` — under its drawn top, on a top wide enough for her feet ({@link FOOT_HALF_WIDTH})? */
  standsAt(x: number, z: number): boolean;
  /** How far its section moves in plan per metre of height — see `SolidHeights.shearX`; `0, 0` for a plumb solid. */
  readonly shearX: number;
  readonly shearZ: number;
  topAt(x: number, z: number): number;
  baseAt(x: number, z: number): number;
  readonly topIsAbsolute: boolean;
  readonly topHeight: number;
  readonly hopHeight: number;
  readonly autoHoppable: boolean;
  readonly banded: boolean;
  /** A body that moves (the train) — see {@link SolidHeights.moving}. */
  readonly moving: boolean;
}

/**
 * How far below a collider's top the mover's feet may still be and count as
 * "cleared it". Without this a jump that just grazes the top of a wall would
 * still be caught by the collider, which reads as snagging rather than
 * hopping over — a little forgiveness here is what makes the jump feel good.
 *
 * **Exported so that nothing has to copy it.** The library's lintel over the
 * secret den's doorway (#719) is a banded collider whose base must sit under
 * the bookcase top by *more* than this grace, or a flier could slip between
 * case and lintel: its base is computed from this constant, never from a
 * retyped 0.15.
 */
export const JUMP_CLEARANCE_GRACE = 0.15;

/**
 * "Are a mover's feet, right now at `clearance`, above something this tall?"
 *
 * A pure question about *this instant*, asked every frame by `resolve` for a
 * jump already in flight. It says nothing whatever about whether the jump will
 * get across — see {@link autoHopClears} for that, and read on, because
 * conflating the two is what caused design feedback #30h.
 */
export function clearsTop(topHeight: number, clearance: number): boolean {
  return clearance + JUMP_CLEARANCE_GRACE >= topHeight;
}

/**
 * The wall top the jump's flight is *measured* to carry a mover across, in
 * metres — the number {@link autoHopClears} enforces.
 *
 * ### Why this is measured and not derived
 *
 * `JUMP_APEX_HEIGHT` is 1.2812 m, so it is tempting (and it was, until design
 * feedback #30h) to say "the hop clears anything up to the apex, plus a little
 * grace" — 1.4312 m. Every step of that is wrong:
 *
 * 1. **The apex is never reached.** Integration is a fixed number of discrete
 *    steps, so the sampled peak is below the algebraic one, and by a
 *    frame-rate-dependent amount: 1.2538 m at 120 fps, 1.2267 at 60, 1.1733 at
 *    30, and only 1.0195 at `MAX_FRAME_DELTA`.
 * 2. **Being briefly above the top is not crossing.** `AUTO_HOP_LOOKAHEAD` is
 *    0.5 m, so the hop fires half a metre before the blocking face and she
 *    reaches that face only 0.41 m up. She is then *pinned against the near
 *    face and rises in place* — the resolver holds her there and its own
 *    velocity read-back zeroes her speed every frame — and is released only
 *    once she is above the top. She must then cross the collider's whole
 *    footprint, `2·(halfThickness + moverRadius)`, **from a standing start**,
 *    before falling back below it.
 * 3. **So the honest limit depends on the footprint**, and is far below the
 *    apex. Measured (`scripts/measure-hop-clearance.mts`, worst case over
 *    20–120 fps, walk and sprint, approach angles 0–40°, every phase of the
 *    frame clock): 1.100 m across the 0.22 m-thick wooden walls, 1.045 m
 *    across the 0.34 m stone ones, 0.879 m across a 0.60 m one. Square-on at
 *    60 fps the stone figure is 1.176 m — the low numbers are the corners, and
 *    the corners are what a route has to be planned for.
 *
 * A wall above this but below the old 1.4312 m did not merely feel bad. Either
 * the wall went solid again underneath her mid-footprint and *ejected* her out
 * the far side (up to 0.59 m in a single frame — the very shove
 * `Player.update`'s escort latch exists to refuse to bank as velocity), or,
 * from 1.34 m up, she was **never released at all**: pinned at the face,
 * landing, auto-hopping, landing, forever. The park's 1.4 m wall at
 * `[3,19]→[-4,20]` was exactly that, and `NavGrid` had started routing over it.
 *
 * 1.00 m sits below the measured limit for every wall thickness the park
 * actually uses. It keeps every low garden wall hoppable — 0.7, 0.85 and 0.95 m,
 * both materials, eight walls — and drops the four the flight never honestly
 * managed: 1.15, 1.2, 1.2 and 1.25 m. {@link
 * CollisionWorld.checkHoppableColliders} enforces at boot that no registered
 * collider escapes the margin — including one too *fat* for it, which a bare
 * height ceiling cannot see.
 */
export const MAX_AUTO_HOP_HEIGHT = 1.0;

/**
 * The apex {@link MAX_AUTO_HOP_HEIGHT} and {@link measuredHopCeiling} were
 * measured against. If `JUMP_SPEED` or `GRAVITY` ever move, the measurement is
 * stale and the numbers above are fiction — which
 * {@link CollisionWorld.checkHoppableColliders} says out loud at boot rather
 * than leaving as a comment nobody re-reads.
 */
export const MEASURED_HOP_APEX = 1.2812;

/**
 * How far the live jump apex may drift from {@link MEASURED_HOP_APEX} before
 * the measurement behind {@link MAX_AUTO_HOP_HEIGHT} and
 * {@link measuredHopCeiling} is treated as stale.
 *
 * Exported because two places must agree on it and neither should own a copy:
 * {@link CollisionWorld.checkHoppableColliders} enforces it at boot, and
 * `scripts/measure-hop-clearance.mts` enforces the same thing in CI. It was
 * inline here and hand-copied there until #539 — a comment asserting the two
 * numbers matched, which is exactly the thing this codebase keeps being bitten
 * by.
 */
export const HOP_APEX_TOLERANCE = 0.001;

/**
 * The measured ceiling as a function of how far a mover must travel to cross a
 * collider — `2·(halfThickness + moverRadius)`, its full footprint plus her own
 * width on both sides.
 *
 * A straight line fitted *underneath* every measured point (see the table in
 * {@link MAX_AUTO_HOP_HEIGHT}), so it is a lower bound on the truth everywhere,
 * not a best fit through it: at 1.54 m of crossing it reads 1.112 against a
 * measured 1.112, at 1.92 m it reads 0.998 against a measured 1.045, at 2.44 m
 * it reads 0.842 against a measured 0.879.
 *
 * Used only by the boot check. The predicate itself stays a flat ceiling,
 * because a route's idea of what is hoppable should not quietly change with the
 * thickness of the wall it is looking at — but that flat ceiling is blind to a
 * collider fat enough to fall below it, which is precisely what this catches.
 */
export function measuredHopCeiling(crossing: number): number {
  return 1.574 - 0.3 * crossing;
}

/**
 * "Can a hop actually *carry* a mover over something this tall?"
 *
 * The one expression, used by the two places that plan around the answer:
 * {@link CollisionWorld.wouldAutoHopClear} (for a hop about to be fired) and
 * `world/NavGrid.ts` (which leaves a wall the walker hops out of the map
 * entirely, because a route that detoured round one would be worse than the
 * straight line). They used to be able to drift apart; now they are the same
 * call, so "a wall the auto-hop fires at is exactly a wall the route hops" is
 * true by construction rather than by comment.
 *
 * Deliberately *not* the question `resolve` asks — that one is {@link
 * clearsTop}, and a jump in flight is still governed by nothing but how high
 * her feet actually are. So the manual jump button is completely untouched by
 * this ceiling: press it at a 1.25 m wall and you get exactly the behaviour you
 * got before. What changes is only that nothing *plans* on getting over one.
 *
 * Both terms matter. The apex term means weakening the jump automatically
 * makes things stop being hoppable; the measured term means strengthening it
 * does not automatically make more things hoppable, because the measurement
 * would no longer apply — and {@link CollisionWorld.checkHoppableColliders}
 * will say so.
 */
export function autoHopClears(topHeight: number, apexClearance: number): boolean {
  return clearsTop(topHeight, apexClearance) && topHeight <= MAX_AUTO_HOP_HEIGHT;
}

/**
 * Overlaps up to this deep are ordinary contact — the everyday case of
 * walking (even sprinting) straight into a wall, tree or fountain rim — and
 * get corrected fully and instantly, exactly as before. That is what keeps
 * blocking crisp.
 *
 * Set comfortably above the deepest a full-sprint step can bury a mover in a
 * single frame (well under half a metre even at 60 fps), so ordinary
 * collision never takes the gentle path below. Anything deeper than this can
 * only really happen from spawning, teleporting or stepping *inside*
 * geometry — being already-embedded, not freshly walking into something.
 */
const SHALLOW_OVERLAP = 0.5;

/**
 * **Whether one collider pushes back on a mover at `position`, right now** —
 * the one owner of that rule, asked by {@link CollisionWorld.resolve} and by
 * {@link CollisionWorld.deepestSolidOverlap}, so the step guard in
 * `resolveMovement` measures exactly the solidity `resolve` enforces.
 *
 * - `'absent'`: a banded collider does not exist for a mover below its base —
 *   the landing rail over the open archway. See the header.
 * - `'cleared'`: over its footprint but jumped clear above it. Absolute tops
 *   compare against the mover's real feet height, so a prop she is stood on
 *   holds still under her — see the header. `feetY` is that height: her own
 *   `y`, unless the mover says otherwise (the crowd — see `resolve`).
 * - `'stepped'`: a top she is stepping up onto — no higher than
 *   `stepCeiling`, the one-step reach her ground sampler spends at this point
 *   (see {@link StepCeiling}). Not jumped over and not pushed: she is
 *   climbing onto it, exactly as onto a deck of the same height.
 * - `'solid'`: it pushes.
 */
function contactWith(
  collider: Readonly<SolidHeights>,
  position: Vector3,
  clearance: number,
  stepCeiling = -Infinity,
  moverHeight = 0,
  feetY = position.y,
  anyWidth = false,
): 'absent' | 'cleared' | 'stepped' | 'solid' {
  // A closure of the route lattice is no body: nothing meets it.
  if (collider.closure) return 'absent';
  // Below its base — her head under a canopy's underside, under the landing's
  // rail — it is not there at all. A mover with no height (a planning probe)
  // is a point at its feet, as every collider used to see every mover.
  if (banded(collider) && position.y + moverHeight <= solidBaseAt(collider, position.x, position.z)) return 'absent';
  if (!collider.topIsAbsolute) return clearsTop(collider.topHeight, clearance) ? 'cleared' : 'solid';
  const top = solidTopAt(collider, position.x, position.z);
  if (feetY + JUMP_CLEARANCE_GRACE >= top) return 'cleared';
  // A top too narrow for her feet is never stepped onto: she would pass into
  // its fattened footprint with nothing to stand on. Asked whether it holds
  // her (`anyWidth`, the wedge's question), a top within a step is a step
  // whatever its width: what she can hop clear of holds nobody.
  if (top <= stepCeiling && (anyWidth || standableTop(collider))) return 'stepped';
  return 'solid';
}

/**
 * **A body she leans on, never stands in** — a top no higher than
 * `leanCeiling` (a step over her feet, as the caller reckons it) and too
 * narrow for her feet: a chair's rolled arm, its back's roll, a rail. She
 * cannot stand on one, and pushed against it in a seat narrower than she is
 * she rests against it, as she always has; it holds her no more than a step
 * does (`standing.ts`'s `wedgeDepth`: the library's armchairs, QA on PR #722
 * round two). A step-high top she *could* stand on is no such thing: she is
 * on it or beside it, never half inside it — 0.44 m into seed 5's knee-high
 * wall was a wedge the step's exemption could not see (#843).
 *
 * Only {@link CollisionWorld.nearestClear}'s squeeze, and the depth that asks
 * whether there is one, set lean-ons aside: `resolve` still pushes off them
 * exactly as before, so a seat between two arms is sat in as it was.
 */
function leansOn(collider: Readonly<SolidHeights>, x: number, z: number, leanCeiling: number): boolean {
  if (!collider.topIsAbsolute || standableTop(collider)) return false;
  return solidTopAt(collider, x, z) <= leanCeiling;
}

/**
 * **The highest top a grounded mover may step up onto at `(x, z)`**, world Y —
 * or nothing, for a mover that is not stepping (in the air, standing still,
 * brushing past rather than walking into something, or a member of the crowd,
 * which never climbs).
 *
 * A step onto a solid's top is the same step as onto a deck of the same
 * height: `Player` hands in `stepCeilingAt` from the very reference its ground
 * sampler is asked from, carried to the point asked, so a top the lateral rule
 * lets her climb onto is a top the sampler then stands her on — the two can
 * never disagree about which heights are within a step (see `Player.update`).
 */
export type StepCeiling = (x: number, z: number) => number;

/**
 * How much deeper into something solid a single movement sub-step may leave a
 * mover than she was before it, in metres, before the step is refused — see
 * `resolveMovement`'s pinch guard. Float noise only: an ordinary resolve ends
 * in exact contact.
 */
const PINCH_TOLERANCE = 1e-4;

/**
 * **How far to the side of the way out a push still on its way may lead, as
 * a share of how far along it it goes** ({@link pushAgrees}): about six
 * degrees. The pushes and the way out measure the nearest face a little
 * differently at a fence's joins (a 0.42 m push at 120 fps ran 2 degrees off
 * the way out to the same far face); a push that is not taking her where the
 * way out goes points somewhere else entirely.
 */
const PUSH_AGREES = 0.1;

/**
 * Does a push from `(fromX, fromZ)` to `(x, z)` lead along the way from there
 * to `(toX, toZ)` — forward, no further than it, and no more than
 * {@link PUSH_AGREES} of the way to either side? `resolveMovement`'s test of
 * whether an escort under way is taking her where the way out would.
 */
function pushAgrees(fromX: number, fromZ: number, x: number, z: number, toX: number, toZ: number): boolean {
  const wayX = toX - fromX;
  const wayZ = toZ - fromZ;
  const length = Math.hypot(wayX, wayZ);
  if (!(length > 1e-9)) return false;
  const pushX = x - fromX;
  const pushZ = z - fromZ;
  const along = (pushX * wayX + pushZ * wayZ) / length;
  const aside = Math.abs(pushX * wayZ - pushZ * wayX) / length;
  return along > 0 && along <= length + 1e-6 && aside <= PUSH_AGREES * along;
}

/** `-1`, `0` or `1`: `a` before, level with, or after `b` — with infinities in their places and `NaN` level with anything. */
function order(a: number | string | boolean, b: number | string | boolean): number {
  // NaN (no such height) after every number, and level with itself: a
  // comparison that calls NaN equal to everything is no order at all, and a
  // binary insertion by it lands wherever the list's contents happen to steer.
  const aNaN = typeof a === 'number' && Number.isNaN(a);
  const bNaN = typeof b === 'number' && Number.isNaN(b);
  if (aNaN || bNaN) return aNaN === bNaN ? 0 : aNaN ? 1 : -1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A wall's top slope, for {@link heightsOrder}: absent before any. */
function slopeOrder(a: TopSlope | undefined, b: TopSlope | undefined): number {
  if (!a || !b) return a === b ? 0 : a ? 1 : -1;
  return (
    order(a.x1, b.x1) ||
    order(a.z1, b.z1) ||
    order(a.dx, b.dx) ||
    order(a.dz, b.dz) ||
    order(a.top1, b.top1) ||
    order(a.top2, b.top2) ||
    order(a.radial, b.radial)
  );
}

/**
 * Two colliders' heights, shapes in the air and labels, for
 * {@link canonicalOrder}'s tie-break: every field that changes how one
 * pushes, so two that tie are two that push alike, whichever goes first.
 */
function heightsOrder(a: Readonly<SolidHeights>, b: Readonly<SolidHeights>): number {
  return (
    order(a.topHeight, b.topHeight) ||
    order(a.baseHeight, b.baseHeight) ||
    order(a.topRadius, b.topRadius) ||
    order(a.baseRadius, b.baseRadius) ||
    slopeOrder(a.topSlope, b.topSlope) ||
    order(a.topHalf, b.topHalf) ||
    order(a.shearX, b.shearX) ||
    order(a.shearZ, b.shearZ) ||
    order(a.slopeX, b.slopeX) ||
    order(a.slopeZ, b.slopeZ) ||
    order(a.axisX, b.axisX) ||
    order(a.axisY, b.axisY) ||
    order(a.axisZ, b.axisZ) ||
    order(a.autoHoppable, b.autoHoppable) ||
    order(a.topIsAbsolute, b.topIsAbsolute) ||
    order(a.closure, b.closure) ||
    order(a.moving, b.moving) ||
    order(a.navStamped, b.navStamped) ||
    order(a.hopHeight, b.hopHeight) ||
    order(a.kind, b.kind) ||
    order(a.owner, b.owner)
  );
}

/**
 * **Where a collider goes among its kind: by where it stands and what it is,
 * never by when it was registered** (#864). The pushes that settle her take
 * colliders one after another, and between two closer together than she is
 * wide the order decides where she settles — so a world built in a different
 * order put her somewhere else. Removing a bridge's walls and boxes and
 * putting them back (`restoreWall` and `restoreBox` once appended) left the
 * same stone in a new order, and seeds 0, 6 and 14 froze her where the build
 * order did not. Every list of colliders is kept in this order, so nothing
 * that walks one can tell the order they were added in.
 */
const canonicalOrder = {
  circle: (a: Readonly<CircleCollider>, b: Readonly<CircleCollider>): number =>
    order(a.x, b.x) || order(a.z, b.z) || order(a.radius, b.radius) || heightsOrder(a, b),
  wall: (a: Readonly<WallCollider>, b: Readonly<WallCollider>): number =>
    order(a.x1, b.x1) ||
    order(a.z1, b.z1) ||
    order(a.x2, b.x2) ||
    order(a.z2, b.z2) ||
    order(a.halfThickness, b.halfThickness) ||
    order(a.topEnds, b.topEnds) ||
    order(a.topShiftX, b.topShiftX) ||
    order(a.topShiftZ, b.topShiftZ) ||
    heightsOrder(a, b),
  // A body that moves goes after everything that stands still, and among the
  // movers by the same key, taken where each one is when a newcomer is put
  // in. Movers registered before any of them moves (the unit test's engine,
  // a train's cars as it is built) come out in one order whichever order
  // they arrived in (#864) — tied by registration instead, the engine's
  // order test went red in both its sites. Once movers have moved their run
  // is no longer sorted, and a later one lands where the binary search
  // through them steers: the same place for the same build, but no longer
  // a sort, so a mover added after the others have moved is ordered by the
  // build's own sequence.
  box: (a: Readonly<BoxCollider>, b: Readonly<BoxCollider>): number =>
    order(a.moving, b.moving) ||
    order(a.cx, b.cx) ||
    order(a.cz, b.cz) ||
    order(a.halfX, b.halfX) ||
    order(a.halfZ, b.halfZ) ||
    order(a.cos, b.cos) ||
    order(a.sin, b.sin) ||
    order(a.rounding, b.rounding) ||
    heightsOrder(a, b),
};

/** Puts `item` into `list` at its place by `compare`, after any it ties with. */
function insertInOrder<T>(list: T[], item: T, compare: (a: T, b: T) => number): void {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (compare(list[mid] as T, item) <= 0) lo = mid + 1;
    else hi = mid;
  }
  list.splice(lo, 0, item);
}

/** A collider of any of the three shapes. */
type AnyCollider = CircleCollider | WallCollider | BoxCollider;

/** Its footprint's signed depth at `(x, z)`, its section at `sectionY`: positive inside, metres. */
function footprintDepth(solid: Readonly<AnyCollider>, x: number, z: number, sectionY: number): number {
  if ('radius' in solid) return solid.radius - Math.hypot(sectionX(solid, x, sectionY) - solid.x, sectionZ(solid, z, sectionY) - solid.z);
  if ('x1' in solid) return wallFootprintDepth(solid, sectionX(solid, x, sectionY), sectionZ(solid, z, sectionY));
  return boxDepth(solid as BoxCollider, sectionX(solid, x, sectionY), sectionZ(solid, z, sectionY), 0);
}

/** How near two footprints must come to be one stepped surface ({@link stairStep}), metres. */
const STAIR_JOIN = 0.01;

/**
 * **The solid tops she stands on at `(x, z)`**, feet at `feetY` — standable,
 * level with her feet ({@link ONE_WALK}), her middle over them — into
 * `floors`. Empty on the ground, or in the air.
 */
function floorsUnder(
  floors: AnyCollider[],
  x: number,
  z: number,
  feetY: number,
  sectionY: number,
  circles: readonly CircleCollider[],
  walls: readonly WallCollider[],
  boxes: readonly BoxCollider[],
): void {
  floors.length = 0;
  const take = (solid: AnyCollider): void => {
    if (!standableTop(solid) || !(Math.abs(solidTopAt(solid, x, z) - feetY) <= ONE_WALK)) return;
    if (footprintDepth(solid, x, z, sectionY) >= 0) floors.push(solid);
  };
  for (const circle of circles) take(circle);
  for (const wall of walls) take(wall);
  for (const box of boxes) take(box);
}

/**
 * **The next step of the stepped top she stands on** — a standable top no
 * more than a step over her feet, its footprint touching that of a top she
 * stands on ({@link floorsUnder}), her middle outside it. A bridge's parapet
 * is a run of capsules whose tops climb 0.2 m from one to the next, each
 * shorter than her radius: stood on one, her body is always in the next, so
 * every rest on a parapet read as in something, and the push off the next
 * one up walked her down the run (the park census, seeds 0, 1, 11 and 15).
 * It is a stair: the next step is somewhere she steps, never a wall, as
 * every step-high top is when she walks onto it. A knee-high wall she stands
 * beside on the ground is no such thing — the ground is no solid's top — and
 * still holds her (#843: 0.44 m inside it).
 *
 * Only on her feet (`resolveMovement`'s `onFoot`). In the air she stands on
 * nothing, and a step-high top is a wall to her there, as it is to any jump.
 * Coming down on a train engine's boiler beside its chimney, a hop along the
 * planet's up (#842) landed her 0.45 m into the chimney's side with the cab
 * at her back. The chimney's push put her 0.33 m into the cab, and the cab,
 * read as the boiler's next step, did not push back: she was walked off the
 * engine's top (seed 0, check:solids clause 13's jumps). Met as a body in the
 * air, the cab gives her back, as on `main`.
 */
function stairStep(floors: readonly AnyCollider[], solid: Readonly<AnyCollider>, x: number, z: number, feetY: number, sectionY: number): boolean {
  if (floors.length === 0 || !standableTop(solid)) return false;
  const top = solidTopAt(solid, x, z);
  if (!(top > feetY && top <= feetY + BUILDING_STEP_UP)) return false;
  const depth = footprintDepth(solid, x, z, sectionY);
  if (depth >= 0) return false;
  const e = 1e-3;
  const gx = footprintDepth(solid, x + e, z, sectionY) - footprintDepth(solid, x - e, z, sectionY);
  const gz = footprintDepth(solid, x, z + e, sectionY) - footprintDepth(solid, x, z - e, sectionY);
  const g = Math.hypot(gx, gz);
  if (!(g > 1e-12)) return false;
  // The nearest point of its outline: where her body meets it.
  const qx = x - (gx / g) * depth;
  const qz = z - (gz / g) * depth;
  for (const floor of floors) if (floor !== solid && footprintDepth(floor, qx, qz, sectionY) >= -STAIR_JOIN) return true;
  return false;
}

/**
 * **Two tops this close in height are the same top**, metres — the
 * standing question {@link CollisionWorld.nearestClear} asks with `onTop`:
 * float noise between the height a top was found at and the height asked.
 */
const TOP_MATCH = 1e-3;

/**
 * **Tops this close in height, where she stands, are one walk**, metres — the
 * keep-ins {@link CollisionWorld.nearestClear}'s `onTop` may stand her on
 * (and, with its `stepsDown`, tops lower than that).
 * Not only the top under her: a bridge's parapet is a run of capsules whose
 * tops climb a centimetre or two from one to the next, and stood on one at a
 * joint, 0.25 m into the next one up, the only stand asked for was on the
 * capsule under her, which had none clear of its neighbour — so the way out
 * went off the parapet altogether, over a drop the end-of-frame hold refused,
 * every frame (seed 1). As much as a step down may be before it is asked
 * about (`standing.ts`'s `STEP_DOWN_ASKED`).
 */
const ONE_WALK = 0.1;

/**
 * **How far inside a top's edge a stand on it is sought**, metres — so the
 * place {@link CollisionWorld.nearestClear} finds is on the top by
 * {@link CollisionWorld.highestTopAt}'s own rule, not on its rim by a
 * rounding error.
 */
const KEEP_IN_INSET = 0.01;

/**
 * **How far {@link CollisionWorld.resolveMovement} looks for a way out of a
 * squeeze**, metres. Seed 5's slot between a wall and two bushes is closed for
 * 2.65 m either side of its middle; past this she is pushed as before and the
 * wedge rescue (`Player`) puts her down.
 */
const SQUEEZE_REACH = 3;

/**
 * The speed, in metres per second, at which a *deep* overlap (see
 * {@link SHALLOW_OVERLAP}) is allowed to resolve.
 *
 * This is the fix for design feedback #17 — "the fling": previously a deep
 * overlap (e.g. spawning inside the fountain's collider) was corrected in a
 * single frame, however large the overlap. `Player`/`NpcCharacter` derive
 * their velocity from how far `resolve` just moved them, so a multi-metre
 * one-frame correction read back as a multi-metre-per-second velocity spike
 * that barely decelerated — a launch, not a nudge. Capping the correction
 * speed here caps that derived velocity at the source, and spreads a deep
 * escort out over the handful of frames it actually takes, however deep the
 * overlap. Chosen well below the player's own walking pace so being
 * depenetrated never feels like it could be mistaken for a shove *by* the
 * game — it reads as being calmly walked back out.
 *
 * Exported so that a second, smaller piece of depenetration (see
 * {@link circleSeparation}, below — the player↔NPC push-apart) can cap
 * itself at the exact same gentle speed rather than inventing its own number.
 */
export const MAX_DEPENETRATION_SPEED = 3;

/**
 * How far outside the soft play boundary that boundary still has an opinion,
 * in metres.
 *
 * The play bounds are the leash for **the space you are in** — `setPlayBounds`
 * is called on every change of space, and the garden, the castle interior and
 * each hotel room take it in turn. Nothing in the world says so, though, and
 * `resolve` below happily applied whichever leash was currently fitted to
 * *anybody* who asked, however far away they were: signed distance is negative
 * outside, so a character standing in a hotel room six hundred metres from the
 * park read as "outside the park by 754 m" and was pushed the whole way in.
 * Not gradually, either — `NpcCharacter` calls `resolve` with the default
 * `dt = Infinity`, so the escort budget is infinite and the correction lands
 * in a single frame. Measured on 7 August 2026: a body at the hotel lobby's
 * origin, with the garden bounds set, arrives at (−75, 57) after **one** call.
 *
 * That was a live bug before any of this: every park child was teleported into
 * the castle interior's own bounds circle the instant the player stepped
 * indoors, and teleported back out to the park's rim when she left. It became
 * unignorable when the hotel's guests became real NPC bodies (Jim's "they
 * should be the same code"), because they would have been dragged out of the
 * hotel and into the park the moment the player left.
 *
 * So: **something this far outside the current boundary is not outside the
 * park, it is somewhere else, and the park's edge has nothing to say about
 * it.** 100 m is chosen to be far larger than any overshoot a walker can
 * legitimately produce against a boundary they are actually stood next to (the
 * whole garden is ~110 m across, and a leashed walker is only ever their own
 * radius past the line), and far smaller than the gap between two spaces — the
 * hotel's rooms are 260 m apart and the castle interior is 848 m from the park.
 * Inside the garden, nothing about the leash changes.
 */
const BOUNDARY_LEASH_REACH = 100;

/** An edge gap that far outside the boundary is another space — {@link BOUNDARY_LEASH_REACH}'s one comparison. */
function beyondLeash(edgeGap: number): boolean {
  return edgeGap <= -BOUNDARY_LEASH_REACH;
}

/**
 * How much of a collider's own half-footprint a single movement sub-step is
 * allowed to cover — see {@link CollisionWorld.resolveMovement}.
 *
 * `resolve` is a *point test*: it looks at where a mover has ended up, never
 * at the line she took to get there. A step longer than the thing she is
 * walking into simply lands on the far side of it, and then the resolver —
 * which pushes out of the *nearest* face, because that is the right answer
 * every other time — helpfully finishes the job and shoves her out the back.
 * That is the tunnel, and it is at any height, because a collider she is not
 * overlapping at either end of the step is a collider that never gets asked
 * about her height at all.
 *
 * Half is the margin over the number that would only just do. The step cannot
 * cross the mid-plane of the thinnest registered collider (its half-thickness
 * plus the mover's own radius) without a sample landing inside, so half of
 * that leaves a whole step's worth of slack for the case where a correction
 * has left her *already* part-way in — the tail of an escort, most of all.
 *
 * This is perpendicular-distance reasoning, so it holds at every approach
 * angle, glancing included: crossing a band of width `w` means covering `w` of
 * perpendicular distance, which needs a step of at least `w` however it is
 * pointed. It is exactly the property a swept test against a wall's centre
 * line does *not* have.
 */
const SUBSTEP_FOOTPRINT_FRACTION = 0.5;

/**
 * A ceiling on sub-steps per movement, purely as a guard against a degenerate
 * collider (a zero-radius circle registered by accident, say) turning the
 * substep count into an unbounded loop and hanging the game.
 *
 * It is not reached in play and is not meant to be: `MAX_FRAME_DELTA` (1/12 s)
 * times a full sprint (11.1 m/s) is 0.93 m, and against the park's thinnest
 * collider that is three sub-steps.
 */
export const MAX_SUBSTEPS = 16;

/** Bucket size of {@link CollisionWorld.solidDepthAt}'s grid, metres. */
const SOLID_GRID = 4;

/** One cell of that grid: every collider whose bound reaches into it. */
interface SolidBucket {
  readonly circles: CircleCollider[];
  readonly walls: WallCollider[];
  readonly boxes: BoxCollider[];
  /**
   * The walls whose tops are drawn away from their footprints (the garden
   * walls, `toppedShifted`), filed by where their tops are — what
   * `highestTopAt` asks of them. They are filed by footprint in `walls` too,
   * for everything that meets their sides.
   */
  readonly shiftedTops: WallCollider[];
}

/**
 * **More cells than this, and a collider is not filed cell by cell** — it goes
 * in the grid's `wide` bucket, which every query reads. A 10 km test wall
 * (`measure-wall-tunnelling.mts`) filed into 2,500 cells cost 0.6 ms to grid,
 * in every one of the ~200,000 fresh worlds that check builds: ten times
 * `main`'s whole running time for it on CI. A wide collider is asked about at
 * every point instead, which its own distance test answers exactly.
 */
const WIDE_CELLS = 256;

/** The grid's cell key: one number, `i` and `j` packed (|j| well under 2^21). */
function gridKey(i: number, j: number): number {
  return i * 4194304 + j;
}

/** The solids grid: its cells, the wide colliders every cell shares, and the revision it was built at. */
interface SolidGrid {
  readonly revision: number;
  readonly cells: Map<number, SolidBucket>;
  readonly wide: SolidBucket;
  /** What `bucketsAt` hands back: each cell with the wide bucket, built once, so a query allocates nothing. */
  readonly withWide: Map<number, readonly SolidBucket[]>;
  readonly wideOnly: readonly SolidBucket[];
  /** Each collider's place in its own list as the grid was built: the order a gathered query visits them in ({@link CollisionWorld.gatherNear}). */
  readonly order: Map<SolidHeights, number>;
}

/**
 * Every bucketed gather's stamp ({@link SolidHeights.visit}): one counter for
 * every world, because a collider can be in several (a `near` view holds the
 * same objects as the world it was cut from).
 */
let gatherStamp = 0;

/**
 * **How far a gathered `resolve` may push her from where it gathered** before
 * it stops trusting what it gathered: further than this, it starts again from
 * where she was over every collider in the world. A push is her overlap at
 * most, a few centimetres walking into a wall and an escort's budget beyond;
 * a metre is far more than one call ever moves her.
 */
const RESOLVE_REACH = 1;

/** More grid cells than this round a gather, and the query scans every collider instead. */
const GATHER_MAX_CELLS = 64;

/** What {@link CollisionWorld.resolveMovement} reports about one movement. */
export interface MovementResult {
  clearedWall: boolean;
  escorting: boolean;
  corrected: boolean;
}

/** A world with no more colliders than this is scanned whole: gathering costs more than it saves there. */
const GATHER_MIN_SOLIDS = 48;

export class CollisionWorld {
  private readonly circles: CircleCollider[] = [];
  private readonly walls: WallCollider[] = [];
  private readonly boxes: BoxCollider[] = [];
  /** Source of {@link CircleCollider.id} — see {@link addCircle}. */
  private nextCircleId = 0;

  /**
   * True if a disc at (x, z) touches nothing registered so far. A *planning*
   * query — the layout generator and the station placer ask it before
   * building somewhere — so it reads whatever has been registered at the
   * time it is called, exactly like the boot asserts do.
   */
  /**
   * **Name what is near a point** — every collider within `reach` of a probe
   * of `radius` at `(x, z)`, as text. A diagnostic, for a placer that was
   * refused and wants to say by what (the bridge search's `LGP_DEBUG_BRIDGE`
   * line said "collider" and nothing else). Colliders carry no names, so
   * this describes their shape: a circle's radius says tree trunk (0.3–0.5)
   * from lamp post (0.2) from stall (metres); a wall its length and height.
   */
  describeNear(x: number, z: number, radius: number, reach = 1): string[] {
    const out: string[] = [];
    for (const circle of this.circles) {
      const gap = Math.hypot(circle.x - x, circle.z - z) - circle.radius - radius;
      if (gap <= reach) {
        out.push(
          `circle#${circle.id} at (${circle.x.toFixed(1)}, ${circle.z.toFixed(1)}) r=${circle.radius.toFixed(2)} gap=${gap.toFixed(2)}`,
        );
      }
    }
    for (const wall of this.walls) {
      const dx = wall.x2 - wall.x1;
      const dz = wall.z2 - wall.z1;
      const lengthSq = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - wall.x1) * dx + (z - wall.z1) * dz) / lengthSq));
      const gap = Math.hypot(wall.x1 + t * dx - x, wall.z1 + t * dz - z) - wall.halfThickness - radius;
      if (gap <= reach) {
        out.push(
          `wall (${wall.x1.toFixed(1)}, ${wall.z1.toFixed(1)})-(${wall.x2.toFixed(1)}, ${wall.z2.toFixed(1)}) ` +
            `half=${wall.halfThickness.toFixed(2)} top=${wall.topHeight.toFixed(1)} gap=${gap.toFixed(2)}`,
        );
      }
    }
    for (const box of this.boxes) {
      const gap = -boxDepth(box, x, z, radius);
      if (gap <= reach) {
        out.push(
          `box at (${box.cx.toFixed(1)}, ${box.cz.toFixed(1)}) ${(2 * box.halfX).toFixed(2)}x${(2 * box.halfZ).toFixed(2)} ` +
            `round=${box.rounding.toFixed(2)} top=${box.topHeight.toFixed(1)} gap=${gap.toFixed(2)}`,
        );
      }
    }
    return out;
  }

  /** The owner every collider registered now is filed under — see {@link ownedBy}. */
  private currentOwner = '';

  /**
   * **Files every collider `build` registers under `owner`** — `'castle'`,
   * `'hotel'`, `'booth'`, `'boundary wall'` — so a measure can ask what a solid
   * *is* (`test/procgen`'s `noDrawnPavingUnderASolid` holds paving off
   * buildings and booths). Nests: the innermost owner wins. Changes nothing
   * about how anything collides.
   */
  ownedBy<T>(owner: string, build: () => T): T {
    const outer = this.currentOwner;
    this.currentOwner = owner;
    try {
      return build();
    } finally {
      this.currentOwner = outer;
    }
  }

  /** The kind every collider registered now is filed under — see {@link kinded}. */
  private currentKind = '';
  /** Whether what is registered now is a closure, not a body — see {@link asClosure}. */
  private currentClosure = false;
  private currentTopHalf = Number.NaN;
  private currentTopEnds = Number.NaN;
  private currentTopShiftX = 0;
  private currentTopShiftZ = 0;
  /** Every wall registered with a shifted top ({@link toppedShifted}). */
  private readonly shiftedTops: WallCollider[] = [];

  /**
   * **Every solid `build` registers has a top `half` either side of its line**
   * (a wall) or round its centre (a circle) — narrower than its footprint,
   * which stays what she bumps. For a rail, a post, a panel: drawn a few
   * centimetres wide and fattened to be met square, and stood on only where
   * drawn — not at all when under {@link FOOT_HALF_WIDTH}. Nests like
   * {@link kinded}.
   */
  toppedNarrow<T>(half: number, build: () => T): T {
    const outer = this.currentTopHalf;
    this.currentTopHalf = half;
    try {
      return build();
    } finally {
      this.currentTopHalf = outer;
    }
  }

  /**
   * **Every wall `build` registers has a square-ended top, running `beyond`
   * metres past each end** — what a square-ended thing is drawn with, where
   * the capsule's round ends, kept for her to bump and slide round, would be a
   * top over nothing drawn. Changes nothing she bumps, nothing a planner or a
   * lattice reads: only where she can stand. Nests like {@link kinded}.
   */
  toppedSquare<T>(beyond: number, build: () => T): T {
    const outer = this.currentTopEnds;
    this.currentTopEnds = beyond;
    try {
      return build();
    } finally {
      this.currentTopEnds = outer;
    }
  }

  /**
   * **Every wall `build` registers has its top drawn `(dx, dz)` from its
   * footprint** — a rigid thing stood on the sphere from its foot, whose top
   * leans out along the local up ({@link WallCollider.topShiftX}). Changes
   * only where she can stand: what she bumps, and what a planner or a lattice
   * reads, is the footprint as registered. Nests like {@link kinded}.
   */
  toppedShifted<T>(dx: number, dz: number, build: () => T): T {
    const outerX = this.currentTopShiftX;
    const outerZ = this.currentTopShiftZ;
    this.currentTopShiftX = dx;
    this.currentTopShiftZ = dz;
    try {
      return build();
    } finally {
      this.currentTopShiftX = outerX;
      this.currentTopShiftZ = outerZ;
    }
  }


  /**
   * **Files every collider `build` registers as one kind of thing** — "garden
   * wall", "lamp post", "castle bench" — so a measure can say what a solid is
   * when it reports one (`check:solids`' census groups by it). Nests: the
   * innermost kind wins. Changes nothing about how anything collides.
   */
  kinded<T>(kind: string, build: () => T): T {
    const outer = this.currentKind;
    this.currentKind = kind;
    try {
      return build();
    } finally {
      this.currentKind = outer;
    }
  }

  /**
   * **Every collider `build` registers is a closure of the route lattice, not a
   * body** ({@link SolidHeights.closure}) — stamped by `NavGrid`, read by the
   * planner's ground queries, met by nobody. For ground the router and the
   * park's planner must treat as taken where nothing she can see stands — the
   * railway's corridor, the claim round a filled cart — and that must never be
   * what stops her: Jim's ruling is that what stops her is something she can
   * see, of its real height. Nests like {@link kinded}.
   */
  asClosure<T>(build: () => T): T {
    const outer = this.currentClosure;
    this.currentClosure = true;
    try {
      return build();
    } finally {
      this.currentClosure = outer;
    }
  }

  /**
   * **Is `(x, z)` inside a closure's footprint** ({@link asClosure}) — ground
   * the route lattice keeps off, such as the railway's corridor between its
   * fences? For a measure asking where she could stand to jump from, which
   * is never the line itself. Bucketed.
   */
  closedAt(x: number, z: number): boolean {
    for (const bucket of this.bucketsAt(x, z)) {
      for (const circle of bucket.circles) {
        if (circle.closure && (x - circle.x) ** 2 + (z - circle.z) ** 2 <= circle.radius * circle.radius) return true;
      }
      for (const wall of bucket.walls) {
        if (!wall.closure) continue;
        const ax = wall.x2 - wall.x1;
        const az = wall.z2 - wall.z1;
        const lengthSquared = ax * ax + az * az;
        let t = lengthSquared < 1e-8 ? 0 : ((x - wall.x1) * ax + (z - wall.z1) * az) / lengthSquared;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        if (Math.hypot(x - (wall.x1 + ax * t), z - (wall.z1 + az * t)) <= wall.halfThickness) return true;
      }
      for (const box of bucket.boxes) if (box.closure && boxDepth(box, x, z, 0) >= 0) return true;
    }
    return false;
  }

  /** How many closures ({@link asClosure}) are registered — for a measure's coverage line. */
  get closureCount(): number {
    let n = 0;
    for (const solid of [...this.circles, ...this.walls, ...this.boxes]) if (solid.closure) n += 1;
    return n;
  }

  /**
   * **For a check's mutation only: every top is as wide as its footprint** —
   * the width rule ({@link FOOT_HALF_WIDTH}, {@link toppedNarrow}) switched off
   * for every solid registered so far, so `check:solids` can show that what
   * guards the railway is height alone (`SOLIDS_PROVE=guards-alone`). Never
   * called by the game.
   */
  everyTopWide(): void {
    for (const solid of [...this.circles, ...this.walls, ...this.boxes]) solid.topHalf = Number.NaN;
  }

  /**
   * The heights record every registration shares — {@link SolidHeights}.
   * `(x, z)` is the solid's reference point, where its top and base were
   * measured; out in the park both are held as radii from there.
   */
  private heights(
    x: number,
    z: number,
    topHeight: number,
    autoHoppable: boolean,
    topIsAbsolute: boolean,
    baseHeight: number,
    navStamped: boolean,
    hopHeight: number,
  ): SolidHeights {
    return {
      topHeight,
      autoHoppable,
      topIsAbsolute,
      baseHeight,
      navStamped,
      owner: this.currentOwner,
      kind: this.currentKind,
      topRadius: topIsAbsolute ? radiusFor(x, z, topHeight) : Number.NaN,
      baseRadius: radiusFor(x, z, baseHeight),
      // A relative top is its own hop height; an absolute one plans no hop
      // unless it says how tall it stands.
      hopHeight: !topIsAbsolute ? topHeight : hopHeight,
      topHalf: this.currentTopHalf,
      closure: this.currentClosure,
      shearX: 0,
      shearZ: 0,
      axisX: 0,
      axisY: 0,
      axisZ: 0,
      slopeX: Number.NaN,
      slopeZ: Number.NaN,
      moving: false,
      visit: 0,
    };
  }

  /**
   * **How deep (x, z) stands inside the deepest ground-standing solid** —
   * metres inside a circle's rim or a wall's band, the larger of the two;
   * negative where the point is clear of everything, by how much. Banded
   * colliders (a `baseHeight` above the ground) are not solid here, the same
   * reading {@link isClearCircle} gives. A planning and measuring query: what
   * the drawn paving is laid over is asked of the colliders, the one owner of
   * every footprint (`test/procgen`'s `noDrawnPavingUnderASolid`).
   */
  solidDepthAt(x: number, z: number, owners?: ReadonlySet<string>): { depth: number; what: string; owner: string } {
    let depth = -Infinity;
    let what = '';
    let owner = '';
    for (const bucket of this.bucketsAt(x, z)) {
      for (const circle of bucket.circles) {
        if (banded(circle)) continue;
        if (owners && !owners.has(circle.owner)) continue;
        const here = circle.radius - Math.hypot(x - circle.x, z - circle.z);
        if (here > depth) {
          depth = here;
          owner = circle.owner;
          what = `circle#${circle.id} at (${circle.x.toFixed(1)}, ${circle.z.toFixed(1)}) r=${circle.radius.toFixed(2)} top=${circle.topHeight.toFixed(2)}`;
        }
      }
      for (const wall of bucket.walls) {
        if (banded(wall)) continue;
        if (owners && !owners.has(wall.owner)) continue;
        const abx = wall.x2 - wall.x1;
        const abz = wall.z2 - wall.z1;
        const lengthSq = abx * abx + abz * abz || 1;
        const t = Math.max(0, Math.min(1, ((x - wall.x1) * abx + (z - wall.z1) * abz) / lengthSq));
        const here = wall.halfThickness - Math.hypot(x - (wall.x1 + abx * t), z - (wall.z1 + abz * t));
        if (here > depth) {
          depth = here;
          owner = wall.owner;
          what =
            `wall (${wall.x1.toFixed(1)}, ${wall.z1.toFixed(1)})-(${wall.x2.toFixed(1)}, ${wall.z2.toFixed(1)}) ` +
            `half=${wall.halfThickness.toFixed(2)} top=${wall.topHeight.toFixed(2)}${wall.topIsAbsolute ? ' abs' : ''}${wall.autoHoppable ? ' hoppable' : ''}`;
        }
      }
      for (const box of bucket.boxes) {
        if (banded(box)) continue;
        if (owners && !owners.has(box.owner)) continue;
        const here = boxDepth(box, x, z, 0);
        if (here > depth) {
          depth = here;
          owner = box.owner;
          what =
            `box at (${box.cx.toFixed(1)}, ${box.cz.toFixed(1)}) ${(2 * box.halfX).toFixed(2)}x${(2 * box.halfZ).toFixed(2)} ` +
            `round=${box.rounding.toFixed(2)} top=${box.topHeight.toFixed(2)}${box.topIsAbsolute ? ' abs' : ''}`;
        }
      }
    }
    return { depth, what: owner ? `${owner} ${what}` : what, owner };
  }

  /**
   * **The top of the highest solid under `(x, z)` that is no higher than
   * `ceiling`** — world Y, or `-Infinity` where no solid's footprint covers the
   * point or every one that does is out of reach.
   *
   * This is the half of "gravity drops her onto whatever is highest beneath
   * her" that the solids own: a jump that carries her over a bench lands her
   * on the bench because the bench is solid, not because something else was
   * told there is floor up there. The ground sampler (`standing.ts`) asks this
   * beside the terrain, the decks and the ramps, with the same step reach it
   * spends on them, and takes the higher answer.
   *
   * Only a top that is a height in the world can be stood on. A collider with
   * no top at all (`topHeight` Infinity — nothing should be, once every solid
   * says how tall it is) is never offered, and nor is a relative top, which is
   * a height above *whoever is asking* and so is no place at all.
   *
   * A point test at her centre, on the solid's own footprint — the shape her
   * body is pushed out of — so the edge she slides off and the edge she is
   * stopped by are one edge. Bucketed: a few colliders per call, not thousands.
   */
  highestTopAt(x: number, z: number, ceiling: number): number {
    let best = -Infinity;
    if (!this.anyTopToStandOn()) return best;
    for (const bucket of this.bucketsAt(x, z)) {
      for (const circle of bucket.circles) {
        if (!circle.topIsAbsolute || circle.closure) continue;
        const ty = topSectionY(circle, x, z);
        const dx = sectionX(circle, x, ty) - circle.x;
        const dz = sectionZ(circle, z, ty) - circle.z;
        if (dx * dx + dz * dz > circle.radius * circle.radius) continue;
        if (!standsWithin(circle, Math.hypot(dx, dz))) continue;
        const top = solidTopAt(circle, x, z);
        if (!Number.isFinite(top) || top > ceiling || top <= best) continue;
        best = top;
      }
      for (const wall of bucket.walls) {
        // A wall whose top is drawn away from its footprint is asked below,
        // where its top is — not by the bucket its footprint fell in.
        if (!wall.topIsAbsolute || !unshifted(wall) || wall.closure) continue;
        if (!wallTopCovers(wall, x, z)) continue;
        const top = solidTopAt(wall, x, z);
        if (!Number.isFinite(top) || top > ceiling || top <= best) continue;
        best = top;
      }
      for (const box of bucket.boxes) {
        if (!box.topIsAbsolute || box.closure) continue;
        const ty = topSectionY(box, x, z);
        if (boxDepth(box, sectionX(box, x, ty), sectionZ(box, z, ty), 0) < 0) continue;
        if (!standableTop(box)) continue;
        const top = solidTopAt(box, x, z);
        if (!Number.isFinite(top) || top > ceiling || top <= best) continue;
        best = top;
      }
      // The walls with shifted tops (the garden walls), filed by where their tops are.
      for (const wall of bucket.shiftedTops) {
        if (!wall.topIsAbsolute || wall.closure) continue;
        if (!wallTopCovers(wall, x, z)) continue;
        const top = solidTopAt(wall, x, z);
        if (!Number.isFinite(top) || top > ceiling || top <= best) continue;
        best = top;
      }
    }
    return best;
  }

  /**
   * **The highest top she could step up onto by walking into `(x, z)`** — the
   * top of the highest solid whose *footprint* covers the point, wide enough
   * anywhere to stand on, no higher than `ceiling`. {@link highestTopAt} asks
   * where a top is drawn, which is where she stands; this asks what she is
   * walking into, which is the body she meets.
   *
   * They differ only where a top is not over the whole of its footprint: a
   * garden wall's top drawn out along the planet's lean (`toppedShifted`), or
   * a top narrower than the body under it (`topHalf`). Asked where the top is,
   * a step-high wall was no step until her front edge was over its drawn top —
   * and pressed against its face, it never was: 0.035 m short on seed 5's
   * stone wall at (−49.6, 61.6), whose top the lean draws 0.135 m outward,
   * and the auto-hop rightly called it a step, so she stood there (QA on PR
   * #722, round two).
   *
   * The body she meets is met at her feet: given `feetY`, a solid that leans
   * ({@link SolidHeights.shearX}) is asked its section there, where her drawn
   * body walks into it. Without, where its top is over the point.
   */
  stepTopAt(x: number, z: number, ceiling: number, feetY = Number.NaN): number {
    let best = -Infinity;
    if (!this.anyTopToStandOn()) return best;
    for (const bucket of this.bucketsAt(x, z)) {
      for (const circle of bucket.circles) {
        if (!circle.topIsAbsolute || !standableTop(circle)) continue;
        const sy = sheared(circle) ? bodySectionY(circle, x, z, feetY) : 0;
        const dx = sectionX(circle, x, sy) - circle.x;
        const dz = sectionZ(circle, z, sy) - circle.z;
        if (dx * dx + dz * dz > circle.radius * circle.radius) continue;
        const top = solidTopAt(circle, x, z);
        if (!Number.isFinite(top) || top > ceiling || top <= best) continue;
        best = top;
      }
      for (const wall of bucket.walls) {
        if (!wall.topIsAbsolute || !standableTop(wall)) continue;
        const sy = sheared(wall) ? bodySectionY(wall, x, z, feetY) : 0;
        const px = sectionX(wall, x, sy);
        const pz = sectionZ(wall, z, sy);
        const ax = wall.x2 - wall.x1;
        const az = wall.z2 - wall.z1;
        const lengthSquared = ax * ax + az * az;
        let t = lengthSquared < 1e-8 ? 0 : ((px - wall.x1) * ax + (pz - wall.z1) * az) / lengthSquared;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = px - (wall.x1 + ax * t);
        const dz = pz - (wall.z1 + az * t);
        if (dx * dx + dz * dz > wall.halfThickness * wall.halfThickness) continue;
        const top = solidTopAt(wall, x, z);
        if (!Number.isFinite(top) || top > ceiling || top <= best) continue;
        best = top;
      }
      for (const box of bucket.boxes) {
        if (!box.topIsAbsolute || !standableTop(box)) continue;
        const sy = sheared(box) ? bodySectionY(box, x, z, feetY) : 0;
        if (boxDepth(box, sectionX(box, x, sy), sectionZ(box, z, sy), 0) < 0) continue;
        const top = solidTopAt(box, x, z);
        if (!Number.isFinite(top) || top > ceiling || top <= best) continue;
        best = top;
      }
    }
    // Where a top is drawn is a place to step too, footprint or not: a top
    // overhanging her side of a wall is met before the wall is.
    const drawn = this.highestTopAt(x, z, ceiling);
    return drawn > best ? drawn : best;
  }

  /**
   * **Where she meets the first face ahead that stands over her feet** — a
   * standable top more than `above` and at most `under` over `(x, feetY, z)`,
   * whose footprint the line she walks (unit `(ux, uz)`) enters within
   * `reach` — written to `out` as the point a body's `radius` back from that
   * entry ({@link FACE_TOP_INSIDE}: the point the auto-hop judges the same
   * face from). False when no such face is ahead.
   */
  faceMeetAhead(
    x: number,
    z: number,
    ux: number,
    uz: number,
    reach: number,
    radius: number,
    feetY: number,
    above: number,
    under: number,
    out: { x: number; z: number },
  ): boolean {
    if (!this.anyTopToStandOn()) return false;
    const gathered = this.gatherNear(x + (ux * reach) / 2, z + (uz * reach) / 2, reach / 2 + 0.05);
    let best = Infinity;
    const consider = (solid: SolidHeights, depthAt: (px: number, pz: number) => number): void => {
      if (!solid.topIsAbsolute || !standableTop(solid)) return;
      const entry = entryAlong(x, z, ux, uz, Math.min(reach, best), radius, depthAt);
      if (!(entry < best)) return;
      const top = solidTopAt(solid, x + ux * (entry + FACE_TOP_INSIDE), z + uz * (entry + FACE_TOP_INSIDE));
      if (!Number.isFinite(top)) return;
      const rise = riseBetween(x, feetY, z, x + ux * (entry + FACE_TOP_INSIDE), top, z + uz * (entry + FACE_TOP_INSIDE));
      if (rise <= above || rise > under) return;
      best = entry;
    };
    // Each face where her drawn body meets it: at her feet ({@link SolidHeights.shearX}).
    for (const circle of gathered ? this.nearCircles : this.circles) {
      consider(circle, (px, pz) => circle.radius - Math.hypot(sectionX(circle, px, feetY) - circle.x, sectionZ(circle, pz, feetY) - circle.z));
    }
    for (const wall of gathered ? this.nearWalls : this.walls) consider(wall, (px, pz) => wallFootprintDepth(wall, sectionX(wall, px, feetY), sectionZ(wall, pz, feetY)));
    for (const box of gathered ? this.nearBoxes : this.boxes) consider(box, (px, pz) => boxDepth(box, sectionX(box, px, feetY), sectionZ(box, pz, feetY), 0));
    if (!Number.isFinite(best)) return false;
    out.x = x + ux * (best - radius);
    out.z = z + uz * (best - radius);
    return true;
  }

  /**
   * **The highest top she could stand on, of anything a body of `radius` at `(x, z)` reaches into,
   * over `above` and no higher than `ceiling`** — world `y`, or `-Infinity`.
   * Not where a top is under her middle ({@link highestTopAt}): what is under
   * any of her, for a descent into a crack she does not fit, which stops on
   * whatever stands either side of it (`standing.ts`'s `crackFloor`).
   */
  highestTopReached(x: number, z: number, radius: number, above: number, ceiling: number): number {
    let best = -Infinity;
    const gathered = this.gatherNear(x, z, radius);
    const consider = (solid: Readonly<SolidHeights>): void => {
      // Only a top she could stand on: a crystal that comes to a point, a
      // rail, a post's cap holds nobody up (the hotel suite: held at a
      // crystal's tip in a corner she could then not walk out of).
      if (!solid.topIsAbsolute || !standableTop(solid)) return;
      const top = solidTopAt(solid, x, z);
      if (!Number.isFinite(top) || top <= above || top > ceiling || top <= best) return;
      best = top;
    };
    // Each top where it is: a leaning solid's section at its own top ({@link topSectionY}).
    for (const circle of gathered ? this.nearCircles : this.circles) {
      const ty = topSectionY(circle, x, z);
      if (Math.hypot(sectionX(circle, x, ty) - circle.x, sectionZ(circle, z, ty) - circle.z) < circle.radius + radius) consider(circle);
    }
    for (const wall of gathered ? this.nearWalls : this.walls) {
      const ty = topSectionY(wall, x, z);
      if (wallFootprintDepth(wall, sectionX(wall, x, ty), sectionZ(wall, z, ty)) > -radius) consider(wall);
    }
    for (const box of gathered ? this.nearBoxes : this.boxes) {
      const ty = topSectionY(box, x, z);
      if (boxDepth(box, sectionX(box, x, ty), sectionZ(box, z, ty), radius) > 0) consider(box);
    }
    return best;
  }

  /**
   * **Every top she could stand on, of anything a body of `radius` at `(x, z)` reaches into, over
   * `above`** — world `y`, lowest first, each once: the heights a squeeze can
   * be climbed out to (`standing.ts`'s `liftOutOfSqueeze`).
   */
  topsReached(x: number, z: number, radius: number, above: number): number[] {
    const tops: number[] = [];
    const gathered = this.gatherNear(x, z, radius);
    const consider = (solid: Readonly<SolidHeights>): void => {
      // Only a top she could stand on (`highestTopReached`).
      if (!solid.topIsAbsolute || !standableTop(solid)) return;
      const top = solidTopAt(solid, x, z);
      if (!Number.isFinite(top) || top <= above) return;
      if (!tops.some((t) => Math.abs(t - top) < 1e-3)) tops.push(top);
    };
    // Each top where it is: a leaning solid's section at its own top ({@link topSectionY}).
    for (const circle of gathered ? this.nearCircles : this.circles) {
      const ty = topSectionY(circle, x, z);
      if (Math.hypot(sectionX(circle, x, ty) - circle.x, sectionZ(circle, z, ty) - circle.z) < circle.radius + radius) consider(circle);
    }
    for (const wall of gathered ? this.nearWalls : this.walls) {
      const ty = topSectionY(wall, x, z);
      if (wallFootprintDepth(wall, sectionX(wall, x, ty), sectionZ(wall, z, ty)) > -radius) consider(wall);
    }
    for (const box of gathered ? this.nearBoxes : this.boxes) {
      const ty = topSectionY(box, x, z);
      if (boxDepth(box, sectionX(box, x, ty), sectionZ(box, z, ty), radius) > 0) consider(box);
    }
    return tops.sort((a, b) => a - b);
  }

  /**
   * **The lowest underside over `(x, z)` at or above `fromY`** — world `y`, or
   * `Infinity` where nothing hangs over the point. Where a rising head stops:
   * `Player` asks it from the top of her head as she jumps, so a canopy over a
   * bench is a ceiling she bumps rather than a slab her head passes through.
   * Only banded solids have an underside; everything else stands on the
   * ground and is met side-on.
   *
   * `feetY` is where her feet are, when that is not `fromY`: a solid that
   * leans ({@link SolidHeights.shearX}) hangs over her where its section at
   * her feet is, because her drawn body leans with it and her head goes where
   * her feet's section says.
   */
  ceilingAt(x: number, z: number, fromY: number, feetY = fromY): number {
    let best = Infinity;
    // Only banded solids have an underside, and they are few: each is asked
    // its band before its footprint (this runs several times a frame).
    for (const bucket of this.bucketsAt(x, z)) {
      for (const circle of bucket.circles) {
        if (!banded(circle) || circle.closure) continue;
        const dx = sectionX(circle, x, feetY) - circle.x;
        const dz = sectionZ(circle, z, feetY) - circle.z;
        if (dx * dx + dz * dz > circle.radius * circle.radius) continue;
        const base = solidBaseAt(circle, x, z);
        if (base >= fromY && base < best) best = base;
      }
      for (const wall of bucket.walls) {
        if (!banded(wall) || wall.closure) continue;
        const px = sectionX(wall, x, feetY);
        const pz = sectionZ(wall, z, feetY);
        const ax = wall.x2 - wall.x1;
        const az = wall.z2 - wall.z1;
        const lengthSquared = ax * ax + az * az;
        let t = lengthSquared < 1e-8 ? 0 : ((px - wall.x1) * ax + (pz - wall.z1) * az) / lengthSquared;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = px - (wall.x1 + ax * t);
        const dz = pz - (wall.z1 + az * t);
        if (dx * dx + dz * dz > wall.halfThickness * wall.halfThickness) continue;
        const base = solidBaseAt(wall, x, z);
        if (base >= fromY && base < best) best = base;
      }
      for (const box of bucket.boxes) {
        if (!banded(box) || box.closure) continue;
        if (boxDepth(box, sectionX(box, x, feetY), sectionZ(box, z, feetY), 0) < 0) continue;
        const base = solidBaseAt(box, x, z);
        if (base >= fromY && base < best) best = base;
      }
    }
    return best;
  }

  /** The grid cell's bucket at `(x, z)`, if any, and the wide bucket every point shares. */
  private bucketsAt(x: number, z: number): readonly SolidBucket[] {
    const grid = this.solidGrid();
    return grid.withWide.get(gridKey(Math.floor(x / SOLID_GRID), Math.floor(z / SOLID_GRID))) ?? grid.wideOnly;
  }

  /**
   * **Is there any top in this world to stand on at all?** — a solid with an
   * absolute, finite top that is not a closure. A world of walls that only say
   * how tall they are relative to whoever meets them (a measure's test wall)
   * has none, and every question about tops is answered before it is asked.
   */
  anyTopToStandOn(): boolean {
    if (this.topsMemo.revision !== this.revisionCounter) {
      const standable = (solid: SolidHeights): boolean => solid.topIsAbsolute && !solid.closure && Number.isFinite(solid.topHeight);
      this.topsMemo = { revision: this.revisionCounter, any: this.circles.some(standable) || this.walls.some(standable) || this.boxes.some(standable) };
    }
    return this.topsMemo.any;
  }
  private topsMemo = { revision: -1, any: false };

  /** {@link solidDepthAt}'s bucket grid, rebuilt whenever the world's revision moves. */
  private solidGridMemo: SolidGrid | null = null;
  private solidGrid(): SolidGrid {
    if (this.solidGridMemo && this.solidGridMemo.revision === this.revisionCounter) return this.solidGridMemo;
    const cells = new Map<number, SolidBucket>();
    const wide: SolidBucket = { circles: [], walls: [], boxes: [], shiftedTops: [] };
    const stamp = (minX: number, minZ: number, maxX: number, maxZ: number, add: (cell: SolidBucket) => void): void => {
      const i0 = Math.floor(minX / SOLID_GRID);
      const i1 = Math.floor(maxX / SOLID_GRID);
      const j0 = Math.floor(minZ / SOLID_GRID);
      const j1 = Math.floor(maxZ / SOLID_GRID);
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > WIDE_CELLS) {
        add(wide);
        return;
      }
      for (let i = i0; i <= i1; i += 1) {
        for (let j = j0; j <= j1; j += 1) {
          const key = gridKey(i, j);
          let cell = cells.get(key);
          if (!cell) cells.set(key, (cell = { circles: [], walls: [], boxes: [], shiftedTops: [] }));
          add(cell);
        }
      }
    };
    // A leaning solid is filed wherever any section a question asks it at
    // stands ({@link sectionSpan}): its footprint's bound, widened by them.
    const stampSolid = (solid: SolidHeights, minX: number, minZ: number, maxX: number, maxZ: number, add: (cell: SolidBucket) => void): void => {
      if (!sheared(solid)) {
        stamp(minX, minZ, maxX, maxZ, add);
        return;
      }
      const span = sectionSpan(solid, Math.max(maxX - minX, maxZ - minZ) / 2);
      stamp(minX + span.minX, minZ + span.minZ, maxX + span.maxX, maxZ + span.maxZ, add);
    };
    for (const c of this.circles) stampSolid(c, c.x - c.radius, c.z - c.radius, c.x + c.radius, c.z + c.radius, (cell) => cell.circles.push(c));
    for (const w of this.walls) {
      const h = w.halfThickness;
      stampSolid(w, Math.min(w.x1, w.x2) - h, Math.min(w.z1, w.z2) - h, Math.max(w.x1, w.x2) + h, Math.max(w.z1, w.z2) + h, (cell) => cell.walls.push(w));
    }
    for (const b of this.boxes) {
      // A moving body is wherever it is now, not where the grid was built:
      // every cell's query reads it, from the wide bucket.
      if (b.moving) {
        wide.boxes.push(b);
        continue;
      }
      // The turned box's own axis-aligned bound: each half-extent projected onto each axis.
      const reachX = Math.abs(b.cos) * b.halfX + Math.abs(b.sin) * b.halfZ + b.rounding;
      const reachZ = Math.abs(b.sin) * b.halfX + Math.abs(b.cos) * b.halfZ + b.rounding;
      stampSolid(b, b.cx - reachX, b.cz - reachZ, b.cx + reachX, b.cz + reachZ, (cell) => cell.boxes.push(b));
    }
    // A shifted top, where it is: its footprint's bound moved by its shift.
    for (const w of this.shiftedTops) {
      const h = w.halfThickness;
      stamp(
        Math.min(w.x1, w.x2) - h + w.topShiftX,
        Math.min(w.z1, w.z2) - h + w.topShiftZ,
        Math.max(w.x1, w.x2) + h + w.topShiftX,
        Math.max(w.z1, w.z2) + h + w.topShiftZ,
        (cell) => cell.shiftedTops.push(w),
      );
    }
    const withWide = new Map<number, readonly SolidBucket[]>();
    for (const [key, cell] of cells) withWide.set(key, [cell, wide]);
    const order = new Map<SolidHeights, number>();
    this.circles.forEach((c, index) => order.set(c, index));
    this.walls.forEach((w, index) => order.set(w, index));
    this.boxes.forEach((b, index) => order.set(b, index));
    this.solidGridMemo = { revision: this.revisionCounter, cells, wide, withWide, wideOnly: [wide], order };
    return this.solidGridMemo;
  }

  isClearCircle(x: number, z: number, radius: number): boolean {
    for (const circle of this.circles) {
      // A ground-plane planning query: a banded collider (baseHeight above the
      // ground) is not solid to anything standing here.
      if (banded(circle)) continue;
      if (Math.hypot(x - circle.x, z - circle.z) < radius + circle.radius) return false;
    }
    for (const wall of this.walls) {
      if (banded(wall)) continue;
      const abx = wall.x2 - wall.x1;
      const abz = wall.z2 - wall.z1;
      const lengthSq = abx * abx + abz * abz || 1;
      const t = Math.max(0, Math.min(1, ((x - wall.x1) * abx + (z - wall.z1) * abz) / lengthSq));
      const cx = wall.x1 + abx * t;
      const cz = wall.z1 + abz * t;
      if (Math.hypot(x - cx, z - cz) < radius + wall.halfThickness) return false;
    }
    for (const box of this.boxes) {
      if (banded(box)) continue;
      if (boxDepth(box, x, z, radius) > 0) return false;
    }
    return true;
  }

  /**
   * The half-footprint of the *thinnest* thing registered — the narrowest band
   * a mover could hope to skip over in one frame, and therefore what sets the
   * sub-step length in {@link resolveMovement}.
   *
   * Tracked as things are added rather than scanned for per frame: it is one
   * `Math.min` per collider at build time against a scan of hundreds of
   * colliders per movement, and, more to the point, it cannot go stale. Add a
   * thinner wall to the park a year from now and the sub-step gets shorter by
   * itself, with nobody needing to remember that this number existed.
   */
  private thinnestHalfWidth = Infinity;

  /**
   * **The most any registered solid's section moves in plan per metre of
   * height** ({@link SolidHeights.shearX}) — 0 while every solid stands plumb.
   * A mover's feet rising or falling past a leaning solid move its section
   * across her as surely as walking does, so {@link resolveMovement} counts
   * her vertical travel at this rate beside her horizontal. Tracked as solids
   * are added, for {@link thinnestHalfWidth}'s reasons, and conservative after
   * a removal in the same way.
   */
  private maxShear = 0;

  /**
   * The soft boundary you can never walk out of.
   *
   * It used to be a constant round the origin, which was fine while the park was
   * the only place there was. The building is bigger on the inside now and lives
   * six hundred metres away in its own space, so whoever moves the player
   * between the two moves the boundary with them — otherwise stepping through
   * the front door drops a child outside their own park boundary and the
   * resolver drags them back across half a kilometre of nothing.
   */
  private bounds: ParkBoundary = GARDEN_PLAY_BOUNDARY;

  /**
   * Bumped whenever the set of solid things changes.
   *
   * `world/NavGrid.ts` bakes this world into a lattice and caches it. Today
   * every collider is registered while the park is being built and none is ever
   * added afterwards, so the cache would in practice never be wrong — but "in
   * practice never" is exactly the kind of invariant that quietly stops being
   * true (the railway of Decision 4 registers a great deal of exclusion wall).
   * A counter the mutators cannot avoid bumping makes the cache correct by
   * construction instead of by convention.
   */
  private revisionCounter = 0;

  get revision(): number {
    return this.revisionCounter;
  }

  /**
   * **Where every revision changed the world** — the plan footprint (x/z
   * bounds) of the collider that moved it, so a cache of this world
   * (`NavGrid`'s lattice) can redo just that patch, or nothing at all for a
   * change in another space, instead of rebuilding everything. Found the hard
   * way (docs/perf/FRAME-DROPS-2026-11.md): the library owl's flight toggles her
   * colliders and every lattice rebuilt whole (0.5 s on an M4 Pro, twice per
   * story time); and a lazy room registers hundreds of colliders 279 m from the
   * park, after which the park's lattice rebuilt whole (QA on #759, 459–517 ms).
   * A first version kept only the last 256 footprints plus coarse blocks behind
   * them; a block reached back into the park's construction, spanned the park,
   * and `check:nav-spaces` went red — so the log is exact.
   *
   * A change of unknown extent ({@link clear}, a re-topping of many circles, a
   * demotion pass) is logged as NaN and recorded in {@link everywhereAt}, and
   * anyone asking across it is told to rebuild whole.
   */
  /**
   * Revision `r`'s footprint at `(r - 1) · 4`: min x, min z, max x, max z, or
   * NaN for a change with none. Every change since the world was made, four
   * numbers each (the park's construction is a few thousand); grown by
   * doubling, never per change.
   */
  private changeLog = new Float64Array(4096);
  /** The latest revision whose change had no footprint to give: everywhere. */
  private everywhereAt = 0;

  private logChange(minX: number, minZ: number, maxX: number, maxZ: number): void {
    const at = (this.revisionCounter - 1) * 4;
    if (at + 4 > this.changeLog.length) {
      const grown = new Float64Array(this.changeLog.length * 2);
      grown.set(this.changeLog);
      this.changeLog = grown;
    }
    this.changeLog[at] = minX;
    this.changeLog[at + 1] = minZ;
    this.changeLog[at + 2] = maxX;
    this.changeLog[at + 3] = maxZ;
  }

  /** Bumps {@link revision} for a change confined to this plan rectangle. */
  private changed(minX: number, minZ: number, maxX: number, maxZ: number): void {
    this.revisionCounter += 1;
    this.logChange(minX, minZ, maxX, maxZ);
  }

  /** Bumps {@link revision} for a change with no one footprint. */
  private changedEverywhere(): void {
    this.revisionCounter += 1;
    this.everywhereAt = this.revisionCounter;
    this.logChange(Number.NaN, Number.NaN, Number.NaN, Number.NaN);
  }

  private changedCircle(circle: { readonly x: number; readonly z: number; readonly radius: number }): void {
    this.changed(circle.x - circle.radius, circle.z - circle.radius, circle.x + circle.radius, circle.z + circle.radius);
  }

  private changedWall(wall: WallCollider): void {
    // A top drawn off the footprint is read where it is drawn, so the patch takes it in.
    const reach = wall.halfThickness + Math.abs(wall.topShiftX) + Math.abs(wall.topShiftZ);
    this.changed(
      Math.min(wall.x1, wall.x2) - reach,
      Math.min(wall.z1, wall.z2) - reach,
      Math.max(wall.x1, wall.x2) + reach,
      Math.max(wall.z1, wall.z2) + reach,
    );
  }

  private changedBox(box: BoxCollider): void {
    const reachX = Math.abs(box.cos) * box.halfX + Math.abs(box.sin) * box.halfZ + box.rounding;
    const reachZ = Math.abs(box.sin) * box.halfX + Math.abs(box.cos) * box.halfZ + box.rounding;
    this.changed(box.cx - reachX, box.cz - reachZ, box.cx + reachX, box.cz + reachZ);
  }

  /**
   * **Every change since `revision`, by its plan footprint** — `visit` once per
   * revision, oldest first. Returns false when the log cannot answer — one of
   * the changes had no footprint ({@link changedEverywhere}), or the cache is
   * more than {@link CHANGE_WALK_LIMIT} changes behind — and the caller must
   * then rebuild whole, exactly as before this existed.
   */
  forEachChangeSince(revision: number, visit: (minX: number, minZ: number, maxX: number, maxZ: number) => void): boolean {
    if (revision < 0 || this.everywhereAt > revision) return false;
    if (this.revisionCounter - revision > CHANGE_WALK_LIMIT) return false;
    for (let r = revision + 1; r <= this.revisionCounter; r += 1) {
      const at = (r - 1) * 4;
      const minX = this.changeLog[at] ?? Number.NaN;
      if (Number.isNaN(minX)) return false;
      visit(minX, this.changeLog[at + 1] ?? 0, this.changeLog[at + 2] ?? 0, this.changeLog[at + 3] ?? 0);
    }
    return true;
  }

  /**
   * Swaps the soft boundary. Used on every change of space.
   *
   * A whole {@link ParkBoundary} rather than a centre and a radius, because the
   * garden's edge stopped being a circle (issue #115) while the castle
   * interior's genuinely still is one — `circleBoundary` says so exactly, and
   * both then answer the same question the same way.
   */
  setPlayBounds(boundary: ParkBoundary): void {
    this.bounds = boundary;
  }

  /** The soft boundary, for anything that has to map the space inside it. */
  get playBounds(): ParkBoundary {
    return this.bounds;
  }

  /**
   * **The soft boundary's gap where it would push a mover of `radius` at
   * `(x, z)`, or `null` where it leaves her alone** — a full radius inside the
   * edge, or so far outside it that she is in another space entirely
   * ({@link inAnotherSpace}). The one owner of that rule: `resolve` pushes by
   * it, and the put-down rule (`world/dismount.ts`) asks it before putting a
   * child down, so it never puts her where the boundary would shove.
   */
  boundaryShortfall(x: number, z: number, radius: number): number | null {
    const edgeGap = this.bounds.distanceToEdge(x, z);
    return edgeGap < radius && !beyondLeash(edgeGap) ? edgeGap : null;
  }

  /** {@link boundaryShortfall}'s "leaves her alone", as a yes or no. */
  clearOfBoundary(x: number, z: number, radius: number): boolean {
    return this.boundaryShortfall(x, z, radius) === null;
  }

  /**
   * **Somewhere else entirely, as far as these play bounds are concerned** —
   * {@link BOUNDARY_LEASH_REACH} or more outside them, where the edge has
   * nothing to say: another space, whose own bounds are not the ones set.
   */
  inAnotherSpace(x: number, z: number): boolean {
    return beyondLeash(this.bounds.distanceToEdge(x, z));
  }

  /**
   * **A small world of just the solids near `(x, z)`** — every collider whose
   * footprint comes within `reach` metres, the same objects (never copies, so
   * nothing can drift), the same play bounds. For a caller that asks hundreds of
   * point questions about one neighbourhood — `world/dismount.ts`'s ring
   * search, which asks whether her body is clear at every spot it tries — and
   * would otherwise scan the whole park's three thousand colliders for each.
   * Every query on it answers exactly as this world would for a point within
   * `reach` of `(x, z)`: every kind of solid comes across — circles, walls,
   * the filled boxes every rectangle is, and the walls whose tops are drawn
   * off their footprints ({@link toppedShifted}), judged by where that top is.
   */
  near(x: number, z: number, reach: number): CollisionWorld {
    const view = new CollisionWorld();
    view.bounds = this.bounds;
    view.maxShear = this.maxShear;
    for (const circle of this.circles) {
      if (Math.hypot(circle.x - x, circle.z - z) - circle.radius - sectionReach(circle, circle.radius) > reach) continue;
      view.circles.push(circle);
      view.thinnestHalfWidth = Math.min(view.thinnestHalfWidth, circle.radius);
    }
    for (const wall of this.walls) {
      const dx = wall.x2 - wall.x1;
      const dz = wall.z2 - wall.z1;
      const lengthSq = dx * dx + dz * dz;
      const t = lengthSq < 1e-8 ? 0 : Math.max(0, Math.min(1, ((x - wall.x1) * dx + (z - wall.z1) * dz) / lengthSq));
      const gap = Math.hypot(wall.x1 + t * dx - x, wall.z1 + t * dz - z) - wall.halfThickness;
      // A top drawn off the footprint answers where it is drawn, that far over.
      const shift = Math.hypot(wall.topShiftX, wall.topShiftZ);
      if (gap - shift - sectionReach(wall, Math.sqrt(lengthSq) / 2 + wall.halfThickness) > reach) continue;
      view.walls.push(wall);
      if (!unshifted(wall)) view.shiftedTops.push(wall);
      view.thinnestHalfWidth = Math.min(view.thinnestHalfWidth, wall.halfThickness);
    }
    for (const box of this.boxes) {
      // `boxDepth` at radius 0 is minus the gap to the rounded box's side.
      if (-boxDepth(box, x, z, 0) - sectionReach(box, Math.hypot(box.halfX, box.halfZ) + box.rounding) > reach) continue;
      view.boxes.push(box);
      view.thinnestHalfWidth = Math.min(view.thinnestHalfWidth, Math.min(box.halfX, box.halfZ) + box.rounding);
    }
    return view;
  }

  /**
   * Registers a circular collider and hands back its id, so a caller that
   * might later need to take this exact registration back out again — see
   * {@link removeCircle} — has something to name it by. Every existing call
   * site simply drops the return value, which costs nothing.
   */
  addCircle(
    x: number,
    z: number,
    radius: number,
    topHeight = Infinity,
    autoHoppable = false,
    topIsAbsolute = false,
    baseHeight = -Infinity,
    navStamped = false,
    hopHeight = Number.NaN,
  ): number {
    const id = this.nextCircleId;
    this.nextCircleId += 1;
    insertInOrder(
      this.circles,
      {
        id,
        x,
        z,
        radius,
        ...this.heights(x, z, topHeight, autoHoppable, topIsAbsolute, baseHeight, navStamped, hopHeight),
      },
      canonicalOrder.circle,
    );
    this.thinnestHalfWidth = Math.min(this.thinnestHalfWidth, radius);
    this.changed(x - radius, z - radius, x + radius, z + radius);
    return id;
  }

  /**
   * Takes a circular collider back out, by the id {@link addCircle} handed
   * back when it was registered. Returns whether anything was actually
   * removed, so a caller asking "is this still here" gets a real answer
   * rather than having to track it separately.
   *
   * Exists for `Scenery`'s tree-felling (see `pylons.ts`'s pylon search):
   * a support that would otherwise be skipped because a tree stands on its
   * spot removes that one tree's collider instead of giving up the spot.
   * It is the only removal of a *circle*, and not a general licence to
   * reshuffle the world at will. Walls have their own named toggles —
   * {@link removeWall} and {@link restoreWall}: the hotel suite's lock, and
   * the library's two (#718, #719), the owl's capsule while she flies and the
   * secret leaf's closed and open collider sets. None of those goes through
   * here.
   *
   * `thinnestHalfWidth` is deliberately left alone: if the collider removed
   * happened to be the thinnest one registered, the cached value is now a
   * hair more conservative than it needs to be — sub-stepping the mover's
   * movement a little finer than strictly required — never the other way
   * round, so it stays safe to leave stale rather than rescanning every
   * collider on every removal.
   */
  removeCircle(id: number): boolean {
    const index = this.circles.findIndex((circle) => circle.id === id);
    if (index === -1) return false;
    const [removed] = this.circles.splice(index, 1);
    if (removed) this.changedCircle(removed);
    else this.changedEverywhere();
    return true;
  }

  addWall(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    halfThickness = 0.35,
    topHeight = Infinity,
    autoHoppable = false,
    topIsAbsolute = false,
    baseHeight = -Infinity,
    navStamped = false,
    hopHeight = Number.NaN,
    topHeightEnd = Number.NaN,
  ): WallCollider {
    // A top at each end (`topHeight` over (x1, z1), `topHeightEnd` over
    // (x2, z2)) runs straight between them — see {@link TopSlope}. The solid's
    // one-number `topHeight` is then the middle's, for every reader that asks
    // a single figure of it.
    const sloped = topIsAbsolute && Number.isFinite(topHeight) && Number.isFinite(topHeightEnd);
    const middleTop = sloped ? (topHeight + topHeightEnd) / 2 : topHeight;
    const wall: WallCollider = {
      x1,
      z1,
      x2,
      z2,
      halfThickness,
      ...this.heights((x1 + x2) / 2, (z1 + z2) / 2, middleTop, autoHoppable, topIsAbsolute, baseHeight, navStamped, hopHeight),
      topEnds: this.currentTopEnds,
      topShiftX: this.currentTopShiftX,
      topShiftZ: this.currentTopShiftZ,
    };
    if (sloped) {
      const r1 = radiusFor(x1, z1, topHeight);
      const r2 = radiusFor(x2, z2, topHeightEnd);
      const radial = !Number.isNaN(r1) && !Number.isNaN(r2);
      wall.topSlope = {
        x1,
        z1,
        dx: x2 - x1,
        dz: z2 - z1,
        lengthSquared: (x2 - x1) ** 2 + (z2 - z1) ** 2,
        top1: radial ? r1 : topHeight,
        top2: radial ? r2 : topHeightEnd,
        radial,
      };
    }
    insertInOrder(this.walls, wall, canonicalOrder.wall);
    if (!unshifted(wall)) insertInOrder(this.shiftedTops, wall, canonicalOrder.wall);
    this.thinnestHalfWidth = Math.min(this.thinnestHalfWidth, halfThickness);
    this.changedWall(wall);
    return wall;
  }

  /**
   * **Stands circles registered with {@link addCircle} to new absolute tops**,
   * by the ids it handed back — the same objects, so everything holding one
   * still holds the live collider. For a guard whose height is only known once
   * the park round it is finished: the railway's fence, sized against every
   * top she can reach beside it (`train/fence.ts`'s `raise`).
   */
  retopCircles(tops: ReadonlyMap<number, number>): void {
    if (!tops.size) return;
    for (const circle of this.circles) {
      const top = tops.get(circle.id);
      if (top === undefined || !circle.topIsAbsolute) continue;
      circle.topHeight = top;
      circle.topRadius = radiusFor(circle.x, circle.z, top);
    }
    this.changedEverywhere();
  }

  /**
   * **Stands a wall {@link addWall} returned to new absolute tops**, one at
   * each end (`topHeightEnd`, as `addWall` takes it) — see {@link retopCircles}.
   */
  retopWall(wall: WallCollider, topHeight: number, topHeightEnd = Number.NaN): void {
    if (!wall.topIsAbsolute) return;
    const sloped = Number.isFinite(topHeight) && Number.isFinite(topHeightEnd);
    wall.topHeight = sloped ? (topHeight + topHeightEnd) / 2 : topHeight;
    wall.topRadius = radiusFor((wall.x1 + wall.x2) / 2, (wall.z1 + wall.z2) / 2, wall.topHeight);
    if (sloped) {
      const r1 = radiusFor(wall.x1, wall.z1, topHeight);
      const r2 = radiusFor(wall.x2, wall.z2, topHeightEnd);
      const radial = !Number.isNaN(r1) && !Number.isNaN(r2);
      wall.topSlope = {
        x1: wall.x1,
        z1: wall.z1,
        dx: wall.x2 - wall.x1,
        dz: wall.z2 - wall.z1,
        lengthSquared: (wall.x2 - wall.x1) ** 2 + (wall.z2 - wall.z1) ** 2,
        top1: radial ? r1 : topHeight,
        top2: radial ? r2 : topHeightEnd,
        radial,
      };
    } else {
      delete wall.topSlope;
    }
    this.changedWall(wall);
  }

  /**
   * Takes back a wall {@link addWall} returned — a locked door opening.
   * `thinnestHalfWidth` is left as the running minimum it was; it can only be
   * conservative after a removal, never wrong.
   *
   * The named toggles that use it: the hotel suite's lock, and the library's
   * two (#718, #719) — **the owl's zero-length capsule while she flies** (she
   * is not at her desk, so her desk must not be solid) and **the secret leaf**
   * (its closed collider set comes out as it lands open, its open set as it
   * shuts). Both of the library's are put back with {@link restoreWall}, the
   * same objects, so a check that names a solid still finds it afterwards.
   */
  removeWall(wall: WallCollider): void {
    const at = this.walls.indexOf(wall);
    if (at === -1) return;
    this.walls.splice(at, 1);
    const shifted = this.shiftedTops.indexOf(wall);
    if (shifted !== -1) this.shiftedTops.splice(shifted, 1);
    this.changedWall(wall);
  }

  /**
   * Puts back a wall {@link removeWall} took out — **the same object**, not a
   * fresh registration.
   *
   * The same object is the point: its `owner` tag (what `ownedBy` scoped it
   * to) and every field come back exactly as they were, and anything holding
   * the reference — a toggle about to remove it again, a check asking "is this
   * solid present" — is still holding the live collider. Re-adding through
   * {@link addWall} would mint a twin that the holder's reference no longer
   * names, and the next `removeWall` would quietly remove nothing.
   *
   * Idempotent: a wall already present is left alone (no duplicate, no
   * revision bump), so a toggle can restore without first asking. Otherwise
   * the revision moves, exactly as {@link addWall}'s does, so a cached route
   * lattice (`NavGrid`) sees the change. `thinnestHalfWidth` takes the wall
   * back into its running minimum, as `addWall` would — after a `clear()` that
   * minimum restarted, and a restored wall must still sub-step the mover.
   */
  restoreWall(wall: WallCollider): void {
    if (this.walls.includes(wall)) return;
    insertInOrder(this.walls, wall, canonicalOrder.wall);
    if (!unshifted(wall) && !this.shiftedTops.includes(wall)) insertInOrder(this.shiftedTops, wall, canonicalOrder.wall);
    this.thinnestHalfWidth = Math.min(this.thinnestHalfWidth, wall.halfThickness);
    this.maxShear = Math.max(this.maxShear, Math.hypot(wall.shearX, wall.shearZ));
    this.changedWall(wall);
  }

  /**
   * Registers an axis-aligned rectangle as **one filled box** — see
   * {@link BoxCollider}. `halfX`/`halfZ` are where the old four walls' centre
   * lines stood and `halfThickness` their half-thickness, so the outline is
   * unchanged: outer faces at `half + halfThickness`, quarter-circle corners.
   * Only the hollow middle is gone.
   */
  addRectangle(
    cx: number,
    cz: number,
    halfX: number,
    halfZ: number,
    halfThickness = 0.35,
    topHeight = Infinity,
    autoHoppable = false,
    topIsAbsolute = false,
  ): BoxCollider {
    return this.addBox(cx, cz, halfX, halfZ, 0, halfThickness, topHeight, autoHoppable, topIsAbsolute);
  }

  /**
   * Registers a filled box turned by `yaw` radians (the angle from world +X to
   * the box's local +X, counter-clockwise looking down +Y the way `atan2(z, x)`
   * measures it) — see {@link BoxCollider}. `rounding` thickens the rectangle
   * on every side; a crisp-cornered crate is `rounding` 0 with its drawn
   * half-extents, a bench inset by its rounding keeps the outline it had.
   */
  addBox(
    cx: number,
    cz: number,
    halfX: number,
    halfZ: number,
    yaw = 0,
    rounding = 0,
    topHeight = Infinity,
    autoHoppable = false,
    topIsAbsolute = false,
    baseHeight = -Infinity,
    hopHeight = Number.NaN,
    navStamped = false,
  ): BoxCollider {
    const box: BoxCollider = {
      cx,
      cz,
      halfX: Math.max(0, halfX),
      halfZ: Math.max(0, halfZ),
      cos: yaw === 0 ? 1 : Math.cos(yaw),
      sin: yaw === 0 ? 0 : Math.sin(yaw),
      rounding,
      ...this.heights(cx, cz, topHeight, autoHoppable, topIsAbsolute, baseHeight, navStamped, hopHeight),
    };
    insertInOrder(this.boxes, box, canonicalOrder.box);
    // The narrowest band a mover could hope to skip in one frame: its thin
    // axis, rounding and all.
    this.thinnestHalfWidth = Math.min(this.thinnestHalfWidth, Math.min(box.halfX, box.halfZ) + rounding);
    this.changedBox(box);
    return box;
  }

  /**
   * **A body that moves** — a filled box like {@link addBox}'s, with an
   * absolute top and an absolute base, that its owner moves every frame with
   * {@link moveBox}: the train's engine and carriages, and the library's owl
   * in flight. See
   * {@link SolidHeights.moving} for what that changes and what it does not.
   *
   * `base` must be a height in the world below which nothing stands — the
   * ground under the body, less a margin — so the body is banded: the route
   * lattice and the planner's ground queries pass it by, while everything a
   * mover asks (being pushed out, standing on its top, bumping its side) meets
   * it exactly as it meets the scenery.
   *
   * `rounding`, as {@link addBox} takes it: a body drawn round is a box with
   * no core and its radius for a rounding — a disc, the library's owl on the
   * wing (#718).
   */
  addMovingBox(cx: number, cz: number, halfX: number, halfZ: number, yaw: number, top: number, base: number, rounding = 0): BoxCollider {
    const box = this.addBox(cx, cz, halfX, halfZ, yaw, rounding, top, false, true, base);
    // Re-placed as a mover: among the movers, after all that stands still ({@link canonicalOrder}).
    this.boxes.splice(this.boxes.indexOf(box), 1);
    box.moving = true;
    insertInOrder(this.boxes, box, canonicalOrder.box);
    return box;
  }

  /**
   * **Moves a body {@link addMovingBox} registered** — in place, to `(cx, cz)`
   * turned by `yaw` (as {@link addBox} takes it), with its absolute `top` and
   * `base` there, and — given a `shape` — its half-extents and rounding too: a
   * body whose drawn plan changes as it moves (the library's owl, wings folded
   * low over where she stands and open in the air, #718). Not a change to the
   * park: {@link revision} does not move, so nothing that caches the park
   * rebuilds — which is why only a moving body may be moved (anything else
   * throws).
   */
  moveBox(box: BoxCollider, cx: number, cz: number, yaw: number, top: number, base: number, shape?: Readonly<MovingShape>): void {
    if (!box.moving) throw new Error('CollisionWorld.moveBox: only a body addMovingBox registered may move');
    if (sheared(box) || !Number.isNaN(box.slopeX)) throw new Error('CollisionWorld.moveBox: a body registered from its drawing moves with its drawing, not here');
    box.cx = cx;
    box.cz = cz;
    box.cos = Math.cos(yaw);
    box.sin = Math.sin(yaw);
    box.topHeight = top;
    box.topRadius = radiusFor(cx, cz, top);
    box.baseHeight = base;
    box.baseRadius = radiusFor(cx, cz, base);
    if (!shape) return;
    box.halfX = Math.max(0, shape.halfX);
    box.halfZ = Math.max(0, shape.halfZ);
    box.rounding = shape.rounding;
    // A body that changes shape is sub-stepped against its thinnest, as one registered that thin would be.
    this.thinnestHalfWidth = Math.min(this.thinnestHalfWidth, Math.min(box.halfX, box.halfZ) + box.rounding);
  }

  /**
   * **A body that moves, registered from its drawing** — {@link addMovingBox}
   * for a thing that leans as it moves (the train's cars, leant with the
   * sleepers and the planet: 26° at seed 6's Bluebell Halt), read off its
   * drawing as {@link addDrawn} reads a still one: sheared along its drawn
   * up, its footprint the drawn section at its foot, its top and base planes
   * square to its axis. Its owner moves it with {@link moveDrawn}, handing the
   * drawing as it now is and the same `solid`.
   *
   * `solid.base` is required and is kept, as {@link addMovingBox}'s is: a
   * moving body is banded, so the planner and the route lattice pass by a
   * thing that will not be there in a minute. Its foot is its base unless it
   * says otherwise.
   */
  addMovingDrawn(drawing: Readonly<Matrix4>, solid: DrawnBox & { readonly base: number }): BoxCollider {
    const box: BoxCollider = {
      cx: 0,
      cz: 0,
      halfX: 0,
      halfZ: 0,
      cos: 1,
      sin: 0,
      rounding: 0,
      ...this.heights(0, 0, 0, false, true, 0, false, Number.NaN),
      moving: true,
    };
    this.placeDrawn(box, drawing, solid, 'addMovingDrawn');
    // Among the movers, after all that stands still ({@link canonicalOrder}).
    insertInOrder(this.boxes, box, canonicalOrder.box);
    this.changedBox(box);
    return box;
  }

  /**
   * **Moves a body {@link addMovingDrawn} registered** to where its drawing now
   * is — in place, every field read off the drawing again by the reader a
   * still drawing is read with. Not a change to the park, as {@link moveBox}
   * is not.
   */
  moveDrawn(box: BoxCollider, drawing: Readonly<Matrix4>, solid: DrawnBox & { readonly base: number }): void {
    if (!box.moving) throw new Error('CollisionWorld.moveDrawn: only a body addMovingDrawn registered may move');
    this.placeDrawn(box, drawing, solid, 'moveDrawn');
  }

  /** {@link addMovingDrawn}'s and {@link moveDrawn}'s one placing; `caller` is whose name a refusal carries. */
  private placeDrawn(box: BoxCollider, drawing: Readonly<Matrix4>, solid: DrawnBox & { readonly base: number }, caller: 'addMovingDrawn' | 'moveDrawn'): void {
    const frame = readDrawing(drawing, solid.foot ?? solid.base, caller);
    Object.assign(box, drawnBoxPlan(frame, solid));
    box.topHeight = frame.originY + solid.top * frame.upY;
    box.baseHeight = frame.originY + solid.base * frame.upY;
    box.topRadius = Number.NaN;
    box.baseRadius = Number.NaN;
    box.shearX = frame.shearX;
    box.shearZ = frame.shearZ;
    box.axisX = frame.axisX;
    box.axisY = frame.axisY;
    box.axisZ = frame.axisZ;
    box.slopeX = frame.slopeX;
    box.slopeZ = frame.slopeZ;
    this.thinnestHalfWidth = Math.min(this.thinnestHalfWidth, Math.min(box.halfX, box.halfZ) + box.rounding);
    // Never lowered: a sub-step budget sized for the steepest lean any body has had.
    this.maxShear = Math.max(this.maxShear, frame.lean);
  }

  /**
   * Takes back a box {@link addBox} or {@link addRectangle} returned — the
   * same toggle {@link removeWall} is for walls (a library box that must come
   * and go: the secret shelf's closed and open sets).
   */
  removeBox(box: BoxCollider): void {
    const at = this.boxes.indexOf(box);
    if (at === -1) return;
    this.boxes.splice(at, 1);
    this.changedBox(box);
  }

  /**
   * **Registers a solid from its drawing** — the one owner of how a collider
   * comes to match what is drawn (#832): `drawing` is the world matrix the
   * thing is drawn with (an `Object3D`'s `matrixWorld`, an instance's matrix
   * times its mesh's), and `solid` its shape in that drawing's own frame
   * ({@link DrawnSolid}). Jim, 4 Dec 2026: *"All collision meshes should match
   * the render meshes, rotation included, to a good approximation."*
   *
   * What it registers, all read off the matrix, nothing restated by hand:
   *
   * - **its lean** — the drawing's local up, as {@link SolidHeights.shearX}:
   *   her body meets its section at her feet, which moves with the lean as
   *   her feet rise, exactly as the drawn side does;
   * - **its footprint** — the drawn section at its foot (`foot`): the local
   *   plan through {@link SectionMap}, so a leaning prism's longer horizontal
   *   cut is the footprint, not the prism's own width. A circle cut on the
   *   slant is an ellipse, registered as the capsule along its long axis
   *   (within 4% of its radius of the ellipse everywhere); a box cut on a
   *   slant not along one of its own axes is a parallelogram, registered as
   *   the rectangle of the same area square to its first side (out at its
   *   corners by under a tenth of its half-width at the park's rim);
   * - **its top and base** — planes square to the drawn axis through the
   *   drawn top and underside ({@link SolidHeights.slopeX}), level for a
   *   plumb drawing, following its lean for a leaning one.
   *
   * Hands back the collider ({@link removeSolid} takes it back): a capsule
   * for a circle or a capsule, a box for a box. A drawing that does not stand
   * up (its local up level or pointing down) has no top to stand on and is
   * refused.
   */
  addDrawn(drawing: Matrix4, solid: DrawnSolid): WallCollider | BoxCollider {
    const foot = solid.foot ?? 0;
    if (solid.base !== undefined && solid.base < foot - 1e-9) {
      throw new Error(
        `CollisionWorld.addDrawn: a base (${solid.base}) below the foot (${foot}). Either the drawing's origin is not its foot — give \`foot\` where it ` +
          `meets the ground — or it is sunk into the ground below its foot (a leg set in its footing) — leave \`base\` out: it stands on the ground. ` +
          'As it is, it would read as hanging over the ground and drop out of planning.',
      );
    }
    const frame = readDrawing(drawing, foot, 'addDrawn');
    const { a, shearX, shearZ, axisX, axisY, axisZ, originY, upY, lean } = frame;
    const topY = originY + solid.top * upY;
    // A base at the foot is no underside: it stands on the ground.
    const baseY = solid.base === undefined || solid.base <= foot + 1e-9 ? -Infinity : originY + solid.base * upY;
    const hopHeight = solid.hoppable ? (solid.top - foot) * frame.upLength : Number.NaN;
    const heights = (): SolidHeights => ({
      ...this.heights(axisX, axisZ, topY, solid.hoppable ?? false, true, baseY, solid.navStamped ?? false, hopHeight),
      topRadius: Number.NaN,
      baseRadius: Number.NaN,
      shearX,
      shearZ,
      axisX,
      axisY,
      axisZ,
      slopeX: frame.slopeX,
      slopeZ: frame.slopeZ,
    });
    const at = (lx: number, lz: number): [number, number] => {
      const [wx, wz] = mapSection(a, lx, lz);
      return [axisX + wx, axisZ + wz];
    };

    if (solid.shape === 'box') {
      const box: BoxCollider = { ...drawnBoxPlan(frame, solid), ...heights() };
      insertInOrder(this.boxes, box, canonicalOrder.box);
      this.thinnestHalfWidth = Math.min(this.thinnestHalfWidth, Math.min(box.halfX, box.halfZ) + box.rounding);
      this.maxShear = Math.max(this.maxShear, lean);
      this.changedBox(box);
      return box;
    }

    let x1: number;
    let z1: number;
    let x2: number;
    let z2: number;
    let halfThickness: number;
    const ends =
      solid.shape === 'circle'
        ? { x1: solid.x ?? 0, z1: solid.z ?? 0, x2: solid.x ?? 0, z2: solid.z ?? 0, half: solid.radius }
        : { x1: solid.x1, z1: solid.z1, x2: solid.x2, z2: solid.z2, half: solid.halfThickness };
    [x1, z1] = at(ends.x1, ends.z1);
    [x2, z2] = at(ends.x2, ends.z2);
    const length = Math.hypot(x2 - x1, z2 - z1);
    if (length < 1e-6) {
      // A disc cut on the slant: an ellipse, as the capsule along its long axis.
      const { major, minor, alongX, alongZ } = sectionAxes(a);
      const run = ends.half * (major - minor);
      halfThickness = ends.half * minor;
      x2 = x1 + alongX * run;
      z2 = z1 + alongZ * run;
      x1 -= alongX * run;
      z1 -= alongZ * run;
    } else {
      // A capsule: its line where the drawing puts it, as thick across it as
      // the slant cut is, run on past each end by however much further the cut
      // reaches along it.
      const dx = (x2 - x1) / length;
      const dz = (z2 - z1) / length;
      halfThickness = ends.half * sectionSupport(a, -dz, dx);
      const past = Math.max(0, ends.half * sectionSupport(a, dx, dz) - halfThickness);
      x1 -= dx * past;
      z1 -= dz * past;
      x2 += dx * past;
      z2 += dz * past;
    }
    const wall: WallCollider = {
      x1,
      z1,
      x2,
      z2,
      halfThickness,
      ...heights(),
      topEnds: this.currentTopEnds,
      topShiftX: 0,
      topShiftZ: 0,
    };
    insertInOrder(this.walls, wall, canonicalOrder.wall);
    this.thinnestHalfWidth = Math.min(this.thinnestHalfWidth, halfThickness);
    this.maxShear = Math.max(this.maxShear, lean);
    this.changedWall(wall);
    return wall;
  }

  /** Takes back a wall or a box — whichever it is. See {@link removeWall}, {@link removeBox}. */
  removeSolid(solid: WallCollider | BoxCollider): void {
    if ('halfX' in solid) this.removeBox(solid);
    else this.removeWall(solid);
  }

  /**
   * Puts back a box {@link removeBox} took out — **the same object**, for
   * {@link restoreWall}'s reasons. Idempotent.
   */
  restoreBox(box: BoxCollider): void {
    if (this.boxes.includes(box)) return;
    insertInOrder(this.boxes, box, canonicalOrder.box);
    this.thinnestHalfWidth = Math.min(this.thinnestHalfWidth, Math.min(box.halfX, box.halfZ) + box.rounding);
    this.maxShear = Math.max(this.maxShear, Math.hypot(box.shearX, box.shearZ));
    this.changedBox(box);
  }

  get colliderCount(): number {
    return this.circles.length + this.walls.length + this.boxes.length;
  }

  clear(): void {
    this.circles.length = 0;
    this.walls.length = 0;
    this.shiftedTops.length = 0;
    this.boxes.length = 0;
    this.thinnestHalfWidth = Infinity;
    this.maxShear = 0;
    this.changedEverywhere();
  }

  /**
   * Read-only walks over everything solid, for whoever needs to *map* the world
   * rather than be pushed around by it — `world/NavGrid.ts`, so far.
   *
   * Deliberately a visitor rather than an exposed array: the colliders are
   * mutable objects and handing them out would let a consumer move a tree by
   * accident. Called once per lattice build, never per frame, so the closure
   * costs nothing worth counting.
   */
  forEachCircle(
    visit: (
      x: number,
      z: number,
      radius: number,
      topHeight: number,
      autoHoppable: boolean,
      baseHeight: number,
      navStamped: boolean,
      topIsAbsolute: boolean,
      hopHeight: number,
      /** Is its top wide enough to stand on ({@link FOOT_HALF_WIDTH})? */
      standable: boolean,
    ) => void,
  ): void {
    for (const circle of this.circles) {
      visit(
        circle.x,
        circle.z,
        circle.radius,
        circle.topHeight,
        circle.autoHoppable,
        circle.baseHeight,
        circle.navStamped,
        circle.topIsAbsolute,
        circle.hopHeight,
        standableTop(circle),
      );
    }
  }

  forEachWall(
    visit: (
      x1: number,
      z1: number,
      x2: number,
      z2: number,
      halfThickness: number,
      topHeight: number,
      autoHoppable: boolean,
      baseHeight: number,
      navStamped: boolean,
      topIsAbsolute: boolean,
      hopHeight: number,
      /** Is its top wide enough to stand on ({@link FOOT_HALF_WIDTH})? */
      standable: boolean,
    ) => void,
  ): void {
    for (const wall of this.walls) {
      visit(
        wall.x1,
        wall.z1,
        wall.x2,
        wall.z2,
        wall.halfThickness,
        wall.topHeight,
        wall.autoHoppable,
        wall.baseHeight,
        wall.navStamped,
        wall.topIsAbsolute,
        wall.hopHeight,
        standableTop(wall),
      );
    }
  }

  /**
   * Every filled box, read-only, for the route lattice — see
   * {@link forEachCircle}. `corners` walk the core rectangle's outline in the
   * order the old `addRectangle` walls ran (for an axis-aligned box, exactly
   * their endpoints, by the same arithmetic), `rounding` is how far the solid
   * reaches past that outline, and `inCore(x, z)` says whether a point is
   * inside the rectangle itself — so a lattice can stamp the outline the way
   * it always stamped those walls and then fill the middle, which is all that
   * changed.
   */
  forEachBox(
    visit: (
      corners: readonly (readonly [number, number])[],
      rounding: number,
      inCore: (x: number, z: number) => boolean,
      topHeight: number,
      autoHoppable: boolean,
      baseHeight: number,
      navStamped: boolean,
      topIsAbsolute: boolean,
      centre: readonly [number, number],
      hopHeight: number,
      /** Is its top wide enough to stand on ({@link FOOT_HALF_WIDTH})? */
      standable: boolean,
    ) => void,
  ): void {
    for (const box of this.boxes) {
      visit(
        boxCorners(box),
        box.rounding,
        (x, z) => {
          const reading = readBox(box, x, z);
          return reading.distance === 0;
        },
        box.topHeight,
        box.autoHoppable,
        box.baseHeight,
        box.navStamped,
        box.topIsAbsolute,
        [box.cx, box.cz],
        box.hopHeight,
        standableTop(box),
      );
    }
  }

  /**
   * **Every solid, as a read-only view** — what it is, where its footprint is,
   * and its top and base at any column — for a measure that has to ask about
   * solids as solids rather than as three collider kinds (`check:solids`, the
   * census). A view, not the collider: nothing a measure holds can move a tree.
   */
  forEachSolid(visit: (solid: SolidView) => void): void {
    for (const circle of this.circles) {
      if (circle.closure) continue;
      visit({
        shape: 'circle',
        kind: circle.kind,
        owner: circle.owner,
        centreX: circle.x,
        centreZ: circle.z,
        halfWidth: circle.radius,
        reach: circle.radius,
        depthAt: (x, z, y) =>
          y === undefined ? circle.radius - Math.hypot(x - circle.x, z - circle.z) : circle.radius - Math.hypot(sectionX(circle, x, y) - circle.x, sectionZ(circle, z, y) - circle.z),
        standsAt: (x, z) => {
          const ty = topSectionY(circle, x, z);
          const d = Math.hypot(sectionX(circle, x, ty) - circle.x, sectionZ(circle, z, ty) - circle.z);
          return d <= circle.radius && standsWithin(circle, d);
        },
        shearX: circle.shearX,
        shearZ: circle.shearZ,
        topAt: (x, z) => solidTopAt(circle, x, z),
        baseAt: (x, z) => solidBaseAt(circle, x, z),
        topIsAbsolute: circle.topIsAbsolute,
        topHeight: circle.topHeight,
        hopHeight: circle.hopHeight,
        autoHoppable: circle.autoHoppable,
        banded: banded(circle),
        moving: circle.moving,
      });
    }
    for (const wall of this.walls) {
      if (wall.closure) continue;
      const ax = wall.x2 - wall.x1;
      const az = wall.z2 - wall.z1;
      const lengthSquared = ax * ax + az * az;
      visit({
        shape: 'capsule',
        kind: wall.kind,
        owner: wall.owner,
        centreX: (wall.x1 + wall.x2) / 2,
        centreZ: (wall.z1 + wall.z2) / 2,
        halfWidth: wall.halfThickness,
        reach: Math.sqrt(lengthSquared) / 2 + wall.halfThickness,
        depthAt: (qx, qz, y) => {
          const x = y === undefined ? qx : sectionX(wall, qx, y);
          const z = y === undefined ? qz : sectionZ(wall, qz, y);
          let t = lengthSquared < 1e-8 ? 0 : ((x - wall.x1) * ax + (z - wall.z1) * az) / lengthSquared;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          return wall.halfThickness - Math.hypot(x - (wall.x1 + ax * t), z - (wall.z1 + az * t));
        },
        standsAt: (x, z) => wallTopCovers(wall, x, z),
        shearX: wall.shearX,
        shearZ: wall.shearZ,
        topAt: (x, z) => solidTopAt(wall, x, z),
        baseAt: (x, z) => solidBaseAt(wall, x, z),
        topIsAbsolute: wall.topIsAbsolute,
        topHeight: wall.topHeight,
        hopHeight: wall.hopHeight,
        autoHoppable: wall.autoHoppable,
        banded: banded(wall),
        moving: wall.moving,
      });
    }
    for (const box of this.boxes) {
      if (box.closure) continue;
      visit({
        shape: 'box',
        kind: box.kind,
        owner: box.owner,
        centreX: box.cx,
        centreZ: box.cz,
        halfWidth: Math.min(box.halfX, box.halfZ) + box.rounding,
        reach: Math.hypot(box.halfX, box.halfZ) + box.rounding,
        depthAt: (x, z, y) => (y === undefined ? boxDepth(box, x, z, 0) : boxDepth(box, sectionX(box, x, y), sectionZ(box, z, y), 0)),
        standsAt: (x, z) => {
          const ty = topSectionY(box, x, z);
          return boxDepth(box, sectionX(box, x, ty), sectionZ(box, z, ty), 0) >= 0 && standableTop(box);
        },
        shearX: box.shearX,
        shearZ: box.shearZ,
        topAt: (x, z) => solidTopAt(box, x, z),
        baseAt: (x, z) => solidBaseAt(box, x, z),
        topIsAbsolute: box.topIsAbsolute,
        topHeight: box.topHeight,
        hopHeight: box.hopHeight,
        autoHoppable: box.autoHoppable,
        banded: banded(box),
        moving: box.moving,
      });
    }
  }

  /**
   * The longest a single movement sub-step may be for a mover of this width,
   * in metres — see {@link SUBSTEP_FOOTPRINT_FRACTION}. `Infinity` while
   * nothing solid is registered, which is the honest answer: there is nothing
   * to tunnel through.
   */
  maxSafeStep(moverRadius: number): number {
    return SUBSTEP_FOOTPRINT_FRACTION * (this.thinnestHalfWidth + moverRadius);
  }

  /** {@link resolveMovement}'s answer, reused call to call. Read it at once; it is overwritten by the next call. */
  private readonly movementResult: MovementResult = { clearedWall: false, escorting: false, corrected: false };

  /**
   * **Move, then resolve — in sub-steps short enough that nothing solid can be
   * stepped clean over.** This is what a mover's per-frame movement should go
   * through; {@link resolve} on its own is the point test underneath it.
   *
   * ### The bug this exists for
   *
   * `resolve` asks "where is she *now*?", never "what did she cross getting
   * here?". At `MAX_FRAME_DELTA` — 1/12 s, the clamp a phone hitting a hitch
   * actually gets — a full sprint covers 0.93 m in one frame. Step that far
   * from just outside a garden wall and you land past its middle, at which
   * point the resolver does the worst possible right thing: it pushes out of
   * the *nearest* face, which is now the far one, and walks a six-year-old
   * through a wall she cannot see how she got past. It happens **at any
   * height**, because a collider she overlaps at neither end of the step is
   * never asked about her height at all — the whole `clearsTop` /
   * `MAX_AUTO_HOP_HEIGHT` apparatus is simply skipped. A 2 m wall goes through
   * exactly as easily as a 0.7 m one.
   *
   * ### Why sub-steps and not a swept test
   *
   * A swept test would have to be a second collision routine standing beside
   * `resolve`, and would have to independently reproduce all of it: the height
   * rule, the two-pass corner handling, the shallow/deep split, the capped
   * escort, the soft boundary. Two routines that must agree about what "solid"
   * means are two routines that will one day disagree — and the measured hop
   * clearances (`scripts/measure-hop-clearance.mts`) were measured against
   * *this* resolver's exact behaviour, so any second answer would quietly
   * invalidate them. Sub-stepping calls the one resolver more often and
   * changes nothing about what it does.
   *
   * The other reason is the glancing approach. The obvious swept test — is the
   * movement segment within `halfThickness + radius` of the wall's centre line
   * — is not conservative near a wall's ends, and a fence in this park is a
   * chain of segments, so its ends are everywhere. Sub-stepping asks the real
   * point test at points along the way and inherits its geometry exactly.
   *
   * ### Cost
   *
   * One sub-step — i.e. literally the old code path, `resolve` called once —
   * at any frame rate a player normally sees: 60 fps at a full sprint is a
   * 0.185 m step against a 0.40 m limit, and even 24 fps stays inside it. The
   * count only rises on the stuttering frames, where the extra work is two
   * more collider scans on a frame that was already long, and where the
   * alternative is walking through a wall.
   *
   * `dt` is divided among the sub-steps, which is what keeps a deep overlap's
   * escort (see {@link MAX_DEPENETRATION_SPEED}) moving at the same metres per
   * *second* however many sub-steps a frame is cut into — the correction stays
   * a property of elapsed time, not of frame count, and the fling latch in
   * `Player.update` sees exactly the escort it saw before.
   *
   * The returned flags are the union over the sub-steps, which is the same
   * question asked of the whole frame: `clearedWall` if she was over something
   * she had jumped clear of at any point in it, `escorting`/`corrected` if she
   * was pushed at all. `Player`'s escort latch reads them exactly as it did
   * when there was only ever one sub-step.
   *
   * ### `onStep` — the vertical half of the same idea (#358)
   *
   * Walls were sub-stepped; the **ground sample was not**, and that asymmetry
   * was its own tunnel, pointed downwards. `Player` samples the walking
   * surface once per frame, at the end of the whole movement, so a deck that
   * rises faster than one sample can follow is simply not found and she drops
   * through it — the same "a collider she overlaps at neither end of the step
   * is never asked about" failure, with `WalkSurfaces` in the role of the
   * resolver.
   *
   * `onStep` is called with `position` after each sub-step's `resolve` — so at
   * the mover's real, corrected location — which lets the caller walk its own
   * per-point query along the very same pieces this already cuts the movement
   * into. **That is the point of putting it here**: the decomposition stays in
   * one place, so the vertical question can never be asked at a different
   * granularity from the lateral one, or quietly stop being asked at all. A
   * caller that passes nothing (every NPC, `nudge`) takes exactly the code
   * path it took before, including the single-`resolve` fast path.
   *
   * **And `onStep` may stop her there** by returning `false`: the rest of the
   * movement is not taken. A step down is a vertical question asked of the
   * same pieces — at 12 fps a sprint is 0.93 m a frame, enough to go up onto
   * a knee-high wall and off its far side into a crack within one frame, and
   * a hold asked only of the frame's two ends never saw the drop (#843). The
   * caller puts her back where the piece began and stops.
   *
   * ### `deltaY` — her feet's own travel, past a solid that leans (#832)
   *
   * A solid drawn leaning with the planet ({@link SolidHeights.shearX}) is met
   * where its section at her feet is, so feet that rise or fall move that
   * section across her exactly as walking would: a jump's apex past a 30°
   * fence post is 0.7 m of it. `deltaY` is how far her feet have travelled up
   * or down since she was last resolved, and it is cut into the same pieces,
   * at {@link maxShear} metres of plan per metre of height: each piece's
   * section is asked a share of the way from where her feet were to where they
   * are. Only the section moves with it — every height rule (`clearsTop`, the
   * step, the band) is asked of `feetY` as it always was — and with nothing
   * leaning (`maxShear` 0) it adds no piece and moves no section, so nothing
   * that stands plumb is met any differently.
   *
   * ### `leanFloorY` — the floor what she leans on is judged from
   *
   * A crown too narrow for her feet and within a step of the floor (a chair's
   * rolled arm) is leant on, never a squeeze ({@link leansOn}). Within a step
   * of *the floor*: her feet when she stands, and in the air the ground she is
   * coming down on — never her feet in flight, or the railway fence, a step
   * and a hair over the ground, was leant on all the way down a hop beside a
   * bridge's arch, and the arch's push walked her 0.36 m into it (seed 3).
   * Her feet unless given.
   *
   * ### `standsAt` — where a way out may end
   *
   * A way out of a squeeze ({@link nearestClear}) is asked only of the bodies
   * that hold her; where it ends she must still be able to stand, which only
   * her sampler knows. Stood on a garden wall's coping with a bush's crown in
   * her side, the nearest place clear of the bush was beside the coping, over
   * the wall's bare footprint — and the hold that will not walk her off a top
   * put her back every frame, 0.48 m in the bush (seed 14, at the park's edge,
   * where the lean draws the coping a third of a metre out). Given, a way out
   * ends only where this says yes.
   *
   * ### `carry` — her height, in the column each piece is asked in (#842)
   *
   * On the sphere a height is only a place in one column: the same distance
   * from the planet's centre stands `s · tan θ` higher in `y` one step of `s`
   * nearer the middle of the park. A piece asked at the height she had in the
   * column before met a solid's real top (`topRadius`) as if she stood that
   * much lower against it. Past {@link JUMP_CLEARANCE_GRACE} the top went solid
   * with her inside it, and the pinch guard refused the whole step: landing on
   * a box top while running inward stopped her dead at 30 fps and below (26°
   * out, 11.09 m/s to 0.94), and at 12 fps she could not walk inward off a top
   * 28.5° out at all.
   *
   * With `carry`, each piece carries her height into its own column before
   * `resolve` is asked there (`carryReference`, the same distance from the
   * planet's centre). That is `position.y` when no `feetY` is given (in the
   * air) and `feetY` when one is (on foot). It is carried again from where
   * `resolve` was asked to wherever it left her, and put back if the pinch
   * guard refuses the piece. Indoors `carryReference` is the identity, so
   * nothing indoors changes. A caller that carried `position.y` in its own
   * `onStep` must stop doing so when it passes `carry`, or the height is
   * carried twice.
   */
  resolveMovement(
    position: Vector3,
    deltaX: number,
    deltaZ: number,
    radius: number,
    clearance = 0,
    dt = Infinity,
    onStep?: (position: Vector3) => boolean | void,
    stepCeiling?: StepCeiling,
    moverHeight = 0,
    feetY?: number,
    deltaY = 0,
    carry = false,
    leanFloorY?: number,
    standsAt?: (x: number, z: number) => boolean,
  ): Readonly<MovementResult> {
    // Her feet's travel counts only where something leans for it to carry past her.
    const rising = this.maxShear > 0 ? deltaY : 0;
    const distance = Math.hypot(deltaX, deltaZ) + this.maxShear * Math.abs(rising);
    const limit = this.maxSafeStep(radius);
    const steps = distance > limit ? Math.min(Math.ceil(distance / limit), MAX_SUBSTEPS) : 1;
    const stepX = deltaX / steps;
    const stepZ = deltaZ / steps;
    const stepDt = dt / steps;

    let clearedWall = false;
    let escorting = false;
    let corrected = false;
    // Her feet as each call is made (`onStep` may carry them), and — where
    // something leans — the height each piece asks its section at, a share of
    // the way up from where her feet were (`rising` behind them, all of it at
    // the start).
    let feet = feetY ?? position.y;
    // On her feet when they are given, as `carry` reads it below: only then
    // is the next step of a stepped top no wall ({@link stairStep}). In the
    // air the plain push and its guard meet it as a body, as they always did.
    const onFoot = feetY !== undefined;
    let depthBefore = this.deepestSolidOverlap(position, radius, clearance, stepCeiling, moverHeight, feet, false, feet - rising, undefined, onFoot);
    for (let step = 0; step < steps; step += 1) {
      const fromX = position.x;
      const fromZ = position.z;
      const fromY = position.y;
      const fromFeet = feet;
      position.x += stepX;
      position.z += stepZ;
      if (carry) feet = this.carryHeight(position, feetY === undefined, feet, fromX, fromZ);
      else feet = feetY ?? position.y;
      const sectionY = rising === 0 ? feet : feet - rising * (1 - (step + 1) / steps);
      // **Already in something: out by the nearest way that goes through
      // nothing** (#843). A piece that begins clear is pushed, and the pinch
      // guard below keeps it clear — she stops at the mouth of a slot she
      // does not fit, so nothing but this branch ever has to get her out of
      // one. A piece that begins inside something (come down into a crack, a
      // solid moved into her, a step's reach gone from under her) is where
      // the pushes fail: between two solids closer than she is wide each
      // push lands her in the other, and they settle with her still in both
      // — seed 5's wall and bush held her 0.244 m into the bush on every
      // frame. So the pushes are not asked: {@link nearestClear} is, exactly,
      // and she goes there at the escort's pace (shallow at once, deep at
      // {@link MAX_DEPENETRATION_SPEED}) along a way that deepens nothing she
      // is in and touches nothing she is not. Nowhere within reach, she is
      // pushed as she always was, and the wedge rescue has the last word.
      // What she leans on (a seat's arms) is no squeeze ({@link leansOn}).
      //
      // **Coming down onto what she hops, the pushes are asked first**, and
      // kept when they get her clear where a way out may end (`standsAt`),
      // or are still on their way out at the escort's pace. A hop that comes
      // down a hand under a hoppable fence's top is in the fence (and in the
      // next panel at a join), and the pushes land her on one side of it or
      // the other, as they always have — that is the hop. Taken by this
      // branch instead, she was walked out a different way, and
      // check:wall-tunnelling's "ordinary movement is untouched" saw a hop
      // over a fence chain part from the walk it has always been by 0.6 m.
      // Held by anything else, the way out is taken: the pushes cleared her
      // of a pole and a fence post in the air, her run carried her on, and
      // she came down 0.6 m deep between the railway fence and a stopped
      // train (seed 0's census), and on her feet into a bush and garden wall
      // gap (seed 2). Only all-hoppable holds — in the air, and on her feet
      // where a deep landing on a thick one is still being escorted out.
      const leanFloor = leanFloorY ?? feet;
      const leans = (x: number, z: number): number => stepCeilingAt(x, z, leanFloor);
      const squeezed =
        depthBefore > PINCH_TOLERANCE
          ? this.deepestSolidOverlap(this.squeezeFrom.set(fromX, position.y, fromZ), radius, clearance, stepCeiling, moverHeight, feet, false, sectionY, leans)
          : 0;
      let pushedClear: { clearedWall: boolean; escorting: boolean; corrected: boolean } | null = null;
      if (squeezed > PINCH_TOLERANCE && this.heldOnlyByHoppable(fromX, fromZ, position.y, radius, clearance, stepCeiling, moverHeight, feet, sectionY, leans)) {
        const steppedX = position.x;
        const steppedZ = position.z;
        const steppedY = position.y;
        const steppedFeet = feet;
        const pushed = this.resolve(position, radius, clearance, stepDt, stepCeiling, moverHeight, feet, sectionY);
        if (carry) feet = this.carryHeight(position, feetY === undefined, feet, steppedX, steppedZ);
        const left = this.deepestSolidOverlap(position, radius, clearance, stepCeiling, moverHeight, feet, false, sectionY, leans);
        const endsWell = !standsAt || standsAt(position.x, position.z);
        const getsOut = left <= PINCH_TOLERANCE;
        let onTheWay = !getsOut && left < squeezed - PINCH_TOLERANCE && !this.deepensAny(fromX, fromZ, position, radius, clearance, stepCeiling, moverHeight, feet, sectionY, leans);
        if (onTheWay) {
          // …and on the way the way out goes: a sprint into a stone garden
          // wall beside a bush was pushed back a few millimetres a frame
          // while her run carried her in, "progress" all the way to 0.61 m
          // inside it (seed 3's census).
          const pushedX = position.x;
          const pushedZ = position.z;
          const pushedY = position.y;
          const pushedFeet = feet;
          position.set(steppedX, steppedY, steppedZ);
          feet = steppedFeet;
          const way = this.squeezeAway(position, radius, clearance, stepCeiling, moverHeight, feet, sectionY, standsAt, leans, leanFloorY);
          onTheWay = Number.isFinite(way) && pushAgrees(steppedX, steppedZ, pushedX, pushedZ, this.squeezeTarget.x, this.squeezeTarget.z);
          position.set(pushedX, pushedY, pushedZ);
          feet = pushedFeet;
        }
        if ((getsOut && endsWell) || onTheWay) {
          pushedClear = pushed;
        } else {
          position.set(steppedX, steppedY, steppedZ);
          feet = steppedFeet;
        }
      }
      if (squeezed > PINCH_TOLERANCE && pushedClear === null) {
        const away = this.squeezeAway(position, radius, clearance, stepCeiling, moverHeight, feet, sectionY, standsAt, leans, leanFloorY);
        if (Number.isFinite(away)) {
          const awayFromX = position.x;
          const awayFromZ = position.z;
          this.squeezeOut(position, away, stepDt);
          if (carry) feet = this.carryHeight(position, feetY === undefined, feet, awayFromX, awayFromZ);
          corrected = corrected || away > 0;
          escorting = escorting || away > SHALLOW_OVERLAP;
          const after = this.deepestSolidOverlap(position, radius, clearance, stepCeiling, moverHeight, feet, false, sectionY, leans);
          if (after > squeezed + PINCH_TOLERANCE || this.deepensAny(fromX, fromZ, position, radius, clearance, stepCeiling, moverHeight, feet, sectionY, leans)) {
            // The step took her deeper than the way out could undo — into
            // the body she is deepest in, or into any other (`deepensAny`):
            // the step is not taken, and the way out is asked from where she
            // was.
            position.x = fromX;
            position.z = fromZ;
            if (carry) {
              position.y = fromY;
              feet = fromFeet;
            }
            const back = this.squeezeAway(position, radius, clearance, stepCeiling, moverHeight, feet, sectionY, standsAt, leans, leanFloorY);
            if (Number.isFinite(back)) {
              this.squeezeOut(position, back, stepDt);
              if (carry) feet = this.carryHeight(position, feetY === undefined, feet, fromX, fromZ);
            }
          }
          depthBefore = this.deepestSolidOverlap(position, radius, clearance, stepCeiling, moverHeight, feet, false, sectionY, undefined, onFoot);
          if (onStep?.(position) === false) break;
          continue;
        }
      }
      // Carried from where `resolve` is asked to wherever it leaves her
      // (`carry`): the pushes that got her clear above were carried already.
      let askedX = position.x;
      let askedZ = position.z;
      let result = pushedClear;
      if (result === null) {
        result = this.resolve(position, radius, clearance, stepDt, stepCeiling, moverHeight, feet, sectionY, onFoot);
        if (carry) feet = this.carryHeight(position, feetY === undefined, feet, askedX, askedZ);
      }
      // **The pinch guard: a step may not leave her deeper in stone than it
      // found her.** `resolve` pushes out of each collider in turn, twice.
      // Between two colliders closer together than she is wide — a lamp post
      // 1.13 m from a castle turret (seed 4, restart 2) — each push lands her
      // in the other, and the last one wins: she ended 0.11 m inside the
      // turret's drawn stone, walking in from 11 of 96 approaches. More passes
      // only creep towards the answer (sixteen passes still left 4 cm);
      // the answer is that she does not fit, so the step is not taken. She
      // stays where she was — in contact at the mouth of the gap, as a child
      // who cannot squeeze through would — and `resolve` is asked there with
      // no movement, so an escort already under way still progresses.
      // `check:castle-towers` marches 48 bearings at every turret.
      //
      // **Nor may a push out of what she leans on put her in a body.** The
      // deepest overlap counts a crown she leans on ({@link leansOn}) as it
      // counts the child beside it, so a push out of one that leaves her as
      // deep in the other reads as no deeper. Coming down beside a carriage's
      // rim with a child riding just inside it, 0.49 m into the rim's narrow
      // top, the rim's push put her 0.50 m into the child, and she stood half
      // inside a riding child (#876, seed 6). Measured as the squeeze measures
      // (`squeezed`, what she leans on set aside), that step takes her deeper,
      // and it is refused. Where she was in nothing but what she leans on and
      // a push from where the step began does the same, that push is not made
      // either: she stays, leaning on the rim and touching the child. (In a
      // body already, the push from there is the escort out of it, as ever.)
      // Where nothing she leans on is near, the two measures are one, and
      // nothing changes.
      const intoABody = (): boolean =>
        depthBefore > PINCH_TOLERANCE &&
        this.deepestSolidOverlap(position, radius, clearance, stepCeiling, moverHeight, feet, false, sectionY, leans) > Math.max(squeezed, 0) + PINCH_TOLERANCE;
      const depthAfter = this.deepestSolidOverlap(position, radius, clearance, stepCeiling, moverHeight, feet, false, sectionY, undefined, onFoot);
      if (depthAfter > Math.max(depthBefore, 0) + PINCH_TOLERANCE || intoABody()) {
        position.x = fromX;
        position.z = fromZ;
        if (carry) {
          position.y = fromY;
          feet = fromFeet;
        }
        askedX = position.x;
        askedZ = position.z;
        result = this.resolve(position, radius, clearance, stepDt, stepCeiling, moverHeight, feet, sectionY, onFoot);
        if (carry) feet = this.carryHeight(position, feetY === undefined, feet, askedX, askedZ);
        if (squeezed <= PINCH_TOLERANCE && intoABody()) {
          position.x = fromX;
          position.z = fromZ;
          if (carry) {
            position.y = fromY;
            feet = fromFeet;
          }
          result = { clearedWall: result.clearedWall, escorting: false, corrected: false };
        }
        depthBefore = this.deepestSolidOverlap(position, radius, clearance, stepCeiling, moverHeight, feet, false, sectionY, undefined, onFoot);
      } else {
        depthBefore = depthAfter;
      }
      const going = onStep?.(position) !== false;
      clearedWall = clearedWall || result.clearedWall;
      escorting = escorting || result.escorting;
      corrected = corrected || result.corrected;
      if (!going) break;
    }
    // Written into one object per world and handed back, never a fresh one:
    // a tapped dash calls this once a stride, several times a frame, and every
    // caller reads the three flags at once and keeps none of it (#745).
    const out = this.movementResult;
    out.clearedWall = clearedWall;
    out.escorting = escorting;
    out.corrected = corrected;
    return out;
  }

  /**
   * **{@link resolveMovement}'s way out of a squeeze**, into
   * `squeezeTarget`: on the top she stands on, if she stands on one and it
   * has room ({@link nearestClear}'s `onTop`) — its own drawn top, shifted or
   * not, which a way out asked only of what holds her does not know — and
   * otherwise wherever `standsAt` allows. Infinity where neither has room.
   *
   * In the air (`floorY` under her feet) a way out asked only of what holds
   * her at her height knows nothing of what she is over: off a bush's crown
   * beside another, the only way out it offered was over the second crown,
   * which she then fell into. So, that failing, it is asked of what holds her
   * on the floor, by a way clear at her height — `slideOff`'s question.
   */
  private squeezeAway(
    position: Vector3,
    radius: number,
    clearance: number,
    stepCeiling: StepCeiling | undefined,
    moverHeight: number,
    feet: number,
    sectionY: number,
    standsAt: ((x: number, z: number) => boolean) | undefined,
    leans: StepCeiling,
    floorY: number | undefined,
  ): number {
    if (standsAt) {
      const onTop = this.nearestClear(position, radius, SQUEEZE_REACH, this.squeezeTarget, clearance, stepCeiling, moverHeight, feet, false, sectionY, feet, standsAt, leans, Number.NaN, BUILDING_STEP_UP);
      if (Number.isFinite(onTop)) return onTop;
    }
    const here = this.nearestClear(position, radius, SQUEEZE_REACH, this.squeezeTarget, clearance, stepCeiling, moverHeight, feet, false, sectionY, Number.NaN, standsAt, leans);
    if (Number.isFinite(here) || floorY === undefined || !(floorY < feet)) return here;
    const floor = this.squeezeFloorProbe.set(position.x, floorY, position.z);
    return this.nearestClear(floor, radius, SQUEEZE_REACH, this.squeezeTarget, 0, undefined, moverHeight, floorY, false, floorY, Number.NaN, standsAt, leans, feet);
  }

  /**
   * {@link resolveMovement}'s `carry`: her height from column `(fromX, fromZ)`
   * into the one `position` is in now, at the same distance from the planet's
   * centre. In the air (`ownY`) that height is `position.y` itself, written
   * back, and is also her feet; on foot it is `feet`, and `position.y` is left
   * alone. Returns her feet.
   */
  private carryHeight(position: Vector3, ownY: boolean, feet: number, fromX: number, fromZ: number): number {
    if (position.x === fromX && position.z === fromZ) return ownY ? position.y : feet;
    if (ownY) {
      position.y = carryReference(fromX, fromZ, position.y, position.x, position.z);
      return position.y;
    }
    return carryReference(fromX, fromZ, feet, position.x, position.z);
  }

  /**
   * Pushes `position` (mutated in place) out of every collider it overlaps and
   * keeps it inside the garden boundary. `radius` is the mover's own width.
   *
   * **A point test.** It knows where a mover is, not how she got there, so
   * anything moving under its own steam should go through
   * {@link resolveMovement} instead — which is this, in sub-steps short enough
   * that a long frame cannot carry her over a wall without ever overlapping
   * it. Calling `resolve` directly is right for a one-shot placement query
   * (where a body is *put*, not moved) and for the small externally-applied
   * shoves that never approach a collider's own width.
   *
   * `clearance` is how high the mover's feet currently are above their own
   * local ground — 0 while walking, positive mid-jump. A collider whose
   * `topHeight` the clearance reaches (within `JUMP_CLEARANCE_GRACE`) does not
   * push back while the mover is actually over its footprint, which is what
   * lets a jump sail over a low wall: the wall simply stops being solid for
   * the moment the jumper is above it. Leaving `clearance` at its default of 0
   * reproduces the old always-solid behaviour exactly, which is why NPCs and
   * the player's grounded movement don't need to change anything to keep
   * working.
   *
   * `feetY` is the height a solid with a real (absolute) top is cleared from:
   * the mover's own `y` unless it says otherwise. **She says otherwise while
   * she stands:** her feet are on the surface she stands on, and her drawn `y`
   * damps up to it behind them — at a step's edge that lag read her feet as
   * under the top she was already standing on, the step's side shoved her off
   * it, and she shuttled in and out at eight times a second (QA on PR #722,
   * the reptile house's foyer log). `resolveMovement` hands her ground through.
   * **The crowd says otherwise too.**
   * Only she and her parade stand on tops; an NPC walks the ground layer and
   * nothing else, so a giggle-hop that carried one over a bench or a fence rail
   * would put it down *inside* that footprint, to be shoved back out — a jolt
   * `check:jitter` exists to catch. So an NPC clears from the ground it hopped
   * off, and a top it could not have stepped over standing there stays a wall
   * to it at any height of its hop. With every outdoor top Infinity or relative,
   * as it was before solids had real tops, this changed nothing; it is what
   * keeps the crowd walking exactly as it did once they have them.
   *
   * Resolving in a couple of passes stops the player squeezing through corners
   * where two colliders meet. Returns `true` if at least one collider was
   * skipped this call purely because the mover jumped clear over it — Player
   * uses this to know when to pop a little effect at the moment of clearing.
   *
   * `dt` is this frame's time step. It is what lets a *deep* overlap (see
   * {@link SHALLOW_OVERLAP}) be escorted out gently across several frames
   * instead of corrected in one — see {@link MAX_DEPENETRATION_SPEED}. It
   * defaults to `Infinity`, i.e. "resolve fully, right now, in one call",
   * which is exactly the old behaviour and is what one-shot placement queries
   * (parade formation, NPC waypoint clearance) want and get for free by not
   * passing it: they don't have a meaningful frame time to speak of, and
   * their overlaps are corner-cutting-small anyway, so the shallow/deep
   * distinction never bites for them either way.
   *
   * Returns `clearedWall` (`true` if at least one collider was skipped this
   * call purely because the mover jumped clear over it — Player uses this to
   * know when to pop a little effect at the moment of clearing), `escorting`
   * (`true` if a deep overlap was corrected this call, however little of it —
   * a mover already embedded in something, being nudged back out) and
   * `corrected` (`true` if the position was moved at all, by any amount, deep
   * or shallow).
   *
   * `escorting` matters to callers that derive their own velocity from how
   * far `resolve` just moved them (Player, NpcCharacter): a deep-overlap
   * correction is an *external* nudge, not something the mover did under
   * their own power, and must never be read back as velocity. Reading it
   * back as velocity is exactly how design feedback #17's "fling" happened —
   * the escort distance got banked as speed, which then carried the mover
   * further into (or through) the same overlap next frame under ordinary
   * movement integration, which escorted them again, banking still more
   * speed — a feedback loop that only stopped when something finally blocked
   * it outright. Capping the correction speed alone (this constant) slows
   * that loop down but doesn't break it; only refusing to treat escort
   * distance as velocity does.
   *
   * ### Why `corrected` exists too
   *
   * `escorting` answers "is *this frame's* correction deeper than ordinary
   * contact?", but an escort is a *process*, several frames long, and its
   * last frame or two are always shallow — the overlap is nearly gone by
   * then, which is the whole point. So a caller watching `escorting` alone
   * sees the guard switch off partway through the very escort it is there to
   * protect, and banks that final correction as velocity after all. Against
   * a wall the jump *just* clears (design feedback: "jumping over walls the
   * player sometimes gets a burst of extreme speed") the tail of the escort
   * is still ~0.4 m, which at 60 fps reads back as ~25 m/s — a fling, from
   * the guarded path, by the guarded mechanism.
   *
   * `corrected` is what lets a caller tell where the escort actually ends:
   * not when the correction goes quiet, but when it stops entirely. See
   * `Player.update`, which holds the guard on until then.
   */
  /**
   * The deepest a mover of `radius` at `position` overlaps anything solid to
   * her, in metres (0 when clear). Solid by exactly `resolve`'s rule
   * ({@link contactWith}); the soft park boundary is not stone and is not
   * counted. Read-only — the measuring half of `resolveMovement`'s pinch guard.
   */
  deepestSolidOverlap(
    position: Vector3,
    radius: number,
    clearance = 0,
    stepCeiling?: StepCeiling,
    moverHeight = 0,
    feetY = position.y,
    anyWidth = false,
    sectionY = feetY,
    leanCeiling?: StepCeiling,
    onFoot = true,
  ): number {
    let deepest = 0;
    const stepHere = stepCeiling ? stepCeiling(position.x, position.z) : -Infinity;
    const leanHere = leanCeiling ? leanCeiling(position.x, position.z) : -Infinity;
    // Only what reaches within her radius can overlap her: the gathered few,
    // or every collider when the gather would be too wide to be worth it.
    const gathered = this.gatherNear(position.x, position.z, radius);
    const circles = gathered ? this.nearCircles : this.circles;
    const walls = gathered ? this.nearWalls : this.walls;
    const boxes = gathered ? this.nearBoxes : this.boxes;
    const stairs = this.stairFloorsDepth;
    if (onFoot) floorsUnder(stairs, position.x, position.z, feetY, sectionY, circles, walls, boxes);
    else stairs.length = 0;
    for (const circle of circles) {
      const minimum = circle.radius + radius;
      const depth = minimum - Math.hypot(sectionX(circle, position.x, sectionY) - circle.x, sectionZ(circle, position.z, sectionY) - circle.z);
      if (depth <= deepest) continue;
      if (contactWith(circle, position, clearance, stepHere, moverHeight, feetY, anyWidth) !== 'solid') continue;
      if (leansOn(circle, position.x, position.z, leanHere)) continue;
      if (stairStep(stairs, circle, position.x, position.z, feetY, sectionY)) continue;
      deepest = depth;
    }
    for (const wall of walls) {
      const px = sectionX(wall, position.x, sectionY);
      const pz = sectionZ(wall, position.z, sectionY);
      const ax = wall.x2 - wall.x1;
      const az = wall.z2 - wall.z1;
      const lengthSquared = ax * ax + az * az;
      // A zero-length wall is a disc: its nearest point is its one end (see WallCollider).
      let t = lengthSquared < 1e-8 ? 0 : ((px - wall.x1) * ax + (pz - wall.z1) * az) / lengthSquared;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const depth =
        wall.halfThickness + radius -
        Math.hypot(px - (wall.x1 + ax * t), pz - (wall.z1 + az * t));
      if (depth <= deepest) continue;
      if (contactWith(wall, position, clearance, stepHere, moverHeight, feetY, anyWidth) !== 'solid') continue;
      if (leansOn(wall, position.x, position.z, leanHere)) continue;
      if (stairStep(stairs, wall, position.x, position.z, feetY, sectionY)) continue;
      deepest = depth;
    }
    for (const box of boxes) {
      const depth = boxDepth(box, sectionX(box, position.x, sectionY), sectionZ(box, position.z, sectionY), radius);
      if (depth <= deepest) continue;
      if (contactWith(box, position, clearance, stepHere, moverHeight, feetY, anyWidth) !== 'solid') continue;
      if (leansOn(box, position.x, position.z, leanHere)) continue;
      if (stairStep(stairs, box, position.x, position.z, feetY, sectionY)) continue;
      deepest = depth;
    }
    return deepest;
  }

  /**
   * **Is everything that holds her at `(fromX, y, fromZ)` something she
   * hops** (`autoHoppable`) — by {@link deepestSolidOverlap}'s rule, asked
   * body by body, more than {@link PINCH_TOLERANCE} deep — and is she held
   * at all? `resolveMovement` lets the pushes have a hop that comes down
   * short onto a hoppable wall, and nothing else.
   */
  private heldOnlyByHoppable(
    fromX: number,
    fromZ: number,
    y: number,
    radius: number,
    clearance: number,
    stepCeiling: StepCeiling | undefined,
    moverHeight: number,
    feetY: number,
    sectionY: number,
    leanCeiling: StepCeiling,
  ): boolean {
    const at = this.squeezeFrom.set(fromX, y, fromZ);
    const stepHere = stepCeiling ? stepCeiling(fromX, fromZ) : -Infinity;
    const leanHere = leanCeiling(fromX, fromZ);
    const gathered = this.gatherNear(fromX, fromZ, radius);
    const circles = gathered ? this.nearCircles : this.circles;
    const walls = gathered ? this.nearWalls : this.walls;
    const boxes = gathered ? this.nearBoxes : this.boxes;
    const stairs = this.stairFloorsDepth;
    floorsUnder(stairs, fromX, fromZ, feetY, sectionY, circles, walls, boxes);
    let held = false;
    const holds = (solid: AnyCollider, depth: number): boolean =>
      depth > PINCH_TOLERANCE &&
      contactWith(solid, at, clearance, stepHere, moverHeight, feetY, false) === 'solid' &&
      !leansOn(solid, fromX, fromZ, leanHere) &&
      !stairStep(stairs, solid, fromX, fromZ, feetY, sectionY);
    for (const circle of circles) {
      if (!holds(circle, circle.radius + radius - Math.hypot(sectionX(circle, fromX, sectionY) - circle.x, sectionZ(circle, fromZ, sectionY) - circle.z))) continue;
      if (!circle.autoHoppable) return false;
      held = true;
    }
    for (const wall of walls) {
      if (!holds(wall, wallDepthAt(wall, sectionX(wall, fromX, sectionY), sectionZ(wall, fromZ, sectionY), radius))) continue;
      if (!wall.autoHoppable) return false;
      held = true;
    }
    for (const box of boxes) {
      if (!holds(box, boxDepth(box, sectionX(box, fromX, sectionY), sectionZ(box, fromZ, sectionY), radius))) continue;
      if (!box.autoHoppable) return false;
      held = true;
    }
    return held;
  }

  /**
   * **Does going from `(fromX, fromZ)` to `position` take her deeper into
   * anything solid to her** — by {@link deepestSolidOverlap}'s rule, asked
   * body by body: deeper into one she was in, or into one she was not in, by
   * more than {@link PINCH_TOLERANCE}. The deepest overlap alone cannot see a
   * step that leaves it where it was and drives her into a second body: in
   * the air over a railway fence, 0.5 m into a post whose top was a hand over
   * her feet, the way out was back over the fence at the escort's pace, and
   * her sprint carried her on twice as fast into a fairy light pole beside it
   * — "escorted" all the way down into the pocket between them, 0.59 m into
   * the pole (seed 7's census).
   */
  private deepensAny(
    fromX: number,
    fromZ: number,
    position: Vector3,
    radius: number,
    clearance: number,
    stepCeiling: StepCeiling | undefined,
    moverHeight: number,
    feetY: number,
    sectionY: number,
    leanCeiling: StepCeiling,
  ): boolean {
    const stepHere = stepCeiling ? stepCeiling(position.x, position.z) : -Infinity;
    const leanHere = leanCeiling(position.x, position.z);
    const gathered = this.gatherNear(position.x, position.z, radius);
    const circles = gathered ? this.nearCircles : this.circles;
    const walls = gathered ? this.nearWalls : this.walls;
    const boxes = gathered ? this.nearBoxes : this.boxes;
    const stairs = this.stairFloorsDepth;
    floorsUnder(stairs, position.x, position.z, feetY, sectionY, circles, walls, boxes);
    const solidHere = (solid: AnyCollider): boolean =>
      contactWith(solid, position, clearance, stepHere, moverHeight, feetY, false) === 'solid' &&
      !leansOn(solid, position.x, position.z, leanHere) &&
      !stairStep(stairs, solid, position.x, position.z, feetY, sectionY);
    const deeper = (now: number, was: number): boolean => now > PINCH_TOLERANCE && now > Math.max(was, 0) + PINCH_TOLERANCE;
    for (const circle of circles) {
      const minimum = circle.radius + radius;
      const now = minimum - Math.hypot(sectionX(circle, position.x, sectionY) - circle.x, sectionZ(circle, position.z, sectionY) - circle.z);
      const was = minimum - Math.hypot(sectionX(circle, fromX, sectionY) - circle.x, sectionZ(circle, fromZ, sectionY) - circle.z);
      if (deeper(now, was) && solidHere(circle)) return true;
    }
    for (const wall of walls) {
      const now = wallDepthAt(wall, sectionX(wall, position.x, sectionY), sectionZ(wall, position.z, sectionY), radius);
      const was = wallDepthAt(wall, sectionX(wall, fromX, sectionY), sectionZ(wall, fromZ, sectionY), radius);
      if (deeper(now, was) && solidHere(wall)) return true;
    }
    for (const box of boxes) {
      const now = boxDepth(box, sectionX(box, position.x, sectionY), sectionZ(box, position.z, sectionY), radius);
      const was = boxDepth(box, sectionX(box, fromX, sectionY), sectionZ(box, fromZ, sectionY), radius);
      if (deeper(now, was) && solidHere(box)) return true;
    }
    return false;
  }

  /**
   * **The nearest place a body of `radius` at `position` is clear of
   * everything solid to her, and that she can get to without passing through
   * anything** — no further than `reach`, written into `out`, its distance
   * returned (`Infinity`, and `out` untouched, where there is none within
   * reach). Solid by exactly {@link deepestSolidOverlap}'s rule, asked with
   * the same arguments, so "clear" here is "clear" there.
   *
   * The one least-distance answer to a squeeze (`world/squeeze.ts` has the
   * geometry and why it is exact): `resolveMovement` asks it when its pushes
   * settle with her still in something, and every standing question in
   * `standing.ts` asks it in place of running those pushes and hoping.
   *
   * `onTop`, where given, is a top she is to *stand* on: the answer must also
   * put her centre over a top of that height, as {@link highestTopAt} counts
   * one — a perch held up by nothing but her body's edge is not a stand
   * (#849: lifted onto a carriage's roof by its edge, every step a drop into
   * the crack). Tops within {@link ONE_WALK} of `onTop` where she is count as
   * that top, and with `stepsDown`, tops as much lower as that too: a stand a
   * step down, for a caller whose `accept` asks that she is clear all the way
   * down to it. `accept` has the last word on any place, for a caller with a
   * rule of its own (`nearestFit`: on her own floor's level). `leanCeiling`
   * sets aside what she leans on rather than stands in ({@link leansOn}), here
   * and in {@link deepestSolidOverlap} alike.
   *
   * The soft park edge counts as a wall where it is pushing her, and as a
   * place she may not be put anywhere else.
   */
  nearestClear(
    position: Vector3,
    radius: number,
    reach: number,
    out: { x: number; z: number },
    clearance = 0,
    stepCeiling?: StepCeiling,
    moverHeight = 0,
    feetY = position.y,
    anyWidth = false,
    sectionY = feetY,
    onTop = Number.NaN,
    accept?: (x: number, z: number) => boolean,
    leanCeiling?: StepCeiling,
    pathFeetY = Number.NaN,
    stepsDown = 0,
  ): number {
    const stepHere = stepCeiling ? stepCeiling(position.x, position.z) : -Infinity;
    const px = position.x;
    const pz = position.z;
    const leanHere = leanCeiling ? leanCeiling(px, pz) : -Infinity;
    const clearStairs = this.stairFloorsClear;
    const holds = (solid: Readonly<SolidHeights>): boolean =>
      contactWith(solid, position, clearance, stepHere, moverHeight, feetY, anyWidth) === 'solid' &&
      !leansOn(solid, px, pz, leanHere) &&
      !stairStep(clearStairs, solid as AnyCollider, px, pz, feetY, sectionY);
    // From above: the way out is asked of what held her where she came from.
    const fromAbove = Number.isFinite(pathFeetY);
    const pathProbe = this.squeezePathProbe.set(px, pathFeetY, pz);
    const pathLean = fromAbove && leanCeiling ? leanCeiling(px, pz) + (pathFeetY - feetY) : -Infinity;
    const pathHolds = (solid: Readonly<SolidHeights>): boolean =>
      contactWith(solid, pathProbe, clearance, -Infinity, moverHeight, pathFeetY, anyWidth) === 'solid' && !leansOn(solid, px, pz, pathLean);
    const paths = this.squeezePaths;
    let m = 0;
    const pathCore = (): Core => (paths[m] ??= makeCore());
    const gathered = this.gatherNear(px, pz, radius + reach);
    const circles = gathered ? this.nearCircles : this.circles;
    const walls = gathered ? this.nearWalls : this.walls;
    const boxes = gathered ? this.nearBoxes : this.boxes;
    floorsUnder(clearStairs, px, pz, feetY, sectionY, circles, walls, boxes);
    const solids = this.squeezeSolids;
    const keepIns = this.squeezeKeepIns;
    let n = 0;
    let k = 0;
    const solidCore = (): Core => (solids[n] ??= makeCore());
    const keepInSolids = this.squeezeKeepInSolids;
    const keepInCore = (solid: Readonly<SolidHeights>): Core => {
      keepInSolids[k] = solid;
      return (keepIns[k] ??= makeCore());
    };
    const standing = !Number.isNaN(onTop);
    const topHere = (solid: Readonly<SolidHeights>): boolean => {
      if (!standing || !solid.topIsAbsolute || !standableTop(solid)) return false;
      const top = solidTopAt(solid, px, pz);
      return top <= onTop + ONE_WALK && top >= onTop - Math.max(ONE_WALK, stepsDown);
    };
    for (const circle of circles) {
      const cx = circle.x + sectionShiftX(circle, sectionY);
      const cz = circle.z + sectionShiftZ(circle, sectionY);
      const r = circle.radius + radius;
      if (Math.hypot(px - cx, pz - cz) - r < reach && holds(circle)) {
        setPoint(solidCore(), cx, cz, r);
        n += 1;
      }
      if (fromAbove && Math.hypot(px - cx, pz - cz) - r < reach && pathHolds(circle)) {
        setPoint(pathCore(), circle.x + sectionShiftX(circle, pathFeetY), circle.z + sectionShiftZ(circle, pathFeetY), r);
        m += 1;
      }
      if (topHere(circle)) {
        const half = Number.isNaN(circle.topHalf) ? circle.radius : Math.min(circle.radius, circle.topHalf);
        setPoint(keepInCore(circle), circle.x + sectionShiftX(circle, onTop), circle.z + sectionShiftZ(circle, onTop), Math.max(half - KEEP_IN_INSET, 0));
        k += 1;
      }
    }
    for (const wall of walls) {
      const sx = sectionShiftX(wall, sectionY);
      const sz = sectionShiftZ(wall, sectionY);
      const r = wall.halfThickness + radius;
      const core = solidCore();
      setSegment(core, wall.x1 + sx, wall.z1 + sz, wall.x2 + sx, wall.z2 + sz, r);
      if (coreDistance(core, px, pz) - r < reach && holds(wall)) n += 1;
      if (fromAbove && pathHolds(wall)) {
        const path = pathCore();
        const qx = sectionShiftX(wall, pathFeetY);
        const qz = sectionShiftZ(wall, pathFeetY);
        setSegment(path, wall.x1 + qx, wall.z1 + qz, wall.x2 + qx, wall.z2 + qz, r);
        if (coreDistance(path, px, pz) - r < reach) m += 1;
      }
      if (topHere(wall)) {
        const tx = sectionShiftX(wall, onTop) + wall.topShiftX;
        const tz = sectionShiftZ(wall, onTop) + wall.topShiftZ;
        const half = Number.isNaN(wall.topHalf) ? wall.halfThickness : Math.min(wall.halfThickness, wall.topHalf);
        setSegment(keepInCore(wall), wall.x1 + tx, wall.z1 + tz, wall.x2 + tx, wall.z2 + tz, Math.max(half - KEEP_IN_INSET, 0));
        k += 1;
      }
    }
    for (const box of boxes) {
      const sx = sectionShiftX(box, sectionY);
      const sz = sectionShiftZ(box, sectionY);
      const r = box.rounding + radius;
      const core = solidCore();
      setRect(core, box.cx + sx, box.cz + sz, box.halfX, box.halfZ, box.cos, box.sin, r);
      if (coreDistance(core, px, pz) - r < reach && holds(box)) n += 1;
      if (fromAbove && pathHolds(box)) {
        const path = pathCore();
        setRect(path, box.cx + sectionShiftX(box, pathFeetY), box.cz + sectionShiftZ(box, pathFeetY), box.halfX, box.halfZ, box.cos, box.sin, r);
        if (coreDistance(path, px, pz) - r < reach) m += 1;
      }
      if (topHere(box)) {
        const inset = Math.max(KEEP_IN_INSET - box.rounding, 0);
        setRect(
          keepInCore(box),
          box.cx + sectionShiftX(box, onTop),
          box.cz + sectionShiftZ(box, onTop),
          Math.max(box.halfX - inset, 0),
          Math.max(box.halfZ - inset, 0),
          box.cos,
          box.sin,
          Math.max(box.rounding - KEEP_IN_INSET, 0),
        );
        k += 1;
      }
    }
    if (standing && k === 0) return Infinity;
    const squeeze = this.squeeze;
    squeeze.solidCount = n;
    squeeze.keepInCount = k;
    squeeze.pathCount = fromAbove ? m : -1;
    // The park edge, where it pushes: the half-plane its gradient says is in
    // (`resolveAmong`'s own reading of it).
    const edgeGap = this.boundaryShortfall(px, pz, radius);
    squeeze.edgeNeed = Number.NaN;
    if (edgeGap !== null) {
      const e = 0.25;
      const gx = this.bounds.distanceToEdge(px + e, pz) - this.bounds.distanceToEdge(px - e, pz);
      const gz = this.bounds.distanceToEdge(px, pz + e) - this.bounds.distanceToEdge(px, pz - e);
      const length = Math.hypot(gx, gz);
      if (length > 1e-9) {
        squeeze.edgeX = gx / length;
        squeeze.edgeZ = gz / length;
        squeeze.edgeNeed = radius - edgeGap;
      }
    }
    const edged = !Number.isNaN(squeeze.edgeNeed);
    squeeze.accept = (x, z) =>
      (edged || this.clearOfBoundary(x, z, radius)) &&
      (!standing || !Number.isNaN(this.standTopOnKeepIn(x, z, k))) &&
      (accept ? accept(x, z) : true);
    const found = nearestClearPoint(px, pz, reach, squeeze, out);
    squeeze.accept = undefined;
    this.standTop = standing && Number.isFinite(found) ? this.standTopOnKeepIn(out.x, out.z, k) : Number.NaN;
    return found;
  }

  /** Where {@link resolveMovement}'s way out of a squeeze leads, and where the piece it is asked for began, reused call to call. */
  private readonly squeezeTarget = { x: 0, z: 0 };
  private readonly squeezeFrom = new Vector3();
  /** Where {@link squeezeAway} asks the floor under her, in the air. */
  private readonly squeezeFloorProbe = new Vector3();
  /** The stepped tops she stands on ({@link floorsUnder}), one list per asker so none overwrites another's mid-question. */
  private readonly stairFloorsDepth: AnyCollider[] = [];
  private readonly stairFloorsClear: AnyCollider[] = [];
  private readonly stairFloorsResolve: AnyCollider[] = [];

  /**
   * Along the way out to {@link squeezeTarget}, `away` metres off: all of it
   * for ordinary contact, the escort's pace for more ({@link SHALLOW_OVERLAP},
   * {@link MAX_DEPENETRATION_SPEED}) — the pace `resolve` gets her out of a
   * deep overlap at, so a way out is no faster or slower than a push.
   */
  private squeezeOut(position: Vector3, away: number, dt: number): void {
    if (!(away > 0)) return;
    const allowed = away <= SHALLOW_OVERLAP ? away : Math.min(away, MAX_DEPENETRATION_SPEED * dt);
    const t = allowed / away;
    position.x += (this.squeezeTarget.x - position.x) * t;
    position.z += (this.squeezeTarget.z - position.z) * t;
  }

  /**
   * **The top `(x, z)` is a stand on, of {@link nearestClear}'s first `count`
   * keep-ins** — inside it, and its top the highest there, by
   * {@link highestTopAt}'s own rule; `NaN` where it is none. Each top is read *here*, never carried
   * from where she was: a garden top holds one radius from the planet's
   * centre, so its height moves with the ground's curve (0.06 m in half a
   * metre, 25 m out on a 220 m sphere), and a height asked of her centre
   * matched no top anywhere else — every stand in the garden failed, and she
   * came down into a ring of bushes on seed 5 that she fits nowhere in.
   */
  private standTopOnKeepIn(x: number, z: number, count: number): number {
    let best = Number.NaN;
    for (let i = 0; i < count; i += 1) {
      const core = this.squeezeKeepIns[i] as Core;
      if (coreDistance(core, x, z) > core.reach + CLEAR_EPSILON) continue;
      const top = solidTopAt(this.squeezeKeepInSolids[i] as Readonly<SolidHeights>, x, z);
      if (!Number.isFinite(top) || !(Number.isNaN(best) || top > best)) continue;
      if (Math.abs(this.highestTopAt(x, z, top + TOP_MATCH) - top) <= TOP_MATCH) best = top;
    }
    return best;
  }

  /**
   * The top the last {@link nearestClear} asked with `onTop` stood her on,
   * read where it stood her (`NaN` if it found no stand) — the height to put
   * her feet at, which on a garden top is not quite the height asked.
   */
  standTop = Number.NaN;

  /** {@link nearestClear}'s solids, keep-ins and question, reused call to call. */
  private readonly squeezeSolids: Core[] = [];
  private readonly squeezeKeepIns: Core[] = [];
  /** What a way out from above must go through nothing of ({@link nearestClear}'s `pathFeetY`), and the height it asks at. */
  private readonly squeezePaths: Core[] = [];
  private readonly squeezePathProbe = new Vector3();
  /** The solid each of {@link squeezeKeepIns} is the top of, index for index. */
  private readonly squeezeKeepInSolids: Readonly<SolidHeights>[] = [];
  private readonly squeeze: Squeeze = {
    solids: this.squeezeSolids,
    solidCount: 0,
    keepIns: this.squeezeKeepIns,
    keepInCount: 0,
    edgeX: 0,
    edgeZ: 0,
    edgeNeed: Number.NaN,
    accept: undefined,
    paths: this.squeezePaths,
    pathCount: -1,
  };

  /** Scratch {@link gatherNear} fills: reused by every call, never handed out past the query that filled it. */
  private readonly nearCircles: CircleCollider[] = [];
  private readonly nearWalls: WallCollider[] = [];
  private readonly nearBoxes: BoxCollider[] = [];

  /**
   * **What the scratch lists hold now**: the grid they were gathered from and
   * the cells they cover. What a gather holds is fixed by those two alone —
   * every collider filed in those cells, the wide bucket (the movers, read
   * wherever they are) and the grid's order — so a gather over the same cells
   * of the same grid is the lists as they stand. The way out asks one column
   * stage by stage all the way down (`clearAllTheWayDown`), every stage the
   * same cells: by a bridge's stone with the train stopped beside it one
   * frame gathered 640 times, 170 colliders sorted each time, and a census
   * frame there took 26 ms of its 8.3 (seed 7).
   */
  private gatheredGrid: SolidGrid | null = null;
  private gatheredI0 = 0;
  private gatheredI1 = -1;
  private gatheredJ0 = 0;
  private gatheredJ1 = -1;

  /**
   * **Every collider whose bound reaches into the square `reach` either side
   * of `(x, z)`, each once, in the order the full lists hold them** — into
   * {@link nearCircles}, {@link nearWalls} and {@link nearBoxes}. Anything
   * whose bound misses that square cannot touch a body of radius `reach`
   * there, so a query that visits these, in this order, does exactly what a
   * scan of every collider would — over a handful instead of the park's
   * thousands. PR #722's review: her movement cost a quarter more than
   * `main`'s a frame, almost all of it `resolve` and the pinch guard
   * scanning every collider for each sub-step. False, and nothing gathered,
   * when the square spans more than {@link GATHER_MAX_CELLS} cells.
   */
  private gatherNear(x: number, z: number, reach: number): boolean {
    // A world of a few colliders (a measure's test wall) is quicker to scan whole.
    if (this.circles.length + this.walls.length + this.boxes.length <= GATHER_MIN_SOLIDS) return false;
    const i0 = Math.floor((x - reach) / SOLID_GRID);
    const i1 = Math.floor((x + reach) / SOLID_GRID);
    const j0 = Math.floor((z - reach) / SOLID_GRID);
    const j1 = Math.floor((z + reach) / SOLID_GRID);
    if (!((i1 - i0 + 1) * (j1 - j0 + 1) <= GATHER_MAX_CELLS)) return false;
    const grid = this.solidGrid();
    if (grid === this.gatheredGrid && i0 === this.gatheredI0 && i1 === this.gatheredI1 && j0 === this.gatheredJ0 && j1 === this.gatheredJ1) return true;
    gatherStamp += 1;
    this.nearCircles.length = 0;
    this.nearWalls.length = 0;
    this.nearBoxes.length = 0;
    for (let i = i0; i <= i1; i += 1) {
      for (let j = j0; j <= j1; j += 1) {
        const cell = grid.cells.get(gridKey(i, j));
        if (cell) this.takeBucket(cell);
      }
    }
    this.takeBucket(grid.wide);
    const order = grid.order;
    const byOrder = (a: SolidHeights, b: SolidHeights): number => (order.get(a) as number) - (order.get(b) as number);
    if (this.nearCircles.length > 1) this.nearCircles.sort(byOrder);
    if (this.nearWalls.length > 1) this.nearWalls.sort(byOrder);
    if (this.nearBoxes.length > 1) this.nearBoxes.sort(byOrder);
    this.gatheredGrid = grid;
    this.gatheredI0 = i0;
    this.gatheredI1 = i1;
    this.gatheredJ0 = j0;
    this.gatheredJ1 = j1;
    return true;
  }

  /** One bucket's colliders into the gather, each once ({@link SolidHeights.visit}). */
  private takeBucket(bucket: SolidBucket): void {
    for (const circle of bucket.circles) {
      if (circle.visit === gatherStamp) continue;
      circle.visit = gatherStamp;
      this.nearCircles.push(circle);
    }
    for (const wall of bucket.walls) {
      if (wall.visit === gatherStamp) continue;
      wall.visit = gatherStamp;
      this.nearWalls.push(wall);
    }
    for (const box of bucket.boxes) {
      if (box.visit === gatherStamp) continue;
      box.visit = gatherStamp;
      this.nearBoxes.push(box);
    }
  }

  resolve(
    position: Vector3,
    radius: number,
    clearance = 0,
    dt = Infinity,
    stepCeiling?: StepCeiling,
    moverHeight = 0,
    feetY = position.y,
    sectionY = feetY,
    onFoot = true,
  ): { clearedWall: boolean; escorting: boolean; corrected: boolean } {
    // Asked once, where she is as this call begins, and carried with her
    // wherever a push moves her (`resolveAmong`'s `stepAt`).
    const stepHere = stepCeiling ? stepCeiling(position.x, position.z) : -Infinity;
    // Over the colliders that can reach her while she stays within
    // `RESOLVE_REACH` of here, in the full lists' order (`gatherNear`) — and,
    // should a push carry her further, again from where she was over every
    // collider, so the answer is always the full scan's.
    const originX = position.x;
    const originZ = position.z;
    if (this.gatherNear(originX, originZ, radius + RESOLVE_REACH)) {
      const near = this.resolveAmong(this.nearCircles, this.nearWalls, this.nearBoxes, position, radius, clearance, dt, stepHere, moverHeight, feetY, true, sectionY, onFoot);
      if (near) return near;
      position.x = originX;
      position.z = originZ;
    }
    return this.resolveAmong(this.circles, this.walls, this.boxes, position, radius, clearance, dt, stepHere, moverHeight, feetY, false, sectionY, onFoot) as {
      clearedWall: boolean;
      escorting: boolean;
      corrected: boolean;
    };
  }

  /**
   * {@link resolve} over the colliders given, in their order. With `guarded`,
   * `null` the moment a push carries her more than {@link RESOLVE_REACH} from
   * where she began (`position` is then wherever that push left her).
   */
  private resolveAmong(
    circles: readonly CircleCollider[],
    walls: readonly WallCollider[],
    boxes: readonly BoxCollider[],
    position: Vector3,
    radius: number,
    clearance: number,
    dt: number,
    stepHere: number,
    moverHeight: number,
    feetY: number,
    guarded: boolean,
    sectionY: number,
    onFoot: boolean,
  ): { clearedWall: boolean; escorting: boolean; corrected: boolean } | null {
    const originX = position.x;
    const originZ = position.z;
    // **The step's reach, in the column she is in now** (#842). `stepHere` was
    // asked where this call began, and a push moves her. On a flat park the
    // reach is the same `y` a push away. On the sphere it is a distance from
    // the planet's centre, and a push of `s` towards the middle stands that
    // radius `s · tan θ` higher in `y` (`carryReference`). A top is a radius
    // too, so comparing the two `y`s across columns is wrong by the planet's
    // fall between them. Seed 14's wooden wall at (-55.1, -8.9), 0.587 m over
    // where she meets it: at 30 fps, sprinting, the reach was asked where her
    // stride took her, and the L's taller arm then pushed her 0.22 m back
    // towards the middle. Read there, the reach's `y` stood 2 mm under the top,
    // which went solid with her inside it. She was pushed out along the face
    // to where it stands 0.5905 m, and hopped (check:solids clause 9). Carried
    // there, the same reach clears that top by 0.034 m
    // (test/collision/stepReachCarried.test.ts). Unmoved, or with no reach at
    // all, it is `stepHere` itself.
    const stepAt = (): number =>
      stepHere === -Infinity || (position.x === originX && position.z === originZ) ? stepHere : carryReference(originX, originZ, stepHere, position.x, position.z);
    let strayed = false;
    let clearedAny = false;
    let escorting = false;
    let corrected = false;
    // Shared across every collider and both passes below, so a mover pinned
    // between two deep overlaps at once still escorts at a combined
    // MAX_DEPENETRATION_SPEED overall, rather than that much again per
    // collider that happens to touch them.
    let depenetrationBudget = MAX_DEPENETRATION_SPEED * dt;
    // The stepped top she stands on, if a solid's: its next step is no wall
    // ({@link stairStep}) — to a mover on her feet. In the air she stands on
    // nothing, and a step-high top is a wall, as it always is to her there.
    const stairs = this.stairFloorsResolve;
    if (onFoot) floorsUnder(stairs, position.x, position.z, feetY, sectionY, circles, walls, boxes);
    else stairs.length = 0;

    const applyCorrection = (correctionX: number, correctionZ: number): void => {
      const magnitude = Math.hypot(correctionX, correctionZ);
      if (magnitude < 1e-9) return;
      corrected = true;
      if (magnitude <= SHALLOW_OVERLAP) {
        // Ordinary contact — walked straight into a wall, tree or rim.
        // Correct it fully and instantly: this is what keeps blocking crisp.
        position.x += correctionX;
        position.z += correctionZ;
      } else {
        escorting = true;
        const allowed = Math.min(magnitude, depenetrationBudget);
        depenetrationBudget -= allowed;
        const scale = allowed / magnitude;
        position.x += correctionX * scale;
        position.z += correctionZ * scale;
      }
      if (guarded) {
        const dx = position.x - originX;
        const dz = position.z - originZ;
        if (dx * dx + dz * dz > RESOLVE_REACH * RESOLVE_REACH) strayed = true;
      }
    };

    for (let pass = 0; pass < 2; pass += 1) {
      let moved = false;

      for (const circle of circles) {
        // Its section at her feet ({@link SolidHeights.shearX}): her footprint as registered for a plumb solid.
        const dx = sectionX(circle, position.x, sectionY) - circle.x;
        const dz = sectionZ(circle, position.z, sectionY) - circle.z;
        const minimum = circle.radius + radius;
        const distanceSquared = dx * dx + dz * dz;
        if (distanceSquared >= minimum * minimum) continue; // not overlapping at all
        const contact = contactWith(circle, position, clearance, stepAt(), moverHeight, feetY);
        if (contact === 'absent' || contact === 'stepped') continue;
        if (contact === 'solid' && stairStep(stairs, circle, position.x, position.z, feetY, sectionY)) continue;
        if (contact === 'cleared') {
          clearedAny = true; // over its footprint, but jumped clear above it
          continue;
        }
        const distance = Math.sqrt(distanceSquared);
        if (distance < 1e-5) {
          // Exactly on the centre: shove in an arbitrary but stable direction.
          applyCorrection(minimum, 0);
          moved = true;
          if (strayed) return null;
          continue;
        }
        const push = (minimum - distance) / distance;
        applyCorrection(dx * push, dz * push);
        moved = true;
        if (strayed) return null;
      }

      for (const wall of walls) {
        const px = sectionX(wall, position.x, sectionY);
        const pz = sectionZ(wall, position.z, sectionY);
        const ax = wall.x2 - wall.x1;
        const az = wall.z2 - wall.z1;
        const lengthSquared = ax * ax + az * az;
        // A zero-length wall is a disc: its nearest point is its one end (see WallCollider).
        const degenerate = lengthSquared < 1e-8;
        let t = degenerate ? 0 : ((px - wall.x1) * ax + (pz - wall.z1) * az) / lengthSquared;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const closestX = wall.x1 + ax * t;
        const closestZ = wall.z1 + az * t;
        const dx = px - closestX;
        const dz = pz - closestZ;
        const minimum = wall.halfThickness + radius;
        const distanceSquared = dx * dx + dz * dz;
        if (distanceSquared >= minimum * minimum) continue; // not overlapping at all
        const contact = contactWith(wall, position, clearance, stepAt(), moverHeight, feetY);
        if (contact === 'absent' || contact === 'stepped') continue;
        if (contact === 'solid' && stairStep(stairs, wall, position.x, position.z, feetY, sectionY)) continue;
        if (contact === 'cleared') {
          clearedAny = true; // over its footprint, but jumped clear above it
          continue;
        }
        const distance = Math.sqrt(distanceSquared);
        if (distance < 1e-5) {
          if (degenerate) {
            // Exactly on a disc's centre: the circles' arbitrary but stable direction.
            applyCorrection(minimum, 0);
          } else {
            const invLength = 1 / Math.sqrt(lengthSquared);
            applyCorrection(-az * invLength * minimum, ax * invLength * minimum);
          }
          moved = true;
          if (strayed) return null;
          continue;
        }
        const push = (minimum - distance) / distance;
        applyCorrection(dx * push, dz * push);
        moved = true;
        if (strayed) return null;
      }

      // Filled boxes: out through the nearest face from anywhere inside, away
      // from the nearest core point from outside. One shape, no hollow middle
      // for opposite pushes to cancel in — see {@link BoxCollider}.
      for (const box of boxes) {
        const reading = readBox(box, sectionX(box, position.x, sectionY), sectionZ(box, position.z, sectionY));
        const depth = box.rounding + radius - reading.distance + reading.inside;
        if (depth <= 0) continue; // not overlapping at all
        const contact = contactWith(box, position, clearance, stepAt(), moverHeight, feetY);
        if (contact === 'absent' || contact === 'stepped') continue;
        if (contact === 'solid' && stairStep(stairs, box, position.x, position.z, feetY, sectionY)) continue;
        if (contact === 'cleared') {
          clearedAny = true; // over its footprint, but jumped clear above it
          continue;
        }
        applyCorrection(reading.outX * depth, reading.outZ * depth);
        moved = true;
        if (strayed) return null;
      }

      // Soft boundary — you can never walk out of the park, nor off the edge of
      // the building's own space. Only for movers actually near it, though:
      // see {@link BOUNDARY_LEASH_REACH} for why somebody in another space
      // entirely is not "outside the park".
      //
      // Pushed along the boundary's own gradient rather than straight at a
      // centre, because the park's edge is no longer a circle and "towards the
      // middle" is not the way out of it. The gradient of a signed distance
      // field points at the nearest edge, so stepping *up* it by the shortfall
      // lands exactly on the clearance line, whatever shape that line is. The
      // four extra queries only happen when the walker is actually within her
      // own radius of the edge, which is rare — everywhere else this is the one
      // `distanceToEdge` call it always was.
      const edgeGap = this.boundaryShortfall(position.x, position.z, radius);
      if (edgeGap !== null) {
        const e = 0.25;
        const gradientX =
          this.bounds.distanceToEdge(position.x + e, position.z) -
          this.bounds.distanceToEdge(position.x - e, position.z);
        const gradientZ =
          this.bounds.distanceToEdge(position.x, position.z + e) -
          this.bounds.distanceToEdge(position.x, position.z - e);
        const length = Math.hypot(gradientX, gradientZ);
        if (length > 1e-9) {
          const step = radius - edgeGap;
          applyCorrection((gradientX / length) * step, (gradientZ / length) * step);
          moved = true;
          if (strayed) return null;
        }
      }

      if (!moved) break;
    }

    return { clearedWall: clearedAny, escorting, corrected };
  }

  /**
   * A read-only probe for the auto-hop feature (design feedback #30e — hop
   * over a low wall with no button press, especially useful for tap-to-move).
   *
   * Answers "if `position` (at `radius`) sits inside an `autoHoppable`
   * collider right now, would a jump reaching `apexClearance` above the
   * ground clear it?" — the same question `resolve`'s own `clearance`
   * parameter answers for a jump already in flight, with the same
   * {@link JUMP_CLEARANCE_GRACE}, so "would clear" means the same thing in
   * both places and a wall the manual jump clears is exactly a wall this
   * clears too.
   *
   * Deliberately separate from `resolve()`, never mutates `position`, and
   * never even looks at the soft park boundary — there is nothing to jump
   * over there. `Player` calls this with a point a little ahead of its own
   * feet, in the direction it is actually trying to go, so the hop can fire a
   * moment before contact rather than after stopping dead against the wall.
   */
  wouldAutoHopClear(
    position: Vector3,
    radius: number,
    apexClearance: number,
    feet?: Readonly<{ x: number; y: number; z: number }>,
    feetAt?: (x: number, z: number) => number,
  ): boolean {
    const gathered = this.gatherNear(position.x, position.z, radius);
    // Each solid where her drawn body meets it: its section at her feet
    // ({@link SolidHeights.shearX}) — the lookahead's own height without them.
    const sy = feet ? feet.y : position.y;
    for (const circle of gathered ? this.nearCircles : this.circles) {
      if (!circle.autoHoppable) continue;
      const dx = sectionX(circle, position.x, sy) - circle.x;
      const dz = sectionZ(circle, position.z, sy) - circle.z;
      const minimum = circle.radius + radius;
      if (
        dx * dx + dz * dz < minimum * minimum &&
        this.hopsOver(circle, position, radius, apexClearance, feet, feetAt, (x, z) => circle.radius - Math.hypot(sectionX(circle, x, sy) - circle.x, sectionZ(circle, z, sy) - circle.z))
      ) {
        return true;
      }
    }

    for (const wall of gathered ? this.nearWalls : this.walls) {
      if (!wall.autoHoppable) continue;
      const px = sectionX(wall, position.x, sy);
      const pz = sectionZ(wall, position.z, sy);
      const ax = wall.x2 - wall.x1;
      const az = wall.z2 - wall.z1;
      const lengthSquared = ax * ax + az * az;
      // A zero-length wall is a disc: its nearest point is its one end (see WallCollider).
      let t = lengthSquared < 1e-8 ? 0 : ((px - wall.x1) * ax + (pz - wall.z1) * az) / lengthSquared;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = px - (wall.x1 + ax * t);
      const dz = pz - (wall.z1 + az * t);
      const minimum = wall.halfThickness + radius;
      if (dx * dx + dz * dz < minimum * minimum && this.hopsOver(wall, position, radius, apexClearance, feet, feetAt, (x, z) => wallFootprintDepth(wall, sectionX(wall, x, sy), sectionZ(wall, z, sy)))) return true;
    }

    for (const box of gathered ? this.nearBoxes : this.boxes) {
      if (!box.autoHoppable) continue;
      if (
        boxDepth(box, sectionX(box, position.x, sy), sectionZ(box, position.z, sy), radius) > 0 &&
        this.hopsOver(box, position, radius, apexClearance, feet, feetAt, (x, z) => boxDepth(box, sectionX(box, x, sy), sectionZ(box, z, sy), 0))
      ) {
        return true;
      }
    }

    return false;
  }

  /**
   * **Would a hop from her feet clear `solid`, met at `position`?** — judged
   * from where she stands (PR #722's QA): how tall it stands *over her feet*
   * where she meets it, not over its own ground. A top within a step of her
   * feet is a step she walks up, never a hop — and the top of the very wall
   * she stands on, met by her own lookahead, is no height at all: with the
   * wall's own height in its place, her first step along a wall's top fired a
   * full jump that threw her 4–6 m off its end. Without her feet (a probe
   * that has none to give), its own height, as before.
   */
  private hopsOver(
    solid: Readonly<SolidHeights>,
    position: Vector3,
    radius: number,
    apexClearance: number,
    feet: Readonly<{ x: number; y: number; z: number }> | undefined,
    feetAt: ((x: number, z: number) => number) | undefined,
    depthAt: (x: number, z: number) => number,
  ): boolean {
    if (!feet || !solid.topIsAbsolute) return autoHopClears(solid.hopHeight, apexClearance);
    const top = solidTopAt(solid, position.x, position.z);
    if (!Number.isFinite(top)) return autoHopClears(solid.hopHeight, apexClearance);
    // The top she is on, or one level with her: no height at all — asked of
    // her own feet first, so that a face judged from where she met it (below)
    // is never asked once she is up on it.
    if (riseBetween(feet.x, feet.y, feet.z, position.x, top, position.z) <= HOP_STEP_ABOVE) return false;
    // **Judged from where she will meet its face, not from wherever she is
    // when the lookahead first touches it** (QA on PR #722, round two). The
    // lookahead reaches a body's width and half a metre ahead of her; asked
    // from her feet there, a face on a slope was a hop or a step depending on
    // which frame first saw it — 15 of 49 step-high faces hopped on one sweep
    // and 12 on the next. Where her body first touches the face along the way
    // she is walking is the one place the question has an answer that does not
    // move with the frame clock, and it is where she stands to step up.
    //
    // Only where she walks there on the level she is on: across a drop (off
    // the end of the wall she walks along) she meets the face from wherever
    // she lands, and that is judged when she has landed.
    //
    // Met head on, at the one point both halves judge it from
    // (`FACE_TOP_INSIDE`): a body's radius back from where her line enters it,
    // its top just inside that — so a step she has started, carrying her into
    // the face on a slope, never turns into a hop half way in. Brushed in
    // passing, where her line never enters it, where her body first touches.
    let meet: { x: number; z: number } | null = null;
    let topX = position.x;
    let topZ = position.z;
    let at = top;
    if (feetAt) {
      const dx = position.x - feet.x;
      const dz = position.z - feet.z;
      const length = Math.hypot(dx, dz);
      const entry = length > 1e-9 ? entryAlong(feet.x, feet.z, dx / length, dz / length, length + radius, radius, depthAt) : Number.NaN;
      if (Number.isFinite(entry)) {
        const ux = dx / length;
        const uz = dz / length;
        meet = { x: feet.x + ux * (entry - radius), z: feet.z + uz * (entry - radius) };
        topX = feet.x + ux * (entry + FACE_TOP_INSIDE);
        topZ = feet.z + uz * (entry + FACE_TOP_INSIDE);
        const inside = solidTopAt(solid, topX, topZ);
        if (Number.isFinite(inside)) at = inside;
        else {
          topX = position.x;
          topZ = position.z;
        }
      } else meet = contactAlong(feet.x, feet.z, position.x, position.z, radius, depthAt);
    }
    let fromY = feet.y;
    if (meet && feetAt) {
      const there = feetAt(meet.x, meet.z);
      if (Math.abs(riseBetween(feet.x, feet.y, feet.z, meet.x, there, meet.z)) <= BUILDING_STEP_UP) fromY = there;
      else meet = null;
    }
    const fromX = meet ? meet.x : feet.x;
    const fromZ = meet ? meet.z : feet.z;
    if (!meet) {
      topX = position.x;
      topZ = position.z;
      at = top;
    }
    const over = riseBetween(fromX, fromY, fromZ, topX, at, topZ);
    // The top she is on, or one level with her: no height at all.
    if (over <= HOP_STEP_ABOVE) return false;
    // **A step only if it is a step she takes** — wide enough to stand on, with
    // room for her over it (the step-up's own rules, `walkingOntoStep`). Any
    // other top within a step is hopped: a face she can neither climb nor hop
    // is a face she stands pressed against for ever.
    // A step — wide enough to stand on, a hair under the step's reach, where
    // the step-up draws the same line (`STEP_MARGIN`) — is the step-up's,
    // never a hop; over that, within the hop's height, it is a hop.
    if (over <= BUILDING_STEP_UP - STEP_MARGIN && standableTop(solid)) return false;
    return autoHopClears(over, apexClearance);
  }



  /**
   * Boot-time check: **the sub-step budget must actually cover the longest
   * step anything can take.** Call it once, beside
   * {@link checkHoppableColliders}, after the world has finished registering
   * scenery.
   *
   * {@link resolveMovement} cuts a movement into pieces no longer than
   * {@link maxSafeStep}, but caps the count at {@link MAX_SUBSTEPS} so a
   * degenerate collider cannot hang the game. If that cap ever *binds*, the
   * pieces are silently too long again and the tunnel is back — quietly, and
   * only on stuttering frames, which is the hardest possible way to notice.
   * So: say it out loud at boot instead.
   *
   * Today the park's thinnest collider is a 0.18 m sign post, giving a 0.40 m
   * sub-step and three of them for the worst frame there is. It would take a
   * collider under 3 cm across before the cap came anywhere near binding.
   */
  checkSubstepBudget(moverRadius: number, longestStep: number): string[] {
    const limit = this.maxSafeStep(moverRadius);
    const needed = Math.ceil(longestStep / limit);
    if (needed <= MAX_SUBSTEPS) return [];
    const problem =
      `the thinnest collider is ${this.thinnestHalfWidth.toFixed(3)} m across, so a mover of ` +
      `radius ${moverRadius.toFixed(2)} m needs ${needed} sub-steps to cross ` +
      `${longestStep.toFixed(2)} m safely, but only ${MAX_SUBSTEPS} are taken — she could be ` +
      `carried straight through something on a stuttering frame`;
    console.error(`Land of Good Places: ${problem}`);
    return [problem];
  }

  /**
   * Boot-time check: **no registered collider may sit in the gap between "the
   * predicate calls this hoppable" and "the flight actually carries her over
   * it"**. Call it once, after the world has finished registering scenery.
   *
   * This is the point of the whole exercise. Fixing the park's 1.4 m wall fixes
   * one wall; this makes the *class* of bug impossible, and the codebase has
   * twice recorded (ARCHITECTURE-REVIEW.md, reviews 3 and 4) that it wants
   * invariants the code enforces over invariants a comment claims.
   *
   * It catches three distinct ways in:
   *
   * - **Too tall for its width.** {@link autoHopClears} is a flat ceiling, but
   *   the truth is a function of footprint — see {@link measuredHopCeiling}. A
   *   1.0 m wall 0.4 m thick passes the predicate and strands her.
   * - **Hoppable but endless.** An `autoHoppable` collider left at the default
   *   `Infinity` `topHeight` is a contradiction in terms; today none exists,
   *   but nothing stopped one.
   * - **A stale measurement.** Change `JUMP_SPEED` or `GRAVITY` and every
   *   number here silently becomes fiction. Compared against
   *   {@link MEASURED_HOP_APEX} so it cannot pass unnoticed.
   *
   * Offenders are reported by name and position, and then **demoted to
   * non-hoppable**, which is the one repair that cannot make things worse: a
   * wall that is merely solid is a wall the router goes round, and going round
   * is exactly what it did before hoppable walls were planned over. It does not
   * move anybody's level design — a wall in the gap may well be deliberate, and
   * the report is there to be read and decided on, not acted on automatically.
   *
   * Returns the human-readable complaints, so a caller (or a test) can assert
   * on them rather than scraping the console.
   */
  checkHoppableColliders(moverRadius: number, apexClearance: number): string[] {
    const problems: string[] = [];

    if (Math.abs(apexClearance - MEASURED_HOP_APEX) > HOP_APEX_TOLERANCE) {
      problems.push(
        `the jump apex is now ${apexClearance.toFixed(4)} m but MAX_AUTO_HOP_HEIGHT ` +
          `and measuredHopCeiling() were measured at ${MEASURED_HOP_APEX.toFixed(4)} m — ` +
          `re-run scripts/measure-hop-clearance.mts and update Collision.ts`,
      );
    }

    const inspect = (topHeight: number, halfWidth: number, what: string): boolean => {
      if (!autoHopClears(topHeight, apexClearance)) return false;
      if (!Number.isFinite(topHeight)) {
        problems.push(`${what} is autoHoppable but has no top at all (topHeight Infinity)`);
        return true;
      }
      const crossing = 2 * (halfWidth + moverRadius);
      const ceiling = measuredHopCeiling(crossing);
      if (topHeight <= ceiling) return false;
      problems.push(
        `${what} is ${topHeight.toFixed(2)} m tall and the predicate calls it hoppable, but a ` +
          `${crossing.toFixed(2)} m crossing is only flown reliably up to ${ceiling.toFixed(2)} m — ` +
          `she would be stranded against it`,
      );
      return true;
    };

    let demoted = 0;
    // **A hop is planned on the solid's own height above its ground** (its
    // `hopHeight`), never on its top: an absolute top is a height in the world,
    // which says nothing about how tall a wall is to a child standing beside it.
    // A hoppable solid with no hop height, or with a banded base the planner
    // cannot see, is demoted — the one repair that cannot make anything worse.
    const demote = (solid: SolidHeights, where: string, halfWidth: number): void => {
      if (!Number.isFinite(solid.hopHeight) && Number.isFinite(solid.topHeight) && solid.topIsAbsolute) {
        problems.push(`${where} is autoHoppable with an absolute top and no hop height, which is unsupported`);
      } else if (banded(solid)) {
        problems.push(`${where} is autoHoppable with a banded base, which is unsupported`);
      } else if (!inspect(solid.hopHeight, halfWidth, where)) {
        return;
      }
      solid.autoHoppable = false;
      demoted += 1;
    };
    for (const circle of this.circles) {
      if (!circle.autoHoppable) continue;
      demote(circle, `the hoppable circle at [${circle.x.toFixed(1)}, ${circle.z.toFixed(1)}]`, circle.radius);
    }
    for (const wall of this.walls) {
      if (!wall.autoHoppable) continue;
      demote(
        wall,
        `the hoppable wall [${wall.x1.toFixed(1)}, ${wall.z1.toFixed(1)}] → [${wall.x2.toFixed(1)}, ${wall.z2.toFixed(1)}]`,
        wall.halfThickness,
      );
    }
    for (const box of this.boxes) {
      if (!box.autoHoppable) continue;
      demote(box, `the hoppable box at [${box.cx.toFixed(1)}, ${box.cz.toFixed(1)}]`, Math.min(box.halfX, box.halfZ) + box.rounding);
    }

    // A demotion changes the map `NavGrid` bakes, so it has to invalidate the
    // cached lattice exactly as any other mutation would.
    if (demoted > 0) this.changedEverywhere();

    if (problems.length > 0) {
      console.error(
        `Land of Good Places: ${problems.length} collider problem(s) — these have been made ` +
          `solid so nobody gets stranded, but the level design wants a look:\n  ` +
          problems.join('\n  '),
      );
    }

    return problems;
  }
}

/**
 * **How far apart in height two bodies can stand and still be pushed apart**,
 * metres along the local up — about half a metre.
 *
 * The push-apart is two circles in plan, so before solids had tops to stand on
 * a child walking past a bench shoved the girl standing on it, and a guest on
 * the hotel landing shoved one walking under it, through the floor between
 * them. Within this gap they are close enough in height to bump (she is up a
 * kerb, or on a low bench beside you); past it one is above the other, and
 * nothing is pushed.
 */
export const SEPARATION_HEIGHT_GAP = 0.5;

/**
 * Are two bodies, feet at `a` and `b`, too far apart in height to push each
 * other — one above the other rather than side by side? Measured along the
 * local up (`riseBetween`: radial out in the park, plain `y` indoors), so two
 * children on the same hillside 1.3 m apart are side by side however the
 * planet leans under them.
 */
export function separatedByHeight(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): boolean {
  return Math.abs(riseBetween(ax, ay, az, bx, by, bz)) > SEPARATION_HEIGHT_GAP;
}

/**
 * The push-apart for two moving circles that must not overlap — the player
 * standing on a child, or a child standing on another child — as opposed to a
 * mover and a piece of static scenery (see {@link CollisionWorld.resolve} for
 * that). Deliberately outside `CollisionWorld`: neither side here is one of
 * its registered colliders, and there is nothing to register them as without
 * turning every child into a wall the others grind against (see
 * `NpcCharacter.separateFrom`, which already does exactly this for child↔child
 * and is the pattern this mirrors for player↔child).
 *
 * Splits the correction evenly and returns it rather than applying it, so the
 * caller decides how to move each side — `Player.nudge` for the player half,
 * a direct position write for an NPC, same as its own neighbours already get.
 * Returns `null` when the circles do not overlap at all.
 *
 * This never needs `SHALLOW_OVERLAP`'s instant/escorted split the way
 * `resolve` does: it is driven every frame while two circles overlap, so it
 * never has the chance to build up the kind of deep, spawned-inside overlap
 * that caused design feedback #17's fling in the first place. The caller
 * still caps how far it is willing to move something in one frame — see
 * `NpcSystem.separateFromPlayer`'s use of {@link MAX_DEPENETRATION_SPEED} —
 * as a second line of defence should two characters ever end up teleported
 * on top of each other.
 */
export function circleSeparation(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  minimum: number,
): { readonly dx: number; readonly dz: number } | null {
  const dx = bx - ax;
  const dz = bz - az;
  const distanceSquared = dx * dx + dz * dz;
  if (distanceSquared >= minimum * minimum || distanceSquared < 1e-8) return null;
  const distance = Math.sqrt(distanceSquared);
  const push = (minimum - distance) * 0.5;
  return { dx: (dx / distance) * push, dz: (dz / distance) * push };
}

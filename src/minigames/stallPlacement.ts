import { lazyArrayView, lazyView } from '../boot/lazyView';
import { registerPlanCache } from '../boot/planCaches';
import { CAMERA_FACING_YAW, DOORMAT_LEAD, PLAYER_RADIUS, WALKABLE_GAP } from '../core/constants';
import { ANCHORS_BY_ID } from '../world/anchors';
import { counterFacing, placedEntry } from '../world/parkLayout';
import { boothBoxFor, boothCorners } from './boothFootprint';
import {
  FERRIS_BASE_RECT,
  FERRIS_DECK_MOUTH_X,
  FERRIS_DECK_RECT,
  distanceToWheelRect,
  ferrisWheelYaw,
  wheelToWorld,
  worldToWheel,
  type WheelRect,
} from './ferrisWheel/wheelPlan';

/**
 * Where each stall stands, and where a child stands to be served.
 *
 * **Data only.** This is `stalls.ts` minus the games: no `three`, no textures,
 * no mini-game factories, nothing that needs a browser. That is the whole
 * reason it is a file of its own — two things want to know where the stalls are
 * without wanting to build one:
 *
 * - `entities/npc/poiGraph.ts` seeds a waypoint at every stand point, so a
 *   child can walk up to a booth. It is imported by `scripts/check-waypoints.mts`
 *   on plain Node, where importing `stalls.ts` would drag in five mini-games and
 *   all of three.js behind a headless check that only wants the stand points.
 * - Anything else that needs the *layout* rather than the content.
 *
 * ARCHITECTURE-DECISIONS **Decision 5** makes the park generated: the manifest
 * plus `PARK_SEED` decide where things go, and a solver places them. When that
 * lands, this table is one of the things it feeds — which is another reason the
 * coordinates want to be separable from the games standing on them.
 *
 * Placement rules (learned the hard way; `stalls.ts` has the long version):
 * clear of every anchor plot in `world/anchors.ts`, counter facing roughly down
 * +Z so the fixed isometric camera can read it, and a straight walkable line
 * from the paving to the stand point.
 */

export interface StallPlacement {
  /** Centre of the booth on the ground plane, [x, z]. */
  readonly position: readonly [number, number];
  /** Yaw in radians the counter faces. 0 looks down +Z. */
  readonly facing: number;
  /**
   * How far in front of the counter a child stands, when this booth wants
   * something other than {@link STALL_STAND_DISTANCE}. Omitted by every
   * mini-game booth; the face-paint stall is shallower and stands its
   * customer closer.
   */
  readonly standDistance?: number;
}

/** How far in front of the centre a child stands to be served. */
// 3.1, not 2.5: the doormat must stay walkable after the nav lattice
// inflates the booth's walls by the walker radius. At 2.5 the stand point
// sat two centimetres inside the inflated wall - reachable on the old park
// by luck, pocketed on the generated one by the same luck running out.
export const STALL_STAND_DISTANCE = 3.1;

/**
 * Keyed by stall id so `stalls.ts` can spread one in by name and the two
 * cannot drift apart.
 */
/**
 * A stall's spot, from the layout solver. Facing stays near +0.25 rad — the
 * one absolute direction the fixed isometric camera can read a counter from
 * (GAME_DESIGN.md #16) — with the solver's own small per-stall variation.
 */
function placedStall(layoutId: string): StallPlacement {
  const p = placedEntry(layoutId);
  return { position: [p.x, p.z], facing: counterFacing(p.signYaw) };
}

/**
 * The ferris kiosk is the one placement with a *relation*, not a free spot: it
 * belongs **right beside the wheel's boarding deck**. Jim, 16 Dec 2026: *"the
 * entrance booth for the space ferris wheel should be right up next to it, not
 * a few meters away"* — it used to stand five metres to the side of the plot's
 * doormat, about nine from the deck, which is {@link besideTheDoormat} and is
 * now only the fallback.
 *
 * Searched, not computed, because the counter is always turned to the camera
 * and the wheel is turned to its own entrance, so how the booth sits against
 * the deck differs on every park. Rings round the deck's **mouth** — the open
 * end she gets on at, `FERRIS_DECK_MOUTH_X` in the wheel's own frame — nearest
 * first, on the side of the wheel's approach the kiosk always stood on (the
 * ride's exit is searched for on the other side, `procgen/world/ferrisExit.ts`,
 * so getting off never lands her in the queue). The first spot that passes
 * {@link kioskFitsBesideTheWheel} is the kiosk's.
 */
function ferrisKiosk(): StallPlacement {
  const wheel = ANCHORS_BY_ID.ferrisWheel;
  const facing = wheel.signYaw;
  const fallback = besideTheDoormat(wheel.entrance, facing);
  const yaw = ferrisWheelYaw(wheel.position, wheel.entrance);
  const side = Math.sign(worldToWheel(wheel.position, yaw, fallback.position[0], fallback.position[1])[1]) || -1;
  for (let ring = 0; ring * KIOSK_RING_STEP <= KIOSK_REACH + 1e-9; ring += 1) {
    const radius = ring * KIOSK_RING_STEP;
    for (let b = 0; b <= KIOSK_BEARINGS; b += 1) {
      // From straight out of the mouth, round the kiosk's side, to beside the deck.
      const angle = (b / KIOSK_BEARINGS) * Math.PI;
      const [x, z] = wheelToWorld(
        wheel.position,
        yaw,
        FERRIS_DECK_MOUTH_X - Math.cos(angle) * radius,
        side * Math.sin(angle) * radius,
      );
      if (kioskFitsBesideTheWheel(wheel.position, wheel.entrance, yaw, x, z, facing)) return { position: [x, z], facing };
      if (radius === 0) break;
    }
  }
  return fallback;
}

/** How finely, how far, and round how many bearings of a half-turn the kiosk is searched for. */
const KIOSK_RING_STEP = 0.1;
const KIOSK_REACH = 12;
const KIOSK_BEARINGS = 72;
/** How finely a walk to the kiosk's counter is marched. */
const KIOSK_WALK_STEP = 0.1;

/**
 * The kiosk's old relation, and its fallback: five metres to the side of the
 * wheel's doormat, perpendicular to the line to the park's middle. Beside, not
 * on — the kiosk's four walls once stood exactly on the anchor's entrance,
 * which walled the stand point in and made the ride unreachable (`check:park`
 * found it on the hand-authored park too; it was the recorded
 * `route.unreachable`).
 */
function besideTheDoormat(entrance: readonly [number, number], facing: number): StallPlacement {
  const [ex, ez] = entrance;
  const length = Math.hypot(ex, ez) || 1;
  const sideX = ez / length;
  const sideZ = -ex / length;
  return { position: [ex + sideX * 5, ez + sideZ * 5], facing };
}

/**
 * **Does the kiosk fit at (x, z), right beside the wheel?** Asked in the
 * wheel's own frame (`wheelPlan.ts`, the plan the wheel is built from):
 *
 * - its body is a child's walkable gap ({@link WALKABLE_GAP}) clear of the
 *   deck and of everything the wheel stands on — no slot to wedge into, and no
 *   awning under a knee brace or a passing car;
 * - it keeps out of the **lane** from the doormat to the deck's mouth, so the
 *   way up to the deck stays open;
 * - its counter can be stood at, and the path's head-on lead out in front of
 *   the counter ({@link DOORMAT_LEAD}, the stretch `paths.ts` arrives along)
 *   stays off the wheel, so the paving that serves it never runs under the
 *   deck or a foot;
 * - and that lead can be walked to straight from somewhere along the lane —
 *   the way she actually comes, up the approach from the doormat.
 */
function kioskFitsBesideTheWheel(
  centre: readonly [number, number],
  entrance: readonly [number, number],
  yaw: number,
  x: number,
  z: number,
  facing: number,
): boolean {
  const box = boothBoxFor('spaceFerrisWheel');
  const c = boothCorners(x, z, facing, box);
  const body = [c.frontLeft, c.frontRight, c.backRight, c.backLeft].map(([cx, cz]) => worldToWheel(centre, yaw, cx, cz));
  const wall = box.wallHalfThickness;
  if (quadToRectGap(body, FERRIS_DECK_RECT) - wall < WALKABLE_GAP) return false;
  if (quadToRectGap(body, FERRIS_BASE_RECT) - wall < WALKABLE_GAP) return false;
  const entranceX = worldToWheel(centre, yaw, entrance[0], entrance[1])[0];
  const lane: WheelRect = {
    x0: Math.min(entranceX, FERRIS_DECK_MOUTH_X),
    x1: FERRIS_DECK_MOUTH_X,
    z0: FERRIS_DECK_RECT.z0,
    z1: FERRIS_DECK_RECT.z1,
  };
  if (quadToRectGap(body, lane) - wall <= 0) return false;

  const clearance = (lx: number, lz: number): number =>
    Math.min(
      distanceToQuad(lx, lz, body) - wall,
      distanceToWheelRect(lx, lz, FERRIS_DECK_RECT),
      distanceToWheelRect(lx, lz, FERRIS_BASE_RECT),
    );
  const walkable = (ax: number, az: number, bx: number, bz: number): boolean => {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / KIOSK_WALK_STEP));
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      if (clearance(ax + (bx - ax) * t, az + (bz - az) * t) < PLAYER_RADIUS) return false;
    }
    return true;
  };
  const [standX, standZ] = worldToWheel(
    centre,
    yaw,
    x + Math.sin(facing) * STALL_STAND_DISTANCE,
    z + Math.cos(facing) * STALL_STAND_DISTANCE,
  );
  const [leadX, leadZ] = worldToWheel(
    centre,
    yaw,
    x + Math.sin(facing) * (STALL_STAND_DISTANCE + DOORMAT_LEAD),
    z + Math.cos(facing) * (STALL_STAND_DISTANCE + DOORMAT_LEAD),
  );
  if (clearance(standX, standZ) < PLAYER_RADIUS) return false;
  if (!walkable(standX, standZ, leadX, leadZ)) return false;
  for (let along = lane.x0; along <= lane.x1 - PLAYER_RADIUS; along += 0.25) {
    if (walkable(along, 0, leadX, leadZ)) return true;
  }
  return false;
}

/**
 * Plan gap between a convex quad and a rectangle, both in the wheel's frame —
 * zero where they overlap. Disjoint convex shapes are closest vertex-to-edge,
 * one way or the other; overlapping ones have a vertex inside the other or two
 * edges crossing.
 */
function quadToRectGap(quad: readonly (readonly [number, number])[], rect: WheelRect): number {
  const corners: readonly (readonly [number, number])[] = [
    [rect.x0, rect.z0],
    [rect.x1, rect.z0],
    [rect.x1, rect.z1],
    [rect.x0, rect.z1],
  ];
  let best = Infinity;
  for (const [qx, qz] of quad) best = Math.min(best, distanceToWheelRect(qx, qz, rect));
  for (const [rx, rz] of corners) best = Math.min(best, Math.max(0, distanceToQuad(rx, rz, quad)));
  if (best === 0) return 0;
  for (let i = 0; i < quad.length; i += 1) {
    for (let j = 0; j < corners.length; j += 1) {
      if (segmentsCross(quad[i]!, quad[(i + 1) % quad.length]!, corners[j]!, corners[(j + 1) % corners.length]!)) return 0;
    }
  }
  return best;
}

function segmentsCross(
  a: readonly [number, number],
  b: readonly [number, number],
  c: readonly [number, number],
  d: readonly [number, number],
): boolean {
  const turn = (p: readonly [number, number], q: readonly [number, number], r: readonly [number, number]): number =>
    Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

/**
 * The face-paint stall, which `world/FacePaintStall.ts` builds rather than
 * `stalls.ts`.
 *
 * It is here so that {@link STALL_STANDS} is the *complete* list of stall
 * destinations. `world/paths.ts` grows a path spur to every entry, and a booth
 * missing from this table is a booth the path network cannot know about — the
 * ferris kiosk was exactly that until issue #114.
 *
 * Its two numbers are its own, not a mini-game booth's: the counter is
 * shallower, so the customer stands 2.3 m out rather than 3.1 m, and the yaw
 * is the fixed {@link CAMERA_FACING_YAW} the booth is always turned to —
 * dead down the camera's own diagonal, the one absolute direction the fixed
 * isometric camera can read a counter from (GAME_DESIGN.md #16,
 * ARCHITECTURE.md "One camera angle, forever"; issue #269 removed the
 * stall's own independently-tuned `+0.3` in favour of the one shared
 * constant every other camera-facing thing now uses). That yaw must *not* be
 * mirrored to match the position mirroring the rail racer's across the X
 * axis; an earlier version did, and quietly turned the counter away from the
 * camera.
 */
function facePaintStall(): StallPlacement {
  const p = placedEntry('stall.facePaint');
  return { position: [p.x, p.z], facing: CAMERA_FACING_YAW, standDistance: 2.3 };
}

/**
 * The keychain stall (#119/#225), which `world/KeychainShop.ts` builds rather
 * than `stalls.ts` — `FacePaintStall`'s sibling, not a mini-game, so it
 * borrows placement conventions the same way.
 *
 * Unlike `facePaintStall()` above, this uses the ordinary `placedStall()`
 * path: the fixed `+0.3` yaw that one carries is a pre-`cameraFacing` relic
 * (its own doc comment says so), and `stall.keychain`'s manifest entry
 * already sets `cameraFacing: true`, so `counterFacing(p.signYaw)` gives a
 * camera-legible counter with no bespoke constant to keep in step.
 */
/**
 * The layout entry each stall's spot is drawn from, for the stalls feature
 * builder: when it asks whether a shifted booth is clear of the park's plots,
 * the booth's **own** plot must be the one exception. The ferris kiosk has no
 * entry of its own — it is placed by relation to the wheel, beside its deck
 * ({@link ferrisKiosk}) — so it is deliberately absent.
 */
export const STALL_LAYOUT_IDS: Readonly<Record<string, string>> = {
  railRacer: 'stall.railRacer',
  skyCruiser: 'stall.skyCruiser',
  spookyHouse: 'stall.spookyHouse',
  waterFight: 'stall.waterFight',
  dodgems: 'stall.dodgems',
  facePaint: 'stall.facePaint',
  keychain: 'stall.keychain',
};

/**
 * **Where a stall has stepped aside to** — the one owner of a booth's
 * accommodation, in metres from the spot the layout drew.
 *
 * Jim, 16 Sep 2026: *"maybe a stall would move, but this would be on the class
 * that does the stall placement to decide to move it."* The decision is made
 * by `world/stallsFeature.ts` (the stall's own `FeatureBuilder`); it is
 * recorded **here**, because this table is what `world/paths.ts`,
 * `entities/npc/poiGraph.ts`, `minigames/stalls.ts`, `FacePaintStall` and
 * `KeychainShop` all read. A booth that moved in one of those and not the
 * others would be the repo's most-repeated bug wearing a fairground hat.
 *
 * Every stand point below is **derived** from the placement, so a shift moves
 * the stand point, the doormat and the tap target with the booth for free.
 */
const shifts = new Map<string, readonly [number, number]>();

/** The shift a stall is carrying, `[0, 0]` for one that never moved. */
export function stallShift(id: string): readonly [number, number] {
  return shifts.get(id) ?? [0, 0];
}

/** Record a stall's accommodation. Only `world/stallsFeature.ts` calls this. */
export function setStallShift(id: string, dx: number, dz: number): void {
  if (dx === 0 && dz === 0) shifts.delete(id);
  else shifts.set(id, [dx, dz]);
  stallsMemo = null;
}

/** Forget every accommodation — the driver has unwound past the stalls. */
export function clearStallShifts(): void {
  if (shifts.size === 0) return;
  shifts.clear();
  stallsMemo = null;
}

function shifted(id: string, placement: StallPlacement): StallPlacement {
  const [dx, dz] = stallShift(id);
  if (dx === 0 && dz === 0) return placement;
  return { ...placement, position: [placement.position[0] + dx, placement.position[1] + dz] };
}

function stallPlacementsNow() {
  return {
    railRacer: shifted('railRacer', placedStall('stall.railRacer')),
    skyCruiser: shifted('skyCruiser', placedStall('stall.skyCruiser')),
    spookyHouse: shifted('spookyHouse', placedStall('stall.spookyHouse')),
    waterFight: shifted('waterFight', placedStall('stall.waterFight')),
    spaceFerrisWheel: shifted('spaceFerrisWheel', ferrisKiosk()),
    dodgems: shifted('dodgems', placedStall('stall.dodgems')),
    facePaint: shifted('facePaint', facePaintStall()),
    keychain: shifted('keychain', placedStall('stall.keychain')),
  } as const satisfies Record<string, StallPlacement>;
}
type StallPlacements = ReturnType<typeof stallPlacementsNow>;
let stallsMemo: { placements: StallPlacements; stands: readonly StallStand[]; byId: ReadonlyMap<string, StallStand> } | null = null;
function stalls(): NonNullable<typeof stallsMemo> {
  if (stallsMemo) return stallsMemo;
  const placements = stallPlacementsNow();
  const stands = standsFor(placements);
  stallsMemo = { placements, stands, byId: new Map(stands.map((stand) => [stand.id, stand])) };
  return stallsMemo;
}
registerPlanCache(() => {
  stallsMemo = null;
  // A plan reset means the layout is being re-decided, so every spot a booth
  // stepped aside *from* is about to change. A shift kept across that would be
  // measured from a plot that no longer exists.
  shifts.clear();
});
/** Views of the decided layout — the park's driver may re-decide it, and these follow. */
export const STALL_PLACEMENTS: StallPlacements = lazyView(() => stalls().placements);


/** Where a child stands to be served at a stall. */
export interface StallStand {
  readonly id: string;
  readonly x: number;
  readonly z: number;
}

/**
 * The stand points, derived rather than typed.
 *
 * `MiniGameStalls` computes exactly this for each booth it builds; deriving it
 * here as well from the same two numbers is what lets a waypoint be seeded at a
 * counter without the waypoint table hard-coding a coordinate that would go
 * stale the moment a stall moved — and, after Decision 5, the moment the park
 * regenerated.
 */
function standsFor(placements: StallPlacements): readonly StallStand[] {
  return Object.entries(placements).map(
  ([id, placement]) => {
    const reach = placement.standDistance ?? STALL_STAND_DISTANCE;
    return {
      id,
      x: placement.position[0] + Math.sin(placement.facing) * reach,
      z: placement.position[1] + Math.cos(placement.facing) * reach,
    };
  },
);
}
export const STALL_STANDS: readonly StallStand[] = lazyArrayView(() => stalls().stands);

/** The same stands, by id — for the one-off booths that build themselves. */
export const STALL_STANDS_BY_ID: ReadonlyMap<string, StallStand> = lazyView(() => stalls().byId);

/**
 * How close a tap must land to a booth to select it — the pick radius every
 * stall's interact zone declares (`minigames/stalls.ts`), here in the
 * data-only module because the flower scatter needs the same number to keep
 * its blooms out of the booths' tap areas (`world/Flowers.ts`, the
 * tap-spacing rule in `world/tapSpacing.ts`).
 */
export const STALL_PICK_RADIUS = 3.2;

/**
 * **How far (x, z) stands from the nearest booth's body**, walls included —
 * negative inside one — over every booth at its planned placement, the same
 * box and corners its colliders are built from (`boothFootprint.ts`). `except`
 * leaves one booth out (by stall id). For the paths: a ribbon must keep its
 * paving off every booth (`test/procgen`'s `noDrawnPavingUnderASolid`).
 */
export function distanceToBoothBodies(x: number, z: number, except?: string): number {
  let best = Infinity;
  for (const [id, placement] of Object.entries(STALL_PLACEMENTS)) {
    if (id === except) continue;
    const box = boothBoxFor(id);
    const c = boothCorners(placement.position[0], placement.position[1], placement.facing, box);
    best = Math.min(best, distanceToQuad(x, z, [c.frontLeft, c.frontRight, c.backRight, c.backLeft]) - box.wallHalfThickness);
  }
  return best;
}

/** Plan distance from a point to a convex quad (corners in order), negative inside. */
function distanceToQuad(x: number, z: number, quad: readonly (readonly [number, number])[]): number {
  let best = Infinity;
  let positive = 0;
  let negative = 0;
  for (let i = 0; i < quad.length; i += 1) {
    const [ax, az] = quad[i]!;
    const [bx, bz] = quad[(i + 1) % quad.length]!;
    const dx = bx - ax;
    const dz = bz - az;
    const lengthSq = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSq));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), z - (az + t * dz)));
    const cross = dx * (z - az) - dz * (x - ax);
    if (cross > 0) positive += 1;
    else if (cross < 0) negative += 1;
  }
  return positive === 0 || negative === 0 ? -best : best;
}

import { lazyArrayView, lazyView } from '../boot/lazyView';
import { registerPlanCache } from '../boot/planCaches';
import { shapesOverlap } from '../boot/groundClaims';
import { CAMERA_FACING_YAW } from '../core/constants';
import { ANCHORS_BY_ID } from '../world/anchors';
import { counterFacing, placedEntry } from '../world/parkLayout';
import { besideBooth, boothBoxFor, boothCorners } from './boothFootprint';
import {
  FERRIS_KIOSK_LOCAL_X,
  FERRIS_KIOSK_LOCAL_Z,
  FERRIS_KIOSK_STAND,
  ferrisKioskSide,
  ferrisWheelYaw,
} from './ferrisWheel/wheelPlan';
import { ferrisGroundPoint } from './ferrisWheel/approach';
import { CHIP_STAND } from '../world/chipStall/dimensions';
import { KEEB_HOUSE_DOOR_REACH } from '../world/keebHouse/layout';
import { SPOOKY_HOUSE_DOOR_REACH } from '../world/spookyHouse/layout';
import { TICKET_BOOTH_STAND } from '../world/ticketBooth/dimensions';
import { BOOTH_FACING, BOOTH_RIDES, boothSpots, boothView, hasTicketBooth, type BoothRideId } from '../world/ticketBooth/spots';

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
 * is **built into the wheel**, at the corner of its boarding deck. Jim, 16 Dec
 * 2026: *"the entrance booth for the space ferris wheel should be right up next
 * to it, not a few meters away"*, and, 17 Dec: *"build the booth into the model
 * of the ferris wheel, looks like an afterthought now"*.
 *
 * So it is computed, not searched: `wheelPlan.ts` owns where on the deck it
 * stands, and the wheel's own yaw turns its window to the plot's entrance, the
 * way the deck's mouth is turned. It takes the side of the wheel's approach the
 * kiosk always stood on ({@link ferrisKioskSide}); the ride's exit is searched
 * for on the other side (`procgen/world/ferrisExit.ts`), so getting off never
 * lands her in the queue.
 */
function ferrisKiosk(): StallPlacement {
  const wheel = ANCHORS_BY_ID.ferrisWheel;
  const yaw = ferrisWheelYaw(wheel.position, wheel.entrance);
  const side = ferrisKioskSide(wheel.position, wheel.entrance);
  // Where the deck's corner is drawn, through the plot frame's lean — not
  // `centre + local`, which is up to 0.1 m off it in plan.
  const position = ferrisGroundPoint(wheel.position, wheel.entrance, FERRIS_KIOSK_LOCAL_X, side * FERRIS_KIOSK_LOCAL_Z);
  // The window looks along the wheel's local -X, out of the deck's mouth:
  // world (-cos yaw, sin yaw), which a booth's facing φ sends +Z to as (sin φ, cos φ).
  return { position, facing: Math.atan2(-Math.cos(yaw), Math.sin(yaw)), standDistance: FERRIS_KIOSK_STAND };
}

/**
 * A ride's ticket booth: beside the ride where its path ends, never a plot of
 * its own (`ticketBooth/spots.ts`'s rule, and its best spot).
 */
function ticketBooth(id: BoothRideId): StallPlacement {
  const ride = ANCHORS_BY_ID[id];
  const position = boothSpots(BOOTH_RIDES[id], ride.position, ride.entrance)[0];
  if (!position) throw new Error(`stalls: no room beside '${id}' for its ticket booth — see boothSpots`);
  return { position, facing: BOOTH_FACING, standDistance: TICKET_BOOTH_STAND };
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
 * the booth's **own** plot must be the one exception. The ferris kiosk and the
 * ticket booths have none — each is placed by relation to its ride — so they
 * are deliberately absent.
 */
export const STALL_LAYOUT_IDS: Readonly<Record<string, string>> = {
  spookyHouse: 'stall.spookyHouse',
  facePaint: 'stall.facePaint',
  keychain: 'stall.keychain',
  keebHouse: 'stall.keebHouse',
  chips: 'stall.chips',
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
    // A whole house, not a booth: she stands out in front of its door.
    spookyHouse: shifted('spookyHouse', { ...placedStall('stall.spookyHouse'), standDistance: SPOOKY_HOUSE_DOOR_REACH }),
    waterFight: shifted('waterFight', ticketBooth('waterFight')),
    spaceFerrisWheel: shifted('spaceFerrisWheel', ferrisKiosk()),
    dodgems: shifted('dodgems', ticketBooth('dodgems')),
    facePaint: shifted('facePaint', facePaintStall()),
    keychain: shifted('keychain', placedStall('stall.keychain')),
    // A house too: she stands on its doormat.
    keebHouse: shifted('keebHouse', { ...placedStall('stall.keebHouse'), standDistance: KEEB_HOUSE_DOOR_REACH }),
    chips: shifted('chips', { ...placedStall('stall.chips'), standDistance: CHIP_STAND }),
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
    if (box.beside) {
      const at = besideBooth(placement.position[0], placement.position[1], placement.facing, box.beside);
      best = Math.min(best, Math.hypot(x - at.x, z - at.z) - box.beside.radius); // flat-ok: a few metres, as the quad is
    }
  }
  return best;
}

/**
 * Whether a string of lights from (ax, az) to (bx, bz), or a tree's crown of
 * that `reach`, would hang between a ticket booth's front and the camera
 * (`ticketBooth/spots.ts`'s `boothView`).
 */
export function hangsBeforeABooth(ax: number, az: number, bx = ax, bz = az, reach = 0.2): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25)); // flat-ok: one string's own span
  for (const [id, placement] of Object.entries(STALL_PLACEMENTS)) {
    if (!hasTicketBooth(id)) continue;
    const { from, to, half } = boothView(placement.position);
    const view = { shape: 'capsule', x1: from[0], z1: from[1], x2: to[0], z2: to[1], halfWidth: half } as const;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      if (shapesOverlap(view, { shape: 'disc', x: ax + (bx - ax) * t, z: az + (bz - az) * t, radius: reach })) return true;
    }
  }
  return false;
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

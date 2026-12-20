/**
 * THE TAP-SPACING RULE — one owner.
 *
 * Jim, live play on a phone, 8 August 2026: *"It isn't possible to leave the
 * hotel room on mobile, because trying to just brings up the window/painting
 * small menu on tapping near the door. New rule: tappable items can't be so
 * close together."*
 *
 * The mechanics that make this a rule and not a taste: a tap is routed to
 * `Selection.handleTap` **first**, and a tap that lands inside any zone's pick
 * area selects it and *does not walk* (`Game.ts` — selecting is free, walking
 * is what a missed tap does). A doorway, though, is not a zone: it is a
 * walk-through trigger band (`Hotel.checkDoorways`), reachable only by
 * walking. So any zone whose pick area covers a doorway's approach eats every
 * tap aimed at the door, and the door becomes unusable by touch — which is
 * exactly what the suite's west window did.
 *
 * Hence two assertions, both owned here and measured by
 * `scripts/check-tap-spacing.mts` on the built park:
 *
 *  1. **No zone's pick area may come within a finger of a portal band** it is
 *     not itself the handle for (a door's own sign zone *is* the door — a tap
 *     on it opens the way through — so it alone may cover its band).
 *  2. **Two zones offering different actions must sit more than a finger's
 *     miss apart**: a tap aimed at one thing must never fire the pick area of
 *     a thing that does something else. Zones with the *same* verb (two
 *     breakfast chairs, two flowers) are ambiguity without harm — either
 *     answer is what the child asked for — and are reported as warnings, not
 *     failures.
 *
 * ## Where the finger number comes from
 *
 * Not invented: it is the game's own UI floor pushed through the game's own
 * camera. GAME_DESIGN.md's TEXT/UI-SCALE rule floors the UI unit at
 * `FALLBACK_UNIT_PX` (20 CSS px), and a minimum touch target is two units —
 * 40 px, the standard finger pad. The narrowest viewport this game is QA'd on
 * is a 390 × 844 portrait phone, where `IsoCamera.applyFrustum`'s own formula
 * (height-led framing with a minimum width) sets the world-per-pixel scale at
 * default zoom. Two UI units through that scale ≈ 1.13 m: the world-space
 * radius a well-aimed tap can still miss by. Change the camera framing or the
 * UI floor and this number follows automatically.
 */
import type { FramePath } from '../entities/framePath';
import { cameraViewHalfHeight } from '../core/constants';
import { FALLBACK_UNIT_PX } from '../core/uiScale';
import { storeyRise, ZONE_HEIGHT_TOLERANCE, zoneVerb, type InteractZone } from './interact';
import { groundDistance } from './up';

/** The QA phone viewport (CSS px) — the narrowest screen the game is held to. */
export const PHONE_VIEWPORT = { width: 390, height: 844 } as const;

/**
 * World metres per CSS pixel at default zoom on {@link PHONE_VIEWPORT} — asked
 * of {@link cameraViewHalfHeight}, which is the camera framing's one owner, so
 * this genuinely does follow a change to the framing rather than merely
 * agreeing with it today. The camera is orthographic, so this is exact, not a
 * near-plane approximation.
 *
 * This used to re-express that `Math.max` by hand. The comment above already
 * claimed the number "follows automatically"; it did not, and a drift here
 * would have mis-sized every interact zone on a phone with nothing going red.
 */
const PHONE_ASPECT = PHONE_VIEWPORT.width / PHONE_VIEWPORT.height;
const PHONE_VIEW_HALF_HEIGHT = cameraViewHalfHeight(PHONE_ASPECT);
const PHONE_METRES_PER_PX = (PHONE_VIEW_HALF_HEIGHT * 2) / PHONE_VIEWPORT.height;

/**
 * **How far a finger's tap can miss what it aimed at, in CSS pixels** — the
 * finger itself, before any camera gets involved.
 *
 * GAME_DESIGN.md's TEXT/UI-SCALE rule floors the UI unit at
 * {@link FALLBACK_UNIT_PX} (20 px) and a minimum touch target is two of them:
 * 40 px, the standard finger pad.
 *
 * This is the form to use anywhere the zoom is not the park's default — a
 * zoomed picker, a cutscene, anything that reframes. A fingertip does not
 * shrink because the camera moved closer, so the rule is a number of pixels;
 * {@link TAP_FINGER_METRES} is this same rule already converted for the one
 * case where the zoom is known to be 1. The keyring rack asks in pixels
 * (`IsoCamera.zoomForPixelSize`), because deciding its zoom is the whole
 * question there (#418).
 */
export const TAP_FINGER_PIXELS = 2 * FALLBACK_UNIT_PX;

/**
 * How far a finger's tap can miss what it aimed at, in world metres, **at the
 * park's default zoom** — {@link TAP_FINGER_PIXELS} through the QA phone's own
 * camera scale. Right for anything measured on the walked-around park; wrong,
 * by exactly the zoom factor, for anything measured inside a zoomed view.
 */
export const TAP_FINGER_METRES = TAP_FINGER_PIXELS * PHONE_METRES_PER_PX;

/**
 * A walk-through portal's trigger region — a rectangle in its own frame,
 * yawed `yaw` radians about its centre (0 for the hotel's axis-aligned room
 * doorways; the tower and castle doors inherit their facade's yaw).
 */
export interface PortalBand {
  /** For failure messages: "the suite door", "the lift alcove". */
  readonly what: string;
  readonly centreX: number;
  readonly centreZ: number;
  readonly halfAlong: number;
  readonly halfAcross: number;
  readonly yaw: number;
  /** Height of the floor the band sits on, for the same-storey test. */
  readonly y: number;
  /** The zone that *is* this portal's handle, allowed (expected) to cover it. */
  readonly ownZoneId?: string;
}

/** XZ distance from a point to the band's rectangle (0 inside it). */
export function distanceToBand(band: PortalBand, x: number, z: number): number {
  const dx = x - band.centreX;
  const dz = z - band.centreZ;
  const sin = Math.sin(band.yaw);
  const cos = Math.cos(band.yaw);
  const along = dx * sin + dz * cos;
  const across = dx * cos - dz * sin;
  const outAlong = Math.max(Math.abs(along) - band.halfAlong, 0);
  const outAcross = Math.max(Math.abs(across) - band.halfAcross, 0);
  return Math.hypot(outAlong, outAcross);
}

/** True when a walker at (x, z) is inside the band. */
export function bandContains(band: PortalBand, x: number, z: number): boolean {
  return distanceToBand(band, x, z) === 0;
}

/**
 * **Did a walker who was at (`fromX`, `fromZ`) and is now at (`toX`, `toZ`) go
 * through this doorway?** The walk-through trigger itself.
 *
 * ### Why this is swept and {@link bandContains} is not enough
 *
 * `bandContains` asks where somebody *is*, once a frame. A band is a couple of
 * metres deep and a sprint through a long frame is 0.93 m
 * (`PLAYER_LONGEST_STEP`), so most of the time she is sampled inside it and the
 * door fires — but only *most of the time*, and the misses cluster exactly
 * where a stopped clock does: on the long frames, on a phone, mid-stutter.
 * Jim, playing, 9 August 2026: *"it only occasionally triggers the entry if I
 * step into exactly the right point."* A doorway that answers "sometimes" is a
 * doorway a six-year-old learns to distrust.
 *
 * This is the same reasoning her body applies to walls — it is swept along
 * the move, never jumped to the end of it: *what did she cross getting
 * here?*, not *where did she land?* A door and a wall are the same geometry
 * problem pointed in opposite directions.
 *
 * The segment against the whole rectangle rather than against a plane through
 * its middle, because a doorway can have something solid a step behind it (the
 * hotel tower's lobby back wall stops her 0.5 m short of the tower band's own
 * centre line) and a plane she can never reach is a door that never opens. A
 * rectangle she has entered is a rectangle she is through. Note that a
 * zero-length segment reduces to exactly `bandContains(band, toX, toZ)`, so
 * nothing that fires today stops firing.
 *
 * **Teleports are safe by construction, with nothing to remember.** Hand this
 * `Player.previousPosition`, which every `teleportTo`/`setRidePose` collapses
 * onto the destination — so the segment across six hundred metres of nothing
 * that a change of space would otherwise sweep does not exist to be tested.
 */
export function bandCrossed(
  band: PortalBand,
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
): boolean {
  const sin = Math.sin(band.yaw);
  const cos = Math.cos(band.yaw);
  const fromDX = fromX - band.centreX;
  const fromDZ = fromZ - band.centreZ;
  const toDX = toX - band.centreX;
  const toDZ = toZ - band.centreZ;

  // The segment in the band's own frame, then the standard slab clip: the
  // sub-interval of [0, 1] that is inside both the along and the across slab.
  // Non-empty means the walk passed through the rectangle.
  let enter = 0;
  let exit = 1;
  const clip = (start: number, end: number, half: number): boolean => {
    const delta = end - start;
    if (Math.abs(delta) < 1e-12) return Math.abs(start) <= half;
    const low = Math.min((-half - start) / delta, (half - start) / delta);
    const high = Math.max((-half - start) / delta, (half - start) / delta);
    enter = Math.max(enter, low);
    exit = Math.min(exit, high);
    return enter <= exit;
  };

  const alongInside = clip(
    fromDX * sin + fromDZ * cos,
    toDX * sin + toDZ * cos,
    band.halfAlong,
  );
  if (!alongInside) return false;
  return clip(fromDX * cos - fromDZ * sin, toDX * cos - toDZ * sin, band.halfAcross);
}

/**
 * **Did she walk through this doorway this frame?** {@link bandCrossed}, asked
 * of the path she actually took.
 *
 * An ordinary frame is one step and the path is the segment from
 * `previousPosition` to `position`, exactly as before. A tapped dash cuts a
 * frame into strides that follow the route round its corners
 * (`entities/frameStrides.ts`), and asking the straight chord across them —
 * up to 7 m on a slow frame — could cut a corner through a door she never went
 * near, or across one she skirted (#745's review). So when the frame's path is
 * there, each stride is asked in turn.
 *
 * The path is only trusted when it is *this* frame's: its first point must be
 * `previousPosition` and its last `position`. Anything that has moved her
 * since — a teleport collapses `previousPosition` onto the destination — fails
 * that, and the question falls back to the chord, which a teleport has made a
 * point. So a change of space still sweeps nothing.
 */
export function bandWalkedThrough(
  band: PortalBand,
  walker: {
    readonly position: { readonly x: number; readonly z: number };
    readonly previousPosition: { readonly x: number; readonly z: number };
    /** Absent on a walker that never strides (a check's stand-in body): the chord is its path. */
    readonly framePath?: FramePath;
  },
): boolean {
  const { position, previousPosition, framePath } = walker;
  if (!framePath) return bandCrossed(band, previousPosition.x, previousPosition.z, position.x, position.z);
  const points = framePath.count;
  const xz = framePath.xz;
  const current =
    points >= 2 &&
    xz[0] === previousPosition.x &&
    xz[1] === previousPosition.z &&
    xz[points * 2 - 2] === position.x &&
    xz[points * 2 - 1] === position.z;
  if (!current) return bandCrossed(band, previousPosition.x, previousPosition.z, position.x, position.z);
  for (let index = 1; index < points; index += 1) {
    if (bandCrossed(band, xz[index * 2 - 2] ?? 0, xz[index * 2 - 1] ?? 0, xz[index * 2] ?? 0, xz[index * 2 + 1] ?? 0)) return true;
  }
  return false;
}

/**
 * Rule 1's measurement: how much clear air lies between a zone's pick area
 * and a portal band. Negative means the pick area overlaps the band itself.
 */
export function zoneBandClearance(zone: InteractZone, band: PortalBand): number {
  return distanceToBand(band, zone.x, zone.z) - zone.pickRadius;
}

/**
 * Rule 2's measurement: how much further apart two zones' centres are than
 * the larger pick radius. When this is under {@link TAP_FINGER_METRES}, a tap
 * aimed at one zone's centre can land inside the other's pick area.
 */
export function zoneSeparation(a: InteractZone, b: InteractZone): number {
  return groundDistance(a.x, a.z, b.x, b.z) - Math.max(a.pickRadius, b.pickRadius);
}

/** The point on a band's floor the same-storey test asks of it. */
export function bandFloor(band: PortalBand): { readonly x: number; readonly y: number; readonly z: number } {
  return { x: band.centreX, y: band.y, z: band.centreZ };
}

/** Zones on the same storey, as the pick itself judges storeys ({@link storeyRise}). */
export function sameStorey(
  a: { readonly x: number; readonly y: number; readonly z: number },
  b: { readonly x: number; readonly y: number; readonly z: number },
): boolean {
  return storeyRise(a, b) <= ZONE_HEIGHT_TOLERANCE;
}

/** Whether two zones do different things — the pairs rule 2 is hard about. */
export function differentActions(a: InteractZone, b: InteractZone): boolean {
  return zoneVerb(a) !== zoneVerb(b);
}

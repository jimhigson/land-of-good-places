/**
 * **The Space Ferris Wheel's ground plan** — where its solid parts stand in the
 * plot, and which way it is turned. Data only: no `three`, so the ticket kiosk's
 * placement (`minigames/stallPlacement.ts`, which headless checks import) can
 * ask where the deck and the feet are without building the wheel.
 *
 * `wheelProp.ts` builds the wheel from these, so the kiosk and the wheel cannot
 * disagree about where the deck is.
 *
 * Local frame: the wheel is a disc in local XY with its axle down local Z; local
 * `-X` is turned to face the plot's entrance, and the boarding deck stands on
 * that side, its open `-X` end — the **mouth** — facing the entrance.
 */

/**
 * Fallback only: the real yaw is derived per-park so the boarding deck's local
 * -X side faces the anchor's entrance wherever the layout solver put it
 * (Decision 5). The authored constant aimed the deck at where the entrance
 * *used* to be, which pocketed the doormat the first time the park regenerated.
 */
const WHEEL_YAW_FALLBACK = Math.PI / 4;

/** The boarding deck: its centre on local X, its size along local X and Z. */
export const FERRIS_DECK_X = -2.6;
export const FERRIS_DECK_WIDTH = 3.2;
export const FERRIS_DECK_LENGTH = 4.2;

/** The four feet, at `(±FOOT_SPREAD_X, ±FOOT_SPREAD_Z)`, and the fat pad each stands on. */
export const FERRIS_FOOT_SPREAD_X = 3.2;
export const FERRIS_FOOT_SPREAD_Z = 4.5;
export const FERRIS_FOOT_PAD_RADIUS = 0.72;

/** Local X of the deck's open end, the one facing the entrance — where she gets on. */
export const FERRIS_DECK_MOUTH_X = FERRIS_DECK_X - FERRIS_DECK_WIDTH / 2;

/** An axis-aligned rectangle in the wheel's local frame. */
export interface WheelRect {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

/** The deck's platform on the ground, rails included (they stand on its `±Z` edges). */
export const FERRIS_DECK_RECT: WheelRect = {
  x0: FERRIS_DECK_X - FERRIS_DECK_WIDTH / 2,
  x1: FERRIS_DECK_X + FERRIS_DECK_WIDTH / 2,
  z0: -FERRIS_DECK_LENGTH / 2,
  z1: FERRIS_DECK_LENGTH / 2,
};

/**
 * Everything the wheel stands on, as one rectangle: out to the far edge of the
 * four foot pads. The legs lean in from the pads, the knee braces run between
 * them, and the cars come down to their lowest between them — so a booth kept
 * off this rectangle meets none of it.
 */
export const FERRIS_BASE_RECT: WheelRect = {
  x0: -(FERRIS_FOOT_SPREAD_X + FERRIS_FOOT_PAD_RADIUS),
  x1: FERRIS_FOOT_SPREAD_X + FERRIS_FOOT_PAD_RADIUS,
  z0: -(FERRIS_FOOT_SPREAD_Z + FERRIS_FOOT_PAD_RADIUS),
  z1: FERRIS_FOOT_SPREAD_Z + FERRIS_FOOT_PAD_RADIUS,
};

/**
 * **The ticket kiosk, built onto the boarding deck.** Jim, 17 Dec 2026: *"build
 * the booth into the model of the ferris wheel, looks like an afterthought now,
 * plus has nobody manning it and looks like a games stall"*.
 *
 * It stands flush against the deck's side at its mouth, its window turned to
 * the entrance (local `-X`), standing {@link FERRIS_KIOSK_PROUD} proud of the
 * mouth so a child walking up sees the window and the keeper in it before she
 * reaches the deck. Its back stops short of the knee brace (`x = -3.2`) and its
 * outer side short of the foot pads, so it meets the wheel at the deck and
 * nowhere else. On the `+Z` side here; the placement mirrors `Z` for the other.
 *
 * The one owner of the kiosk's sizes: `scripts/sculpt-ferris-kiosk.mts` hands
 * these to the Sculta model, `boothFootprint.ts` claims its ground from them,
 * and `art/models/ferrisKiosk.ts` re-measures the shipped mesh against them.
 */
/** Across the window. */
export const FERRIS_KIOSK_WIDTH = 1.4;
/** Front (window) to back. */
export const FERRIS_KIOSK_DEPTH = 1.6;
/** How far the window stands out past the deck's mouth, towards the entrance. */
export const FERRIS_KIOSK_PROUD = 1;
/** The kiosk's middle in the wheel's own frame, on the `+Z` side. */
export const FERRIS_KIOSK_LOCAL_X = FERRIS_DECK_MOUTH_X - FERRIS_KIOSK_PROUD + FERRIS_KIOSK_DEPTH / 2;
export const FERRIS_KIOSK_LOCAL_Z = FERRIS_DECK_RECT.z1 + FERRIS_KIOSK_WIDTH / 2;
/** Its plinth's top (the floor the keeper stands on) and its walls' top, over the ground. */
export const FERRIS_KIOSK_PLINTH = 0.25;
export const FERRIS_KIOSK_WALL_TOP = 2.25;
/** The ticket window: its sill, its head and its width. */
export const FERRIS_KIOSK_SILL = 1.05;
export const FERRIS_KIOSK_WINDOW_TOP = 1.9;
export const FERRIS_KIOSK_WINDOW_WIDTH = 0.95;
/** Where a child stands to be served, from the kiosk's middle: just in front of the window. */
export const FERRIS_KIOSK_STAND = FERRIS_KIOSK_DEPTH / 2 + 1.1;

/** The wheel's yaw: local -X aimed at the plot's entrance. */
export function ferrisWheelYaw(centre: readonly [number, number], entrance: readonly [number, number]): number {
  const dx = entrance[0] - centre[0];
  const dz = entrance[1] - centre[1];
  // Local -X maps to world (-cos yaw, +sin yaw), so yaw = atan2(dz, -dx).
  return Math.hypot(dx, dz) > 1e-6 ? Math.atan2(dz, -dx) : WHEEL_YAW_FALLBACK;
}

/** Plot-local (x, z) to world (x, z), through the wheel's yaw. */
export function wheelToWorld(centre: readonly [number, number], yaw: number, lx: number, lz: number): [number, number] {
  return [centre[0] + lx * Math.cos(yaw) + lz * Math.sin(yaw), centre[1] - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
}

/** World (x, z) to the wheel's local (x, z) — the inverse of {@link wheelToWorld}. */
export function worldToWheel(centre: readonly [number, number], yaw: number, x: number, z: number): [number, number] {
  const dx = x - centre[0];
  const dz = z - centre[1];
  return [dx * Math.cos(yaw) - dz * Math.sin(yaw), dx * Math.sin(yaw) + dz * Math.cos(yaw)];
}

/** Plan distance from a local point to a {@link WheelRect}, zero inside. */
export function distanceToWheelRect(lx: number, lz: number, rect: WheelRect): number {
  return Math.hypot(Math.max(rect.x0 - lx, 0, lx - rect.x1), Math.max(rect.z0 - lz, 0, lz - rect.z1));
}

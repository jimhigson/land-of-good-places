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

/** The boarding deck's height, and how far out its two railings run along its `±Z` edges. */
export const FERRIS_DECK_HEIGHT = 0.44;
export const FERRIS_DECK_RAIL_Z = 2;

/**
 * **The ticket kiosk, built into the wheel.** Jim, 17 Dec 2026: *"build the
 * booth into the model of the ferris wheel, looks like an afterthought now,
 * plus has nobody manning it and looks like a games stall"*.
 *
 * It stands on the boarding deck's own footprint, at its mouth, on one side:
 * its ticket ledge flush with the mouth and its window turned to the entrance
 * (local `-X`), its floor a wooden plinth at the deck's height, its inner wall
 * just inside the railing's line so that the railing on that side runs into its back wall —
 * and that side's knee brace ends against it too (`wheelProp.ts`). The deck is
 * the kiosk's floor and the kiosk is the deck's corner: one ride, not a hut
 * stood beside one.
 *
 * The one owner of the kiosk's sizes: `scripts/sculpt-ferris-kiosk.mts` hands
 * them to the Sculta model, `boothFootprint.ts` claims its ground from them,
 * `wheelProp.ts` shortens its railing and brace to them, and
 * `art/models/ferrisKiosk.ts` re-measures the shipped mesh against them.
 * Heights are over the kiosk's foot, which is the ground.
 */
/** Across the window. */
export const FERRIS_KIOSK_WIDTH = 1.4;
/**
 * Front (window) to back. 1.2, not deeper: the wheel's leg on that side leans
 * in past the kiosk's back corner, and at 1.4 the eave met it at wall height.
 */
export const FERRIS_KIOSK_DEPTH = 1.2;
/** Its inner wall's line: 2 cm inside the railing's, so the railing ends in the wall. */
export const FERRIS_KIOSK_INNER_Z = FERRIS_DECK_RAIL_Z - 0.02;
/**
 * How far the ticket ledge stands proud of the kiosk's front wall. The ledge's
 * front is flush with the deck's mouth, so the paving that runs up to the one
 * runs up to the other ({@link ferrisApproachTail}).
 */
export const FERRIS_KIOSK_LEDGE = 0.12;
/** The kiosk's middle in the wheel's own frame, on the `+Z` side ({@link ferrisKioskSide} mirrors it). */
export const FERRIS_KIOSK_LOCAL_X = FERRIS_DECK_MOUTH_X + FERRIS_KIOSK_LEDGE + FERRIS_KIOSK_DEPTH / 2;
export const FERRIS_KIOSK_LOCAL_Z = FERRIS_KIOSK_INNER_Z + FERRIS_KIOSK_WIDTH / 2;
/** Its back wall's line. */
export const FERRIS_KIOSK_BACK_X = FERRIS_KIOSK_LOCAL_X + FERRIS_KIOSK_DEPTH / 2;
/**
 * Where that side's railing and knee brace stop: 4 cm into the back wall, so
 * they run into it rather than up to it — the kiosk leans to its own patch of
 * the planet and the wheel to its plot's middle, which at wall height opens a
 * few centimetres between them.
 */
export const FERRIS_KIOSK_RAILS_END_X = FERRIS_KIOSK_BACK_X - 0.04;
/** Its floor: a centimetre under the deck's top, so the two tops never share a plane. */
export const FERRIS_KIOSK_PLINTH = FERRIS_DECK_HEIGHT - 0.01;
/**
 * The walls' top, under the eave: 2.25 m of wall so that the knee brace
 * (2.4 m up, `wheelProp.ts`) meets the back wall below the eave rather than
 * running through it.
 */
export const FERRIS_KIOSK_WALL_TOP = FERRIS_KIOSK_PLINTH + 2.25;
/** The ticket window: sill and head over the ground, and width. Low enough for a six-year-old on the grass to see in. */
export const FERRIS_KIOSK_SILL = 0.98;
export const FERRIS_KIOSK_WINDOW_TOP = 1.98;
export const FERRIS_KIOSK_WINDOW_WIDTH = 1;
/** Where a child stands to be served, from the kiosk's middle: on the grass, just in front of the window. */
export const FERRIS_KIOSK_STAND = FERRIS_KIOSK_DEPTH / 2 + 1.1;

/**
 * **The paving runs right up to the ride.** Jim, 17 Dec 2026: *"the path needs
 * to go right up to it, not stop a few meters before"*. The wheel's plot
 * doormat stands outside its 11 m footprint, eight metres short of the deck,
 * so the path spur to the wheel (`procgen/world/paths.ts`) carries its paving
 * on past the doormat along this tail, in place of the short step every other
 * plot's spur takes into its mouth:
 *
 * - its last {@link FERRIS_APPROACH_STRAIGHT} metres run straight along the
 *   wheel's own axis, so the square end of the ribbon lies along the deck's
 *   mouth and the kiosk's ledge, which are one line;
 * - it ends {@link FERRIS_APPROACH_END_GAP} short of that line, so the paving
 *   meets the deck and the ledge without running in under either;
 * - and it runs {@link FERRIS_APPROACH_Z} towards the kiosk's side of the
 *   axis, so one ribbon (2.6 m, plus its kerbs) covers the kiosk's serving
 *   spot and the near half of the deck's mouth together — the kiosk's own spur
 *   then finds its counter already on the paving and lays nothing beside it.
 */
export const FERRIS_APPROACH_STRAIGHT = 2.5;
export const FERRIS_APPROACH_END_GAP = 0.03;
export const FERRIS_APPROACH_Z = 1.45;

/** The approach's tail past the doormat, in world (x, z): where its straight starts, then its end. */
export function ferrisApproachTail(
  centre: readonly [number, number],
  entrance: readonly [number, number],
): readonly (readonly [number, number])[] {
  const yaw = ferrisWheelYaw(centre, entrance);
  const z = ferrisKioskSide(centre, entrance) * FERRIS_APPROACH_Z;
  const endX = FERRIS_DECK_MOUTH_X - FERRIS_APPROACH_END_GAP;
  return [wheelToWorld(centre, yaw, endX - FERRIS_APPROACH_STRAIGHT, z), wheelToWorld(centre, yaw, endX, z)];
}

/**
 * **Which side of the deck the kiosk is on**, `+1` or `-1` in the wheel's `Z`:
 * the side of the old relation, five metres off the doormat perpendicular to
 * the line to the park's middle. `procgen/world/ferrisExit.ts` searches for
 * the ride's exit on the other side, so getting off never lands her in the
 * queue; it makes the same perpendicular, and the two must agree.
 */
export function ferrisKioskSide(centre: readonly [number, number], entrance: readonly [number, number]): 1 | -1 {
  const [ex, ez] = entrance;
  const length = Math.hypot(ex, ez) || 1;
  const [, lz] = worldToWheel(centre, ferrisWheelYaw(centre, entrance), ex + (ez / length) * 5, ez - (ex / length) * 5);
  return lz > 0 ? 1 : -1;
}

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

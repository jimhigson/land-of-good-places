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

import { CAMERA_FACING_YAW } from '../../core/constants';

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
export const FERRIS_FOOT_SPREAD_X = 4.4;
export const FERRIS_FOOT_SPREAD_Z = 5.3;
export const FERRIS_FOOT_PAD_RADIUS = 0.95;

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
 * **The way in: a gate the launch pad reaches out to.** Jim, 17 Dec 2026:
 * *"build the booth into the model of the ferris wheel"*; 29 Dec: *"a bit hard
 * to find. Move it out a bit and make it bigger"*, and *"The entrance should be
 * integrated with the ride, but also obvious"*.
 *
 * A pier runs on from the launch pad's mouth, at the pad's own height, and a
 * gate stands across it: at one end the ticket booth, a rocket standing on its
 * fins; at the other a small rocket; between them a beam with the ride's name
 * on it. She walks up the path, under the name, and straight on to the
 * target the cars come down to.
 *
 * The line is turned {@link FERRIS_GATE_TURN} from square, so that the window
 * and the name face half way between the path and the camera. The booth is at
 * the end away from the camera ({@link ferrisKioskSide}), where it hides
 * nothing; and the whole of it is out where no car comes low
 * (`check:ferris-cars`), so no car hides it.
 *
 * The one owner of these sizes: `scripts/sculpt-ferris-kiosk.mts` hands them to
 * the Sculta model, `boothFootprint.ts` claims its ground from them,
 * `kioskProp.ts` builds the pier and its railings to them, and
 * `art/models/ferrisKiosk.ts` re-measures the shipped mesh against them.
 * Heights are over the booth's foot, which is the ground.
 */
/** Where the line of the gate crosses the wheel's axis: the middle of the way in. */
export const FERRIS_GATE_X = -7.8;
/** How far the gate is turned from facing straight out of the pad, towards the camera. */
export const FERRIS_GATE_TURN = Math.PI / 6;
/** The way through, between the booth's wall and the small rocket. */
export const FERRIS_GATE_CLEAR = 2.8;
/** The booth, across: it is round. */
export const FERRIS_KIOSK_WIDTH = 2.5;
export const FERRIS_KIOSK_DEPTH = FERRIS_KIOSK_WIDTH;
/** The small rocket's body, and the pad it stands on. */
export const FERRIS_GATE_POST_R = 0.3;
export const FERRIS_GATE_POST_PAD_R = 0.5;
/** From the booth's middle to the small rocket's. */
export const FERRIS_GATE_SPAN = FERRIS_KIOSK_WIDTH / 2 + FERRIS_GATE_CLEAR + FERRIS_GATE_POST_R;
/** The beam: over the head of a child stepping up on to the pier, and under the cars with the name on top of it. */
export const FERRIS_GATE_BEAM_Y = 3.27;
export const FERRIS_GATE_BEAM_R = 0.15;
/** How far the ticket ledge stands proud of the booth's wall. */
export const FERRIS_KIOSK_LEDGE = 0.25;
/** How far its plinth stands out round the walls, and its fins. */
export const FERRIS_KIOSK_PLINTH_PROUD = 0.17;
export const FERRIS_KIOSK_FIN = 0.4;
/** Its floor: 2 cm under the pier's top, so the two tops never share a plane (`check:coplanar`'s band is 1 cm). */
export const FERRIS_KIOSK_PLINTH = FERRIS_DECK_HEIGHT - 0.02;
/** The walls' top, where the nose begins. */
export const FERRIS_KIOSK_WALL_TOP = 3.3;
/** The ticket window: sill and head over the ground, and width. Low enough for a six-year-old on the grass to see in. */
export const FERRIS_KIOSK_SILL = 1.1;
export const FERRIS_KIOSK_WINDOW_TOP = 2.4;
export const FERRIS_KIOSK_WINDOW_WIDTH = 1.5;
/** Where a child stands to be served, from the booth's middle: on the path, just in front of the window. */
export const FERRIS_KIOSK_STAND = FERRIS_KIOSK_DEPTH / 2 + 1.1;

/**
 * Where she stands to talk to the keeper, from the booth's middle: this far out
 * and this far round from straight in front, away from the way in, so that the
 * camera, on the other side, has both their faces.
 */
export const FERRIS_TALK_OUT = FERRIS_KIOSK_DEPTH / 2 + 1.05;
export const FERRIS_TALK_ROUND = 0.5;
export function ferrisTalkSpot(side: 1 | -1): readonly [number, number] {
  return ferrisGatePoint(side, -(FERRIS_GATE_CLEAR + FERRIS_KIOSK_WIDTH) / 2 - FERRIS_TALK_OUT * Math.sin(FERRIS_TALK_ROUND), FERRIS_TALK_OUT * Math.cos(FERRIS_TALK_ROUND));
}

/** The way in from there, out round the booth's ledge, under the name and along the arrows to the edge of the target. */
export function ferrisWayIn(side: 1 | -1): readonly (readonly [number, number])[] {
  return [ferrisGatePoint(side, -1.6, 2.6), ferrisGatePoint(side, 0, 1.2), ferrisGatePoint(side, 0, -1), [FERRIS_DECK_MOUTH_X - 0.8, 0]];
}

/** A point by the gate: `along` it from the middle of the way through, towards the small rocket, and `out` in front of it. */
export function ferrisGatePoint(side: 1 | -1, along: number, out: number): readonly [number, number] {
  const [sin, cos] = [Math.sin(FERRIS_GATE_TURN), Math.cos(FERRIS_GATE_TURN)];
  return [FERRIS_GATE_X + along * sin - out * cos, -side * (along * cos + out * sin)];
}
/** The booth's middle. */
export function ferrisKioskSpot(side: 1 | -1): readonly [number, number] {
  return ferrisGatePoint(side, -(FERRIS_GATE_CLEAR + FERRIS_KIOSK_WIDTH) / 2, 0);
}
/** The small rocket's. */
export function ferrisGatePostSpot(side: 1 | -1): readonly [number, number] {
  return ferrisGatePoint(side, FERRIS_GATE_CLEAR / 2 + FERRIS_GATE_POST_R, 0);
}
/** How far out the pier runs: far enough past the gate that the path meets it clear of the booth. */
export const FERRIS_PIER_X = -9.3;
/**
 * The pier in plan, corner by corner: the launch pad carried straight on, as
 * wide as it is, with the booth standing over its far corner.
 */
export function ferrisPierOutline(side: 1 | -1): readonly (readonly [number, number])[] {
  const near = (-side * FERRIS_DECK_LENGTH) / 2;
  const [boothX, boothZ] = ferrisKioskSpot(side);
  return [
    [FERRIS_DECK_MOUTH_X, near],
    [FERRIS_PIER_X, near],
    // In under the booth's plinth, and out of it again behind.
    [FERRIS_PIER_X, boothZ - side * 1.3],
    [boothX + 0.8, boothZ - side * 0.1],
    [FERRIS_DECK_MOUTH_X, -near],
  ];
}

/**
 * **Where she gets off**: on the path in front of the gate, to the side of the
 * booth's queue. One stride and she is on her way; and the ride she has just
 * been on, and its booth, are right beside her.
 */
export function ferrisExitSpot(side: 1 | -1): readonly [number, number] {
  return [FERRIS_PIER_X - 1.05, -side * 1.15];
}

/** Which of the wheel's two sides the camera sees, `+1` or `-1` in its `Z`. */
export function ferrisSeenSide(yaw: number): 1 | -1 {
  return Math.cos(CAMERA_FACING_YAW - yaw) >= 0 ? 1 : -1;
}
/** Which side the booth is on, `+1` or `-1` in the wheel's `Z`: away from the camera, so it hides nothing of the way in. */
export function ferrisKioskSide(centre: readonly [number, number], entrance: readonly [number, number]): 1 | -1 {
  return ferrisSeenSide(ferrisWheelYaw(centre, entrance)) === 1 ? -1 : 1;
}
/** The way the gate and the booth's window face, as a booth's facing. */
export function ferrisGateFacing(centre: readonly [number, number], entrance: readonly [number, number]): number {
  const yaw = ferrisWheelYaw(centre, entrance);
  const side = ferrisKioskSide(centre, entrance);
  const [x, z] = [-Math.cos(FERRIS_GATE_TURN), -side * Math.sin(FERRIS_GATE_TURN)];
  return Math.atan2(x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw));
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

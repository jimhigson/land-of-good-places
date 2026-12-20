/**
 * **One owner of the ground a booth stands on.**
 *
 * Three classes build a stall — `minigames/stalls.ts` (the six mini-game
 * booths), `world/FacePaintStall.ts` and `world/KeychainShop.ts` — and each
 * had its own copy of the same twelve lines: four corners rotated by hand,
 * four walls registered as colliders, three different boxes written as
 * literals beside three identically-named `STALL_WIDTH`s. Nothing else in the
 * park could ask where a booth stood, because the answer existed only as four
 * already-registered wall colliders.
 *
 * It matters now because stalls are a {@link FeatureBuilder} (`worldPhase.ts`):
 * the booth's ground is a **claim**, so a lamp refused by a booth names
 * `stalls` instead of silently losing its slot, and the stall's own builder
 * can decide to shift. So the box is declared once and the corners are
 * computed once. The booth she bumps into is not built from it: each booth is
 * solid as it is drawn (#891), its own meshes made solid by the class that
 * draws them.
 */

import type { Claim } from '../boot/groundClaims';
import { Vector3 } from 'three';
import { SphereFrame } from '../world/terrain';
import { FERRIS_KIOSK_DEPTH, FERRIS_KIOSK_LEDGE, FERRIS_KIOSK_PLINTH_PROUD, FERRIS_KIOSK_WIDTH } from './ferrisWheel/wheelPlan';
import {
  SPOOKY_HOUSE_GROUND_REACH,
  SPOOKY_HOUSE_HALF_DEPTH,
  SPOOKY_HOUSE_HALF_WIDTH,
} from '../world/spookyHouse/dimensions';

/**
 * A booth's body in its own local frame, before rotation: `±halfWidth` across
 * the counter, `back..front` through it, and the half-width of the four
 * capsule claims that run round it ({@link boothClaims}).
 */
export interface BoothBox {
  readonly halfWidth: number;
  readonly front: number;
  readonly back: number;
  readonly wallHalfThickness: number;
}

/**
 * The mini-game stall's parts (`stallProp.ts` builds them from these): the
 * counter's top board, the side panels, the back wall, and the striped awning
 * — its pivot height and depth, its tilt, and how far its scalloped valance
 * hangs below the cloth's front edge.
 */
/** The counter's top board: its centre's height, and half its thickness. */
export const MINI_GAME_COUNTER_BOARD_Y = 1.08;
export const MINI_GAME_COUNTER_BOARD_HALF = 0.07;
export const MINI_GAME_COUNTER_TOP = MINI_GAME_COUNTER_BOARD_Y + MINI_GAME_COUNTER_BOARD_HALF;
export const MINI_GAME_SIDE_PANEL_HEIGHT = 2.3;
/** The side panels' middle and depth, booth-local `z` — they stop 0.6 m short of the counter's line. */
export const MINI_GAME_SIDE_PANEL_Z = -0.2;
export const MINI_GAME_SIDE_PANEL_DEPTH = 1.9;
/** How thick the back wall and the side panels are drawn. */
export const MINI_GAME_PANEL_THICKNESS = 0.18;
export const MINI_GAME_BACK_WALL_HEIGHT = 2.5;
export const MINI_GAME_AWNING_Y = 2.72;
export const MINI_GAME_AWNING_Z = 0.15;
export const MINI_GAME_AWNING_DEPTH = 1.85;
export const MINI_GAME_AWNING_TILT = 0.22;
/** The cloth's thickness and the valance's lowest reach below the cloth's front edge (its drop plus its radius). */
export const MINI_GAME_AWNING_CLOTH = 0.11;
export const MINI_GAME_AWNING_VALANCE = 0.2;

/** The six mini-game booths (`minigames/stalls.ts`). */
export const MINI_GAME_BOOTH_BOX: BoothBox = {
  halfWidth: 2.1,
  front: 1.35,
  back: -1.3,
  wallHalfThickness: 0.3,
};

/**
 * The Spooky House (`art/models/spookyHouse.ts`), a whole house since Jim's
 * 16 Dec 2026 ask: its walls, and the claims round them as thick as the house
 * reaches out of its walls at child height (door boards, sills, plinth). The
 * eaves and the door's hood reach further, over her head, and the ghosts fly
 * round further out still.
 */
export const SPOOKY_HOUSE_BOOTH_BOX: BoothBox = {
  halfWidth: SPOOKY_HOUSE_HALF_WIDTH,
  front: SPOOKY_HOUSE_HALF_DEPTH,
  back: -SPOOKY_HOUSE_HALF_DEPTH,
  wallHalfThickness: SPOOKY_HOUSE_GROUND_REACH,
};

/**
 * The face-paint stall's and the keychain stall's body sizes live here rather
 * than in those two classes, because the box below is derived from them and a
 * derivation that reads a copy is the bug this file exists to close. Both
 * classes import these for their own geometry.
 */
export const FACE_PAINT_STALL_WIDTH = 3.1;
export const FACE_PAINT_STALL_DEPTH = 2.1;
export const KEYCHAIN_STALL_WIDTH = 2.1;
export const KEYCHAIN_STALL_DEPTH = 1.5;

/**
 * The face-paint stall's parts (`FacePaintStall.ts` builds them from these):
 * its counter's top, its back wall's height, and its awning — pivot height,
 * depth (a fraction of the stall's), tilt.
 */
export const FACE_PAINT_COUNTER_BOARD_Y = 0.86;
export const FACE_PAINT_COUNTER_TOP = FACE_PAINT_COUNTER_BOARD_Y + 0.05;
export const FACE_PAINT_BACK_WALL_HEIGHT = 1.9;
/** How thick the face-paint booth's back wall is drawn. */
export const FACE_PAINT_BACK_WALL_THICKNESS = 0.14;
/** The candy-striped corner posts at the front of the booth, holding up the awning. */
export const FACE_PAINT_POST_HEIGHT = 2.35;
export const FACE_PAINT_AWNING_Y = 2.28;
export const FACE_PAINT_AWNING_Z = -0.05;
export const FACE_PAINT_AWNING_TILT = 0.2;

/** The face-paint stall (`world/FacePaintStall.ts`): its own narrower body. */
export const FACE_PAINT_BOOTH_BOX: BoothBox = {
  halfWidth: FACE_PAINT_STALL_WIDTH / 2 + 0.1,
  front: 1.0,
  back: -1.0,
  wallHalfThickness: 0.25,
};

/**
 * The keychain cart's top board (`KeychainShop.ts` builds its body to it), and
 * its parasol: a disc of this radius at this height, over this point of the
 * cart's depth.
 */
export const KEYCHAIN_CART_BOARD_Y = 0.855;
export const KEYCHAIN_CART_TOP = KEYCHAIN_CART_BOARD_Y + 0.03;
export const KEYCHAIN_PARASOL_RADIUS = 0.62;
export const KEYCHAIN_PARASOL_Y = 2.18;
export const KEYCHAIN_PARASOL_Z = -KEYCHAIN_STALL_DEPTH / 2 + 0.15;

/** The keychain stall (`world/KeychainShop.ts`): the smallest of the three. */
export const KEYCHAIN_BOOTH_BOX: BoothBox = {
  halfWidth: KEYCHAIN_STALL_WIDTH / 2 + 0.08,
  front: KEYCHAIN_STALL_DEPTH / 2 + 0.08,
  back: -(KEYCHAIN_STALL_DEPTH / 2 + 0.08),
  wallHalfThickness: 0.25,
};

/**
 * The ferris wheel's ticket kiosk (`ferrisWheel/kioskProp.ts`), built into the
 * corner of its deck: its plinth, and in front its ticket ledge and the plinth's
 * foot under it, just proud of the deck's mouth.
 */
export const FERRIS_KIOSK_BOOTH_BOX: BoothBox = {
  halfWidth: FERRIS_KIOSK_WIDTH / 2 + 0.05,
  front: FERRIS_KIOSK_DEPTH / 2 + FERRIS_KIOSK_LEDGE + FERRIS_KIOSK_PLINTH_PROUD,
  back: -FERRIS_KIOSK_DEPTH / 2,
  wallHalfThickness: 0.25,
};

/**
 * Which box each stall id in {@link STALL_PLACEMENTS} uses. Keyed by the same
 * ids, so a stall added to the placement table with no box here fails loudly
 * at the one call site rather than claiming nothing.
 */
const BOX_BY_ID: Readonly<Record<string, BoothBox>> = {
  spookyHouse: SPOOKY_HOUSE_BOOTH_BOX,
  waterFight: MINI_GAME_BOOTH_BOX,
  spaceFerrisWheel: FERRIS_KIOSK_BOOTH_BOX,
  dodgems: MINI_GAME_BOOTH_BOX,
  facePaint: FACE_PAINT_BOOTH_BOX,
  keychain: KEYCHAIN_BOOTH_BOX,
};

export function boothBoxFor(id: string): BoothBox {
  const box = BOX_BY_ID[id];
  if (!box) throw new Error(`booth footprint: no box declared for stall '${id}' — add one to boothFootprint.ts`);
  return box;
}

/**
 * The four corners in world space, front-left, front-right, back-left,
 * back-right — **the ground columns the booth draws them over**. The rotation
 * convention is the booths' own and is deliberately not restated anywhere
 * else: `+localX` runs left along the counter and `+localZ` runs out of it,
 * with yaw measured as `Player.facing` is.
 *
 * A booth is stood on the planet at its position and bent about it, so its
 * metres run along the ground (`SphereFrame.groundAt`): read as plan offsets,
 * a corner's radial reach came out short by the lean's cosine.
 */
export function boothCorners(
  x: number,
  z: number,
  yaw: number,
  box: BoothBox,
): { frontLeft: [number, number]; frontRight: [number, number]; backLeft: [number, number]; backRight: [number, number] } {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const frame = SphereFrame.onGround(x, z);
  const toWorld = (lx: number, lz: number): [number, number] => {
    const at = frame.groundAt(lx * cos + lz * sin, -lx * sin + lz * cos, _corner);
    return [at.x, at.z];
  };
  return {
    frontLeft: toWorld(-box.halfWidth, box.front),
    frontRight: toWorld(box.halfWidth, box.front),
    backLeft: toWorld(-box.halfWidth, box.back),
    backRight: toWorld(box.halfWidth, box.back),
  };
}

const _corner = new Vector3();

/**
 * **How far (x, z) stands from a booth's body**, walls included — negative
 * inside — in the booth's own metres: the point's ground read in the booth's
 * frame (`SphereFrame.offsetOf`), then the box. `frame` is the booth's,
 * `SphereFrame.onGround` at its position.
 */
export function distanceToBoothBody(frame: SphereFrame, yaw: number, box: BoothBox, x: number, z: number): number {
  const own = frame.offsetOf(x, z, _corner);
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  // The inverse of the booth's turn: own offset back to across and out.
  const lx = own.x * cos - own.z * sin;
  const lz = own.x * sin + own.z * cos;
  const middle = (box.front + box.back) / 2;
  const halfDepth = Math.abs(box.front - box.back) / 2;
  const dx = Math.abs(lx) - box.halfWidth;
  const dz = Math.abs(lz - middle) - halfDepth;
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
  return (outside > 0 ? outside : Math.max(dx, dz)) - box.wallHalfThickness;
}

/**
 * The booth's four sides as **claims** — the ground the booth occupies, in
 * the registry's own language: a capsule per side, at
 * {@link BoothBox.wallHalfThickness}.
 */
export function boothClaims(x: number, z: number, yaw: number, box: BoothBox): Claim[] {
  const { frontLeft, frontRight, backLeft, backRight } = boothCorners(x, z, yaw, box);
  const wall = (a: [number, number], b: [number, number]): Claim => ({
    kind: 'footprint',
    shape: { shape: 'capsule', x1: a[0], z1: a[1], x2: b[0], z2: b[1], halfWidth: box.wallHalfThickness },
  });
  return [
    wall(frontLeft, frontRight),
    wall(backLeft, backRight),
    wall(frontLeft, backLeft),
    wall(frontRight, backRight),
  ];
}

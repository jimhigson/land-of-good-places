import { Matrix4, Vector3, type Object3D } from 'three';

/**
 * **Keeb-Kerb's mouth, and its one number.** His face has a real slit in it
 * along his smile, with a dark hollow and a tongue behind it, and a shape key,
 * `mouthOpen`, that opens it (`scripts/quarter-keeb-kerb.mts` makes both): the
 * face round it, his cheeks and his chin give way as it does. 0 is shut, 1 as
 * wide as it goes. Whoever wants him to open it says `mouthOpen` in the pose.
 *
 * This is its shape, for whoever makes it and whoever puts something in it.
 */
export const MOUTH_MORPH = 'mouthOpen';

/**
 * How many shape keys his meshes have, as `keebKerb.glb` and its low one are
 * made: two on his ears, and the mouth's as well on his body. A shader is made
 * for the number, so whatever makes his shaders ahead of him asks for these.
 */
export const MORPH_COUNTS = { ears: 2, body: 3 } as const;

/** In body widths, in the shape he was modelled in: feet at 0, his front to +Z. */
export const MOUTH = {
  /** The slit when it is shut: half its length, how high its lowest place is, and how far its corners turn up. */
  shut: { across: 0.045, y: 0.436, smile: 0.004 },
  /** Wide open: an egg, wider at the bottom. */
  open: { across: 0.29, up: 0.168, y: 0.322 },
  /** His lips, half way up the open mouth. */
  z: 0.5,
} as const;
/** How much wider the egg is at the bottom than half way up, and narrower at the top. */
const EGG = 0.4;

/**
 * How far out a place is in the mouth: 0 in the middle, 1 on the lips. `x` and
 * `y` from the middle of it, in half widths and half heights of the open mouth.
 */
export function outInMouth(x: number, y: number): number {
  return Math.hypot(x / Math.max(0.2, 1 - EGG * y), y);
}

/** The lips at `angle` round from his left corner, over the top: shut and wide open, `[x, y]`. */
export function lipsAt(angle: number): { readonly shut: readonly [number, number]; readonly open: readonly [number, number] } {
  const { shut, open } = MOUTH;
  const [across, up] = [Math.cos(angle), Math.sin(angle)];
  return {
    shut: [shut.across * across, shut.y + shut.smile * across ** 2],
    open: [open.across * (1 - EGG * up) * across, open.y + open.up * up],
  };
}

export interface KeebKerbMouth {
  /** How far open it is now, 0 to 1, whoever opened it. */
  readonly amount: number;
  /** The middle of the opening, in the world, as open as it is. */
  readonly middle: Vector3;
  /** Straight out of it, and across and up it, in the world, unit. */
  readonly out: Vector3;
  readonly across: Vector3;
  readonly up: Vector3;
  /** Half its width and height **wide open**, metres, as he is now: open less, that share of them is clear. */
  readonly half: { across: number; up: number };
  /** Reads the rest off him: after he is posed, and his matrices are up to date. */
  place(): void;
}

/** `middle`: the joint his body hangs on. */
export function mouthOf(middle: Object3D, amount: () => number): KeebKerbMouth {
  const rest = middle.position.y;
  const inHim = new Matrix4();
  const down = new Matrix4();
  const mouth = {
    get amount() {
      return amount();
    },
    middle: new Vector3(),
    out: new Vector3(),
    across: new Vector3(),
    up: new Vector3(),
    half: { across: 1, up: 1 },
    place() {
      const { shut, open, z } = MOUTH;
      inHim.multiplyMatrices(middle.matrixWorld, down.makeTranslation(0, -rest, 0));
      mouth.middle.set(0, shut.y + (open.y - shut.y) * amount(), z).applyMatrix4(inHim); // flat-ok: his own frame, how far a corner of his mouth moves
      mouth.half.across = mouth.across.setFromMatrixColumn(inHim, 0).length() * open.across;
      mouth.half.up = mouth.up.setFromMatrixColumn(inHim, 1).length() * open.up;
      mouth.out.setFromMatrixColumn(inHim, 2).normalize();
      mouth.across.normalize();
      mouth.up.normalize();
    },
  };
  return mouth;
}

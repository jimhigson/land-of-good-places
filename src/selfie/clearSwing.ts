import type { Vector3 } from 'three';

/**
 * **The ways the camera can come round to the phone**, plainest first — so that a post, a wall or a tree
 * is gone round and not through, and she and the phone are in sight all the way (`Selfie.chooseSwing`).
 */
export interface Swing {
  /** How much sooner it comes near than it comes round, 0 to 1: close to her there is less in the way. */
  readonly lead: number;
  /** How much higher over her it goes on the way, radians. */
  readonly over: number;
  /** Round her other side. */
  readonly otherWay: boolean;
  /** How far behind the phone it comes over the top from, metres. */
  readonly behind: number;
}

/** Something that hides her and is not solid, as a ball round it. */
export interface Ball {
  readonly at: Readonly<Vector3>;
  readonly radius: number;
}

const everyWay = (): Swing[] => {
  const ways: Swing[] = [];
  for (const otherWay of [false, true]) {
    for (const behind of [1, 0.5, 0.2]) {
      for (const lead of [0, 0.25, 0.45, 0.6]) {
        for (const over of [0, 0.35, 0.45, 0.7]) ways.push({ lead, over, otherWay, behind });
      }
    }
  }
  // How far each is from the plain way, by eye: the long way round is the most to ask.
  const odd = ({ lead, over, otherWay, behind }: Swing): number => lead + over * 0.6 + (otherWay ? 1.2 : 0) + (1 - behind) * 0.6;
  return ways.sort((a, b) => odd(a) - odd(b));
};

export const SWINGS: readonly Swing[] = everyWay();

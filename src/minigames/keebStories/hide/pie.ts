import { MathUtils, type Group } from 'three';
import type { HimPose } from '../him';
import type { Room } from '../room';
import { KEEB_KERB_SIZE } from '../sizes';
import { ease } from '../timetable';

/**
 * **The pie he hides in** (Jim, 29 Dec 2026: *"as if lying back, with just the
 * face sticking out of the pie … and the pie should be large enough to contain
 * them"*). He lies on his back in it, and the crust is baked round his face;
 * found, he sits up, and the crust that breaks off is round his face still.
 */

/** Where it stands, (x, z), on the floor: no stool is big enough. */
export const PIE = [0.95, 0.1] as const;
/** How far back he lies, radians, and where his feet are, in his own widths from the middle of its floor: `keeb_stories.sculta`'s `LAIN`, `LAIN_Y` and `LAIN_Z`. */
export const LAIN = { back: MathUtils.degToRad(72), y: 0.39, z: 0.55 } as const;
/** His middle, up him from his feet. */
const MIDDLE = 0.5;
/** Sat up in it, his face over the crust: how far back, and where his middle is. */
const UP = { back: 0.16, y: 1.28, z: 0.19 } as const;

const mix = MathUtils.lerp;

/** How he lies in it, `up` of the way to sitting. */
export function inPie(up: number, bounce: number): Pick<HimPose, 'x' | 'y' | 'z' | 'yaw' | 'tilt' | 'width'> {
  // Straight out through the crust first, and then round, so that he is clear of it.
  const out = ease(up, 0, 0.55);
  const back = mix(LAIN.back, UP.back, ease(up, 0.5, 1));
  const y = mix(LAIN.y + MIDDLE * Math.cos(LAIN.back), UP.y, out) - MIDDLE * Math.cos(back);
  const z = mix(LAIN.z - MIDDLE * Math.sin(LAIN.back), UP.z, out) + MIDDLE * Math.sin(back);
  return { x: PIE[0], y: KEEB_KERB_SIZE * y + bounce, z: PIE[1] + KEEB_KERB_SIZE * z, yaw: 0, tilt: -back, width: KEEB_KERB_SIZE };
}

export interface Pie {
  readonly things: readonly Group[];
  /** After he has been posed. `broken`: he is on his way up. */
  pose(broken: boolean, him: Group): void;
}

export function bakePie(room: Room): Pie {
  const [whole, open, bonnet, fill] = ['facepie', 'openpie', 'piebonnet', 'piefill'].map((name) => {
    const thing = room.put(name, PIE[0], 0, PIE[1]);
    thing.scale.setScalar(KEEB_KERB_SIZE);
    return thing;
  }) as [Group, Group, Group, Group];
  return {
    things: [whole, open, bonnet, fill],
    pose(broken, him) {
      if (!fill.visible) return;
      whole.visible = !broken;
      open.visible = broken;
      bonnet.visible = broken;
      bonnet.position.copy(him.position);
      bonnet.quaternion.copy(him.quaternion);
    },
  };
}

/** How far up he is, found at `at` seconds. */
export const satUp = (at: number, found: number): number => MathUtils.clamp((at - found) / 0.7, 0, 1);

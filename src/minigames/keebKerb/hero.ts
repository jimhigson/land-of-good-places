import type { Group } from 'three';
import { createKeebKerbFigure, type KeebKerbExpression } from './figure';

/**
 * **Keeb-Kerb in the game**: the shared figure from `figure.ts` (which the
 * keychain and the pet use too), posed from the simulation each frame.
 *
 * The figure is one body width wide; the game scales it to the collision box.
 * It faces the camera and turns towards whichever way it is walking, a
 * three-quarter view, so the face is always on screen.
 */

export interface HeroPose {
  /** -1 or 1. */
  readonly facing: number;
  /** Seconds, for the idle bob and the walk cycle. */
  readonly time: number;
  /** 0..1, how far into a walk stride (speed-scaled by the caller). */
  readonly walk: number;
  /** Metres per second, up positive. Flops the ears. */
  readonly vy: number;
  readonly onGround: boolean;
  /** 0..1, eased by the caller: how puffed up she is. */
  readonly puff: number;
  /** 0..1, eased: how wide the mouth is open to inhale. */
  readonly inhale: number;
  /** 0..1, eased: cheeks full of a swallowed friend. */
  readonly full: number;
  /** True for a frame on and off while she blinks after a bump. */
  readonly hidden: boolean;
  /** -1..1: squashed flat (+) after landing, stretched tall (-) on take-off. */
  readonly squash: number;
  /** The face she is pulling. */
  readonly expression: KeebKerbExpression;
  /** 0..1, a wider smile. */
  readonly grin: number;
  /** Seconds since the last pose: springy ears and blinking. */
  readonly dt: number;
}

export interface HeroModel {
  readonly root: Group;
  /** Body widths to metres: set once by the game. */
  setSize(width: number): void;
  pose(pose: HeroPose): void;
  dispose(): void;
}

export function createHero(): HeroModel {
  const figure = createKeebKerbFigure({ detail: 'full', outlines: true, expressive: true });
  figure.root.name = 'keebKerb:hero';
  return {
    root: figure.root,
    setSize: (width) => figure.setSize(width),
    pose(pose: HeroPose): void {
      figure.root.visible = !pose.hidden;
      figure.pose(pose);
    },
    dispose: () => figure.dispose(),
  };
}

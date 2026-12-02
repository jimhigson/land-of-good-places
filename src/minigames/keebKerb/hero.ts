import type { Group } from 'three';
import { ABILITIES, type Ability } from './abilities';
import { createKeebKerbFigure, type KeebKerbExpression } from './figure';
import { createTrinket, TrinketKit, type Trinket } from './trinkets';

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
  /** The copy ability she has: its trinket is worn on her head. */
  readonly ability: Ability | null;
  /** 0..1: how hard the ability is working (a zap, a spin, a bounce). */
  readonly busy: number;
  /** Radians about the vertical: a Leaf spin. */
  readonly spin: number;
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
  // Every ability's trinket is built now and only shown or hidden in play,
  // tipped jauntily to one side so the sprout still shows.
  const kit = new TrinketKit();
  const trinkets = new Map<Ability, Trinket>();
  for (const ability of ABILITIES) {
    const trinket = createTrinket(kit, ability);
    trinket.root.position.set(0.2, -0.07, 0.02);
    trinket.root.rotation.z = -0.32;
    // Big enough to read at a glance from across the screen.
    trinket.root.scale.setScalar(1.7);
    trinket.root.visible = false;
    figure.crown?.add(trinket.root);
    trinkets.set(ability, trinket);
  }
  return {
    root: figure.root,
    setSize: (width) => figure.setSize(width),
    pose(pose: HeroPose): void {
      figure.root.visible = !pose.hidden;
      figure.root.rotation.y = pose.spin;
      figure.pose(pose);
      for (const [ability, trinket] of trinkets) {
        trinket.root.visible = ability === pose.ability;
        if (trinket.root.visible) trinket.animate(pose.time, pose.busy);
      }
    },
    dispose: () => {
      figure.dispose();
      kit.dispose();
    },
  };
}

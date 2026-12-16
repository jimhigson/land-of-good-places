import type { Object3D } from 'three';

/**
 * **A kick at the ball pit's balls, as a pose**: one owner for her kick
 * (`Player.kickBalls`) and a child of the crowd's (`npc/activities/ballPitPlay.ts`),
 * so the two swing the same leg the same way for the same time.
 */

/** How long a kick lasts, seconds: one swing of the leg, out and back. */
export const KICK_SECONDS = 0.42;

/** How far through its swing a kick `t` seconds in is, 0..1: out and back, quickest at the middle. */
export function kickSwing(t: number): number {
  return Math.sin((Math.min(Math.max(t, 0), KICK_SECONDS) / KICK_SECONDS) * Math.PI);
}

/** The parts of a rig a kick moves. */
export interface KickRig {
  readonly body: Object3D;
  readonly leftLeg: Object3D;
  readonly rightLeg: Object3D;
}

/**
 * Lays a kick `swing` (0..1) over the pose the walk has just written: the
 * right leg out in front (a negative `rotation.x` swings a leg forwards on
 * the house rig), the left braced, leaning back a little to balance it.
 */
export function layKick(rig: KickRig, swing: number): void {
  rig.rightLeg.rotation.x -= swing * 1.15;
  rig.leftLeg.rotation.x += swing * 0.15;
  rig.body.rotation.x += swing * 0.2;
}

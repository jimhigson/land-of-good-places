import type { Vector3 } from 'three';

/** Where the camera stands and what it looks at, as `IsoCamera`'s own overrides take it. */
export interface ShotPose {
  readonly focus: Vector3;
  readonly yawDegrees: number;
  readonly pitchDegrees: number;
  readonly distance: number;
  readonly zoom: number;
}

/** The short way round from one bearing to another. */
export function turnBetween(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/**
 * Between two pictures. The tilt flattens late coming in and lifts early going
 * out, so the camera is high whenever it is far and passes over what is round
 * them; how far off it is and how close it frames go evenly to the eye.
 */
export function blendPose(from: ShotPose, to: ShotPose, t: number, focus: Vector3): ShotPose {
  const round = turnBetween((from.yawDegrees * Math.PI) / 180, (to.yawDegrees * Math.PI) / 180);
  const tilt = to.distance < from.distance ? t * t : 1 - (1 - t) * (1 - t);
  return {
    focus: focus.lerpVectors(from.focus, to.focus, t),
    yawDegrees: from.yawDegrees + ((round * 180) / Math.PI) * t,
    pitchDegrees: from.pitchDegrees + (to.pitchDegrees - from.pitchDegrees) * tilt,
    distance: from.distance * Math.pow(to.distance / from.distance, t),
    zoom: from.zoom * Math.pow(to.zoom / from.zoom, t),
  };
}
